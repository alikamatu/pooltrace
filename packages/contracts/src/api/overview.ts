import { z } from 'zod';
import {
  ActivitySummarySchema,
  ActivityThresholdOverridesSchema,
  ThresholdsSourceSchema,
} from '../analytics/activity';
import { CohortCellSchema, CohortDataStatusSchema } from '../analytics/cohort-activity';
import {
  ActiveThresholdsSchema,
  LiquidityEventFlowSummarySchema,
} from '../analytics/cohorts';
import {
  ReadinessWarningSchema,
  SnapshotFreshnessSummarySchema,
} from '../analytics/data-readiness';
import { FlowAggregateSchema } from '../analytics/liquidity-flow';
import { CoverageMetadataSchema } from './pagination';

export const OverviewResponseSchema = z.object({
  network: z.string(),
  trackedPools: z.number().int().min(0),
  classifiablePools: z.number().int().min(0),
  unclassifiablePools: z.number().int().min(0),
  activePools: z.number().int().min(0),
  activityRate7dPlus: z.number().nullable(),
  activityRate30dPlus: z.number().nullable(),
  /** Read each rate together with its status; anything but 'sufficient' is not a finding. */
  activityRate7dPlusStatus: CohortDataStatusSchema,
  activityRate30dPlusStatus: CohortDataStatusSchema,
  observedReserveTotalUsd: z.string(),
  /**
   * Sum of each pool's 24h volume from the same snapshot its activity
   * classification used (latest valid snapshot within snapshotMaxAgeMinutes).
   * Pools without such a snapshot are left out and counted in poolsWithoutVolume.
   */
  volume24h: z.object({
    totalUsd: z.string(),
    poolsCounted: z.number().int().min(0),
    poolsWithoutVolume: z.number().int().min(0),
  }),
  lpEventFlow: LiquidityEventFlowSummarySchema,
  thresholds: ActiveThresholdsSchema,
  thresholdsSource: ThresholdsSourceSchema,
  coverage: CoverageMetadataSchema,
  lastSuccessfulSyncAt: z.string().datetime().nullable(),
  /** Active / inactive / unclassifiable counts with reasons. */
  activity: ActivitySummarySchema,
  snapshotMaxAgeMinutes: z.number().int().positive(),
  /** All-DEX 7d+, 30d+ and 7–30d cells with CIs, sample sizes and diagnostics. */
  cohorts: z.array(CohortCellSchema),
  /** Coverage behind lpEventFlow (observed window, all DEXs). */
  lpFlowCoverage: FlowAggregateSchema,
  dataQuality: z.object({
    snapshotFreshness: SnapshotFreshnessSummarySchema,
    warnings: z.array(ReadinessWarningSchema),
  }),
  asOf: z.string().datetime(),
});

export const OverviewQuerySchema = ActivityThresholdOverridesSchema.extend({
  network: z.string().min(1).default('solana'),
  asOf: z.string().datetime().optional(),
});
export type OverviewQuery = z.infer<typeof OverviewQuerySchema>;

export type OverviewResponse = z.infer<typeof OverviewResponseSchema>;
