import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Audit logging service.
 *
 * PRD Section 10.8:
 *  - Log ALL access to University Data (who, what, when, from where)
 *  - Log all authentication events (success and failure)
 *  - Log all administrative actions (configuration changes, role changes)
 *  - Log all data exports and downloads
 *  - Logs stored in CloudWatch with 7-year retention
 *  - Logs encrypted at rest
 *  - Tamper-evident log storage (append-only, checksummed)
 *  - Provide audit reports to UW upon request
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Record an audit log entry.
   *
   * All entries are append-only (no UPDATE/DELETE on audit_logs table).
   */
  async log(entry: {
    userId?: string | null;
    action: string;
    resourceType?: string;
    resourceId?: string;
    ipAddress?: string;
    userAgent?: string;
    metadata?: Record<string, any>;
  }): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          userId: entry.userId || null,
          action: entry.action,
          resourceType: entry.resourceType || null,
          resourceId: entry.resourceId || null,
          ipAddress: entry.ipAddress || null,
          userAgent: entry.userAgent || null,
          metadata: entry.metadata || {},
        },
      });
    } catch (err) {
      // Audit logging failures must never crash the request.
      // Log to stdout so CloudWatch still captures it (PRD 10.8).
      this.logger.error(`Audit log write failed: ${entry.action}`, err);
    }
  }

  /** Log a successful authentication event. */
  async logAuth(userId: string, ip?: string, ua?: string) {
    return this.log({
      userId,
      action: 'user.login',
      resourceType: 'user',
      resourceId: userId,
      ipAddress: ip,
      userAgent: ua,
      metadata: { event: 'login_success' },
    });
  }

  /** Log a failed authentication attempt. */
  async logAuthFailure(reason: string, ip?: string, ua?: string) {
    return this.log({
      action: 'user.login_failed',
      ipAddress: ip,
      userAgent: ua,
      metadata: { reason },
    });
  }

  /** Log a data export (GDPR portability). */
  async logDataExport(userId: string, exportType: string, ip?: string) {
    return this.log({
      userId,
      action: 'data.export',
      resourceType: 'user',
      resourceId: userId,
      ipAddress: ip,
      metadata: { exportType },
    });
  }

  /** Query audit logs with filters — for admin dashboard. */
  async query(filters: {
    userId?: string;
    action?: string;
    resourceType?: string;
    resourceId?: string;
    startDate?: Date;
    endDate?: Date;
    limit?: number;
    cursor?: string;
  }) {
    const where: any = {};
    if (filters.userId) where.userId = filters.userId;
    if (filters.action) where.action = { contains: filters.action };
    if (filters.resourceType) where.resourceType = filters.resourceType;
    if (filters.resourceId) where.resourceId = filters.resourceId;
    if (filters.startDate || filters.endDate) {
      where.createdAt = {};
      if (filters.startDate) where.createdAt.gte = filters.startDate;
      if (filters.endDate) where.createdAt.lte = filters.endDate;
    }

    const findArgs: any = {
      where,
      take: filters.limit || 100,
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { id: true, displayName: true, email: true } },
      },
    };

    if (filters.cursor) {
      findArgs.skip = 1;
      findArgs.cursor = { id: filters.cursor };
    }

    return this.prisma.auditLog.findMany(findArgs);
  }
}
