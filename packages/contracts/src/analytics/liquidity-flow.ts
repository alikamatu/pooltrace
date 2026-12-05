import { z } from 'zod';

/**
 * LP event flow: USD value of liquidity added to and removed from pools.
 *
 * Every window carries an explicit coverage status, so "no events because the
 * window was never ingested" is never reported as "no events happened".
 */

export const FlowWindowKeySchema = z.enum([
  /** Everything ingested for the pool, from coverage start to its last complete sync. */
  'observed',
  /** [pool_created_at, pool_created_at + 7d) */
  'first7d',
  /** [pool_created_at, pool_created_at + 30d) */
  'first30d',
]);
export type FlowWindowKey = z.infer<typeof FlowWindowKeySchema>;

export const FlowCoverageStatusSchema = z.enum([
  /** Window fully ingested; zero events here means genuinely zero. */
  'covered',
  /** Pool is younger than the window at asOf: the window has not finished. */
  'not_mature',
  /** No pool_created_at, so the window cannot be placed. */
  'unknown_creation_time',
  /** DEX has no validated LP-events endpoint. */
  'dex_unsupported',
  /** LP-event history has never been fully synced for this pool. */
  'never_synced',
  /** Last complete sync finished before the window ended; later events may be missing. */
  'synced_before_window_end',
  /** Window starts before the provider's LP-event history floor. */
  'before_history_floor',
]);
export type FlowCoverageStatus = z.infer<typeof FlowCoverageStatusSchema>;

export const FlowSideSchema = z.object({
  count: z.number().int().nonnegative(),
  /** Exact sum of each event's effective USD value (see priceAdjustments). */
  usd: z.string(),
});

export const PriceCheckSchema = z.enum([
  'ok',
  /** No USD value from the provider. */
  'unpriced',
  /** Proportional-deposit DEX and the two sides' USD values differ by > 5×. */
  'side_mismatch',
  /** Base price outside [day low ÷ 5, day high × 5] of the pool's daily candle. */
  'off_daily_range',
]);
export type PriceCheck = z.infer<typeof PriceCheckSchema>;

export const PriceAdjustmentsSchema = z.object({
  /** Suspect events counted at a re-derived value (reference-asset side or daily close). */
  repriced: z.number().int().nonnegative(),
  /** Suspect events with no trustworthy reference; left out of USD sums. */
  excluded: z.number().int().nonnegative(),
  /** What the provider stated for the repriced + excluded events. */
  statedUsd: z.string(),
  /** What the repriced events were counted at instead. */
  effectiveUsd: z.string(),
});
export type PriceAdjustments = z.infer<typeof PriceAdjustmentsSchema>;

export const FlowAmountsSchema = z.object({
  adds: FlowSideSchema,
  removes: FlowSideSchema,
  /** adds.usd − removes.usd */
  netUsd: z.string(),
  eventCount: z.number().int().nonnegative(),
  /** Events with no USD value; when > 0 the USD sums are lower bounds. */
  unpricedEvents: z.number().int().nonnegative(),
  priceAdjustments: PriceAdjustmentsSchema,
  /** False when any event is unpriced or excluded by a price check. */
  usdComplete: z.boolean(),
});
export type FlowAmounts = z.infer<typeof FlowAmountsSchema>;

export const PoolFlowWindowSchema = z.object({
  window: FlowWindowKeySchema,
  coverage: FlowCoverageStatusSchema,
  /** Window bounds; null when they cannot be determined. `end` is exclusive for first-N-day windows. */
  start: z.string().datetime().nullable(),
  end: z.string().datetime().nullable(),
  /** Null unless coverage is 'covered'. */
  amounts: FlowAmountsSchema.nullable(),
  /** 'events' or 'zero_events' when covered; 'no_coverage' otherwise. */
  outcome: z.enum(['events', 'zero_events', 'no_coverage']),
});
export type PoolFlowWindow = z.infer<typeof PoolFlowWindowSchema>;

export const PoolFlowItemSchema = z.object({
  poolAddress: z.string(),
  dexId: z.string(),
  name: z.string().nullable(),
  poolCreatedAt: z.string().datetime().nullable(),
  ageDays: z.number().nullable(),
  eventsLastSyncedAt: z.string().datetime().nullable(),
  windows: z.array(PoolFlowWindowSchema),
});
export type PoolFlowItem = z.infer<typeof PoolFlowItemSchema>;

