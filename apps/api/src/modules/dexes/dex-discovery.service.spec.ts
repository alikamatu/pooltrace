import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../common/database/prisma.service';
import {
  CoinGeckoApiError,
  type CoinGeckoClient,
} from '../../integrations/coingecko/coingecko.client';
import type { CoinGeckoConfig } from '../../integrations/coingecko/coingecko.config';
import type { CoinGeckoDexResource } from '../../integrations/coingecko/types/coingecko.types';
import { DexDiscoveryService } from './dex-discovery.service';
import type { DexesService } from './dexes.service';

const FIXTURES_DIR = resolve(process.cwd(), '../../tests/fixtures');

function loadSolanaDexFixture(): CoinGeckoDexResource[] {
  const raw = JSON.parse(
    readFileSync(
      resolve(FIXTURES_DIR, 'networks-and-dexes-sample.json'),
      'utf8',
    ),
  ) as { solanaDexes: CoinGeckoDexResource[] };
  return raw.solanaDexes;
}

function createMocks(hasApiKey = true) {
  const syncStateUpsert = vi
    .fn()
    .mockResolvedValue({ id: '11111111-1111-1111-1111-111111111111' });
  const syncRunCreate = vi
    .fn()
    .mockResolvedValue({ id: '22222222-2222-2222-2222-222222222222' });
  const syncRunUpdate = vi.fn().mockReturnValue('run-update-op');
  const syncStateUpdate = vi.fn().mockReturnValue('state-update-op');
  const dexFindMany = vi.fn().mockResolvedValue([
    { dexId: 'meteora-damm-v2' },
    { dexId: 'pumpswap' },
  ]);
  const transaction = vi.fn().mockResolvedValue([]);

  const prisma = {
    syncState: { upsert: syncStateUpsert, update: syncStateUpdate },
    syncRun: { create: syncRunCreate, update: syncRunUpdate },
    dex: { findMany: dexFindMany },
    $transaction: transaction,
  } as unknown as PrismaService;

  const getAllSolanaDexes = vi.fn();
  const coinGeckoClient = {
    getAllSolanaDexes,
  } as unknown as CoinGeckoClient;

  const coinGeckoConfig = {
    networkId: 'solana',
    hasApiKey: () => hasApiKey,
    getEventSupportedDexIds: () => ['pumpswap', 'meteora-damm-v2'],
  } as unknown as CoinGeckoConfig;

  const upsertDexes = vi.fn(async (records: unknown[]) => records.length);
  const dexesService = { upsertDexes } as unknown as DexesService;

  const service = new DexDiscoveryService(
    prisma,
    coinGeckoClient,
    coinGeckoConfig,
    dexesService,
  );

  return {
    service,
    getAllSolanaDexes,
    upsertDexes,
    syncRunUpdate,
    syncStateUpdate,
    dexFindMany,
  };
}

describe('DexDiscoveryService', () => {
  it('discovers all 40 Solana DEXs from fixture, flags only PumpSwap & Meteora DAMM v2, and records sync checkpoint', async () => {
    const dexFixture = loadSolanaDexFixture();
    const {
      service,
      getAllSolanaDexes,
      upsertDexes,
      syncRunUpdate,
      syncStateUpdate,
    } = createMocks();

    getAllSolanaDexes.mockResolvedValue({ dexes: dexFixture, apiRequests: 2 });

    const result = await service.syncDexRegistry('solana');

    expect(result.networkId).toBe('solana');
    expect(result.totalDiscovered).toBe(40);
    expect(result.upsertedCount).toBe(40);
    expect(result.resolvedSupportedDexIds).toEqual([
      'meteora-damm-v2',
      'pumpswap',
    ]);
    expect(result.missingExpectedDexIds).toEqual([]);
    expect(result.apiRequests).toBe(2);

    expect(upsertDexes).toHaveBeenCalledTimes(1);
    const upsertedRecords = upsertDexes.mock.calls[0]?.[0] as Array<{
      dexId: string;
      supportsLiquidityEvents: boolean;
    }>;
    const supported = upsertedRecords
      .filter((r) => r.supportsLiquidityEvents)
      .map((r) => r.dexId)
      .sort();
    expect(supported).toEqual(['meteora-damm-v2', 'pumpswap']);

    expect(syncRunUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'succeeded', apiRequests: 2 }),
      }),
    );
    expect(syncStateUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          lastErrorCode: null,
          lastErrorMessage: null,
        }),
      }),
    );
  });

  it('reports missing expected DEX IDs instead of guessing identifiers', () => {
    const { service } = createMocks();
    const { resolved, missing } = service.resolveEventSupportedDexIds([
      { id: 'pumpswap', type: 'dex', attributes: { name: 'PumpSwap' } },
      { id: 'raydium', type: 'dex', attributes: { name: 'Raydium' } },
    ]);

    expect(resolved).toEqual(['pumpswap']);
    expect(missing).toEqual(['meteora-damm-v2']);
  });

  it('records sanitized failed SyncRun & SyncState when CoinGecko request fails', async () => {
    const { service, getAllSolanaDexes, syncRunUpdate, syncStateUpdate } =
      createMocks();

    getAllSolanaDexes.mockRejectedValue(
      new CoinGeckoApiError(
        'Request failed with CG-SecretKey1234567890',
        503,
        true,
      ),
    );

    await expect(service.syncDexRegistry('solana')).rejects.toBeInstanceOf(
      CoinGeckoApiError,
    );

    expect(syncRunUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'failed',
          errorCode: 'HTTP_503',
          errorMessage: 'Request failed with [REDACTED]',
        }),
      }),
    );
    expect(syncStateUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          lastErrorCode: 'HTTP_503',
          lastErrorMessage: 'Request failed with [REDACTED]',
        }),
      }),
    );
  });

  it('returns persisted LP-event-supported DEX IDs from PostgreSQL', async () => {
    const { service, dexFindMany } = createMocks();
    const ids = await service.getSupportedEventDexIds('solana');

    expect(ids).toEqual(['meteora-damm-v2', 'pumpswap']);
    expect(dexFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { networkId: 'solana', supportsLiquidityEvents: true },
      }),
    );
  });
});
