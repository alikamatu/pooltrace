import { z } from 'zod';
import {
  ActiveThresholdsSchema,
  LiquidityEventFlowSummarySchema,
} from '../analytics/cohorts';
import { CoverageMetadataSchema } from './pagination';

export const OverviewResponseSchema = z.object({
  network: z.string(),
  trackedPools: z.number().int().min(0),
  classifiablePools: z.number().int().min(0),
  unclassifiablePools: z.number().int().min(0),
  activePools: z.number().int().min(0),
  activityRate7dPlus: z.number().nullable(),
  activityRate30dPlus: z.number().nullable(),
  observedReserveTotalUsd: z.string(),
  lpEventFlow: LiquidityEventFlowSummarySchema,
  thresholds: ActiveThresholdsSchema,
  coverage: CoverageMetadataSchema,
  lastSuccessfulSyncAt: z.string().datetime().nullable(),
  asOf: z.string().datetime(),
});

export type OverviewResponse = z.infer<typeof OverviewResponseSchema>;
