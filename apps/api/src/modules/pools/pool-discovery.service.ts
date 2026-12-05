import { Inject, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { sanitizeErrorMessage } from '../../common/filters/http-exception.filter';
import {
  completedKind,
  type IngestionResultKind,
  recordSkippedRun,
} from '../../common/utils/ingestion-outcome';
import { parsePageCheckpoint } from '../../common/utils/pagination';
import { ingestionResourceLock } from '../../common/utils/resource-lock';
import {
  CoinGeckoApiError,
  CoinGeckoClient,
} from '../../integrations/coingecko/coingecko.client';
import { CoinGeckoConfig } from '../../integrations/coingecko/coingecko.config';
import { mapCoinGeckoPoolAndSnapshot } from '../../integrations/coingecko/mappers/coingecko.mappers';
import { DexDiscoveryService } from '../dexes/dex-discovery.service';
import { PoolUpsertService } from './pool-upsert.service';

export interface PoolDiscoveryOptions {
  networkId?: string;
  dexIds?: string[];
  maxPages?: number;
  poolCreatedHourMin?: number;
  poolCreatedHourMax?: number;
  sort?: string;
  resumeFromCheckpoint?: boolean;
}

export interface PoolDiscoveryResult {
  networkId: string;
  dexIds: string[];
  status: 'succeeded' | 'partial' | 'skipped';
  resultKind: IngestionResultKind;
  startPage: number;
  pagesFetched: number;
  nextPageCheckpoint: number | null;
  apiRequests: number;
  poolsUpserted: number;
  duplicatesSkipped: number;
  tokensUpserted: number;
  snapshotsRecorded: number;
  byDex: Record<string, number>;
  observedAt: string;
  errorMessage?: string;
}

@Injectable()
export class PoolDiscoveryService {
  private readonly logger = new Logger(PoolDiscoveryService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CoinGeckoClient) private readonly coinGeckoClient: CoinGeckoClient,
    @Inject(CoinGeckoConfig) private readonly coinGeckoConfig: CoinGeckoConfig,
    @Inject(DexDiscoveryService)
    private readonly dexDiscoveryService: DexDiscoveryService,
    @Inject(PoolUpsertService)
    private readonly poolUpsertService: PoolUpsertService,
  ) {}

  /**
   * Stage B ingestion: paginates CoinGecko Megafilter for the target Solana
   * DEXs without filtering out low-reserve pools, persists pools/tokens/snapshots
   * via PoolUpsertService, and checkpoints page progress in sync_states/sync_runs.
   */
  async discoverPools(
    options: PoolDiscoveryOptions = {},
  ): Promise<PoolDiscoveryResult> {
    if (!this.coinGeckoConfig.hasApiKey()) {
      throw new CoinGeckoApiError(
        'COINGECKO_API_KEY is not configured. Set a valid server-side API key in .env.',
        401,
        false,
      );
    }

    const networkId = options.networkId ?? this.coinGeckoConfig.networkId;
    const maxPages = Math.min(Math.max(1, options.maxPages ?? 5), 50);
    const poolCreatedHourMin = options.poolCreatedHourMin;
    const poolCreatedHourMax = options.poolCreatedHourMax ?? 2160;
    const sort = options.sort ?? 'pool_created_at_desc';

    let dexIds =
      options.dexIds && options.dexIds.length > 0
        ? options.dexIds
        : await this.dexDiscoveryService.getSupportedEventDexIds(networkId);

    if (dexIds.length === 0) {
      this.logger.log(
        `No persisted LP-event DEXs found for ${networkId}; syncing DEX registry first.`,
      );
      const dexSync = await this.dexDiscoveryService.syncDexRegistry(networkId);
      dexIds = dexSync.resolvedSupportedDexIds;
    }

    if (dexIds.length === 0) {
      throw new CoinGeckoApiError(
        `Unable to resolve supported DEX IDs on ${networkId} for pool discovery.`,
        502,
        false,
      );
    }

    const resourceKey =
      poolCreatedHourMin !== undefined
        ? `pool-discovery:${networkId}:${poolCreatedHourMin}h-${poolCreatedHourMax}h`
        : `pool-discovery:${networkId}`;
    const observedAt = new Date();

    const lockedRun = await ingestionResourceLock.runExclusive(
      resourceKey,
      async (): Promise<PoolDiscoveryResult> => {
        const state = await this.prisma.syncState.upsert({
          where: { resourceKey },
          update: { lastAttemptedAt: observedAt },
          create: { resourceKey, lastAttemptedAt: observedAt },
        });

        const syncRun = await this.prisma.syncRun.create({
          data: {
            syncStateId: state.id,
            status: 'running',
            startedAt: observedAt,
          },
        });

        const startPage =
          options.resumeFromCheckpoint === false
            ? 1
            : parsePageCheckpoint(state.nextCursor);
        const endPage = startPage + maxPages - 1;

        let pagesFetched = 0;
        let apiRequests = 0;
        let poolsUpserted = 0;
        let duplicatesSkipped = 0;
        let snapshotsRecorded = 0;
        let nextPageCheckpoint: number | null =
          startPage > 1 ? startPage : null;
        const upsertedTokenAddresses = new Set<string>();
        const seenPoolAddresses = new Set<string>();
        const byDex: Record<string, number> = {};

        try {
          for (let page = startPage; page <= endPage; page += 1) {
            const response = await this.coinGeckoClient.discoverPools({
              networks: networkId,
              dexes: dexIds.join(','),
              page,
              sort,
              ...(poolCreatedHourMin !== undefined
                ? { poolCreatedHourMin }
                : {}),
              poolCreatedHourMax,
              include: 'base_token,quote_token,dex,network',
            });
            apiRequests += 1;

            if (response.data.length === 0) {
              nextPageCheckpoint = null;
              break;
            }

            const included = response.included ?? [];
            const mappedBundles = response.data.map((poolResource) =>
              mapCoinGeckoPoolAndSnapshot(
                poolResource,
                included,
                networkId,
                observedAt,
              ),
            );

            // Cross-page deduplication so page-boundary shifts never double-write
            const freshBundles = mappedBundles.filter((bundle) => {
              const key = `${bundle.pool.networkId}:${bundle.pool.address}`;
              if (seenPoolAddresses.has(key)) {
                duplicatesSkipped += 1;
                return false;
              }
              seenPoolAddresses.add(key);
              return true;
            });

            const batch =
              await this.poolUpsertService.upsertPoolBundles(freshBundles);
            for (const addr of batch.uniqueTokenAddresses) {
              upsertedTokenAddresses.add(addr);
            }
            poolsUpserted += batch.poolsUpserted;
            duplicatesSkipped += batch.duplicatesSkipped;
            snapshotsRecorded += batch.snapshotsRecorded;
            for (const [dexId, count] of Object.entries(batch.byDex)) {
              byDex[dexId] = (byDex[dexId] ?? 0) + count;
            }

            pagesFetched += 1;
            nextPageCheckpoint = page + 1;

            // Advance checkpoint ONLY AFTER the page is fully persisted
            await this.prisma.syncState.update({
              where: { id: state.id },
              data: { nextCursor: String(nextPageCheckpoint) },
            });

            if (response.links && !response.links.next) {
              nextPageCheckpoint = null;
              break;
            }
          }

          const finishedAt = new Date();
          const resultKind = completedKind(poolsUpserted + duplicatesSkipped);
          await this.prisma.$transaction([
            this.prisma.syncRun.update({
              where: { id: syncRun.id },
              data: {
                status: 'succeeded',
                resultKind,
                recordsWritten: poolsUpserted,
                endedAt: finishedAt,
                apiRequests,
              },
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

          this.logger.log(
            `Discovered ${poolsUpserted} unique pools (${duplicatesSkipped} duplicates skipped, ${upsertedTokenAddresses.size} unique tokens, ${snapshotsRecorded} snapshots) across ${pagesFetched} page(s) starting at page ${startPage} on ${networkId}.`,
          );

          return {
            networkId,
            dexIds,
            status: 'succeeded',
            resultKind,
            startPage,
            pagesFetched,
            nextPageCheckpoint: null,
            apiRequests,
            poolsUpserted,
            duplicatesSkipped,
            tokensUpserted: upsertedTokenAddresses.size,
            snapshotsRecorded,
            byDex,
            observedAt: observedAt.toISOString(),
          };
        } catch (error: unknown) {
          const errorCode =
            error instanceof CoinGeckoApiError
              ? `HTTP_${error.statusCode}`
              : 'SYNC_ERROR';
          const rawMessage =
            error instanceof Error
              ? error.message
              : 'Unknown pool discovery error';
          const sanitizedMessage = sanitizeErrorMessage(rawMessage);
          const runStatus = pagesFetched > 0 ? 'partial' : 'failed';

          await this.prisma.$transaction([
            this.prisma.syncRun.update({
              where: { id: syncRun.id },
              data: {
                status: runStatus,
                resultKind: runStatus,
                recordsWritten: poolsUpserted,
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
            `Pool discovery ${runStatus} after ${pagesFetched} page(s) on ${networkId}: ${sanitizedMessage}`,
          );

          if (runStatus === 'partial') {
            return {
              networkId,
              dexIds,
              status: 'partial',
              resultKind: 'partial',
              startPage,
              pagesFetched,
              nextPageCheckpoint,
              apiRequests,
              poolsUpserted,
              duplicatesSkipped,
              tokensUpserted: upsertedTokenAddresses.size,
              snapshotsRecorded,
              byDex,
              observedAt: observedAt.toISOString(),
              errorMessage: sanitizedMessage,
            };
          }

          throw error;
        }
      },
    );

    if (!lockedRun.acquired) {
      this.logger.warn(
        `Skipping overlapping pool discovery run for ${resourceKey}.`,
      );
      await recordSkippedRun(
        this.prisma,
        resourceKey,
        'SKIPPED_IN_PROGRESS',
        'Sync already in progress for this resource',
      );
      return {
        networkId,
        dexIds,
        status: 'skipped',
        resultKind: 'skipped',
        startPage: 1,
        pagesFetched: 0,
        nextPageCheckpoint: null,
        apiRequests: 0,
        poolsUpserted: 0,
        duplicatesSkipped: 0,
        tokensUpserted: 0,
        snapshotsRecorded: 0,
        byDex: {},
        observedAt: observedAt.toISOString(),
        errorMessage: 'Sync already in progress for this resource',
      };
    }

    return lockedRun.value;
  }
}
