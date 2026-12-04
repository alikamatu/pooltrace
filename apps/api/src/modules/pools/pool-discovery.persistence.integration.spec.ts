import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { AppEnvConfig } from '../../common/config/env.config';
import type { PrismaService } from '../../common/database/prisma.service';
import {
  CoinGeckoApiError,
  type CoinGeckoClient,
} from '../../integrations/coingecko/coingecko.client';
import type { CoinGeckoConfig } from '../../integrations/coingecko/coingecko.config';
import { CoinGeckoMegafilterResponseSchema } from '../../integrations/coingecko/schemas/coingecko.schemas';
import type { DexDiscoveryService } from '../dexes/dex-discovery.service';
import { PoolDiscoveryService } from './pool-discovery.service';
import { PoolUpsertService } from './pool-upsert.service';
import { PoolsService } from './pools.service';

const envPath = resolve(process.cwd(), '../../.env');
if (existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}

const TEST_NETWORK = 'solana_discovery_e2e_test';
const FIXTURES_DIR = resolve(process.cwd(), '../../tests/fixtures');

function loadMegafilterFixtureForTestNetwork() {
  const raw = JSON.parse(
    readFileSync(resolve(FIXTURES_DIR, 'megafilter-sample.json'), 'utf8'),
  ) as {
    data: Array<{
      id: string;
      type: string;
      attributes: Record<string, unknown>;
      relationships?: Record<string, { data?: { id: string; type: string } }>;
    }>;
    included: Array<{
      id: string;
      type: string;
      attributes: Record<string, unknown>;
    }>;
  };

  // Remap network relationship to isolated test network while keeping all real Solana addresses & values
  const remappedData = raw.data.map((pool) => ({
    ...pool,
    relationships: {
      ...pool.relationships,
      network: { data: { id: TEST_NETWORK, type: 'network' } },
    },
  }));

  return CoinGeckoMegafilterResponseSchema.parse({
    data: remappedData,
    included: raw.included,
  });
}

