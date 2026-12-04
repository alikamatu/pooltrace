import { Module } from '@nestjs/common';
import { CoinGeckoModule } from '../../integrations/coingecko/coingecko.module';
import { DexDiscoveryService } from './dex-discovery.service';
import { DexesController } from './dexes.controller';
import { DexesService } from './dexes.service';

@Module({
  imports: [CoinGeckoModule],
  controllers: [DexesController],
  providers: [DexesService, DexDiscoveryService],
  exports: [DexesService, DexDiscoveryService],
})
export class DexesModule {}
