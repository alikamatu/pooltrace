import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/database/prisma.service';
import { sanitizeErrorMessage } from '../../common/filters/http-exception.filter';
import { extractNextCursor } from '../../common/utils/pagination';
import { recordSkippedRun } from '../../common/utils/ingestion-outcome';
import { ingestionResourceLock } from '../../common/utils/resource-lock';
import {
  CoinGeckoApiError,
  CoinGeckoClient,
} from '../../integrations/coingecko/coingecko.client';
import { CoinGeckoConfig } from '../../integrations/coingecko/coingecko.config';
import { mapCoinGeckoLiquidityEvent } from '../../integrations/coingecko/mappers/coingecko.mappers';

/** Documented CoinGecko Solana LP-event history start floor (Section 6). */
const LP_EVENT_HISTORY_FLOOR_UTC = new Date('2026-05-01T00:00:00.000Z');

export interface PoolEventSyncOptions {
  perPage?: number;
  maxPages?: number;
  resumeFromCheckpoint?: boolean;
}

export type SyncResultKind =
  | 'populated'
  | 'empty'
  | 'partial'
  | 'failed'
  | 'skipped';

export interface PoolEventSyncResult {
  networkId: string;
  poolAddress: string;
  status: 'succeeded' | 'partial' | 'failed' | 'skipped';
  resultKind: SyncResultKind;
  reason?: string;
  pagesFetched: number;
  apiRequests: number;
  eventsFetched: number;
  eventsPersisted: number;
  eventsInserted: number;
  duplicatesSkipped: number;
  nextCursor: string | null;
  completedFullHistory: boolean;
  earliestEventAt: string | null;
  errorMessage?: string;
}

