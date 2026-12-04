import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PoolEventsResponse } from '@pooltrace/contracts';
import {
  PoolEventsQuerySchema,
  PoolPathParamsSchema,
  type PoolEventsQuery,
  type PoolPathParams,
} from '../../common/pipes/request-schemas';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { LiquidityEventsService } from './liquidity-events.service';

@ApiTags('liquidity-events')
@Controller('pools/:network/:address/events')
export class LiquidityEventsController {
  constructor(
    @Inject(LiquidityEventsService)
    private readonly liquidityEventsService: LiquidityEventsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Get persisted liquidity add/remove events for a pool' })
  async list(
    @Param(new ZodValidationPipe(PoolPathParamsSchema)) params: PoolPathParams,
    @Query(new ZodValidationPipe(PoolEventsQuerySchema)) query: PoolEventsQuery,
  ): Promise<PoolEventsResponse> {
    return this.liquidityEventsService.listPoolEvents(
      params.network,
      params.address,
      query.page,
      query.limit,
    );
  }
}
