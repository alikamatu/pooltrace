import { Inject, Injectable, Logger } from '@nestjs/common';
import type { OhlcvTimeframe } from '@pooltrace/contracts';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/database/prisma.service';
import { sanitizeErrorMessage } from '../../common/filters/http-exception.filter';
import { extractNextOhlcvBeforeTimestamp } from '../../common/utils/pagination';
import {
  recordSkippedRun,
  type SkipReasonCode,
} from '../../common/utils/ingestion-outcome';
import { ingestionResourceLock } from '../../common/utils/resource-lock';
import {
  CoinGeckoApiError,
  CoinGeckoClient,
} from '../../integrations/coingecko/coingecko.client';
import { CoinGeckoConfig } from '../../integrations/coingecko/coingecko.config';
import {
  mapCoinGeckoOhlcvCandles,
  type NormalizedOhlcvCandle,
} from '../../integrations/coingecko/mappers/coingecko.mappers';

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

export type OhlcvSyncMode = 'full' | 'incremental' | 'resume';

export interface OhlcvSyncResult {
  networkId: string;
  poolAddress: string;
  timeframe: OhlcvTimeframe;
  mode?: OhlcvSyncMode;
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

/**
 * Storage key for the candle `timeframe` column. Aggregated candles (e.g. 4h)
 * share timestamps with base candles, so they get their own key to keep the
 * `(poolId, timeframe, candleTime)` unique constraint from merging them.
 * `aggregate = 1` keeps the plain timeframe that the read API queries.
 */
export function toStoredOhlcvTimeframe(
  timeframe: OhlcvTimeframe,
  aggregate: number,
): string {
  return aggregate === 1 ? timeframe : `${timeframe}:${aggregate}`;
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
   * Stage E ingestion: fetches OHLCV candles from CoinGecko and persists them
   * idempotently on `(poolId, timeframe, candleTime)`.
   *
   * CoinGecko returns at most `limit` (<= 1000) candles per request, newest
   * first, and older history is reached by paging backward with
   * `before_timestamp`. Each run picks a mode from `sync_states`:
   *
   * - `full`: no history stored yet. Walk backward from now until a short or
   *   empty page marks the start of the pool's history.
   * - `incremental`: history was fully backfilled before. Walk backward from now
   *   only until a page overlaps the latest stored candle.
   * - `resume`: a previous run stopped at `maxPages` and saved a
   *   `before_timestamp` checkpoint. Catch up the head first, then continue the
   *   backfill from the checkpoint with the remaining page budget.
   *
   * Every page is written in one transaction together with its checkpoint, so a
   * crash never advances the cursor past candles that were not stored.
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
    const storedTimeframe = toStoredOhlcvTimeframe(timeframe, aggregate);

    const resourceKey = `pool-ohlcv:${networkId}:${poolAddress}:${storedTimeframe}`;
    const skipped = async (
      code: SkipReasonCode,
      reason: string,
    ): Promise<OhlcvSyncResult> => {
      await recordSkippedRun(this.prisma, resourceKey, code, reason);
      return {
      networkId,
      poolAddress,
      timeframe,
      status: 'skipped',
      resultKind: 'skipped',
      reason,
      pagesFetched: 0,
      apiRequests: 0,
      candlesFetched: 0,
      candlesUpserted: 0,
      nextBeforeTimestamp: null,
      earliestCandleAt: null,
      latestCandleAt: null,
      };
    };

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
      return skipped('SKIPPED_POOL_NOT_FOUND', 'Pool not found in database');
    }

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

        const savedCursor =
          options.resumeFromCheckpoint === false
            ? undefined
            : parseSavedBeforeTimestamp(state.nextCursor);
        const latestStored = await this.prisma.poolOhlcvCandle.findFirst({
          where: { poolId: pool.id, timeframe: storedTimeframe },
          orderBy: { candleTime: 'desc' },
          select: { candleTime: true },
        });
        // `resumeFromCheckpoint: false` (CLI `--no-resume`) forces a full
        // re-walk from now, ignoring both the checkpoint and stored history.
        const mode: OhlcvSyncMode =
          options.resumeFromCheckpoint === false
            ? 'full'
            : savedCursor !== undefined
              ? 'resume'
              : latestStored && state.lastSuccessfulAt
                ? 'incremental'
                : 'full';

        const counters = {
          pagesFetched: 0,
          apiRequests: 0,
          candlesFetched: 0,
          candlesUpserted: 0,
          earliestCandleAt: null as Date | null,
          latestCandleAt: null as Date | null,
        };

