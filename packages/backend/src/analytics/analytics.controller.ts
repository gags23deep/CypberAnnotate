import {
  Controller,
  Get,
  Param,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser, AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { AnalyticsService } from './analytics.service';
import { AdminAnalyticsService } from './admin-analytics.service';

/**
 * Analytics endpoints — PRD Sections 7.1, 7.2, 7.3, 13.2.
 *
 * GET /api/v1/courses/:courseId/analytics
 * GET /api/v1/assignments/:id/analytics
 * GET /api/v1/admin/analytics
 */
@ApiTags('analytics')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('api/v1')
export class AnalyticsController {
  constructor(
    private readonly analyticsService: AnalyticsService,
    private readonly adminAnalyticsService: AdminAnalyticsService,
  ) {}

  // ── Instructor analytics (PRD 7.1) ──────────────────────────────────────

  @Get('courses/:courseId/analytics')
  @Roles('instructor', 'ta')
  @ApiOperation({ summary: 'Course-level analytics (instructor/TA)' })
  async getCourseAnalytics(
    @Param('courseId') courseId: string,
    @Query('assignmentId') assignmentId?: string,
    @Query('groupId') groupId?: string,
    @Query('studentId') studentId?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    const [studentMetrics, timeline] = await Promise.all([
      this.analyticsService.getStudentMetrics(courseId, assignmentId, groupId, studentId),
      this.analyticsService.getParticipationTimeline(
        courseId,
        assignmentId,
        startDate ? new Date(startDate) : undefined,
        endDate ? new Date(endDate) : undefined,
      ),
    ]);

    return { studentMetrics, timeline };
  }

  @Get('assignments/:id/analytics')
  @Roles('instructor', 'ta')
  @ApiOperation({ summary: 'Assignment-level analytics (instructor/TA)' })
  async getAssignmentAnalytics(@Param('id') assignmentId: string) {
    // Fetch assignment to get courseId and documentId
    const assignment = await this.analyticsService['prisma'].assignment.findUnique({
      where: { id: assignmentId },
      select: { courseId: true, documentId: true },
    });

    if (!assignment) return { error: 'Assignment not found' };

    const [studentMetrics, heatmap, timeline] = await Promise.all([
      this.analyticsService.getStudentMetrics(assignment.courseId, assignmentId),
      this.analyticsService.getHeatmapData(assignment.documentId, assignmentId),
      this.analyticsService.getParticipationTimeline(assignment.courseId, assignmentId),
    ]);

    return { studentMetrics, heatmap, timeline };
  }

  @Get('courses/:courseId/analytics/heatmap/:documentId')
  @Roles('instructor', 'ta')
  @ApiOperation({ summary: 'Annotation heatmap for a document' })
  async getHeatmap(
    @Param('documentId') documentId: string,
    @Query('assignmentId') assignmentId?: string,
  ) {
    return this.analyticsService.getHeatmapData(documentId, assignmentId);
  }

  @Get('courses/:courseId/analytics/export')
  @Roles('instructor')
  @ApiOperation({ summary: 'Export analytics as CSV (PRD 7.1)' })
  async exportCsv(
    @Param('courseId') courseId: string,
    @Query('assignmentId') assignmentId: string | undefined,
    @Res() res: Response,
  ) {
    const csv = await this.analyticsService.exportCsv(courseId, assignmentId);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="analytics.csv"');
    res.send(csv);
  }

  @Get('courses/:courseId/analytics/export-pdf')
  @Roles('instructor')
  @ApiOperation({ summary: 'Export analytics as PDF-ready HTML (PRD 7.1)' })
  async exportPdf(
    @Param('courseId') courseId: string,
    @Query('assignmentId') assignmentId: string | undefined,
    @Res() res: Response,
  ) {
    const html = await this.analyticsService.exportPdf(courseId, assignmentId);
    res.setHeader('Content-Type', 'text/html');
    res.setHeader('Content-Disposition', 'attachment; filename="analytics-report.html"');
    res.send(html);
  }

  // ── Student analytics (PRD 7.3) ─────────────────────────────────────────

  @Get('students/me/analytics')
  @ApiOperation({ summary: 'Personal annotation history' })
  async getMyHistory(@CurrentUser() user: AuthenticatedUser) {
    return this.analyticsService.getStudentHistory(user.id);
  }

  @Get('students/me/comparison')
  @ApiOperation({ summary: 'Anonymized peer comparison (PRD 7.3)' })
  async getPeerComparison(
    @CurrentUser() user: AuthenticatedUser,
    @Query('courseId') courseId: string,
    @Query('assignmentId') assignmentId?: string,
  ) {
    return this.analyticsService.getPeerComparison(user.id, courseId, assignmentId);
  }

  // ── Admin analytics (PRD 7.2) ───────────────────────────────────────────

  @Get('admin/analytics')
  @Roles('super_admin')
  @ApiOperation({ summary: 'Institution-wide analytics (admin only)' })
  async getAdminAnalytics(
    @Query('campus') campus?: string,
    @Query('department') department?: string,
  ) {
    const [metrics, campusBreakdown, departments, recentActivity] = await Promise.all([
      this.adminAnalyticsService.getInstitutionMetrics(),
      this.adminAnalyticsService.getCampusBreakdown(),
      this.adminAnalyticsService.getDepartmentBreakdown(campus),
      this.adminAnalyticsService.getRecentActivity(),
    ]);

    return { metrics, campusBreakdown, departments, recentActivity };
  }
}
