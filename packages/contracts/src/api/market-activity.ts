import { z } from 'zod';
import { PriceCheckSchema } from '../analytics/liquidity-flow';

/**
 * Market activity over time: the time-series and feed behind the market
 * overview charts. Every series describes the *tracked* pool sample, not the
 * whole network, and carries the counts needed to say how much it covers.
 */

export const MarketActivityQuerySchema = z.object({
  network: z.string().min(1).default('solana'),
  /** Length of the daily series, ending on the asOf day (UTC). */
  days: z.coerce.number().int().min(7).max(180).default(30),
  /** Number of items in the recent-activity feed. */
  recentLimit: z.coerce.number().int().min(1).max(50).default(15),
  asOf: z.string().datetime().optional(),
});
export type MarketActivityQuery = z.infer<typeof MarketActivityQuerySchema>;

/** Calendar day in UTC, YYYY-MM-DD. */
const UtcDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const PoolCreationBucketSchema = z.object({
  date: UtcDateSchema,
  total: z.number().int().nonnegative(),
  /** Pools created that day, per DEX id (DEXs with zero are included). */
  byDex: z.record(z.string(), z.number().int().nonnegative()),
});
export type PoolCreationBucket = z.infer<typeof PoolCreationBucketSchema>;

export const LpFlowBucketSchema = z.object({
  date: UtcDateSchema,
  addsUsd: z.string(),
  removesUsd: z.string(),
  /** addsUsd − removesUsd */
  netUsd: z.string(),
  addCount: z.number().int().nonnegative(),
  removeCount: z.number().int().nonnegative(),
  /** Events with no USD value or excluded by a price check; USD sums are lower bounds when > 0. */
  unpricedOrExcludedEvents: z.number().int().nonnegative(),
});
export type LpFlowBucket = z.infer<typeof LpFlowBucketSchema>;

export const RecentActivityKindSchema = z.enum(['pool_created', 'lp_add', 'lp_remove']);
export type RecentActivityKind = z.infer<typeof RecentActivityKindSchema>;

export const RecentActivityItemSchema = z.object({
  kind: RecentActivityKindSchema,
  at: z.string().datetime(),
  poolAddress: z.string(),
  poolName: z.string().nullable(),
  dexId: z.string(),
  dexName: z.string(),
  /** Effective (price-checked) USD for LP events; null for pool creation or unpriced / excluded events. */
  usd: z.string().nullable(),
  txHash: z.string().nullable(),
  /** LP events only. */
  priceCheck: PriceCheckSchema.nullable(),
});
export type RecentActivityItem = z.infer<typeof RecentActivityItemSchema>;

export const MarketActivityResponseSchema = z.object({
  network: z.string(),
  days: z.number().int().positive(),
  /** Inclusive first day of the series (UTC). */
  windowStart: UtcDateSchema,
  /** Inclusive last day of the series (UTC); the asOf day, so it may be partial. */
  windowEnd: UtcDateSchema,
  dexes: z.array(z.object({ dexId: z.string(), dexName: z.string() })),
  poolCreation: z.object({
    buckets: z.array(PoolCreationBucketSchema),
    /** Tracked pools whose creation time falls in the window. */
    poolsInWindow: z.number().int().nonnegative(),
    /** Tracked pools with no known creation time (never charted). */
    poolsWithUnknownCreation: z.number().int().nonnegative(),
    note: z.string(),
  }),
  lpFlow: z.object({
    buckets: z.array(LpFlowBucketSchema),
    /** Pools whose LP-event history is fully ingested (the same set behind the overview's net LP flow). */
    coveredPools: z.number().int().nonnegative(),
    /** Pools on LP-event DEXs that are not yet covered, so their events are left out. */
    uncoveredPools: z.number().int().nonnegative(),
    supportedDexIds: z.array(z.string()),
    note: z.string(),
  }),
  recentActivity: z.array(RecentActivityItemSchema),
  asOf: z.string().datetime(),
});
export type MarketActivityResponse = z.infer<typeof MarketActivityResponseSchema>;
