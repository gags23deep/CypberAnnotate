import { Controller, Post, Get, Param, Body, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser, AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { AiService } from './ai.service';

/**
 * AI endpoints — PRD Section 8, 13.2.
 *
 * POST /api/v1/annotations/:id/ai-feedback   — AI coaching
 * POST /api/v1/assignments/:id/ai-score      — AI auto-scoring
 * GET  /api/v1/documents/:docId/confusion-report — Confusion report
 */
@ApiTags('ai')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('api/v1')
export class AiController {
  constructor(private readonly aiService: AiService) {}

  // PRD 8.1 — AI Coaching for Students
  @Post('annotations/:id/ai-feedback')
  @ApiOperation({ summary: 'Get AI coaching feedback on an annotation (PRD 8.1)' })
  async getAiFeedback(
    @Param('id') annotationId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.aiService.getCoachingFeedback(annotationId, user.id);
  }

  // PRD 8.2 — AI Auto-Scoring for Instructors
  @Post('assignments/:id/ai-score')
  @Roles('instructor')
  @ApiOperation({ summary: 'AI auto-score an assignment (PRD 8.2, instructor only)' })
  async aiAutoScore(
    @Param('id') assignmentId: string,
    @Body()
    body: {
      rubric: {
        quantity: { weight: number; minAnnotations: number };
        quality: { weight: number; minAvgWordCount: number };
        timeliness: { weight: number };
        peerInteraction: { weight: number; minReplies: number };
      };
    },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.aiService.autoScore(assignmentId, body.rubric, user.id);
  }

  // PRD 8.2 — Confusion Report
  @Get('documents/:docId/confusion-report')
  @Roles('instructor', 'ta')
  @ApiOperation({ summary: 'AI confusion report for a document (PRD 8.2)' })
  async getConfusionReport(
    @Param('docId') documentId: string,
    @Query('assignmentId') assignmentId?: string,
  ) {
    return this.aiService.getConfusionReport(documentId, assignmentId);
  }
}
