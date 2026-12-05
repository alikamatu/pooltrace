import type {
  CohortCell,
  CohortDataStatus,
  CohortDiagnostic,
  CohortEligibility,
  CohortKey,
  RateInterval,
  UnclassifiableReason,
} from '@pooltrace/contracts';
import { median, poolAgeDays } from './readiness';
import { activityRatePct } from './activity-classification';
import type { ClassifiedPool } from '../services/pool-activity.service';

/** Below this many classifiable pools a rate is reported but flagged as indicative. */
export const MIN_SAMPLE_SIZE = 30;

export const COHORT_DEFS: ReadonlyArray<{
  key: CohortKey;
  minAgeDays: number;
  maxAgeDays: number | null;
}> = [
  { key: '7dPlus', minAgeDays: 7, maxAgeDays: null },
  { key: '30dPlus', minAgeDays: 30, maxAgeDays: null },
  { key: '7to30d', minAgeDays: 7, maxAgeDays: 30 },
];

export const COHORT_METHODOLOGY =
  'Cohort = pools whose age (asOf − pool_created_at) is within [min, max) days. ' +
  'Activity rate = active ÷ classifiable × 100, where classifiable = active + inactive ' +
  '(unclassifiable pools are excluded from the denominator, never counted as inactive). ' +
  'Each pool is classified from its latest valid snapshot of the last 24h. ' +
  'The 95% interval is a Wilson score interval on the classifiable sample. ' +
  'This is a cross-sectional rate among tracked pools at asOf, not a survival probability: ' +
  'pools that were never discovered are not in the sample.';

const Z_95 = 1.959963984540054;

/** Wilson score interval for a binomial proportion, in percent. */
export function wilsonInterval(successes: number, n: number, z = Z_95): RateInterval | null {
  if (n <= 0) return null;
  const p = successes / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const centre = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  const pct = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 10_000) / 100;
  return { lowPct: pct(centre - half), highPct: pct(centre + half), confidence: 0.95 };
}

function wilsonBounds(successes: number, n: number, z = Z_95): [number, number] {
  const p = successes / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const centre = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return [Math.max(0, centre - half), Math.min(1, centre + half)];
}

export interface RateComparison {
  differencePct: number | null;
  differenceCi95: { lowPct: number; highPct: number } | null;
  verdict: 'a_higher' | 'b_higher' | 'no_clear_difference' | 'insufficient_data';
}

/**
 * Difference of two independent proportions (A − B) with Newcombe's hybrid
 * score interval (method 10), built from each sample's Wilson interval.
 * No verdict is given when either sample is below `minSample`.
 */
export function compareRates(
  activeA: number,
  nA: number,
  activeB: number,
  nB: number,
  minSample = MIN_SAMPLE_SIZE,
): RateComparison {
  if (nA === 0 || nB === 0) {
    return { differencePct: null, differenceCi95: null, verdict: 'insufficient_data' };
  }
  const pA = activeA / nA;
  const pB = activeB / nB;
  const [lA, uA] = wilsonBounds(activeA, nA);
  const [lB, uB] = wilsonBounds(activeB, nB);
  const d = pA - pB;
  const low = d - Math.sqrt((pA - lA) ** 2 + (uB - pB) ** 2);
  const high = d + Math.sqrt((uA - pA) ** 2 + (pB - lB) ** 2);
  const r2 = (v: number) => Math.round(v * 10_000) / 100;
  const ci = { lowPct: r2(low), highPct: r2(high) };
  const verdict =
    nA < minSample || nB < minSample
      ? 'insufficient_data'
      : low > 0
        ? 'a_higher'
        : high < 0
          ? 'b_higher'
          : 'no_clear_difference';
  return { differencePct: r2(d), differenceCi95: ci, verdict };
}

/** Classifies whether a rate is a usable finding (see CohortDataStatusSchema). */
export function cohortDataStatus(
  eligible: number,
  classifiable: number,
  minSample: number = MIN_SAMPLE_SIZE,
): CohortDataStatus {
  if (eligible === 0) return 'no_eligible_pools';
  if (classifiable === 0) return 'no_classifiable_pools';
  return classifiable >= minSample ? 'sufficient' : 'insufficient_sample';
}

function inCohort(age: number | null, minAgeDays: number, maxAgeDays: number | null): boolean {
  return age !== null && age >= minAgeDays && (maxAgeDays === null || age < maxAgeDays);
}

function range(values: number[]) {
  if (!values.length) return null;
  const r = (v: number) => Math.round(v * 100) / 100;
  return { min: r(Math.min(...values)), max: r(Math.max(...values)), median: r(median(values)!) };
}

