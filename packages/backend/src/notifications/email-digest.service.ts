import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import * as cron from 'node-cron';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from './notifications.service';

/**
 * Email digest service — sends notification digests on schedule.
 *
 * PRD 6.5: Email digest options: immediate, daily, weekly, off
 *
 * Schedules:
 *  - Daily digest: 8:00 AM PST
 *  - Weekly digest: Monday 8:00 AM PST
 */
@Injectable()
export class EmailDigestService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EmailDigestService.name);
  private transporter: nodemailer.Transporter | null = null;
  private dailyCron: cron.ScheduledTask | null = null;
  private weeklyCron: cron.ScheduledTask | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
  ) {}

  onModuleInit() {
    this.initTransporter();
    this.scheduleCronJobs();
  }

  onModuleDestroy() {
    this.dailyCron?.stop();
    this.weeklyCron?.stop();
  }

  private initTransporter() {
    const smtpHost = this.config.get<string>('SMTP_HOST');
    if (!smtpHost) {
      this.logger.warn('SMTP_HOST not configured — email digest disabled');
      return;
    }

    this.transporter = nodemailer.createTransport({
      host: smtpHost,
      port: this.config.get<number>('SMTP_PORT', 587),
      secure: this.config.get<string>('SMTP_SECURE') === 'true',
      auth: {
        user: this.config.get<string>('SMTP_USER'),
        pass: this.config.get<string>('SMTP_PASS'),
      },
    });
  }

  private scheduleCronJobs() {
    // Daily digest — 8:00 AM (server time)
    this.dailyCron = cron.schedule('0 8 * * *', () => {
      this.sendDigests('daily').catch((err) =>
        this.logger.error('Daily digest failed', err),
      );
    });

    // Weekly digest — Monday 8:00 AM
    this.weeklyCron = cron.schedule('0 8 * * 1', () => {
      this.sendDigests('weekly').catch((err) =>
        this.logger.error('Weekly digest failed', err),
      );
    });

    this.logger.log('Email digest cron jobs scheduled (daily @ 8AM, weekly @ Mon 8AM)');
  }

  /**
   * Send digests to all users with unread notifications.
   */
  async sendDigests(frequency: 'daily' | 'weekly'): Promise<number> {
    // Find users with unsent notifications
    const usersWithNotifs = await this.prisma.notification.groupBy({
      by: ['userId'],
      where: { emailed: false },
    });

    let sent = 0;

    for (const { userId } of usersWithNotifs) {
      try {
        const digest = await this.notificationsService.buildDigest(userId);
        if (!digest) continue;

        await this.sendEmail(digest.recipientEmail!, digest.subject, digest.html);
        await this.notificationsService.markEmailed(digest.notificationIds);
        sent++;
      } catch (err) {
        this.logger.error(`Failed to send digest to user ${userId}`, err);
      }
    }

    this.logger.log(`${frequency} digest: sent ${sent} emails`);
    return sent;
  }

  /** Send a single email. */
  async sendEmail(to: string, subject: string, html: string): Promise<void> {
    if (!this.transporter) {
      this.logger.warn(`Email not sent (no SMTP): ${subject} → ${to}`);
      return;
    }

    await this.transporter.sendMail({
      from: this.config.get('SMTP_FROM', 'noreply@cyberannotate.com'),
      to,
      subject,
      html,
    });
  }

  /** Send immediate notification email (for users with 'immediate' preference). */
  async sendImmediate(to: string, type: string, message: string): Promise<void> {
    const subject = `CyberAnnotate: New ${type}`;
    const html = `
      <p>${message}</p>
      <p><a href="${this.config.get('FRONTEND_URL', 'http://localhost:5173')}">Open CyberAnnotate</a></p>
    `;
    await this.sendEmail(to, subject, html);
  }
}
