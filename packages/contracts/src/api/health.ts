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
]);

export type SyncRunStatus = z.infer<typeof SyncRunStatusSchema>;

export const SyncRunDtoSchema = z.object({
  id: z.string().uuid(),
  status: SyncRunStatusSchema,
  startedAt: z.string().datetime(),
  endedAt: z.string().datetime().nullable(),
  durationMs: z.number().int().nonnegative().nullable(),
  apiRequests: z.number().int().nonnegative(),
  errorCode: z.string().nullable(),
  errorMessage: z.string().nullable(),
});

export type SyncRunDto = z.infer<typeof SyncRunDtoSchema>;

export const SyncResourceStatusDtoSchema = z.object({
  resourceKey: z.string(),
  lastStatus: SyncRunStatusSchema.nullable(),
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

export const SyncStatusResponseSchema = z.object({
  totalResources: z.number().int().nonnegative(),
  healthyResources: z.number().int().nonnegative(),
  emptyResultResources: z.number().int().nonnegative(),
  failedResources: z.number().int().nonnegative(),
  partialResources: z.number().int().nonnegative(),
  failingOrPartialResources: z.number().int().nonnegative(),
  totalApiRequestsLast24h: z.number().int().nonnegative(),
  lastSuccessfulSyncAt: z.string().datetime().nullable(),
  resources: z.array(SyncResourceStatusDtoSchema),
  asOf: z.string().datetime(),
});

export type SyncStatusResponse = z.infer<typeof SyncStatusResponseSchema>;
