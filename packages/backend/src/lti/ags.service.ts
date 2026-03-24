import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { LtiService } from './lti.service';

/**
 * Assignment and Grade Services (AGS).
 *
 * PRD Section 4.1.2:
 *  - Auto-sync grades to Canvas gradebook — REQUIRED
 *  - Support Score and Result endpoints
 *  - Push grades on annotation completion, manual instructor action, or AI auto-scoring
 *  - Support Canvas SpeedGrader integration
 *  - NO manual resync required
 */
@Injectable()
export class AgsService {
  private readonly logger = new Logger(AgsService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly ltiService: LtiService,
  ) {}

  /**
   * Sync all grades for an assignment to Canvas via AGS.
   *
   * Pushes each student's score to the Canvas gradebook using the
   * LTI AGS Score endpoint.
   *
   * @param assignmentId Internal CyberAnnotate assignment UUID
   */
  async syncGrades(assignmentId: string): Promise<{
    synced: number;
    failed: number;
  }> {
    const assignment = await this.prisma.assignment.findUnique({
      where: { id: assignmentId },
      include: {
        course: true,
        grades: {
          include: { student: true },
        },
      },
    });

    if (!assignment) {
      throw new Error(`Assignment not found: ${assignmentId}`);
    }

    if (!assignment.canvasAssignmentId) {
      throw new Error(
        `Assignment ${assignmentId} has no Canvas assignment ID — cannot sync grades`,
      );
    }

    const platformUrl = this.config.get<string>('LTI_PLATFORM_URL');
    const clientId = this.config.get<string>('LTI_CLIENT_ID');

    if (!platformUrl || !clientId) {
      throw new Error('LTI platform not configured');
    }

    // Get access token with AGS scopes
    const accessToken = await this.ltiService.getPlatformAccessToken(
      platformUrl,
      clientId,
      [
        'https://purl.imsglobal.org/spec/lti-ags/scope/lineitem',
        'https://purl.imsglobal.org/spec/lti-ags/scope/score',
      ],
    );

    // Resolve the line item URL for this assignment
    const lineItemUrl = await this.resolveLineItemUrl(
      platformUrl,
      assignment.course.canvasCourseId,
      assignment.canvasAssignmentId,
      accessToken,
    );

    if (!lineItemUrl) {
      throw new Error(
        `Could not resolve Canvas line item for assignment ${assignment.canvasAssignmentId}`,
      );
    }

    let synced = 0;
    let failed = 0;

    for (const grade of assignment.grades) {
      try {
        await this.pushScore(
          lineItemUrl,
          accessToken,
          grade.student.canvasUserId,
          Number(grade.score || 0),
          Number(assignment.pointsPossible || 100),
          grade.feedback || undefined,
        );

        // Mark as synced in our DB
        await this.prisma.grade.update({
          where: { id: grade.id },
          data: {
            canvasSynced: true,
            canvasSyncedAt: new Date(),
          },
        });

        synced++;
      } catch (err) {
        this.logger.error(
          `Failed to sync grade for student ${grade.student.canvasUserId}`,
          err,
        );
        failed++;
      }
    }

    this.logger.log(
      `Grade sync complete for assignment ${assignmentId}: ${synced} synced, ${failed} failed`,
    );

    return { synced, failed };
  }

  /**
   * Push a single score to Canvas via the AGS Score endpoint.
   *
   * POST {lineItemUrl}/scores
   * Content-Type: application/vnd.ims.lis.v1.score+json
   */
  private async pushScore(
    lineItemUrl: string,
    accessToken: string,
    canvasUserId: string,
    score: number,
    maxScore: number,
    comment?: string,
  ): Promise<void> {
    const scoreUrl = `${lineItemUrl}/scores`;

    const payload: any = {
      userId: canvasUserId,
      scoreGiven: score,
      scoreMaximum: maxScore,
      activityProgress: 'Completed',
      gradingProgress: 'FullyGraded',
      timestamp: new Date().toISOString(),
    };

    if (comment) {
      payload.comment = comment;
    }

    const response = await fetch(scoreUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/vnd.ims.lis.v1.score+json',
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(
        `AGS score push failed: ${response.status} ${response.statusText} — ${errorBody}`,
      );
    }
  }

