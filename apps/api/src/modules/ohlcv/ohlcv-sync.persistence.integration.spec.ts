import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../common/database/prisma.service';
import type { CoinGeckoClient } from '../../integrations/coingecko/coingecko.client';
import type { CoinGeckoConfig } from '../../integrations/coingecko/coingecko.config';
import type { CoinGeckoOhlcvTuple } from '../../integrations/coingecko/types/coingecko.types';
import { OhlcvSyncService } from './ohlcv-sync.service';

const envPath = resolve(process.cwd(), '../../.env');
if (existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}

const TEST_NETWORK = 'solana_ohlcv_idempotency_test';
const TEST_DEX_ID = 'ohlcv_dex_test';
const TEST_POOL_ADDR = 'TestOhlcvPoolAddr11111111111111111111111111';
const DAY = 86_400;
const NEWEST_TS = 1_796_342_400; // 2026-12-04T00:00:00Z
const HISTORY_DAYS = 25;

/**
 * Fake CoinGecko OHLCV endpoint over a fixed daily history. Honors `limit`
 * and an exclusive `before_timestamp`, returning newest-first like the API.
 */
function fakeCoinGecko(history: CoinGeckoOhlcvTuple[]) {
  return vi.fn(
    async (
      _address: string,
      params: { limit?: number; beforeTimestamp?: number },
    ) => {
      const before = params.beforeTimestamp ?? Number.POSITIVE_INFINITY;
      const list = history
        .filter((t) => t[0] < before)
        .slice(0, params.limit ?? 1000);
      return {
        data: {
          type: 'ohlcv_request_response',
          attributes: { ohlcv_list: list },
        },
      };
    },
  );
}

function makeHistory(closeOffset = 0): CoinGeckoOhlcvTuple[] {
  return Array.from({ length: HISTORY_DAYS }, (_, i) => [
    NEWEST_TS - i * DAY,
    1,
    2,
    0.5,
    1.5 + closeOffset,
    100 + i,
  ]) as CoinGeckoOhlcvTuple[];
}

