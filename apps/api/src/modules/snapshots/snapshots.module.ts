import { Module } from '@nestjs/common';
import { CoinGeckoModule } from '../../integrations/coingecko/coingecko.module';
import { PoolsModule } from '../pools/pools.module';
import { SnapshotSyncService } from './snapshot-sync.service';
import { SnapshotsController } from './snapshots.controller';
import { SnapshotsService } from './snapshots.service';

@Module({
  imports: [CoinGeckoModule, PoolsModule],
  controllers: [SnapshotsController],
  providers: [SnapshotsService, SnapshotSyncService],
  exports: [SnapshotsService, SnapshotSyncService],
})
export class SnapshotsModule {}
