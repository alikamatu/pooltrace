import { Module } from '@nestjs/common';
import { CoinGeckoModule } from '../../integrations/coingecko/coingecko.module';
import { DexesModule } from '../dexes/dexes.module';
import { TokensModule } from '../tokens/tokens.module';
import { PoolDetailSyncService } from './pool-detail-sync.service';
import { PoolDiscoveryService } from './pool-discovery.service';
import { PoolUpsertService } from './pool-upsert.service';
import { PoolsController } from './pools.controller';
import { PoolsService } from './pools.service';

@Module({
  imports: [CoinGeckoModule, DexesModule, TokensModule],
  controllers: [PoolsController],
  providers: [
    PoolsService,
    PoolUpsertService,
    PoolDiscoveryService,
    PoolDetailSyncService,
  ],
  exports: [
    PoolsService,
    PoolUpsertService,
    PoolDiscoveryService,
    PoolDetailSyncService,
  ],
})
export class PoolsModule {}
