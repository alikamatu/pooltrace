import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NotFoundException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { PoolDetailDtoSchema } from '@pooltrace/contracts';
import { describe, expect, it, vi } from 'vitest';
import type { AppEnvConfig } from '../../common/config/env.config';
import type { PrismaService } from '../../common/database/prisma.service';
import {
  CoinGeckoApiError,
  type CoinGeckoClient,
} from '../../integrations/coingecko/coingecko.client';
import type { CoinGeckoConfig } from '../../integrations/coingecko/coingecko.config';
import { CoinGeckoPoolDetailResponseSchema } from '../../integrations/coingecko/schemas/coingecko.schemas';
import {
  extractPoolCompositionFromPayload,
  PoolDetailSyncService,
} from './pool-detail-sync.service';
import { PoolUpsertService } from './pool-upsert.service';
import { PoolsService } from './pools.service';

const FIXTURES_DIR = resolve(process.cwd(), '../../tests/fixtures');

function loadPoolDetailFixture(index = 0) {
  const raw = JSON.parse(
    readFileSync(resolve(FIXTURES_DIR, 'pool-details-sample.json'), 'utf8'),
  ) as {
    results: Array<{
      target: { dexId: string; name: string; address: string };
      response: unknown;
    }>;
  };
  const entry = raw.results[index]!;
  return {
    target: entry.target,
    response: CoinGeckoPoolDetailResponseSchema.parse(entry.response),
  };
}

function createConfigServiceMock(): ConfigService<AppEnvConfig, true> {
  return {
    get: vi.fn((key: keyof AppEnvConfig) => {
      switch (key) {
        case 'ACTIVE_MIN_RESERVE_USD':
          return 1000;
        case 'ACTIVE_MIN_VOLUME_24H_USD':
          return 1000;
        case 'ACTIVE_MIN_TRANSACTIONS_24H':
          return 5;
        case 'SNAPSHOT_REFRESH_INTERVAL_MINUTES':
          return 120;
        default:
          return undefined;
      }
    }),
  } as unknown as ConfigService<AppEnvConfig, true>;
}

describe('extractPoolCompositionFromPayload', () => {
  it('extracts base/quote token balances, USD liquidity splits, locked pct, price change, and unique traders from real CoinGecko detail fixture', () => {
    const { response } = loadPoolDetailFixture(0);
    const observedAt = new Date('2026-12-04T21:30:00.000Z');

    const composition = extractPoolCompositionFromPayload(
      response.data,
      observedAt,
    );

    expect(composition).not.toBeNull();
    expect(composition?.baseTokenBalance).toBe('84574648.827168');
    expect(composition?.quoteTokenBalance).toBe('114.296407675');
    expect(composition?.baseTokenLiquidityUsd).toContain('7176.74709');
    expect(composition?.quoteTokenLiquidityUsd).toContain('7236.31230');
    expect(composition?.lockedLiquidityPct).toContain('0.0000000030495');
    expect(composition?.poolFeePct).toBeNull();
    expect(composition?.priceChange24hPct).toBe('122.534');
    expect(composition?.compositionObservedAt).toBe(observedAt.toISOString());
  });

  it('returns null when payload contains no extended attributes', () => {
    expect(extractPoolCompositionFromPayload(null)).toBeNull();
    expect(
      extractPoolCompositionFromPayload({
        attributes: { address: 'pool1', reserve_in_usd: '100' },
      }),
    ).toBeNull();
  });
});

