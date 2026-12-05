import { Inject, Injectable } from '@nestjs/common';
import type {
  CohortActivityResponse,
  CohortAnalyticsResponse,
  CohortKey,
} from '@pooltrace/contracts';
import {
  buildCohortCell,
  buildCohortReport,
  COHORT_DEFS,
  COHORT_METHODOLOGY,
  MIN_SAMPLE_SIZE,
} from '../calculations/cohorts';
import type { CohortActivityQueryDto, CohortQueryDto } from '../dto/cohort-query.dto';
import { ActivityThresholdsService } from './activity-thresholds.service';
import { AnalyticsScopeService } from './analytics-scope.service';
import { PoolActivityService } from './pool-activity.service';

const COHORT_CAVEAT =
  'Cross-sectional activity rate among pools currently in the age range; not a continuous survival probability.';

const AGE_PARAM_TO_COHORT: Record<CohortQueryDto['age'], { key: CohortKey; label: CohortAnalyticsResponse['cohort'] }> = {
  '7d': { key: '7dPlus', label: '7d+' },
  '30d': { key: '30dPlus', label: '30d+' },
  '7to30d': { key: '7to30d', label: '7–30d' },
};

/** Age-based activity: 7d+, 30d+ and 7–30d rates with samples, intervals and diagnostics. */
@Injectable()
export class CohortAnalyticsService {
  constructor(
    @Inject(PoolActivityService) private readonly poolActivity: PoolActivityService,
    @Inject(ActivityThresholdsService) private readonly thresholds: ActivityThresholdsService,
    @Inject(AnalyticsScopeService) private readonly scope: AnalyticsScopeService,
  ) {}

  /** GET /analytics/cohort-activity: every cohort for all DEXs and each DEX. */
  async getCohortActivity(query: CohortActivityQueryDto): Promise<CohortActivityResponse> {
    const asOf = await this.scope.resolveScope(query.network, undefined, query.asOf);
    const { thresholds, source } = this.thresholds.resolve(query);
    const classified = await this.poolActivity.classifyPools({ network: query.network, asOf }, thresholds);
    const dexIds = await this.scope.reportDexIds(query.network, classified.map((c) => c.pool.dexId));
    const { eligibility, cells } = buildCohortReport(classified, asOf, dexIds, {
      staleAfterMinutes: this.scope.staleAfterMinutes(),
    });
    return {
      network: query.network,
      thresholds,
      thresholdsSource: source,
      snapshotMaxAgeMinutes: this.poolActivity.snapshotMaxAgeMinutes(),
      minSampleSize: MIN_SAMPLE_SIZE,
      dexIds,
      eligibility,
      cells,
      methodology: COHORT_METHODOLOGY,
      asOf: asOf.toISOString(),
    };
  }

  /**
   * GET /analytics/cohorts: one cohort (7d+, 30d+ or 7–30d), optionally for
   * one DEX, with the full cell and a per-DEX breakdown.
   */
  async getCohortAnalytics(query: CohortQueryDto): Promise<CohortAnalyticsResponse> {
    const asOf = await this.scope.resolveScope(query.network, query.dex, query.asOf);
    const { thresholds, source } = this.thresholds.resolve(query);
    const { key, label } = AGE_PARAM_TO_COHORT[query.age];
    const def = COHORT_DEFS.find((d) => d.key === key)!;
    const classified = await this.poolActivity.classifyPools({ network: query.network, asOf }, thresholds);
    const options = { staleAfterMinutes: this.scope.staleAfterMinutes() };
    const scoped = query.dex ? classified.filter((c) => c.pool.dexId === query.dex) : classified;
    const detail = buildCohortCell(def, query.dex ?? null, scoped, asOf, options);
    const byDex = query.dex
      ? []
      : (await this.scope.reportDexIds(query.network, classified.map((c) => c.pool.dexId))).map((d) =>
          buildCohortCell(def, d, classified.filter((c) => c.pool.dexId === d), asOf, options),
        );

    return {
      cohort: label,
      network: query.network,
      dex: query.dex ?? null,
      totalPools: detail.eligiblePools,
      classifiablePools: detail.classifiablePools,
      unclassifiablePools: detail.unclassifiablePools,
      activePools: detail.activePools,
      inactivePools: detail.inactivePools,
      excludedPools: detail.unclassifiablePools,
      activityRate: detail.activityRatePct,
      dataStatus: detail.dataStatus,
      thresholds,
      thresholdsSource: source,
      caveat: COHORT_CAVEAT,
      detail,
      byDex,
      asOf: asOf.toISOString(),
    };
  }
}
