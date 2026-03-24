import { Controller, Get, Post, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RetentionService } from './retention.service';

@ApiTags('admin')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('api/v1/admin/retention')
export class RetentionController {
  constructor(private readonly retentionService: RetentionService) {}

  @Get('policies')
  @Roles('super_admin')
  @ApiOperation({ summary: 'Get data retention policies' })
  async getPolicies() {
    return this.retentionService.getPolicies();
  }

  @Get('report')
  @Roles('super_admin')
  @ApiOperation({ summary: 'Get retention compliance report' })
  async getReport() {
    return this.retentionService.getRetentionReport();
  }

  @Post('cleanup')
  @Roles('super_admin')
  @ApiOperation({ summary: 'Trigger manual retention cleanup' })
  async triggerCleanup() {
    return this.retentionService.runCleanup();
  }
}
