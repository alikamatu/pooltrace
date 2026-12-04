import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  OhlcvTimeframeSchema,
  type PoolOhlcvResponse,
} from '@pooltrace/contracts';
import { OhlcvService } from './ohlcv.service';

@ApiTags('ohlcv')
@Controller('pools/:network/:address/ohlcv')
export class OhlcvController {
  constructor(private readonly ohlcvService: OhlcvService) {}

  @Get()
  @ApiOperation({ summary: 'Get persisted OHLCV candles for a pool' })
  async getOhlcv(
    @Param('network') network: string,
    @Param('address') address: string,
    @Query('timeframe') timeframe?: string,
    @Query('limit') limit?: string,
  ): Promise<PoolOhlcvResponse> {
    const parsedTimeframe = OhlcvTimeframeSchema.safeParse(timeframe ?? 'day');
    const safeTimeframe = parsedTimeframe.success ? parsedTimeframe.data : 'day';
    const parsedLimit = limit ? Number.parseInt(limit, 10) : 365;
    return this.ohlcvService.getPoolOhlcv(
      network,
      address,
      safeTimeframe,
      Number.isFinite(parsedLimit) ? parsedLimit : 365,
    );
  }
}
