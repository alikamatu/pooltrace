import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaService } from '../../../common/database/prisma.service';
import { AnalyticsRepository } from '../repositories/analytics.repository';
import { toAmounts } from '../calculations/liquidity-flow';

const envPath = resolve(process.cwd(), '../../.env');
if (existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}

const NET = 'solana_price_check_test';
const SOL = 'So11111111111111111111111111111111111111112';
const OTHER = 'NotAReferenceQuoteMint1111111111111111111111';
const ASOF = new Date('2026-12-05T00:00:00Z');
const DAY = new Date('2026-12-03T00:00:00Z');

interface Ev {
  key: string;
  dex: 'pumpswap' | 'meteora-damm-v2';
  kind: 'add' | 'remove';
  base: string;
  basePx: string;
  quote: string;
  quotePx: string;
  usd: string | null;
  quoteMint?: string;
}

/** Each case: what the view should say. */
const CASES: Array<Ev & { check: string; effective: string | null }> = [
  // PumpSwap, sides balanced (100 vs 100) → ok
  { key: 'balanced', dex: 'pumpswap', kind: 'add', base: '1000', basePx: '0.1', quote: '1', quotePx: '100', usd: '200', check: 'ok', effective: '200' },
  // PumpSwap, sides exactly 5× apart → still ok (rule is strictly > 5×)
  { key: 'edge5x', dex: 'pumpswap', kind: 'add', base: '1000', basePx: '0.5', quote: '1', quotePx: '100', usd: '600', check: 'ok', effective: '600' },
  // PumpSwap, base price inflated ~15,000× (the Jesus/SOL pattern) → repriced to 2 × quote side
  { key: 'inflated', dex: 'pumpswap', kind: 'remove', base: '67706790.9', basePx: '1.4820953537876', quote: '138.3693', quotePx: '56.8878', usd: '100355791.73', check: 'side_mismatch', effective: '15743.05012908' },
  // PumpSwap, base price deflated (GS/SOL pattern) → repriced upward
  { key: 'deflated', dex: 'pumpswap', kind: 'remove', base: '771300', basePx: '0.000000234', quote: '150', quotePx: '60.3', usd: '9225.48', check: 'side_mismatch', effective: '18090' },
  // PumpSwap mismatch but quote is not SOL/USDC/USDT → no trustworthy reference → excluded
  { key: 'noRef', dex: 'pumpswap', kind: 'add', base: '1000', basePx: '100', quote: '1', quotePx: '1', usd: '100001', quoteMint: OTHER, check: 'side_mismatch', effective: null },
  // Meteora single-sided deposit (base only) is legitimate → ok, untouched
  { key: 'singleSided', dex: 'meteora-damm-v2', kind: 'add', base: '1000', basePx: '0.05', quote: '0', quotePx: '100', usd: '50', check: 'ok', effective: '50' },
  // Meteora base price 100× above the day's high → repriced from the daily close
  { key: 'offRange', dex: 'meteora-damm-v2', kind: 'add', base: '1000', basePx: '20', quote: '1', quotePx: '100', usd: '20100', check: 'off_daily_range', effective: '300' },
  // No USD value at all → unpriced, not summed
  { key: 'unpriced', dex: 'meteora-damm-v2', kind: 'remove', base: '1', basePx: '1', quote: '1', quotePx: '1', usd: null, check: 'unpriced', effective: null },
];

