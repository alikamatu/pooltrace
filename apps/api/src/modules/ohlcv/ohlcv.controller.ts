import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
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
  constructor(
    @Inject(OhlcvService) private readonly ohlcvService: OhlcvService,
  ) {}

  @Get()
  @ApiOperation({
    summary:
      'Get persisted OHLCV candles for a pool (defaults to daily candles; supports ?refresh=true for live CoinGecko fetch)',
  })
  @ApiQuery({
    name: 'refresh',
    required: false,
    type: Boolean,
    description:
      'When true, fetches fresh OHLCV candles from CoinGecko, persists them to PostgreSQL, and returns the updated series.',
  })
  async getOhlcv(
    @Param(new ZodValidationPipe(PoolPathParamsSchema)) params: PoolPathParams,
    @Query(new ZodValidationPipe(PoolOhlcvQuerySchema)) query: PoolOhlcvQuery,
  ): Promise<PoolOhlcvResponse> {
    return this.ohlcvService.getPoolOhlcv(
      params.network,
      params.address,
      query.timeframe,
      query.limit,
      { refresh: query.refresh },
    );
  }
}
