import type { INestApplicationContext } from '@nestjs/common';
import { ActivityThresholdsService } from '../services/activity-thresholds.service';
import { CohortAnalyticsService } from '../services/cohort-analytics.service';
import { DexComparisonService } from '../services/dex-comparison.service';
import { LiquidityFlowService } from '../services/liquidity-flow.service';
import { OverviewService } from '../services/overview.service';
import { PoolActivityService } from '../services/pool-activity.service';

/** One handle over the analytics services, for integration tests. */
export function analyticsFacade(app: INestApplicationContext) {
  const pool = app.get(PoolActivityService);
  const cohorts = app.get(CohortAnalyticsService);
  const flows = app.get(LiquidityFlowService);
  const dex = app.get(DexComparisonService);
  const overview = app.get(OverviewService);
  const thresholds = app.get(ActivityThresholdsService);
  return {
    getPoolActivity: pool.getPoolActivity.bind(pool),
    getCohortActivity: cohorts.getCohortActivity.bind(cohorts),
    getCohortAnalytics: cohorts.getCohortAnalytics.bind(cohorts),
    getLiquidityFlow: flows.getLiquidityFlow.bind(flows),
    getDexComparison: dex.getDexComparison.bind(dex),
    getOverview: overview.getOverview.bind(overview),
    defaultThresholds: thresholds.getDefaults.bind(thresholds),
  };
}

export type AnalyticsFacade = ReturnType<typeof analyticsFacade>;
