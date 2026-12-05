import { Inject, Injectable, Logger } from '@nestjs/common';
import type { PoolCompositionDto } from '@pooltrace/contracts';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/database/prisma.service';
import { sanitizeErrorMessage } from '../../common/filters/http-exception.filter';
import {
  type IngestionResultKind,
  recordSkippedRun,
} from '../../common/utils/ingestion-outcome';
import { ingestionResourceLock } from '../../common/utils/resource-lock';
import {
  CoinGeckoApiError,
  CoinGeckoClient,
} from '../../integrations/coingecko/coingecko.client';
import { CoinGeckoConfig } from '../../integrations/coingecko/coingecko.config';
import { mapCoinGeckoPoolAndSnapshot } from '../../integrations/coingecko/mappers/coingecko.mappers';
import { PoolUpsertService } from './pool-upsert.service';

export interface PoolDetailSyncResult {
  networkId: string;
  poolAddress: string;
  dexId: string;
  name: string | null;
  poolId: string;
  snapshotId: string;
  status: 'succeeded' | 'skipped';
  resultKind: IngestionResultKind;
  observedAt: string;
  reserveUsd: string | null;
  volume24hUsd: string | null;
  composition: PoolCompositionDto | null;
}

export interface PoolDetailBatchResult {
  networkId: string;
  status: 'succeeded' | 'partial' | 'failed';
  resultKind: IngestionResultKind;
  poolsTargeted: number;
  poolsSucceeded: number;
  failedCount: number;
  apiRequests: number;
  observedAt: string;
  results: PoolDetailSyncResult[];
  failures: Array<{ poolAddress: string; error: string }>;
}

