import { Test, TestingModule } from '@nestjs/testing';
import { AuditService } from './audit.service';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Tests for audit logging service.
 *
 * PRD Section 10.8:
 *  - Log ALL access to University Data
 *  - Log all authentication events
 *  - Log all administrative actions
 *  - Log all data exports
 */
describe('AuditService', () => {
  let service: AuditService;

  const mockPrisma = {
    auditLog: {
      create: jest.fn(),
      findMany: jest.fn(),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuditService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<AuditService>(AuditService);
  });

  afterEach(() => jest.clearAllMocks());

  it('should create an audit log entry', async () => {
    mockPrisma.auditLog.create.mockResolvedValue({ id: 'log-1' });

    await service.log({
      userId: 'user-1',
      action: 'annotation.create',
      resourceType: 'annotation',
      resourceId: 'ann-1',
      ipAddress: '192.168.1.1',
      userAgent: 'Mozilla/5.0',
    });

    expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'user-1',
        action: 'annotation.create',
        resourceType: 'annotation',
        resourceId: 'ann-1',
        ipAddress: '192.168.1.1',
      }),
    });
  });

  it('should not throw if audit log write fails', async () => {
    mockPrisma.auditLog.create.mockRejectedValue(new Error('DB error'));

    // Should not throw
    await expect(
      service.log({ action: 'test.action' }),
    ).resolves.toBeUndefined();
  });

  it('should log authentication events', async () => {
    mockPrisma.auditLog.create.mockResolvedValue({});

    await service.logAuth('user-1', '10.0.0.1', 'Chrome');

    expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'user.login',
        userId: 'user-1',
        metadata: expect.objectContaining({ event: 'login_success' }),
      }),
    });
  });

  it('should log failed authentication', async () => {
    mockPrisma.auditLog.create.mockResolvedValue({});

    await service.logAuthFailure('invalid_token', '10.0.0.1');

    expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'user.login_failed',
        metadata: expect.objectContaining({ reason: 'invalid_token' }),
      }),
    });
  });

  it('should log data exports', async () => {
    mockPrisma.auditLog.create.mockResolvedValue({});

    await service.logDataExport('user-1', 'user_data_export', '10.0.0.1');

    expect(mockPrisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: 'data.export',
        metadata: expect.objectContaining({ exportType: 'user_data_export' }),
      }),
    });
  });

  it('should query audit logs with filters', async () => {
    mockPrisma.auditLog.findMany.mockResolvedValue([]);

    await service.query({
      userId: 'user-1',
      action: 'annotation',
      limit: 50,
    });

    expect(mockPrisma.auditLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: 'user-1',
          action: { contains: 'annotation' },
        }),
        take: 50,
        orderBy: { createdAt: 'desc' },
      }),
    );
  });
});
