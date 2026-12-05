import { z } from 'zod';

/**
 * Data readiness: how much of the tracked dataset each analytic can rely on.
 * Every figure is computed "as of" a reference time so results are reproducible.
 */

export const AgeBucketKeySchema = z.enum([
  'lt1d',
  '1to7d',
  '7to30d',
  '30to90d',
  '90dPlus',
  'unknown',
]);
export type AgeBucketKey = z.infer<typeof AgeBucketKeySchema>;

export const AgeBucketSchema = z.object({
  key: AgeBucketKeySchema,
  label: z.string(),
  minDays: z.number().nullable(),
  /** Exclusive upper bound; null = open-ended. */
  maxDays: z.number().nullable(),
  pools: z.number().int().nonnegative(),
});
export type AgeBucket = z.infer<typeof AgeBucketSchema>;

export const AgeProfileSchema = z.object({
  /** null = all DEXs combined */
  dexId: z.string().nullable(),
  totalPools: z.number().int().nonnegative(),
  unknownAgePools: z.number().int().nonnegative(),
  aged7dPlus: z.number().int().nonnegative(),
  aged30dPlus: z.number().int().nonnegative(),
  oldestCreatedAt: z.string().datetime().nullable(),
  newestCreatedAt: z.string().datetime().nullable(),
  /** Youngest and oldest age (days) inside the 30d+ cohort; shows how close it sits to the threshold. */
  aged30dPlusAgeRangeDays: z
    .object({ min: z.number(), max: z.number() })
    .nullable(),
  buckets: z.array(AgeBucketSchema),
});
export type AgeProfile = z.infer<typeof AgeProfileSchema>;

export const SnapshotFreshnessStatusSchema = z.enum([
  /** Latest snapshot is within the expected refresh window. */
  'fresh',
  /** Older than the refresh window but its 24h metrics still overlap the last 24h. */
  'stale',
  /** Older than 24h: its 24h metrics no longer describe the current state. */
  'expired',
  /** No snapshot at or before asOf. */
  'missing',
]);
export type SnapshotFreshnessStatus = z.infer<
  typeof SnapshotFreshnessStatusSchema
>;

export const SnapshotFreshnessPolicySchema = z.object({
  staleAfterMinutes: z.number().int().positive(),
  expiredAfterMinutes: z.number().int().positive(),
});
export type SnapshotFreshnessPolicy = z.infer<
  typeof SnapshotFreshnessPolicySchema
>;

export const SnapshotFreshnessSummarySchema = z.object({
  dexId: z.string().nullable(),
  totalPools: z.number().int().nonnegative(),
  fresh: z.number().int().nonnegative(),
  stale: z.number().int().nonnegative(),
  expired: z.number().int().nonnegative(),
  missing: z.number().int().nonnegative(),
  /** Latest snapshot present but missing reserve, 24h volume, or 24h buy/sell counts. */
  incompleteLatestSnapshot: z.number().int().nonnegative(),
  medianSnapshotsPerPool: z.number().nullable(),
  oldestLatestSnapshotAt: z.string().datetime().nullable(),
  newestLatestSnapshotAt: z.string().datetime().nullable(),
});
export type SnapshotFreshnessSummary = z.infer<
  typeof SnapshotFreshnessSummarySchema
>;

export const SnapshotIssueSchema = z.object({
  poolAddress: z.string(),
  dexId: z.string(),
  status: SnapshotFreshnessStatusSchema,
  latestObservedAt: z.string().datetime().nullable(),
  ageMinutes: z.number().nullable(),
  missingFields: z.array(z.string()),
});
export type SnapshotIssue = z.infer<typeof SnapshotIssueSchema>;

export const DexCoverageSchema = z.object({
  dexId: z.string(),
  supportsLiquidityEvents: z.boolean(),
  totalPools: z.number().int().nonnegative(),
  events: z.object({
    /** Pools whose LP-event history was fully synced at least once. */
    syncedPools: z.number().int().nonnegative(),
    poolsWithEvents: z.number().int().nonnegative(),
    /** syncedPools / totalPools; null when there are no pools. */
    syncedShare: z.number().nullable(),
    eventCount: z.number().int().nonnegative(),
    adds: z.number().int().nonnegative(),
    removes: z.number().int().nonnegative(),
    earliestEventAt: z.string().datetime().nullable(),
    latestEventAt: z.string().datetime().nullable(),
  }),
  ohlcv: z.object({
    syncedPools: z.number().int().nonnegative(),
    poolsWithCandles: z.number().int().nonnegative(),
    syncedShare: z.number().nullable(),
    dailyCandles: z.number().int().nonnegative(),
    /** Calendar days between each pool's first and last candle that have no candle. */
    missingDailyCandles: z.number().int().nonnegative(),
    earliestCandleAt: z.string().datetime().nullable(),
    latestCandleAt: z.string().datetime().nullable(),
  }),
});
export type DexCoverage = z.infer<typeof DexCoverageSchema>;

export const ReadinessWarningSchema = z.object({
  code: z.string(),
  severity: z.enum(['info', 'warning', 'critical']),
  message: z.string(),
});
export type ReadinessWarning = z.infer<typeof ReadinessWarningSchema>;

export const DataReadinessResponseSchema = z.object({
  network: z.string(),
  ageProfiles: z.array(AgeProfileSchema),
  snapshotPolicy: SnapshotFreshnessPolicySchema,
  snapshotFreshness: z.array(SnapshotFreshnessSummarySchema),
  /** Pools whose latest snapshot is not fresh or is incomplete (capped). */
  snapshotIssues: z.array(SnapshotIssueSchema),
  snapshotIssuesTruncated: z.boolean(),
  coverage: z.array(DexCoverageSchema),
  warnings: z.array(ReadinessWarningSchema),
  asOf: z.string().datetime(),
});
export type DataReadinessResponse = z.infer<
  typeof DataReadinessResponseSchema
>;

export const DataReadinessQuerySchema = z.object({
  network: z.string().min(1).default('solana'),
  /** Reference time for reproducible results; defaults to now. */
  asOf: z.string().datetime().optional(),
});
export type DataReadinessQuery = z.infer<typeof DataReadinessQuerySchema>;
