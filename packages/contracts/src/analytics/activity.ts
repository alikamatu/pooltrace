import { z } from 'zod';

export const ActiveThresholdsSchema = z.object({
  reserveUsd: z.number().nonnegative(),
  volume24hUsd: z.number().nonnegative(),
  transactions24h: z.number().int().nonnegative(),
});
export type ActiveThresholds = z.infer<typeof ActiveThresholdsSchema>;

export const PoolActivityStatusSchema = z.enum([
  'active',
  'inactive',
  'unclassifiable',
]);
export type PoolActivityStatus = z.infer<typeof PoolActivityStatusSchema>;

/** The three criteria a pool must all meet to be "active". */
export const ActivityCriterionSchema = z.enum([
  'reserveUsd',
  'volume24hUsd',
  'transactions24h',
]);
export type ActivityCriterion = z.infer<typeof ActivityCriterionSchema>;

/** Why a pool could not be classified. */
export const UnclassifiableReasonSchema = z.enum([
  /** No snapshot at or before asOf. */
  'no_snapshot',
  /** Snapshots exist, but none is recent enough for its 24h metrics to describe now. */
  'snapshot_expired',
  /** Recent snapshots exist, but none has all required inputs. */
  'missing_inputs',
  /** A required input is present but unusable (negative, non-numeric, fractional count). */
  'invalid_inputs',
]);
export type UnclassifiableReason = z.infer<typeof UnclassifiableReasonSchema>;

/**
 * Optional per-request threshold overrides for sensitivity analysis. Any
 * omitted value falls back to the configured default.
 */
export const ActivityThresholdOverridesSchema = z.object({
  activeMinReserveUsd: z.coerce.number().finite().nonnegative().optional(),
  activeMinVolume24hUsd: z.coerce.number().finite().nonnegative().optional(),
  activeMinTransactions24h: z.coerce.number().int().nonnegative().optional(),
});
export type ActivityThresholdOverrides = z.infer<
  typeof ActivityThresholdOverridesSchema
>;

export const ThresholdsSourceSchema = z.enum(['config', 'request']);
export type ThresholdsSource = z.infer<typeof ThresholdsSourceSchema>;

/** Classification detail for one pool. */
export const PoolActivityDetailSchema = z.object({
  status: PoolActivityStatusSchema,
  /** Set only when status is unclassifiable. */
  reason: UnclassifiableReasonSchema.nullable(),
  /** Criteria below threshold; set only when status is inactive. */
  failedCriteria: z.array(ActivityCriterionSchema),
  missingInputs: z.array(z.string()),
  invalidInputs: z.array(z.string()),
  /** Snapshot the classification used (latest valid one in the window). */
  snapshotObservedAt: z.string().datetime().nullable(),
  snapshotAgeMinutes: z.number().nullable(),
  /** True when a newer snapshot existed but was incomplete or invalid. */
  usedEarlierSnapshot: z.boolean(),
  inputs: z.object({
    reserveUsd: z.string().nullable(),
    volume24hUsd: z.string().nullable(),
    transactions24h: z.number().int().nullable(),
  }),
});
export type PoolActivityDetail = z.infer<typeof PoolActivityDetailSchema>;

export const PoolActivityItemSchema = PoolActivityDetailSchema.extend({
  poolAddress: z.string(),
  dexId: z.string(),
  name: z.string().nullable(),
  poolCreatedAt: z.string().datetime().nullable(),
  ageDays: z.number().nullable(),
});
export type PoolActivityItem = z.infer<typeof PoolActivityItemSchema>;

export const ActivitySummarySchema = z.object({
  totalPools: z.number().int().nonnegative(),
  active: z.number().int().nonnegative(),
  inactive: z.number().int().nonnegative(),
  unclassifiable: z.number().int().nonnegative(),
  unclassifiableByReason: z.record(UnclassifiableReasonSchema, z.number().int().nonnegative()),
  /** Inactive pools failing each criterion (a pool can fail several). */
  inactiveByFailedCriterion: z.record(ActivityCriterionSchema, z.number().int().nonnegative()),
  /** active / (active + inactive) × 100; null when nothing is classifiable. */
  activityRate: z.number().nullable(),
});
export type ActivitySummary = z.infer<typeof ActivitySummarySchema>;

export const PoolActivityQuerySchema = ActivityThresholdOverridesSchema.extend({
  network: z.string().min(1).default('solana'),
  dex: z.string().min(1).optional(),
  status: PoolActivityStatusSchema.optional(),
  asOf: z.string().datetime().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type PoolActivityQuery = z.infer<typeof PoolActivityQuerySchema>;

export const PoolActivityResponseSchema = z.object({
  network: z.string(),
  dex: z.string().nullable(),
  thresholds: ActiveThresholdsSchema,
  thresholdsSource: ThresholdsSourceSchema,
  /** Snapshots older than this are not used: their 24h metrics no longer describe now. */
  snapshotMaxAgeMinutes: z.number().int().positive(),
  summary: ActivitySummarySchema,
  pools: z.array(PoolActivityItemSchema),
  pagination: z.object({
    page: z.number().int().min(1),
    limit: z.number().int().min(1),
    total: z.number().int().min(0),
    totalPages: z.number().int().min(0),
  }),
  asOf: z.string().datetime(),
});
export type PoolActivityResponse = z.infer<typeof PoolActivityResponseSchema>;
