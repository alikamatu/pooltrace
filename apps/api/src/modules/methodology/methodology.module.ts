import { Module } from '@nestjs/common';
import { DexesModule } from '../dexes/dexes.module';
import { PoolsModule } from '../pools/pools.module';
import { MethodologyController } from './methodology.controller';
import { MethodologyService } from './methodology.service';

@Module({
  imports: [DexesModule, PoolsModule],
  controllers: [MethodologyController],
  providers: [MethodologyService],
  exports: [MethodologyService],
})
export class MethodologyModule {}
