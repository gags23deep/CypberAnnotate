import { Module } from '@nestjs/common';
import { GdprExportService } from './gdpr-export.service';
import { ComplianceController } from './compliance.controller';
import { FerpaGuard } from './ferpa.guard';
import { IncidentService } from './incident.service';

@Module({
  controllers: [ComplianceController],
  providers: [GdprExportService, FerpaGuard, IncidentService],
  exports: [GdprExportService, FerpaGuard, IncidentService],
})
export class ComplianceModule {}
