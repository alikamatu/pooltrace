import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { CoinGeckoConfig } from '../integrations/coingecko/coingecko.config';
import { SnapshotSyncService } from '../modules/snapshots/snapshot-sync.service';

@Injectable()
export class SnapshotRefreshJob {
  private readonly logger = new Logger(SnapshotRefreshJob.name);

  constructor(
    @Inject(CoinGeckoConfig) private readonly coinGeckoConfig: CoinGeckoConfig,
    @Inject(SnapshotSyncService)
    private readonly snapshotSyncService: SnapshotSyncService,
  ) {}

  @Cron('0 */2 * * *')
  async run(): Promise<void> {
    if (!this.coinGeckoConfig.hasApiKey()) {
      this.logger.warn(
        'Skipping snapshot refresh: COINGECKO_API_KEY is not configured.',
      );
      return;
    }

    await this.snapshotSyncService.refreshMonitoredPools({ limitPools: 50 });
  }
}
