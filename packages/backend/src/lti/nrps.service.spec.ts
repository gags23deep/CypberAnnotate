import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { NrpsService } from './nrps.service';
import { PrismaService } from '../prisma/prisma.service';
import { LtiService } from './lti.service';

/**
 * Tests for NRPS roster sync.
 *
 * PRD Section 4.1.3:
 *  - Auto-sync student rosters from Canvas
 *  - Detect role changes
 *  - NO manual resync required
 */
describe('NrpsService', () => {
  let service: NrpsService;

  const mockPrisma = {
    course: {
      findUnique: jest.fn(),
    },
    user: {
      upsert: jest.fn(),
    },
    enrollment: {
      upsert: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
  };

  const mockLtiService = {
    getPlatformAccessToken: jest.fn(),
    mapCanvasRole: jest.fn(),
  };

  const mockConfig = {
    get: jest.fn((key: string) => {
      const values: Record<string, string> = {
        LTI_PLATFORM_URL: 'https://canvas.test.edu',
        LTI_CLIENT_ID: 'test-client-id',
      };
      return values[key] || '';
    }),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NrpsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: LtiService, useValue: mockLtiService },
        { provide: ConfigService, useValue: mockConfig },
      ],
    }).compile();

    service = module.get<NrpsService>(NrpsService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should throw if course not found', async () => {
    mockPrisma.course.findUnique.mockResolvedValue(null);
    await expect(service.syncRoster('nonexistent')).rejects.toThrow('Course not found');
  });

  it('should fetch roster and upsert users and enrollments', async () => {
    mockPrisma.course.findUnique.mockResolvedValue({
      id: 'course-1',
      canvasCourseId: 'canvas-course-100',
    });

    mockLtiService.getPlatformAccessToken.mockResolvedValue('mock-token');
    mockLtiService.mapCanvasRole.mockReturnValue('student');

    // Mock fetch for NRPS endpoint
    const mockMembers = [
      {
        user_id: 'canvas-user-1',
        name: 'Alice',
        email: 'alice@uw.edu',
        roles: ['http://purl.imsglobal.org/vocab/lis/v2/membership#Learner'],
        status: 'Active',
      },
      {
        user_id: 'canvas-user-2',
        name: 'Bob',
        email: 'bob@uw.edu',
        roles: ['http://purl.imsglobal.org/vocab/lis/v2/membership#Learner'],
        status: 'Active',
      },
    ];

    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ members: mockMembers }),
      headers: {
        get: () => null, // No pagination
      },
    });
    global.fetch = mockFetch;

    mockPrisma.user.upsert
      .mockResolvedValueOnce({ id: 'user-1' })
      .mockResolvedValueOnce({ id: 'user-2' });
    mockPrisma.enrollment.upsert.mockResolvedValue({});
    mockPrisma.enrollment.findMany.mockResolvedValue([
      { userId: 'user-1' },
      { userId: 'user-2' },
    ]);

    const result = await service.syncRoster('course-1');

    expect(result.synced).toBe(2);
    expect(result.deactivated).toBe(0);
    expect(result.errors).toBe(0);

    expect(mockPrisma.user.upsert).toHaveBeenCalledTimes(2);
    expect(mockPrisma.enrollment.upsert).toHaveBeenCalledTimes(2);
  });

  it('should deactivate enrollments for users no longer in Canvas roster', async () => {
    mockPrisma.course.findUnique.mockResolvedValue({
      id: 'course-1',
      canvasCourseId: 'canvas-course-100',
    });

    mockLtiService.getPlatformAccessToken.mockResolvedValue('mock-token');
    mockLtiService.mapCanvasRole.mockReturnValue('student');

    // Only one student in Canvas now
    const mockMembers = [
      {
        user_id: 'canvas-user-1',
        name: 'Alice',
        email: 'alice@uw.edu',
        roles: [],
        status: 'Active',
      },
    ];

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ members: mockMembers }),
      headers: { get: () => null },
    });

    mockPrisma.user.upsert.mockResolvedValue({ id: 'user-1' });
    mockPrisma.enrollment.upsert.mockResolvedValue({});

    // DB has two active enrollments — user-1 and user-3 (user-3 dropped the course)
    mockPrisma.enrollment.findMany.mockResolvedValue([
      { userId: 'user-1' },
      { userId: 'user-3' },
    ]);
    mockPrisma.enrollment.update.mockResolvedValue({});

    const result = await service.syncRoster('course-1');

    expect(result.synced).toBe(1);
    expect(result.deactivated).toBe(1);

    expect(mockPrisma.enrollment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId_courseId: { userId: 'user-3', courseId: 'course-1' },
        },
        data: { active: false },
      }),
    );
  });
});
