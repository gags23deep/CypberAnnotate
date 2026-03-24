import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

/**
 * GDPR Data Export Service.
 *
 * PRD Section 10.2:
 *  - Support data portability: export all user data in machine-readable format (JSON/CSV)
 *  - Right to erasure: delete all user data upon request (within 30 days)
 *  - Individual student data export (GDPR right to portability)
 *
 * PRD Section 16.2:
 *  - UW can request full data export at any time (per DPA)
 *  - Export formats: JSON, CSV, PDF
 *  - Bulk export API for institutional data
 */
@Injectable()
export class GdprExportService {
  private readonly logger = new Logger(GdprExportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  /**
   * Export all data for a specific user — GDPR Article 20 (data portability).
   *
   * Returns a comprehensive JSON object with all user data.
   */
  async exportUserData(userId: string, requestedBy: string, ip?: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) throw new NotFoundException('User not found');

    // Gather all user data across tables
    const [enrollments, annotations, grades, notifications] = await Promise.all([
      this.prisma.enrollment.findMany({
        where: { userId },
        include: { course: { select: { id: true, title: true, canvasCourseId: true } } },
      }),
      this.prisma.annotation.findMany({
        where: { authorId: userId, deletedAt: null },
        include: {
          document: { select: { id: true, title: true, docType: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.grade.findMany({
        where: { studentId: userId },
        include: {
          assignment: { select: { id: true, title: true } },
        },
      }),
      this.prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 1000,
      }),
    ]);

    const exportData = {
      exportMetadata: {
        exportedAt: new Date().toISOString(),
        userId,
        requestedBy,
        format: 'json',
        schema: 'CyberAnnotate GDPR Export v1',
      },
      user: {
        id: user.id,
        canvasUserId: user.canvasUserId,
        displayName: user.displayName,
        email: user.email,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      },
      enrollments: enrollments.map((e) => ({
        courseId: e.courseId,
        courseTitle: e.course.title,
        canvasCourseId: e.course.canvasCourseId,
        role: e.role,
        active: e.active,
      })),
      annotations: annotations.map((a) => ({
        id: a.id,
        documentId: a.documentId,
        documentTitle: a.document.title,
        layer: a.layer,
        anchorType: a.anchorType,
        anchorData: a.anchorData,
        body: a.body,
        bodyPlain: a.bodyPlain,
        highlightColor: a.highlightColor,
        createdAt: a.createdAt,
        updatedAt: a.updatedAt,
      })),
      grades: grades.map((g) => ({
        assignmentId: g.assignmentId,
        assignmentTitle: g.assignment.title,
        score: g.score,
        maxScore: g.maxScore,
        gradingMethod: g.gradingMethod,
        feedback: g.feedback,
        createdAt: g.createdAt,
      })),
      notifications: notifications.map((n) => ({
        type: n.type,
        message: n.message,
        read: n.read,
        createdAt: n.createdAt,
      })),
    };

    // Audit the export (PRD 10.8)
    await this.auditService.logDataExport(requestedBy, 'user_data_export', ip);

    this.logger.log(`GDPR data export completed for user ${userId}`);
    return exportData;
  }

  /**
   * Right to erasure — delete all user data (GDPR Article 17).
   *
   * PRD 10.2: "Right to erasure: delete all user data upon request (within 30 days)"
   *
   * Soft-deletes annotations, removes PII, deactivates enrollments.
   * Does NOT delete audit logs (required for 7-year retention per PRD 10.8).
   */
  async eraseUserData(userId: string, requestedBy: string, ip?: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    // Soft-delete all annotations
    await this.prisma.annotation.updateMany({
      where: { authorId: userId },
      data: { deletedAt: new Date() },
    });

    // Remove mentions
    await this.prisma.annotationMention.deleteMany({
      where: { mentionedUserId: userId },
    });

    // Delete notifications
    await this.prisma.notification.deleteMany({
      where: { userId },
    });

    // Deactivate enrollments
    await this.prisma.enrollment.updateMany({
      where: { userId },
      data: { active: false },
    });

    // Anonymise user PII (keep record for audit trail integrity)
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        displayName: '[Deleted User]',
        email: null,
        avatarUrl: null,
      },
    });

    // Audit the erasure
    await this.auditService.log({
      userId: requestedBy,
      action: 'data.erasure',
      resourceType: 'user',
      resourceId: userId,
      ipAddress: ip,
      metadata: { reason: 'GDPR right to erasure' },
    });

    this.logger.log(`GDPR erasure completed for user ${userId}`);
    return { erased: true, userId };
  }

  /**
   * Institutional bulk export — for UW-IT administrators.
   *
   * PRD 16.2: "UW can request full data export at any time (per DPA)"
   */
  async exportInstitutionalData(institutionId: string, requestedBy: string, ip?: string) {
    const courses = await this.prisma.course.findMany({
      where: { institutionId },
      include: {
        enrollments: {
          include: { user: { select: { id: true, displayName: true } } },
        },
      },
    });

    const courseIds = courses.map((c) => c.id);

    const [documents, annotations, grades] = await Promise.all([
      this.prisma.document.findMany({
        where: { courseId: { in: courseIds } },
        select: { id: true, title: true, docType: true, courseId: true, createdAt: true },
      }),
      this.prisma.annotation.findMany({
        where: {
          documentId: {
            in: (
              await this.prisma.document.findMany({
                where: { courseId: { in: courseIds } },
                select: { id: true },
              })
            ).map((d) => d.id),
          },
          deletedAt: null,
        },
        select: {
          id: true,
          documentId: true,
          authorId: true,
          layer: true,
          anchorType: true,
          body: true,
          createdAt: true,
        },
      }),
      this.prisma.grade.findMany({
        where: {
          assignment: { courseId: { in: courseIds } },
        },
        select: {
          id: true,
          assignmentId: true,
          studentId: true,
          score: true,
          maxScore: true,
          createdAt: true,
        },
      }),
    ]);

    await this.auditService.logDataExport(requestedBy, 'institutional_export', ip);

    return {
      exportMetadata: {
        exportedAt: new Date().toISOString(),
        institutionId,
        requestedBy,
        format: 'json',
      },
      courses,
      documents,
      annotations,
      grades,
    };
  }
}
