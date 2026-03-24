import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from './prisma/prisma.module';
import { LtiModule } from './lti/lti.module';
import { AuthModule } from './auth/auth.module';
import { AnnotationsModule } from './annotations/annotations.module';
import { DocumentsModule } from './documents/documents.module';
import { AuditModule } from './audit/audit.module';
import { SecurityModule } from './security/security.module';
import { ComplianceModule } from './compliance/compliance.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { AiModule } from './ai/ai.module';
import { NotificationsModule } from './notifications/notifications.module';
import { SearchModule } from './search/search.module';
import { RetentionModule } from './retention/retention.module';
import { FerpaGuard } from './compliance/ferpa.guard';
import { HealthController } from './health.controller';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.local', '.env'],
    }),
    PrismaModule,
    LtiModule,
    AuthModule,
    AnnotationsModule,
    DocumentsModule,
    AuditModule,
    SecurityModule,
    ComplianceModule,
    AnalyticsModule,
    AiModule,
    NotificationsModule,
    SearchModule,
    RetentionModule,
  ],
  controllers: [HealthController],
  providers: [
    // Global FERPA guard — checks all student data access (PRD 10.1)
    {
      provide: APP_GUARD,
      useClass: FerpaGuard,
    },
  ],
})
export class AppModule {}
