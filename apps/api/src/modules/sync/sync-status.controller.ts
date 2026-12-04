import { Controller, Get, Inject } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { SyncStatusResponse } from '@pooltrace/contracts';
import { SyncTrackingService } from './sync-tracking.service';

@ApiTags('health')
@Controller('health/sync')
export class SyncStatusController {
  constructor(
    @Inject(SyncTrackingService)
    private readonly syncTrackingService: SyncTrackingService,
  ) {}

  @Get()
  @ApiOperation({
    summary:
      'Get sanitized synchronization status, freshness ages, and recent job runs',
  })
  async getSyncStatus(): Promise<SyncStatusResponse> {
    return this.syncTrackingService.getSyncStatusSummary();
  }
}
