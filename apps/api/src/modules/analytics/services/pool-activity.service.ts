import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  ActiveThresholds,
  ActivityCriterion,
  ActivitySummary,
  PoolActivityDetail,
  PoolActivityQuery,
  PoolActivityResponse,
  UnclassifiableReason,
} from '@pooltrace/contracts';
import type { AppEnvConfig } from '../../../common/config/env.config';
import { computePoolAgeDays } from '../../../common/utils/activity-classifier';
import { activityRatePct, classifyFromSnapshots } from '../calculations/activity-classification';
import { paginate } from '../calculations/pagination';
import {
  AnalyticsRepository,
  type AnalyticsScope,
  type PoolWithLatestSnapshotRow,
  type SnapshotInputsRow,
} from '../repositories/analytics.repository';
import { ActivityThresholdsService, snapshotMaxAgeFromConfig } from './activity-thresholds.service';
import { AnalyticsScopeService } from './analytics-scope.service';

export interface ClassifiedPool {
  pool: PoolWithLatestSnapshotRow;
  activity: PoolActivityDetail;
}

/**
 * Classifies every pool in scope from its latest valid snapshot. This is the
 * single definition of "active" used by every analytics service; pool
 * listings and detail apply the same pure classifier.
 */
@Injectable()
export class PoolActivityService {
  constructor(
    @Inject(AnalyticsRepository) private readonly repo: AnalyticsRepository,
    @Inject(ConfigService) private readonly config: ConfigService<AppEnvConfig, true>,
    @Inject(ActivityThresholdsService) private readonly thresholds: ActivityThresholdsService,
    @Inject(AnalyticsScopeService) private readonly scope: AnalyticsScopeService,
  ) {}

  /** Snapshots older than this cannot describe the last 24h (see data readiness policy). */
  snapshotMaxAgeMinutes(): number {
    return snapshotMaxAgeFromConfig(this.config);
  }

  async classifyPools(scope: AnalyticsScope, thresholds: ActiveThresholds): Promise<ClassifiedPool[]> {
    const maxAge = this.snapshotMaxAgeMinutes();
    const since = new Date(scope.asOf.getTime() - maxAge * 60_000);
    const [pools, snapshots] = await Promise.all([
      this.repo.findPoolsWithLatestSnapshot(scope),
      this.repo.findSnapshotsInWindow(scope, since),
    ]);
    const byPool = new Map<string, SnapshotInputsRow[]>();
    for (const s of snapshots) {
      const list = byPool.get(s.poolId);
      if (list) list.push(s);
      else byPool.set(s.poolId, [s]);
    }
    return pools.map((pool) => ({
      pool,
      activity: classifyFromSnapshots(byPool.get(pool.poolId) ?? [], pool.latestObservedAt, thresholds, scope.asOf, maxAge),
    }));
  }

  /**
   * GET /analytics/pool-activity: every pool's classification with its reason
   * and deciding snapshot. The summary covers all pools in scope; `status`
   * and pagination apply to the list only.
   */
  async getPoolActivity(query: PoolActivityQuery): Promise<PoolActivityResponse> {
    const asOf = await this.scope.resolveScope(query.network, query.dex, query.asOf);
    const { thresholds, source } = this.thresholds.resolve(query);
    const classified = await this.classifyPools(
      { network: query.network, asOf, ...(query.dex ? { dexId: query.dex } : {}) },
      thresholds,
    );
    const items = classified
      .filter(({ activity }) => !query.status || activity.status === query.status)
      .map(({ pool, activity }) => ({
        poolAddress: pool.address,
        dexId: pool.dexId,
        name: pool.name,
        poolCreatedAt: pool.poolCreatedAt?.toISOString() ?? null,
        ageDays: computePoolAgeDays(pool.poolCreatedAt, asOf),
        ...activity,
      }));
    const page = paginate(items, query.page, query.limit);
    return {
      network: query.network,
      dex: query.dex ?? null,
      thresholds,
      thresholdsSource: source,
      snapshotMaxAgeMinutes: this.snapshotMaxAgeMinutes(),
      summary: summarizeActivity(classified.map((c) => c.activity)),
      pools: page.data,
      pagination: page.pagination,
      asOf: asOf.toISOString(),
    };
  }
}

export function summarizeActivity(details: PoolActivityDetail[]): ActivitySummary {
  const byReason: Record<UnclassifiableReason, number> = {
    no_snapshot: 0,
    snapshot_expired: 0,
    missing_inputs: 0,
    invalid_inputs: 0,
  };
  const byCriterion: Record<ActivityCriterion, number> = {
    reserveUsd: 0,
    volume24hUsd: 0,
    transactions24h: 0,
  };
  let active = 0;
  let inactive = 0;
  let unclassifiable = 0;
  for (const d of details) {
    if (d.status === 'active') active += 1;
    else if (d.status === 'inactive') {
      inactive += 1;
      for (const c of d.failedCriteria) byCriterion[c] += 1;
    } else {
      unclassifiable += 1;
      if (d.reason) byReason[d.reason] += 1;
    }
  }
  return {
    totalPools: details.length,
    active,
    inactive,
    unclassifiable,
    unclassifiableByReason: byReason,
    inactiveByFailedCriterion: byCriterion,
    activityRate: activityRatePct(active, inactive),
  };
}