describe('Pool Discovery & PostgreSQL Persistence Integration', () => {
  const prisma = new PrismaClient();
  let dbReachable = false;

  async function cleanupTestNetwork(): Promise<void> {
    await prisma.syncState.deleteMany({
      where: { resourceKey: `pool-discovery:${TEST_NETWORK}` },
    });
    await prisma.pool.deleteMany({ where: { networkId: TEST_NETWORK } });
    await prisma.token.deleteMany({ where: { networkId: TEST_NETWORK } });
    await prisma.dex.deleteMany({ where: { networkId: TEST_NETWORK } });
  }

  beforeAll(async () => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      dbReachable = true;
      await cleanupTestNetwork();

      // Seed both supported DEXs under isolated test network
      await prisma.dex.createMany({
        data: [
          {
            networkId: TEST_NETWORK,
            dexId: 'pumpswap',
            name: 'PumpSwap',
            supportsLiquidityEvents: true,
            lastSyncedAt: new Date(),
            rawPayload: { id: 'pumpswap' },
          },
          {
            networkId: TEST_NETWORK,
            dexId: 'meteora-damm-v2',
            name: 'Meteora DAMM V2',
            supportsLiquidityEvents: true,
            lastSyncedAt: new Date(),
            rawPayload: { id: 'meteora-damm-v2' },
          },
        ],
      });
    } catch {
      dbReachable = false;
    }
  });

  afterAll(async () => {
    if (dbReachable) {
      await cleanupTestNetwork();
    }
    await prisma.$disconnect();
  });

  function createDiscoveryStack() {
    const discoverPoolsMock = vi.fn();
    const coinGeckoClient = {
      discoverPools: discoverPoolsMock,
    } as unknown as CoinGeckoClient;
    const coinGeckoConfig = {
      networkId: TEST_NETWORK,
      hasApiKey: () => true,
      getEventSupportedDexIds: () => ['pumpswap', 'meteora-damm-v2'],
    } as unknown as CoinGeckoConfig;
    const dexDiscoveryService = {
      getSupportedEventDexIds: vi
        .fn()
        .mockResolvedValue(['meteora-damm-v2', 'pumpswap']),
      syncDexRegistry: vi.fn(),
    } as unknown as DexDiscoveryService;

    const prismaService = prisma as unknown as PrismaService;
    const poolUpsertService = new PoolUpsertService(prismaService);
    const discoveryService = new PoolDiscoveryService(
      prismaService,
      coinGeckoClient,
      coinGeckoConfig,
      dexDiscoveryService,
      poolUpsertService,
    );

    const configService = {
      get: (key: keyof AppEnvConfig) => {
        if (key === 'ACTIVE_MIN_RESERVE_USD') return 5000;
        if (key === 'ACTIVE_MIN_VOLUME_24H_USD') return 1000;
        if (key === 'ACTIVE_MIN_TRANSACTIONS_24H') return 10;
        return undefined;
      },
    } as unknown as ConfigService<AppEnvConfig, true>;

    const poolsService = new PoolsService(prismaService, configService);

    return { discoveryService, poolsService, discoverPoolsMock };
  }

  it('persists 20 real Megafilter pools, 19 tokens, immutable snapshots, and serves accurate PoolsService classifications', async () => {
    if (!dbReachable) {
      return;
    }

    const fixture = loadMegafilterFixtureForTestNetwork();
    const { discoveryService, poolsService, discoverPoolsMock } =
      createDiscoveryStack();

    // Split 20 pools across 2 pages with 1 intentional page-boundary overlap (pool #10 repeated on page 2)
    const page1 = {
      data: fixture.data.slice(0, 10),
      included: fixture.included,
      links: { next: 'page=2' },
    };
    const page2 = {
      data: [fixture.data[9]!, ...fixture.data.slice(10, 20)],
      included: fixture.included,
      links: { next: null },
    };

    discoverPoolsMock
      .mockResolvedValueOnce(page1)
      .mockResolvedValueOnce(page2);

    const run1 = await discoveryService.discoverPools({
      networkId: TEST_NETWORK,
      maxPages: 3,
    });

    expect(run1.status).toBe('succeeded');
    expect(run1.pagesFetched).toBe(2);
    expect(run1.poolsUpserted).toBe(20);
    expect(run1.duplicatesSkipped).toBe(1);
    expect(run1.byDex).toEqual({ 'meteora-damm-v2': 9, pumpswap: 11 });

    // Verify PostgreSQL tables directly
    const dbPools = await prisma.pool.findMany({
      where: { networkId: TEST_NETWORK },
      include: { baseToken: true, quoteToken: true, snapshots: true },
    });
    expect(dbPools).toHaveLength(20);
    expect(dbPools.every((p) => p.poolCreatedAt !== null)).toBe(true);
    expect(dbPools.every((p) => p.baseToken !== null && p.quoteToken !== null)).toBe(
      true,
    );

    const dbTokens = await prisma.token.findMany({
      where: { networkId: TEST_NETWORK },
    });
    expect(dbTokens).toHaveLength(19);
    expect(dbTokens.some((t) => t.imageUrl === 'missing.png')).toBe(false);

    // Record #1 (BTC / SOL) had reserve_in_usd: null -> persisted as NULL, classified unclassifiable
    const nullReserveAddress = 'CZ3j7SmsbV8tCNhXkWGHGFQasJDE1eMuHgvLNuavLmb7';
    const detail = await poolsService.getPoolDetail(
      TEST_NETWORK,
      nullReserveAddress,
    );
    expect(detail.latestSnapshot?.reserveUsd).toBeNull();
    expect(detail.activityStatus).toBe('unclassifiable');

    const listed = await poolsService.listPools({
      network: TEST_NETWORK,
      sort: 'createdAt',
      order: 'desc',
      page: 1,
      limit: 25,
    });
    expect(listed.pagination.total).toBe(20);
    expect(listed.data).toHaveLength(20);

    const firstSeenBefore = dbPools[0]!.firstSeenAt.toISOString();

    // Run 2: re-ingest same 20 pools at a new timestamp -> still 20 pools, firstSeenAt preserved, 40 snapshots
    discoverPoolsMock.mockResolvedValueOnce({
      data: fixture.data,
      included: fixture.included,
      links: { next: null },
    });

    const run2 = await discoveryService.discoverPools({
      networkId: TEST_NETWORK,
      maxPages: 1,
    });
    expect(run2.status).toBe('succeeded');
    expect(run2.poolsUpserted).toBe(20);

    const poolCountAfter = await prisma.pool.count({
      where: { networkId: TEST_NETWORK },
    });
    const snapshotCountAfter = await prisma.poolSnapshot.count({
      where: { pool: { networkId: TEST_NETWORK } },
    });
    const refreshedFirstPool = await prisma.pool.findUniqueOrThrow({
      where: { id: dbPools[0]!.id },
    });

    expect(poolCountAfter).toBe(20);
    expect(snapshotCountAfter).toBe(40);
    expect(refreshedFirstPool.firstSeenAt.toISOString()).toBe(firstSeenBefore);
    expect(refreshedFirstPool.lastSeenAt.getTime()).toBeGreaterThanOrEqual(
      refreshedFirstPool.firstSeenAt.getTime(),
    );
  });

  it('checkpoints partial failure in PostgreSQL sync_states and resumes from page 2 on the next run', async () => {
    if (!dbReachable) {
      return;
    }

    const fixture = loadMegafilterFixtureForTestNetwork();
    const { discoveryService, discoverPoolsMock } = createDiscoveryStack();

    // Page 1 succeeds, page 2 fails with 429
    discoverPoolsMock
      .mockResolvedValueOnce({
        data: fixture.data.slice(0, 5),
        included: fixture.included,
        links: { next: 'page=2' },
      })
      .mockRejectedValueOnce(new CoinGeckoApiError('Rate limited', 429, true));

    const partialRun = await discoveryService.discoverPools({
      networkId: TEST_NETWORK,
      maxPages: 2,
      resumeFromCheckpoint: false,
    });

    expect(partialRun.status).toBe('partial');
    expect(partialRun.nextPageCheckpoint).toBe(2);

    const stateAfterPartial = await prisma.syncState.findUniqueOrThrow({
      where: { resourceKey: `pool-discovery:${TEST_NETWORK}` },
    });
    expect(stateAfterPartial.nextCursor).toBe('2');
    expect(stateAfterPartial.lastErrorCode).toBe('HTTP_429');

    // Next run automatically resumes at page 2 and clears nextCursor upon completion
    discoverPoolsMock.mockResolvedValueOnce({
      data: fixture.data.slice(5, 10),
      included: fixture.included,
      links: { next: null },
    });

    const resumedRun = await discoveryService.discoverPools({
      networkId: TEST_NETWORK,
      maxPages: 2,
    });

    expect(resumedRun.status).toBe('succeeded');
    expect(resumedRun.startPage).toBe(2);
    expect(resumedRun.nextPageCheckpoint).toBeNull();
    expect(discoverPoolsMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 2 }),
    );

    const stateAfterResume = await prisma.syncState.findUniqueOrThrow({
      where: { resourceKey: `pool-discovery:${TEST_NETWORK}` },
    });
    expect(stateAfterResume.nextCursor).toBeNull();
    expect(stateAfterResume.lastErrorCode).toBeNull();
    expect(stateAfterResume.lastSuccessfulAt).not.toBeNull();
  });
});
