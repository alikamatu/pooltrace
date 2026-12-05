import { Inject, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { sanitizeErrorMessage } from '../../common/filters/http-exception.filter';
import {
  CoinGeckoApiError,
  CoinGeckoClient,
} from '../../integrations/coingecko/coingecko.client';
import { CoinGeckoConfig } from '../../integrations/coingecko/coingecko.config';
import { mapCoinGeckoPoolAndSnapshot } from '../../integrations/coingecko/mappers/coingecko.mappers';
import type { IngestionResultKind } from '../../common/utils/ingestion-outcome';
import { PoolUpsertService } from '../pools/pool-upsert.service';

export interface SnapshotRefreshOptions {
  networkId?: string;
  limitPools?: number;
}

export interface SingleSnapshotResult {
  networkId: string;
  poolAddress: string;
  poolId: string;
  snapshotId: string;
  observedAt: string;
  reserveUsd: string | null;
  volume24hUsd: string | null;
}

export interface SnapshotBatchResult {
  networkId: string;
  status: 'succeeded' | 'partial' | 'failed';
  resultKind: IngestionResultKind;
  poolsTargeted: number;
  snapshotsPersisted: number;
  failedCount: number;
  apiRequests: number;
  observedAt: string;
  failures: Array<{ poolAddress: string; error: string }>;
}

@Injectable()
export class SnapshotSyncService {
  private readonly logger = new Logger(SnapshotSyncService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CoinGeckoClient) private readonly coinGeckoClient: CoinGeckoClient,
    @Inject(CoinGeckoConfig) private readonly coinGeckoConfig: CoinGeckoConfig,
    @Inject(PoolUpsertService)
    private readonly poolUpsertService: PoolUpsertService,
  ) {}

  /**
   * Fetches current pool details (with token composition) from CoinGecko and
   * persists a new immutable PoolSnapshot row with observedAt = receipt time.
   */
  async refreshPoolSnapshot(
    networkId: string,
    poolAddress: string,
  ): Promise<SingleSnapshotResult> {
    if (!this.coinGeckoConfig.hasApiKey()) {
      throw new CoinGeckoApiError(
        'COINGECKO_API_KEY is not configured. Set a valid server-side API key in .env.',
        401,
        false,
      );
    }

    const response = await this.coinGeckoClient.getPoolDetail(
      poolAddress,
      networkId,
    );
    const observedAt = new Date();
    const bundle = mapCoinGeckoPoolAndSnapshot(
      response.data,
      response.included ?? [],
      networkId,
      observedAt,
    );

    const saved = await this.poolUpsertService.upsertPoolBundle(bundle);

    return {
      networkId,
      poolAddress: bundle.pool.address,
      poolId: saved.poolId,
      snapshotId: saved.snapshotId,
      observedAt: observedAt.toISOString(),
      reserveUsd: bundle.snapshot.reserveUsd,
      volume24hUsd: bundle.snapshot.volume24hUsd,
    };
  }

  /**
   * Stage C ingestion: refreshes current market snapshots for monitored pools
   * prioritized by staleness (oldest lastSeenAt first), preserving all prior
   * snapshot rows and recording SyncState/SyncRun checkpoints.
   */
  async refreshMonitoredPools(
    options: SnapshotRefreshOptions = {},
  ): Promise<SnapshotBatchResult> {
    if (!this.coinGeckoConfig.hasApiKey()) {
      throw new CoinGeckoApiError(
        'COINGECKO_API_KEY is not configured. Set a valid server-side API key in .env.',
        401,
        false,
      );
    }

    const networkId = options.networkId ?? this.coinGeckoConfig.networkId;
    const limitPools = Math.min(Math.max(1, options.limitPools ?? 25), 200);
    const resourceKey = `snapshot-refresh:${networkId}`;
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

    const pools = await this.prisma.pool.findMany({
      where: { networkId },
      select: { address: true },
      orderBy: { lastSeenAt: 'asc' },
      take: limitPools,
    });

    let snapshotsPersisted = 0;
    let apiRequests = 0;
    const failures: Array<{ poolAddress: string; error: string }> = [];

    for (const pool of pools) {
      apiRequests += 1;
      try {
        await this.refreshPoolSnapshot(networkId, pool.address);
        snapshotsPersisted += 1;
      } catch (error: unknown) {
        const sanitized = sanitizeErrorMessage(
          error instanceof Error ? error.message : 'Unknown snapshot error',
        );
        failures.push({ poolAddress: pool.address, error: sanitized });
        this.logger.warn(
          `Snapshot refresh failed for ${pool.address}: ${sanitized}`,
        );
      }
    }

    const finishedAt = new Date();
    const status: 'succeeded' | 'partial' | 'failed' =
      failures.length === 0
        ? 'succeeded'
        : snapshotsPersisted > 0
          ? 'partial'
          : 'failed';

    const firstFailure = failures[0]?.error ?? null;
    const resultKind: IngestionResultKind =
      status !== 'succeeded'
        ? status
        : pools.length === 0
          ? 'empty'
          : 'populated';

    await this.prisma.$transaction([
      this.prisma.syncRun.update({
        where: { id: syncRun.id },
        data: {
          status,
          resultKind,
          recordsWritten: snapshotsPersisted,
          endedAt: finishedAt,
          apiRequests,
          errorCode: failures.length > 0 ? 'SNAPSHOT_ERRORS' : null,
          errorMessage: firstFailure,
        },
      }),
      this.prisma.syncState.update({
        where: { id: state.id },
        data: {
          lastSuccessfulAt: status === 'succeeded' ? finishedAt : undefined,
          lastErrorCode: failures.length > 0 ? 'SNAPSHOT_ERRORS' : null,
          lastErrorMessage: firstFailure,
        },
      }),
    ]);

    this.logger.log(
      `Snapshot refresh ${status} on ${networkId}: persisted=${snapshotsPersisted}/${pools.length}, failed=${failures.length}.`,
    );

    return {
      networkId,
      status,
      resultKind,
      poolsTargeted: pools.length,
      snapshotsPersisted,
      failedCount: failures.length,
      apiRequests,
      observedAt: finishedAt.toISOString(),
      failures,
    };
  }
}
