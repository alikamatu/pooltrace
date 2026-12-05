import { z } from 'zod';

import {
  ActiveThresholdsSchema,
  ThresholdsSourceSchema,
} from './activity';
import {
  CohortCellSchema,
  CohortDataStatusSchema,
  RateIntervalSchema,
} from './cohort-activity';
import { FlowAggregateSchema } from './liquidity-flow';

export { ActiveThresholdsSchema };
export type { ActiveThresholds } from './activity';

export const LiquidityEventFlowSummarySchema = z.object({
  grossAddsUsd: z.string(),
  grossRemovalsUsd: z.string(),
  netLpEventFlowUsd: z.string(),
  eventCount: z.number().int().min(0),
  supportedDexIds: z.array(z.string()),
  windowLabel: z.string(),
});

export type LiquidityEventFlowSummary = z.infer<
  typeof LiquidityEventFlowSummarySchema
>;

export const CohortQuerySchema = z.object({
  /** 7d = age >= 7d, 30d = age >= 30d, 7to30d = 7 <= age < 30d */
  age: z.enum(['7d', '30d', '7to30d']).default('30d'),
  asOf: z.string().datetime().optional(),
  dex: z.string().min(1).optional(),
  network: z.string().min(1).default('solana'),
  /** Optional per-request activity threshold overrides (see ActivityThresholdOverridesSchema). */
  activeMinReserveUsd: z.coerce.number().finite().nonnegative().optional(),
  activeMinVolume24hUsd: z.coerce.number().finite().nonnegative().optional(),
  activeMinTransactions24h: z.coerce.number().int().nonnegative().optional(),
});

export type CohortQuery = z.infer<typeof CohortQuerySchema>;

export const CohortAnalyticsResponseSchema = z.object({
  cohort: z.enum(['7d+', '30d+', '7–30d']),
  network: z.string(),
  dex: z.string().nullable(),
  /** Pools in the age range. */
  totalPools: z.number().int().min(0),
  classifiablePools: z.number().int().min(0),
  unclassifiablePools: z.number().int().min(0),
  activePools: z.number().int().min(0),
  inactivePools: z.number().int().min(0),
  /** Pools left out of the rate (unclassifiable: no valid snapshot or missing inputs). */
  excludedPools: z.number().int().min(0),
  /** active / classifiable × 100; read together with dataStatus. */
  activityRate: z.number().nullable(),
  dataStatus: CohortDataStatusSchema,
  thresholds: ActiveThresholdsSchema,
  thresholdsSource: ThresholdsSourceSchema,
  caveat: z.string(),
  /** Full cell for the requested scope: CI, sample size, observation times, diagnostics. */
  detail: CohortCellSchema,
  /** Same cohort per DEX (only when no dex filter is given). */
  byDex: z.array(CohortCellSchema),
  asOf: z.string().datetime(),
});

export type CohortAnalyticsResponse = z.infer<
  typeof CohortAnalyticsResponseSchema
>;

export const DexComparisonItemSchema = z.object({
  dexId: z.string(),
  dexName: z.string(),
  supportsLiquidityEvents: z.boolean(),
  totalPools: z.number().int().min(0),
  classifiablePools: z.number().int().min(0),
  unclassifiablePools: z.number().int().min(0),
  activePools: z.number().int().min(0),
  activityRate: z.number().nullable(),
  medianReserveUsd: z.string().nullable(),
  medianVolume24hUsd: z.string().nullable(),
  grossAddsUsd: z.string().nullable(),
  grossRemovalsUsd: z.string().nullable(),
  netLpEventFlowUsd: z.string().nullable(),
  /** Classifiable pools behind activityRate. */
  sampleSize: z.number().int().min(0),
  sampleAdequate: z.boolean(),
  dataStatus: CohortDataStatusSchema,
  /** How much of this DEX's tracked sample each metric rests on. */
  coverage: z.object({
    /** classifiable / tracked */
    classifiableShare: z.number().nullable(),
    /** Pools whose latest snapshot is within two refresh cycles. */
    freshSnapshotPools: z.number().int().min(0),
    lpEventsSyncedPools: z.number().int().min(0),
    lpEventsSyncedShare: z.number().nullable(),
    ohlcvSyncedPools: z.number().int().min(0),
    ohlcvSyncedShare: z.number().nullable(),
  }),
  activityRateCi95: RateIntervalSchema.nullable(),
  /** 7d+, 30d+ and 7–30d cohort cells for this DEX. */
  cohorts: z.array(CohortCellSchema),
  /** observed / first7d / first30d LP flow with coverage; empty when the DEX has no LP events. */
  lpFlow: z.array(FlowAggregateSchema),
});

export type DexComparisonItem = z.infer<typeof DexComparisonItemSchema>;

export const DexComparisonVerdictSchema = z.enum([
  /** 95% CI of (A − B) lies entirely above zero */
  'a_higher',
  /** 95% CI of (A − B) lies entirely below zero */
  'b_higher',
  /** Both samples adequate but the CI includes zero */
  'no_clear_difference',
  /** A sample is empty or below the minimum size; no verdict */
  'insufficient_data',
]);
export type DexComparisonVerdict = z.infer<typeof DexComparisonVerdictSchema>;

export const DexPairComparisonSchema = z.object({
  dexA: z.string(),
  dexB: z.string(),
  /** 'allPools' or a cohort key */
  scope: z.enum(['allPools', '7dPlus', '30dPlus', '7to30d']),
  rateAPct: z.number().nullable(),
  rateBPct: z.number().nullable(),
  sampleSizeA: z.number().int().min(0),
  sampleSizeB: z.number().int().min(0),
  /** rateA − rateB, percentage points */
  differencePct: z.number().nullable(),
  /** Newcombe hybrid-score 95% interval for the difference, percentage points */
  differenceCi95: z.object({ lowPct: z.number(), highPct: z.number() }).nullable(),
  verdict: DexComparisonVerdictSchema,
  summary: z.string(),
});
export type DexPairComparison = z.infer<typeof DexPairComparisonSchema>;

export const DexComparisonQuerySchema = z.object({
  network: z.string().min(1).default('solana'),
  asOf: z.string().datetime().optional(),
  /** Include registry DEXs with no tracked pools (default false). */
  includeEmpty: z
    .preprocess((v) => (v === 'true' || v === '1' || v === true ? true : v === undefined || v === '' || v === 'false' || v === '0' || v === false ? false : v), z.boolean())
    .default(false),
  activeMinReserveUsd: z.coerce.number().finite().nonnegative().optional(),
  activeMinVolume24hUsd: z.coerce.number().finite().nonnegative().optional(),
  activeMinTransactions24h: z.coerce.number().int().nonnegative().optional(),
});
export type DexComparisonQuery = z.infer<typeof DexComparisonQuerySchema>;

export const DexComparisonResponseSchema = z.object({
  network: z.string(),
  thresholds: ActiveThresholdsSchema,
  thresholdsSource: ThresholdsSourceSchema,
  dexes: z.array(DexComparisonItemSchema),
  /** Pairwise activity-rate comparisons between LP-event DEXs. */
  comparisons: z.array(DexPairComparisonSchema),
  coverageNote: z.string(),
  asOf: z.string().datetime(),
});

export type DexComparisonResponse = z.infer<typeof DexComparisonResponseSchema>;
