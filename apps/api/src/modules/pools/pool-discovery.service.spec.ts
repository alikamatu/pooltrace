import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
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

const FIXTURES_DIR = resolve(process.cwd(), '../../tests/fixtures');

function loadMegafilterFixture() {
  const raw = JSON.parse(
    readFileSync(resolve(FIXTURES_DIR, 'megafilter-sample.json'), 'utf8'),
  ) as { data: unknown[]; included: unknown[] };
  return CoinGeckoMegafilterResponseSchema.parse({
    data: raw.data,
    included: raw.included,
  });
}

function createMocks(hasApiKey = true, savedNextCursor: string | null = null) {
  let poolSeq = 0;
  let tokenSeq = 0;
  let snapSeq = 0;

  const syncStateUpsert = vi.fn().mockResolvedValue({
    id: '11111111-1111-1111-1111-111111111111',
    nextCursor: savedNextCursor,
  });
  const syncStateUpdate = vi.fn().mockResolvedValue({});
  const syncRunCreate = vi
    .fn()
    .mockResolvedValue({ id: '22222222-2222-2222-2222-222222222222' });
  const syncRunUpdate = vi.fn().mockResolvedValue({});
  const tokenUpsert = vi.fn(async (args: { create: { address: string } }) => {
    tokenSeq += 1;
    return { id: `token-uuid-${tokenSeq}`, address: args.create.address };
  });
  const poolUpsert = vi.fn(async (args: { create: { address: string } }) => {
    poolSeq += 1;
    return { id: `pool-uuid-${poolSeq}`, address: args.create.address };
  });
  const snapshotUpsert = vi.fn(async (_args?: unknown) => {
    snapSeq += 1;
    return { id: `snap-uuid-${snapSeq}` };
  });

  const txClient = {
    token: { upsert: tokenUpsert },
    pool: { upsert: poolUpsert },
    poolSnapshot: { upsert: snapshotUpsert },
  };

  const transaction = vi.fn(async (arg: unknown) => {
    if (typeof arg === 'function') {
      return (arg as (tx: typeof txClient) => Promise<unknown>)(txClient);
    }
    return [];
  });

  const prisma = {
    syncState: { upsert: syncStateUpsert, update: syncStateUpdate },
    syncRun: { create: syncRunCreate, update: syncRunUpdate },
    $transaction: transaction,
  } as unknown as PrismaService;

  const discoverPools = vi.fn();
  const coinGeckoClient = { discoverPools } as unknown as CoinGeckoClient;

  const coinGeckoConfig = {
    networkId: 'solana',
    hasApiKey: () => hasApiKey,
    getEventSupportedDexIds: () => ['pumpswap', 'meteora-damm-v2'],
  } as unknown as CoinGeckoConfig;

  const getSupportedEventDexIds = vi
    .fn()
    .mockResolvedValue(['meteora-damm-v2', 'pumpswap']);
  const syncDexRegistry = vi.fn().mockResolvedValue({
    resolvedSupportedDexIds: ['meteora-damm-v2', 'pumpswap'],
  });
  const dexDiscoveryService = {
    getSupportedEventDexIds,
    syncDexRegistry,
  } as unknown as DexDiscoveryService;

  const poolUpsertService = new PoolUpsertService(prisma);

  const service = new PoolDiscoveryService(
    prisma,
    coinGeckoClient,
    coinGeckoConfig,
    dexDiscoveryService,
    poolUpsertService,
  );

  return {
    service,
    discoverPools,
    poolUpsert,
    snapshotUpsert,
    tokenUpsert,
    syncRunUpdate,
    syncStateUpsert,
    syncStateUpdate,
  };
}

