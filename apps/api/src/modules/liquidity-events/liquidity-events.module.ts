import { Module } from '@nestjs/common';
import { LiquidityEventsController } from './liquidity-events.controller';
import { LiquidityEventsService } from './liquidity-events.service';

@Module({
  controllers: [LiquidityEventsController],
  providers: [LiquidityEventsService],
  exports: [LiquidityEventsService],
})
export class LiquidityEventsModule {}
