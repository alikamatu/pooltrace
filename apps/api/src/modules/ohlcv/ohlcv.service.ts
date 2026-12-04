import { Injectable, NotFoundException } from '@nestjs/common';
import type { OhlcvTimeframe, PoolOhlcvResponse } from '@pooltrace/contracts';
import { PrismaService } from '../../common/database/prisma.service';

@Injectable()
export class OhlcvService {
  constructor(private readonly prisma: PrismaService) {}

  async getPoolOhlcv(
    network: string,
    address: string,
    timeframe: OhlcvTimeframe = 'day',
    limit = 365,
  ): Promise<PoolOhlcvResponse> {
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

    const clampedLimit = Math.min(Math.max(1, limit), 1000);
    const rows = await this.prisma.poolOhlcvCandle.findMany({
      where: {
        poolId: pool.id,
        timeframe,
      },
      orderBy: { candleTime: 'asc' },
      take: clampedLimit,
    });

    return {
      networkId: pool.networkId,
      poolAddress: pool.address,
      timeframe,
      data: rows.map((row) => ({
        candleTime: row.candleTime.toISOString(),
        openUsd: row.openUsd.toString(),
        highUsd: row.highUsd.toString(),
        lowUsd: row.lowUsd.toString(),
        closeUsd: row.closeUsd.toString(),
        volumeUsd: row.volumeUsd.toString(),
      })),
      asOf: new Date().toISOString(),
    };
  }
}
