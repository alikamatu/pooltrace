import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PoolOhlcvResponse } from '@pooltrace/contracts';
import {
  PoolOhlcvQuerySchema,
  PoolPathParamsSchema,
  type PoolOhlcvQuery,
  type PoolPathParams,
} from '../../common/pipes/request-schemas';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { OhlcvService } from './ohlcv.service';

@ApiTags('ohlcv')
@Controller('pools/:network/:address/ohlcv')
export class OhlcvController {
  constructor(private readonly ohlcvService: OhlcvService) {}

  @Get()
  @ApiOperation({ summary: 'Get persisted OHLCV candles for a pool' })
  async getOhlcv(
    @Param(new ZodValidationPipe(PoolPathParamsSchema)) params: PoolPathParams,
    @Query(new ZodValidationPipe(PoolOhlcvQuerySchema)) query: PoolOhlcvQuery,
  ): Promise<PoolOhlcvResponse> {
    return this.ohlcvService.getPoolOhlcv(
      params.network,
      params.address,
      query.timeframe,
      query.limit,
    );
  }
}