function timeRange(times: number[]) {
  if (!times.length) return null;
  return {
    earliest: new Date(Math.min(...times)).toISOString(),
    latest: new Date(Math.max(...times)).toISOString(),
  };
}

export interface CohortOptions {
  minSampleSize?: number;
  /** Deciding snapshots older than this (minutes) are flagged as stale. */
  staleAfterMinutes?: number;
}

export function buildCohortCell(
  def: (typeof COHORT_DEFS)[number],
  dexId: string | null,
  pools: ClassifiedPool[],
  asOf: Date,
  options: CohortOptions = {},
): CohortCell {
  const minSample = options.minSampleSize ?? MIN_SAMPLE_SIZE;
  const withAge = pools.map((c) => ({ ...c, age: poolAgeDays(c.pool.poolCreatedAt, asOf) }));
  const eligible = withAge.filter((c) => inCohort(c.age, def.minAgeDays, def.maxAgeDays));

  const byReason: Record<UnclassifiableReason, number> = {
    no_snapshot: 0, snapshot_expired: 0, missing_inputs: 0, invalid_inputs: 0,
  };
  let active = 0;
  let inactive = 0;
  let usedEarlier = 0;
  const snapTimes: number[] = [];
  const snapAges: number[] = [];
  for (const { activity } of eligible) {
    if (activity.status === 'active') active += 1;
    else if (activity.status === 'inactive') inactive += 1;
    else if (activity.reason) byReason[activity.reason] += 1;
    if (activity.status !== 'unclassifiable' && activity.snapshotObservedAt) {
      snapTimes.push(Date.parse(activity.snapshotObservedAt));
      if (activity.snapshotAgeMinutes !== null) snapAges.push(activity.snapshotAgeMinutes);
      if (activity.usedEarlierSnapshot) usedEarlier += 1;
    }
  }
  const classifiable = active + inactive;
  const unclassifiable = eligible.length - classifiable;
  const ages = eligible.map((c) => c.age!);
  const created = eligible
    .map((c) => c.pool.poolCreatedAt?.getTime())
    .filter((t): t is number => t !== undefined);
  const lpSynced = eligible.filter((c) => c.pool.eventsSynced).length;
  const ohlcvSynced = eligible.filter((c) => c.pool.ohlcvSynced).length;
  const classifiableShare = eligible.length ? round4(classifiable / eligible.length) : null;
  const ci = wilsonInterval(active, classifiable);
  const medianSnapAge = snapAges.length ? Math.round(median(snapAges)! * 10) / 10 : null;

  const cell: CohortCell = {
    cohort: def.key,
    dexId,
    minAgeDays: def.minAgeDays,
    maxAgeDays: def.maxAgeDays,
    poolsWithKnownAge: withAge.filter((c) => c.age !== null).length,
    eligiblePools: eligible.length,
    classifiablePools: classifiable,
    activePools: active,
    inactivePools: inactive,
    unclassifiablePools: unclassifiable,
    unclassifiableByReason: byReason,
    activityRatePct: activityRatePct(active, inactive),
    activityRateCi95: ci,
    sampleSize: classifiable,
    sampleAdequate: classifiable >= minSample,
    dataStatus: cohortDataStatus(eligible.length, classifiable, minSample),
    ageDays: range(ages),
    poolCreatedAt: timeRange(created),
    snapshotObservedAt: timeRange(snapTimes),
    medianSnapshotAgeMinutes: medianSnapAge,
    usedEarlierSnapshot: usedEarlier,
    coverage: { classifiableShare, lpEventsSyncedPools: lpSynced, ohlcvSyncedPools: ohlcvSynced },
    diagnostics: [],
  };
  cell.diagnostics = cohortDiagnostics(cell, options);
  return cell;
}

