import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  BedrockRuntimeClient,
  InvokeModelCommand,
} from '@aws-sdk/client-bedrock-runtime';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

/**
 * AI service using AWS Bedrock (Claude).
 *
 * PRD Section 8:
 *  - AI Coaching for Students (8.1): real-time quality feedback
 *  - AI-Assisted Instructor Feedback (8.2): auto-scoring, confusion report
 *  - AI Implementation Notes (8.3):
 *    • Use AWS Bedrock (Claude) for NLP
 *    • All AI processing uses ONLY the annotation text — no student PII sent
 *    • AI features must be opt-in per course (instructor setting)
 *    • AI model must NOT be trained on UW student data
 *    • Provide transparency: students can see AI quality score breakdown
 *    • Log all AI interactions for auditability
 */
@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private client: BedrockRuntimeClient | null = null;
  private readonly model: string;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {
    this.model = this.config.get<string>('AI_MODEL', 'anthropic.claude-sonnet-4-20250514');
    this.initClient();
  }

  private initClient() {
    const env = this.config.get<string>('NODE_ENV', 'development');
    if (env === 'test') {
      this.logger.log('Bedrock client skipped in test environment');
      return;
    }

    const region = this.config.get<string>('AWS_REGION', 'us-west-2');
    try {
      this.client = new BedrockRuntimeClient({ region });
      this.logger.log(`Bedrock client initialized (region: ${region}, model: ${this.model})`);
    } catch (err) {
      this.logger.warn('Bedrock client initialization failed — AI features disabled');
    }
  }

  // =========================================================================
  // AI COACHING FOR STUDENTS (PRD 8.1)
  // =========================================================================

  /**
   * Provide real-time annotation quality feedback.
   *
   * PRD 8.1:
   *  - Non-intrusive suggestions
   *  - Quality scoring: depth of analysis, evidence use, engagement, relevance
   *  - Does NOT auto-generate annotations (academic integrity)
   *  - Only uses annotation text — NO student PII
   */
  async getCoachingFeedback(
    annotationId: string,
    userId: string,
  ): Promise<{
    qualityScore: number;
    breakdown: Record<string, number>;
    suggestions: string[];
  }> {
    const annotation = await this.prisma.annotation.findUnique({
      where: { id: annotationId },
      select: {
        bodyPlain: true,
        body: true,
        wordCount: true,
        assignmentId: true,
        assignment: {
          select: {
            aiCoachingEnabled: true,
            instructions: true,
            courseId: true,
            course: { select: { settings: true } },
          },
        },
      },
    });

    if (!annotation) throw new Error('Annotation not found');

    // Check opt-in (PRD 8.3: opt-in per course)
    if (!annotation.assignment?.aiCoachingEnabled) {
      throw new Error('AI coaching is not enabled for this assignment');
    }

    // Only send annotation text — NO PII (PRD 8.3)
    const annotationText = annotation.bodyPlain || this.stripHtml(annotation.body);
    const assignmentInstructions = annotation.assignment?.instructions || '';

    const prompt = this.buildCoachingPrompt(annotationText, assignmentInstructions);
    const response = await this.invokeModel(prompt);

    let result: any;
    try {
      result = JSON.parse(response);
    } catch {
      result = {
        qualityScore: 0.5,
        breakdown: { depth: 0.5, evidence: 0.5, engagement: 0.5, relevance: 0.5 },
        suggestions: ['Unable to parse AI response'],
      };
    }

    // Update annotation with AI quality score
    const score = Math.min(1, Math.max(0, result.qualityScore || 0.5));
    await this.prisma.annotation.update({
      where: { id: annotationId },
      data: { aiQualityScore: score },
    });

    // Audit log (PRD 8.3: log all AI interactions)
    await this.auditService.log({
      userId,
      action: 'ai.coaching_feedback',
      resourceType: 'annotation',
      resourceId: annotationId,
      metadata: {
        model: this.model,
        qualityScore: score,
        textLength: annotationText.length,
      },
    });

    return {
      qualityScore: score,
      breakdown: result.breakdown || {},
      suggestions: result.suggestions || [],
    };
  }

  // =========================================================================
  // AI AUTO-SCORING FOR INSTRUCTORS (PRD 8.2)
  // =========================================================================

  /**
   * AI-suggested grades based on configurable rubric.
   *
   * PRD 8.2:
   *  - Auto-scoring based on configurable rubric criteria
   *  - Batch grading assistance: instructor reviews AI-suggested scores
   *  - Grades sync to Canvas gradebook via AGS
   */
  async autoScore(
    assignmentId: string,
    rubric: {
      quantity: { weight: number; minAnnotations: number };
      quality: { weight: number; minAvgWordCount: number };
      timeliness: { weight: number };
      peerInteraction: { weight: number; minReplies: number };
    },
    userId: string,
  ): Promise<Array<{
    studentId: string;
    displayName: string;
    score: number;
    maxScore: number;
    breakdown: Record<string, number>;
  }>> {
    const assignment = await this.prisma.assignment.findUnique({
      where: { id: assignmentId },
      include: {
        course: { select: { id: true, settings: true } },
      },
    });

    if (!assignment) throw new Error('Assignment not found');
    if (!assignment.aiScoringEnabled) {
      throw new Error('AI scoring is not enabled for this assignment');
    }

    const maxScore = Number(assignment.pointsPossible) || 100;

    // Get all students and their annotations
    const enrollments = await this.prisma.enrollment.findMany({
      where: { courseId: assignment.courseId, active: true, role: 'student' },
      include: { user: { select: { id: true, displayName: true } } },
    });

    const results = [];

    for (const enrollment of enrollments) {
      const annotations = await this.prisma.annotation.findMany({
        where: {
          assignmentId,
          authorId: enrollment.userId,
          deletedAt: null,
        },
        select: {
          id: true,
          wordCount: true,
          createdAt: true,
          parentId: true,
          aiQualityScore: true,
        },
      });

      // Calculate rubric scores
      const annotationCount = annotations.filter((a) => !a.parentId).length;
      const replies = annotations.filter((a) => a.parentId).length;
      const avgWordCount = annotations.length
        ? annotations.reduce((sum, a) => sum + (a.wordCount || 0), 0) / annotations.length
        : 0;

      // Quantity score
      const quantityScore = Math.min(1, annotationCount / (rubric.quantity.minAnnotations || 5));

      // Quality score (avg word count + AI quality if available)
      const qualityByLength = Math.min(1, avgWordCount / (rubric.quality.minAvgWordCount || 50));
      const avgAiScore = annotations.filter((a) => a.aiQualityScore !== null).length
        ? annotations
            .filter((a) => a.aiQualityScore !== null)
            .reduce((sum, a) => sum + Number(a.aiQualityScore), 0) /
          annotations.filter((a) => a.aiQualityScore !== null).length
        : qualityByLength;
      const qualityScore = (qualityByLength + avgAiScore) / 2;

      // Timeliness score
      const beforeDeadline = assignment.dueDate
        ? annotations.filter((a) => a.createdAt <= assignment.dueDate!).length
        : annotations.length;
      const timelinessScore = annotations.length ? beforeDeadline / annotations.length : 0;

      // Peer interaction score
      const peerScore = Math.min(1, replies / (rubric.peerInteraction.minReplies || 2));

      // Weighted total
      const totalWeight =
        rubric.quantity.weight + rubric.quality.weight + rubric.timeliness.weight + rubric.peerInteraction.weight;
      const weightedScore =
        (quantityScore * rubric.quantity.weight +
          qualityScore * rubric.quality.weight +
          timelinessScore * rubric.timeliness.weight +
          peerScore * rubric.peerInteraction.weight) /
        (totalWeight || 1);

      const finalScore = Math.round(weightedScore * maxScore * 100) / 100;

      results.push({
        studentId: enrollment.userId,
        displayName: enrollment.user.displayName,
        score: finalScore,
        maxScore,
        breakdown: {
          quantity: Math.round(quantityScore * 100) / 100,
          quality: Math.round(qualityScore * 100) / 100,
          timeliness: Math.round(timelinessScore * 100) / 100,
          peerInteraction: Math.round(peerScore * 100) / 100,
        },
      });
    }

    // Audit log
    await this.auditService.log({
      userId,
      action: 'ai.auto_score',
      resourceType: 'assignment',
      resourceId: assignmentId,
      metadata: { model: this.model, studentCount: results.length, rubric },
    });

    return results;
  }

  // =========================================================================
  // AI CONFUSION REPORT (PRD 8.2)
  // =========================================================================

  /**
   * Identify passages where students expressed confusion.
   *
   * PRD 8.2:
   *  - "Confusion report": identify passages where students expressed
   *    confusion or asked many questions
   */
  async getConfusionReport(
    documentId: string,
    assignmentId?: string,
  ): Promise<Array<{
    passage: string;
    confusionScore: number;
    annotationCount: number;
    questionCount: number;
    sampleQuestions: string[];
  }>> {
    const where: any = { documentId, deletedAt: null, parentId: null };
    if (assignmentId) where.assignmentId = assignmentId;

    const annotations = await this.prisma.annotation.findMany({
      where,
      select: {
        bodyPlain: true,
        body: true,
        anchorType: true,
        anchorData: true,
      },
    });

    // Group by anchor region and detect confusion indicators
    const regions: Record<string, {
      texts: string[];
      questions: string[];
      count: number;
      quote: string;
    }> = {};

    for (const ann of annotations) {
      const text = ann.bodyPlain || this.stripHtml(ann.body);
      const anchorData = ann.anchorData as any;
      const quote = anchorData?.quote?.slice(0, 100) || 'Unknown passage';
      const key = quote.slice(0, 50);

      if (!regions[key]) {
        regions[key] = { texts: [], questions: [], count: 0, quote };
      }
      regions[key].count++;
      regions[key].texts.push(text);

      // Detect confusion indicators: questions, confusion keywords
      if (
        text.includes('?') ||
        /\b(confus|unclear|don't understand|doesn't make sense|what does|why does|how does|help)\b/i.test(text)
      ) {
        regions[key].questions.push(text);
      }
    }

    // Build the report
    const report = Object.values(regions)
      .filter((r) => r.questions.length > 0)
      .map((r) => ({
        passage: r.quote,
        confusionScore: Math.min(1, r.questions.length / Math.max(1, r.count)),
        annotationCount: r.count,
        questionCount: r.questions.length,
        // Only send text snippets, no PII (PRD 8.3)
        sampleQuestions: r.questions.slice(0, 3).map((q) => q.slice(0, 200)),
      }))
      .sort((a, b) => b.confusionScore - a.confusionScore);

    return report;
  }

  // =========================================================================
  // Bedrock invocation (PRD 8.3)
  // =========================================================================

  private async invokeModel(prompt: string): Promise<string> {
    if (!this.client) {
      this.logger.warn('Bedrock client not available — returning fallback');
      return JSON.stringify({
        qualityScore: 0.5,
        breakdown: { depth: 0.5, evidence: 0.5, engagement: 0.5, relevance: 0.5 },
        suggestions: ['AI service unavailable'],
      });
    }

    const body = JSON.stringify({
      anthropic_version: 'bedrock-2023-05-31',
      max_tokens: 1024,
      messages: [{ role: 'user', content: prompt }],
    });

    const command = new InvokeModelCommand({
      modelId: this.model,
      contentType: 'application/json',
      accept: 'application/json',
      body: new TextEncoder().encode(body),
    });

    const response = await this.client.send(command);
    const responseBody = JSON.parse(new TextDecoder().decode(response.body));
    return responseBody.content?.[0]?.text || '{}';
  }

  private buildCoachingPrompt(annotationText: string, instructions: string): string {
    return `You are an academic writing coach. Evaluate this student annotation for quality.

Assignment context: ${instructions || 'General annotation assignment'}

Student annotation text (this is the ONLY data — no personally identifiable information is included):
"${annotationText}"

Respond with a JSON object ONLY (no markdown, no explanation):
{
  "qualityScore": <0.0 to 1.0>,
  "breakdown": {
    "depth": <0.0 to 1.0 — depth of analysis>,
    "evidence": <0.0 to 1.0 — use of evidence/examples>,
    "engagement": <0.0 to 1.0 — engagement with the text>,
    "relevance": <0.0 to 1.0 — relevance to the assignment>
  },
  "suggestions": [<1-3 brief, constructive suggestions for improvement>]
}`;
  }

  private stripHtml(html: string): string {
    return html.replace(/<[^>]*>/g, '').trim();
  }
}
