import { Module } from '@nestjs/common';
import { DexesController } from './dexes.controller';
import { DexesService } from './dexes.service';

@Module({
  controllers: [DexesController],
  providers: [DexesService],
  exports: [DexesService],
})
export class DexesModule {}
