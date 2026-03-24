import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Notification service — in-app + email digest.
 *
 * PRD Section 6.5:
 *  - In-app notification center (bell icon)
 *  - Email digest options: immediate, daily, weekly, off
 *  - Notification types: new reply, @mention, instructor feedback, grade posted, thread resolved
 *  - Configurable per-course notification preferences
 */

export type NotificationType = 'reply' | 'mention' | 'grade' | 'feedback' | 'resolved';
export type DigestFrequency = 'immediate' | 'daily' | 'weekly' | 'off';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  // ── Create notification ─────────────────────────────────────────────────

  async create(params: {
    userId: string;
    type: NotificationType;
    annotationId?: string;
    message: string;
  }) {
    const notification = await this.prisma.notification.create({
      data: {
        userId: params.userId,
        type: params.type,
        annotationId: params.annotationId,
        message: params.message,
      },
    });

    // Check user's digest preference — if 'immediate', queue email
    // In production, this would use BullMQ for async email sending
    this.logger.log(
      `Notification created for user ${params.userId}: ${params.type}`,
    );

    return notification;
  }

  /** Batch create notifications for multiple users (e.g. @mentions). */
  async createBatch(
    userIds: string[],
    type: NotificationType,
    message: string,
    annotationId?: string,
  ) {
    const data = userIds.map((userId) => ({
      userId,
      type,
      message,
      annotationId,
    }));
    await this.prisma.notification.createMany({ data });
    return { created: userIds.length };
  }

  // ── Query notifications ─────────────────────────────────────────────────

  async getForUser(userId: string, unreadOnly = false, limit = 50) {
    const where: any = { userId };
    if (unreadOnly) where.read = false;

    return this.prisma.notification.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: {
        annotation: {
          select: { id: true, documentId: true, body: true },
        },
      },
    });
  }

  async getUnreadCount(userId: string): Promise<number> {
    return this.prisma.notification.count({
      where: { userId, read: false },
    });
  }

  // ── Mark as read ────────────────────────────────────────────────────────

  async markRead(notificationId: string, userId: string) {
    return this.prisma.notification.updateMany({
      where: { id: notificationId, userId },
      data: { read: true },
    });
  }

  async markAllRead(userId: string) {
    return this.prisma.notification.updateMany({
      where: { userId, read: false },
      data: { read: true },
    });
  }

  // ── Email digest (PRD 6.5) ──────────────────────────────────────────────

  /**
   * Collect unsent notifications for a user and format as email digest.
   * Called by the digest cron job (daily/weekly).
   */
  async buildDigest(userId: string): Promise<{
    recipientEmail: string | null;
    subject: string;
    html: string;
    notificationIds: string[];
  } | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, displayName: true },
    });

    if (!user?.email) return null;

    const unsent = await this.prisma.notification.findMany({
      where: { userId, emailed: false },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    if (unsent.length === 0) return null;

    const html = `
      <h2>CyberAnnotate Notifications</h2>
      <p>Hi ${user.displayName},</p>
      <p>You have ${unsent.length} new notification${unsent.length > 1 ? 's' : ''}:</p>
      <ul>
        ${unsent.map((n) => `<li><strong>${n.type}</strong>: ${n.message} <em>(${n.createdAt.toLocaleDateString()})</em></li>`).join('')}
      </ul>
      <p><a href="${this.config.get('FRONTEND_URL', 'http://localhost:5173')}">Open CyberAnnotate</a></p>
    `;

    return {
      recipientEmail: user.email,
      subject: `CyberAnnotate: ${unsent.length} new notification${unsent.length > 1 ? 's' : ''}`,
      html,
      notificationIds: unsent.map((n) => n.id),
    };
  }

  /** Mark notifications as emailed after digest is sent. */
  async markEmailed(notificationIds: string[]) {
    await this.prisma.notification.updateMany({
      where: { id: { in: notificationIds } },
      data: { emailed: true },
    });
  }
}
