import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { DexListResponse } from '@pooltrace/contracts';
import { DexesService } from './dexes.service';

@ApiTags('dexes')
@Controller('dexes')
export class DexesController {
  constructor(private readonly dexesService: DexesService) {}

  @Get()
  @ApiOperation({ summary: 'List supported DEXs and data capabilities' })
  async list(@Query('network') network?: string): Promise<DexListResponse> {
    return this.dexesService.listDexes(network?.trim() || 'solana');
  }
}
