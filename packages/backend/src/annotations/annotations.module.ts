import { Module } from '@nestjs/common';
import { AnnotationsService } from './annotations.service';
import { AnnotationsController } from './annotations.controller';
import { AnnotationsGateway } from '../gateway/annotations.gateway';

@Module({
  controllers: [AnnotationsController],
  providers: [AnnotationsService, AnnotationsGateway],
  exports: [AnnotationsService, AnnotationsGateway],
})
export class AnnotationsModule {}
