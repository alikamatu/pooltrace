import { Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  ActiveThresholds,
  PoolActivityDetail,
  PoolAnalyticsSummary,
  PoolCompositionDto,
  PoolDetailDto,
  PoolListQuery,
  PoolListResponse,
  PoolSnapshotDto,
  PoolSummaryDto,
} from '@pooltrace/contracts';
import type { Prisma } from '@prisma/client';
import { AnalyticsRepository } from '../analytics/repositories/analytics.repository';
import { FLOW_WINDOWS } from '../analytics/calculations/liquidity-flow';
import { defaultFreshnessPolicy } from '../analytics/calculations/readiness';
import { buildPoolAnalytics } from './pool-analytics';
import { poolSearchWhere } from './pool-search';
import type { AppEnvConfig } from '../../common/config/env.config';
import { PrismaService } from '../../common/database/prisma.service';
import {
  computePoolAgeDays,
  computeTransactions24h,
} from '../../common/utils/activity-classifier';
import {
  classifyFromSnapshots,
  type SnapshotCandidate,
} from '../analytics/calculations/activity-classification';
import {
  snapshotMaxAgeFromConfig,
  thresholdsFromConfig,
} from '../analytics/services/activity-thresholds.service';
import { CoinGeckoApiError } from '../../integrations/coingecko/coingecko.client';
import {
  extractPoolCompositionFromPayload,
  PoolDetailSyncService,
} from './pool-detail-sync.service';

export interface GetPoolDetailOptions {
  refresh?: boolean;
}

const POOL_SUMMARY_SELECT = {
  id: true,
  networkId: true,
  address: true,
  dexId: true,
  name: true,
  poolCreatedAt: true,
  firstSeenAt: true,
  lastSeenAt: true,
  eventCoverageStartAt: true,
  dex: {
    select: {
      name: true,
      supportsLiquidityEvents: true,
    },
  },
  baseToken: {
    select: {
      address: true,
      name: true,
      symbol: true,
      decimals: true,
      imageUrl: true,
    },
  },
  quoteToken: {
    select: {
      address: true,
      name: true,
      symbol: true,
      decimals: true,
      imageUrl: true,
    },
  },
  snapshots: {
    orderBy: { observedAt: 'desc' as const },
    take: 1,
    select: {
      id: true,
      observedAt: true,
      reserveUsd: true,
      fdvUsd: true,
      marketCapUsd: true,
      baseTokenPriceUsd: true,
      quoteTokenPriceUsd: true,
      volume24hUsd: true,
      buyCount24h: true,
      sellCount24h: true,
      buyers24h: true,
      sellers24h: true,
    },
  },
} satisfies Prisma.PoolSelect;

type PoolSummaryRow = Prisma.PoolGetPayload<{
  select: typeof POOL_SUMMARY_SELECT;
}>;

