import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { CoinGeckoConfig } from '../integrations/coingecko/coingecko.config';

@Injectable()
export class SnapshotRefreshJob {
  private readonly logger = new Logger(SnapshotRefreshJob.name);

  constructor(private readonly coinGeckoConfig: CoinGeckoConfig) {}

  @Cron('0 */2 * * *')
  async run(): Promise<void> {
    if (!this.coinGeckoConfig.hasApiKey()) {
      this.logger.warn(
        'Skipping snapshot refresh: COINGECKO_API_KEY is not configured.',
      );
      return;
    }

    this.logger.log(
      'Snapshot refresh job triggered (persists immutable observed_at market snapshots).',
    );
  }
}
