import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { RetentionService } from './retention.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

describe('RetentionService', () => {
  let service: RetentionService;

  const mockPrisma = {
    notification: {
      deleteMany: jest.fn(),
      count: jest.fn(),
    },
    annotation: {
      findMany: jest.fn(),
      deleteMany: jest.fn(),
      findFirst: jest.fn(),
      count: jest.fn(),
    },
    annotationMention: {
      deleteMany: jest.fn(),
    },
    auditLog: {
      count: jest.fn(),
      findFirst: jest.fn(),
    },
  };

  const mockAudit = { log: jest.fn() };
  const mockConfig = { get: jest.fn() };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RetentionService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: AuditService, useValue: mockAudit },
        { provide: ConfigService, useValue: mockConfig },
      ],
    }).compile();

    service = module.get<RetentionService>(RetentionService);
  });

  afterEach(() => jest.clearAllMocks());

  it('should return all retention policies', () => {
    const policies = service.getPolicies();
    expect(policies.length).toBeGreaterThanOrEqual(5);

    const notifPolicy = policies.find((p) => p.name === 'notifications');
    expect(notifPolicy?.retentionDays).toBe(365);

    const auditPolicy = policies.find((p) => p.name === 'audit_logs');
    expect(auditPolicy?.retentionDays).toBe(2557); // ~7 years

    const annotationPolicy = policies.find((p) => p.name === 'annotations');
    expect(annotationPolicy?.retentionDays).toBe(1825); // 5 years
  });

  it('should delete old notifications during cleanup', async () => {
    mockPrisma.notification.deleteMany.mockResolvedValue({ count: 15 });
    mockPrisma.annotation.findMany.mockResolvedValue([]); // No soft-deleted annotations
    mockAudit.log.mockResolvedValue(undefined);

    const result = await service.runCleanup();

    expect(result.notificationsDeleted).toBe(15);
    expect(result.annotationsPurged).toBe(0);
    expect(mockPrisma.notification.deleteMany).toHaveBeenCalledWith({
      where: { createdAt: { lt: expect.any(Date) } },
    });
  });

  it('should purge soft-deleted annotations older than 90 days', async () => {
    mockPrisma.notification.deleteMany.mockResolvedValue({ count: 0 });
    mockPrisma.annotation.findMany.mockResolvedValue([
      { id: 'ann-old-1' },
      { id: 'ann-old-2' },
    ]);
    mockPrisma.annotationMention.deleteMany.mockResolvedValue({ count: 0 });
    mockPrisma.annotation.deleteMany.mockResolvedValue({ count: 2 });
    mockAudit.log.mockResolvedValue(undefined);

    const result = await service.runCleanup();

    expect(result.annotationsPurged).toBe(2);
    // Should delete mentions, notifications, replies, then annotations
    expect(mockPrisma.annotationMention.deleteMany).toHaveBeenCalled();
    expect(mockPrisma.annotation.deleteMany).toHaveBeenCalledTimes(2); // replies + annotations
  });

  it('should audit the cleanup operation', async () => {
    mockPrisma.notification.deleteMany.mockResolvedValue({ count: 3 });
    mockPrisma.annotation.findMany.mockResolvedValue([]);
    mockAudit.log.mockResolvedValue(undefined);

    await service.runCleanup();

    expect(mockAudit.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'retention.cleanup',
        metadata: expect.objectContaining({
          notificationsDeleted: 3,
          annotationsPurged: 0,
        }),
      }),
    );
  });

  it('should generate retention compliance report', async () => {
    mockPrisma.annotation.count.mockResolvedValue(5000);
    mockPrisma.annotation.findFirst.mockResolvedValue({ createdAt: new Date('2024-01-01') });
    mockPrisma.notification.count.mockResolvedValue(200);
    mockPrisma.auditLog.count.mockResolvedValue(50000);
    mockPrisma.auditLog.findFirst.mockResolvedValue({ createdAt: new Date('2023-06-01') });

    const report = await service.getRetentionReport();

    expect(report.policies).toHaveLength(RetentionService.POLICIES.length);
    expect(report.currentState.annotations.count).toBe(5000);
    expect(report.currentState.auditLogs.count).toBe(50000);
    expect(report.currentState.notifications.retentionDays).toBe(365);
    expect(report.generatedAt).toBeDefined();
  });
});
