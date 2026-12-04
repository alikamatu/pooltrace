import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../common/database/prisma.service';
import {
  CoinGeckoApiError,
  type CoinGeckoClient,
} from '../../integrations/coingecko/coingecko.client';
import type { CoinGeckoConfig } from '../../integrations/coingecko/coingecko.config';
import type { CoinGeckoOhlcvTuple } from '../../integrations/coingecko/types/coingecko.types';
import { OhlcvSyncService } from './ohlcv-sync.service';
import { OhlcvService } from './ohlcv.service';

const FIXTURES_DIR = resolve(process.cwd(), '../../tests/fixtures');

function loadDailySampleTuples(): {
  poolAddress: string;
  tuples: CoinGeckoOhlcvTuple[];
} {
  const raw = JSON.parse(
    readFileSync(resolve(FIXTURES_DIR, 'ohlcv-sample.json'), 'utf8'),
  ) as {
    dailyReports: Array<{
      target: { address: string };
      sampleFirst3: CoinGeckoOhlcvTuple[];
    }>;
  };
  const first = raw.dailyReports[0]!;
  return {
    poolAddress: first.target.address,
    tuples: first.sampleFirst3,
  };
}

function createMocks(options: { savedNextCursor?: string | null } = {}) {
  const poolFindUnique = vi.fn().mockResolvedValue({ id: 'pool-uuid-1' });
  const syncStateUpsert = vi.fn().mockResolvedValue({
    id: 'state-uuid-1',
    nextCursor: options.savedNextCursor ?? null,
  });
  const syncStateUpdate = vi.fn().mockResolvedValue({});
  const syncRunCreate = vi.fn().mockResolvedValue({ id: 'run-uuid-1' });
  const syncRunUpdate = vi.fn().mockResolvedValue({});
  const candleUpsert = vi.fn().mockResolvedValue({ id: 'candle-1' });
  const transaction = vi.fn().mockResolvedValue([]);

  const prisma = {
    pool: { findUnique: poolFindUnique },
    syncState: { upsert: syncStateUpsert, update: syncStateUpdate },
    syncRun: { create: syncRunCreate, update: syncRunUpdate },
    poolOhlcvCandle: { upsert: candleUpsert },
    $transaction: transaction,
  } as unknown as PrismaService;

  const getPoolOhlcv = vi.fn();
  const coinGeckoClient = { getPoolOhlcv } as unknown as CoinGeckoClient;
  const coinGeckoConfig = {
    networkId: 'solana',
    hasApiKey: () => true,
  } as unknown as CoinGeckoConfig;

  const service = new OhlcvSyncService(
    prisma,
    coinGeckoClient,
    coinGeckoConfig,
  );

  return {
    service,
    getPoolOhlcv,
    candleUpsert,
    syncStateUpdate,
    syncRunUpdate,
  };
}

