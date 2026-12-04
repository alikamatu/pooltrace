import { Inject, Injectable, Logger } from '@nestjs/common';
import type { OhlcvTimeframe } from '@pooltrace/contracts';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/database/prisma.service';
import { sanitizeErrorMessage } from '../../common/filters/http-exception.filter';
import { extractNextOhlcvBeforeTimestamp } from '../../common/utils/pagination';
import { ingestionResourceLock } from '../../common/utils/resource-lock';
import {
  CoinGeckoApiError,
  CoinGeckoClient,
} from '../../integrations/coingecko/coingecko.client';
import { CoinGeckoConfig } from '../../integrations/coingecko/coingecko.config';
import { mapCoinGeckoOhlcvCandles } from '../../integrations/coingecko/mappers/coingecko.mappers';

export interface OhlcvSyncOptions {
  timeframe?: OhlcvTimeframe;
  aggregate?: number;
  limitPerPage?: number;
  maxPages?: number;
  includeEmptyIntervals?: boolean;
  resumeFromCheckpoint?: boolean;
}

export type OhlcvResultKind =
  | 'populated'
  | 'empty'
  | 'partial'
  | 'failed'
  | 'skipped';

export interface OhlcvSyncResult {
  networkId: string;
  poolAddress: string;
  timeframe: OhlcvTimeframe;
  status: 'succeeded' | 'partial' | 'failed' | 'skipped';
  resultKind: OhlcvResultKind;
  reason?: string;
  pagesFetched: number;
  apiRequests: number;
  candlesFetched: number;
  candlesUpserted: number;
  nextBeforeTimestamp: number | null;
  earliestCandleAt: string | null;
  latestCandleAt: string | null;
  errorMessage?: string;
}

