import { Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import type { OhlcvTimeframe, PoolOhlcvResponse } from '@pooltrace/contracts';
import { PrismaService } from '../../common/database/prisma.service';
import { CoinGeckoApiError } from '../../integrations/coingecko/coingecko.client';
import { OhlcvSyncService } from './ohlcv-sync.service';

export interface GetPoolOhlcvOptions {
  refresh?: boolean;
}

@Injectable()
export class OhlcvService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Optional()
    @Inject(OhlcvSyncService)
    private readonly ohlcvSyncService?: OhlcvSyncService,
  ) {}

  async getPoolOhlcv(
    network: string,
    address: string,
    timeframe: OhlcvTimeframe = 'day',
    limit = 365,
    options: GetPoolOhlcvOptions = {},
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

    if (options.refresh && this.ohlcvSyncService) {
      try {
        await this.ohlcvSyncService.syncPoolOhlcv(network, address, {
          timeframe,
        });
      } catch (error: unknown) {
        if (error instanceof CoinGeckoApiError && error.statusCode === 404) {
          throw new NotFoundException(
            `OHLCV candles for pool ${address} on network ${network} were not found.`,
          );
        }
        throw error;
      }
    }

    const clampedLimit = Math.min(Math.max(1, limit), 1000);
    // Fetch the most recent `clampedLimit` candles, then return in ascending
    // chronological order for charting.
    const latestDesc = await this.prisma.poolOhlcvCandle.findMany({
      where: {
        poolId: pool.id,
        timeframe,
      },
      orderBy: { candleTime: 'desc' },
      take: clampedLimit,
    });
    const rows = latestDesc.reverse();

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
