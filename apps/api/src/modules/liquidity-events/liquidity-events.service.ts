import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  LiquidityEventKindSchema,
  PriceCheckSchema,
  type GlobalLiquidityEventsQuery,
  type GlobalLiquidityEventsResponse,
  type PoolEventsResponse,
} from '@pooltrace/contracts';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/database/prisma.service';

const HighPrecisionDecimal = Prisma.Decimal.clone({ precision: 80 });

@Injectable()
export class LiquidityEventsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  async listPoolEvents(
    network: string,
    address: string,
    page = 1,
    limit = 50,
  ): Promise<PoolEventsResponse> {
    const pool = await this.prisma.pool.findUnique({
      where: {
        networkId_address: {
          networkId: network,
          address,
        },
      },
      include: {
        dex: true,
      },
    });

    if (!pool) {
      throw new NotFoundException(
        `Pool ${address} on network ${network} was not found.`,
      );
    }

    const safePage = Math.max(1, page);
    const safeLimit = Math.min(Math.max(1, limit), 100);

    const [total, rows, sums, daily] = await Promise.all([
      this.prisma.liquidityEvent.count({ where: { poolId: pool.id } }),
      this.prisma.liquidityEvent.findMany({
        where: { poolId: pool.id },
        orderBy: { blockTimestamp: 'desc' },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
      }),
      // Totals use the price-checked effective USD, like every analytics figure.
      this.prisma.$queryRaw<
        Array<{ adds: string | null; removes: string | null; unvalued: bigint; repriced: bigint }>
      >`
        SELECT SUM(effective_usd) FILTER (WHERE kind = 'add')::text AS adds,
               SUM(effective_usd) FILTER (WHERE kind = 'remove')::text AS removes,
               COUNT(*) FILTER (WHERE effective_usd IS NULL) AS unvalued,
               COUNT(*) FILTER (WHERE price_check IN ('side_mismatch', 'off_daily_range') AND effective_usd IS NOT NULL) AS repriced
        FROM liquidity_events_priced
        WHERE pool_id = ${pool.id}::uuid`,
      this.prisma.$queryRaw<
        Array<{ day: string; adds: string | null; removes: string | null; add_count: bigint; remove_count: bigint; unvalued: bigint }>
      >`
        SELECT to_char(block_timestamp AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day,
               SUM(effective_usd) FILTER (WHERE kind = 'add')::text AS adds,
               SUM(effective_usd) FILTER (WHERE kind = 'remove')::text AS removes,
               COUNT(*) FILTER (WHERE kind = 'add') AS add_count,
               COUNT(*) FILTER (WHERE kind = 'remove') AS remove_count,
               COUNT(*) FILTER (WHERE effective_usd IS NULL) AS unvalued
        FROM liquidity_events_priced
        WHERE pool_id = ${pool.id}::uuid
        GROUP BY 1
        ORDER BY 1`,
    ]);
    const priced = rows.length
      ? await this.prisma.$queryRaw<Array<{ id: string; effective_usd: string | null; price_check: string }>>`
          SELECT id::text, effective_usd::text, price_check
          FROM liquidity_events_priced
          WHERE id IN (${Prisma.join(rows.map((r) => Prisma.sql`${r.id}::uuid`))})`
      : [];
    const pricedById = new Map(priced.map((p) => [p.id, p]));

    const totals = sums[0];
    const grossAdds = new HighPrecisionDecimal(totals?.adds ?? '0');
    const grossRemovals = new HighPrecisionDecimal(totals?.removes ?? '0');
    const netFlow = grossAdds.minus(grossRemovals);

    return {
      networkId: pool.networkId,
      poolAddress: pool.address,
      supportsLiquidityEvents: pool.dex.supportsLiquidityEvents,
      eventCoverageStartAt: pool.eventCoverageStartAt?.toISOString() ?? null,
      totals: {
        grossAddsUsd: grossAdds.toFixed(2),
        grossRemovalsUsd: grossRemovals.toFixed(2),
        netFlowUsd: netFlow.toFixed(2),
        eventCount: total,
        unvaluedEvents: Number(totals?.unvalued ?? 0),
        repricedEvents: Number(totals?.repriced ?? 0),
      },
      daily: daily.map((d) => ({
        date: d.day,
        addsUsd: new HighPrecisionDecimal(d.adds ?? '0').toFixed(2),
        removesUsd: new HighPrecisionDecimal(d.removes ?? '0').toFixed(2),
        addCount: Number(d.add_count),
        removeCount: Number(d.remove_count),
        unvaluedEvents: Number(d.unvalued),
      })),
      data: rows.map((row) => ({
        id: row.id,
        eventFingerprint: row.eventFingerprint,
        txHash: row.txHash,
        txFromAddress: row.txFromAddress,
        blockTimestamp: row.blockTimestamp.toISOString(),
        kind: LiquidityEventKindSchema.parse(row.kind),
        baseTokenAmount: row.baseTokenAmount?.toString() ?? null,
        quoteTokenAmount: row.quoteTokenAmount?.toString() ?? null,
        baseTokenPriceUsd: row.baseTokenPriceUsd?.toString() ?? null,
        quoteTokenPriceUsd: row.quoteTokenPriceUsd?.toString() ?? null,
        volumeInUsd: row.volumeInUsd?.toString() ?? null,
        effectiveUsd: pricedById.get(row.id)?.effective_usd ?? null,
        priceCheck: PriceCheckSchema.parse(pricedById.get(row.id)?.price_check ?? 'unpriced'),
      })),
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / safeLimit),
      },
      asOf: new Date().toISOString(),
    };
  }

  /**
   * Global paginated, filterable LP event explorer across all tracked pools on
   * a network, valued via the price-checked `liquidity_events_priced` view.
   */
  async listGlobalEvents(
    query: GlobalLiquidityEventsQuery,
  ): Promise<GlobalLiquidityEventsResponse> {
    const safePage = Math.max(1, query.page);
    const safeLimit = Math.min(Math.max(1, query.limit), 100);
    const offset = (safePage - 1) * safeLimit;
    const now = new Date();
    const since =
      query.days !== undefined
        ? new Date(now.getTime() - query.days * 86_400_000)
        : null;

    const conditions: Prisma.Sql[] = [Prisma.sql`p.network_id = ${query.network}`];
    if (query.dex) {
      conditions.push(Prisma.sql`p.dex_id = ${query.dex}`);
    }
    if (query.kind) {
      conditions.push(Prisma.sql`lep.kind = ${query.kind}`);
    }
    if (since) {
      conditions.push(Prisma.sql`lep.block_timestamp >= ${since}`);
    }
    if (query.minUsd !== undefined) {
      conditions.push(Prisma.sql`lep.effective_usd >= ${query.minUsd}`);
    }
    if (query.poolAddress) {
      const pattern = `%${query.poolAddress}%`;
      conditions.push(
        Prisma.sql`(p.address ILIKE ${pattern} OR p.name ILIKE ${pattern})`,
      );
    }
    const whereSql = Prisma.join(conditions, ' AND ');

    const [totalsRows, rows] = await Promise.all([
      this.prisma.$queryRaw<
        Array<{
          adds: string | null;
          removes: string | null;
          add_count: bigint;
          remove_count: bigint;
          unique_wallets: bigint;
          total_events: bigint;
          unvalued: bigint;
          repriced: bigint;
        }>
      >`
        SELECT SUM(lep.effective_usd) FILTER (WHERE lep.kind = 'add')::text AS adds,
               SUM(lep.effective_usd) FILTER (WHERE lep.kind = 'remove')::text AS removes,
               COUNT(*) FILTER (WHERE lep.kind = 'add') AS add_count,
               COUNT(*) FILTER (WHERE lep.kind = 'remove') AS remove_count,
               COUNT(DISTINCT le.tx_from_address) FILTER (WHERE le.tx_from_address IS NOT NULL AND le.tx_from_address <> '') AS unique_wallets,
               COUNT(*) AS total_events,
               COUNT(*) FILTER (WHERE lep.effective_usd IS NULL) AS unvalued,
               COUNT(*) FILTER (WHERE lep.price_check IN ('side_mismatch', 'off_daily_range') AND lep.effective_usd IS NOT NULL) AS repriced
        FROM liquidity_events_priced lep
        JOIN liquidity_events le ON le.id = lep.id
        JOIN pools p ON p.id = lep.pool_id
        WHERE ${whereSql}`,
      this.prisma.$queryRaw<
        Array<{
          id: string;
          event_fingerprint: string;
          tx_hash: string | null;
          tx_from_address: string | null;
          block_timestamp: Date;
          kind: string;
          base_token_amount: string | null;
          quote_token_amount: string | null;
          base_token_price_usd: string | null;
          quote_token_price_usd: string | null;
          volume_in_usd: string | null;
          effective_usd: string | null;
          price_check: string;
          pool_address: string;
          pool_name: string | null;
          dex_id: string;
          dex_name: string | null;
        }>
      >`
        SELECT le.id::text,
               le.event_fingerprint,
               le.tx_hash,
               le.tx_from_address,
               le.block_timestamp,
               le.kind,
               le.base_token_amount::text,
               le.quote_token_amount::text,
               le.base_token_price_usd::text,
               le.quote_token_price_usd::text,
               le.volume_in_usd::text,
               lep.effective_usd::text,
               lep.price_check,
               p.address AS pool_address,
               p.name AS pool_name,
               p.dex_id,
               d.name AS dex_name
        FROM liquidity_events_priced lep
        JOIN liquidity_events le ON le.id = lep.id
        JOIN pools p ON p.id = lep.pool_id
        JOIN dexes d ON d.network_id = p.network_id AND d.dex_id = p.dex_id
        WHERE ${whereSql}
        ORDER BY le.block_timestamp DESC, le.id DESC
        LIMIT ${safeLimit} OFFSET ${offset}`,
    ]);

    const t = totalsRows[0];
    const total = Number(t?.total_events ?? 0);
    const grossAdds = new HighPrecisionDecimal(t?.adds ?? '0');
    const grossRemovals = new HighPrecisionDecimal(t?.removes ?? '0');

    return {
      networkId: query.network,
      totals: {
        grossAddsUsd: grossAdds.toFixed(2),
        grossRemovalsUsd: grossRemovals.toFixed(2),
        netFlowUsd: grossAdds.minus(grossRemovals).toFixed(2),
        addCount: Number(t?.add_count ?? 0),
        removeCount: Number(t?.remove_count ?? 0),
        uniqueWallets: Number(t?.unique_wallets ?? 0),
        totalEvents: total,
        unvaluedEvents: Number(t?.unvalued ?? 0),
        repricedEvents: Number(t?.repriced ?? 0),
      },
      data: rows.map((row) => ({
        id: row.id,
        eventFingerprint: row.event_fingerprint,
        txHash: row.tx_hash,
        txFromAddress: row.tx_from_address,
        blockTimestamp: row.block_timestamp.toISOString(),
        kind: LiquidityEventKindSchema.parse(row.kind),
        baseTokenAmount: row.base_token_amount,
        quoteTokenAmount: row.quote_token_amount,
        baseTokenPriceUsd: row.base_token_price_usd,
        quoteTokenPriceUsd: row.quote_token_price_usd,
        volumeInUsd: row.volume_in_usd,
        effectiveUsd: row.effective_usd,
        priceCheck: PriceCheckSchema.parse(row.price_check ?? 'unpriced'),
        poolAddress: row.pool_address,
        poolName: row.pool_name,
        dexId: row.dex_id,
        dexName: row.dex_name,
      })),
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / safeLimit),
      },
      asOf: now.toISOString(),
    };
  }
}