describe('PoolDetailSyncService', () => {
  function createSyncMocks() {
    const syncStateUpsert = vi
      .fn()
      .mockResolvedValue({ id: '11111111-1111-1111-1111-111111111111' });
    const syncStateUpdate = vi.fn().mockResolvedValue({});
    const syncRunCreate = vi
      .fn()
      .mockResolvedValue({ id: '22222222-2222-2222-2222-222222222222' });
    const syncRunUpdate = vi.fn().mockResolvedValue({});
    const dexFindUnique = vi.fn().mockResolvedValue(null);
    const dexUpsert = vi.fn().mockResolvedValue({ id: 'dex-uuid-1' });
    const tokenUpsert = vi.fn(async (args: { create: { address: string } }) => ({
      id: `tok-${args.create.address}`,
      address: args.create.address,
    }));
    const poolUpsert = vi.fn(async (args: { create: { address: string } }) => ({
      id: '33333333-3333-3333-3333-333333333333',
      address: args.create.address,
    }));
    const snapshotUpsert = vi.fn().mockResolvedValue({
      id: '44444444-4444-4444-4444-444444444444',
    });

    const txClient = {
      token: { upsert: tokenUpsert },
      pool: { upsert: poolUpsert },
      poolSnapshot: { upsert: snapshotUpsert },
    };

    const prisma = {
      dex: { findUnique: dexFindUnique, upsert: dexUpsert },
      syncState: { upsert: syncStateUpsert, update: syncStateUpdate },
      syncRun: { create: syncRunCreate, update: syncRunUpdate },
      $transaction: vi.fn(async (arg: unknown) => {
        if (typeof arg === 'function') {
          return (arg as (tx: typeof txClient) => Promise<unknown>)(txClient);
        }
        return [];
      }),
    } as unknown as PrismaService;

    const getPoolDetail = vi.fn();
    const coinGeckoClient = { getPoolDetail } as unknown as CoinGeckoClient;
    const coinGeckoConfig = {
      networkId: 'solana',
      hasApiKey: () => true,
      getEventSupportedDexIds: () => ['pumpswap', 'meteora-damm-v2'],
    } as unknown as CoinGeckoConfig;

    const upsertService = new PoolUpsertService(prisma);
    const service = new PoolDetailSyncService(
      prisma,
      coinGeckoClient,
      coinGeckoConfig,
      upsertService,
    );

    return {
      service,
      getPoolDetail,
      dexUpsert,
      poolUpsert,
      snapshotUpsert,
      syncRunUpdate,
      syncStateUpsert,
    };
  }

  it('fetches live pool detail with composition, ensures DEX exists, persists bundle, and logs succeeded SyncRun', async () => {
    const { target, response } = loadPoolDetailFixture(0);
    const {
      service,
      getPoolDetail,
      dexUpsert,
      poolUpsert,
      snapshotUpsert,
      syncRunUpdate,
      syncStateUpsert,
    } = createSyncMocks();

    getPoolDetail.mockResolvedValueOnce(response);

    const result = await service.fetchAndPersistPoolDetail(
      'solana',
      target.address,
    );

    expect(result.status).toBe('succeeded');
    expect(result.poolAddress).toBe(target.address);
    expect(result.dexId).toBe('pumpswap');
    expect(result.composition?.baseTokenBalance).toBe('84574648.827168');
    expect(result.composition?.quoteTokenBalance).toBe('114.296407675');
    expect(dexUpsert).toHaveBeenCalledTimes(1);
    expect(poolUpsert).toHaveBeenCalledTimes(1);
    expect(snapshotUpsert).toHaveBeenCalledTimes(1);
    expect(syncStateUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { resourceKey: `pool-detail:solana:${target.address}` },
      }),
    );
    expect(syncRunUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'succeeded', apiRequests: 1 }),
      }),
    );
  });

  it('records failed SyncRun with redacted error message and rethrows on upstream failure', async () => {
    const { service, getPoolDetail, syncRunUpdate } = createSyncMocks();
    getPoolDetail.mockRejectedValueOnce(
      new CoinGeckoApiError(
        'Upstream failed x-cg-pro-api-key=CG-supersecret123',
        404,
        false,
      ),
    );

    await expect(
      service.fetchAndPersistPoolDetail(
        'solana',
        'MissingPoolAddress1111111111111111111111111',
      ),
    ).rejects.toThrow(CoinGeckoApiError);

    expect(syncRunUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'failed',
          errorCode: 'HTTP_404',
        }),
      }),
    );
    const callArg = syncRunUpdate.mock.calls[0]?.[0] as {
      data: { errorMessage: string };
    };
    expect(callArg.data.errorMessage).not.toContain('CG-supersecret123');
  });
});

