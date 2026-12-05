import { Module } from '@nestjs/common';
import { AnalyticsController } from './controllers/analytics.controller';
import { AnalyticsRepository } from './repositories/analytics.repository';
import { ActivityThresholdsService } from './services/activity-thresholds.service';
import { AnalyticsScopeService } from './services/analytics-scope.service';
import { CohortAnalyticsService } from './services/cohort-analytics.service';
import { CoverageAnalyticsService } from './services/coverage-analytics.service';
import { DexComparisonService } from './services/dex-comparison.service';
import { LiquidityFlowService } from './services/liquidity-flow.service';
import { MarketActivityService } from './services/market-activity.service';
import { MarketStructureService } from './services/market-structure.service';
import { OverviewService } from './services/overview.service';
import { PoolActivityService } from './services/pool-activity.service';

/**
 * Analytics engine.
 *
 *   repositories/  SQL query layer (asOf-scoped, exact decimals)
 *   calculations/  pure, DB-free rules (classification, cohorts, flows, readiness, comparisons)
 *   services/      one service per question, composing repository + calculations
 *   controllers/   HTTP endpoints
 *   dto/           query DTOs (schemas shared via @pooltrace/contracts)
 *   tests/         unit, PostgreSQL integration, golden and reconciliation suites
 */
@Module({
  controllers: [AnalyticsController],
  providers: [
    AnalyticsRepository,
    ActivityThresholdsService,
    AnalyticsScopeService,
    PoolActivityService,
    CohortAnalyticsService,
    LiquidityFlowService,
    DexComparisonService,
    CoverageAnalyticsService,
    OverviewService,
    MarketActivityService,
    MarketStructureService,
  ],
  exports: [
    PoolActivityService,
    CohortAnalyticsService,
    LiquidityFlowService,
    DexComparisonService,
    CoverageAnalyticsService,
    OverviewService,
    ActivityThresholdsService,
  ],
})
export class AnalyticsModule {}
