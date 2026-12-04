import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { CoinGeckoConfig } from '../integrations/coingecko/coingecko.config';
import { DexDiscoveryService } from '../modules/dexes/dex-discovery.service';

@Injectable()
export class DexSyncJob {
  private readonly logger = new Logger(DexSyncJob.name);

  constructor(
    @Inject(CoinGeckoConfig) private readonly coinGeckoConfig: CoinGeckoConfig,
    @Inject(DexDiscoveryService)
    private readonly dexDiscoveryService: DexDiscoveryService,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_1AM)
  async run(): Promise<void> {
    if (!this.coinGeckoConfig.hasApiKey()) {
      this.logger.warn('Skipping DEX sync: COINGECKO_API_KEY is not configured.');
      return;
    }

    try {
      await this.dexDiscoveryService.syncDexRegistry();
    } catch {
      // Failure is already persisted to sync_runs/sync_states and logged by DexDiscoveryService.
    }
  }
}
