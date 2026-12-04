import { Inject, Injectable } from '@nestjs/common';
import type {
  CohortAnalyticsResponse,
  CohortQuery,
  DexComparisonItem,
  DexComparisonResponse,
  OverviewResponse,
} from '@pooltrace/contracts';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/database/prisma.service';
import {
  classifyPoolActivity,
  computeActivityRate,
  computeMedianDecimalString,
  computePoolAgeDays,
} from '../../common/utils/activity-classifier';
import { PoolsService } from '../pools/pools.service';

const HighPrecisionDecimal = Prisma.Decimal.clone({ precision: 80 });

@Injectable()
export class AnalyticsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(PoolsService) private readonly poolsService: PoolsService,
  ) {}

  async getOverview(network = 'solana'): Promise<OverviewResponse> {
    const now = new Date();
    const thresholds = this.poolsService.getActiveThresholds();

    const [pools, dexes, eventGroups, earliestSnapshot, latestSync] =
      await Promise.all([
        this.prisma.pool.findMany({
          where: { networkId: network },
          include: {
            snapshots: {
              orderBy: { observedAt: 'desc' },
              take: 1,
            },
          },
        }),
        this.prisma.dex.findMany({
          where: { networkId: network },
        }),
        this.prisma.liquidityEvent.groupBy({
          by: ['kind'],
          where: { pool: { networkId: network, dex: { supportsLiquidityEvents: true } } },
          _sum: { volumeInUsd: true },
          _count: { _all: true },
        }),
        this.prisma.poolSnapshot.findFirst({
          where: { pool: { networkId: network } },
          orderBy: { observedAt: 'asc' },
          select: { observedAt: true },
        }),
        this.prisma.syncState.findFirst({
          where: { lastSuccessfulAt: { not: null } },
          orderBy: { lastSuccessfulAt: 'desc' },
          select: { lastSuccessfulAt: true },
        }),
      ]);

    let classifiablePools = 0;
    let activePools = 0;
    let observedReserveTotal = new HighPrecisionDecimal(0);
    let classifiable7d = 0;
    let active7d = 0;
    let classifiable30d = 0;
    let active30d = 0;

    for (const pool of pools) {
      const latest = pool.snapshots[0] ?? null;
      if (latest?.reserveUsd) {
        observedReserveTotal = observedReserveTotal.plus(
          latest.reserveUsd.toString(),
        );
      }

      const status = classifyPoolActivity(
        {
          reserveUsd: latest?.reserveUsd?.toString() ?? null,
          volume24hUsd: latest?.volume24hUsd?.toString() ?? null,
          buyCount24h: latest?.buyCount24h ?? null,
          sellCount24h: latest?.sellCount24h ?? null,
        },
        thresholds,
      );

      const ageDays = computePoolAgeDays(pool.poolCreatedAt, now);

      if (status !== 'unclassifiable') {
        classifiablePools += 1;
        if (status === 'active') {
          activePools += 1;
        }
        if (ageDays !== null && ageDays >= 7) {
          classifiable7d += 1;
          if (status === 'active') {
            active7d += 1;
          }
        }
        if (ageDays !== null && ageDays >= 30) {
          classifiable30d += 1;
          if (status === 'active') {
            active30d += 1;
          }
        }
      }
    }

    const addGroup = eventGroups.find((g) => g.kind === 'add');
    const removeGroup = eventGroups.find((g) => g.kind === 'remove');
    const grossAdds = new HighPrecisionDecimal(
      addGroup?._sum.volumeInUsd?.toString() ?? '0',
    );
    const grossRemovals = new HighPrecisionDecimal(
      removeGroup?._sum.volumeInUsd?.toString() ?? '0',
    );
    const netLpFlow = grossAdds.minus(grossRemovals);
    const eventCount =
      (addGroup?._count._all ?? 0) + (removeGroup?._count._all ?? 0);

    const eventSupportedDexIds = dexes
      .filter((d) => d.supportsLiquidityEvents)
      .map((d) => d.dexId);

    return {
      network,
      trackedPools: pools.length,
      classifiablePools,
      unclassifiablePools: pools.length - classifiablePools,
      activePools,
      activityRate7dPlus: computeActivityRate(active7d, classifiable7d),
      activityRate30dPlus: computeActivityRate(active30d, classifiable30d),
      observedReserveTotalUsd: observedReserveTotal.toFixed(2),
      lpEventFlow: {
        grossAddsUsd: grossAdds.toFixed(2),
        grossRemovalsUsd: grossRemovals.toFixed(2),
        netLpEventFlowUsd: netLpFlow.toFixed(2),
        eventCount,
        supportedDexIds: eventSupportedDexIds,
        windowLabel: 'All observed events on supported DEXs',
      },
      thresholds,
      coverage: {
        totalPools: pools.length,
        classifiablePools,
        unclassifiablePools: pools.length - classifiablePools,
        eventSupportedDexIds,
        eventHistoryStartNote:
          'Liquidity event history is available from May 2026 onwards for supported Solana DEXs (PumpSwap and Meteora DAMM v2).',
        snapshotCollectionStartAt:
          earliestSnapshot?.observedAt.toISOString() ?? null,
      },
      lastSuccessfulSyncAt: latestSync?.lastSuccessfulAt?.toISOString() ?? null,
      asOf: now.toISOString(),
    };
  }

  async getCohortAnalytics(
    query: CohortQuery,
  ): Promise<CohortAnalyticsResponse> {
    const now = new Date();
    const minAgeDays = query.age === '7d' ? 7 : 30;
    const thresholds = this.poolsService.getActiveThresholds();

    const pools = await this.prisma.pool.findMany({
      where: {
        networkId: query.network,
        ...(query.dex ? { dexId: query.dex } : {}),
      },
      include: {
        snapshots: {
          orderBy: { observedAt: 'desc' },
          take: 1,
        },
      },
    });

    const eligible = pools.filter((pool) => {
      const ageDays = computePoolAgeDays(pool.poolCreatedAt, now);
      return ageDays !== null && ageDays >= minAgeDays;
    });

    let classifiablePools = 0;
    let activePools = 0;

    for (const pool of eligible) {
      const latest = pool.snapshots[0] ?? null;
      const status = classifyPoolActivity(
        {
          reserveUsd: latest?.reserveUsd?.toString() ?? null,
          volume24hUsd: latest?.volume24hUsd?.toString() ?? null,
          buyCount24h: latest?.buyCount24h ?? null,
          sellCount24h: latest?.sellCount24h ?? null,
        },
        thresholds,
      );

      if (status !== 'unclassifiable') {
        classifiablePools += 1;
        if (status === 'active') {
          activePools += 1;
        }
      }
    }

    return {
      cohort: query.age === '7d' ? '7d+' : '30d+',
      network: query.network,
      dex: query.dex ?? null,
      totalPools: eligible.length,
      classifiablePools,
      unclassifiablePools: eligible.length - classifiablePools,
      activePools,
      activityRate: computeActivityRate(activePools, classifiablePools),
      thresholds,
      caveat:
        'Cross-sectional activity rate among pools currently aged >= the cohort threshold; not a continuous survival probability.',
      asOf: now.toISOString(),
    };
  }

  async getDexComparison(network = 'solana'): Promise<DexComparisonResponse> {
    const now = new Date();
    const thresholds = this.poolsService.getActiveThresholds();

    const dexes = await this.prisma.dex.findMany({
      where: { networkId: network },
      orderBy: [{ supportsLiquidityEvents: 'desc' }, { name: 'asc' }],
      include: {
        pools: {
          include: {
            snapshots: {
              orderBy: { observedAt: 'desc' },
              take: 1,
            },
          },
        },
      },
    });

    const items: DexComparisonItem[] = [];

    for (const dex of dexes) {
      let classifiablePools = 0;
      let activePools = 0;
      const reserves: number[] = [];
      const volumes: number[] = [];

      for (const pool of dex.pools) {
        const latest = pool.snapshots[0] ?? null;
        if (latest?.reserveUsd) {
          reserves.push(Number(latest.reserveUsd.toString()));
        }
        if (latest?.volume24hUsd) {
          volumes.push(Number(latest.volume24hUsd.toString()));
        }

        const status = classifyPoolActivity(
          {
            reserveUsd: latest?.reserveUsd?.toString() ?? null,
            volume24hUsd: latest?.volume24hUsd?.toString() ?? null,
            buyCount24h: latest?.buyCount24h ?? null,
            sellCount24h: latest?.sellCount24h ?? null,
          },
          thresholds,
        );

        if (status !== 'unclassifiable') {
          classifiablePools += 1;
          if (status === 'active') {
            activePools += 1;
          }
        }
      }

      let grossAddsUsd: string | null = null;
      let grossRemovalsUsd: string | null = null;
      let netLpEventFlowUsd: string | null = null;

      if (dex.supportsLiquidityEvents) {
        const sums = await this.prisma.liquidityEvent.groupBy({
          by: ['kind'],
          where: { pool: { networkId: network, dexId: dex.dexId } },
          _sum: { volumeInUsd: true },
        });
        const adds = new HighPrecisionDecimal(
          sums.find((s) => s.kind === 'add')?._sum.volumeInUsd?.toString() ?? '0',
        );
        const removals = new HighPrecisionDecimal(
          sums.find((s) => s.kind === 'remove')?._sum.volumeInUsd?.toString() ??
            '0',
        );
        grossAddsUsd = adds.toFixed(2);
        grossRemovalsUsd = removals.toFixed(2);
        netLpEventFlowUsd = adds.minus(removals).toFixed(2);
      }

      items.push({
        dexId: dex.dexId,
        dexName: dex.name,
        supportsLiquidityEvents: dex.supportsLiquidityEvents,
        totalPools: dex.pools.length,
        classifiablePools,
        unclassifiablePools: dex.pools.length - classifiablePools,
        activePools,
        activityRate: computeActivityRate(activePools, classifiablePools),
        medianReserveUsd: computeMedianDecimalString(reserves),
        medianVolume24hUsd: computeMedianDecimalString(volumes),
        grossAddsUsd,
        grossRemovalsUsd,
        netLpEventFlowUsd,
      });
    }

    return {
      network,
      thresholds,
      dexes: items,
      coverageNote:
        'LP event flows are computed only for DEXs with validated Liquidity Events endpoint coverage (PumpSwap and Meteora DAMM v2). Always evaluate sample sizes and unclassifiable counts before comparing DEXs.',
      asOf: now.toISOString(),
    };
  }
}
