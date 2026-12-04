import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PoolEventsResponse } from '@pooltrace/contracts';
import { LiquidityEventsService } from './liquidity-events.service';

@ApiTags('liquidity-events')
@Controller('pools/:network/:address/events')
export class LiquidityEventsController {
  constructor(
    private readonly liquidityEventsService: LiquidityEventsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Get persisted liquidity add/remove events for a pool' })
  async list(
    @Param('network') network: string,
    @Param('address') address: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ): Promise<PoolEventsResponse> {
    const parsedPage = page ? Number.parseInt(page, 10) : 1;
    const parsedLimit = limit ? Number.parseInt(limit, 10) : 50;
    return this.liquidityEventsService.listPoolEvents(
      network,
      address,
      Number.isFinite(parsedPage) ? parsedPage : 1,
      Number.isFinite(parsedLimit) ? parsedLimit : 50,
    );
  }
}
