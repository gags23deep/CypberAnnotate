import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Auth service for user lookups after JWT validation.
 *
 * PRD 4.2: Users authenticate solely through LTI launch — no separate accounts.
 * PRD 10.7: Role-based access control mapped from Canvas roles.
 */
@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

  async findUserById(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
    });
  }

  async findUserWithEnrollments(id: string, courseId?: string) {
    return this.prisma.user.findUnique({
      where: { id },
      include: {
        enrollments: courseId
          ? { where: { courseId, active: true } }
          : { where: { active: true } },
      },
    });
  }
}