describe('OhlcvSyncService (daily OHLCV integration)', () => {
  it('syncs real daily OHLCV candles, paginates backward via before_timestamp, and clears checkpoint when complete', async () => {
    const { poolAddress, tuples } = loadDailySampleTuples();
    const page1 = tuples.slice(0, 2);
    const page2 = tuples.slice(2, 3);
    const { service, getPoolOhlcv, candleUpsert, syncStateUpdate, syncRunUpdate } =
      createMocks();

    getPoolOhlcv
      .mockResolvedValueOnce({
        data: {
          type: 'ohlcv_request_response',
          attributes: { ohlcv_list: page1 },
        },
      })
      .mockResolvedValueOnce({
        data: {
          type: 'ohlcv_request_response',
          attributes: { ohlcv_list: page2 },
        },
      });

    const result = await service.syncDailyOhlcv('solana', poolAddress, {
      limitPerPage: 2,
      maxPages: 5,
    });

    expect(result.status).toBe('succeeded');
    expect(result.resultKind).toBe('populated');
    expect(result.timeframe).toBe('day');
    expect(result.pagesFetched).toBe(2);
    expect(result.candlesFetched).toBe(3);
    expect(result.candlesUpserted).toBe(3);
    expect(result.nextBeforeTimestamp).toBeNull();
    expect(candleUpsert).toHaveBeenCalledTimes(3);

    // Page 2 must pass beforeTimestamp = earliest timestamp from page 1
    expect(getPoolOhlcv).toHaveBeenNthCalledWith(
      1,
      poolAddress,
      expect.objectContaining({
        timeframe: 'day',
        aggregate: 1,
        limit: 2,
        beforeTimestamp: undefined,
        currency: 'usd',
      }),
      'solana',
    );
    expect(getPoolOhlcv).toHaveBeenNthCalledWith(
      2,
      poolAddress,
      expect.objectContaining({
        timeframe: 'day',
        beforeTimestamp: page1[1]![0],
      }),
      'solana',
    );

    expect(syncRunUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'succeeded', apiRequests: 2 }),
      }),
    );
    expect(syncStateUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ nextCursor: null }),
      }),
    );
  });

  it('resumes backward pagination from a saved sync_states.nextCursor before_timestamp', async () => {
    const { poolAddress, tuples } = loadDailySampleTuples();
    const savedBefore = 1795564800;
    const { service, getPoolOhlcv } = createMocks({
      savedNextCursor: String(savedBefore),
    });

    getPoolOhlcv.mockResolvedValueOnce({
      data: {
        type: 'ohlcv_request_response',
        attributes: { ohlcv_list: [tuples[2]!] },
      },
    });

    const result = await service.syncDailyOhlcv('solana', poolAddress, {
      limitPerPage: 100,
    });

    expect(result.status).toBe('succeeded');
    expect(result.candlesUpserted).toBe(1);
    expect(getPoolOhlcv).toHaveBeenCalledWith(
      poolAddress,
      expect.objectContaining({ beforeTimestamp: savedBefore }),
      'solana',
    );
  });

  it('tracks empty HTTP 200 OHLCV responses as resultKind=empty separately from HTTP errors', async () => {
    const { poolAddress } = loadDailySampleTuples();
    const { service, getPoolOhlcv, syncRunUpdate } = createMocks();

    getPoolOhlcv.mockResolvedValueOnce({
      data: { type: 'ohlcv_request_response', attributes: { ohlcv_list: [] } },
    });

    const empty = await service.syncDailyOhlcv('solana', poolAddress);
    expect(empty.status).toBe('succeeded');
    expect(empty.resultKind).toBe('empty');
    expect(empty.candlesFetched).toBe(0);
    expect(syncRunUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'succeeded' }),
      }),
    );

    syncRunUpdate.mockClear();
    getPoolOhlcv.mockRejectedValueOnce(
      new CoinGeckoApiError('Upstream 503', 503, true),
    );
    await expect(service.syncDailyOhlcv('solana', poolAddress)).rejects.toThrow(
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

  it('OhlcvService returns the most recent N candles in ascending chronological order', async () => {
    const d1 = new Date('2026-12-01T00:00:00.000Z');
    const d2 = new Date('2026-12-02T00:00:00.000Z');
    const d3 = new Date('2026-12-03T00:00:00.000Z');

    const findMany = vi.fn().mockResolvedValue([
      // Returned in DESC order from Prisma
      {
        candleTime: d3,
        openUsd: '3',
        highUsd: '4',
        lowUsd: '2',
        closeUsd: '3.5',
        volumeUsd: '300',
      },
      {
        candleTime: d2,
        openUsd: '2',
        highUsd: '3',
        lowUsd: '1',
        closeUsd: '2.5',
        volumeUsd: '200',
      },
      {
        candleTime: d1,
        openUsd: '1',
        highUsd: '2',
        lowUsd: '0.5',
        closeUsd: '1.5',
        volumeUsd: '100',
      },
    ]);

    const prisma = {
      pool: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'pool-uuid-1',
          networkId: 'solana',
          address: 'PoolAddr11111111111111111111111111111111111',
        }),
      },
      poolOhlcvCandle: { findMany },
    } as unknown as PrismaService;

    const service = new OhlcvService(prisma);
    const res = await service.getPoolOhlcv(
      'solana',
      'PoolAddr11111111111111111111111111111111111',
      'day',
      3,
    );

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: { candleTime: 'desc' },
        take: 3,
      }),
    );
    expect(res.data.map((c) => c.candleTime)).toEqual([
      d1.toISOString(),
      d2.toISOString(),
      d3.toISOString(),
    ]);
  });
});
