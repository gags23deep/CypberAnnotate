import { Test, TestingModule } from '@nestjs/testing';
import { IncidentService, IncidentSeverity, IncidentType } from './incident.service';
import { AuditService } from '../audit/audit.service';

/**
 * Tests for incident response logging.
 *
 * PRD Section 10.4.3:
 *  - Maintain incident response plan
 *  - Notify UW of incidents
 *  - Log all security events
 */
describe('IncidentService', () => {
  let service: IncidentService;

  const mockAuditService = {
    log: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        IncidentService,
        { provide: AuditService, useValue: mockAuditService },
      ],
    }).compile();

    service = module.get<IncidentService>(IncidentService);
  });

  afterEach(() => jest.clearAllMocks());

  it('should report an incident and return an incident ID', async () => {
    mockAuditService.log.mockResolvedValue(undefined);

    const incidentId = await service.report({
      type: IncidentType.UNAUTHORIZED_ACCESS,
      severity: IncidentSeverity.P2_HIGH,
      description: 'Unauthorized access attempt',
      userId: 'user-1',
      ipAddress: '10.0.0.1',
    });

    expect(incidentId).toMatch(/^INC-/);
    expect(mockAuditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'incident.unauthorized_access',
        userId: 'user-1',
        metadata: expect.objectContaining({
          severity: 'P2_HIGH',
        }),
      }),
    );
  });

  it('should report auth failures with escalating severity', async () => {
    mockAuditService.log.mockResolvedValue(undefined);

    // 3 attempts — P4_LOW
    const id1 = await service.reportAuthFailure('10.0.0.1', 3);
    expect(id1).toMatch(/^INC-/);

    // 5 attempts — P3_MEDIUM
    await service.reportAuthFailure('10.0.0.1', 5);
    expect(mockAuditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: expect.objectContaining({ severity: 'P3_MEDIUM' }),
      }),
    );

    // 10 attempts — P2_HIGH
    await service.reportAuthFailure('10.0.0.1', 10);
    expect(mockAuditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: expect.objectContaining({ severity: 'P2_HIGH' }),
      }),
    );
  });

  it('should report FERPA violations as P2_HIGH', async () => {
    mockAuditService.log.mockResolvedValue(undefined);

    await service.reportFerpaViolation(
      'user-1',
      'access_grades',
      'student-grades-user-2',
      '10.0.0.1',
    );

    expect(mockAuditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'incident.ferpa_violation',
        metadata: expect.objectContaining({
          severity: 'P2_HIGH',
          affectedResources: ['student-grades-user-2'],
        }),
      }),
    );
  });

  it('should report injection attempts with truncated payload', async () => {
    mockAuditService.log.mockResolvedValue(undefined);

    const longPayload = '<script>' + 'x'.repeat(200) + '</script>';
    await service.reportInjectionAttempt('user-1', '10.0.0.1', longPayload, '/api/v1/annotations');

    expect(mockAuditService.log).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: expect.objectContaining({
          evidence: expect.objectContaining({
            payloadLength: longPayload.length,
            payloadPreview: longPayload.slice(0, 100),
          }),
        }),
      }),
    );
  });
});
