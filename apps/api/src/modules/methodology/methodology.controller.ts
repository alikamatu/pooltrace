import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { MethodologyResponse } from '@pooltrace/contracts';
import { MethodologyService } from './methodology.service';

@ApiTags('methodology')
@Controller('methodology')
export class MethodologyController {
  constructor(private readonly methodologyService: MethodologyService) {}

  @Get()
  @ApiOperation({
    summary: 'Get metric definitions, thresholds, coverage caveats, and attribution',
  })
  async getMethodology(): Promise<MethodologyResponse> {
    return this.methodologyService.getMethodology();
  }
}
