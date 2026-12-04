import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { AnalyticsService } from '../modules/analytics/analytics.service';

@Injectable()
export class AnalyticsRefreshJob {
  private readonly logger = new Logger(AnalyticsRefreshJob.name);

  constructor(private readonly analyticsService: AnalyticsService) {}

  @Cron('15 */2 * * *')
  async run(): Promise<void> {
    const overview = await this.analyticsService.getOverview('solana');
    this.logger.log(
      `Analytics summary verified: trackedPools=${overview.trackedPools}, classifiable=${overview.classifiablePools}, active=${overview.activePools}.`,
    );
  }
}
