import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { CoinGeckoConfig } from '../integrations/coingecko/coingecko.config';

@Injectable()
export class PoolDiscoveryJob {
  private readonly logger = new Logger(PoolDiscoveryJob.name);

  constructor(private readonly coinGeckoConfig: CoinGeckoConfig) {}

  @Cron('*/15 * * * *')
  async run(): Promise<void> {
    if (!this.coinGeckoConfig.hasApiKey()) {
      this.logger.warn(
        'Skipping pool discovery: COINGECKO_API_KEY is not configured.',
      );
      return;
    }

    this.logger.log(
      'Pool discovery job triggered (validate live Megafilter params via scripts/validate-coingecko.ts before enabling full ingestion).',
    );
  }
}