describe('PoolDiscoveryService', () => {
  it('ingests all 20 real Megafilter pools via PoolUpsertService and preserves null reserveUsd', async () => {
    const fixture = loadMegafilterFixture();
    const {
      service,
      discoverPools,
      poolUpsert,
      snapshotUpsert,
      tokenUpsert,
      syncRunUpdate,
    } = createMocks();

    discoverPools
      .mockResolvedValueOnce(fixture)
      .mockResolvedValueOnce({ data: [], included: [] });

    const result = await service.discoverPools({ maxPages: 2 });

    expect(result.status).toBe('succeeded');
    expect(result.pagesFetched).toBe(1);
    expect(result.apiRequests).toBe(2);
    expect(result.poolsUpserted).toBe(20);
    expect(result.snapshotsRecorded).toBe(20);
    expect(result.byDex).toEqual({ 'meteora-damm-v2': 9, pumpswap: 11 });
    expect(poolUpsert).toHaveBeenCalledTimes(20);
    expect(snapshotUpsert).toHaveBeenCalledTimes(20);
    expect(tokenUpsert).toHaveBeenCalled();

    const firstSnapshotCall = snapshotUpsert.mock.calls[0]?.[0] as {
      create: { reserveUsd: string | null; marketCapUsd: string | null };
    };
    expect(firstSnapshotCall.create.reserveUsd).toBeNull();
    expect(firstSnapshotCall.create.marketCapUsd).toBeNull();

    expect(syncRunUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'succeeded', apiRequests: 2 }),
      }),
    );
  });

  it('marks SyncRun as partial when page 2 fails after persisting page 1', async () => {
    const fixture = loadMegafilterFixture();
    const { service, discoverPools, syncRunUpdate, syncStateUpdate } =
      createMocks();

    discoverPools
      .mockResolvedValueOnce(fixture)
      .mockRejectedValueOnce(
        new CoinGeckoApiError('Rate limited with CG-SecretKey123456', 429, true),
      );

    const result = await service.discoverPools({ maxPages: 3 });

    expect(result.status).toBe('partial');
    expect(result.pagesFetched).toBe(1);
    expect(result.poolsUpserted).toBe(20);
    expect(result.errorMessage).toBe('Rate limited with [REDACTED]');

    expect(syncRunUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'partial',
          errorCode: 'HTTP_429',
          errorMessage: 'Rate limited with [REDACTED]',
        }),
      }),
    );
    expect(syncStateUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          lastErrorCode: 'HTTP_429',
          lastErrorMessage: 'Rate limited with [REDACTED]',
        }),
      }),
    );
  });

  it('marks SyncRun as failed and rethrows when page 1 fails before any pool is persisted', async () => {
    const { service, discoverPools, syncRunUpdate } = createMocks();
    discoverPools.mockRejectedValueOnce(
      new CoinGeckoApiError('Upstream 503', 503, true),
    );

    await expect(service.discoverPools({ maxPages: 2 })).rejects.toBeInstanceOf(
      CoinGeckoApiError,
    );

    expect(syncRunUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'failed',
          errorCode: 'HTTP_503',
        }),
      }),
    );
  });

  it('resumes from saved sync_states.nextCursor page checkpoint after a prior partial run', async () => {
    const fixture = loadMegafilterFixture();
    const { service, discoverPools, syncStateUpdate } = createMocks(true, '3');

    discoverPools.mockResolvedValueOnce({
      ...fixture,
      links: { next: null },
    });

    const result = await service.discoverPools({ maxPages: 2 });

    expect(result.status).toBe('succeeded');
    expect(result.startPage).toBe(3);
    expect(result.pagesFetched).toBe(1);
    expect(result.nextPageCheckpoint).toBeNull();
    expect(discoverPools).toHaveBeenCalledWith(
      expect.objectContaining({ page: 3 }),
    );
    expect(syncStateUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ nextCursor: null }),
      }),
    );
  });

  it('deduplicates pools that shift across Megafilter page boundaries within a single run', async () => {
    const fixture = loadMegafilterFixture();
    const { service, discoverPools, poolUpsert } = createMocks();

    discoverPools
      .mockResolvedValueOnce({
        data: fixture.data.slice(0, 5),
        included: fixture.included,
        links: { next: 'page=2' },
      })
      .mockResolvedValueOnce({
        data: [fixture.data[4]!, ...fixture.data.slice(5, 8)],
        included: fixture.included,
        links: { next: null },
      });

    const result = await service.discoverPools({ maxPages: 2 });

    expect(result.status).toBe('succeeded');
    expect(result.poolsUpserted).toBe(8);
    expect(result.duplicatesSkipped).toBe(1);
    expect(poolUpsert).toHaveBeenCalledTimes(8);
  });

  it('passes poolCreatedHourMin and scopes sync_states resourceKey for cohort window discovery', async () => {
    const fixture = loadMegafilterFixture();
    const { service, discoverPools, syncStateUpsert } = createMocks();

    discoverPools.mockResolvedValueOnce({
      data: fixture.data.slice(0, 3),
      included: fixture.included,
      links: { next: null },
    });

    const result = await service.discoverPools({
      maxPages: 1,
      poolCreatedHourMin: 168,
      poolCreatedHourMax: 720,
    });

    expect(result.status).toBe('succeeded');
    expect(discoverPools).toHaveBeenCalledWith(
      expect.objectContaining({
        poolCreatedHourMin: 168,
        poolCreatedHourMax: 720,
      }),
    );
    expect(syncStateUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { resourceKey: 'pool-discovery:solana:168h-720h' },
      }),
    );
  });
});