describe('liquidity_events_priced view (live PostgreSQL)', () => {
  const prisma = new PrismaClient();
  const repo = new AnalyticsRepository(prisma as unknown as PrismaService);
  let ok = false;
  const poolIds: Record<string, string> = {};

  async function cleanup() {
    await prisma.pool.deleteMany({ where: { networkId: NET } });
    await prisma.dex.deleteMany({ where: { networkId: NET } });
  }

  beforeAll(async () => {
    try {
      await prisma.$queryRaw`SELECT 1 FROM liquidity_events_priced LIMIT 1`;
      ok = true;
    } catch {
      return;
    }
    await cleanup();
    for (const dexId of ['pumpswap', 'meteora-damm-v2']) {
      await prisma.dex.create({ data: { networkId: NET, dexId, name: dexId, supportsLiquidityEvents: true, lastSyncedAt: ASOF, rawPayload: {} } });
      const pool = await prisma.pool.create({
        data: { networkId: NET, address: `Pool_${dexId}`, dexId, poolCreatedAt: new Date('2026-11-01T00:00:00Z'), rawPayload: {} },
      });
      poolIds[dexId] = pool.id;
    }
    // Meteora pool's daily candle for DAY: close 0.2, range 0.1–0.3.
    await prisma.poolOhlcvCandle.create({
      data: { poolId: poolIds['meteora-damm-v2']!, timeframe: 'day', candleTime: DAY, openUsd: '0.15', highUsd: '0.3', lowUsd: '0.1', closeUsd: '0.2', volumeUsd: '1' },
    });
    for (const [i, c] of CASES.entries()) {
      await prisma.liquidityEvent.create({
        data: {
          eventFingerprint: `${NET}-${c.key}`,
          poolId: poolIds[c.dex]!,
          txHash: `tx_${c.key}`,
          blockTimestamp: new Date(DAY.getTime() + (i + 1) * 3_600_000),
          kind: c.kind,
          baseTokenAmount: c.base,
          baseTokenPriceUsd: c.basePx,
          quoteTokenAmount: c.quote,
          quoteTokenPriceUsd: c.quotePx,
          volumeInUsd: c.usd,
          rawPayload: { attributes: { quote_token_address: c.quoteMint ?? SOL } },
        },
      });
    }
  });

  afterAll(async () => {
    if (ok) await cleanup();
    await prisma.$disconnect();
  });

  it.each(CASES.map((c) => [c.key, c] as const))('%s', async (_key, c) => {
    if (!ok) return;
    const [row] = await prisma.$queryRaw<Array<{ price_check: string; effective_usd: string | null }>>`
      SELECT v.price_check, v.effective_usd::text AS effective_usd
      FROM liquidity_events_priced v WHERE v.event_fingerprint = ${`${NET}-${c.key}`}`;
    expect(row!.price_check).toBe(c.check);
    if (c.effective === null) expect(row!.effective_usd).toBeNull();
    else expect(Number(row!.effective_usd)).toBeCloseTo(Number(c.effective), 2);
  });

  it('flow windows sum effective USD and account for every adjustment', async () => {
    if (!ok) return;
    const rows = await repo.findPoolEventWindows({ network: NET, asOf: ASOF, dexId: 'pumpswap' }, [0]);
    const a = toAmounts(rows[0]!);
    // adds: balanced 200 + edge5x 600 (+ noRef excluded); removes: inflated + deflated repriced
    expect(Number(a.adds.usd)).toBeCloseTo(800, 6);
    expect(a.removes.usd).toBe('33833.05012908');
    expect(a.adds.count + a.removes.count).toBe(5);
    expect(a.priceAdjustments).toMatchObject({ repriced: 2, excluded: 1 });
    expect(Number(a.priceAdjustments.statedUsd)).toBeCloseTo(100355791.73 + 9225.48 + 100001, 2);
    expect(a.usdComplete).toBe(false);
  });

  it('lists adjusted events, largest stated value first', async () => {
    if (!ok) return;
    const list = await repo.findPricingAdjustments({ network: NET, asOf: ASOF });
    expect(list.map((x) => [x.txHash, x.check])).toEqual([
      ['tx_inflated', 'side_mismatch'],
      ['tx_noRef', 'side_mismatch'],
      ['tx_offRange', 'off_daily_range'],
      ['tx_deflated', 'side_mismatch'],
    ]);
    expect(list.find((x) => x.txHash === 'tx_noRef')!.effectiveUsd).toBeNull();
  });
});