describe('PoolsService.getPoolDetail', () => {
  it('returns enriched PoolDetailDto validated by schema and falls back to earlier snapshot composition when newest snapshot is from Megafilter', async () => {
    const { target, response } = loadPoolDetailFixture(0);
    const newerObservedAt = new Date('2026-12-04T21:20:00.000Z');
    const detailObservedAt = new Date('2026-12-04T21:10:00.000Z');

    const prisma = {
      pool: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
          networkId: 'solana',
          address: target.address,
          dexId: 'pumpswap',
          name: 'Jesus / SOL',
          poolCreatedAt: new Date('2026-12-04T17:55:52.000Z'),
          firstSeenAt: new Date('2026-12-04T18:00:00.000Z'),
          lastSeenAt: newerObservedAt,
          eventCoverageStartAt: null,
          dex: {
            dexId: 'pumpswap',
            name: 'PumpSwap',
            supportsLiquidityEvents: true,
          },
          baseToken: {
            address: 'BaseTokenAddress1111111111111111111111111',
            name: 'Jesus',
            symbol: 'JESUS',
            decimals: 6,
            imageUrl: null,
          },
          quoteToken: {
            address: 'So11111111111111111111111111111111111111112',
            name: 'Wrapped SOL',
            symbol: 'SOL',
            decimals: 9,
            imageUrl: null,
          },
          snapshots: [
            {
              id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
              observedAt: newerObservedAt,
              reserveUsd: '14500.00',
              fdvUsd: '76000.00',
              marketCapUsd: null,
              baseTokenPriceUsd: '0.00009',
              quoteTokenPriceUsd: '63.5',
              volume24hUsd: '50000.00',
              buyCount24h: 120,
              sellCount24h: 80,
              buyers24h: 90,
              sellers24h: 60,
              rawPayload: {
                attributes: {
                  price_change_percentage: { h24: '140.0' },
                  transactions: { h24: { unique_traders: 110 } },
                },
              },
            },
            {
              id: 'cccccccc-cccc-cccc-cccc-cccccccccccc',
              observedAt: detailObservedAt,
              reserveUsd: '14413.0594',
              fdvUsd: '75770.76524',
              marketCapUsd: null,
              baseTokenPriceUsd: '0.0000894',
              quoteTokenPriceUsd: '63.435',
              volume24hUsd: '49000.00',
              buyCount24h: 110,
              sellCount24h: 75,
              buyers24h: 85,
              sellers24h: 55,
              rawPayload: response.data,
            },
          ],
          _count: {
            snapshots: 2,
            liquidityEvents: 4,
            ohlcvCandles: 12,
          },
        }),
      },
      syncState: {
        findMany: vi.fn().mockResolvedValue([
          { resourceKey: 'pool-events:solana:' + target.address, lastSuccessfulAt: new Date('2026-12-04T21:30:00.000Z') },
        ]),
      },
      poolOhlcvCandle: {
        aggregate: vi.fn().mockResolvedValue({
          _count: { _all: 2 },
          _min: { candleTime: new Date('2026-12-01T00:00:00.000Z') },
          _max: { candleTime: new Date('2026-12-03T00:00:00.000Z') },
        }),
      },
      // Window totals from liquidity_events_priced: same for every window here —
      // 2 priced adds, 1 remove with no USD value.
      $queryRaw: vi.fn().mockResolvedValue(
        [0, 7, 30].map((days) => ({
          pool_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', days,
          adds: 2n, adds_usd: '150.25', removes: 1n, removes_usd: null, unpriced: 1n,
          repriced: 0n, excluded: 0n, adjusted_stated_usd: null, adjusted_effective_usd: null,
        })),
      ),
      // Snapshots inside the 24h activity window, newest first.
      poolSnapshot: {
        findMany: vi.fn().mockResolvedValue([
          { poolId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', observedAt: newerObservedAt, reserveUsd: '14500.00', volume24hUsd: '50000.00', buyCount24h: 120, sellCount24h: 80 },
          { poolId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', observedAt: detailObservedAt, reserveUsd: '14413.0594', volume24hUsd: '49000.00', buyCount24h: 110, sellCount24h: 75 },
        ]),
      },
    } as unknown as PrismaService;

    // Pin "now" just after the fixture snapshots so they stay inside the 24h window.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-04T22:00:00.000Z'));
    const service = new PoolsService(prisma, createConfigServiceMock());
    const detail = await service.getPoolDetail('solana', target.address).finally(() => vi.useRealTimers());

    const parsed = PoolDetailDtoSchema.parse(detail);
    expect(parsed.activityStatus).toBe('active');
    expect(parsed.analytics).toMatchObject({
      snapshot: { status: 'fresh', snapshotCount: 2 },
      coverage: { dailyCandles: 2, missingDailyCandles: 1, eventsLastSyncedAt: '2026-12-04T21:30:00.000Z', ohlcvLastSyncedAt: null },
    });
    const observed = parsed.analytics.lpFlow.find((w) => w.window === 'observed')!;
    expect(observed).toMatchObject({
      coverage: 'covered',
      outcome: 'events',
      amounts: { adds: { count: 2, usd: '150.25' }, removes: { count: 1, usd: '0' }, unpricedEvents: 1, usdComplete: false },
    });
    expect(parsed.analytics.flags.map((f) => f.code)).toEqual(expect.arrayContaining(['OHLCV_NOT_SYNCED', 'OHLCV_GAPS']));
    expect(parsed.activity).toMatchObject({
      reason: null,
      failedCriteria: [],
      snapshotObservedAt: newerObservedAt.toISOString(),
      snapshotAgeMinutes: 40,
      usedEarlierSnapshot: false,
      inputs: { reserveUsd: '14500.00', volume24hUsd: '50000.00', transactions24h: 200 },
    });
    expect(parsed.transactions24h).toBe(200);
    expect(parsed.counts).toEqual({
      snapshots: 2,
      liquidityEvents: 4,
      ohlcvCandles: 12,
    });
    expect(parsed.composition?.baseTokenBalance).toBe('84574648.827168');
    expect(parsed.composition?.compositionObservedAt).toBe(
      detailObservedAt.toISOString(),
    );
    // Latest Megafilter snapshot overrides 24h price change & unique traders
    expect(parsed.composition?.priceChange24hPct).toBe('140.0');
    expect(parsed.composition?.uniqueTraders24h).toBe(110);
  });

  it('delegates to PoolDetailSyncService when refresh=true and maps upstream 404 to NotFoundException', async () => {
    const prisma = {
      pool: { findUnique: vi.fn().mockResolvedValue(null) },
    } as unknown as PrismaService;
    const detailSync = {
      fetchAndPersistPoolDetail: vi
        .fn()
        .mockRejectedValueOnce(new CoinGeckoApiError('Not found', 404, false)),
    } as unknown as PoolDetailSyncService;

    const service = new PoolsService(
      prisma,
      createConfigServiceMock(),
      detailSync,
    );

    await expect(
      service.getPoolDetail(
        'solana',
        'UnknownPoolAddress1111111111111111111111111',
        { refresh: true },
      ),
    ).rejects.toThrow(NotFoundException);
    expect(detailSync.fetchAndPersistPoolDetail).toHaveBeenCalledWith(
      'solana',
      'UnknownPoolAddress1111111111111111111111111',
    );
  });
});
