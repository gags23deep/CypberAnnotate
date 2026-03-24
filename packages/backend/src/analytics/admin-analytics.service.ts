import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Administration analytics — institution-wide metrics.
 *
 * PRD Section 7.2:
 *  - Central admin dashboard for UW-IT administrators
 *  - Institution-wide usage metrics across all courses
 *  - Department-level and campus-level aggregation (Seattle, Bothell, Tacoma)
 *  - License utilization tracking (active users vs. total)
 *  - Activity monitoring: view annotation activity across all courses
 *  - System health status: uptime, error rates, latency metrics
 */
@Injectable()
export class AdminAnalyticsService {
  private readonly logger = new Logger(AdminAnalyticsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Institution-wide overview metrics.
   */
  async getInstitutionMetrics(institutionId?: string) {
    const courseWhere = institutionId ? { institutionId } : {};

    const [userCount, activeUserCount, courseCount, annotationCount] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.enrollment.groupBy({
        by: ['userId'],
        where: { active: true, ...(institutionId ? { course: { institutionId } } : {}) },
      }).then((r) => r.length),
      this.prisma.course.count({ where: courseWhere }),
      this.prisma.annotation.count({ where: { deletedAt: null } }),
    ]);

    return {
      totalUsers: userCount,
      activeUsers: activeUserCount,
      totalCourses: courseCount,
      totalAnnotations: annotationCount,
      // License utilization (PRD 7.2)
      licenseUtilization: userCount > 0
        ? Math.round((activeUserCount / userCount) * 100)
        : 0,
    };
  }

  /**
   * Campus-level aggregation (PRD 7.2: Seattle, Bothell, Tacoma).
   */
  async getCampusBreakdown() {
    const courses = await this.prisma.course.findMany({
      select: { id: true, campus: true },
    });

    const courseIdsByCampus: Record<string, string[]> = {};
    for (const c of courses) {
      const campus = c.campus || 'unknown';
      if (!courseIdsByCampus[campus]) courseIdsByCampus[campus] = [];
      courseIdsByCampus[campus].push(c.id);
    }

    const result = [];
    for (const [campus, courseIds] of Object.entries(courseIdsByCampus)) {
      const [users, annotations] = await Promise.all([
        this.prisma.enrollment.groupBy({
          by: ['userId'],
          where: { courseId: { in: courseIds }, active: true },
        }).then((r) => r.length),
        this.prisma.annotation.count({
          where: { document: { courseId: { in: courseIds } }, deletedAt: null },
        }),
      ]);

      result.push({
        name: campus,
        courses: courseIds.length,
        users,
        annotations,
      });
    }

    return result;
  }

  /**
   * Department-level aggregation.
   */
  async getDepartmentBreakdown(campus?: string) {
    const where = campus ? { campus } : {};
    const courses = await this.prisma.course.findMany({
      where,
      select: { id: true, department: true },
    });

    const deptMap: Record<string, string[]> = {};
    for (const c of courses) {
      const dept = c.department || 'Unknown';
      if (!deptMap[dept]) deptMap[dept] = [];
      deptMap[dept].push(c.id);
    }

    return Object.entries(deptMap).map(([department, ids]) => ({
      department,
      courseCount: ids.length,
    }));
  }

  /**
   * Activity monitoring — recent annotation activity across all courses.
   */
  async getRecentActivity(limit = 50) {
    return this.prisma.annotation.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        createdAt: true,
        layer: true,
        author: { select: { id: true, displayName: true } },
        document: { select: { id: true, title: true, courseId: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }
}
