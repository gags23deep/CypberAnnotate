import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Instructor & Student analytics service.
 *
 * PRD Section 7.1 — Instructor Dashboard:
 *  - Per-student annotation count and engagement metrics
 *  - Annotation quality indicators (word count, evidence of critical thinking)
 *  - Heatmap visualization: annotation density overlay on the document
 *  - Participation timeline: when students annotated
 *  - Export reports as CSV and PDF
 *  - Filter by assignment, date range, student, group
 *  - At-a-glance view: who has/hasn't started annotating
 *
 * PRD Section 7.3 — Student Analytics:
 *  - Personal annotation history across all courses
 *  - Progress indicators for current assignments
 *  - Peer comparison (anonymized)
 */
@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(private readonly prisma: PrismaService) {}

  // =========================================================================
  // INSTRUCTOR DASHBOARD (PRD 7.1)
  // =========================================================================

  /**
   * Per-student annotation metrics for an assignment or course.
   */
  async getStudentMetrics(
    courseId: string,
    assignmentId?: string,
    groupId?: string,
    studentId?: string,
  ) {
    const enrollmentWhere: any = { courseId, active: true, role: 'student' };
    if (studentId) enrollmentWhere.userId = studentId;

    const enrollments = await this.prisma.enrollment.findMany({
      where: enrollmentWhere,
      include: { user: { select: { id: true, displayName: true } } },
    });

    const annotationWhere: any = {
      deletedAt: null,
      document: { courseId },
    };
    if (assignmentId) annotationWhere.assignmentId = assignmentId;
    if (groupId) annotationWhere.groupId = groupId;

    const annotations = await this.prisma.annotation.groupBy({
      by: ['authorId'],
      where: annotationWhere,
      _count: { id: true },
      _avg: { wordCount: true },
      _max: { createdAt: true },
    });

    const annotationMap = new Map(
      annotations.map((a) => [a.authorId, a]),
    );

    return enrollments.map((e) => {
      const stats = annotationMap.get(e.userId);
      return {
        studentId: e.userId,
        displayName: e.user.displayName,
        annotationCount: stats?._count.id || 0,
        avgWordCount: Math.round(Number(stats?._avg.wordCount) || 0),
        lastActivity: stats?._max.createdAt || null,
        hasStarted: !!stats,
      };
    });
  }

  /**
   * Annotation density heatmap data for a document.
   * Returns annotation counts bucketed by anchor position.
   */
  async getHeatmapData(documentId: string, assignmentId?: string) {
    const where: any = { documentId, deletedAt: null, parentId: null };
    if (assignmentId) where.assignmentId = assignmentId;

    const annotations = await this.prisma.annotation.findMany({
      where,
      select: {
        id: true,
        anchorType: true,
        anchorData: true,
        highlightColor: true,
      },
    });

    // Bucket by page/offset ranges
    const buckets: Record<string, number> = {};
    for (const ann of annotations) {
      const data = ann.anchorData as any;
      let key: string;

      if (ann.anchorType === 'text') {
        // Bucket by 500-char ranges
        const bucket = Math.floor((data.startOffset || 0) / 500) * 500;
        key = `text:${bucket}-${bucket + 500}`;
      } else if (ann.anchorType === 'area' || ann.anchorType === 'page') {
        key = `page:${data.page || 1}`;
      } else if (ann.anchorType === 'timestamp') {
        // Bucket by 30-second ranges
        const bucket = Math.floor((data.startTime || 0) / 30) * 30;
        key = `time:${bucket}-${bucket + 30}`;
      } else {
        key = 'unknown';
      }

      buckets[key] = (buckets[key] || 0) + 1;
    }

    return {
      documentId,
      totalAnnotations: annotations.length,
      density: Object.entries(buckets)
        .map(([range, count]) => ({ range, count }))
        .sort((a, b) => b.count - a.count),
    };
  }

  /**
   * Participation timeline — when students annotated.
   */
  async getParticipationTimeline(
    courseId: string,
    assignmentId?: string,
    startDate?: Date,
    endDate?: Date,
  ) {
    const where: any = {
      deletedAt: null,
      document: { courseId },
    };
    if (assignmentId) where.assignmentId = assignmentId;
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = startDate;
      if (endDate) where.createdAt.lte = endDate;
    }

    const annotations = await this.prisma.annotation.findMany({
      where,
      select: { createdAt: true, authorId: true },
      orderBy: { createdAt: 'asc' },
    });

    // Group by day
    const timeline: Record<string, { date: string; count: number; uniqueStudents: Set<string> }> = {};
    for (const ann of annotations) {
      const day = ann.createdAt.toISOString().split('T')[0]!;
      if (!timeline[day]) {
        timeline[day] = { date: day, count: 0, uniqueStudents: new Set() };
      }
      timeline[day]!.count++;
      timeline[day]!.uniqueStudents.add(ann.authorId);
    }

    return Object.values(timeline).map((d) => ({
      date: d.date,
      annotationCount: d.count,
      activeStudents: d.uniqueStudents.size,
    }));
  }

  /**
   * Export data as CSV string.
   */
  async exportCsv(courseId: string, assignmentId?: string): Promise<string> {
    const metrics = await this.getStudentMetrics(courseId, assignmentId);

    const header = 'Student,Annotation Count,Avg Word Count,Last Activity,Started';
    const rows = metrics.map((m) =>
      [
        `"${m.displayName}"`,
        m.annotationCount,
        m.avgWordCount,
        m.lastActivity || 'N/A',
        m.hasStarted ? 'Yes' : 'No',
      ].join(','),
    );

    return [header, ...rows].join('\n');
  }

  /**
   * Export data as a simple HTML document suitable for PDF conversion.
   *
   * PRD 7.1: "Export reports as CSV and PDF"
   *
   * Returns an HTML string that the controller sends with Content-Type
   * text/html and Content-Disposition attachment. Browsers can print-to-PDF,
   * or a headless renderer (Puppeteer) can convert it server-side.
   */
  async exportPdf(courseId: string, assignmentId?: string): Promise<string> {
    const metrics = await this.getStudentMetrics(courseId, assignmentId);
    const total = metrics.reduce((s, m) => s + m.annotationCount, 0);
    const started = metrics.filter((m) => m.hasStarted).length;

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>CyberAnnotate Analytics Report</title>
  <style>
    body { font-family: system-ui, sans-serif; padding: 2rem; color: #111; }
    h1 { font-size: 1.5rem; }
    table { width: 100%; border-collapse: collapse; margin-top: 1rem; }
    th, td { border: 1px solid #ccc; padding: 0.5rem; text-align: left; }
    th { background: #f5f5f5; }
    .summary { display: flex; gap: 2rem; margin-bottom: 1rem; }
    .card { border: 1px solid #ccc; border-radius: 4px; padding: 1rem; }
    @media print { body { padding: 0; } }
  </style>
</head>
<body>
  <h1>CyberAnnotate Analytics Report</h1>
  <p>Generated: ${new Date().toISOString()}</p>
  <div class="summary">
    <div class="card"><strong>${metrics.length}</strong> Students</div>
    <div class="card"><strong>${started}</strong> Started</div>
    <div class="card"><strong>${total}</strong> Annotations</div>
  </div>
  <table>
    <thead><tr><th>Student</th><th>Annotations</th><th>Avg Words</th><th>Last Activity</th><th>Status</th></tr></thead>
    <tbody>
${metrics.map((m) => `      <tr><td>${m.displayName}</td><td>${m.annotationCount}</td><td>${m.avgWordCount}</td><td>${m.lastActivity ? new Date(m.lastActivity).toLocaleDateString() : '—'}</td><td>${m.hasStarted ? 'Started' : 'Not Started'}</td></tr>`).join('\n')}
    </tbody>
  </table>
</body>
</html>`;
  }

  // =========================================================================
  // STUDENT ANALYTICS (PRD 7.3)
  // =========================================================================

  /**
   * Personal annotation history across all courses.
   */
  async getStudentHistory(userId: string) {
    const annotations = await this.prisma.annotation.findMany({
      where: { authorId: userId, deletedAt: null },
      select: {
        id: true,
        body: true,
        createdAt: true,
        wordCount: true,
        aiQualityScore: true,
        document: { select: { id: true, title: true } },
        assignment: { select: { id: true, title: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    return annotations;
  }

  /**
   * Peer comparison — anonymized (PRD 7.3).
   */
  async getPeerComparison(userId: string, courseId: string, assignmentId?: string) {
    const where: any = {
      deletedAt: null,
      document: { courseId },
    };
    if (assignmentId) where.assignmentId = assignmentId;

    const allStats = await this.prisma.annotation.groupBy({
      by: ['authorId'],
      where,
      _count: { id: true },
    });

    const userCount = allStats.find((s) => s.authorId === userId)?._count.id || 0;
    const allCounts = allStats.map((s) => s._count.id);
    const avg = allCounts.length ? allCounts.reduce((a, b) => a + b, 0) / allCounts.length : 0;
    const sorted = [...allCounts].sort((a, b) => a - b);
    const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;

    return {
      yourCount: userCount,
      classAverage: Math.round(avg * 10) / 10,
      classMedian: median,
      totalStudents: allStats.length,
      percentile: allCounts.length
        ? Math.round((allCounts.filter((c) => c <= userCount).length / allCounts.length) * 100)
        : 0,
    };
  }
}