        /**
         * Pages backward from `startBefore` (undefined = now). Stops at a short
         * or empty page (`reachedEnd`), at a page overlapping `stopAtOrBefore`
         * (`reachedOverlap`), or when `pageBudget` runs out. Returns the
         * `before_timestamp` that the next page would have used.
         */
        const walkBackward = async (walk: {
          startBefore: number | undefined;
          pageBudget: number;
          stopAtOrBefore?: Date;
          checkpoint: boolean;
        }) => {
          let before = walk.startBefore;
          let pagesUsed = 0;
          while (pagesUsed < walk.pageBudget) {
            const response = await this.coinGeckoClient.getPoolOhlcv(
              poolAddress,
              {
                timeframe,
                aggregate,
                limit: limitPerPage,
                beforeTimestamp: before,
                currency: 'usd',
                includeEmptyIntervals,
              },
              networkId,
            );
            counters.apiRequests += 1;
            counters.pagesFetched += 1;
            pagesUsed += 1;

            const rawCount = response.data.attributes.ohlcv_list.length;
            const candles = mapCoinGeckoOhlcvCandles(
              timeframe,
              response.data.attributes.ohlcv_list,
            );
            counters.candlesFetched += candles.length;

            // Decide where the next page would start before writing, so the
            // checkpoint can be stored in the same transaction as the page.
            // A page shorter than the requested limit (judged on raw tuples,
            // not on the validated subset) is the oldest available history.
            const isLastPage = rawCount < limitPerPage;
            const nextBefore = isLastPage
              ? null
              : extractNextOhlcvBeforeTimestamp(candles, before);
            const reachedOverlap =
              walk.stopAtOrBefore !== undefined &&
              candles.length > 0 &&
              candles[0]!.candleTime.getTime() <=
                walk.stopAtOrBefore.getTime();

            await this.persistPage(
              pool.id,
              storedTimeframe,
              candles,
              walk.checkpoint
                ? {
                    stateId: state.id,
                    nextCursor: nextBefore === null ? null : String(nextBefore),
                  }
                : undefined,
            );
            counters.candlesUpserted += candles.length;
            for (const candle of candles) {
              if (
                counters.earliestCandleAt === null ||
                candle.candleTime < counters.earliestCandleAt
              ) {
                counters.earliestCandleAt = candle.candleTime;
              }
              if (
                counters.latestCandleAt === null ||
                candle.candleTime > counters.latestCandleAt
              ) {
                counters.latestCandleAt = candle.candleTime;
              }
            }

            if (nextBefore === null) {
              return { reachedEnd: true, reachedOverlap, nextBefore: null };
            }
            before = nextBefore;
            if (reachedOverlap) {
              return { reachedEnd: false, reachedOverlap, nextBefore };
            }
          }
          return { reachedEnd: false, reachedOverlap: false, nextBefore: before ?? null };
        };

        // Cursor that the next run should resume backfilling from (null = done).
        let pendingCursor: number | null = null;

