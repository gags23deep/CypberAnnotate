import { Test, TestingModule } from '@nestjs/testing';
import { AnalyticsService } from './analytics.service';
import { PrismaService } from '../prisma/prisma.service';

describe('AnalyticsService', () => {
  let service: AnalyticsService;

  const mockPrisma = {
    enrollment: {
      findMany: jest.fn(),
    },
    annotation: {
      groupBy: jest.fn(),
      findMany: jest.fn(),
    },
    assignment: {
      findUnique: jest.fn(),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AnalyticsService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<AnalyticsService>(AnalyticsService);
  });

  afterEach(() => jest.clearAllMocks());

  describe('getStudentMetrics', () => {
    it('should return per-student annotation metrics', async () => {
      mockPrisma.enrollment.findMany.mockResolvedValue([
        { userId: 'u1', user: { id: 'u1', displayName: 'Alice' } },
        { userId: 'u2', user: { id: 'u2', displayName: 'Bob' } },
      ]);

      mockPrisma.annotation.groupBy.mockResolvedValue([
        { authorId: 'u1', _count: { id: 5 }, _avg: { wordCount: 42 }, _max: { createdAt: new Date() } },
      ]);

      const result = await service.getStudentMetrics('course-1');

      expect(result).toHaveLength(2);
      expect(result[0].displayName).toBe('Alice');
      expect(result[0].annotationCount).toBe(5);
      expect(result[0].hasStarted).toBe(true);
      expect(result[1].displayName).toBe('Bob');
      expect(result[1].annotationCount).toBe(0);
      expect(result[1].hasStarted).toBe(false);
    });
  });

  describe('getHeatmapData', () => {
    it('should bucket annotations by anchor position', async () => {
      mockPrisma.annotation.findMany.mockResolvedValue([
        { id: 'a1', anchorType: 'text', anchorData: { startOffset: 100 }, highlightColor: '#FFEB3B' },
        { id: 'a2', anchorType: 'text', anchorData: { startOffset: 150 }, highlightColor: '#FFEB3B' },
        { id: 'a3', anchorType: 'text', anchorData: { startOffset: 600 }, highlightColor: '#42A5F5' },
        { id: 'a4', anchorType: 'page', anchorData: { page: 2 }, highlightColor: '#66BB6A' },
      ]);

      const result = await service.getHeatmapData('doc-1');

      expect(result.totalAnnotations).toBe(4);
      expect(result.density.length).toBeGreaterThan(0);
      // First two should be in the same bucket (0-500)
      const bucket0 = result.density.find((d) => d.range === 'text:0-500');
      expect(bucket0?.count).toBe(2);
    });
  });

  describe('getParticipationTimeline', () => {
    it('should group annotations by day', async () => {
      const day1 = new Date('2026-03-20T10:00:00Z');
      const day2 = new Date('2026-03-21T14:00:00Z');

      mockPrisma.annotation.findMany.mockResolvedValue([
        { createdAt: day1, authorId: 'u1' },
        { createdAt: day1, authorId: 'u2' },
        { createdAt: day2, authorId: 'u1' },
      ]);

      const result = await service.getParticipationTimeline('course-1');

      expect(result).toHaveLength(2);
      expect(result[0].annotationCount).toBe(2);
      expect(result[0].activeStudents).toBe(2);
      expect(result[1].annotationCount).toBe(1);
    });
  });

  describe('exportCsv', () => {
    it('should produce valid CSV with headers', async () => {
      mockPrisma.enrollment.findMany.mockResolvedValue([
        { userId: 'u1', user: { id: 'u1', displayName: 'Alice' } },
      ]);
      mockPrisma.annotation.groupBy.mockResolvedValue([
        { authorId: 'u1', _count: { id: 3 }, _avg: { wordCount: 25 }, _max: { createdAt: new Date() } },
      ]);

      const csv = await service.exportCsv('course-1');

      expect(csv).toContain('Student,Annotation Count');
      expect(csv).toContain('"Alice"');
      expect(csv).toContain(',3,');
    });
  });

  describe('getPeerComparison', () => {
    it('should return anonymized peer comparison', async () => {
      mockPrisma.annotation.groupBy.mockResolvedValue([
        { authorId: 'u1', _count: { id: 8 } },
        { authorId: 'u2', _count: { id: 4 } },
        { authorId: 'u3', _count: { id: 6 } },
      ]);

      const result = await service.getPeerComparison('u1', 'course-1');

      expect(result.yourCount).toBe(8);
      expect(result.classAverage).toBe(6); // (8+4+6)/3
      expect(result.totalStudents).toBe(3);
      expect(result.percentile).toBe(100); // Top
    });
  });
});