@Injectable()
export class PoolsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ConfigService)
    private readonly configService: ConfigService<AppEnvConfig, true>,
    @Optional()
    @Inject(PoolDetailSyncService)
    private readonly poolDetailSyncService?: PoolDetailSyncService,
  ) {
    this.analyticsRepo = new AnalyticsRepository(prisma);
  }

  /** Query layer shared with analytics (needs only Prisma). */
  private readonly analyticsRepo: AnalyticsRepository;

  getActiveThresholds(): ActiveThresholds {
    return thresholdsFromConfig(this.configService);
  }

  /**
   * Classifies pools from their latest valid snapshot (same rules as
   * analytics): only snapshots from the last 24h are eligible, and the newest
   * one with all inputs present wins.
   */
  private async classifyPoolIds(
    pools: Array<{ id: string; latestObservedAt: Date | null }>,
    thresholds: ActiveThresholds,
    asOf: Date,
  ): Promise<Map<string, PoolActivityDetail>> {
    const maxAge = snapshotMaxAgeFromConfig(this.configService);
    const since = new Date(asOf.getTime() - maxAge * 60_000);
    const snapshots = pools.length
      ? await this.prisma.poolSnapshot.findMany({
          where: {
            poolId: { in: pools.map((p) => p.id) },
            observedAt: { gte: since, lte: asOf },
          },
          orderBy: { observedAt: 'desc' },
          select: {
            poolId: true,
            observedAt: true,
            reserveUsd: true,
            volume24hUsd: true,
            buyCount24h: true,
            sellCount24h: true,
          },
        })
      : [];
    const byPool = new Map<string, SnapshotCandidate[]>();
    for (const snap of snapshots) {
      const candidate: SnapshotCandidate = {
        observedAt: snap.observedAt,
        reserveUsd: snap.reserveUsd?.toString() ?? null,
        volume24hUsd: snap.volume24hUsd?.toString() ?? null,
        buyCount24h: snap.buyCount24h,
        sellCount24h: snap.sellCount24h,
      };
      const list = byPool.get(snap.poolId);
      if (list) list.push(candidate);
      else byPool.set(snap.poolId, [candidate]);
    }
    return new Map(
      pools.map((p) => [
        p.id,
        classifyFromSnapshots(byPool.get(p.id) ?? [], p.latestObservedAt, thresholds, asOf, maxAge),
      ]),
    );
  }

  async listPools(query: PoolListQuery): Promise<PoolListResponse> {
    const now = new Date();
    const thresholds = this.getActiveThresholds();

    const createdFilter: Prisma.DateTimeNullableFilter = {};
    if (query.ageMinDays !== undefined) {
      createdFilter.lte = new Date(now.getTime() - query.ageMinDays * 86_400_000);
    }
    if (query.ageMaxDays !== undefined) {
      createdFilter.gte = new Date(now.getTime() - query.ageMaxDays * 86_400_000);
    }

    const where: Prisma.PoolWhereInput = {
      networkId: query.network,
      ...(query.dex ? { dexId: query.dex } : {}),
      ...(query.ageMinDays !== undefined || query.ageMaxDays !== undefined
        ? { poolCreatedAt: createdFilter }
        : {}),
      ...poolSearchWhere(query.search),
    };

    const rows = await this.prisma.pool.findMany({
      where,
      select: POOL_SUMMARY_SELECT,
      orderBy: [{ poolCreatedAt: 'desc' }, { firstSeenAt: 'desc' }],
    });

    const activity = await this.classifyPoolIds(
      rows.map((r) => ({ id: r.id, latestObservedAt: r.snapshots[0]?.observedAt ?? null })),
      thresholds,
      now,
    );
    let mapped = rows.map((row) => this.mapPoolSummary(row, activity.get(row.id)!, now));

    if (query.ageMinDays !== undefined) {
      mapped = mapped.filter(
        (pool) => pool.ageDays !== null && pool.ageDays >= query.ageMinDays!,
      );
    }
    if (query.ageMaxDays !== undefined) {
      mapped = mapped.filter(
        (pool) => pool.ageDays !== null && pool.ageDays <= query.ageMaxDays!,
      );
    }
    if (query.minReserveUsd !== undefined) {
      mapped = mapped.filter((pool) => {
        const val = pool.latestSnapshot?.reserveUsd;
        return val !== null && val !== undefined && Number(val) >= query.minReserveUsd!;
      });
    }
    if (query.minVolume24hUsd !== undefined) {
      mapped = mapped.filter((pool) => {
        const val = pool.latestSnapshot?.volume24hUsd;
        return (
          val !== null && val !== undefined && Number(val) >= query.minVolume24hUsd!
        );
      });
    }
    if (query.minTransactions24h !== undefined) {
      mapped = mapped.filter(
        (pool) =>
          pool.transactions24h !== null &&
          pool.transactions24h >= query.minTransactions24h!,
      );
    }
    if (query.hasLiquidityEvents !== undefined) {
      const want = query.hasLiquidityEvents === 'true';
      mapped = mapped.filter((pool) => pool.supportsLiquidityEvents === want);
    }
    if (query.status) {
      mapped = mapped.filter((pool) => pool.activityStatus === query.status);
    }

    mapped.sort((a, b) => this.comparePools(a, b, query.sort, query.order));

    const total = mapped.length;
    const totalPages = total === 0 ? 0 : Math.ceil(total / query.limit);
    const offset = (query.page - 1) * query.limit;
    const pageData = mapped.slice(offset, offset + query.limit);

    return {
      data: pageData,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages,
      },
      asOf: now.toISOString(),
    };
  }

  async getPoolDetail(
    network: string,
    address: string,
    options: GetPoolDetailOptions = {},
  ): Promise<PoolDetailDto> {
    if (options.refresh && this.poolDetailSyncService) {
      try {
        await this.poolDetailSyncService.fetchAndPersistPoolDetail(
          network,
          address,
        );
      } catch (error: unknown) {
        if (error instanceof CoinGeckoApiError && error.statusCode === 404) {
          throw new NotFoundException(
            `Pool ${address} on network ${network} was not found.`,
          );
        }
        throw error;
      }
    }

    const now = new Date();
    const row = await this.prisma.pool.findUnique({
      where: {
        networkId_address: {
          networkId: network,
          address,
        },
      },
      include: {
        dex: true,
        baseToken: true,
        quoteToken: true,
        snapshots: {
          orderBy: { observedAt: 'desc' },
          take: 5,
        },
        _count: {
          select: {
            snapshots: true,
            liquidityEvents: true,
            ohlcvCandles: true,
          },
        },
      },
    });

    if (!row) {
      throw new NotFoundException(
        `Pool ${address} on network ${network} was not found.`,
      );
    }

    const composition = this.resolvePoolComposition(row.snapshots);
    const [activity, analytics] = await Promise.all([
      this.classifyPoolIds(
        [{ id: row.id, latestObservedAt: row.snapshots[0]?.observedAt ?? null }],
        this.getActiveThresholds(),
        now,
      ),
      this.loadPoolAnalytics(row, now),
    ]);

    return {
      ...this.mapPoolSummary(row, activity.get(row.id)!, now),
      composition,
      counts: {
        snapshots: row._count.snapshots,
        liquidityEvents: row._count.liquidityEvents,
        ohlcvCandles: row._count.ohlcvCandles,
      },
      analytics,
      asOf: now.toISOString(),
    };
  }

  /**
   * Loads the facts behind a pool's analytics summary with plain Prisma
   * queries: sync times, per-window LP totals and daily candle coverage.
   */
  private async loadPoolAnalytics(
    row: {
      id: string;
      networkId: string;
      address: string;
      poolCreatedAt: Date | null;
      eventCoverageStartAt: Date | null;
      dex: { supportsLiquidityEvents: boolean };
      snapshots: Array<{ observedAt: Date }>;
      _count: { snapshots: number };
    },
    asOf: Date,
  ): Promise<PoolAnalyticsSummary> {
    const eventsKey = `pool-events:${row.networkId}:${row.address}`;
    const ohlcvKey = `pool-ohlcv:${row.networkId}:${row.address}:day`;
    const [states, candles, windowRows] = await Promise.all([
      this.prisma.syncState.findMany({
        where: { resourceKey: { in: [eventsKey, ohlcvKey] } },
        select: { resourceKey: true, lastSuccessfulAt: true },
      }),
      this.prisma.poolOhlcvCandle.aggregate({
        where: { poolId: row.id, timeframe: 'day', candleTime: { lte: asOf } },
        _count: { _all: true },
        _min: { candleTime: true },
        _max: { candleTime: true },
      }),
      // Same priced, price-checked window totals as /analytics/liquidity-flow.
      this.analyticsRepo.findPoolEventWindows(
        { network: row.networkId, asOf, poolAddress: row.address },
        FLOW_WINDOWS.map((w) => w.days),
      ),
    ]);
    const syncedAt = (key: string) => {
      const at = states.find((st) => st.resourceKey === key)?.lastSuccessfulAt ?? null;
      return at && at.getTime() <= asOf.getTime() ? at : null;
    };
    const windows = windowRows
      .filter((r) => r.poolId === row.id)
      .map(({ poolId: _poolId, ...rest }) => rest);
    return buildPoolAnalytics(
      {
        poolCreatedAt: row.poolCreatedAt,
        eventCoverageStartAt: row.eventCoverageStartAt,
        supportsLiquidityEvents: row.dex.supportsLiquidityEvents,
        eventsLastSyncedAt: syncedAt(eventsKey),
        ohlcvLastSyncedAt: syncedAt(ohlcvKey),
        latestSnapshotAt: row.snapshots[0]?.observedAt ?? null,
        snapshotCount: row._count.snapshots,
        windows,
        candles: {
          count: candles._count._all,
          first: candles._min.candleTime,
          last: candles._max.candleTime,
        },
      },
      asOf,
      defaultFreshnessPolicy(this.configService.get('SNAPSHOT_REFRESH_INTERVAL_MINUTES', { infer: true })),
    );
  }

  private resolvePoolComposition(
    snapshots: Array<{ observedAt: Date; rawPayload: Prisma.JsonValue }>,
  ): PoolCompositionDto | null {
    if (snapshots.length === 0) {
      return null;
    }

    const latestExtracted = extractPoolCompositionFromPayload(
      snapshots[0]!.rawPayload,
      snapshots[0]!.observedAt,
    );

    if (latestExtracted?.compositionObservedAt) {
      return latestExtracted;
    }

    for (let i = 1; i < snapshots.length; i += 1) {
      const candidate = extractPoolCompositionFromPayload(
        snapshots[i]!.rawPayload,
        snapshots[i]!.observedAt,
      );
      if (candidate?.compositionObservedAt) {
        return {
          ...candidate,
          priceChange24hPct:
            latestExtracted?.priceChange24hPct ?? candidate.priceChange24hPct,
          uniqueTraders24h:
            latestExtracted?.uniqueTraders24h ?? candidate.uniqueTraders24h,
        };
      }
    }

    return latestExtracted;
  }

  private mapPoolSummary(
    row: PoolSummaryRow,
    activity: PoolActivityDetail,
    now: Date,
  ): PoolSummaryDto {
    const latest = row.snapshots[0] ?? null;
    const latestSnapshot: PoolSnapshotDto | null = latest
      ? {
          id: latest.id,
          observedAt: latest.observedAt.toISOString(),
          reserveUsd: latest.reserveUsd?.toString() ?? null,
          fdvUsd: latest.fdvUsd?.toString() ?? null,
          marketCapUsd: latest.marketCapUsd?.toString() ?? null,
          baseTokenPriceUsd: latest.baseTokenPriceUsd?.toString() ?? null,
          quoteTokenPriceUsd: latest.quoteTokenPriceUsd?.toString() ?? null,
          volume24hUsd: latest.volume24hUsd?.toString() ?? null,
          buyCount24h: latest.buyCount24h,
          sellCount24h: latest.sellCount24h,
          buyers24h: latest.buyers24h,
          sellers24h: latest.sellers24h,
        }
      : null;

    const transactions24h = computeTransactions24h(
      latestSnapshot?.buyCount24h,
      latestSnapshot?.sellCount24h,
    );


    return {
      id: row.id,
      networkId: row.networkId,
      address: row.address,
      dexId: row.dexId,
      dexName: row.dex.name,
      supportsLiquidityEvents: row.dex.supportsLiquidityEvents,
      name: row.name,
      baseToken: row.baseToken
        ? {
            address: row.baseToken.address,
            name: row.baseToken.name,
            symbol: row.baseToken.symbol,
            decimals: row.baseToken.decimals,
            imageUrl: row.baseToken.imageUrl,
          }
        : null,
      quoteToken: row.quoteToken
        ? {
            address: row.quoteToken.address,
            name: row.quoteToken.name,
            symbol: row.quoteToken.symbol,
            decimals: row.quoteToken.decimals,
            imageUrl: row.quoteToken.imageUrl,
          }
        : null,
      poolCreatedAt: row.poolCreatedAt?.toISOString() ?? null,
      ageDays: computePoolAgeDays(row.poolCreatedAt, now),
      firstSeenAt: row.firstSeenAt.toISOString(),
      lastSeenAt: row.lastSeenAt.toISOString(),
      eventCoverageStartAt: row.eventCoverageStartAt?.toISOString() ?? null,
      latestSnapshot,
      transactions24h,
      activityStatus: activity.status,
      activity,
    };
  }

  private comparePools(
    a: PoolSummaryDto,
    b: PoolSummaryDto,
    sort: PoolListQuery['sort'],
    order: PoolListQuery['order'],
  ): number {
    const direction = order === 'asc' ? 1 : -1;
    const getSortVal = (pool: PoolSummaryDto): number => {
      switch (sort) {
        case 'createdAt':
          return pool.poolCreatedAt ? Date.parse(pool.poolCreatedAt) : -1;
        case 'reserveUsd':
          return pool.latestSnapshot?.reserveUsd !== null &&
            pool.latestSnapshot?.reserveUsd !== undefined
            ? Number(pool.latestSnapshot.reserveUsd)
            : -1;
        case 'volume24hUsd':
          return pool.latestSnapshot?.volume24hUsd !== null &&
            pool.latestSnapshot?.volume24hUsd !== undefined
            ? Number(pool.latestSnapshot.volume24hUsd)
            : -1;
        case 'transactions24h':
          return pool.transactions24h ?? -1;
        case 'lastSeenAt':
          return Date.parse(pool.lastSeenAt);
      }
    };

    const diff = getSortVal(a) - getSortVal(b);
    return diff === 0 ? a.address.localeCompare(b.address) : diff * direction;
  }
}
