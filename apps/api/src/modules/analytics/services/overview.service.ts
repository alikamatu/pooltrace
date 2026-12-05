import { Inject, Injectable } from '@nestjs/common';
import type { CohortKey, OverviewQuery, OverviewResponse } from '@pooltrace/contracts';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../common/database/prisma.service';
import { LP_EVENT_HISTORY_FLOOR_UTC } from '../../../common/utils/lp-event-history';
import { buildCohortReport } from '../calculations/cohorts';
import { aggregateFlows } from '../calculations/liquidity-flow';
import type { AnalyticsScope } from '../repositories/analytics.repository';
import { ActivityThresholdsService } from './activity-thresholds.service';
import { AnalyticsScopeService } from './analytics-scope.service';
import { CoverageAnalyticsService } from './coverage-analytics.service';
import { LiquidityFlowService } from './liquidity-flow.service';
import { PoolActivityService, summarizeActivity } from './pool-activity.service';

const D = Prisma.Decimal.clone({ precision: 100 });

/**
 * Aggregate market overview. Composes the other analytics services so every
 * headline figure uses the same definitions as its detailed endpoint.
 */
@Injectable()
export class OverviewService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(PoolActivityService) private readonly poolActivity: PoolActivityService,
    @Inject(LiquidityFlowService) private readonly flows: LiquidityFlowService,
    @Inject(CoverageAnalyticsService) private readonly coverage: CoverageAnalyticsService,
    @Inject(ActivityThresholdsService) private readonly thresholds: ActivityThresholdsService,
    @Inject(AnalyticsScopeService) private readonly scope: AnalyticsScopeService,
  ) {}

  /** GET /overview */
  async getOverview(query: OverviewQuery): Promise<OverviewResponse> {
    const asOf = await this.scope.resolveScope(query.network, undefined, query.asOf);
    const { thresholds, source } = this.thresholds.resolve(query);
    const scope: AnalyticsScope = { network: query.network, asOf };

    const [classified, flowItems, dexes, earliestSnapshot, latestSync, readiness] = await Promise.all([
      this.poolActivity.classifyPools(scope, thresholds),
      this.flows.loadFlowItems(scope),
      this.prisma.dex.findMany({ where: { networkId: query.network } }),
      this.prisma.poolSnapshot.findFirst({
        where: { pool: { networkId: query.network }, observedAt: { lte: asOf } },
        orderBy: { observedAt: 'asc' },
        select: { observedAt: true },
      }),
      this.prisma.syncState.findFirst({
        where: { lastSuccessfulAt: { not: null, lte: asOf } },
        orderBy: { lastSuccessfulAt: 'desc' },
        select: { lastSuccessfulAt: true },
      }),
      this.coverage.getDataReadiness(query.network, asOf),
    ]);

    const activity = summarizeActivity(classified.map((c) => c.activity));
    const classifiable = activity.active + activity.inactive;
    let reserveTotal = new D(0);
    for (const { pool } of classified) {
      if (pool.reserveUsd) reserveTotal = reserveTotal.plus(pool.reserveUsd);
    }
    // 24h volume from the snapshot each pool was classified on, so stale 24h
    // figures (older than snapshotMaxAgeMinutes) never inflate the total.
    let volumeTotal = new D(0);
    let volumeCounted = 0;
    for (const { activity: a } of classified) {
      if (a.snapshotObservedAt === null || a.inputs.volume24hUsd === null) continue;
      volumeTotal = volumeTotal.plus(a.inputs.volume24hUsd);
      volumeCounted += 1;
    }
    const { cells } = buildCohortReport(classified, asOf, [], {
      staleAfterMinutes: this.scope.staleAfterMinutes(),
    });
    const cell = (k: CohortKey) => cells.find((c) => c.cohort === k)!;
    const eventDexIds = dexes.filter((d) => d.supportsLiquidityEvents).map((d) => d.dexId);
    const observed = aggregateFlows('observed', null, flowItems);

    return {
      network: query.network,
      trackedPools: classified.length,
      classifiablePools: classifiable,
      unclassifiablePools: activity.unclassifiable,
      activePools: activity.active,
      activityRate7dPlus: cell('7dPlus').activityRatePct,
      activityRate30dPlus: cell('30dPlus').activityRatePct,
      activityRate7dPlusStatus: cell('7dPlus').dataStatus,
      activityRate30dPlusStatus: cell('30dPlus').dataStatus,
      observedReserveTotalUsd: reserveTotal.toFixed(2),
      volume24h: {
        totalUsd: volumeTotal.toFixed(2),
        poolsCounted: volumeCounted,
        poolsWithoutVolume: classified.length - volumeCounted,
      },
      lpEventFlow: {
        grossAddsUsd: new D(observed.totals.adds.usd).toFixed(2),
        grossRemovalsUsd: new D(observed.totals.removes.usd).toFixed(2),
        netLpEventFlowUsd: new D(observed.totals.netUsd).toFixed(2),
        eventCount: observed.totals.eventCount,
        supportedDexIds: eventDexIds,
        windowLabel: `All observed events on ${observed.coveredPools} pools with complete LP-event history`,
      },
      thresholds,
      thresholdsSource: source,
      coverage: {
        totalPools: classified.length,
        classifiablePools: classifiable,
        unclassifiablePools: activity.unclassifiable,
        eventSupportedDexIds: eventDexIds,
        eventHistoryStartNote: `Liquidity event history is available from ${LP_EVENT_HISTORY_FLOOR_UTC.toISOString().slice(0, 10)} onwards for supported Solana DEXs (PumpSwap and Meteora DAMM v2).`,
        snapshotCollectionStartAt: earliestSnapshot?.observedAt.toISOString() ?? null,
      },
      lastSuccessfulSyncAt: latestSync?.lastSuccessfulAt?.toISOString() ?? null,
      activity,
      snapshotMaxAgeMinutes: this.poolActivity.snapshotMaxAgeMinutes(),
      cohorts: cells,
      lpFlowCoverage: observed,
      dataQuality: {
        snapshotFreshness: readiness.snapshotFreshness.find((f) => f.dexId === null)!,
        warnings: readiness.warnings,
      },
      asOf: asOf.toISOString(),
    };
  }
}
