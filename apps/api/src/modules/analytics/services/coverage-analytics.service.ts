import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  AgeProfile,
  DataReadinessResponse,
  DexCoverage,
  ReadinessWarning,
  SnapshotFreshnessPolicy,
  SnapshotFreshnessSummary,
  SnapshotIssue,
} from '@pooltrace/contracts';
import type { AppEnvConfig } from '../../../common/config/env.config';
import {
  AnalyticsRepository,
  type DexCoverageRow,
  type PoolWithLatestSnapshotRow,
} from '../repositories/analytics.repository';
import {
  buildAgeBuckets,
  classifySnapshotFreshness,
  defaultFreshnessPolicy,
  median,
  missingActivityFields,
  poolAgeDays,
  share,
} from '../calculations/readiness';

const MAX_SNAPSHOT_ISSUES = 200;

/**
 * Answers "how complete and reliable is the underlying data?" for a network
 * at a point in time: pool age profile, snapshot freshness, event/OHLCV
 * coverage per DEX, and warnings about what the data can and cannot support.
 */
@Injectable()
export class CoverageAnalyticsService {
  constructor(
    @Inject(AnalyticsRepository) private readonly repo: AnalyticsRepository,
    @Inject(ConfigService)
    private readonly config: ConfigService<AppEnvConfig, true>,
  ) {}

  freshnessPolicy(): SnapshotFreshnessPolicy {
    return defaultFreshnessPolicy(
      this.config.get('SNAPSHOT_REFRESH_INTERVAL_MINUTES', { infer: true }),
    );
  }

  async getDataReadiness(
    network = 'solana',
    asOf: Date = new Date(),
  ): Promise<DataReadinessResponse> {
    const scope = { network, asOf };
    const policy = this.freshnessPolicy();
    const [pools, coverageRows] = await Promise.all([
      this.repo.findPoolsWithLatestSnapshot(scope),
      this.repo.findCoverageByDex(scope),
    ]);

    const dexIds = [...new Set(pools.map((p) => p.dexId))].sort();
    const groups: Array<[string | null, PoolWithLatestSnapshotRow[]]> = [
      [null, pools],
      ...dexIds.map((d): [string, PoolWithLatestSnapshotRow[]] => [
        d,
        pools.filter((p) => p.dexId === d),
      ]),
    ];

    const ageProfiles = groups.map(([dexId, rows]) =>
      buildAgeProfile(dexId, rows, asOf),
    );
    const { summaries, issues } = buildFreshness(groups, asOf, policy);
    const coverage = coverageRows.map(toDexCoverage);

    return {
      network,
      ageProfiles,
      snapshotPolicy: policy,
      snapshotFreshness: summaries,
      snapshotIssues: issues.slice(0, MAX_SNAPSHOT_ISSUES),
      snapshotIssuesTruncated: issues.length > MAX_SNAPSHOT_ISSUES,
      coverage,
      warnings: buildWarnings(ageProfiles, summaries, coverage),
      asOf: asOf.toISOString(),
    };
  }
}

export function buildAgeProfile(
  dexId: string | null,
  rows: PoolWithLatestSnapshotRow[],
  asOf: Date,
): AgeProfile {
  const ages = rows.map((r) => poolAgeDays(r.poolCreatedAt, asOf));
  const known = ages.filter((a): a is number => a !== null);
  const aged30 = known.filter((a) => a >= 30);
  const created = rows
    .map((r) => r.poolCreatedAt)
    .filter((d): d is Date => d !== null)
    .sort((a, b) => a.getTime() - b.getTime());
  return {
    dexId,
    totalPools: rows.length,
    unknownAgePools: ages.length - known.length,
    aged7dPlus: known.filter((a) => a >= 7).length,
    aged30dPlus: aged30.length,
    oldestCreatedAt: created[0]?.toISOString() ?? null,
    newestCreatedAt: created.at(-1)?.toISOString() ?? null,
    aged30dPlusAgeRangeDays: aged30.length
      ? {
          min: round2(Math.min(...aged30)),
          max: round2(Math.max(...aged30)),
        }
      : null,
    buckets: buildAgeBuckets(ages),
  };
}