describe('OHLCV ingestion against live PostgreSQL', () => {
  const prisma = new PrismaClient();
  let dbReachable = false;
  let poolId = '';

  const resourceKeyPrefix = `pool-ohlcv:${TEST_NETWORK}:`;

  async function cleanup(): Promise<void> {
    await prisma.syncState.deleteMany({
      where: { resourceKey: { startsWith: resourceKeyPrefix } },
    });
    await prisma.pool.deleteMany({ where: { networkId: TEST_NETWORK } });
    await prisma.dex.deleteMany({ where: { networkId: TEST_NETWORK } });
  }

  beforeAll(async () => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      dbReachable = true;
    } catch {
      dbReachable = false;
      return;
    }
    await cleanup();
    await prisma.dex.create({
      data: {
        networkId: TEST_NETWORK,
        dexId: TEST_DEX_ID,
        name: 'OHLCV Test DEX',
        lastSyncedAt: new Date(),
        rawPayload: { id: TEST_DEX_ID },
      },
    });
    const pool = await prisma.pool.create({
      data: {
        networkId: TEST_NETWORK,
        address: TEST_POOL_ADDR,
        dexId: TEST_DEX_ID,
        name: 'OHLCV / TEST',
        rawPayload: { address: TEST_POOL_ADDR },
      },
    });
    poolId = pool.id;
  });

  afterAll(async () => {
    if (dbReachable) {
      await cleanup();
    }
    await prisma.$disconnect();
  });

  function makeService(history: CoinGeckoOhlcvTuple[]) {
    const getPoolOhlcv = fakeCoinGecko(history);
    const service = new OhlcvSyncService(
      prisma as unknown as PrismaService,
      { getPoolOhlcv } as unknown as CoinGeckoClient,
      { networkId: TEST_NETWORK, hasApiKey: () => true } as unknown as CoinGeckoConfig,
    );
    return { service, getPoolOhlcv };
  }

  async function duplicateKeyCount(): Promise<number> {
    const rows = await prisma.$queryRaw<Array<{ n: bigint }>>`
      SELECT COUNT(*)::bigint AS n FROM (
        SELECT 1 FROM pool_ohlcv_candles
        WHERE pool_id = ${poolId}::uuid
        GROUP BY pool_id, timeframe, candle_time
        HAVING COUNT(*) > 1
      ) d`;
    return Number(rows[0]?.n ?? 0);
  }

  it('paginates the full history across runs and never duplicates candles on re-ingestion', async () => {
    if (!dbReachable) {
      return;
    }

    // Run 1: 2 pages of 10 → partial, checkpoint saved.
    const run1 = makeService(makeHistory());
    const r1 = await run1.service.syncDailyOhlcv(TEST_NETWORK, TEST_POOL_ADDR, {
      limitPerPage: 10,
      maxPages: 2,
    });
    expect(r1.mode).toBe('full');
    expect(r1.status).toBe('partial');
    expect(r1.candlesUpserted).toBe(20);
    expect(r1.nextBeforeTimestamp).toBe(NEWEST_TS - 19 * DAY);

    // Run 2: resume → head catch-up (overlap) + backfill the remaining 5.
    const run2 = makeService(makeHistory());
    const r2 = await run2.service.syncDailyOhlcv(TEST_NETWORK, TEST_POOL_ADDR, {
      limitPerPage: 10,
      maxPages: 5,
    });
    expect(r2.mode).toBe('resume');
    expect(r2.status).toBe('succeeded');
    expect(r2.nextBeforeTimestamp).toBeNull();
    expect(
      await prisma.poolOhlcvCandle.count({ where: { poolId, timeframe: 'day' } }),
    ).toBe(HISTORY_DAYS);

    // Runs 3–5: incremental re-ingestion of the same data (with revised closes).
    for (let i = 0; i < 3; i += 1) {
      const run = makeService(makeHistory(i + 1));
      const r = await run.service.syncDailyOhlcv(TEST_NETWORK, TEST_POOL_ADDR, {
        limitPerPage: 10,
        maxPages: 5,
      });
      expect(r.mode).toBe('incremental');
      expect(r.status).toBe('succeeded');
      expect(run.getPoolOhlcv).toHaveBeenCalledTimes(1);
    }

    // A forced full re-walk must also be duplicate-free.
    const rewalk = makeService(makeHistory(3));
    const rw = await rewalk.service.syncDailyOhlcv(TEST_NETWORK, TEST_POOL_ADDR, {
      limitPerPage: 10,
      maxPages: 5,
      resumeFromCheckpoint: false,
    });
    expect(rw.mode).toBe('full');
    expect(rw.status).toBe('succeeded');
    expect(rw.candlesUpserted).toBe(HISTORY_DAYS);

    expect(
      await prisma.poolOhlcvCandle.count({ where: { poolId, timeframe: 'day' } }),
    ).toBe(HISTORY_DAYS);
    expect(await duplicateKeyCount()).toBe(0);

    // Upserts update in place: the newest candle carries the latest revision.
    const newest = await prisma.poolOhlcvCandle.findFirst({
      where: { poolId, timeframe: 'day' },
      orderBy: { candleTime: 'desc' },
    });
    expect(newest?.candleTime.toISOString()).toBe('2026-12-04T00:00:00.000Z');
    expect(newest?.closeUsd.toString()).toBe('4.5');

    // Concurrent runs for the same pool/timeframe: one is skipped, still no dupes.
    const a = makeService(makeHistory());
    const b = makeService(makeHistory());
    const [ra, rb] = await Promise.all([
      a.service.syncDailyOhlcv(TEST_NETWORK, TEST_POOL_ADDR, { limitPerPage: 10 }),
      b.service.syncDailyOhlcv(TEST_NETWORK, TEST_POOL_ADDR, { limitPerPage: 10 }),
    ]);
    expect([ra.status, rb.status]).toContain('skipped');
    expect(await duplicateKeyCount()).toBe(0);
    expect(
      await prisma.poolOhlcvCandle.count({ where: { poolId, timeframe: 'day' } }),
    ).toBe(HISTORY_DAYS);
  });
});
