import { z } from 'zod';

/**
 * Market structure: how reserves are distributed across tracked pools now,
 * and how traded volume moved over time. Both describe the tracked sample,
 * never the whole network, and carry the counts needed to judge coverage.
 */

/** Calendar day in UTC, YYYY-MM-DD. */
const UtcDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const DexRefSchema = z.object({ dexId: z.string(), dexName: z.string() });

// Reserve distribution ------------------------------------------------------

export const ReserveDistributionQuerySchema = z.object({
  network: z.string().min(1).default('solana'),
  asOf: z.string().datetime().optional(),
});
export type ReserveDistributionQuery = z.infer<typeof ReserveDistributionQuerySchema>;

export const ReserveBucketSchema = z.object({
  key: z.string(),
  label: z.string(),
  /** Inclusive lower bound, USD. */
  minUsd: z.number().nonnegative(),
  /** Exclusive upper bound, USD; null = open-ended. */
  maxUsd: z.number().positive().nullable(),
  pools: z.number().int().nonnegative(),
  /** Pools in this bucket per DEX id (DEXs with zero are included). */
  byDex: z.record(z.string(), z.number().int().nonnegative()),
  /** Sum of the reserves in this bucket. */
  reserveUsd: z.string(),
});
export type ReserveBucket = z.infer<typeof ReserveBucketSchema>;

export const ReserveDistributionResponseSchema = z.object({
  network: z.string(),
  dexes: z.array(DexRefSchema),
  buckets: z.array(ReserveBucketSchema),
  /** Pools whose latest snapshot reports a reserve. */
  poolsWithReserve: z.number().int().nonnegative(),
  /** Tracked pools with no snapshot, or a snapshot without a reserve. */
  poolsWithoutReserve: z.number().int().nonnegative(),
  /** Equals GET /overview observedReserveTotalUsd. */
  totalReserveUsd: z.string(),
  medianReserveUsd: z.string().nullable(),
  /** Share of the total reserve held by the largest 10% of pools (by reserve), 0–100. */
  top10PctShare: z.number().nullable(),
  byDex: z.array(
    DexRefSchema.extend({
      poolsWithReserve: z.number().int().nonnegative(),
      medianReserveUsd: z.string().nullable(),
      totalReserveUsd: z.string(),
    }),
  ),
  /** The activity rule's reserve floor, so a chart can mark it. */
  activeMinReserveUsd: z.number().nonnegative(),
  /** Observation times of the snapshots behind the distribution. */
  observedAt: z.object({ earliest: z.string().datetime(), latest: z.string().datetime() }).nullable(),
  note: z.string(),
  asOf: z.string().datetime(),
});
export type ReserveDistributionResponse = z.infer<typeof ReserveDistributionResponseSchema>;

// Volume trend --------------------------------------------------------------

export const VolumeTrendQuerySchema = z.object({
  network: z.string().min(1).default('solana'),
  /** Length of the daily series, ending on the asOf day (UTC). */
  days: z.coerce.number().int().min(7).max(180).default(30),
  asOf: z.string().datetime().optional(),
});
export type VolumeTrendQuery = z.infer<typeof VolumeTrendQuerySchema>;

export const VolumeTrendBucketSchema = z.object({
  date: UtcDateSchema,
  /** Sum of daily-candle volume across pools with a candle that day. */
  volumeUsd: z.string(),
  /** Pools with a daily candle that day: the sample behind volumeUsd. */
  pools: z.number().int().nonnegative(),
  /** Volume per DEX id (DEXs with zero are included). */
  byDex: z.record(z.string(), z.string()),
  /** The asOf day: its candle is still forming. */
  partial: z.boolean(),
});
export type VolumeTrendBucket = z.infer<typeof VolumeTrendBucketSchema>;

export const VolumeTrendResponseSchema = z.object({
  network: z.string(),
  days: z.number().int(),
  windowStart: UtcDateSchema,
  windowEnd: UtcDateSchema,
  dexes: z.array(DexRefSchema),
  buckets: z.array(VolumeTrendBucketSchema),
  trackedPools: z.number().int().nonnegative(),
  /** Pools with at least one persisted daily candle in the window. */
  poolsWithDailyCandles: z.number().int().nonnegative(),
  coverageByDex: z.array(
    DexRefSchema.extend({
      trackedPools: z.number().int().nonnegative(),
      poolsWithDailyCandles: z.number().int().nonnegative(),
    }),
  ),
  note: z.string(),
  asOf: z.string().datetime(),
});
export type VolumeTrendResponse = z.infer<typeof VolumeTrendResponseSchema>;
