import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  LiquidityEventKindSchema,
  PriceCheckSchema,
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
}
