import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../common/database/prisma.service';
import {
  CoinGeckoApiError,
  type CoinGeckoClient,
} from '../../integrations/coingecko/coingecko.client';
import type { CoinGeckoConfig } from '../../integrations/coingecko/coingecko.config';
import { CoinGeckoPoolDetailResponseSchema } from '../../integrations/coingecko/schemas/coingecko.schemas';
import type { PoolUpsertService } from '../pools/pool-upsert.service';
import { SnapshotSyncService } from './snapshot-sync.service';

const FIXTURES_DIR = resolve(process.cwd(), '../../tests/fixtures');

function loadPoolDetailsFixture() {
  const raw = JSON.parse(
    readFileSync(resolve(FIXTURES_DIR, 'pool-details-sample.json'), 'utf8'),
  ) as { results: Array<{ target: { address: string }; response: unknown }> };
  return raw.results.map((item) => ({
    address: item.target.address,
    response: CoinGeckoPoolDetailResponseSchema.parse(item.response),
  }));
}

function createMocks(poolAddresses: string[]) {
  const syncStateUpsert = vi.fn().mockResolvedValue({ id: 'state-1' });
  const syncStateUpdate = vi.fn().mockResolvedValue({});
  const syncRunCreate = vi.fn().mockResolvedValue({ id: 'run-1' });
  const syncRunUpdate = vi.fn().mockResolvedValue({});
  const poolFindMany = vi
    .fn()
    .mockResolvedValue(poolAddresses.map((address) => ({ address })));
  const transaction = vi.fn().mockResolvedValue([]);

  const prisma = {
    syncState: { upsert: syncStateUpsert, update: syncStateUpdate },
    syncRun: { create: syncRunCreate, update: syncRunUpdate },
    pool: { findMany: poolFindMany },
    $transaction: transaction,
  } as unknown as PrismaService;

  const getPoolDetail = vi.fn();
  const coinGeckoClient = { getPoolDetail } as unknown as CoinGeckoClient;
  const coinGeckoConfig = {
    networkId: 'solana',
    hasApiKey: () => true,
  } as unknown as CoinGeckoConfig;

  let seq = 0;
  const upsertPoolBundle = vi.fn(async () => {
    seq += 1;
    return {
      poolId: `pool-${seq}`,
      snapshotId: `snap-${seq}`,
      tokenAddresses: [],
    };
  });
  const poolUpsertService = {
    upsertPoolBundle,
  } as unknown as PoolUpsertService;

  const service = new SnapshotSyncService(
    prisma,
    coinGeckoClient,
    coinGeckoConfig,
    poolUpsertService,
  );

  return {
    service,
    getPoolDetail,
    upsertPoolBundle,
    syncRunUpdate,
    syncStateUpdate,
  };
}

describe('SnapshotSyncService', () => {
  it('fetches current pool details from fixture and persists immutable snapshots via PoolUpsertService', async () => {
    const details = loadPoolDetailsFixture();
    const addresses = details.map((d) => d.address);
    const { service, getPoolDetail, upsertPoolBundle, syncRunUpdate } =
      createMocks(addresses);

    for (const item of details) {
      getPoolDetail.mockResolvedValueOnce(item.response);
    }

    const result = await service.refreshMonitoredPools({ limitPools: 4 });

    expect(result.status).toBe('succeeded');
    expect(result.poolsTargeted).toBe(4);
    expect(result.snapshotsPersisted).toBe(4);
    expect(result.failedCount).toBe(0);
    expect(upsertPoolBundle).toHaveBeenCalledTimes(4);
    expect(syncRunUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'succeeded', apiRequests: 4 }),
      }),
    );
  });

  it('continues batch and records partial status when one pool fails', async () => {
    const details = loadPoolDetailsFixture().slice(0, 2);
    const { service, getPoolDetail, upsertPoolBundle, syncRunUpdate } =
      createMocks(details.map((d) => d.address));

    getPoolDetail
      .mockResolvedValueOnce(details[0]!.response)
      .mockRejectedValueOnce(
        new CoinGeckoApiError('Not found with CG-SecretKey123456', 404, false),
      );

    const result = await service.refreshMonitoredPools({ limitPools: 2 });

    expect(result.status).toBe('partial');
    expect(result.snapshotsPersisted).toBe(1);
    expect(result.failedCount).toBe(1);
    expect(result.failures[0]?.error).toBe('Not found with [REDACTED]');
    expect(upsertPoolBundle).toHaveBeenCalledTimes(1);
    expect(syncRunUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'partial',
          errorCode: 'SNAPSHOT_ERRORS',
        }),
      }),
    );
  });
});
