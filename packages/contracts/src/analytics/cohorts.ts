import { z } from 'zod';

export const ActiveThresholdsSchema = z.object({
  reserveUsd: z.number().nonnegative(),
  volume24hUsd: z.number().nonnegative(),
  transactions24h: z.number().int().nonnegative(),
});

export type ActiveThresholds = z.infer<typeof ActiveThresholdsSchema>;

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
  age: z.enum(['7d', '30d']).default('30d'),
  dex: z.string().min(1).optional(),
  network: z.string().min(1).default('solana'),
});

export type CohortQuery = z.infer<typeof CohortQuerySchema>;

export const CohortAnalyticsResponseSchema = z.object({
  cohort: z.enum(['7d+', '30d+']),
  network: z.string(),
  dex: z.string().nullable(),
  totalPools: z.number().int().min(0),
  classifiablePools: z.number().int().min(0),
  unclassifiablePools: z.number().int().min(0),
  activePools: z.number().int().min(0),
  activityRate: z.number().nullable(),
  thresholds: ActiveThresholdsSchema,
  caveat: z.string(),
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
});

export type DexComparisonItem = z.infer<typeof DexComparisonItemSchema>;

export const DexComparisonResponseSchema = z.object({
  network: z.string(),
  thresholds: ActiveThresholdsSchema,
  dexes: z.array(DexComparisonItemSchema),
  coverageNote: z.string(),
  asOf: z.string().datetime(),
});

export type DexComparisonResponse = z.infer<typeof DexComparisonResponseSchema>;
