import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  LiquidityEventKindSchema,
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

    const [total, rows, allSums] = await Promise.all([
      this.prisma.liquidityEvent.count({ where: { poolId: pool.id } }),
      this.prisma.liquidityEvent.findMany({
        where: { poolId: pool.id },
        orderBy: { blockTimestamp: 'desc' },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
      }),
      this.prisma.liquidityEvent.groupBy({
        by: ['kind'],
        where: { poolId: pool.id },
        _sum: { volumeInUsd: true },
      }),
    ]);

    const addGroup = allSums.find((row) => row.kind === 'add');
    const removeGroup = allSums.find((row) => row.kind === 'remove');
    const grossAdds = new HighPrecisionDecimal(
      addGroup?._sum.volumeInUsd?.toString() ?? '0',
    );
    const grossRemovals = new HighPrecisionDecimal(
      removeGroup?._sum.volumeInUsd?.toString() ?? '0',
    );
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
      },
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
