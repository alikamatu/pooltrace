import { z } from 'zod';

export const HealthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  service: z.literal('pooltrace-api'),
  database: z.enum(['up', 'down']),
  timestamp: z.string().datetime(),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;

export const SyncRunStatusSchema = z.enum([
  'running',
  'succeeded',
  'partial',
  'failed',
  'skipped',
]);

export type SyncRunStatus = z.infer<typeof SyncRunStatusSchema>;

/** Outcome of one ingestion run; null on runs recorded before outcomes were tracked. */
export const IngestionResultKindSchema = z.enum([
  'populated',
  'empty',
  'partial',
  'failed',
  'skipped',
]);

export type IngestionResultKind = z.infer<typeof IngestionResultKindSchema>;

export const SyncRunDtoSchema = z.object({
  id: z.string().uuid(),
  status: SyncRunStatusSchema,
  startedAt: z.string().datetime(),
  endedAt: z.string().datetime().nullable(),
  durationMs: z.number().int().nonnegative().nullable(),
  apiRequests: z.number().int().nonnegative(),
  resultKind: IngestionResultKindSchema.nullable(),
  recordsWritten: z.number().int().nonnegative().nullable(),
  errorCode: z.string().nullable(),
  errorMessage: z.string().nullable(),
});

export type SyncRunDto = z.infer<typeof SyncRunDtoSchema>;

export const SyncResourceStatusDtoSchema = z.object({
  resourceKey: z.string(),
  /** Status of the latest run that was not skipped (skips do not mask health). */
  lastStatus: SyncRunStatusSchema.nullable(),
  lastResultKind: IngestionResultKindSchema.nullable(),
  isEmptyResult: z.boolean(),
  hasPendingCursor: z.boolean(),
  lastSuccessfulAt: z.string().datetime().nullable(),
  lastAttemptedAt: z.string().datetime().nullable(),
  ageMinutes: z.number().nonnegative().nullable(),
  lastErrorCode: z.string().nullable(),
  lastErrorMessage: z.string().nullable(),
  recentRuns: z.array(SyncRunDtoSchema),
});

export type SyncResourceStatusDto = z.infer<typeof SyncResourceStatusDtoSchema>;

/** Whether a sync feed is inside its expected update window. */
export const DataFreshnessStatusSchema = z.enum(['fresh', 'stale', 'unavailable']);

export type DataFreshnessStatus = z.infer<typeof DataFreshnessStatusSchema>;

/**
 * One product feed rolled up from per-resource sync state.
 * Status is unavailable when nothing has ever succeeded, stale when the newest
 * success is older than expectedWindowMinutes, and fresh otherwise.
 */
export const SyncFreshnessRollupSchema = z.object({
  id: z.enum(['poolDiscovery', 'snapshots', 'liquidityEvents', 'ohlcv']),
  label: z.string(),
  status: DataFreshnessStatusSchema,
  lastSuccessfulAt: z.string().datetime().nullable(),
  ageMinutes: z.number().nonnegative().nullable(),
  expectedWindowMinutes: z.number().int().positive(),
  resourceCount: z.number().int().nonnegative(),
  failedResources: z.number().int().nonnegative(),
  emptyResources: z.number().int().nonnegative(),
});

export type SyncFreshnessRollup = z.infer<typeof SyncFreshnessRollupSchema>;

export const SyncStatusResponseSchema = z.object({
  totalResources: z.number().int().nonnegative(),
  healthyResources: z.number().int().nonnegative(),
  emptyResultResources: z.number().int().nonnegative(),
  failedResources: z.number().int().nonnegative(),
  partialResources: z.number().int().nonnegative(),
  /** Resources whose every run so far was skipped. */
  skippedResources: z.number().int().nonnegative(),
  /** Resources registered in sync_states that have never run. */
  neverRunResources: z.number().int().nonnegative(),
  failingOrPartialResources: z.number().int().nonnegative(),
  totalApiRequestsLast24h: z.number().int().nonnegative(),
  lastSuccessfulSyncAt: z.string().datetime().nullable(),
  /** Pool discovery, snapshots, liquidity events, and OHLCV, in that order. */
  freshness: z.array(SyncFreshnessRollupSchema),
  resources: z.array(SyncResourceStatusDtoSchema),
  asOf: z.string().datetime(),
});

export type SyncStatusResponse = z.infer<typeof SyncStatusResponseSchema>;
