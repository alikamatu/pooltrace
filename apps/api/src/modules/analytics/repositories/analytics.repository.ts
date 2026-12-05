import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../common/database/prisma.service';

/**
 * Query layer for analytics. Every method:
 * - is scoped to a network and an `asOf` reference time, so results can be
 *   reproduced later (rows observed/created after `asOf` are ignored);
 * - optionally narrows to one DEX;
 * - returns decimals as strings so NUMERIC precision is never lost in JS.
 *
 * Services build metrics on top of these rows; no business rules live here.
 */
export interface AnalyticsScope {
  network: string;
  asOf: Date;
  dexId?: string;
  /** Narrow to a single pool. */
  poolAddress?: string;
}

/** A snapshot's activity inputs, keyed to its pool. */
export interface SnapshotInputsRow {
  poolId: string;
  observedAt: Date;
  reserveUsd: string | null;
  volume24hUsd: string | null;
  buyCount24h: number | null;
  sellCount24h: number | null;
}

/** One row per tracked pool with its latest snapshot at or before `asOf`. */
export interface PoolWithLatestSnapshotRow {
  poolId: string;
  address: string;
  dexId: string;
  name: string | null;
  poolCreatedAt: Date | null;
  eventCoverageStartAt: Date | null;
  snapshotCount: number;
  firstObservedAt: Date | null;
  latestObservedAt: Date | null;
  reserveUsd: string | null;
  volume24hUsd: string | null;
  buyCount24h: number | null;
  sellCount24h: number | null;
  /** LP-event history completed successfully at least once by asOf. */
  eventsSynced: boolean;
  /** When the LP-event history last completed (null if never, or only after asOf). */
  eventsLastSyncedAt: Date | null;
  supportsLiquidityEvents: boolean;
  /** Daily OHLCV completed successfully at least once by asOf. */
  ohlcvSynced: boolean;
}

export interface DexCoverageRow {
  dexId: string;
  supportsLiquidityEvents: boolean;
  totalPools: number;
  eventSyncedPools: number;
  poolsWithEvents: number;
  eventCount: number;
  adds: number;
  removes: number;
  earliestEventAt: Date | null;
  latestEventAt: Date | null;
  ohlcvSyncedPools: number;
  poolsWithCandles: number;
  dailyCandles: number;
  missingDailyCandles: number;
  earliestCandleAt: Date | null;
  latestCandleAt: Date | null;
}

export interface PoolEventWindowRow {
  poolId: string;
  /** 0 = all observed events; N = first N days after pool creation. */
  windowDays: number;
  adds: number;
  addsUsd: string;
  removes: number;
  removesUsd: string;
  /** Events with NULL volume_in_usd (not included in the USD sums). */
  unpriced: number;
  /** Suspect-priced events counted at a re-derived value. */
  repriced: number;
  /** Suspect-priced events left out of USD sums (no trustworthy reference). */
  excluded: number;
  /** Provider-stated USD of the repriced + excluded events. */
  adjustedStatedUsd: string;
  /** Effective USD the repriced events were counted at. */
  adjustedEffectiveUsd: string;
}

export interface PricingAdjustmentRow {
  poolAddress: string;
  dexId: string;
  txHash: string | null;
  blockTimestamp: Date;
  kind: 'add' | 'remove';
  check: 'side_mismatch' | 'off_daily_range';
  statedUsd: string | null;
  effectiveUsd: string | null;
  baseSideUsd: string | null;
  quoteSideUsd: string | null;
}

export interface LiquidityEventFlowRow {
  poolId: string;
  address: string;
  dexId: string;
  kind: 'add' | 'remove';
  eventCount: number;
  volumeUsd: string | null;
  firstEventAt: Date;
  lastEventAt: Date;
}

export interface CandleVolumeDayRow {
  dexId: string;
  /** UTC calendar day, YYYY-MM-DD. */
  day: string;
  volumeUsd: string;
  pools: number;
}

export interface PoolCreationDayRow {
  dexId: string;
  /** UTC calendar day, YYYY-MM-DD. */
  day: string;
  pools: number;
}