  /**
   * Push a single student grade to Canvas.
   * Called after annotation completion or instructor grading action.
   * PRD 4.1.2: "NO manual resync required"
   */
  async pushSingleGrade(gradeId: string): Promise<void> {
    const grade = await this.prisma.grade.findUnique({
      where: { id: gradeId },
      include: {
        student: true,
        assignment: {
          include: { course: true },
        },
      },
    });

    if (!grade || !grade.assignment.canvasAssignmentId) {
      this.logger.warn(`Cannot push grade ${gradeId} — missing data`);
      return;
    }

    const platformUrl = this.config.get<string>('LTI_PLATFORM_URL');
    const clientId = this.config.get<string>('LTI_CLIENT_ID');

    if (!platformUrl || !clientId) return;

    try {
      const accessToken = await this.ltiService.getPlatformAccessToken(
        platformUrl,
        clientId,
        [
          'https://purl.imsglobal.org/spec/lti-ags/scope/lineitem',
          'https://purl.imsglobal.org/spec/lti-ags/scope/score',
        ],
      );

      const lineItemUrl = await this.resolveLineItemUrl(
        platformUrl,
        grade.assignment.course.canvasCourseId,
        grade.assignment.canvasAssignmentId,
        accessToken,
      );

      if (!lineItemUrl) {
        this.logger.warn(`No line item found for assignment ${grade.assignment.id}`);
        return;
      }

      await this.pushScore(
        lineItemUrl,
        accessToken,
        grade.student.canvasUserId,
        Number(grade.score || 0),
        Number(grade.assignment.pointsPossible || 100),
        grade.feedback || undefined,
      );

      await this.prisma.grade.update({
        where: { id: gradeId },
        data: { canvasSynced: true, canvasSyncedAt: new Date() },
      });

      this.logger.log(`Pushed grade ${gradeId} to Canvas`);
    } catch (err) {
      this.logger.error(`Failed to push single grade ${gradeId}`, err);
    }
  }

  /**
   * Resolve the Canvas line item URL for a given assignment.
   *
   * Canvas AGS line items endpoint:
   *   GET {platform}/api/lti/courses/{courseId}/line_items
   */
  private async resolveLineItemUrl(
    platformUrl: string,
    canvasCourseId: string,
    canvasAssignmentId: string,
    accessToken: string,
  ): Promise<string | null> {
    const lineItemsUrl = `${platformUrl}/api/lti/courses/${canvasCourseId}/line_items`;

    const response = await fetch(lineItemsUrl, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/vnd.ims.lis.v2.lineitemcontainer+json',
      },
    });

    if (!response.ok) {
      this.logger.error(`Failed to fetch line items: ${response.status}`);
      return null;
    }

    const lineItems: any[] = (await response.json()) as any[];

    // Find the line item matching our assignment
    // Canvas typically uses resourceId or tag to correlate
    const match = lineItems.find(
      (item: any) =>
        item.resourceId === canvasAssignmentId ||
        item.tag === canvasAssignmentId ||
        item.label?.includes(canvasAssignmentId),
    );

    return match?.id || (lineItems.length > 0 ? lineItems[0].id : null);
  }

  /**
   * Create a line item in Canvas for a new assignment.
   * Called when an instructor creates an assignment via Deep Linking or API.
   */
  async createLineItem(
    canvasCourseId: string,
    label: string,
    scoreMaximum: number,
    resourceId: string,
  ): Promise<string | null> {
    const platformUrl = this.config.get<string>('LTI_PLATFORM_URL');
    const clientId = this.config.get<string>('LTI_CLIENT_ID');

    if (!platformUrl || !clientId) return null;

    const accessToken = await this.ltiService.getPlatformAccessToken(
      platformUrl,
      clientId,
      ['https://purl.imsglobal.org/spec/lti-ags/scope/lineitem'],
    );

    const lineItemsUrl = `${platformUrl}/api/lti/courses/${canvasCourseId}/line_items`;

    const response = await fetch(lineItemsUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/vnd.ims.lis.v2.lineitem+json',
      },
      body: JSON.stringify({
        scoreMaximum,
        label,
        resourceId,
        tag: 'cyberannotate',
      }),
    });

    if (!response.ok) {
      this.logger.error(`Failed to create line item: ${response.status}`);
      return null;
    }

    const lineItem = (await response.json()) as any;
    return lineItem.id || null;
  }
}
