import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import {
  PoolListQuerySchema,
  type PoolDetailDto,
  type PoolListQuery,
  type PoolListResponse,
} from '@pooltrace/contracts';
import {
  PoolDetailQuerySchema,
  PoolPathParamsSchema,
  type PoolDetailQuery,
  type PoolPathParams,
} from '../../common/pipes/request-schemas';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PoolsService } from './pools.service';

@ApiTags('pools')
@Controller('pools')
export class PoolsController {
  constructor(
    @Inject(PoolsService) private readonly poolsService: PoolsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Search, filter, sort, and paginate discovered pools' })
  async listPools(
    @Query(new ZodValidationPipe(PoolListQuerySchema)) query: PoolListQuery,
  ): Promise<PoolListResponse> {
    return this.poolsService.listPools(query);
  }

  @Get(':network/:address')
  @ApiOperation({
    summary:
      'Get pool details, composition, historical counts, and latest observed snapshot (supports ?refresh=true for live CoinGecko fetch)',
  })
  @ApiQuery({
    name: 'refresh',
    required: false,
    type: Boolean,
    description:
      'When true, fetches live pool detail with token composition from CoinGecko, persists a new immutable snapshot, and returns the refreshed record.',
  })
  async getPoolDetail(
    @Param(new ZodValidationPipe(PoolPathParamsSchema)) params: PoolPathParams,
    @Query(new ZodValidationPipe(PoolDetailQuerySchema)) query: PoolDetailQuery,
  ): Promise<PoolDetailDto> {
    return this.poolsService.getPoolDetail(params.network, params.address, {
      refresh: query.refresh,
    });
  }
}
