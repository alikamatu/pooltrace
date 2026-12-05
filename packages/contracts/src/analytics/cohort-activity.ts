import { z } from 'zod';
import {
  ActiveThresholdsSchema,
  ActivityThresholdOverridesSchema,
  ThresholdsSourceSchema,
  UnclassifiableReasonSchema,
} from './activity';

/**
 * Age-cohort activity: of pools at least N days old, how many are active now?
 *
 * This is a cross-sectional rate among pools that exist and are observed at
 * `asOf` — not a survival probability. Pools that died and were never
 * discovered are invisible, so the rate describes the tracked sample only.
 */

export const CohortKeySchema = z.enum([
  /** age >= 7 days (includes the 30d+ pools) */
  '7dPlus',
  /** age >= 30 days */
  '30dPlus',
  /** 7 <= age < 30 days; disjoint from 30dPlus, for side-by-side comparison */
  '7to30d',
]);
export type CohortKey = z.infer<typeof CohortKeySchema>;

export const RateIntervalSchema = z.object({
  /** Wilson score interval, percent, two decimals. */
  lowPct: z.number(),
  highPct: z.number(),
  confidence: z.literal(0.95),
});
export type RateInterval = z.infer<typeof RateIntervalSchema>;

export const RangeSchema = z.object({ min: z.number(), max: z.number(), median: z.number() });

export const TimeRangeSchema = z.object({
  earliest: z.string().datetime(),
  latest: z.string().datetime(),
});

/**
 * Whether a cohort result can be used as a finding.
 * - sufficient: >= minimum classifiable pools
 * - insufficient_sample: some classifiable pools, below the minimum; the rate is
 *   reported but must be presented as "insufficient data", not a finding
 * - no_classifiable_pools: eligible pools exist but none can be classified
 * - no_eligible_pools: no tracked pool is in the age range yet
 */
export const CohortDataStatusSchema = z.enum([
  'sufficient',
  'insufficient_sample',
  'no_classifiable_pools',
  'no_eligible_pools',
]);
export type CohortDataStatus = z.infer<typeof CohortDataStatusSchema>;

export const CohortDiagnosticSchema = z.object({
  code: z.string(),
  severity: z.enum(['info', 'warning', 'critical']),
  message: z.string(),
});
export type CohortDiagnostic = z.infer<typeof CohortDiagnosticSchema>;

export const CohortCellSchema = z.object({
  cohort: CohortKeySchema,
  /** null = all DEXs combined */
  dexId: z.string().nullable(),
  minAgeDays: z.number(),
  /** Exclusive upper bound; null = open-ended. */
  maxAgeDays: z.number().nullable(),

  // Counts
  /** Pools in this DEX scope with a known age. */
  poolsWithKnownAge: z.number().int().nonnegative(),
  /** Pools whose age falls in the cohort range. */
  eligiblePools: z.number().int().nonnegative(),
  classifiablePools: z.number().int().nonnegative(),
  activePools: z.number().int().nonnegative(),
  inactivePools: z.number().int().nonnegative(),
  unclassifiablePools: z.number().int().nonnegative(),
  unclassifiableByReason: z.record(UnclassifiableReasonSchema, z.number().int().nonnegative()),

  // Rates
  /** active / classifiable × 100; null when nothing is classifiable. */
  activityRatePct: z.number().nullable(),
  activityRateCi95: RateIntervalSchema.nullable(),
  /** The denominator of the rate. */
  sampleSize: z.number().int().nonnegative(),
  /** sampleSize >= minimum sample size for a headline rate. */
  sampleAdequate: z.boolean(),
  dataStatus: CohortDataStatusSchema,

  // Observation context
  ageDays: RangeSchema.nullable(),
  poolCreatedAt: TimeRangeSchema.nullable(),
  /** Observation times of the snapshots that decided classification. */
  snapshotObservedAt: TimeRangeSchema.nullable(),
  medianSnapshotAgeMinutes: z.number().nullable(),
  /** Classifications that used an earlier snapshot because the newest was incomplete. */
  usedEarlierSnapshot: z.number().int().nonnegative(),

  // Coverage within the cohort
  coverage: z.object({
    /** classifiable / eligible; null when no eligible pools. */
    classifiableShare: z.number().nullable(),
    lpEventsSyncedPools: z.number().int().nonnegative(),
    ohlcvSyncedPools: z.number().int().nonnegative(),
  }),

  diagnostics: z.array(CohortDiagnosticSchema),
});
export type CohortCell = z.infer<typeof CohortCellSchema>;

export const CohortEligibilitySchema = z.object({
  dexId: z.string().nullable(),
  totalPools: z.number().int().nonnegative(),
  /** No pool_created_at: cannot be placed in any cohort. */
  unknownAge: z.number().int().nonnegative(),
  /** Younger than 7 days: in no cohort. */
  youngerThan7d: z.number().int().nonnegative(),
  in7to30d: z.number().int().nonnegative(),
  in30dPlus: z.number().int().nonnegative(),
});
export type CohortEligibility = z.infer<typeof CohortEligibilitySchema>;

export const CohortActivityQuerySchema = ActivityThresholdOverridesSchema.extend({
  network: z.string().min(1).default('solana'),
  asOf: z.string().datetime().optional(),
});
export type CohortActivityQuery = z.infer<typeof CohortActivityQuerySchema>;

export const CohortActivityResponseSchema = z.object({
  network: z.string(),
  thresholds: ActiveThresholdsSchema,
  thresholdsSource: ThresholdsSourceSchema,
  snapshotMaxAgeMinutes: z.number().int().positive(),
  minSampleSize: z.number().int().positive(),
  /** DEX scopes reported, in order; null = all DEXs. */
  dexIds: z.array(z.string()),
  eligibility: z.array(CohortEligibilitySchema),
  cells: z.array(CohortCellSchema),
  methodology: z.string(),
  asOf: z.string().datetime(),
});
export type CohortActivityResponse = z.infer<typeof CohortActivityResponseSchema>;