export function buildFreshness(
  groups: Array<[string | null, PoolWithLatestSnapshotRow[]]>,
  asOf: Date,
  policy: SnapshotFreshnessPolicy,
): { summaries: SnapshotFreshnessSummary[]; issues: SnapshotIssue[] } {
  const issues: SnapshotIssue[] = [];
  const summaries = groups.map(([dexId, rows]) => {
    const counts = { fresh: 0, stale: 0, expired: 0, missing: 0 };
    let incomplete = 0;
    const latestTimes: number[] = [];
    for (const row of rows) {
      const { status, ageMinutes } = classifySnapshotFreshness(
        row.latestObservedAt,
        asOf,
        policy,
      );
      counts[status] += 1;
      const missingFields = row.latestObservedAt ? missingActivityFields(row) : [];
      if (missingFields.length) incomplete += 1;
      if (row.latestObservedAt) latestTimes.push(row.latestObservedAt.getTime());
      // Collect per-pool issues once (from the all-DEX group).
      if (dexId === null && (status !== 'fresh' || missingFields.length)) {
        issues.push({
          poolAddress: row.address,
          dexId: row.dexId,
          status,
          latestObservedAt: row.latestObservedAt?.toISOString() ?? null,
          ageMinutes,
          missingFields,
        });
      }
    }
    return {
      dexId,
      totalPools: rows.length,
      ...counts,
      incompleteLatestSnapshot: incomplete,
      medianSnapshotsPerPool: median(rows.map((r) => r.snapshotCount)),
      oldestLatestSnapshotAt: latestTimes.length
        ? new Date(Math.min(...latestTimes)).toISOString()
        : null,
      newestLatestSnapshotAt: latestTimes.length
        ? new Date(Math.max(...latestTimes)).toISOString()
        : null,
    };
  });
  // Worst first: missing, expired, stale, then incomplete-but-fresh.
  const rank = { missing: 0, expired: 1, stale: 2, fresh: 3 } as const;
  issues.sort(
    (a, b) =>
      rank[a.status] - rank[b.status] || (b.ageMinutes ?? 0) - (a.ageMinutes ?? 0),
  );
  return { summaries, issues };
}

export function toDexCoverage(row: DexCoverageRow): DexCoverage {
  return {
    dexId: row.dexId,
    supportsLiquidityEvents: row.supportsLiquidityEvents,
    totalPools: row.totalPools,
    events: {
      syncedPools: row.eventSyncedPools,
      poolsWithEvents: row.poolsWithEvents,
      syncedShare: share(row.eventSyncedPools, row.totalPools),
      eventCount: row.eventCount,
      adds: row.adds,
      removes: row.removes,
      earliestEventAt: row.earliestEventAt?.toISOString() ?? null,
      latestEventAt: row.latestEventAt?.toISOString() ?? null,
    },
    ohlcv: {
      syncedPools: row.ohlcvSyncedPools,
      poolsWithCandles: row.poolsWithCandles,
      syncedShare: share(row.ohlcvSyncedPools, row.totalPools),
      dailyCandles: row.dailyCandles,
      missingDailyCandles: row.missingDailyCandles,
      earliestCandleAt: row.earliestCandleAt?.toISOString() ?? null,
      latestCandleAt: row.latestCandleAt?.toISOString() ?? null,
    },
  };
}

