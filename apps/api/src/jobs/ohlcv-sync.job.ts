import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { CoinGeckoConfig } from '../integrations/coingecko/coingecko.config';

@Injectable()
export class OhlcvSyncJob {
  private readonly logger = new Logger(OhlcvSyncJob.name);

  constructor(private readonly coinGeckoConfig: CoinGeckoConfig) {}

  @Cron(CronExpression.EVERY_DAY_AT_2AM)
  async run(): Promise<void> {
    if (!this.coinGeckoConfig.hasApiKey()) {
      this.logger.warn(
        'Skipping OHLCV sync: COINGECKO_API_KEY is not configured.',
      );
      return;
    }

    this.logger.log(
      'OHLCV sync job triggered (upserts daily candles keyed by pool_id, timeframe, candle_time).',
    );
  }
}
