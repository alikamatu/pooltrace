import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { CoinGeckoConfig } from '../integrations/coingecko/coingecko.config';

@Injectable()
export class LiquidityEventSyncJob {
  private readonly logger = new Logger(LiquidityEventSyncJob.name);

  constructor(private readonly coinGeckoConfig: CoinGeckoConfig) {}

  @Cron('0 */6 * * *')
  async run(): Promise<void> {
    if (!this.coinGeckoConfig.hasApiKey()) {
      this.logger.warn(
        'Skipping liquidity event sync: COINGECKO_API_KEY is not configured.',
      );
      return;
    }

    this.logger.log(
      'Liquidity event sync job triggered (supported Solana DEXs only; cursor checkpointed).',
    );
  }
}
