import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { LtiService } from './lti.service';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Unit / integration tests for LtiService.
 *
 * Tests cover:
 *  - Canvas role → CyberAnnotate RBAC mapping (PRD 10.7)
 *  - User upsert from LTI launch token
 *  - Internal JWT issuance
 */
describe('LtiService', () => {
  let service: LtiService;
  let prisma: PrismaService;

  const mockPrisma = {
    user: {
      upsert: jest.fn(),
      findUnique: jest.fn(),
    },
    course: {
      upsert: jest.fn(),
      findFirst: jest.fn(),
    },
    enrollment: {
      upsert: jest.fn(),
    },
  };

  const mockConfig = {
    get: jest.fn((key: string, defaultValue?: string) => {
      const values: Record<string, string> = {
        NODE_ENV: 'test',
        JWT_SECRET: 'test-secret',
        JWT_EXPIRY: '1h',
        FRONTEND_URL: 'http://localhost:5173',
        DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
        LTI_KEY: 'test-key',
      };
      return values[key] || defaultValue || '';
    }),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LtiService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: ConfigService, useValue: mockConfig },
      ],
    }).compile();

    service = module.get<LtiService>(LtiService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  // =========================================================================
  // Role Mapping Tests — PRD Section 10.7
  // =========================================================================

  describe('mapCanvasRole', () => {
    it('should map Instructor role URI to "instructor"', () => {
      const roles = [
        'http://purl.imsglobal.org/vocab/lis/v2/membership#Instructor',
      ];
      expect(service.mapCanvasRole(roles)).toBe('instructor');
    });

    it('should map Learner role URI to "student"', () => {
      const roles = [
        'http://purl.imsglobal.org/vocab/lis/v2/membership#Learner',
      ];
      expect(service.mapCanvasRole(roles)).toBe('student');
    });

    it('should map TeachingAssistant role URI to "ta"', () => {
      const roles = [
        'http://purl.imsglobal.org/vocab/lis/v2/membership/Instructor#TeachingAssistant',
      ];
      expect(service.mapCanvasRole(roles)).toBe('ta');
    });

    it('should map Administrator role URI to "super_admin"', () => {
      const roles = [
        'http://purl.imsglobal.org/vocab/lis/v2/institution/person#Administrator',
      ];
      expect(service.mapCanvasRole(roles)).toBe('super_admin');
    });

    it('should map Observer/Mentor role URI to "observer"', () => {
      const roles = [
        'http://purl.imsglobal.org/vocab/lis/v2/membership#Mentor',
      ];
      expect(service.mapCanvasRole(roles)).toBe('observer');
    });

    it('should default to "student" for unknown roles', () => {
      const roles = ['http://purl.imsglobal.org/vocab/lis/v2/membership#Unknown'];
      expect(service.mapCanvasRole(roles)).toBe('student');
    });

    it('should prioritize admin over instructor when both are present', () => {
      const roles = [
        'http://purl.imsglobal.org/vocab/lis/v2/membership#Instructor',
        'http://purl.imsglobal.org/vocab/lis/v2/institution/person#Administrator',
      ];
      expect(service.mapCanvasRole(roles)).toBe('super_admin');
    });

    it('should prioritize TA over instructor when both are present', () => {
      const roles = [
        'http://purl.imsglobal.org/vocab/lis/v2/membership#Instructor',
        'http://purl.imsglobal.org/vocab/lis/v2/membership/Instructor#TeachingAssistant',
      ];
      expect(service.mapCanvasRole(roles)).toBe('ta');
    });

    it('should handle empty roles array', () => {
      expect(service.mapCanvasRole([])).toBe('student');
    });
  });

  // =========================================================================
  // Launch Handling Tests — PRD Section 4.1.1 / 4.2
  // =========================================================================

  describe('handleLaunch', () => {
    const mockToken = {
      user: 'canvas-user-123',
      userInfo: {
        name: 'Jane Doe',
        email: 'jane@uw.edu',
        given_name: 'Jane',
        family_name: 'Doe',
      },
      platformContext: {
        context: {
          id: 'canvas-course-456',
          title: 'CS 101 — Intro to CS',
          label: 'CS 101',
        },
        roles: [
          'http://purl.imsglobal.org/vocab/lis/v2/membership#Learner',
        ],
      },
    };

    it('should upsert user from LTI token', async () => {
      mockPrisma.user.upsert.mockResolvedValue({
        id: 'uuid-user-1',
        canvasUserId: 'canvas-user-123',
        displayName: 'Jane Doe',
        email: 'jane@uw.edu',
      });
      mockPrisma.course.findFirst.mockResolvedValue(null);
      mockPrisma.course.upsert.mockResolvedValue({
        id: 'uuid-course-1',
        canvasCourseId: 'canvas-course-456',
        title: 'CS 101 — Intro to CS',
      });
      mockPrisma.enrollment.upsert.mockResolvedValue({});

      const result = await service.handleLaunch(mockToken);

      expect(result.canvasUserId).toBe('canvas-user-123');
      expect(result.displayName).toBe('Jane Doe');
      expect(result.email).toBe('jane@uw.edu');
      expect(result.role).toBe('student');
      expect(result.courseId).toBe('canvas-course-456');
      expect(result.internalCourseId).toBe('uuid-course-1');

      expect(mockPrisma.user.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { canvasUserId: 'canvas-user-123' },
          create: expect.objectContaining({
            canvasUserId: 'canvas-user-123',
            displayName: 'Jane Doe',
            email: 'jane@uw.edu',
          }),
        }),
      );
    });

    it('should upsert enrollment with correct role', async () => {
      mockPrisma.user.upsert.mockResolvedValue({
        id: 'uuid-user-1',
        canvasUserId: 'canvas-user-123',
      });
      mockPrisma.course.findFirst.mockResolvedValue({ id: 'uuid-course-1' });
      mockPrisma.course.upsert.mockResolvedValue({
        id: 'uuid-course-1',
        canvasCourseId: 'canvas-course-456',
      });
      mockPrisma.enrollment.upsert.mockResolvedValue({});

      await service.handleLaunch(mockToken);

      expect(mockPrisma.enrollment.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            userId_courseId: {
              userId: 'uuid-user-1',
              courseId: 'uuid-course-1',
            },
          },
          create: expect.objectContaining({
            role: 'student',
          }),
        }),
      );
    });

    it('should handle launch without course context', async () => {
      const tokenWithoutCourse = {
        user: 'canvas-user-789',
        userInfo: { name: 'Admin User', email: 'admin@uw.edu' },
        platformContext: {
          context: {},
          roles: [
            'http://purl.imsglobal.org/vocab/lis/v2/institution/person#Administrator',
          ],
        },
      };

      mockPrisma.user.upsert.mockResolvedValue({
        id: 'uuid-user-2',
        canvasUserId: 'canvas-user-789',
        displayName: 'Admin User',
      });

      const result = await service.handleLaunch(tokenWithoutCourse);

      expect(result.role).toBe('super_admin');
      expect(result.courseId).toBeNull();
      expect(result.internalCourseId).toBeNull();
      expect(mockPrisma.enrollment.upsert).not.toHaveBeenCalled();
    });

    it('should construct displayName from given_name + family_name when name is missing', async () => {
      const tokenPartialName = {
        user: 'canvas-user-999',
        userInfo: {
          given_name: 'John',
          family_name: 'Smith',
        },
        platformContext: {
          context: {},
          roles: [],
        },
      };

      mockPrisma.user.upsert.mockResolvedValue({
        id: 'uuid-user-3',
        canvasUserId: 'canvas-user-999',
        displayName: 'John Smith',
      });

      const result = await service.handleLaunch(tokenPartialName);
      expect(result.displayName).toBe('John Smith');
    });
  });

  // =========================================================================
  // JWT Issuance Tests — PRD Section 10.5
  // =========================================================================

  describe('issueInternalJwt', () => {
    it('should issue a valid JWT with correct claims', async () => {
      const user = {
        id: 'uuid-user-1',
        canvasUserId: 'canvas-user-123',
        displayName: 'Jane Doe',
        role: 'student',
        courseId: 'canvas-course-456',
        internalCourseId: 'uuid-course-1',
      };

      const token = await service.issueInternalJwt(user);
      expect(token).toBeDefined();
      expect(typeof token).toBe('string');

      // Decode and verify
      const jwt = require('jsonwebtoken');
      const decoded = jwt.verify(token, 'test-secret');

      expect(decoded.sub).toBe('uuid-user-1');
      expect(decoded.canvasUserId).toBe('canvas-user-123');
      expect(decoded.name).toBe('Jane Doe');
      expect(decoded.role).toBe('student');
      expect(decoded.courseId).toBe('canvas-course-456');
      expect(decoded.internalCourseId).toBe('uuid-course-1');
      expect(decoded.exp).toBeDefined();
    });
  });
});
