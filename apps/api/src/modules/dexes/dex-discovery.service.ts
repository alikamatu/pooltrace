import { Inject, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/database/prisma.service';
import { sanitizeErrorMessage } from '../../common/filters/http-exception.filter';
import {
  CoinGeckoApiError,
  CoinGeckoClient,
} from '../../integrations/coingecko/coingecko.client';
import { CoinGeckoConfig } from '../../integrations/coingecko/coingecko.config';
import { mapCoinGeckoDex } from '../../integrations/coingecko/mappers/coingecko.mappers';
import type { CoinGeckoDexResource } from '../../integrations/coingecko/types/coingecko.types';
import type { IngestionResultKind } from '../../common/utils/ingestion-outcome';
import { DexesService } from './dexes.service';

export interface DexDiscoveryResult {
  networkId: string;
  status: 'succeeded';
  resultKind: IngestionResultKind;
  totalDiscovered: number;
  upsertedCount: number;
  resolvedSupportedDexIds: string[];
  missingExpectedDexIds: string[];
  apiRequests: number;
  syncedAt: string;
}

@Injectable()
export class DexDiscoveryService {
  private readonly logger = new Logger(DexDiscoveryService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(CoinGeckoClient) private readonly coinGeckoClient: CoinGeckoClient,
    @Inject(CoinGeckoConfig) private readonly coinGeckoConfig: CoinGeckoConfig,
    @Inject(DexesService) private readonly dexesService: DexesService,
  ) {}

  /**
   * Resolves the authoritative LP-event-supported DEX IDs present in the live
   * registry response (PumpSwap and Meteora DAMM v2), preferring exact matches
   * against configured IDs and never guessing IDs that are absent from the API.
   */
  resolveEventSupportedDexIds(
    dexes: CoinGeckoDexResource[],
    expectedIds: string[] = this.coinGeckoConfig.getEventSupportedDexIds(),
  ): { resolved: string[]; missing: string[] } {
    const byIdLower = new Map<string, string>();
    for (const dex of dexes) {
      byIdLower.set(dex.id.trim().toLowerCase(), dex.id.trim());
    }

    const resolvedSet = new Set<string>();
    const missing: string[] = [];

    for (const expected of expectedIds) {
      const exact = byIdLower.get(expected.trim().toLowerCase());
      if (exact) {
        resolvedSet.add(exact);
      } else {
        missing.push(expected.trim());
      }
    }

    return {
      resolved: Array.from(resolvedSet).sort(),
      missing,
    };
  }

  /**
   * Stage A ingestion: fetches the full Solana DEX registry from CoinGecko,
   * validates supported LP-event DEX IDs, upserts all DEXs idempotently with
   * raw payloads, and records SyncState/SyncRun checkpoints.
   */
  async syncDexRegistry(
    networkId = this.coinGeckoConfig.networkId,
  ): Promise<DexDiscoveryResult> {
    if (!this.coinGeckoConfig.hasApiKey()) {
      throw new CoinGeckoApiError(
        'COINGECKO_API_KEY is not configured. Set a valid server-side API key in .env.',
        401,
        false,
      );
    }

    const resourceKey = `dex-registry:${networkId}`;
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

    try {
      const { dexes, apiRequests } =
        await this.coinGeckoClient.getAllSolanaDexes();
      const { resolved, missing } = this.resolveEventSupportedDexIds(dexes);

      if (missing.length > 0) {
        this.logger.warn(
          `Expected LP-event DEX IDs not found in ${networkId} registry: ${missing.join(', ')}`,
        );
      }

      const normalized = dexes.map((resource) =>
        mapCoinGeckoDex(resource, networkId, resolved),
      );
      const upsertedCount = await this.dexesService.upsertDexes(normalized);

      const finishedAt = new Date();
      const resultKind: IngestionResultKind =
        dexes.length > 0 ? 'populated' : 'empty';
      await this.prisma.$transaction([
        this.prisma.syncRun.update({
          where: { id: syncRun.id },
          data: {
            status: 'succeeded',
            resultKind,
            recordsWritten: upsertedCount,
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
        `Synced ${upsertedCount} DEX registry entries for ${networkId} (LP-event supported: ${resolved.join(', ') || 'none'}).`,
      );

      return {
        networkId,
        status: 'succeeded',
        resultKind,
        totalDiscovered: dexes.length,
        upsertedCount,
        resolvedSupportedDexIds: resolved,
        missingExpectedDexIds: missing,
        apiRequests,
        syncedAt: finishedAt.toISOString(),
      };
    } catch (error: unknown) {
      const errorCode =
        error instanceof CoinGeckoApiError
          ? `HTTP_${error.statusCode}`
          : 'SYNC_ERROR';
      const rawMessage =
        error instanceof Error ? error.message : 'Unknown DEX sync error';
      const sanitizedMessage = sanitizeErrorMessage(rawMessage);

      await this.prisma.$transaction([
        this.prisma.syncRun.update({
          where: { id: syncRun.id },
          data: {
            status: 'failed',
            resultKind: 'failed',
            endedAt: new Date(),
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
        `DEX registry sync failed for ${networkId}: ${sanitizedMessage}`,
      );
      throw error;
    }
  }

  /**
   * Returns persisted LP-event-supported DEX IDs from PostgreSQL.
   */
  async getSupportedEventDexIds(
    networkId = this.coinGeckoConfig.networkId,
  ): Promise<string[]> {
    const rows = await this.prisma.dex.findMany({
      where: {
        networkId,
        supportsLiquidityEvents: true,
      },
      select: { dexId: true },
      orderBy: { dexId: 'asc' },
    });

    return rows.map((row) => row.dexId);
  }
}
