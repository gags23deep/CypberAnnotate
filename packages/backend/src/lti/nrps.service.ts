import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { LtiService } from './lti.service';

/**
 * Names and Role Provisioning Services (NRPS).
 *
 * PRD Section 4.1.3:
 *  - Auto-sync student rosters from Canvas — REQUIRED
 *  - Pull enrollment data on each course launch
 *  - Detect role changes (student, instructor, TA, designer, observer)
 *  - Sync group memberships from Canvas
 *  - NO manual resync required
 */
@Injectable()
export class NrpsService {
  private readonly logger = new Logger(NrpsService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly ltiService: LtiService,
  ) {}

  /**
   * Sync the full roster for a course from Canvas via NRPS.
   *
   * Called automatically on every course launch and can also be triggered
   * by the admin API for manual refresh.
   *
   * @param courseId Internal CyberAnnotate course UUID
   */
  async syncRoster(courseId: string): Promise<{
    synced: number;
    deactivated: number;
    errors: number;
  }> {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
    });
    if (!course) {
      throw new Error(`Course not found: ${courseId}`);
    }

    const platformUrl = this.config.get<string>('LTI_PLATFORM_URL');
    const clientId = this.config.get<string>('LTI_CLIENT_ID');

    if (!platformUrl || !clientId) {
      throw new Error('LTI platform not configured');
    }

    // Get NRPS members endpoint for this context
    // The memberships URL is typically:
    //   {canvas_url}/api/lti/courses/{canvas_course_id}/names_and_roles
    const membershipsUrl = `${platformUrl}/api/lti/courses/${course.canvasCourseId}/names_and_roles`;

    this.logger.log(`Syncing roster for course ${courseId} from ${membershipsUrl}`);

    // Get access token with NRPS scope
    const accessToken = await this.ltiService.getPlatformAccessToken(
      platformUrl,
      clientId,
      ['https://purl.imsglobal.org/spec/lti-nrps/scope/contextmembership.readonly'],
    );

    // Fetch all members (paginated)
    const members = await this.fetchAllMembers(membershipsUrl, accessToken);

    let synced = 0;
    let deactivated = 0;
    let errors = 0;

    const seenUserIds = new Set<string>();

    for (const member of members) {
      try {
        const canvasUserId = member.user_id || member.lti11_legacy_user_id || '';
        if (!canvasUserId) continue;

        const displayName =
          member.name ||
          `${member.given_name || ''} ${member.family_name || ''}`.trim() ||
          'Unknown';
        const email = member.email || null;
        const roles: string[] = member.roles || [];
        const mappedRole = this.ltiService.mapCanvasRole(roles);

        // Upsert user
        const user = await this.prisma.user.upsert({
          where: { canvasUserId },
          update: { displayName, email, updatedAt: new Date() },
          create: { canvasUserId, displayName, email },
        });

        seenUserIds.add(user.id);

        // Upsert enrollment
        await this.prisma.enrollment.upsert({
          where: {
            userId_courseId: { userId: user.id, courseId },
          },
          update: { role: mappedRole, active: member.status !== 'Inactive' },
          create: {
            userId: user.id,
            courseId,
            role: mappedRole,
            active: member.status !== 'Inactive',
          },
        });

        synced++;
      } catch (err) {
        this.logger.error(`Failed to sync member: ${JSON.stringify(member)}`, err);
        errors++;
      }
    }

    // Deactivate enrollments for users no longer in the Canvas roster
    const existingEnrollments = await this.prisma.enrollment.findMany({
      where: { courseId, active: true },
      select: { userId: true },
    });

    for (const enrollment of existingEnrollments) {
      if (!seenUserIds.has(enrollment.userId)) {
        await this.prisma.enrollment.update({
          where: {
            userId_courseId: { userId: enrollment.userId, courseId },
          },
          data: { active: false },
        });
        deactivated++;
      }
    }

    this.logger.log(
      `Roster sync complete for course ${courseId}: ${synced} synced, ${deactivated} deactivated, ${errors} errors`,
    );

    return { synced, deactivated, errors };
  }

  /**
   * Fetch all members from the NRPS endpoint, handling pagination.
   * Canvas returns members with a `Link` header for the next page.
   */
  private async fetchAllMembers(
    url: string,
    accessToken: string,
  ): Promise<any[]> {
    const allMembers: any[] = [];
    let nextUrl: string | null = url;

    while (nextUrl) {
      const response = await fetch(nextUrl, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/vnd.ims.lti-nrps.v2.membershipcontainer+json',
        },
      });

      if (!response.ok) {
        throw new Error(
          `NRPS request failed: ${response.status} ${response.statusText}`,
        );
      }

      const data = (await response.json()) as any;
      const members = data.members || [];
      allMembers.push(...members);

      // Check for pagination Link header
      const linkHeader = response.headers.get('Link') || '';
      const nextMatch = linkHeader.match(/<([^>]+)>;\s*rel="next"/);
      nextUrl = nextMatch ? nextMatch[1]! : null;
    }

    return allMembers;
  }

  /**
   * Auto-sync roster on course launch.
   * Called from the LTI launch handler to ensure rosters are always fresh.
   * PRD 4.1.3: "NO manual resync required"
   */
  async syncOnLaunch(internalCourseId: string): Promise<void> {
    try {
      await this.syncRoster(internalCourseId);
    } catch (err) {
      // Non-blocking: roster sync failure should not block the launch
      this.logger.error(`Background roster sync failed for course ${internalCourseId}`, err);
    }
  }
}
