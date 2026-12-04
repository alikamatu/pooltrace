import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { PoolSnapshotsResponse } from '@pooltrace/contracts';
import { SnapshotsService } from './snapshots.service';

@ApiTags('snapshots')
@Controller('pools/:network/:address/snapshots')
export class SnapshotsController {
  constructor(private readonly snapshotsService: SnapshotsService) {}

  @Get()
  @ApiOperation({ summary: 'Get observed market snapshot history for a pool' })
  async list(
    @Param('network') network: string,
    @Param('address') address: string,
    @Query('limit') limit?: string,
  ): Promise<PoolSnapshotsResponse> {
    const parsedLimit = limit ? Number.parseInt(limit, 10) : 100;
    return this.snapshotsService.listPoolSnapshots(
      network,
      address,
      Number.isFinite(parsedLimit) ? parsedLimit : 100,
    );
  }
}