function parseSavedBeforeTimestamp(cursor: string | null | undefined): number | undefined {
  if (!cursor) {
    return undefined;
  }
  const parsed = Number.parseInt(cursor.trim(), 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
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
   * Convenience helper for daily OHLCV ingestion (`timeframe: 'day'`, `aggregate: 1`).
   */
  async syncDailyOhlcv(
    networkId: string,
    poolAddress: string,
    options: Omit<OhlcvSyncOptions, 'timeframe'> = {},
  ): Promise<OhlcvSyncResult> {
    return this.syncPoolOhlcv(networkId, poolAddress, {
      ...options,
      timeframe: 'day',
      aggregate: options.aggregate ?? 1,
    });
  }

  /**
   * Stage E ingestion: fetches OHLCV candles from CoinGecko, paginates backward
   * via `before_timestamp` whenever a full page of `limitPerPage` (up to 1000)
   * candles is returned, persists candles idempotently on
   * `(poolId, timeframe, candleTime)`, and checkpoints progress in `sync_states`.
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
    const aggregate = Math.min(Math.max(1, options.aggregate ?? 1), 60);
    const limitPerPage = Math.min(Math.max(1, options.limitPerPage ?? 1000), 1000);
    const maxPages = Math.min(Math.max(1, options.maxPages ?? 5), 20);
    const includeEmptyIntervals = options.includeEmptyIntervals ?? false;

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
        resultKind: 'skipped',
        reason: 'Pool not found in database',
        pagesFetched: 0,
        apiRequests: 0,
        candlesFetched: 0,
        candlesUpserted: 0,
        nextBeforeTimestamp: null,
        earliestCandleAt: null,
        latestCandleAt: null,
      };
    }

    const resourceKey = `pool-ohlcv:${networkId}:${poolAddress}:${timeframe}`;

    const lockedRun = await ingestionResourceLock.runExclusive(
      resourceKey,
      async (): Promise<OhlcvSyncResult> => {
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
        let candlesFetched = 0;
        let candlesUpserted = 0;
        let beforeTimestamp: number | undefined =
          options.resumeFromCheckpoint === false
            ? undefined
            : parseSavedBeforeTimestamp(state.nextCursor);
        let reachedEnd = false;
        let earliestCandleAt: Date | null = null;
        let latestCandleAt: Date | null = null;

        try {
          for (let page = 1; page <= maxPages; page += 1) {
            const response = await this.coinGeckoClient.getPoolOhlcv(
              poolAddress,
              {
                timeframe,
                aggregate,
                limit: limitPerPage,
                beforeTimestamp,
                currency: 'usd',
                includeEmptyIntervals,
              },
              networkId,
            );
            apiRequests += 1;

            const candles = mapCoinGeckoOhlcvCandles(
              timeframe,
              response.data.attributes.ohlcv_list,
            );
            candlesFetched += candles.length;
            pagesFetched += 1;

            if (candles.length === 0) {
              reachedEnd = true;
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
                  rawPayload:
                    candle.rawPayload as unknown as Prisma.InputJsonValue,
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
                  rawPayload:
                    candle.rawPayload as unknown as Prisma.InputJsonValue,
                },
              });
              candlesUpserted += 1;

              if (
                earliestCandleAt === null ||
                candle.candleTime.getTime() < earliestCandleAt.getTime()
              ) {
                earliestCandleAt = candle.candleTime;
              }
              if (
                latestCandleAt === null ||
                candle.candleTime.getTime() > latestCandleAt.getTime()
              ) {
                latestCandleAt = candle.candleTime;
              }
            }

            // Only paginate further back if the returned page was full
            if (candles.length < limitPerPage) {
              reachedEnd = true;
              break;
            }

            const nextBefore = extractNextOhlcvBeforeTimestamp(
              candles,
              beforeTimestamp,
            );
            if (nextBefore === null) {
              reachedEnd = true;
              break;
            }
            beforeTimestamp = nextBefore;

            await this.prisma.syncState.update({
              where: { id: state.id },
              data: { nextCursor: String(beforeTimestamp) },
            });
          }

          const finishedAt = new Date();
          const status: 'succeeded' | 'partial' = reachedEnd
            ? 'succeeded'
            : 'partial';
          const resultKind: OhlcvResultKind = !reachedEnd
            ? 'partial'
            : candlesFetched === 0
              ? 'empty'
              : 'populated';

          await this.prisma.$transaction([
            this.prisma.syncRun.update({
              where: { id: syncRun.id },
              data: { status, endedAt: finishedAt, apiRequests },
            }),
            this.prisma.syncState.update({
              where: { id: state.id },
              data: {
                nextCursor: reachedEnd
                  ? null
                  : beforeTimestamp !== undefined
                    ? String(beforeTimestamp)
                    : null,
                lastSuccessfulAt: reachedEnd ? finishedAt : undefined,
                lastErrorCode: null,
                lastErrorMessage: null,
              },
            }),
          ]);

          this.logger.log(
            `OHLCV sync ${status} (${resultKind}) for ${poolAddress} (${timeframe}) on ${networkId}: candles=${candlesUpserted}, pages=${pagesFetched}.`,
          );

          return {
            networkId,
            poolAddress,
            timeframe,
            status,
            resultKind,
            pagesFetched,
            apiRequests,
            candlesFetched,
            candlesUpserted,
            nextBeforeTimestamp: reachedEnd ? null : (beforeTimestamp ?? null),
            earliestCandleAt: earliestCandleAt?.toISOString() ?? null,
            latestCandleAt: latestCandleAt?.toISOString() ?? null,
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
              resultKind: 'partial',
              pagesFetched,
              apiRequests,
              candlesFetched,
              candlesUpserted,
              nextBeforeTimestamp: beforeTimestamp ?? null,
              earliestCandleAt: earliestCandleAt?.toISOString() ?? null,
              latestCandleAt: latestCandleAt?.toISOString() ?? null,
              errorMessage: sanitizedMessage,
            };
          }

          throw error;
        }
      },
    );

    if (!lockedRun.acquired) {
      this.logger.warn(`Skipping overlapping OHLCV sync for ${resourceKey}.`);
      return {
        networkId,
        poolAddress,
        timeframe,
        status: 'skipped',
        resultKind: 'skipped',
        reason: 'Sync already in progress for this pool and timeframe',
        pagesFetched: 0,
        apiRequests: 0,
        candlesFetched: 0,
        candlesUpserted: 0,
        nextBeforeTimestamp: null,
        earliestCandleAt: null,
        latestCandleAt: null,
      };
    }

    return lockedRun.value;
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
          status: 'failed',
          resultKind: 'failed',
          pagesFetched: 0,
          apiRequests: 0,
          candlesFetched: 0,
          candlesUpserted: 0,
          nextBeforeTimestamp: null,
          earliestCandleAt: null,
          latestCandleAt: null,
          errorMessage: sanitizeErrorMessage(
            error instanceof Error ? error.message : 'Unknown error',
          ),
        });
      }
    }
    return results;
  }
}
