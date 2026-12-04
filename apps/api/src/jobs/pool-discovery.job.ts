import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { CoinGeckoConfig } from '../integrations/coingecko/coingecko.config';
import { PoolDiscoveryService } from '../modules/pools/pool-discovery.service';

@Injectable()
export class PoolDiscoveryJob {
  private readonly logger = new Logger(PoolDiscoveryJob.name);

  constructor(
    @Inject(CoinGeckoConfig) private readonly coinGeckoConfig: CoinGeckoConfig,
    @Inject(PoolDiscoveryService)
    private readonly poolDiscoveryService: PoolDiscoveryService,
  ) {}

  @Cron('*/15 * * * *')
  async run(): Promise<void> {
    if (!this.coinGeckoConfig.hasApiKey()) {
      this.logger.warn(
        'Skipping pool discovery: COINGECKO_API_KEY is not configured.',
      );
      return;
    }

    try {
      await this.poolDiscoveryService.discoverPools({ maxPages: 3 });
    } catch {
      // Failure is already persisted to sync_runs/sync_states and logged by PoolDiscoveryService.
    }
  }
}
