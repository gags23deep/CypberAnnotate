import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { AuditService } from './audit.service';

/**
 * Global interceptor that automatically logs all API requests to the audit trail.
 *
 * PRD Section 10.8:
 *  - "Log ALL access to University Data (who, what, when, from where)"
 *
 * Applied globally in main.ts so every endpoint is audited without
 * manual instrumentation.
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly auditService: AuditService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const req = context.switchToHttp().getRequest();
    const method = req.method;
    const url = req.originalUrl || req.url;
    const user = req.user;
    const ip = req.ip || req.headers['x-forwarded-for'] || req.connection?.remoteAddress;
    const ua = req.headers['user-agent'];

    // Determine action from HTTP method + route
    const handler = context.getHandler().name;
    const controller = context.getClass().name;
    const action = `${method} ${url}`;

    // Determine resource type/id from route params
    const params = req.params || {};
    const resourceType = this.inferResourceType(url);
    const resourceId = params.id || params.docId || params.courseId || null;

    const res = context.switchToHttp().getResponse();

    return next.handle().pipe(
      tap({
        next: () => {
          // Log successful request with actual HTTP status code
          this.auditService.log({
            userId: user?.id || null,
            action,
            resourceType,
            resourceId,
            ipAddress: ip,
            userAgent: ua,
            metadata: {
              handler,
              controller,
              statusCode: res.statusCode || 200,
            },
          });
        },
        error: (err) => {
          // Log failed request
          this.auditService.log({
            userId: user?.id || null,
            action,
            resourceType,
            resourceId,
            ipAddress: ip,
            userAgent: ua,
            metadata: {
              handler,
              controller,
              statusCode: err.status || 500,
              error: err.message,
            },
          });
        },
      }),
    );
  }

  private inferResourceType(url: string): string | undefined {
    if (url.includes('/annotations')) return 'annotation';
    if (url.includes('/documents')) return 'document';
    if (url.includes('/assignments')) return 'assignment';
    if (url.includes('/grades')) return 'grade';
    if (url.includes('/courses')) return 'course';
    if (url.includes('/lti')) return 'lti';
    if (url.includes('/admin')) return 'admin';
    return undefined;
  }
}
