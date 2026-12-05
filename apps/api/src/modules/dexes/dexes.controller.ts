import { Controller, Get, Inject, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { DexListResponse } from '@pooltrace/contracts';
import {
  NetworkQuerySchema,
  type NetworkQuery,
} from '../../common/pipes/request-schemas';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { DexesService } from './dexes.service';

@ApiTags('dexes')
@Controller('dexes')
export class DexesController {
  constructor(@Inject(DexesService) private readonly dexesService: DexesService) {}

  @Get()
  @ApiOperation({ summary: 'List supported DEXs and data capabilities' })
  async list(
    @Query(new ZodValidationPipe(NetworkQuerySchema)) query: NetworkQuery,
  ): Promise<DexListResponse> {
    return this.dexesService.listDexes(query.network);
  }
}
