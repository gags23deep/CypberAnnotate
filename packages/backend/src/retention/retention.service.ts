import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as cron from 'node-cron';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

/**
 * Data retention policies and lifecycle management.
 *
 * PRD Section 16 — Data Retention & Backup:
 *  - Annotation data: 5+ years (REQUIRED)
 *  - Audit logs: 7 years
 *  - User account data: Duration of contract + 1 year
 *  - Uploaded documents: 5+ years
 *  - Grades: 5+ years
 *  - Notification history: 1 year
 *  - Session data: 30 days
 *
 * PRD Section 16.3 — Data Destruction:
 *  - On contract termination: follow UW instructions
 *  - Default: transfer all University Data to UW within 30 days
 *  - Ensure data is removed from backups within 90 days
 */

export interface RetentionPolicy {
  name: string;
  description: string;
  retentionDays: number;
  action: 'delete' | 'archive' | 'anonymize';
}

@Injectable()
export class RetentionService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RetentionService.name);
  private cleanupCron: cron.ScheduledTask | null = null;

  /** Retention policies per PRD Section 16.1 */
  static readonly POLICIES: RetentionPolicy[] = [
    {
      name: 'notifications',
      description: 'Notification history: 1 year',
      retentionDays: 365,
      action: 'delete',
    },
    {
      name: 'soft_deleted_annotations',
      description: 'Permanently remove soft-deleted annotations after 90 days',
      retentionDays: 90,
      action: 'delete',
    },
    {
      name: 'audit_logs',
      description: 'Audit logs: 7 years (2557 days)',
      retentionDays: 2557,
      action: 'archive',
    },
    {
      name: 'annotations',
      description: 'Annotation data: 5+ years (1825 days)',
      retentionDays: 1825,
      action: 'archive',
    },
    {
      name: 'grades',
      description: 'Grades: 5+ years',
      retentionDays: 1825,
      action: 'archive',
    },
    {
      name: 'documents',
      description: 'Uploaded documents: 5+ years',
      retentionDays: 1825,
      action: 'archive',
    },
  ];

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  onModuleInit() {
    // Run cleanup daily at 3:00 AM (PRD 16: lifecycle management)
    this.cleanupCron = cron.schedule('0 3 * * *', () => {
      this.runCleanup().catch((err) =>
        this.logger.error('Retention cleanup failed', err),
      );
    });
    this.logger.log('Retention cleanup scheduled (daily @ 3:00 AM)');
  }

  onModuleDestroy() {
    this.cleanupCron?.stop();
  }

  /** Get all retention policies. */
  getPolicies(): RetentionPolicy[] {
    return RetentionService.POLICIES;
  }

  /**
   * Run the retention cleanup.
   * Deletes/archives data that has exceeded its retention period.
   */
  async runCleanup(): Promise<{
    notificationsDeleted: number;
    annotationsPurged: number;
  }> {
    const now = new Date();

    // 1. Delete old notifications (> 1 year)
    const notifCutoff = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
    const notifResult = await this.prisma.notification.deleteMany({
      where: { createdAt: { lt: notifCutoff } },
    });

    // 2. Permanently remove soft-deleted annotations older than 90 days
    const purgeCutoff = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);

    // First delete dependent records
    const softDeletedIds = await this.prisma.annotation.findMany({
      where: { deletedAt: { not: null, lt: purgeCutoff } },
      select: { id: true },
    });
    const ids = softDeletedIds.map((a) => a.id);

    if (ids.length > 0) {
      await this.prisma.annotationMention.deleteMany({
        where: { annotationId: { in: ids } },
      });
      await this.prisma.notification.deleteMany({
        where: { annotationId: { in: ids } },
      });
      // Delete replies first (child annotations)
      await this.prisma.annotation.deleteMany({
        where: { parentId: { in: ids } },
      });
      await this.prisma.annotation.deleteMany({
        where: { id: { in: ids } },
      });
    }

    // Audit the cleanup
    await this.auditService.log({
      action: 'retention.cleanup',
      metadata: {
        notificationsDeleted: notifResult.count,
        annotationsPurged: ids.length,
        timestamp: now.toISOString(),
      },
    });

    this.logger.log(
      `Retention cleanup: ${notifResult.count} notifications deleted, ${ids.length} annotations purged`,
    );

    return {
      notificationsDeleted: notifResult.count,
      annotationsPurged: ids.length,
    };
  }

  /**
   * Generate a retention compliance report for UW audit.
   */
  async getRetentionReport() {
    const [
      annotationCount,
      oldestAnnotation,
      notificationCount,
      auditLogCount,
      oldestAuditLog,
    ] = await Promise.all([
      this.prisma.annotation.count({ where: { deletedAt: null } }),
      this.prisma.annotation.findFirst({
        where: { deletedAt: null },
        orderBy: { createdAt: 'asc' },
        select: { createdAt: true },
      }),
      this.prisma.notification.count(),
      this.prisma.auditLog.count(),
      this.prisma.auditLog.findFirst({
        orderBy: { createdAt: 'asc' },
        select: { createdAt: true },
      }),
    ]);

    return {
      generatedAt: new Date().toISOString(),
      policies: RetentionService.POLICIES,
      currentState: {
        annotations: {
          count: annotationCount,
          oldestRecord: oldestAnnotation?.createdAt || null,
        },
        notifications: {
          count: notificationCount,
          retentionDays: 365,
        },
        auditLogs: {
          count: auditLogCount,
          oldestRecord: oldestAuditLog?.createdAt || null,
          retentionDays: 2557,
        },
      },
    };
  }
}
