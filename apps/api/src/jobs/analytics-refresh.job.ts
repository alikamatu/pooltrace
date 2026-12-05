import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { OverviewService } from '../modules/analytics/services/overview.service';
import { SyncTrackingService } from '../modules/sync/sync-tracking.service';

@Injectable()
export class AnalyticsRefreshJob {
  private readonly logger = new Logger(AnalyticsRefreshJob.name);

  constructor(
    @Inject(OverviewService)
    private readonly overviewService: OverviewService,
    @Inject(SyncTrackingService)
    private readonly syncTrackingService: SyncTrackingService,
  ) {}

  @Cron('15 */2 * * *')
  async run(): Promise<void> {
    const handle = await this.syncTrackingService.startRun(
      'analytics-refresh:solana',
    );

    try {
      const overview = await this.overviewService.getOverview({ network: 'solana' });
      await this.syncTrackingService.finishRun(handle, {
        status: 'succeeded',
        resultKind: overview.trackedPools > 0 ? 'populated' : 'empty',
        apiRequests: 0,
        metrics: {
          trackedPools: overview.trackedPools,
          classifiablePools: overview.classifiablePools,
          activePools: overview.activePools,
        },
      });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Unknown analytics error';
      await this.syncTrackingService.finishRun(handle, {
        status: 'failed',
        apiRequests: 0,
        errorCode: 'ANALYTICS_ERROR',
        errorMessage: message,
      });
      this.logger.error(`Analytics refresh failed: ${message}`);
    }
  }
}
