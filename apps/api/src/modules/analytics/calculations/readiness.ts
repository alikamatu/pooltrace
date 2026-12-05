import { Prisma } from '@prisma/client';
import type {
  AgeBucket,
  AgeBucketKey,
  SnapshotFreshnessPolicy,
  SnapshotFreshnessStatus,
} from '@pooltrace/contracts';

/** Pure, DB-free calculations shared by the analytics repository and services. */

export const MS_PER_DAY = 86_400_000;
export const MS_PER_MINUTE = 60_000;

export const AGE_BUCKET_DEFS: ReadonlyArray<
  Omit<AgeBucket, 'pools'> & { key: Exclude<AgeBucketKey, 'unknown'> }
> = [
  { key: 'lt1d', label: '<1d', minDays: 0, maxDays: 1 },
  { key: '1to7d', label: '1–7d', minDays: 1, maxDays: 7 },
  { key: '7to30d', label: '7–30d', minDays: 7, maxDays: 30 },
  { key: '30to90d', label: '30–90d', minDays: 30, maxDays: 90 },
  { key: '90dPlus', label: '90d+', minDays: 90, maxDays: null },
];

/** Exact (unrounded) pool age in days at `asOf`; null when creation time is unknown. */
export function poolAgeDays(
  poolCreatedAt: Date | null,
  asOf: Date,
): number | null {
  if (!poolCreatedAt) return null;
  return Math.max(0, asOf.getTime() - poolCreatedAt.getTime()) / MS_PER_DAY;
}

export function ageBucketKey(ageDays: number | null): AgeBucketKey {
  if (ageDays === null) return 'unknown';
  for (const def of AGE_BUCKET_DEFS) {
    if (ageDays >= (def.minDays ?? 0) && (def.maxDays === null || ageDays < def.maxDays)) {
      return def.key;
    }
  }
  return 'unknown';
}

/** Counts pools per bucket, always returning every bucket (zeros included) plus `unknown`. */
export function buildAgeBuckets(ages: Array<number | null>): AgeBucket[] {
  const counts = new Map<AgeBucketKey, number>();
  for (const age of ages) {
    const key = ageBucketKey(age);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [
    ...AGE_BUCKET_DEFS.map((def) => ({ ...def, pools: counts.get(def.key) ?? 0 })),
    {
      key: 'unknown' as const,
      label: 'unknown',
      minDays: null,
      maxDays: null,
      pools: counts.get('unknown') ?? 0,
    },
  ];
}

/**
 * Freshness of a pool's latest snapshot. "expired" means the snapshot's 24h
 * metrics no longer overlap the 24h before asOf, so they must not be used to
 * call the pool active or inactive now.
 */
export function classifySnapshotFreshness(
  latestObservedAt: Date | null,
  asOf: Date,
  policy: SnapshotFreshnessPolicy,
): { status: SnapshotFreshnessStatus; ageMinutes: number | null } {
  if (!latestObservedAt) return { status: 'missing', ageMinutes: null };
  const ageMinutes =
    Math.max(0, asOf.getTime() - latestObservedAt.getTime()) / MS_PER_MINUTE;
  const status: SnapshotFreshnessStatus =
    ageMinutes > policy.expiredAfterMinutes
      ? 'expired'
      : ageMinutes > policy.staleAfterMinutes
        ? 'stale'
        : 'fresh';
  return { status, ageMinutes: Math.round(ageMinutes * 10) / 10 };
}

/**
 * Default policy: a snapshot is stale after two missed refresh cycles, and
 * expired after 24h (the window its 24h volume/transaction counts describe).
 */
export function defaultFreshnessPolicy(
  snapshotRefreshIntervalMinutes: number,
): SnapshotFreshnessPolicy {
  const expiredAfterMinutes = 24 * 60;
  return {
    staleAfterMinutes: Math.min(
      expiredAfterMinutes,
      Math.max(1, Math.round(snapshotRefreshIntervalMinutes * 2)),
    ),
    expiredAfterMinutes,
  };
}

/** Required inputs for activity classification that are null on a snapshot. */
export function missingActivityFields(snapshot: {
  reserveUsd: string | null;
  volume24hUsd: string | null;
  buyCount24h: number | null;
  sellCount24h: number | null;
}): string[] {
  const missing: string[] = [];
  if (snapshot.reserveUsd === null) missing.push('reserveUsd');
  if (snapshot.volume24hUsd === null) missing.push('volume24hUsd');
  if (snapshot.buyCount24h === null) missing.push('buyCount24h');
  if (snapshot.sellCount24h === null) missing.push('sellCount24h');
  return missing;
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1]! + sorted[mid]!) / 2
    : sorted[mid]!;
}

export function share(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 10_000) / 10_000 : null;
}

/** Exact median of decimal strings (no float conversion); null when empty. */
export function medianDecimal(values: string[]): string | null {
  if (!values.length) return null;
  const D = Prisma.Decimal.clone({ precision: 100 });
  const sorted = values.map((v) => new D(v)).sort((a, b) => a.comparedTo(b));
  const mid = Math.floor(sorted.length / 2);
  return (sorted.length % 2 ? sorted[mid]! : sorted[mid - 1]!.plus(sorted[mid]!).dividedBy(2)).toFixed();
}
