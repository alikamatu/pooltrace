import { Module } from '@nestjs/common';
import { OhlcvController } from './ohlcv.controller';
import { OhlcvService } from './ohlcv.service';

@Module({
  controllers: [OhlcvController],
  providers: [OhlcvService],
  exports: [OhlcvService],
})
export class OhlcvModule {}
