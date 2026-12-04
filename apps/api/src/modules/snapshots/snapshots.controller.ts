import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PoolSnapshotsResponse } from '@pooltrace/contracts';
import {
  PoolPathParamsSchema,
  PoolSnapshotsQuerySchema,
  type PoolPathParams,
  type PoolSnapshotsQuery,
} from '../../common/pipes/request-schemas';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { SnapshotsService } from './snapshots.service';

@ApiTags('snapshots')
@Controller('pools/:network/:address/snapshots')
export class SnapshotsController {
  constructor(private readonly snapshotsService: SnapshotsService) {}

  @Get()
  @ApiOperation({ summary: 'Get observed market snapshot history for a pool' })
  async list(
    @Param(new ZodValidationPipe(PoolPathParamsSchema)) params: PoolPathParams,
    @Query(new ZodValidationPipe(PoolSnapshotsQuerySchema))
    query: PoolSnapshotsQuery,
  ): Promise<PoolSnapshotsResponse> {
    return this.snapshotsService.listPoolSnapshots(
      params.network,
      params.address,
      query.limit,
    );
  }
}
