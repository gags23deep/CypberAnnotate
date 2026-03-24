import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { AgsService } from './ags.service';
import { PrismaService } from '../prisma/prisma.service';
import { LtiService } from './lti.service';

/**
 * Tests for AGS grade sync.
 *
 * PRD Section 4.1.2:
 *  - Auto-sync grades to Canvas gradebook
 *  - Support Score and Result endpoints
 *  - NO manual resync required
 */
describe('AgsService', () => {
  let service: AgsService;

  const mockPrisma = {
    assignment: {
      findUnique: jest.fn(),
    },
    grade: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
  };

  const mockLtiService = {
    getPlatformAccessToken: jest.fn(),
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
        AgsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: LtiService, useValue: mockLtiService },
        { provide: ConfigService, useValue: mockConfig },
      ],
    }).compile();

    service = module.get<AgsService>(AgsService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should throw if assignment not found', async () => {
    mockPrisma.assignment.findUnique.mockResolvedValue(null);
    await expect(service.syncGrades('nonexistent')).rejects.toThrow(
      'Assignment not found',
    );
  });

  it('should throw if assignment has no Canvas assignment ID', async () => {
    mockPrisma.assignment.findUnique.mockResolvedValue({
      id: 'assignment-1',
      canvasAssignmentId: null,
      course: { canvasCourseId: 'course-1' },
      grades: [],
    });

    await expect(service.syncGrades('assignment-1')).rejects.toThrow(
      'has no Canvas assignment ID',
    );
  });

  it('should push grades to Canvas and update sync status', async () => {
    const mockAssignment = {
      id: 'assignment-1',
      canvasAssignmentId: 'canvas-assign-100',
      pointsPossible: 100,
      course: { canvasCourseId: 'canvas-course-50' },
      grades: [
        {
          id: 'grade-1',
          score: 85,
          feedback: 'Good work',
          student: { canvasUserId: 'canvas-student-1' },
        },
        {
          id: 'grade-2',
          score: 92,
          feedback: null,
          student: { canvasUserId: 'canvas-student-2' },
        },
      ],
    };

    mockPrisma.assignment.findUnique.mockResolvedValue(mockAssignment);
    mockLtiService.getPlatformAccessToken.mockResolvedValue('mock-token');
    mockPrisma.grade.update.mockResolvedValue({});

    // Mock fetch for line items + score push
    const mockFetch = jest
      .fn()
      // First call: GET line items
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve([
            {
              id: 'https://canvas.test.edu/api/lti/courses/50/line_items/1',
              resourceId: 'canvas-assign-100',
              scoreMaximum: 100,
            },
          ]),
      })
      // Second call: POST score for student 1
      .mockResolvedValueOnce({ ok: true })
      // Third call: POST score for student 2
      .mockResolvedValueOnce({ ok: true });

    global.fetch = mockFetch;

    const result = await service.syncGrades('assignment-1');

    expect(result.synced).toBe(2);
    expect(result.failed).toBe(0);

    // Verify score push payload for first student
    expect(mockFetch).toHaveBeenCalledWith(
      'https://canvas.test.edu/api/lti/courses/50/line_items/1/scores',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"scoreGiven":85'),
      }),
    );

    // Verify grade records marked as synced
    expect(mockPrisma.grade.update).toHaveBeenCalledTimes(2);
    expect(mockPrisma.grade.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'grade-1' },
        data: expect.objectContaining({ canvasSynced: true }),
      }),
    );
  });

  it('should handle individual grade push failure gracefully', async () => {
    const mockAssignment = {
      id: 'assignment-2',
      canvasAssignmentId: 'canvas-assign-200',
      pointsPossible: 50,
      course: { canvasCourseId: 'canvas-course-60' },
      grades: [
        {
          id: 'grade-3',
          score: 40,
          feedback: null,
          student: { canvasUserId: 'canvas-student-3' },
        },
      ],
    };

    mockPrisma.assignment.findUnique.mockResolvedValue(mockAssignment);
    mockLtiService.getPlatformAccessToken.mockResolvedValue('mock-token');

    global.fetch = jest
      .fn()
      // GET line items — success
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve([
            {
              id: 'https://canvas.test.edu/line_items/2',
              resourceId: 'canvas-assign-200',
            },
          ]),
      })
      // POST score — failure
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        text: () => Promise.resolve('Canvas error'),
      });

    const result = await service.syncGrades('assignment-2');

    expect(result.synced).toBe(0);
    expect(result.failed).toBe(1);
    expect(mockPrisma.grade.update).not.toHaveBeenCalled();
  });
});