export interface LpEventDayRow {
  poolId: string;
  day: string;
  kind: 'add' | 'remove';
  events: number;
  /** Sum of effective (price-checked) USD; events with NULL effective_usd are left out. */
  usd: string;
  /** Events with NULL effective_usd (unpriced, or excluded by a price check). */
  unvalued: number;
}

export interface RecentActivityRow {
  kind: 'pool_created' | 'lp_add' | 'lp_remove';
  at: Date;
  address: string;
  name: string | null;
  dexId: string;
  usd: string | null;
  txHash: string | null;
  priceCheck: 'ok' | 'unpriced' | 'side_mismatch' | 'off_daily_range' | null;
}

const toNumber = (v: bigint | number | null | undefined): number =>
  v === null || v === undefined ? 0 : Number(v);

@Injectable()
export class AnalyticsRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private dexFilter(scope: AnalyticsScope, alias = 'p'): Prisma.Sql {
    const parts: Prisma.Sql[] = [];
    if (scope.dexId) {
      parts.push(Prisma.sql`AND ${Prisma.raw(`${alias}.dex_id`)} = ${scope.dexId}`);
    }
    if (scope.poolAddress) {
      parts.push(Prisma.sql`AND ${Prisma.raw(`${alias}.address`)} = ${scope.poolAddress}`);
    }
    return parts.length ? Prisma.join(parts, ' ') : Prisma.empty;
  }

  /**
   * Every snapshot observed in [since, asOf] for pools in scope, newest first
   * per pool. Used to pick each pool's latest *valid* snapshot.
   */
  async findSnapshotsInWindow(
    scope: AnalyticsScope,
    since: Date,
  ): Promise<SnapshotInputsRow[]> {
    const rows = await this.prisma.$queryRaw<
      Array<{
        pool_id: string;
        observed_at: Date;
        reserve_usd: string | null;
        volume_24h_usd: string | null;
        buy_count_24h: number | null;
        sell_count_24h: number | null;
      }>
    >`
      SELECT s.pool_id, s.observed_at, s.reserve_usd::text AS reserve_usd,
             s.volume_24h_usd::text AS volume_24h_usd, s.buy_count_24h, s.sell_count_24h
      FROM pool_snapshots s
      JOIN pools p ON p.id = s.pool_id
      WHERE p.network_id = ${scope.network}
        AND s.observed_at >= ${since}
        AND s.observed_at <= ${scope.asOf}
        ${this.dexFilter(scope)}
      ORDER BY s.pool_id, s.observed_at DESC`;
    return rows.map((r) => ({
      poolId: r.pool_id,
      observedAt: r.observed_at,
      reserveUsd: r.reserve_usd,
      volume24hUsd: r.volume_24h_usd,
      buyCount24h: r.buy_count_24h,
      sellCount24h: r.sell_count_24h,
    }));
  }

  /**
   * Pools that existed at `asOf` (created at or before it, or with unknown
   * creation time and first seen at or before it), each with its latest snapshot.
   */
  async findPoolsWithLatestSnapshot(
    scope: AnalyticsScope,
  ): Promise<PoolWithLatestSnapshotRow[]> {
    const rows = await this.prisma.$queryRaw<
      Array<{
        pool_id: string;
        address: string;
        dex_id: string;
        name: string | null;
        pool_created_at: Date | null;
        event_coverage_start_at: Date | null;
        snapshot_count: bigint;
        first_observed_at: Date | null;
        latest_observed_at: Date | null;
        reserve_usd: string | null;
        volume_24h_usd: string | null;
        buy_count_24h: number | null;
        sell_count_24h: number | null;
        events_last_synced_at: Date | null;
        supports_liquidity_events: boolean | null;
        ohlcv_synced: boolean;
      }>
    >`
      SELECT p.id AS pool_id, p.address, p.dex_id, p.name, p.pool_created_at,
             (SELECT st.last_successful_at FROM sync_states st
              WHERE st.resource_key = 'pool-events:' || p.network_id || ':' || p.address
                AND st.last_successful_at <= ${scope.asOf}) AS events_last_synced_at,
             d.supports_liquidity_events,
             EXISTS (SELECT 1 FROM sync_states st
                     WHERE st.resource_key = 'pool-ohlcv:' || p.network_id || ':' || p.address || ':day'
                       AND st.last_successful_at <= ${scope.asOf}) AS ohlcv_synced,
             p.event_coverage_start_at,
             COALESCE(agg.n, 0) AS snapshot_count,
             agg.first_observed_at,
             latest.observed_at AS latest_observed_at,
             latest.reserve_usd::text AS reserve_usd,
             latest.volume_24h_usd::text AS volume_24h_usd,
             latest.buy_count_24h, latest.sell_count_24h
      FROM pools p
      LEFT JOIN LATERAL (
        SELECT COUNT(*) AS n, MIN(s.observed_at) AS first_observed_at
        FROM pool_snapshots s
        WHERE s.pool_id = p.id AND s.observed_at <= ${scope.asOf}
      ) agg ON TRUE
      LEFT JOIN LATERAL (
        SELECT s.observed_at, s.reserve_usd, s.volume_24h_usd, s.buy_count_24h, s.sell_count_24h
        FROM pool_snapshots s
        WHERE s.pool_id = p.id AND s.observed_at <= ${scope.asOf}
        ORDER BY s.observed_at DESC
        LIMIT 1
      ) latest ON TRUE
      LEFT JOIN dexes d ON d.network_id = p.network_id AND d.dex_id = p.dex_id
      WHERE p.network_id = ${scope.network}
        AND COALESCE(p.pool_created_at, p.first_seen_at) <= ${scope.asOf}
        ${this.dexFilter(scope)}
      ORDER BY p.dex_id, p.pool_created_at NULLS LAST, p.address`;

    return rows.map((r) => ({
      poolId: r.pool_id,
      address: r.address,
      dexId: r.dex_id,
      name: r.name,
      poolCreatedAt: r.pool_created_at,
      eventCoverageStartAt: r.event_coverage_start_at,
      snapshotCount: toNumber(r.snapshot_count),
      firstObservedAt: r.first_observed_at,
      latestObservedAt: r.latest_observed_at,
      reserveUsd: r.reserve_usd,
      volume24hUsd: r.volume_24h_usd,
      buyCount24h: r.buy_count_24h,
      sellCount24h: r.sell_count_24h,
      eventsSynced: r.events_last_synced_at !== null,
      eventsLastSyncedAt: r.events_last_synced_at,
      supportsLiquidityEvents: r.supports_liquidity_events ?? false,
      ohlcvSynced: r.ohlcv_synced,
    }));
  }

  /**
   * Event and OHLCV coverage per DEX at `asOf`. A pool counts as "synced"
   * when its event/OHLCV resource has completed successfully at least once.
   */
  async findCoverageByDex(scope: AnalyticsScope): Promise<DexCoverageRow[]> {
    const rows = await this.prisma.$queryRaw<
      Array<{
        dex_id: string;
        supports_liquidity_events: boolean | null;
        total_pools: bigint;
        event_synced_pools: bigint;
        pools_with_events: bigint;
        event_count: bigint;
        adds: bigint;
        removes: bigint;
        earliest_event_at: Date | null;
        latest_event_at: Date | null;
        ohlcv_synced_pools: bigint;
        pools_with_candles: bigint;
        daily_candles: bigint;
        missing_daily_candles: bigint;
        earliest_candle_at: Date | null;
        latest_candle_at: Date | null;
      }>
    >`
      WITH scoped AS (
        SELECT p.id, p.address, p.dex_id, p.network_id
        FROM pools p
        WHERE p.network_id = ${scope.network}
          AND COALESCE(p.pool_created_at, p.first_seen_at) <= ${scope.asOf}
          ${this.dexFilter(scope)}
      ),
      ev AS (
        SELECT e.pool_id, COUNT(*) AS n,
               COUNT(*) FILTER (WHERE e.kind = 'add') AS adds,
               COUNT(*) FILTER (WHERE e.kind = 'remove') AS removes,
               MIN(e.block_timestamp) AS first_at, MAX(e.block_timestamp) AS last_at
        FROM liquidity_events e JOIN scoped s ON s.id = e.pool_id
        WHERE e.block_timestamp <= ${scope.asOf}
        GROUP BY e.pool_id
      ),
      cd AS (
        SELECT c.pool_id, COUNT(*) AS n,
               MIN(c.candle_time) AS first_at, MAX(c.candle_time) AS last_at,
               ((MAX(c.candle_time)::date - MIN(c.candle_time)::date) + 1) - COUNT(*) AS missing
        FROM pool_ohlcv_candles c JOIN scoped s ON s.id = c.pool_id
        WHERE c.timeframe = 'day' AND c.candle_time <= ${scope.asOf}
        GROUP BY c.pool_id
      ),
      synced AS (
        SELECT s.id AS pool_id,
          EXISTS (SELECT 1 FROM sync_states st
                  WHERE st.resource_key = 'pool-events:' || s.network_id || ':' || s.address
                    AND st.last_successful_at <= ${scope.asOf}) AS events_synced,
          EXISTS (SELECT 1 FROM sync_states st
                  WHERE st.resource_key = 'pool-ohlcv:' || s.network_id || ':' || s.address || ':day'
                    AND st.last_successful_at <= ${scope.asOf}) AS ohlcv_synced
        FROM scoped s
      )
      SELECT s.dex_id, d.supports_liquidity_events,
             COUNT(*) AS total_pools,
             COUNT(*) FILTER (WHERE y.events_synced) AS event_synced_pools,
             COUNT(ev.pool_id) AS pools_with_events,
             COALESCE(SUM(ev.n), 0) AS event_count,
             COALESCE(SUM(ev.adds), 0) AS adds,
             COALESCE(SUM(ev.removes), 0) AS removes,
             MIN(ev.first_at) AS earliest_event_at, MAX(ev.last_at) AS latest_event_at,
             COUNT(*) FILTER (WHERE y.ohlcv_synced) AS ohlcv_synced_pools,
             COUNT(cd.pool_id) AS pools_with_candles,
             COALESCE(SUM(cd.n), 0) AS daily_candles,
             COALESCE(SUM(cd.missing), 0) AS missing_daily_candles,
             MIN(cd.first_at) AS earliest_candle_at, MAX(cd.last_at) AS latest_candle_at
      FROM scoped s
      JOIN synced y ON y.pool_id = s.id
      LEFT JOIN ev ON ev.pool_id = s.id
      LEFT JOIN cd ON cd.pool_id = s.id
      LEFT JOIN dexes d ON d.network_id = s.network_id AND d.dex_id = s.dex_id
      GROUP BY s.dex_id, d.supports_liquidity_events
      ORDER BY s.dex_id`;

    return rows.map((r) => ({
      dexId: r.dex_id,
      supportsLiquidityEvents: r.supports_liquidity_events ?? false,
      totalPools: toNumber(r.total_pools),
      eventSyncedPools: toNumber(r.event_synced_pools),
      poolsWithEvents: toNumber(r.pools_with_events),
      eventCount: toNumber(r.event_count),
      adds: toNumber(r.adds),
      removes: toNumber(r.removes),
      earliestEventAt: r.earliest_event_at,
      latestEventAt: r.latest_event_at,
      ohlcvSyncedPools: toNumber(r.ohlcv_synced_pools),
      poolsWithCandles: toNumber(r.pools_with_candles),
      dailyCandles: toNumber(r.daily_candles),
      missingDailyCandles: toNumber(r.missing_daily_candles),
      earliestCandleAt: r.earliest_candle_at,
      latestCandleAt: r.latest_candle_at,
    }));
  }

  /**
   * LP add/remove totals per pool for each window, counting events at or
   * before asOf. `windowDays` 0 = everything observed; N > 0 = the pool's
   * first N days, [pool_created_at, pool_created_at + N days). Pools with no
   * events still get a row (zero counts) so absence is explicit.
   */
  async findPoolEventWindows(
    scope: AnalyticsScope,
    windowDays: number[],
  ): Promise<PoolEventWindowRow[]> {
    const rows = await this.prisma.$queryRaw<
      Array<{
        pool_id: string;
        days: number;
        adds: bigint;
        adds_usd: string | null;
        removes: bigint;
        removes_usd: string | null;
        unpriced: bigint;
        repriced: bigint;
        excluded: bigint;
        adjusted_stated_usd: string | null;
        adjusted_effective_usd: string | null;
      }>
    >`
      WITH w(days) AS (SELECT unnest(${windowDays}::int[]))
      SELECT p.id AS pool_id, w.days,
             COUNT(e.id) FILTER (WHERE e.kind = 'add') AS adds,
             SUM(e.effective_usd) FILTER (WHERE e.kind = 'add')::text AS adds_usd,
             COUNT(e.id) FILTER (WHERE e.kind = 'remove') AS removes,
             SUM(e.effective_usd) FILTER (WHERE e.kind = 'remove')::text AS removes_usd,
             COUNT(e.id) FILTER (WHERE e.price_check = 'unpriced') AS unpriced,
             COUNT(e.id) FILTER (WHERE e.price_check IN ('side_mismatch', 'off_daily_range') AND e.effective_usd IS NOT NULL) AS repriced,
             COUNT(e.id) FILTER (WHERE e.price_check IN ('side_mismatch', 'off_daily_range') AND e.effective_usd IS NULL) AS excluded,
             SUM(e.volume_in_usd) FILTER (WHERE e.price_check IN ('side_mismatch', 'off_daily_range'))::text AS adjusted_stated_usd,
             SUM(e.effective_usd) FILTER (WHERE e.price_check IN ('side_mismatch', 'off_daily_range'))::text AS adjusted_effective_usd
      FROM pools p
      CROSS JOIN w
      LEFT JOIN liquidity_events_priced e
        ON e.pool_id = p.id
       AND e.block_timestamp <= ${scope.asOf}
       AND (w.days = 0 OR (
             p.pool_created_at IS NOT NULL
         AND e.block_timestamp >= p.pool_created_at
         AND e.block_timestamp < p.pool_created_at + make_interval(days => w.days)))
      WHERE p.network_id = ${scope.network}
        AND COALESCE(p.pool_created_at, p.first_seen_at) <= ${scope.asOf}
        ${this.dexFilter(scope)}
      GROUP BY p.id, w.days
      ORDER BY p.id, w.days`;
    return rows.map((r) => ({
      poolId: r.pool_id,
      windowDays: Number(r.days),
      adds: toNumber(r.adds),
      addsUsd: r.adds_usd ?? '0',
      removes: toNumber(r.removes),
      removesUsd: r.removes_usd ?? '0',
      unpriced: toNumber(r.unpriced),
      repriced: toNumber(r.repriced),
      excluded: toNumber(r.excluded),
      adjustedStatedUsd: r.adjusted_stated_usd ?? '0',
      adjustedEffectiveUsd: r.adjusted_effective_usd ?? '0',
    }));
  }

  /** Pools created per UTC day and DEX in [since, asOf]. */
  async findPoolCreationsByDay(scope: AnalyticsScope, since: Date): Promise<PoolCreationDayRow[]> {
    const rows = await this.prisma.$queryRaw<Array<{ dex_id: string; day: string; pools: bigint }>>`
      SELECT p.dex_id, to_char(p.pool_created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day, COUNT(*) AS pools
      FROM pools p
      WHERE p.network_id = ${scope.network}
        AND p.pool_created_at >= ${since}
        AND p.pool_created_at <= ${scope.asOf}
        ${this.dexFilter(scope)}
      GROUP BY 1, 2
      ORDER BY 2, 1`;
    return rows.map((r) => ({ dexId: r.dex_id, day: r.day, pools: toNumber(r.pools) }));
  }

  /** Daily-candle volume per DEX and UTC day in [since, asOf], with the number of pools behind each sum. */
  async findDailyCandleVolumeByDexDay(scope: AnalyticsScope, since: Date): Promise<CandleVolumeDayRow[]> {
    const rows = await this.prisma.$queryRaw<Array<{ dex_id: string; day: string; usd: string; pools: bigint }>>`
      SELECT p.dex_id, to_char(c.candle_time AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day,
             SUM(c.volume_usd)::text AS usd, COUNT(DISTINCT c.pool_id) AS pools
      FROM pool_ohlcv_candles c
      JOIN pools p ON p.id = c.pool_id
      WHERE p.network_id = ${scope.network}
        AND c.timeframe = 'day'
        AND c.candle_time >= ${since}
        AND c.candle_time <= ${scope.asOf}
        AND COALESCE(p.pool_created_at, p.first_seen_at) <= ${scope.asOf}
        ${this.dexFilter(scope)}
      GROUP BY 1, 2
      ORDER BY 2, 1`;
    return rows.map((r) => ({ dexId: r.dex_id, day: r.day, volumeUsd: r.usd, pools: toNumber(r.pools) }));
  }

  /** Pools with at least one daily candle in [since, asOf], per DEX. */
  async countPoolsWithDailyCandles(scope: AnalyticsScope, since: Date): Promise<Map<string, number>> {
    const rows = await this.prisma.$queryRaw<Array<{ dex_id: string; pools: bigint }>>`
      SELECT p.dex_id, COUNT(DISTINCT c.pool_id) AS pools
      FROM pool_ohlcv_candles c
      JOIN pools p ON p.id = c.pool_id
      WHERE p.network_id = ${scope.network}
        AND c.timeframe = 'day'
        AND c.candle_time >= ${since}
        AND c.candle_time <= ${scope.asOf}
        AND COALESCE(p.pool_created_at, p.first_seen_at) <= ${scope.asOf}
        ${this.dexFilter(scope)}
      GROUP BY 1`;
    return new Map(rows.map((r) => [r.dex_id, toNumber(r.pools)]));
  }

  /** Tracked pools (existing at asOf) with no known creation time. */
  async countPoolsWithUnknownCreation(scope: AnalyticsScope): Promise<number> {
    const [row] = await this.prisma.$queryRaw<Array<{ n: bigint }>>`
      SELECT COUNT(*) AS n FROM pools p
      WHERE p.network_id = ${scope.network}
        AND p.pool_created_at IS NULL
        AND p.first_seen_at <= ${scope.asOf}
        ${this.dexFilter(scope)}`;
    return toNumber(row?.n);
  }

  /** LP events per pool, UTC day and kind in [since, asOf], valued with the price-checked effective USD. */
  async findLpEventsByPoolDay(scope: AnalyticsScope, since: Date): Promise<LpEventDayRow[]> {
    const rows = await this.prisma.$queryRaw<
      Array<{ pool_id: string; day: string; kind: 'add' | 'remove'; events: bigint; usd: string | null; unvalued: bigint }>
    >`
      SELECT e.pool_id, to_char(e.block_timestamp AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day, e.kind,
             COUNT(*) AS events,
             SUM(e.effective_usd)::text AS usd,
             COUNT(*) FILTER (WHERE e.effective_usd IS NULL) AS unvalued
      FROM liquidity_events_priced e
      JOIN pools p ON p.id = e.pool_id
      WHERE p.network_id = ${scope.network}
        AND e.block_timestamp >= ${since}
        AND e.block_timestamp <= ${scope.asOf}
        ${this.dexFilter(scope)}
      GROUP BY 1, 2, 3
      ORDER BY 2, 1, 3`;
    return rows.map((r) => ({
      poolId: r.pool_id,
      day: r.day,
      kind: r.kind,
      events: toNumber(r.events),
      usd: r.usd ?? '0',
      unvalued: toNumber(r.unvalued),
    }));
  }

  /** Latest pool creations and LP events at or before asOf, newest first. */
  async findRecentActivity(scope: AnalyticsScope, limit: number): Promise<RecentActivityRow[]> {
    const rows = await this.prisma.$queryRaw<
      Array<{
        kind: RecentActivityRow['kind'];
        at: Date;
        address: string;
        name: string | null;
        dex_id: string;
        usd: string | null;
        tx_hash: string | null;
        price_check: RecentActivityRow['priceCheck'];
      }>
    >`
      SELECT * FROM (
        (SELECT 'pool_created' AS kind, p.pool_created_at AS at, p.address, p.name, p.dex_id,
                NULL::text AS usd, NULL::text AS tx_hash, NULL::text AS price_check
         FROM pools p
         WHERE p.network_id = ${scope.network}
           AND p.pool_created_at <= ${scope.asOf}
           ${this.dexFilter(scope)}
         ORDER BY p.pool_created_at DESC
         LIMIT ${limit})
        UNION ALL
        (SELECT CASE e.kind WHEN 'add' THEN 'lp_add' ELSE 'lp_remove' END, e.block_timestamp, p.address, p.name, p.dex_id,
                e.effective_usd::text, e.tx_hash, e.price_check
         FROM liquidity_events_priced e
         JOIN pools p ON p.id = e.pool_id
         WHERE p.network_id = ${scope.network}
           AND e.block_timestamp <= ${scope.asOf}
           ${this.dexFilter(scope)}
         ORDER BY e.block_timestamp DESC
         LIMIT ${limit})
      ) feed
      ORDER BY at DESC, kind
      LIMIT ${limit}`;
    return rows.map((r) => ({
      kind: r.kind,
      at: r.at,
      address: r.address,
      name: r.name,
      dexId: r.dex_id,
      usd: r.usd,
      txHash: r.tx_hash,
      priceCheck: r.price_check,
    }));
  }

  /** Events whose provider USD value was replaced or excluded by a price check. */
  async findPricingAdjustments(scope: AnalyticsScope): Promise<PricingAdjustmentRow[]> {
    const rows = await this.prisma.$queryRaw<
      Array<{
        address: string;
        dex_id: string;
        tx_hash: string | null;
        block_timestamp: Date;
        kind: 'add' | 'remove';
        price_check: 'side_mismatch' | 'off_daily_range';
        stated_usd: string | null;
        effective_usd: string | null;
        base_side_usd: string | null;
        quote_side_usd: string | null;
      }>
    >`
      SELECT p.address, p.dex_id, e.tx_hash, e.block_timestamp, e.kind, e.price_check,
             e.volume_in_usd::text AS stated_usd, e.effective_usd::text AS effective_usd,
             e.base_value_usd::text AS base_side_usd, e.quote_value_usd::text AS quote_side_usd
      FROM liquidity_events_priced e
      JOIN pools p ON p.id = e.pool_id
      WHERE p.network_id = ${scope.network}
        AND e.block_timestamp <= ${scope.asOf}
        AND e.price_check IN ('side_mismatch', 'off_daily_range')
        ${this.dexFilter(scope)}
      ORDER BY e.volume_in_usd DESC NULLS LAST, e.block_timestamp`;
    return rows.map((r) => ({
      poolAddress: r.address,
      dexId: r.dex_id,
      txHash: r.tx_hash,
      blockTimestamp: r.block_timestamp,
      kind: r.kind,
      check: r.price_check,
      statedUsd: r.stated_usd,
      effectiveUsd: r.effective_usd,
      baseSideUsd: r.base_side_usd,
      quoteSideUsd: r.quote_side_usd,
    }));
  }

  /**
   * LP add/remove totals per pool and kind for events in [since, asOf].
   * Pass `since: null` for all observed history.
   */
  async findLiquidityEventFlows(
    scope: AnalyticsScope,
    since: Date | null = null,
  ): Promise<LiquidityEventFlowRow[]> {
    const rows = await this.prisma.$queryRaw<
      Array<{
        pool_id: string;
        address: string;
        dex_id: string;
        kind: 'add' | 'remove';
        event_count: bigint;
        volume_usd: string | null;
        first_event_at: Date;
        last_event_at: Date;
      }>
    >`
      SELECT p.id AS pool_id, p.address, p.dex_id, e.kind,
             COUNT(*) AS event_count,
             SUM(e.volume_in_usd)::text AS volume_usd,
             MIN(e.block_timestamp) AS first_event_at,
             MAX(e.block_timestamp) AS last_event_at
      FROM liquidity_events e
      JOIN pools p ON p.id = e.pool_id
      WHERE p.network_id = ${scope.network}
        AND e.block_timestamp <= ${scope.asOf}
        ${since ? Prisma.sql`AND e.block_timestamp >= ${since}` : Prisma.empty}
        ${this.dexFilter(scope)}
      GROUP BY p.id, p.address, p.dex_id, e.kind
      ORDER BY p.dex_id, p.address, e.kind`;

    return rows.map((r) => ({
      poolId: r.pool_id,
      address: r.address,
      dexId: r.dex_id,
      kind: r.kind,
      eventCount: toNumber(r.event_count),
      volumeUsd: r.volume_usd,
      firstEventAt: r.first_event_at,
      lastEventAt: r.last_event_at,
    }));
  }
}
