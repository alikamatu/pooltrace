import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  PoolListQuerySchema,
  type PoolDetailDto,
  type PoolListQuery,
  type PoolListResponse,
} from '@pooltrace/contracts';
import {
  PoolPathParamsSchema,
  type PoolPathParams,
} from '../../common/pipes/request-schemas';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PoolsService } from './pools.service';

@ApiTags('pools')
@Controller('pools')
export class PoolsController {
  constructor(private readonly poolsService: PoolsService) {}

  @Get()
  @ApiOperation({ summary: 'Search, filter, sort, and paginate discovered pools' })
  async listPools(
    @Query(new ZodValidationPipe(PoolListQuerySchema)) query: PoolListQuery,
  ): Promise<PoolListResponse> {
    return this.poolsService.listPools(query);
  }

  @Get(':network/:address')
  @ApiOperation({ summary: 'Get pool details and latest observed market snapshot' })
  async getPoolDetail(
    @Param(new ZodValidationPipe(PoolPathParamsSchema)) params: PoolPathParams,
  ): Promise<PoolDetailDto> {
    return this.poolsService.getPoolDetail(params.network, params.address);
  }
}
