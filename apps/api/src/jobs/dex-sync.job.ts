import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../common/database/prisma.service';
import { CoinGeckoClient } from '../integrations/coingecko/coingecko.client';
import { CoinGeckoConfig } from '../integrations/coingecko/coingecko.config';
import { mapCoinGeckoDex } from '../integrations/coingecko/mappers/coingecko.mappers';
import { DexesService } from '../modules/dexes/dexes.service';

@Injectable()
export class DexSyncJob {
  private readonly logger = new Logger(DexSyncJob.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly coinGeckoClient: CoinGeckoClient,
    private readonly coinGeckoConfig: CoinGeckoConfig,
    private readonly dexesService: DexesService,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_1AM)
  async run(): Promise<void> {
    if (!this.coinGeckoConfig.hasApiKey()) {
      this.logger.warn('Skipping DEX sync: COINGECKO_API_KEY is not configured.');
      return;
    }

    const resourceKey = `dex-registry:${this.coinGeckoConfig.networkId}`;
    const state = await this.prisma.syncState.upsert({
      where: { resourceKey },
      update: { lastAttemptedAt: new Date() },
      create: { resourceKey, lastAttemptedAt: new Date() },
    });

    const syncRun = await this.prisma.syncRun.create({
      data: { syncStateId: state.id, status: 'running' },
    });

    try {
      const { dexes, apiRequests } =
        await this.coinGeckoClient.getAllSolanaDexes();
      const supportedDexIds = this.coinGeckoConfig.getEventSupportedDexIds();
      const normalized = dexes.map((resource) =>
        mapCoinGeckoDex(
          resource,
          this.coinGeckoConfig.networkId,
          supportedDexIds,
        ),
      );
      const count = await this.dexesService.upsertDexes(normalized);

      const finishedAt = new Date();
      await this.prisma.$transaction([
        this.prisma.syncRun.update({
          where: { id: syncRun.id },
          data: { status: 'succeeded', endedAt: finishedAt, apiRequests },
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

      this.logger.log(`Synced ${count} Solana DEX registry entries.`);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      await this.prisma.$transaction([
        this.prisma.syncRun.update({
          where: { id: syncRun.id },
          data: { status: 'failed', endedAt: new Date(), errorMessage: message },
        }),
        this.prisma.syncState.update({
          where: { id: state.id },
          data: { lastErrorMessage: message },
        }),
      ]);
      this.logger.error(`DEX registry sync failed: ${message}`);
    }
  }
}
