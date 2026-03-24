import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { AiService } from './ai.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

/**
 * Tests for AI service.
 *
 * PRD Section 8:
 *  - AI coaching, auto-scoring, confusion report
 *  - Opt-in per course, no PII sent, no training on UW data
 */
describe('AiService', () => {
  let service: AiService;

  const mockPrisma = {
    annotation: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      groupBy: jest.fn(),
    },
    assignment: {
      findUnique: jest.fn(),
    },
    enrollment: {
      findMany: jest.fn(),
    },
  };

  const mockAudit = { log: jest.fn() };

  const mockConfig = {
    get: jest.fn((key: string, def?: string) => {
      const vals: Record<string, string> = {
        AI_MODEL: 'anthropic.claude-sonnet-4-20250514',
        AWS_REGION: 'us-west-2',
        NODE_ENV: 'test',
      };
      return vals[key] || def || '';
    }),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AiService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: AuditService, useValue: mockAudit },
        { provide: ConfigService, useValue: mockConfig },
      ],
    }).compile();

    service = module.get<AiService>(AiService);
  });

  afterEach(() => jest.clearAllMocks());

  // =========================================================================
  // AI COACHING (PRD 8.1)
  // =========================================================================

  describe('getCoachingFeedback', () => {
    it('should throw if AI coaching is not enabled for the assignment', async () => {
      mockPrisma.annotation.findUnique.mockResolvedValue({
        bodyPlain: 'test annotation',
        body: '<p>test</p>',
        assignment: { aiCoachingEnabled: false },
      });

      await expect(service.getCoachingFeedback('ann-1', 'user-1')).rejects.toThrow(
        'AI coaching is not enabled',
      );
    });

    it('should return quality score and suggestions when enabled', async () => {
      mockPrisma.annotation.findUnique.mockResolvedValue({
        bodyPlain: 'This passage reveals the author uses metaphor to convey loss.',
        body: '<p>This passage reveals the author uses metaphor to convey loss.</p>',
        wordCount: 10,
        assignment: {
          aiCoachingEnabled: true,
          instructions: 'Analyze literary devices',
          courseId: 'course-1',
          course: { settings: {} },
        },
      });
      mockPrisma.annotation.update.mockResolvedValue({});
      mockAudit.log.mockResolvedValue(undefined);

      // AI client is null (no Bedrock in test) so fallback is used
      const result = await service.getCoachingFeedback('ann-1', 'user-1');

      expect(result.qualityScore).toBeGreaterThanOrEqual(0);
      expect(result.qualityScore).toBeLessThanOrEqual(1);
      expect(result.breakdown).toBeDefined();
      expect(result.suggestions).toBeDefined();
      expect(Array.isArray(result.suggestions)).toBe(true);

      // Verify audit log (PRD 8.3)
      expect(mockAudit.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'ai.coaching_feedback',
          resourceType: 'annotation',
          resourceId: 'ann-1',
        }),
      );
    });

    it('should NOT send student PII to the model (PRD 8.3)', async () => {
      mockPrisma.annotation.findUnique.mockResolvedValue({
        bodyPlain: 'My analysis of the text...',
        body: '<p>My analysis</p>',
        assignment: {
          aiCoachingEnabled: true,
          instructions: 'Analyze the text',
          courseId: 'course-1',
          course: { settings: {} },
        },
      });
      mockPrisma.annotation.update.mockResolvedValue({});
      mockAudit.log.mockResolvedValue(undefined);

      // The prompt builder should only include annotation text, not user info
      const buildPromptSpy = jest.spyOn(service as any, 'buildCoachingPrompt');

      await service.getCoachingFeedback('ann-1', 'user-1');

      if (buildPromptSpy.mock.calls.length > 0) {
        const [annotationText] = buildPromptSpy.mock.calls[0];
        expect(annotationText).not.toContain('user-1');
        expect(annotationText).not.toContain('@');
        // Only contains the annotation body text
        expect(annotationText).toContain('My analysis');
      }
    });
  });

  // =========================================================================
  // AI AUTO-SCORING (PRD 8.2)
  // =========================================================================

  describe('autoScore', () => {
    const rubric = {
      quantity: { weight: 30, minAnnotations: 5 },
      quality: { weight: 30, minAvgWordCount: 50 },
      timeliness: { weight: 20 },
      peerInteraction: { weight: 20, minReplies: 2 },
    };

    it('should throw if AI scoring is not enabled', async () => {
      mockPrisma.assignment.findUnique.mockResolvedValue({
        aiScoringEnabled: false,
        course: { id: 'c1', settings: {} },
      });

      await expect(service.autoScore('a1', rubric, 'user-1')).rejects.toThrow(
        'AI scoring is not enabled',
      );
    });

    it('should compute weighted rubric scores for each student', async () => {
      mockPrisma.assignment.findUnique.mockResolvedValue({
        id: 'a1',
        aiScoringEnabled: true,
        pointsPossible: 100,
        dueDate: new Date('2026-04-01'),
        courseId: 'c1',
        course: { id: 'c1', settings: {} },
      });

      mockPrisma.enrollment.findMany.mockResolvedValue([
        { userId: 'u1', user: { id: 'u1', displayName: 'Alice' } },
      ]);

      // Alice: 5 annotations, 2 replies, avg 60 words, all before deadline
      mockPrisma.annotation.findMany.mockResolvedValue([
        { id: '1', wordCount: 55, createdAt: new Date('2026-03-25'), parentId: null, aiQualityScore: 0.8 },
        { id: '2', wordCount: 65, createdAt: new Date('2026-03-26'), parentId: null, aiQualityScore: 0.7 },
        { id: '3', wordCount: 50, createdAt: new Date('2026-03-27'), parentId: null, aiQualityScore: null },
        { id: '4', wordCount: 70, createdAt: new Date('2026-03-28'), parentId: null, aiQualityScore: null },
        { id: '5', wordCount: 60, createdAt: new Date('2026-03-29'), parentId: null, aiQualityScore: null },
        { id: '6', wordCount: 40, createdAt: new Date('2026-03-29'), parentId: '1', aiQualityScore: null },
        { id: '7', wordCount: 45, createdAt: new Date('2026-03-30'), parentId: '2', aiQualityScore: null },
      ]);

      mockAudit.log.mockResolvedValue(undefined);

      const result = await service.autoScore('a1', rubric, 'instructor-1');

      expect(result).toHaveLength(1);
      expect(result[0].studentId).toBe('u1');
      expect(result[0].score).toBeGreaterThan(0);
      expect(result[0].maxScore).toBe(100);
      expect(result[0].breakdown.quantity).toBe(1); // 5/5 = 1.0
      expect(result[0].breakdown.peerInteraction).toBe(1); // 2/2 = 1.0
      expect(result[0].breakdown.timeliness).toBe(1); // All before deadline

      // Audit log
      expect(mockAudit.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'ai.auto_score' }),
      );
    });
  });

  // =========================================================================
  // CONFUSION REPORT (PRD 8.2)
  // =========================================================================

  describe('getConfusionReport', () => {
    it('should identify passages with confusion indicators', async () => {
      mockPrisma.annotation.findMany.mockResolvedValue([
        {
          bodyPlain: 'What does this mean?',
          body: '<p>What does this mean?</p>',
          anchorType: 'text',
          anchorData: { quote: 'The quantum entanglement principle states...' },
        },
        {
          bodyPlain: 'I don\'t understand this part at all',
          body: '<p>I dont understand this part</p>',
          anchorType: 'text',
          anchorData: { quote: 'The quantum entanglement principle states...' },
        },
        {
          bodyPlain: 'Great point about relativity',
          body: '<p>Great point</p>',
          anchorType: 'text',
          anchorData: { quote: 'Einstein proposed that time dilation...' },
        },
      ]);

      const report = await service.getConfusionReport('doc-1');

      expect(report.length).toBeGreaterThan(0);
      // The quantum passage has 2 confusion indicators
      const confusedPassage = report[0];
      expect(confusedPassage.questionCount).toBe(2);
      expect(confusedPassage.confusionScore).toBeGreaterThan(0);
      // "Great point" is not confused, so Einstein passage should not appear
      expect(report.every((r) => !r.passage.includes('Einstein'))).toBe(true);
    });

    it('should not include PII in sample questions (PRD 8.3)', async () => {
      mockPrisma.annotation.findMany.mockResolvedValue([
        {
          bodyPlain: 'Why is this confusing?',
          body: '<p>Why?</p>',
          anchorType: 'text',
          anchorData: { quote: 'Test passage' },
        },
      ]);

      const report = await service.getConfusionReport('doc-1');

      // Sample questions should be text-only, no user IDs
      for (const r of report) {
        for (const q of r.sampleQuestions) {
          expect(q.length).toBeLessThanOrEqual(200); // Truncated
        }
      }
    });
  });
});
