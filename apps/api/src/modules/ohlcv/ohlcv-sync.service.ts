import { Inject, Injectable, Logger } from '@nestjs/common';
import type { OhlcvTimeframe } from '@pooltrace/contracts';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/database/prisma.service';
import { sanitizeErrorMessage } from '../../common/filters/http-exception.filter';
import { extractNextOhlcvBeforeTimestamp } from '../../common/utils/pagination';
import {
  CoinGeckoApiError,
  CoinGeckoClient,
} from '../../integrations/coingecko/coingecko.client';
import { CoinGeckoConfig } from '../../integrations/coingecko/coingecko.config';
import { mapCoinGeckoOhlcvCandles } from '../../integrations/coingecko/mappers/coingecko.mappers';

export interface OhlcvSyncOptions {
  timeframe?: OhlcvTimeframe;
  limitPerPage?: number;
  maxPages?: number;
}

export interface OhlcvSyncResult {
  networkId: string;
  poolAddress: string;
  timeframe: OhlcvTimeframe;
  status: 'succeeded' | 'partial' | 'skipped';
  pagesFetched: number;
  apiRequests: number;
  candlesUpserted: number;
  errorMessage?: string;
}

@Injectable()
export class OhlcvSyncService {
  private readonly logger = new Logger(OhlcvSyncService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CoinGeckoClient) private readonly coinGeckoClient: CoinGeckoClient,
    @Inject(CoinGeckoConfig) private readonly coinGeckoConfig: CoinGeckoConfig,
  ) {}

  /**
   * Stage E ingestion: fetches OHLCV candles and paginates backward via
   * before_timestamp whenever a full page of limitPerPage (up to 1000) candles
   * is returned, upserting idempotently on (poolId, timeframe, candleTime).
   */
  async syncPoolOhlcv(
    networkId: string,
    poolAddress: string,
    options: OhlcvSyncOptions = {},
  ): Promise<OhlcvSyncResult> {
    if (!this.coinGeckoConfig.hasApiKey()) {
      throw new CoinGeckoApiError(
        'COINGECKO_API_KEY is not configured. Set a valid server-side API key in .env.',
        401,
        false,
      );
    }

    const timeframe: OhlcvTimeframe = options.timeframe ?? 'day';
    const limitPerPage = Math.min(Math.max(1, options.limitPerPage ?? 1000), 1000);
    const maxPages = Math.min(Math.max(1, options.maxPages ?? 5), 20);

    const pool = await this.prisma.pool.findUnique({
      where: {
        networkId_address: {
          networkId,
          address: poolAddress,
        },
      },
      select: { id: true },
    });

    if (!pool) {
      return {
        networkId,
        poolAddress,
        timeframe,
        status: 'skipped',
        pagesFetched: 0,
        apiRequests: 0,
        candlesUpserted: 0,
      };
    }

    const resourceKey = `pool-ohlcv:${networkId}:${poolAddress}:${timeframe}`;
    const startedAt = new Date();
    const state = await this.prisma.syncState.upsert({
      where: { resourceKey },
      update: { lastAttemptedAt: startedAt },
      create: { resourceKey, lastAttemptedAt: startedAt },
    });
    const syncRun = await this.prisma.syncRun.create({
      data: { syncStateId: state.id, status: 'running', startedAt },
    });

    let pagesFetched = 0;
    let apiRequests = 0;
    let candlesUpserted = 0;
    let beforeTimestamp: number | undefined;

    try {
      for (let page = 1; page <= maxPages; page += 1) {
        const response = await this.coinGeckoClient.getPoolOhlcv(
          poolAddress,
          {
            timeframe,
            aggregate: 1,
            limit: limitPerPage,
            beforeTimestamp,
            currency: 'usd',
          },
          networkId,
        );
        apiRequests += 1;

        const candles = mapCoinGeckoOhlcvCandles(
          timeframe,
          response.data.attributes.ohlcv_list,
        );
        if (candles.length === 0) {
          break;
        }

        for (const candle of candles) {
          await this.prisma.poolOhlcvCandle.upsert({
            where: {
              poolId_timeframe_candleTime: {
                poolId: pool.id,
                timeframe: candle.timeframe,
                candleTime: candle.candleTime,
              },
            },
            update: {
              openUsd: candle.openUsd,
              highUsd: candle.highUsd,
              lowUsd: candle.lowUsd,
              closeUsd: candle.closeUsd,
              volumeUsd: candle.volumeUsd,
              rawPayload: candle.rawPayload as unknown as Prisma.InputJsonValue,
            },
            create: {
              poolId: pool.id,
              timeframe: candle.timeframe,
              candleTime: candle.candleTime,
              openUsd: candle.openUsd,
              highUsd: candle.highUsd,
              lowUsd: candle.lowUsd,
              closeUsd: candle.closeUsd,
              volumeUsd: candle.volumeUsd,
              rawPayload: candle.rawPayload as unknown as Prisma.InputJsonValue,
            },
          });
          candlesUpserted += 1;
        }

        pagesFetched += 1;

        // Only paginate further back if the page was full
        if (candles.length < limitPerPage) {
          break;
        }

        const nextBefore = extractNextOhlcvBeforeTimestamp(
          candles,
          beforeTimestamp,
        );
        if (nextBefore === null) {
          break;
        }
        beforeTimestamp = nextBefore;

        await this.prisma.syncState.update({
          where: { id: state.id },
          data: { nextCursor: String(beforeTimestamp) },
        });
      }

      const finishedAt = new Date();
      await this.prisma.$transaction([
        this.prisma.syncRun.update({
          where: { id: syncRun.id },
          data: { status: 'succeeded', endedAt: finishedAt, apiRequests },
        }),
        this.prisma.syncState.update({
          where: { id: state.id },
          data: {
            nextCursor: null,
            lastSuccessfulAt: finishedAt,
            lastErrorCode: null,
            lastErrorMessage: null,
          },
        }),
      ]);

      return {
        networkId,
        poolAddress,
        timeframe,
        status: 'succeeded',
        pagesFetched,
        apiRequests,
        candlesUpserted,
      };
    } catch (error: unknown) {
      const errorCode =
        error instanceof CoinGeckoApiError
          ? `HTTP_${error.statusCode}`
          : 'SYNC_ERROR';
      const sanitizedMessage = sanitizeErrorMessage(
        error instanceof Error ? error.message : 'Unknown OHLCV sync error',
      );
      const runStatus = pagesFetched > 0 ? 'partial' : 'failed';

      await this.prisma.$transaction([
        this.prisma.syncRun.update({
          where: { id: syncRun.id },
          data: {
            status: runStatus,
            endedAt: new Date(),
            apiRequests,
            errorCode,
            errorMessage: sanitizedMessage,
          },
        }),
        this.prisma.syncState.update({
          where: { id: state.id },
          data: {
            lastErrorCode: errorCode,
            lastErrorMessage: sanitizedMessage,
          },
        }),
      ]);

      this.logger.error(
        `OHLCV sync ${runStatus} for ${poolAddress} (${timeframe}): ${sanitizedMessage}`,
      );

      if (runStatus === 'partial') {
        return {
          networkId,
          poolAddress,
          timeframe,
          status: 'partial',
          pagesFetched,
          apiRequests,
          candlesUpserted,
          errorMessage: sanitizedMessage,
        };
      }

      throw error;
    }
  }

  async syncRecentPools(
    limitPools = 20,
    options: OhlcvSyncOptions = {},
  ): Promise<OhlcvSyncResult[]> {
    const networkId = this.coinGeckoConfig.networkId;
    const pools = await this.prisma.pool.findMany({
      where: { networkId },
      select: { address: true },
      orderBy: { lastSeenAt: 'desc' },
      take: Math.min(Math.max(1, limitPools), 100),
    });

    const results: OhlcvSyncResult[] = [];
    for (const pool of pools) {
      try {
        results.push(
          await this.syncPoolOhlcv(networkId, pool.address, options),
        );
      } catch (error: unknown) {
        results.push({
          networkId,
          poolAddress: pool.address,
          timeframe: options.timeframe ?? 'day',
          status: 'partial',
          pagesFetched: 0,
          apiRequests: 0,
          candlesUpserted: 0,
          errorMessage: sanitizeErrorMessage(
            error instanceof Error ? error.message : 'Unknown error',
          ),
        });
      }
    }
    return results;
  }
}
