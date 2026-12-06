import { Module } from '@nestjs/common';
import { CoinGeckoModule } from '../../integrations/coingecko/coingecko.module';
import { LiquidityEventSyncService } from './liquidity-event-sync.service';
import {
  GlobalLiquidityEventsController,
  LiquidityEventsController,
} from './liquidity-events.controller';
import { LiquidityEventsService } from './liquidity-events.service';

@Module({
  imports: [CoinGeckoModule],
  controllers: [LiquidityEventsController, GlobalLiquidityEventsController],
  providers: [LiquidityEventsService, LiquidityEventSyncService],
  exports: [LiquidityEventsService, LiquidityEventSyncService],
})
export class LiquidityEventsModule {}
