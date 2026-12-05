import { z } from 'zod';
import { CohortKeySchema } from './cohort-activity';
import { SnapshotFreshnessStatusSchema } from './data-readiness';
import { PoolFlowWindowSchema } from './liquidity-flow';

/** Per-pool analytics summary attached to GET /pools/:network/:address. */
export const PoolAnalyticsSummarySchema = z.object({
  ageDays: z.number().nullable(),
  /** Age cohorts this pool belongs to at asOf. */
  cohorts: z.array(CohortKeySchema),
  snapshot: z.object({
    status: SnapshotFreshnessStatusSchema,
    latestObservedAt: z.string().datetime().nullable(),
    ageMinutes: z.number().nullable(),
    snapshotCount: z.number().int().nonnegative(),
  }),
  /** observed / first7d / first30d LP flow with coverage status. */
  lpFlow: z.array(PoolFlowWindowSchema),
  coverage: z.object({
    supportsLiquidityEvents: z.boolean(),
    eventsLastSyncedAt: z.string().datetime().nullable(),
    eventCoverageStartAt: z.string().datetime().nullable(),
    ohlcvLastSyncedAt: z.string().datetime().nullable(),
    dailyCandles: z.number().int().nonnegative(),
    firstCandleAt: z.string().datetime().nullable(),
    lastCandleAt: z.string().datetime().nullable(),
    /** Calendar days between first and last candle without a candle. */
    missingDailyCandles: z.number().int().nonnegative(),
  }),
  /** Data-quality caveats for this pool (empty when none). */
  flags: z.array(z.object({ code: z.string(), message: z.string() })),
});
export type PoolAnalyticsSummary = z.infer<typeof PoolAnalyticsSummarySchema>;
