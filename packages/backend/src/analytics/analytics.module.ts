import { Module } from '@nestjs/common';
import { AnalyticsService } from './analytics.service';
import { AdminAnalyticsService } from './admin-analytics.service';
import { AnalyticsController } from './analytics.controller';

@Module({
  controllers: [AnalyticsController],
  providers: [AnalyticsService, AdminAnalyticsService],
  exports: [AnalyticsService, AdminAnalyticsService],
})
export class AnalyticsModule {}