        try {
          if (mode === 'full') {
            const walk = await walkBackward({
              startBefore: undefined,
              pageBudget: maxPages,
              checkpoint: true,
            });
            pendingCursor = walk.reachedEnd ? null : walk.nextBefore;
          } else {
            // incremental / resume: catch up the newest candles first.
            const catchUp = latestStored
              ? await walkBackward({
                  startBefore: undefined,
                  pageBudget: maxPages,
                  stopAtOrBefore: latestStored.candleTime,
                  checkpoint: false,
                })
              : { reachedEnd: false, reachedOverlap: true, nextBefore: null };

            if (!catchUp.reachedEnd && !catchUp.reachedOverlap) {
              // The gap since the last run was larger than the page budget.
              // Continue backward from where catch-up stopped next time; that
              // walk also covers anything below an older resume checkpoint.
              pendingCursor = catchUp.nextBefore;
            } else if (mode === 'resume') {
              const remaining = maxPages - counters.pagesFetched;
              if (remaining > 0) {
                const backfill = await walkBackward({
                  startBefore: savedCursor,
                  pageBudget: remaining,
                  checkpoint: true,
                });
                pendingCursor = backfill.reachedEnd ? null : backfill.nextBefore;
              } else {
                pendingCursor = savedCursor ?? null;
              }
            }
          }

          const finishedAt = new Date();
          const complete = pendingCursor === null;
          const status: 'succeeded' | 'partial' = complete
            ? 'succeeded'
            : 'partial';
          const resultKind: OhlcvResultKind = !complete
            ? 'partial'
            : counters.candlesFetched === 0
              ? 'empty'
              : 'populated';

          await this.prisma.$transaction([
            this.prisma.syncRun.update({
              where: { id: syncRun.id },
              data: {
                status,
                resultKind,
                recordsWritten: counters.candlesUpserted,
                endedAt: finishedAt,
                apiRequests: counters.apiRequests,
              },
            }),
            this.prisma.syncState.update({
              where: { id: state.id },
              data: {
                nextCursor: complete ? null : String(pendingCursor),
                lastSuccessfulAt: complete ? finishedAt : undefined,
                lastErrorCode: null,
                lastErrorMessage: null,
              },
            }),
          ]);

          this.logger.log(
            `OHLCV sync ${status} (${resultKind}, mode=${mode}) for ${poolAddress} (${storedTimeframe}) on ${networkId}: candles=${counters.candlesUpserted}, pages=${counters.pagesFetched}.`,
          );

          return {
            networkId,
            poolAddress,
            timeframe,
            mode,
            status,
            resultKind,
            pagesFetched: counters.pagesFetched,
            apiRequests: counters.apiRequests,
            candlesFetched: counters.candlesFetched,
            candlesUpserted: counters.candlesUpserted,
            nextBeforeTimestamp: pendingCursor,
            earliestCandleAt: counters.earliestCandleAt?.toISOString() ?? null,
            latestCandleAt: counters.latestCandleAt?.toISOString() ?? null,
          };
        } catch (error: unknown) {
          const errorCode =
            error instanceof CoinGeckoApiError
              ? `HTTP_${error.statusCode}`
              : 'SYNC_ERROR';
          const sanitizedMessage = sanitizeErrorMessage(
            error instanceof Error ? error.message : 'Unknown OHLCV sync error',
          );
          const runStatus = counters.pagesFetched > 0 ? 'partial' : 'failed';

          await this.prisma.$transaction([
            this.prisma.syncRun.update({
              where: { id: syncRun.id },
              data: {
                status: runStatus,
                resultKind: runStatus,
                recordsWritten: counters.candlesUpserted,
                endedAt: new Date(),
                apiRequests: counters.apiRequests,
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
            `OHLCV sync ${runStatus} for ${poolAddress} (${storedTimeframe}): ${sanitizedMessage}`,
          );

          if (runStatus === 'partial') {
            const refreshed = await this.prisma.syncState.findUnique({
              where: { id: state.id },
              select: { nextCursor: true },
            });
            return {
              networkId,
              poolAddress,
              timeframe,
              mode,
              status: 'partial',
              resultKind: 'partial',
              pagesFetched: counters.pagesFetched,
              apiRequests: counters.apiRequests,
              candlesFetched: counters.candlesFetched,
              candlesUpserted: counters.candlesUpserted,
              nextBeforeTimestamp:
                parseSavedBeforeTimestamp(refreshed?.nextCursor) ?? null,
              earliestCandleAt: counters.earliestCandleAt?.toISOString() ?? null,
              latestCandleAt: counters.latestCandleAt?.toISOString() ?? null,
              errorMessage: sanitizedMessage,
            };
          }

          throw error;
        }
      },
    );

    if (!lockedRun.acquired) {
      this.logger.warn(`Skipping overlapping OHLCV sync for ${resourceKey}.`);
      return skipped(
        'SKIPPED_IN_PROGRESS',
        'Sync already in progress for this pool and timeframe',
      );
    }

    return lockedRun.value;
  }

  /**
   * Upserts one page of candles on the `(poolId, timeframe, candleTime)` unique
   * key, optionally storing the backfill checkpoint in the same transaction.
   * Re-ingesting the same window updates rows in place and never inserts
   * duplicates.
   */
  private async persistPage(
    poolId: string,
    storedTimeframe: string,
    candles: NormalizedOhlcvCandle[],
    checkpoint?: { stateId: string; nextCursor: string | null },
  ): Promise<void> {
    const writes: Prisma.PrismaPromise<unknown>[] = candles.map((candle) => {
      const values = {
        openUsd: candle.openUsd,
        highUsd: candle.highUsd,
        lowUsd: candle.lowUsd,
        closeUsd: candle.closeUsd,
        volumeUsd: candle.volumeUsd,
        // Store the tuple as decimal strings: Prisma's engine drops the 17th
        // significant digit when writing JS numbers into a Json column, so
        // numeric JSON would not round-trip CoinGecko's float values exactly.
        rawPayload: candle.rawPayload.map((value) => String(value)),
      };
      return this.prisma.poolOhlcvCandle.upsert({
        where: {
          poolId_timeframe_candleTime: {
            poolId,
            timeframe: storedTimeframe,
            candleTime: candle.candleTime,
          },
        },
        update: values,
        create: {
          poolId,
          timeframe: storedTimeframe,
          candleTime: candle.candleTime,
          ...values,
        },
      });
    });
    if (checkpoint) {
      writes.push(
        this.prisma.syncState.update({
          where: { id: checkpoint.stateId },
          data: { nextCursor: checkpoint.nextCursor },
        }),
      );
    }
    if (writes.length > 0) {
      await this.prisma.$transaction(writes);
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
