import { Injectable, NotFoundException } from '@nestjs/common';
import type { PoolSnapshotsResponse } from '@pooltrace/contracts';
import { PrismaService } from '../../common/database/prisma.service';

@Injectable()
export class SnapshotsService {
  constructor(private readonly prisma: PrismaService) {}

  async listPoolSnapshots(
    network: string,
    address: string,
    limit = 100,
  ): Promise<PoolSnapshotsResponse> {
    const pool = await this.prisma.pool.findUnique({
      where: {
        networkId_address: {
          networkId: network,
          address,
        },
      },
      select: { id: true, networkId: true, address: true },
    });

    if (!pool) {
      throw new NotFoundException(
        `Pool ${address} on network ${network} was not found.`,
      );
    }

    const clampedLimit = Math.min(Math.max(1, limit), 500);
    const rows = await this.prisma.poolSnapshot.findMany({
      where: { poolId: pool.id },
      orderBy: { observedAt: 'desc' },
      take: clampedLimit,
    });

    return {
      networkId: pool.networkId,
      poolAddress: pool.address,
      data: rows.map((row) => ({
        id: row.id,
        observedAt: row.observedAt.toISOString(),
        reserveUsd: row.reserveUsd?.toString() ?? null,
        fdvUsd: row.fdvUsd?.toString() ?? null,
        marketCapUsd: row.marketCapUsd?.toString() ?? null,
        baseTokenPriceUsd: row.baseTokenPriceUsd?.toString() ?? null,
        quoteTokenPriceUsd: row.quoteTokenPriceUsd?.toString() ?? null,
        volume24hUsd: row.volume24hUsd?.toString() ?? null,
        buyCount24h: row.buyCount24h,
        sellCount24h: row.sellCount24h,
        buyers24h: row.buyers24h,
        sellers24h: row.sellers24h,
      })),
      asOf: new Date().toISOString(),
    };
  }
}
