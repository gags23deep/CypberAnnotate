import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Query,
  UseGuards,
  Req,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser, AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { GdprExportService } from './gdpr-export.service';

/**
 * Compliance endpoints — GDPR data export and erasure.
 *
 * PRD 10.2, 16.2
 */
@ApiTags('compliance')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('api/v1/compliance')
export class ComplianceController {
  constructor(private readonly gdprExportService: GdprExportService) {}

  /**
   * Export personal data (GDPR Article 20 — data portability).
   * Users can export their own data; admins can export any user's data.
   */
  @Get('export/user/:userId')
  @ApiOperation({ summary: 'Export user data (GDPR data portability)' })
  async exportUserData(
    @Param('userId') userId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    // Students can only export their own data
    if (user.role === 'student' && userId !== user.id) {
      throw new Error('Students can only export their own data');
    }

    return this.gdprExportService.exportUserData(userId, user.id, req.ip);
  }

  /**
   * Export own data — convenience endpoint.
   */
  @Get('export/me')
  @ApiOperation({ summary: 'Export your own data' })
  async exportMyData(
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.gdprExportService.exportUserData(user.id, user.id, req.ip);
  }

  /**
   * Right to erasure (GDPR Article 17).
   * Only super_admin can execute erasure.
   */
  @Delete('erasure/user/:userId')
  @Roles('super_admin')
  @ApiOperation({ summary: 'Erase user data (GDPR right to erasure, admin only)' })
  async eraseUserData(
    @Param('userId') userId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.gdprExportService.eraseUserData(userId, user.id, req.ip);
  }

  /**
   * Institutional bulk export (PRD 16.2).
   * Super admin only.
   */
  @Get('export/institution/:institutionId')
  @Roles('super_admin')
  @ApiOperation({ summary: 'Export institutional data (admin only)' })
  async exportInstitutionalData(
    @Param('institutionId') institutionId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.gdprExportService.exportInstitutionalData(
      institutionId,
      user.id,
      req.ip,
    );
  }
}
