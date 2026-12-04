import { Global, Module } from '@nestjs/common';
import { SyncStatusController } from './sync-status.controller';
import { SyncTrackingService } from './sync-tracking.service';

@Global()
@Module({
  controllers: [SyncStatusController],
  providers: [SyncTrackingService],
  exports: [SyncTrackingService],
})
export class SyncModule {}
