import { Module, OnModuleInit } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { LtiService } from './lti.service';
import { LtiController } from './lti.controller';
import { DeepLinkingService } from './deep-linking.service';
import { NrpsService } from './nrps.service';
import { AgsService } from './ags.service';
import { GradeEventsService } from './grade-events.service';

@Module({
  imports: [ConfigModule],
  controllers: [LtiController],
  providers: [LtiService, DeepLinkingService, NrpsService, AgsService, GradeEventsService],
  exports: [LtiService, NrpsService, AgsService, GradeEventsService],
})
export class LtiModule implements OnModuleInit {
  constructor(
    private readonly ltiService: LtiService,
    private readonly nrpsService: NrpsService,
  ) {}

  async onModuleInit() {
    // Wire NrpsService into LtiService to enable auto-sync on launch
    // (avoids circular DI: NrpsService → LtiService → NrpsService)
    this.ltiService.setNrpsService(this.nrpsService);
    await this.ltiService.initialize();
  }
}
