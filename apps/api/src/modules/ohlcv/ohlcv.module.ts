import { Module } from '@nestjs/common';
import { CoinGeckoModule } from '../../integrations/coingecko/coingecko.module';
import { OhlcvSyncService } from './ohlcv-sync.service';
import { OhlcvController } from './ohlcv.controller';
import { OhlcvService } from './ohlcv.service';

@Module({
  imports: [CoinGeckoModule],
  controllers: [OhlcvController],
  providers: [OhlcvService, OhlcvSyncService],
  exports: [OhlcvService, OhlcvSyncService],
})
export class OhlcvModule {}
