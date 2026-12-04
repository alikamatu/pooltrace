import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CohortQuerySchema,
  type CohortAnalyticsResponse,
  type CohortQuery,
  type DexComparisonResponse,
  type OverviewResponse,
} from '@pooltrace/contracts';
import {
  NetworkQuerySchema,
  type NetworkQuery,
} from '../../common/pipes/request-schemas';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { AnalyticsService } from './analytics.service';

@ApiTags('analytics')
@Controller()
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('overview')
  @ApiOperation({ summary: 'Market overview KPIs and coverage metadata' })
  async getOverview(
    @Query(new ZodValidationPipe(NetworkQuerySchema)) query: NetworkQuery,
  ): Promise<OverviewResponse> {
    return this.analyticsService.getOverview(query.network);
  }

  @Get('analytics/cohorts')
  @ApiOperation({ summary: 'Age-based cohort activity analysis (7d+ / 30d+)' })
  async getCohorts(
    @Query(new ZodValidationPipe(CohortQuerySchema)) query: CohortQuery,
  ): Promise<CohortAnalyticsResponse> {
    return this.analyticsService.getCohortAnalytics(query);
  }

  @Get('analytics/dex-comparison')
  @ApiOperation({ summary: 'Comparable DEX metrics with explicit sample sizes' })
  async getDexComparison(
    @Query(new ZodValidationPipe(NetworkQuerySchema)) query: NetworkQuery,
  ): Promise<DexComparisonResponse> {
    return this.analyticsService.getDexComparison(query.network);
  }
}
