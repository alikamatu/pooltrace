import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaService } from '../../common/database/prisma.service';
import { buildLiquidityEventFingerprint } from '../../common/utils/activity-classifier';
import { PoolUpsertService } from './pool-upsert.service';

const envPath = resolve(process.cwd(), '../../.env');
if (existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}

const TEST_NETWORK = 'solana_idempotency_test';
const TEST_DEX_ID = 'pumpswap_test';
const TEST_POOL_ADDR = 'TestIdempotentPoolAddr1111111111111111111111';
const TEST_BASE_TOKEN = 'TestBaseMintAddr1111111111111111111111111111';
const TEST_QUOTE_TOKEN = 'TestQuoteMintAddr111111111111111111111111111';

describe('PostgreSQL Idempotent Ingestion & Duplicate Prevention Integration', () => {
  const prisma = new PrismaClient();
  let dbReachable = false;

  beforeAll(async () => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      dbReachable = true;

      // Ensure clean slate for isolated test network
      await prisma.pool.deleteMany({ where: { networkId: TEST_NETWORK } });
      await prisma.token.deleteMany({ where: { networkId: TEST_NETWORK } });
      await prisma.dex.deleteMany({ where: { networkId: TEST_NETWORK } });

      await prisma.dex.create({
        data: {
          networkId: TEST_NETWORK,
          dexId: TEST_DEX_ID,
          name: 'PumpSwap Test',
          supportsLiquidityEvents: true,
          lastSyncedAt: new Date(),
          rawPayload: { id: TEST_DEX_ID },
        },
      });
    } catch {
      dbReachable = false;
    }
  });

  afterAll(async () => {
    if (dbReachable) {
      await prisma.pool.deleteMany({ where: { networkId: TEST_NETWORK } });
      await prisma.token.deleteMany({ where: { networkId: TEST_NETWORK } });
      await prisma.dex.deleteMany({ where: { networkId: TEST_NETWORK } });
    }
    await prisma.$disconnect();
  });

  it('enforces pool, token, snapshot, liquidity event, and OHLCV uniqueness against live PostgreSQL', async () => {
    if (!dbReachable) {
      return;
    }

    const upsertService = new PoolUpsertService(
      prisma as unknown as PrismaService,
    );

    const t1 = new Date('2026-12-04T18:00:00.000Z');
    const t2 = new Date('2026-12-04T19:00:00.000Z');

    const makeBundle = (observedAt: Date, reserveUsd: string | null) => ({
      pool: {
        networkId: TEST_NETWORK,
        address: TEST_POOL_ADDR,
        dexId: TEST_DEX_ID,
        name: 'TEST / SOL',
        baseTokenAddress: TEST_BASE_TOKEN,
        quoteTokenAddress: TEST_QUOTE_TOKEN,
        poolCreatedAt: new Date('2026-12-04T17:00:00.000Z'),
        rawPayload: { address: TEST_POOL_ADDR },
      },
      snapshot: {
        observedAt,
        reserveUsd,
        fdvUsd: '50000.1234567890123456789012345678901234567890',
        marketCapUsd: null,
        baseTokenPriceUsd:
          '0.000000000000000000000000000000000000000000000000000000000000000000000000000000012',
        quoteTokenPriceUsd: '63.5',
        volume24hUsd: '12500.5',
        buyCount24h: 120,
        sellCount24h: 80,
        buyers24h: 60,
        sellers24h: 40,
        rawPayload: { observedAt: observedAt.toISOString() },
      },
      baseToken: {
        networkId: TEST_NETWORK,
        address: TEST_BASE_TOKEN,
        name: 'Test Token',
        symbol: 'TEST',
        decimals: 6,
        imageUrl: null as string | null,
        rawPayload: { address: TEST_BASE_TOKEN },
      },
      quoteToken: {
        networkId: TEST_NETWORK,
        address: TEST_QUOTE_TOKEN,
        name: 'Wrapped SOL',
        symbol: 'SOL',
        decimals: 9,
        imageUrl: null as string | null,
        rawPayload: { address: TEST_QUOTE_TOKEN },
      },
    });

    // 1. Batch with duplicate pool in same run -> skips duplicate, creates 1 pool + 1 snapshot
    const batch = await upsertService.upsertPoolBundles([
      makeBundle(t1, '10000.50'),
      makeBundle(t1, '10000.50'),
    ]);
    expect(batch.poolsUpserted).toBe(1);
    expect(batch.duplicatesSkipped).toBe(1);

    // 2. Re-upsert at same t1 with altered metrics must NOT overwrite t1 snapshot;
    //    new t2 appends a second immutable snapshot
    await upsertService.upsertPoolBundle(makeBundle(t1, '99999.99'));
    const r2 = await upsertService.upsertPoolBundle(makeBundle(t2, null));

    // 2b. Metadata-only update persists updated pool & token metadata without touching snapshots
    const t3 = new Date('2026-12-04T20:00:00.000Z');
    const updatedMeta = makeBundle(t3, '77777.77');
    updatedMeta.pool.name = 'TEST Renamed / SOL';
    updatedMeta.baseToken.name = 'Test Token v2';
    updatedMeta.baseToken.imageUrl = 'https://cdn.example.com/test-v2.png';
    await upsertService.upsertPoolMetadata({
      pool: updatedMeta.pool,
      baseToken: updatedMeta.baseToken,
      quoteToken: updatedMeta.quoteToken,
      observedAt: t3,
    });

    const pools = await prisma.pool.findMany({
      where: { networkId: TEST_NETWORK },
      include: { baseToken: true },
    });
    expect(pools).toHaveLength(1);
    expect(pools[0]!.name).toBe('TEST Renamed / SOL');
    expect(pools[0]!.baseToken?.name).toBe('Test Token v2');
    expect(pools[0]!.baseToken?.imageUrl).toBe(
      'https://cdn.example.com/test-v2.png',
    );
    expect(pools[0]!.firstSeenAt.toISOString()).toBe(t1.toISOString());
    expect(pools[0]!.lastSeenAt.toISOString()).toBe(t3.toISOString());

    const snapshots = await prisma.poolSnapshot.findMany({
      where: { poolId: r2.poolId },
      orderBy: { observedAt: 'asc' },
    });
    expect(snapshots).toHaveLength(2);
    expect(snapshots[0]!.reserveUsd?.toString()).toBe('10000.5');
    expect(snapshots[1]!.reserveUsd).toBeNull();

    // 3. Liquidity event deduplication even when trailing-zero formatting differs
    const fp1 = buildLiquidityEventFingerprint({
      poolAddress: TEST_POOL_ADDR,
      txHash: '5xDupTestHash',
      kind: 'add',
      blockTimestampIso: '2026-12-04T18:10:00.000Z',
      baseTokenAmount: '100.5000',
      quoteTokenAmount: '1.250',
    });
    const fp2 = buildLiquidityEventFingerprint({
      poolAddress: TEST_POOL_ADDR,
      txHash: '5xDupTestHash',
      kind: 'ADD',
      blockTimestampIso: '2026-12-04T18:10:00.000Z',
      baseTokenAmount: '100.5',
      quoteTokenAmount: '1.25',
    });
    expect(fp1).toBe(fp2);

    for (const fp of [fp1, fp2]) {
      await prisma.liquidityEvent.upsert({
        where: { eventFingerprint: fp },
        update: { volumeInUsd: '250.75' },
        create: {
          eventFingerprint: fp,
          poolId: r2.poolId,
          txHash: '5xDupTestHash',
          txFromAddress: 'Wallet111',
          blockTimestamp: new Date('2026-12-04T18:10:00.000Z'),
          kind: 'add',
          baseTokenAmount: '100.5',
          quoteTokenAmount: '1.25',
          volumeInUsd: '250.75',
          rawPayload: { test: true },
        },
      });
    }
    const eventCount = await prisma.liquidityEvent.count({
      where: { poolId: r2.poolId },
    });
    expect(eventCount).toBe(1);

    // 4. OHLCV upsert idempotency on (poolId, timeframe, candleTime)
    const candleTime = new Date('2026-12-04T00:00:00.000Z');
    for (let i = 0; i < 2; i += 1) {
      await prisma.poolOhlcvCandle.upsert({
        where: {
          poolId_timeframe_candleTime: {
            poolId: r2.poolId,
            timeframe: 'day',
            candleTime,
          },
        },
        update: { closeUsd: '0.00009' },
        create: {
          poolId: r2.poolId,
          timeframe: 'day',
          candleTime,
          openUsd: '0.00005',
          highUsd: '0.00010',
          lowUsd: '0.00004',
          closeUsd: '0.00009',
          volumeUsd: '12500.5',
        },
      });
    }
    const candleCount = await prisma.poolOhlcvCandle.count({
      where: { poolId: r2.poolId },
    });
    expect(candleCount).toBe(1);
  });
});
