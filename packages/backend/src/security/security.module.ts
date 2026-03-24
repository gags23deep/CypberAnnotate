import { Module } from '@nestjs/common';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';

/**
 * Security module — rate limiting.
 *
 * PRD Section 10.6 / 13.1:
 *  - "Rate limiting on all API endpoints"
 *  - "100 req/min per user, 1000 req/min per institution"
 *
 * Other security middleware (helmet, CORS, CSP, CSRF, cookies) is
 * configured in main.ts because they must be applied before NestJS
 * middleware runs.
 */
@Module({
  imports: [
    ThrottlerModule.forRoot([
      {
        name: 'short',
        ttl: 1000,   // 1 second window
        limit: 10,   // Max 10 req/sec per IP
      },
      {
        name: 'medium',
        ttl: 60000,  // 1 minute window
        limit: 100,  // 100 req/min per user (PRD 13.1)
      },
      {
        name: 'long',
        ttl: 3600000, // 1 hour window
        limit: 3000,  // 3000 req/hour per IP
      },
    ]),
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class SecurityModule {}
