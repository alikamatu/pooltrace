import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { CoinGeckoConfig } from '../integrations/coingecko/coingecko.config';
import { LiquidityEventSyncService } from '../modules/liquidity-events/liquidity-event-sync.service';

@Injectable()
export class LiquidityEventSyncJob {
  private readonly logger = new Logger(LiquidityEventSyncJob.name);

  constructor(
    @Inject(CoinGeckoConfig) private readonly coinGeckoConfig: CoinGeckoConfig,
    @Inject(LiquidityEventSyncService)
    private readonly liquidityEventSyncService: LiquidityEventSyncService,
  ) {}

  @Cron('0 */6 * * *')
  async run(): Promise<void> {
    if (!this.coinGeckoConfig.hasApiKey()) {
      this.logger.warn(
        'Skipping liquidity event sync: COINGECKO_API_KEY is not configured.',
      );
      return;
    }

    const results = await this.liquidityEventSyncService.syncSupportedPools(20);
    const totalEvents = results.reduce((sum, r) => sum + r.eventsPersisted, 0);
    this.logger.log(
      `Liquidity event sync processed ${results.length} pool(s), persisted ${totalEvents} event(s).`,
    );
  }
}