@Injectable()
export class LiquidityEventSyncService {
  private readonly logger = new Logger(LiquidityEventSyncService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CoinGeckoClient) private readonly coinGeckoClient: CoinGeckoClient,
    @Inject(CoinGeckoConfig) private readonly coinGeckoConfig: CoinGeckoConfig,
  ) {}

  /**
   * Stage D ingestion for a single pool:
   * - Enforces DEX LP-event capability flag (skips unsupported DEXs).
   * - Resumes from sync_states.next_cursor if a prior run stopped mid-pagination.
   * - Advances next_cursor ONLY AFTER each page is persisted idempotently.
   * - Protects against cursor cycles and marks incomplete/failed runs 'partial'.
   */
  async syncPoolEvents(
    networkId: string,
    poolAddress: string,
    options: PoolEventSyncOptions = {},
  ): Promise<PoolEventSyncResult> {
    if (!this.coinGeckoConfig.hasApiKey()) {
      throw new CoinGeckoApiError(
        'COINGECKO_API_KEY is not configured. Set a valid server-side API key in .env.',
        401,
        false,
      );
    }

    const pool = await this.prisma.pool.findUnique({
      where: {
        networkId_address: {
          networkId,
          address: poolAddress,
        },
      },
      include: { dex: true },
    });

    const resourceKey = `pool-events:${networkId}:${poolAddress}`;

    if (!pool) {
      await recordSkippedRun(
        this.prisma,
        resourceKey,
        'SKIPPED_POOL_NOT_FOUND',
        'Pool not found in database',
      );
      return {
        networkId,
        poolAddress,
        status: 'skipped',
        resultKind: 'skipped',
        reason: 'Pool not found in database',
        pagesFetched: 0,
        apiRequests: 0,
        eventsFetched: 0,
        eventsPersisted: 0,
        eventsInserted: 0,
        duplicatesSkipped: 0,
        nextCursor: null,
        completedFullHistory: false,
        earliestEventAt: null,
      };
    }

    if (!pool.dex.supportsLiquidityEvents) {
      await recordSkippedRun(
        this.prisma,
        resourceKey,
        'SKIPPED_UNSUPPORTED_DEX',
        `DEX ${pool.dexId} does not support Liquidity Events`,
      );
      return {
        networkId,
        poolAddress,
        status: 'skipped',
        resultKind: 'skipped',
        reason: `DEX ${pool.dexId} does not support Liquidity Events`,
        pagesFetched: 0,
        apiRequests: 0,
        eventsFetched: 0,
        eventsPersisted: 0,
        eventsInserted: 0,
        duplicatesSkipped: 0,
        nextCursor: null,
        completedFullHistory: false,
        earliestEventAt: null,
      };
    }

    const perPage = Math.min(Math.max(1, options.perPage ?? 50), 50);
    const maxPages = Math.min(Math.max(1, options.maxPages ?? 20), 200);

    const lockedRun = await ingestionResourceLock.runExclusive(
      resourceKey,
      async (): Promise<PoolEventSyncResult> => {
        const startedAt = new Date();

        const state = await this.prisma.syncState.upsert({
          where: { resourceKey },
          update: { lastAttemptedAt: startedAt },
          create: { resourceKey, lastAttemptedAt: startedAt },
        });

        const syncRun = await this.prisma.syncRun.create({
          data: {
            syncStateId: state.id,
            status: 'running',
            startedAt,
          },
        });

        let cursor: string | null =
          options.resumeFromCheckpoint === false
            ? null
            : (state.nextCursor ?? null);
        const seenCursors = new Set<string>();
        const seenFingerprints = new Set<string>();
        if (cursor) {
          seenCursors.add(cursor);
        }

        let pagesFetched = 0;
        let apiRequests = 0;
        let eventsFetched = 0;
        let eventsPersisted = 0;
        let eventsInserted = 0;
        let duplicatesSkipped = 0;
        let completedFullHistory = false;
        let earliestEventAt: Date | null = null;

        try {
          for (let page = 1; page <= maxPages; page += 1) {
            const response = await this.coinGeckoClient.getLiquidityEvents(
              poolAddress,
              {
                perPage,
                cursor: cursor ?? undefined,
              },
              networkId,
            );
            apiRequests += 1;
            eventsFetched += response.data.length;

            const normalizedPageEvents: Array<
              NonNullable<ReturnType<typeof mapCoinGeckoLiquidityEvent>>
            > = [];

            for (const rawEvent of response.data) {
              const normalized = mapCoinGeckoLiquidityEvent(
                poolAddress,
                rawEvent,
              );
              if (!normalized) {
                continue;
              }

              if (seenFingerprints.has(normalized.eventFingerprint)) {
                duplicatesSkipped += 1;
                continue;
              }
              seenFingerprints.add(normalized.eventFingerprint);
              normalizedPageEvents.push(normalized);
            }

            // Detect already-persisted fingerprints in PostgreSQL so re-runs
            // skip redundant writes and report exact inserted vs skipped counts.
            const existingFingerprints = new Set<string>();
            if (
              normalizedPageEvents.length > 0 &&
              typeof this.prisma.liquidityEvent.findMany === 'function'
            ) {
              const existingRows = await this.prisma.liquidityEvent.findMany({
                where: {
                  eventFingerprint: {
                    in: normalizedPageEvents.map((e) => e.eventFingerprint),
                  },
                },
                select: { eventFingerprint: true },
              });
              for (const row of existingRows) {
                existingFingerprints.add(row.eventFingerprint);
              }
            }

            for (const normalized of normalizedPageEvents) {
              if (
                earliestEventAt === null ||
                normalized.blockTimestamp.getTime() < earliestEventAt.getTime()
              ) {
                earliestEventAt = normalized.blockTimestamp;
              }

              if (existingFingerprints.has(normalized.eventFingerprint)) {
                duplicatesSkipped += 1;
                continue;
              }

              // Strictly append-only on eventFingerprint: update: {} guarantees
              // existing finalized on-chain events are never mutated on race/replay.
              await this.prisma.liquidityEvent.upsert({
                where: { eventFingerprint: normalized.eventFingerprint },
                update: {},
                create: {
                  eventFingerprint: normalized.eventFingerprint,
                  poolId: pool.id,
                  txHash: normalized.txHash,
                  txFromAddress: normalized.txFromAddress,
                  blockTimestamp: normalized.blockTimestamp,
                  kind: normalized.kind,
                  baseTokenAmount: normalized.baseTokenAmount,
                  quoteTokenAmount: normalized.quoteTokenAmount,
                  baseTokenPriceUsd: normalized.baseTokenPriceUsd,
                  quoteTokenPriceUsd: normalized.quoteTokenPriceUsd,
                  volumeInUsd: normalized.volumeInUsd,
                  rawPayload: normalized.rawPayload as Prisma.InputJsonValue,
                },
              });

              eventsPersisted += 1;
              eventsInserted += 1;
            }

            pagesFetched += 1;
            const nextCursor = extractNextCursor(response.meta, response.links);

            // Guard against infinite cursor loops
            if (nextCursor && seenCursors.has(nextCursor)) {
              this.logger.warn(
                `Detected repeated next_cursor on ${resourceKey}; stopping pagination safely.`,
              );
              cursor = null;
              completedFullHistory = false;
              break;
            }

            // Advance cursor checkpoint ONLY AFTER this page's events are persisted
            cursor = nextCursor;
            await this.prisma.syncState.update({
              where: { id: state.id },
              data: { nextCursor: cursor },
            });

            if (!nextCursor || response.data.length === 0) {
              completedFullHistory = !nextCursor;
              break;
            }

            seenCursors.add(nextCursor);
          }

          const finishedAt = new Date();
          const status: 'succeeded' | 'partial' = completedFullHistory
            ? 'succeeded'
            : 'partial';

          if (completedFullHistory) {
            const coverageStart = this.computeEventCoverageStart(
              pool.poolCreatedAt,
              pool.eventCoverageStartAt,
              earliestEventAt,
            );
            await this.prisma.pool.update({
              where: { id: pool.id },
              data: { eventCoverageStartAt: coverageStart },
            });
          }

          const resultKind: SyncResultKind = !completedFullHistory
            ? 'partial'
            : eventsFetched === 0
              ? 'empty'
              : 'populated';

          await this.prisma.$transaction([
            this.prisma.syncRun.update({
              where: { id: syncRun.id },
              data: {
                status,
                resultKind,
                recordsWritten: eventsInserted,
                endedAt: finishedAt,
                apiRequests,
              },
            }),
            this.prisma.syncState.update({
              where: { id: state.id },
              data: {
                nextCursor: completedFullHistory ? null : cursor,
                lastSuccessfulAt: completedFullHistory ? finishedAt : undefined,
                lastErrorCode: null,
                lastErrorMessage: null,
              },
            }),
          ]);

          if (resultKind === 'empty') {
            this.logger.log(
              `Liquidity event sync succeeded with empty history (0 events, HTTP 200) for ${poolAddress} on ${networkId}.`,
            );
          }

          return {
            networkId,
            poolAddress,
            status,
            resultKind,
            pagesFetched,
            apiRequests,
            eventsFetched,
            eventsPersisted,
            eventsInserted,
            duplicatesSkipped,
            nextCursor: completedFullHistory ? null : cursor,
            completedFullHistory,
            earliestEventAt: earliestEventAt?.toISOString() ?? null,
          };
        } catch (error: unknown) {
          const errorCode =
            error instanceof CoinGeckoApiError
              ? `HTTP_${error.statusCode}`
              : 'SYNC_ERROR';
          const rawMessage =
            error instanceof Error
              ? error.message
              : 'Unknown liquidity event sync error';
          const sanitizedMessage = sanitizeErrorMessage(rawMessage);
          const runStatus = pagesFetched > 0 ? 'partial' : 'failed';

          await this.prisma.$transaction([
            this.prisma.syncRun.update({
              where: { id: syncRun.id },
              data: {
                status: runStatus,
                resultKind: runStatus,
                recordsWritten: eventsInserted,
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
            `Liquidity event sync ${runStatus} for ${poolAddress}: ${sanitizedMessage}`,
          );

          if (runStatus === 'partial') {
            return {
              networkId,
              poolAddress,
              status: 'partial',
              resultKind: 'partial',
              pagesFetched,
              apiRequests,
              eventsFetched,
              eventsPersisted,
              eventsInserted,
              duplicatesSkipped,
              nextCursor: cursor,
              completedFullHistory: false,
              earliestEventAt: earliestEventAt?.toISOString() ?? null,
              errorMessage: sanitizedMessage,
            };
          }

          throw error;
        }
      },
    );

    if (!lockedRun.acquired) {
      this.logger.warn(
        `Skipping overlapping liquidity event sync for ${resourceKey}.`,
      );
      await recordSkippedRun(
        this.prisma,
        resourceKey,
        'SKIPPED_IN_PROGRESS',
        'Sync already in progress for this pool',
      );
      return {
        networkId,
        poolAddress,
        status: 'skipped',
        resultKind: 'skipped',
        reason: 'Sync already in progress for this pool',
        pagesFetched: 0,
        apiRequests: 0,
        eventsFetched: 0,
        eventsPersisted: 0,
        eventsInserted: 0,
        duplicatesSkipped: 0,
        nextCursor: null,
        completedFullHistory: false,
        earliestEventAt: null,
      };
    }

    return lockedRun.value;
  }

  /**
   * Syncs liquidity events for a bounded batch of supported Solana pools.
   */
  async syncSupportedPools(
    limitPools = 20,
    options: PoolEventSyncOptions = {},
  ): Promise<PoolEventSyncResult[]> {
    const networkId = this.coinGeckoConfig.networkId;
    const pools = await this.prisma.pool.findMany({
      where: {
        networkId,
        dex: { supportsLiquidityEvents: true },
      },
      select: { address: true },
      orderBy: { lastSeenAt: 'desc' },
      take: Math.min(Math.max(1, limitPools), 100),
    });

    const results: PoolEventSyncResult[] = [];
    for (const pool of pools) {
      try {
        const result = await this.syncPoolEvents(
          networkId,
          pool.address,
          options,
        );
        results.push(result);
      } catch (error: unknown) {
        const message = sanitizeErrorMessage(
          error instanceof Error ? error.message : 'Unknown error',
        );
        results.push({
          networkId,
          poolAddress: pool.address,
          status: 'failed',
          resultKind: 'failed',
          pagesFetched: 0,
          apiRequests: 0,
          eventsFetched: 0,
          eventsPersisted: 0,
          eventsInserted: 0,
          duplicatesSkipped: 0,
          nextCursor: null,
          completedFullHistory: false,
          earliestEventAt: null,
          errorMessage: message,
        });
      }
    }

    return results;
  }

  private computeEventCoverageStart(
    poolCreatedAt: Date | null,
    existingCoverageStart: Date | null,
    earliestEventAt: Date | null,
  ): Date {
    const candidates: Date[] = [];
    if (poolCreatedAt) {
      candidates.push(
        poolCreatedAt.getTime() < LP_EVENT_HISTORY_FLOOR_UTC.getTime()
          ? LP_EVENT_HISTORY_FLOOR_UTC
          : poolCreatedAt,
      );
    }
    if (existingCoverageStart) {
      candidates.push(existingCoverageStart);
    }
    if (earliestEventAt) {
      candidates.push(earliestEventAt);
    }
    if (candidates.length === 0) {
      return LP_EVENT_HISTORY_FLOOR_UTC;
    }
    return candidates.reduce((min, curr) =>
      curr.getTime() < min.getTime() ? curr : min,
    );
  }
}