function readNullableString(value: unknown): string | null {
  if (typeof value === 'string' && value.trim().length > 0) {
    return value.trim();
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

function readNullableInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value)) {
    return value;
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Extracts pool composition and extended detail metadata from a persisted
 * CoinGecko pool snapshot rawPayload. Returns null when no extended attributes
 * are present.
 */
export function extractPoolCompositionFromPayload(
  rawPayload: unknown,
  observedAt?: Date | string | null,
): PoolCompositionDto | null {
  if (!isRecord(rawPayload)) {
    return null;
  }
  const attrs = isRecord(rawPayload.attributes) ? rawPayload.attributes : null;
  if (!attrs) {
    return null;
  }

  const baseTokenBalance = readNullableString(attrs.base_token_balance);
  const baseTokenLiquidityUsd = readNullableString(
    attrs.base_token_liquidity_usd,
  );
  const quoteTokenBalance = readNullableString(attrs.quote_token_balance);
  const quoteTokenLiquidityUsd = readNullableString(
    attrs.quote_token_liquidity_usd,
  );
  const lockedLiquidityPct = readNullableString(
    attrs.locked_liquidity_percentage,
  );
  const poolFeePct = readNullableString(attrs.pool_fee_percentage);

  const priceChanges = isRecord(attrs.price_change_percentage)
    ? attrs.price_change_percentage
    : null;
  const priceChange24hPct = priceChanges
    ? readNullableString(priceChanges.h24)
    : null;

  const transactions = isRecord(attrs.transactions) ? attrs.transactions : null;
  const tx24h =
    transactions && isRecord(transactions.h24) ? transactions.h24 : null;
  const uniqueTraders24h = tx24h ? readNullableInt(tx24h.unique_traders) : null;

  const hasCompositionBalances =
    baseTokenBalance !== null ||
    baseTokenLiquidityUsd !== null ||
    quoteTokenBalance !== null ||
    quoteTokenLiquidityUsd !== null;

  const hasAnyExtendedField =
    hasCompositionBalances ||
    lockedLiquidityPct !== null ||
    poolFeePct !== null ||
    priceChange24hPct !== null ||
    uniqueTraders24h !== null;

  if (!hasAnyExtendedField) {
    return null;
  }

  const compositionObservedAt =
    hasCompositionBalances && observedAt
      ? observedAt instanceof Date
        ? observedAt.toISOString()
        : observedAt
      : null;

  return {
    baseTokenBalance,
    baseTokenLiquidityUsd,
    quoteTokenBalance,
    quoteTokenLiquidityUsd,
    lockedLiquidityPct,
    poolFeePct,
    priceChange24hPct,
    uniqueTraders24h,
    compositionObservedAt,
  };
}

@Injectable()
export class PoolDetailSyncService {
  private readonly logger = new Logger(PoolDetailSyncService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CoinGeckoClient) private readonly coinGeckoClient: CoinGeckoClient,
    @Inject(CoinGeckoConfig) private readonly coinGeckoConfig: CoinGeckoConfig,
    @Inject(PoolUpsertService)
    private readonly poolUpsertService: PoolUpsertService,
  ) {}

  /**
   * Retrieves an individual pool's full details (including base/quote token
   * composition, locked liquidity %, and 24h trader metrics) from CoinGecko,
   * persists updated token/pool metadata plus an immutable PoolSnapshot row,
   * and records sync state/run telemetry.
   */
  async fetchAndPersistPoolDetail(
    networkId: string,
    poolAddress: string,
  ): Promise<PoolDetailSyncResult> {
    if (!this.coinGeckoConfig.hasApiKey()) {
      throw new CoinGeckoApiError(
        'COINGECKO_API_KEY is not configured. Set a valid server-side API key in .env.',
        401,
        false,
      );
    }

    const normalizedNetwork = networkId.trim();
    const normalizedAddress = poolAddress.trim();
    const resourceKey = `pool-detail:${normalizedNetwork}:${normalizedAddress}`;
    const startedAt = new Date();

    const lockedRun = await ingestionResourceLock.runExclusive(
      resourceKey,
      async (): Promise<PoolDetailSyncResult> => {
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

        let apiRequests = 0;

        try {
          const response = await this.coinGeckoClient.getPoolDetail(
            normalizedAddress,
            normalizedNetwork,
          );
          apiRequests += 1;

          const observedAt = new Date();
          const included = response.included ?? [];
          const bundle = mapCoinGeckoPoolAndSnapshot(
            response.data,
            included,
            normalizedNetwork,
            observedAt,
          );

          await this.ensureDexExists(
            bundle.pool.networkId,
            bundle.pool.dexId,
            included,
            observedAt,
          );

          const saved = await this.poolUpsertService.upsertPoolBundle(bundle);
          const composition = extractPoolCompositionFromPayload(
            bundle.snapshot.rawPayload,
            observedAt,
          );

          const finishedAt = new Date();
          await this.prisma.$transaction([
            this.prisma.syncRun.update({
              where: { id: syncRun.id },
              data: {
                status: 'succeeded',
                resultKind: 'populated',
                recordsWritten: 1,
                endedAt: finishedAt,
                apiRequests,
              },
            }),
            this.prisma.syncState.update({
              where: { id: state.id },
              data: {
                lastSuccessfulAt: finishedAt,
                lastErrorCode: null,
                lastErrorMessage: null,
              },
            }),
          ]);

          this.logger.log(
            `Retrieved pool detail for ${bundle.pool.address} (${bundle.pool.dexId}) on ${bundle.pool.networkId}: reserve=${bundle.snapshot.reserveUsd ?? 'null'}, composition=${composition?.baseTokenBalance !== null && composition?.baseTokenBalance !== undefined ? 'present' : 'absent'}.`,
          );

          return {
            networkId: bundle.pool.networkId,
            poolAddress: bundle.pool.address,
            dexId: bundle.pool.dexId,
            name: bundle.pool.name,
            poolId: saved.poolId,
            snapshotId: saved.snapshotId,
            status: 'succeeded',
            resultKind: 'populated',
            observedAt: observedAt.toISOString(),
            reserveUsd: bundle.snapshot.reserveUsd,
            volume24hUsd: bundle.snapshot.volume24hUsd,
            composition,
          };
        } catch (error: unknown) {
          const errorCode =
            error instanceof CoinGeckoApiError
              ? `HTTP_${error.statusCode}`
              : 'DETAIL_SYNC_ERROR';
          const sanitized = sanitizeErrorMessage(
            error instanceof Error
              ? error.message
              : 'Unknown pool detail retrieval error',
          );

          await this.prisma.$transaction([
            this.prisma.syncRun.update({
              where: { id: syncRun.id },
              data: {
                status: 'failed',
                resultKind: 'failed',
                endedAt: new Date(),
                apiRequests,
                errorCode,
                errorMessage: sanitized,
              },
            }),
            this.prisma.syncState.update({
              where: { id: state.id },
              data: {
                lastErrorCode: errorCode,
                lastErrorMessage: sanitized,
              },
            }),
          ]);

          this.logger.error(
            `Pool detail retrieval failed for ${normalizedAddress} on ${normalizedNetwork}: ${sanitized}`,
          );
          throw error;
        }
      },
    );

    if (!lockedRun.acquired) {
      this.logger.warn(
        `Skipping overlapping pool detail retrieval for ${resourceKey}.`,
      );
      await recordSkippedRun(
        this.prisma,
        resourceKey,
        'SKIPPED_IN_PROGRESS',
        'Sync already in progress for this pool',
      );
      return {
        networkId: normalizedNetwork,
        poolAddress: normalizedAddress,
        dexId: 'unknown',
        name: null,
        poolId: '',
        snapshotId: '',
        status: 'skipped',
        resultKind: 'skipped',
        observedAt: startedAt.toISOString(),
        reserveUsd: null,
        volume24hUsd: null,
        composition: null,
      };
    }

    return lockedRun.value;
  }

  /**
   * Retrieves and persists individual pool details for a list of target pool
   * addresses with per-pool error isolation and deduplication.
   */
  async fetchAndPersistPoolDetails(
    networkId: string,
    poolAddresses: string[],
  ): Promise<PoolDetailBatchResult> {
    const uniqueAddresses = Array.from(
      new Set(poolAddresses.map((addr) => addr.trim()).filter(Boolean)),
    );
    const results: PoolDetailSyncResult[] = [];
    const failures: Array<{ poolAddress: string; error: string }> = [];
    let apiRequests = 0;

    for (const address of uniqueAddresses) {
      try {
        const result = await this.fetchAndPersistPoolDetail(networkId, address);
        if (result.status === 'succeeded') {
          apiRequests += 1;
        }
        results.push(result);
      } catch (error: unknown) {
        apiRequests += 1;
        const sanitized = sanitizeErrorMessage(
          error instanceof Error
            ? error.message
            : 'Unknown pool detail retrieval error',
        );
        failures.push({ poolAddress: address, error: sanitized });
      }
    }

    const poolsSucceeded = results.filter(
      (item) => item.status === 'succeeded',
    ).length;
    const status: 'succeeded' | 'partial' | 'failed' =
      failures.length === 0
        ? 'succeeded'
        : poolsSucceeded > 0
          ? 'partial'
          : 'failed';

    return {
      networkId,
      status,
      resultKind:
        uniqueAddresses.length === 0
          ? 'empty'
          : status === 'succeeded'
            ? 'populated'
            : status,
      poolsTargeted: uniqueAddresses.length,
      poolsSucceeded,
      failedCount: failures.length,
      apiRequests,
      observedAt: new Date().toISOString(),
      results,
      failures,
    };
  }

  private async ensureDexExists(
    networkId: string,
    dexId: string,
    included: Array<{ id: string; type: string; attributes: Record<string, unknown> }>,
    observedAt: Date,
  ): Promise<void> {
    const existing = await this.prisma.dex.findUnique({
      where: {
        networkId_dexId: {
          networkId,
          dexId,
        },
      },
      select: { id: true },
    });

    if (existing) {
      return;
    }

    const includedDex = included.find(
      (item) => item.type === 'dex' && item.id === dexId,
    );
    const dexName =
      readNullableString(includedDex?.attributes?.name) ?? dexId;
    const supportedEventDexes = new Set(
      this.coinGeckoConfig
        .getEventSupportedDexIds()
        .map((id) => id.trim().toLowerCase()),
    );

    await this.prisma.dex.upsert({
      where: {
        networkId_dexId: {
          networkId,
          dexId,
        },
      },
      update: {
        name: dexName,
        lastSyncedAt: observedAt,
      },
      create: {
        networkId,
        dexId,
        name: dexName,
        supportsLiquidityEvents: supportedEventDexes.has(dexId.toLowerCase()),
        lastSyncedAt: observedAt,
        rawPayload: (includedDex ?? {
          id: dexId,
          type: 'dex',
          attributes: { name: dexName },
        }) as unknown as Prisma.InputJsonValue,
      },
    });
  }
}
