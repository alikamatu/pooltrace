import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  GlobalLiquidityEventsQuerySchema,
  type GlobalLiquidityEventsQuery,
  type GlobalLiquidityEventsResponse,
  type PoolEventsResponse,
} from '@pooltrace/contracts';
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

@ApiTags('liquidity-events')
@Controller('liquidity-events')
export class GlobalLiquidityEventsController {
  constructor(
    @Inject(LiquidityEventsService)
    private readonly liquidityEventsService: LiquidityEventsService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Global paginated liquidity add/remove event explorer across tracked pools',
  })
  async listAll(
    @Query(new ZodValidationPipe(GlobalLiquidityEventsQuerySchema))
    query: GlobalLiquidityEventsQuery,
  ): Promise<GlobalLiquidityEventsResponse> {
    return this.liquidityEventsService.listGlobalEvents(query);
  }
}
