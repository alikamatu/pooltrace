import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { CoinGeckoConfig } from '../integrations/coingecko/coingecko.config';
import { OhlcvSyncService } from '../modules/ohlcv/ohlcv-sync.service';

@Injectable()
export class OhlcvSyncJob {
  private readonly logger = new Logger(OhlcvSyncJob.name);

  constructor(
    @Inject(CoinGeckoConfig) private readonly coinGeckoConfig: CoinGeckoConfig,
    @Inject(OhlcvSyncService)
    private readonly ohlcvSyncService: OhlcvSyncService,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_2AM)
  async run(): Promise<void> {
    if (!this.coinGeckoConfig.hasApiKey()) {
      this.logger.warn(
        'Skipping OHLCV sync: COINGECKO_API_KEY is not configured.',
      );
      return;
    }

    const results = await this.ohlcvSyncService.syncRecentPools(20, {
      timeframe: 'day',
    });
    const totalCandles = results.reduce((sum, r) => sum + r.candlesUpserted, 0);
    this.logger.log(
      `OHLCV sync processed ${results.length} pool(s), upserted ${totalCandles} candle(s).`,
    );
  }
}
