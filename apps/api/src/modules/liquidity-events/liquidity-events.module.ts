import { Module } from '@nestjs/common';
import { CoinGeckoModule } from '../../integrations/coingecko/coingecko.module';
import { LiquidityEventSyncService } from './liquidity-event-sync.service';
import { LiquidityEventsController } from './liquidity-events.controller';
import { LiquidityEventsService } from './liquidity-events.service';

@Module({
  imports: [CoinGeckoModule],
  controllers: [LiquidityEventsController],
  providers: [LiquidityEventsService, LiquidityEventSyncService],
  exports: [LiquidityEventsService, LiquidityEventSyncService],
})
export class LiquidityEventsModule {}