export function cohortDiagnostics(cell: CohortCell, options: CohortOptions = {}): CohortDiagnostic[] {
  const minSample = options.minSampleSize ?? MIN_SAMPLE_SIZE;
  const staleAfter = options.staleAfterMinutes ?? 240;
  const d: CohortDiagnostic[] = [];
  const label = `${cell.cohort}${cell.dexId ? ` · ${cell.dexId}` : ''}`;

  if (cell.eligiblePools === 0) {
    d.push({ code: 'NO_ELIGIBLE_POOLS', severity: 'warning', message: `${label}: no tracked pools in this age range; no rate.` });
    return d;
  }
  if (cell.sampleSize === 0) {
    d.push({ code: 'NOTHING_CLASSIFIABLE', severity: 'critical', message: `${label}: ${cell.eligiblePools} eligible pools but none classifiable; no rate.` });
  } else if (cell.sampleSize < minSample) {
    const ci = cell.activityRateCi95!;
    d.push({
      code: 'SMALL_SAMPLE',
      severity: 'warning',
      message: `${label}: rate rests on ${cell.sampleSize} classifiable pools (< ${minSample}); 95% CI ${ci.lowPct}–${ci.highPct}%. Indicative only.`,
    });
  }
  if (cell.activityRateCi95 && cell.activityRateCi95.highPct - cell.activityRateCi95.lowPct > 20 && cell.sampleSize >= minSample) {
    d.push({ code: 'WIDE_INTERVAL', severity: 'info', message: `${label}: 95% CI spans ${cell.activityRateCi95.lowPct}–${cell.activityRateCi95.highPct}%.` });
  }
  if (cell.coverage.classifiableShare !== null && cell.coverage.classifiableShare < 0.9) {
    d.push({
      code: 'LOW_CLASSIFIABLE_SHARE',
      severity: cell.coverage.classifiableShare < 0.5 ? 'critical' : 'warning',
      message: `${label}: only ${pct(cell.coverage.classifiableShare)} of eligible pools are classifiable (${describeReasons(cell)}); the rate may not represent the cohort.`,
    });
  }
  if (cell.maxAgeDays === null && cell.ageDays && cell.ageDays.max < cell.minAgeDays * 1.5) {
    d.push({
      code: 'AGES_NEAR_THRESHOLD',
      severity: 'info',
      message: `${label}: every pool is ${cell.ageDays.min}–${cell.ageDays.max} days old, so this cohort says nothing about pools much older than ${cell.minAgeDays} days.`,
    });
  }
  if (cell.medianSnapshotAgeMinutes !== null && cell.medianSnapshotAgeMinutes > staleAfter) {
    d.push({
      code: 'STALE_DECIDING_SNAPSHOTS',
      severity: 'warning',
      message: `${label}: median deciding snapshot is ${Math.round(cell.medianSnapshotAgeMinutes)} min old (> ${staleAfter}).`,
    });
  }
  if (cell.usedEarlierSnapshot > 0) {
    d.push({ code: 'USED_EARLIER_SNAPSHOTS', severity: 'info', message: `${label}: ${cell.usedEarlierSnapshot} pool(s) classified from an earlier snapshot because the newest was incomplete.` });
  }
  const lpShare = cell.coverage.lpEventsSyncedPools / cell.eligiblePools;
  if (lpShare < 0.5) {
    d.push({
      code: 'LOW_LP_EVENT_COVERAGE',
      severity: 'info',
      message: `${label}: LP events synced for ${cell.coverage.lpEventsSyncedPools} of ${cell.eligiblePools} pools; event-based metrics for this cohort cover that subset only.`,
    });
  }
  return d;
}

export function buildEligibility(
  dexId: string | null,
  pools: ClassifiedPool[],
  asOf: Date,
): CohortEligibility {
  const ages = pools.map((c) => poolAgeDays(c.pool.poolCreatedAt, asOf));
  return {
    dexId,
    totalPools: pools.length,
    unknownAge: ages.filter((a) => a === null).length,
    youngerThan7d: ages.filter((a) => a !== null && a < 7).length,
    in7to30d: ages.filter((a) => inCohort(a, 7, 30)).length,
    in30dPlus: ages.filter((a) => inCohort(a, 30, null)).length,
  };
}

/**
 * Full cohort report: all-DEX scope first, then each DEX in `dexIds`, for every cohort.
 */
export function buildCohortReport(
  classified: ClassifiedPool[],
  asOf: Date,
  dexIds: string[],
  options: CohortOptions = {},
): { eligibility: CohortEligibility[]; cells: CohortCell[] } {
  const scopes: Array<[string | null, ClassifiedPool[]]> = [
    [null, classified],
    ...dexIds.map((d): [string, ClassifiedPool[]] => [d, classified.filter((c) => c.pool.dexId === d)]),
  ];
  return {
    eligibility: scopes.map(([dexId, pools]) => buildEligibility(dexId, pools, asOf)),
    cells: COHORT_DEFS.flatMap((def) =>
      scopes.map(([dexId, pools]) => buildCohortCell(def, dexId, pools, asOf, options)),
    ),
  };
}

function describeReasons(cell: CohortCell): string {
  const parts = Object.entries(cell.unclassifiableByReason)
    .filter(([, n]) => n > 0)
    .map(([r, n]) => `${n} ${r}`);
  return parts.join(', ') || 'none';
}

function pct(v: number): string {
  return `${(v * 100).toFixed(1)}%`;
}

function round4(v: number): number {
  return Math.round(v * 10_000) / 10_000;
}
