import { Controller, Get, Inject, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type {
  CohortActivityResponse,
  CohortAnalyticsResponse,
  DataReadinessResponse,
  DexComparisonResponse,
  LiquidityFlowResponse,
  MarketActivityResponse,
  OverviewResponse,
  PoolActivityResponse,
} from '@pooltrace/contracts';
import {
  MarketActivityQuerySchema,
  ReserveDistributionQuerySchema,
  VolumeTrendQuerySchema,
  type MarketActivityQuery,
  type ReserveDistributionQuery,
  type ReserveDistributionResponse,
  type VolumeTrendQuery,
  type VolumeTrendResponse,
} from '@pooltrace/contracts';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import {
  DataReadinessQueryDtoSchema,
  LiquidityFlowQueryDtoSchema,
  OverviewQueryDtoSchema,
  PoolActivityQueryDtoSchema,
  type DataReadinessQueryDto,
  type LiquidityFlowQueryDto,
  type OverviewQueryDto,
  type PoolActivityQueryDto,
} from '../dto/analytics-query.dto';
import {
  CohortActivityQueryDtoSchema,
  CohortQueryDtoSchema,
  type CohortActivityQueryDto,
  type CohortQueryDto,
} from '../dto/cohort-query.dto';
import { ComparisonQueryDtoSchema, type ComparisonQueryDto } from '../dto/comparison-query.dto';
import { AnalyticsScopeService } from '../services/analytics-scope.service';
import { CohortAnalyticsService } from '../services/cohort-analytics.service';
import { CoverageAnalyticsService } from '../services/coverage-analytics.service';
import { DexComparisonService } from '../services/dex-comparison.service';
import { LiquidityFlowService } from '../services/liquidity-flow.service';
import { MarketActivityService } from '../services/market-activity.service';
import { MarketStructureService } from '../services/market-structure.service';
import { OverviewService } from '../services/overview.service';
import { PoolActivityService } from '../services/pool-activity.service';

@ApiTags('analytics')
@Controller()
export class AnalyticsController {
  constructor(
    @Inject(OverviewService) private readonly overview: OverviewService,
    @Inject(PoolActivityService) private readonly poolActivity: PoolActivityService,
    @Inject(CohortAnalyticsService) private readonly cohorts: CohortAnalyticsService,
    @Inject(LiquidityFlowService) private readonly flows: LiquidityFlowService,
    @Inject(DexComparisonService) private readonly dexComparison: DexComparisonService,
    @Inject(CoverageAnalyticsService) private readonly coverage: CoverageAnalyticsService,
    @Inject(AnalyticsScopeService) private readonly scope: AnalyticsScopeService,
    @Inject(MarketActivityService) private readonly marketActivity: MarketActivityService,
    @Inject(MarketStructureService) private readonly marketStructure: MarketStructureService,
  ) {}

  @Get('overview')
  @ApiOperation({ summary: 'Market overview KPIs and coverage metadata' })
  async getOverview(
    @Query(new ZodValidationPipe(OverviewQueryDtoSchema)) query: OverviewQueryDto,
  ): Promise<OverviewResponse> {
    return this.overview.getOverview(query);
  }

  @Get('analytics/market-activity')
  @ApiOperation({
    summary: 'Daily pool creation by DEX, daily LP additions vs removals (covered pools, price-checked USD), and a recent pool-activity feed',
  })
  async getMarketActivity(
    @Query(new ZodValidationPipe(MarketActivityQuerySchema)) query: MarketActivityQuery,
  ): Promise<MarketActivityResponse> {
    return this.marketActivity.getMarketActivity(query);
  }

  @Get('analytics/reserve-distribution')
  @ApiOperation({
    summary: "Tracked pools by latest-snapshot reserve band and DEX, with median, concentration and the activity reserve floor",
  })
  async getReserveDistribution(
    @Query(new ZodValidationPipe(ReserveDistributionQuerySchema)) query: ReserveDistributionQuery,
  ): Promise<ReserveDistributionResponse> {
    return this.marketStructure.getReserveDistribution(query);
  }

  @Get('analytics/volume-trend')
  @ApiOperation({
    summary: 'Daily traded volume from persisted OHLCV daily candles, by DEX, with the pool count behind each day',
  })
  async getVolumeTrend(
    @Query(new ZodValidationPipe(VolumeTrendQuerySchema)) query: VolumeTrendQuery,
  ): Promise<VolumeTrendResponse> {
    return this.marketStructure.getVolumeTrend(query);
  }

  @Get('analytics/pool-activity')
  @ApiOperation({
    summary: "Per-pool active / inactive / unclassifiable classification with reasons, from each pool's latest valid snapshot",
  })
  async getPoolActivity(
    @Query(new ZodValidationPipe(PoolActivityQueryDtoSchema)) query: PoolActivityQueryDto,
  ): Promise<PoolActivityResponse> {
    return this.poolActivity.getPoolActivity(query);
  }

  @Get('analytics/cohorts')
  @ApiOperation({ summary: 'Age-based cohort activity (7d+ / 30d+ / 7–30d), optionally per DEX' })
  async getCohorts(
    @Query(new ZodValidationPipe(CohortQueryDtoSchema)) query: CohortQueryDto,
  ): Promise<CohortAnalyticsResponse> {
    return this.cohorts.getCohortAnalytics(query);
  }

  @Get('analytics/cohort-activity')
  @ApiOperation({
    summary: '7d+, 30d+ and 7–30d activity rates overall and per DEX, with sample sizes, 95% intervals, observation times and diagnostics',
  })
  async getCohortActivity(
    @Query(new ZodValidationPipe(CohortActivityQueryDtoSchema)) query: CohortActivityQueryDto,
  ): Promise<CohortActivityResponse> {
    return this.cohorts.getCohortActivity(query);
  }

  @Get('analytics/liquidity-flow')
  @ApiOperation({
    summary: 'Gross LP additions, removals and net flow (observed, first 7d, first 30d) per pool, per DEX and overall, with coverage status',
  })
  async getLiquidityFlow(
    @Query(new ZodValidationPipe(LiquidityFlowQueryDtoSchema)) query: LiquidityFlowQueryDto,
  ): Promise<LiquidityFlowResponse> {
    return this.flows.getLiquidityFlow(query);
  }

  @Get('analytics/dex-comparison')
  @ApiOperation({ summary: 'Comparable DEX metrics with explicit sample sizes, coverage and pairwise verdicts' })
  async getDexComparison(
    @Query(new ZodValidationPipe(ComparisonQueryDtoSchema)) query: ComparisonQueryDto,
  ): Promise<DexComparisonResponse> {
    return this.dexComparison.getDexComparison(query);
  }

  @Get('analytics/data-readiness')
  @ApiOperation({
    summary: 'Data completeness and reliability: pool age profile, snapshot freshness, event/OHLCV coverage by DEX, and caveats',
  })
  async getDataReadiness(
    @Query(new ZodValidationPipe(DataReadinessQueryDtoSchema)) query: DataReadinessQueryDto,
  ): Promise<DataReadinessResponse> {
    const asOf = await this.scope.resolveScope(query.network, undefined, query.asOf);
    return this.coverage.getDataReadiness(query.network, asOf);
  }
}