export const FlowDiagnosticSchema = z.object({
  code: z.string(),
  severity: z.enum(['info', 'warning', 'critical']),
  message: z.string(),
});

/**
 * Whether a flow aggregate can be used as a finding.
 * - sufficient: >= minimum covered pools and >= 50% of eligible pools covered
 * - insufficient_coverage: some covered pools, below either bar
 * - no_covered_pools: eligible pools exist but none is covered (unknown, not zero)
 * - no_mature_pools: no pool is old enough for the window to have ended
 */
export const FlowDataStatusSchema = z.enum([
  'sufficient',
  'insufficient_coverage',
  'no_covered_pools',
  'no_mature_pools',
]);
export type FlowDataStatus = z.infer<typeof FlowDataStatusSchema>;

export const FlowAggregateSchema = z.object({
  window: FlowWindowKeySchema,
  /** null = all DEXs */
  dexId: z.string().nullable(),
  /** Pools in scope (for first-N windows: before maturity filtering). */
  poolsInScope: z.number().int().nonnegative(),
  /** Pools whose window has finished (age >= N days); all pools for 'observed'. */
  maturePools: z.number().int().nonnegative(),
  coveredPools: z.number().int().nonnegative(),
  coveredWithEvents: z.number().int().nonnegative(),
  coveredZeroEvents: z.number().int().nonnegative(),
  /** coveredPools / maturePools; null when no mature pools. */
  coverageShare: z.number().nullable(),
  dataStatus: FlowDataStatusSchema,
  notCoveredByReason: z.record(FlowCoverageStatusSchema, z.number().int().nonnegative()),
  /** Sums over covered pools only. */
  totals: FlowAmountsSchema,
  poolsNetPositive: z.number().int().nonnegative(),
  poolsNetNegative: z.number().int().nonnegative(),
  poolsNetZero: z.number().int().nonnegative(),
  medianNetUsd: z.string().nullable(),
  diagnostics: z.array(FlowDiagnosticSchema),
});
export type FlowAggregate = z.infer<typeof FlowAggregateSchema>;

export const LiquidityFlowQuerySchema = z.object({
  network: z.string().min(1).default('solana'),
  dex: z.string().min(1).optional(),
  asOf: z.string().datetime().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  /** Sort pools by a covered window's amounts; uncovered windows sort last. */
  sortWindow: FlowWindowKeySchema.default('observed'),
  sort: z.enum(['netUsd', 'grossAddsUsd', 'grossRemovalsUsd', 'eventCount', 'ageDays']).default('netUsd'),
  order: z.enum(['asc', 'desc']).default('asc'),
  /** Only pools whose sortWindow has this outcome. */
  outcome: z.enum(['events', 'zero_events', 'no_coverage']).optional(),
  /** Include per-pool rows (default true). */
  includePools: z
    .preprocess((v) => (v === 'false' || v === '0' || v === false ? false : v === undefined || v === '' || v === 'true' || v === '1' || v === true ? true : v), z.boolean())
    .default(true),
});
export type LiquidityFlowQuery = z.infer<typeof LiquidityFlowQuerySchema>;

export const PricingAdjustmentSchema = z.object({
  poolAddress: z.string(),
  dexId: z.string(),
  txHash: z.string().nullable(),
  blockTimestamp: z.string().datetime(),
  kind: z.enum(['add', 'remove']),
  check: PriceCheckSchema,
  statedUsd: z.string().nullable(),
  /** Null when excluded. */
  effectiveUsd: z.string().nullable(),
  baseSideUsd: z.string().nullable(),
  quoteSideUsd: z.string().nullable(),
});
export type PricingAdjustment = z.infer<typeof PricingAdjustmentSchema>;

export const LiquidityFlowResponseSchema = z.object({
  network: z.string(),
  dexIds: z.array(z.string()),
  historyFloor: z.string().datetime(),
  aggregates: z.array(FlowAggregateSchema),
  /** Every event whose provider USD value was replaced or excluded, largest stated first. */
  pricingAdjustments: z.array(PricingAdjustmentSchema),
  pools: z.array(PoolFlowItemSchema),
  pagination: z.object({
    page: z.number().int().min(1),
    limit: z.number().int().min(1),
    total: z.number().int().min(0),
    totalPages: z.number().int().min(0),
  }),
  methodology: z.string(),
  asOf: z.string().datetime(),
});
export type LiquidityFlowResponse = z.infer<typeof LiquidityFlowResponseSchema>;
