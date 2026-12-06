import { z } from 'zod';
import { PaginationMetaSchema } from './pagination';

import {
  PoolActivityDetailSchema,
  PoolActivityStatusSchema,
} from '../analytics/activity';
import { PoolAnalyticsSummarySchema } from '../analytics/pool-summary';
import { PriceCheckSchema } from '../analytics/liquidity-flow';

export { PoolActivityStatusSchema };
export type { PoolActivityStatus } from '../analytics/activity';

export const PoolSortFieldSchema = z.enum([
  'createdAt',
  'reserveUsd',
  'volume24hUsd',
  'transactions24h',
  'lastSeenAt',
]);

export type PoolSortField = z.infer<typeof PoolSortFieldSchema>;

export const SortOrderSchema = z.enum(['asc', 'desc']);
export type SortOrder = z.infer<typeof SortOrderSchema>;

export const PoolListQuerySchema = z.object({
  network: z.string().min(1).default('solana'),
  dex: z.string().min(1).optional(),
  search: z.string().trim().min(1).max(128).optional(),
  ageMinDays: z.coerce.number().min(0).optional(),
  ageMaxDays: z.coerce.number().min(0).optional(),
  minReserveUsd: z.coerce.number().min(0).optional(),
  minVolume24hUsd: z.coerce.number().min(0).optional(),
  minTransactions24h: z.coerce.number().int().min(0).optional(),
  hasLiquidityEvents: z.enum(['true', 'false']).optional(),
  status: PoolActivityStatusSchema.optional(),
  sort: PoolSortFieldSchema.default('createdAt'),
  order: SortOrderSchema.default('desc'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export type PoolListQuery = z.infer<typeof PoolListQuerySchema>;

export const TokenSummarySchema = z.object({
  address: z.string(),
  name: z.string().nullable(),
  symbol: z.string().nullable(),
  decimals: z.number().int().nullable(),
  imageUrl: z.string().nullable(),
});

export type TokenSummary = z.infer<typeof TokenSummarySchema>;

export const PoolSnapshotDtoSchema = z.object({
  id: z.string().uuid(),
  observedAt: z.string().datetime(),
  reserveUsd: z.string().nullable(),
  fdvUsd: z.string().nullable(),
  marketCapUsd: z.string().nullable(),
  baseTokenPriceUsd: z.string().nullable(),
  quoteTokenPriceUsd: z.string().nullable(),
  volume24hUsd: z.string().nullable(),
  buyCount24h: z.number().int().nullable(),
  sellCount24h: z.number().int().nullable(),
  buyers24h: z.number().int().nullable(),
  sellers24h: z.number().int().nullable(),
});

export type PoolSnapshotDto = z.infer<typeof PoolSnapshotDtoSchema>;

export const PoolSummaryDtoSchema = z.object({
  id: z.string().uuid(),
  networkId: z.string(),
  address: z.string(),
  dexId: z.string(),
  dexName: z.string().nullable(),
  supportsLiquidityEvents: z.boolean(),
  name: z.string().nullable(),
  baseToken: TokenSummarySchema.nullable(),
  quoteToken: TokenSummarySchema.nullable(),
  poolCreatedAt: z.string().datetime().nullable(),
  ageDays: z.number().nullable(),
  firstSeenAt: z.string().datetime(),
  lastSeenAt: z.string().datetime(),
  eventCoverageStartAt: z.string().datetime().nullable(),
  latestSnapshot: PoolSnapshotDtoSchema.nullable(),
  transactions24h: z.number().int().nullable(),
  activityStatus: PoolActivityStatusSchema,
  /** Why the pool has this status, and which snapshot decided it. */
  activity: PoolActivityDetailSchema,
});

export type PoolSummaryDto = z.infer<typeof PoolSummaryDtoSchema>;

export const PoolCompositionSchema = z.object({
  baseTokenBalance: z.string().nullable(),
  baseTokenLiquidityUsd: z.string().nullable(),
  quoteTokenBalance: z.string().nullable(),
  quoteTokenLiquidityUsd: z.string().nullable(),
  lockedLiquidityPct: z.string().nullable(),
  poolFeePct: z.string().nullable(),
  priceChange24hPct: z.string().nullable(),
  uniqueTraders24h: z.number().int().nullable(),
  compositionObservedAt: z.string().datetime().nullable(),
});

export type PoolCompositionDto = z.infer<typeof PoolCompositionSchema>;

export const PoolHistoricalCountsSchema = z.object({
  snapshots: z.number().int().min(0),
  liquidityEvents: z.number().int().min(0),
  ohlcvCandles: z.number().int().min(0),
});

export type PoolHistoricalCountsDto = z.infer<typeof PoolHistoricalCountsSchema>;

export const PoolDetailDtoSchema = PoolSummaryDtoSchema.extend({
  composition: PoolCompositionSchema.nullable(),
  counts: PoolHistoricalCountsSchema,
  /** Cohort membership, snapshot freshness, LP flow windows and data coverage. */
  analytics: PoolAnalyticsSummarySchema,
  asOf: z.string().datetime(),
});

export type PoolDetailDto = z.infer<typeof PoolDetailDtoSchema>;

export const PoolListResponseSchema = z.object({
  data: z.array(PoolSummaryDtoSchema),
  pagination: PaginationMetaSchema,
  asOf: z.string().datetime(),
});

export type PoolListResponse = z.infer<typeof PoolListResponseSchema>;

export const PoolSnapshotsResponseSchema = z.object({
  networkId: z.string(),
  poolAddress: z.string(),
  data: z.array(PoolSnapshotDtoSchema),
  asOf: z.string().datetime(),
});

export type PoolSnapshotsResponse = z.infer<typeof PoolSnapshotsResponseSchema>;

export const LiquidityEventKindSchema = z.enum(['add', 'remove']);
export type LiquidityEventKind = z.infer<typeof LiquidityEventKindSchema>;

export const LiquidityEventDtoSchema = z.object({
  id: z.string().uuid(),
  eventFingerprint: z.string(),
  txHash: z.string().nullable(),
  txFromAddress: z.string().nullable(),
  blockTimestamp: z.string().datetime(),
  kind: LiquidityEventKindSchema,
  baseTokenAmount: z.string().nullable(),
  quoteTokenAmount: z.string().nullable(),
  baseTokenPriceUsd: z.string().nullable(),
  quoteTokenPriceUsd: z.string().nullable(),
  /** USD value as the provider stated it. */
  volumeInUsd: z.string().nullable(),
  /**
   * USD value PoolTrace counts after its price checks: the stated value when it
   * passes, a re-derived value when it does not, null when unpriced or excluded.
   */
  effectiveUsd: z.string().nullable(),
  priceCheck: PriceCheckSchema,
});

export type LiquidityEventDto = z.infer<typeof LiquidityEventDtoSchema>;

export const PoolEventsResponseSchema = z.object({
  networkId: z.string(),
  poolAddress: z.string(),
  supportsLiquidityEvents: z.boolean(),
  eventCoverageStartAt: z.string().datetime().nullable(),
  /** Sums of effectiveUsd over every event of the pool (not just this page). */
  totals: z.object({
    grossAddsUsd: z.string(),
    grossRemovalsUsd: z.string(),
    netFlowUsd: z.string(),
    eventCount: z.number().int().min(0),
    /** Events with no effective USD (unpriced or excluded); the sums are lower bounds when > 0. */
    unvaluedEvents: z.number().int().min(0),
    /** Events whose stated USD failed a price check and were counted at a re-derived value. */
    repricedEvents: z.number().int().min(0),
  }),
  /** Every event of the pool by UTC day (not just this page), oldest first; days without events are omitted. */
  daily: z.array(
    z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      addsUsd: z.string(),
      removesUsd: z.string(),
      addCount: z.number().int().min(0),
      removeCount: z.number().int().min(0),
      unvaluedEvents: z.number().int().min(0),
    }),
  ),
  data: z.array(LiquidityEventDtoSchema),
  pagination: PaginationMetaSchema,
  asOf: z.string().datetime(),
});

export type PoolEventsResponse = z.infer<typeof PoolEventsResponseSchema>;

export const GlobalLiquidityEventsQuerySchema = z.object({
  network: z.string().min(1).default('solana'),
  dex: z.string().min(1).optional(),
  kind: LiquidityEventKindSchema.optional(),
  days: z.coerce.number().int().min(1).max(365).optional(),
  minUsd: z.coerce.number().min(0).optional(),
  poolAddress: z.string().trim().min(1).max(128).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export type GlobalLiquidityEventsQuery = z.infer<typeof GlobalLiquidityEventsQuerySchema>;

export const GlobalLiquidityEventItemSchema = LiquidityEventDtoSchema.extend({
  poolAddress: z.string(),
  poolName: z.string().nullable(),
  dexId: z.string(),
  dexName: z.string().nullable(),
});

export type GlobalLiquidityEventItem = z.infer<typeof GlobalLiquidityEventItemSchema>;

export const GlobalLiquidityEventsResponseSchema = z.object({
  networkId: z.string(),
  totals: z.object({
    grossAddsUsd: z.string(),
    grossRemovalsUsd: z.string(),
    netFlowUsd: z.string(),
    addCount: z.number().int().min(0),
    removeCount: z.number().int().min(0),
    uniqueWallets: z.number().int().min(0),
    totalEvents: z.number().int().min(0),
    unvaluedEvents: z.number().int().min(0),
    repricedEvents: z.number().int().min(0),
  }),
  data: z.array(GlobalLiquidityEventItemSchema),
  pagination: PaginationMetaSchema,
  asOf: z.string().datetime(),
});

export type GlobalLiquidityEventsResponse = z.infer<typeof GlobalLiquidityEventsResponseSchema>;

export const OhlcvTimeframeSchema = z.enum(['day', 'hour', 'minute']);
export type OhlcvTimeframe = z.infer<typeof OhlcvTimeframeSchema>;

export const OhlcvCandleDtoSchema = z.object({
  candleTime: z.string().datetime(),
  openUsd: z.string(),
  highUsd: z.string(),
  lowUsd: z.string(),
  closeUsd: z.string(),
  volumeUsd: z.string(),
});

export type OhlcvCandleDto = z.infer<typeof OhlcvCandleDtoSchema>;

export const PoolOhlcvResponseSchema = z.object({
  networkId: z.string(),
  poolAddress: z.string(),
  timeframe: OhlcvTimeframeSchema,
  data: z.array(OhlcvCandleDtoSchema),
  asOf: z.string().datetime(),
});

export type PoolOhlcvResponse = z.infer<typeof PoolOhlcvResponseSchema>;
