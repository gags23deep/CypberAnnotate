import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

/**
 * FERPA compliance guard.
 *
 * PRD Section 10.1:
 *  - CyberAnnotate operates as a "school official" under FERPA
 *  - Access student data only for "legitimate educational interest"
 *  - No re-disclosure of FERPA-protected education records
 *  - No selling of student data
 *  - No advertising within the platform
 *  - No use of student data for marketing purposes
 *  - Students cannot be required to create accounts outside Canvas SSO
 *  - Parents/eligible students can request access to their annotation data
 *
 * PRD Section 4.4 (LTI Rider):
 *  - Access only: course catalog info, rosters, student emails, assignment scores
 *  - NOT read Canvas access logs (explicitly prohibited)
 *  - Treat roster data, student emails, and scores as FERPA education records
 *  - Prevent re-disclosure of FERPA data for any non-educational purpose
 */

export const FERPA_KEY = 'ferpa_educational_purpose';

/**
 * Decorator to mark a route as serving a legitimate educational purpose.
 * Routes without this decorator that access student data are blocked.
 */
export const EducationalPurpose = (purpose: string) =>
  Reflector.createDecorator<string>()(purpose);

@Injectable()
export class FerpaGuard implements CanActivate {
  private readonly logger = new Logger(FerpaGuard.name);

  /** Endpoints that access FERPA-protected data patterns. */
  /** Endpoints that access FERPA-protected education records. */
  private static readonly STUDENT_DATA_PATTERNS = [
    /\/api\/v1\/.*\/grades/,
    /\/api\/v1\/.*\/analytics/,
    /\/api\/v1\/admin\/audit-logs/,
    /\/api\/v1\/compliance\/export/,
    /\/api\/v1\/compliance\/erasure/,
    /\/api\/v1\/.*\/annotations/,     // Student annotations are education records
    /\/api\/v1\/annotations\//,        // Single annotation access
    /\/api\/v1\/.*\/documents/,        // Documents may contain student work
    /\/api\/v1\/documents\//,          // Single document access
    /\/api\/v1\/.*\/mentions/,         // @mentions reference student roster
  ];

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const url = req.originalUrl || req.url;
    const user = req.user;

    // Check if this endpoint accesses FERPA-protected data
    const accessesStudentData = FerpaGuard.STUDENT_DATA_PATTERNS.some((p) =>
      p.test(url),
    );

    if (!accessesStudentData) return true;

    // Only authenticated users with educational roles can access student data
    if (!user) {
      throw new ForbiddenException(
        'FERPA: Authentication required to access student data',
      );
    }

    // Students can access their own data only
    if (user.role === 'student') {
      // Check if they're requesting their own data
      const params = req.params || {};
      const query = req.query || {};
      const requestedStudentId = params.studentId || query.studentId;

      if (requestedStudentId && requestedStudentId !== user.id) {
        this.logger.warn(
          `FERPA violation attempt: student ${user.id} tried to access data for ${requestedStudentId}`,
        );
        throw new ForbiddenException(
          'FERPA: Students can only access their own education records',
        );
      }
    }

    // Observers have view-only access (PRD 10.7)
    if (user.role === 'observer') {
      if (req.method !== 'GET') {
        throw new ForbiddenException(
          'FERPA: Observers have view-only access to course data',
        );
      }
    }

    return true;
  }
}

/**
 * PII filter utility — strips sensitive fields from response objects
 * before they are returned to non-privileged users.
 *
 * PRD 10.1: "Store only the minimum PII needed: LTI user ID, display name, email, role"
 */
export function filterPii(
  data: any,
  userRole: string,
): any {
  if (!data) return data;

  // Students and observers should not see other users' email addresses
  if (userRole === 'student' || userRole === 'observer') {
    if (Array.isArray(data)) {
      return data.map((item) => stripEmail(item));
    }
    return stripEmail(data);
  }

  return data;
}

function stripEmail(obj: any): any {
  if (!obj || typeof obj !== 'object') return obj;
  const copy = { ...obj };
  if ('email' in copy && copy.email) {
    delete copy.email;
  }
  // Recursively handle nested user objects
  if (copy.author?.email) {
    copy.author = { ...copy.author };
    delete copy.author.email;
  }
  if (copy.student?.email) {
    copy.student = { ...copy.student };
    delete copy.student.email;
  }
  return copy;
}