/** Plain-language caveats about what the current dataset can support. */
export function buildWarnings(
  ageProfiles: AgeProfile[],
  freshness: SnapshotFreshnessSummary[],
  coverage: DexCoverage[],
): ReadinessWarning[] {
  const warnings: ReadinessWarning[] = [];
  const all = ageProfiles.find((p) => p.dexId === null);
  const allFresh = freshness.find((f) => f.dexId === null);
  const MIN_SAMPLE = 30;

  if (all) {
    const empty = all.buckets.filter((b) => b.key !== 'unknown' && b.pools === 0);
    if (empty.length && all.totalPools > 0) {
      warnings.push({
        code: 'AGE_BUCKETS_EMPTY',
        severity: 'warning',
        message: `No pools in age bucket(s) ${empty.map((b) => b.label).join(', ')}. The age profile reflects which discovery windows were run, not the market's age distribution.`,
      });
    }
    if (all.aged30dPlusAgeRangeDays && all.aged30dPlusAgeRangeDays.max < 45) {
      warnings.push({
        code: 'COHORT_30D_NEAR_THRESHOLD',
        severity: 'info',
        message: `Every 30d+ pool is ${all.aged30dPlusAgeRangeDays.min}–${all.aged30dPlusAgeRangeDays.max} days old, so "30d+" currently means "about 30 days", not long-lived.`,
      });
    }
    if (all.unknownAgePools > 0) {
      warnings.push({
        code: 'UNKNOWN_POOL_AGE',
        severity: 'warning',
        message: `${all.unknownAgePools} pool(s) have no creation time and are excluded from age cohorts.`,
      });
    }
  }

  for (const p of ageProfiles.filter((x) => x.dexId !== null)) {
    for (const [label, n] of [
      ['7d+', p.aged7dPlus],
      ['30d+', p.aged30dPlus],
    ] as const) {
      if (n < MIN_SAMPLE) {
        warnings.push({
          code: 'SMALL_COHORT',
          severity: 'warning',
          message: `${p.dexId}: only ${n} pools aged ${label} (< ${MIN_SAMPLE}); rates for this cohort are indicative only.`,
        });
      }
    }
  }

  if (allFresh && allFresh.totalPools > 0) {
    const notFresh = allFresh.stale + allFresh.expired + allFresh.missing;
    if (allFresh.expired + allFresh.missing > 0) {
      warnings.push({
        code: 'SNAPSHOTS_EXPIRED_OR_MISSING',
        severity: 'critical',
        message: `${allFresh.expired + allFresh.missing} of ${allFresh.totalPools} pools have no snapshot from the last 24h; their activity cannot be classified as of now.`,
      });
    } else if (notFresh > 0) {
      warnings.push({
        code: 'SNAPSHOTS_STALE',
        severity: 'warning',
        message: `${notFresh} of ${allFresh.totalPools} pools missed at least two snapshot refreshes.`,
      });
    }
    if ((allFresh.medianSnapshotsPerPool ?? 0) < 2) {
      warnings.push({
        code: 'SHALLOW_SNAPSHOT_HISTORY',
        severity: 'info',
        message: `Median ${allFresh.medianSnapshotsPerPool ?? 0} snapshot(s) per pool: activity is a single point-in-time reading, not a trend.`,
      });
    }
  }

  for (const c of coverage) {
    if (!c.supportsLiquidityEvents) continue;
    if ((c.events.syncedShare ?? 0) < 0.5) {
      warnings.push({
        code: 'LOW_EVENT_COVERAGE',
        severity: 'warning',
        message: `${c.dexId}: LP events synced for ${c.events.syncedPools} of ${c.totalPools} pools (${pct(c.events.syncedShare)}). Flow totals describe that subset only.`,
      });
    }
    if (c.events.eventCount > 0 && (c.events.adds === 0 || c.events.removes === 0)) {
      warnings.push({
        code: 'ONE_SIDED_EVENTS',
        severity: 'warning',
        message: `${c.dexId}: ${c.events.adds} adds vs ${c.events.removes} removes in the collected sample. One-sided sample, not evidence about the DEX as a whole; check before reading net flow.`,
      });
    }
    if ((c.ohlcv.syncedShare ?? 0) < 0.5) {
      warnings.push({
        code: 'LOW_OHLCV_COVERAGE',
        severity: 'info',
        message: `${c.dexId}: daily OHLCV synced for ${c.ohlcv.syncedPools} of ${c.totalPools} pools (${pct(c.ohlcv.syncedShare)}).`,
      });
    }
  }
  return warnings;
}

function pct(v: number | null): string {
  return v === null ? 'n/a' : `${(v * 100).toFixed(1)}%`;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}
