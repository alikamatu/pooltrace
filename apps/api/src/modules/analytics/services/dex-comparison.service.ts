import { Inject, Injectable } from '@nestjs/common';
import type { DexComparisonItem, DexComparisonResponse, PoolFlowItem } from '@pooltrace/contracts';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../common/database/prisma.service';
import {
  buildCohortCell,
  COHORT_DEFS,
  cohortDataStatus,
  MIN_SAMPLE_SIZE,
  wilsonInterval,
} from '../calculations/cohorts';
import { pairwiseComparisons } from '../calculations/dex-comparison';
import { aggregateFlows, FLOW_WINDOWS } from '../calculations/liquidity-flow';
import { classifySnapshotFreshness, medianDecimal, share } from '../calculations/readiness';
import type { ComparisonQueryDto } from '../dto/comparison-query.dto';
import type { AnalyticsScope } from '../repositories/analytics.repository';
import { ActivityThresholdsService } from './activity-thresholds.service';
import { AnalyticsScopeService } from './analytics-scope.service';
import { LiquidityFlowService } from './liquidity-flow.service';
import { PoolActivityService, summarizeActivity, type ClassifiedPool } from './pool-activity.service';

const D = Prisma.Decimal.clone({ precision: 100 });
const isString = (v: string | null): v is string => v !== null;
const roundOrNull = (v: string | null) => (v === null ? null : new D(v).toFixed(2));

/**
 * DEX comparison: the same activity, cohort and LP-flow definitions applied per
 * DEX, plus pairwise activity-rate comparisons with a verdict only when the
 * evidence supports one.
 */
@Injectable()
export class DexComparisonService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(PoolActivityService) private readonly poolActivity: PoolActivityService,
    @Inject(LiquidityFlowService) private readonly flows: LiquidityFlowService,
    @Inject(ActivityThresholdsService) private readonly thresholds: ActivityThresholdsService,
    @Inject(AnalyticsScopeService) private readonly scope: AnalyticsScopeService,
  ) {}

  /** GET /analytics/dex-comparison */
  async getDexComparison(query: ComparisonQueryDto): Promise<DexComparisonResponse> {
    const asOf = await this.scope.resolveScope(query.network, undefined, query.asOf);
    const { thresholds, source } = this.thresholds.resolve(query);
    const scope: AnalyticsScope = { network: query.network, asOf };
    const [dexes, classified, flowItems] = await Promise.all([
      this.prisma.dex.findMany({
        where: { networkId: query.network },
        orderBy: [{ supportsLiquidityEvents: 'desc' }, { name: 'asc' }],
      }),
      this.poolActivity.classifyPools(scope, thresholds),
      this.flows.loadFlowItems(scope),
    ]);
    const options = { staleAfterMinutes: this.scope.staleAfterMinutes() };

    const items: DexComparisonItem[] = [];
    for (const dex of dexes) {
      const pools = classified.filter((c) => c.pool.dexId === dex.dexId);
      if (!pools.length && !query.includeEmpty) continue;
      items.push(dexItem(dex, pools, flowItems.filter((f) => f.dexId === dex.dexId), asOf, options));
    }

    return {
      network: query.network,
      thresholds,
      thresholdsSource: source,
      dexes: items,
      comparisons: pairwiseComparisons(items),
      coverageNote:
        'LP event flows are computed only for DEXs with validated Liquidity Events endpoint coverage (PumpSwap and Meteora DAMM v2) and only over pools whose event history is fully ingested. ' +
        `Comparisons give a verdict only when both samples have at least ${MIN_SAMPLE_SIZE} classifiable pools and the 95% interval of the difference excludes zero; they describe the tracked sample, not each DEX as a whole.`,
      asOf: asOf.toISOString(),
    };
  }
}

export function dexItem(
  dex: { dexId: string; name: string; supportsLiquidityEvents: boolean },
  pools: ClassifiedPool[],
  flows: PoolFlowItem[],
  asOf: Date,
  options: { staleAfterMinutes: number },
): DexComparisonItem {
  const summary = summarizeActivity(pools.map((p) => p.activity));
  const n = summary.active + summary.inactive;
  const observed = dex.supportsLiquidityEvents ? aggregateFlows('observed', dex.dexId, flows) : null;
  const freshness = { staleAfterMinutes: options.staleAfterMinutes, expiredAfterMinutes: 1440 };
  const fresh = pools.filter(
    (p) => classifySnapshotFreshness(p.pool.latestObservedAt, asOf, freshness).status === 'fresh',
  ).length;
  const lpSynced = pools.filter((p) => p.pool.eventsSynced).length;
  const ohlcvSynced = pools.filter((p) => p.pool.ohlcvSynced).length;
  return {
    dexId: dex.dexId,
    dexName: dex.name,
    supportsLiquidityEvents: dex.supportsLiquidityEvents,
    totalPools: pools.length,
    classifiablePools: n,
    unclassifiablePools: summary.unclassifiable,
    activePools: summary.active,
    activityRate: summary.activityRate,
    medianReserveUsd: roundOrNull(medianDecimal(pools.map((p) => p.pool.reserveUsd).filter(isString))),
    medianVolume24hUsd: roundOrNull(medianDecimal(pools.map((p) => p.pool.volume24hUsd).filter(isString))),
    grossAddsUsd: observed ? new D(observed.totals.adds.usd).toFixed(2) : null,
    grossRemovalsUsd: observed ? new D(observed.totals.removes.usd).toFixed(2) : null,
    netLpEventFlowUsd: observed ? new D(observed.totals.netUsd).toFixed(2) : null,
    sampleSize: n,
    sampleAdequate: n >= MIN_SAMPLE_SIZE,
    dataStatus: cohortDataStatus(pools.length, n),
    coverage: {
      classifiableShare: share(n, pools.length),
      freshSnapshotPools: fresh,
      lpEventsSyncedPools: lpSynced,
      lpEventsSyncedShare: dex.supportsLiquidityEvents ? share(lpSynced, pools.length) : null,
      ohlcvSyncedPools: ohlcvSynced,
      ohlcvSyncedShare: share(ohlcvSynced, pools.length),
    },
    activityRateCi95: wilsonInterval(summary.active, n),
    cohorts: COHORT_DEFS.map((def) => buildCohortCell(def, dex.dexId, pools, asOf, options)),
    lpFlow: dex.supportsLiquidityEvents ? FLOW_WINDOWS.map(({ key }) => aggregateFlows(key, dex.dexId, flows)) : [],
  };
}
