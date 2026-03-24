import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CurrentUser, AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { AnnotationsService } from './annotations.service';
import { CreateAnnotationDto } from './dto/create-annotation.dto';
import { UpdateAnnotationDto } from './dto/update-annotation.dto';
import { QueryAnnotationsDto } from './dto/query-annotations.dto';
import { AnnotationsGateway } from '../gateway/annotations.gateway';

/**
 * Annotation CRUD endpoints — PRD Section 13.2.
 *
 * GET    /api/v1/documents/:docId/annotations
 * POST   /api/v1/documents/:docId/annotations
 * GET    /api/v1/annotations/:id
 * PUT    /api/v1/annotations/:id
 * DELETE /api/v1/annotations/:id
 * POST   /api/v1/annotations/:id/reply
 * POST   /api/v1/annotations/:id/resolve
 */
@ApiTags('annotations')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('api/v1')
export class AnnotationsController {
  constructor(
    private readonly annotationsService: AnnotationsService,
    private readonly gateway: AnnotationsGateway,
  ) {}

  // GET /api/v1/documents/:docId/annotations?layer=public&assignment=:id
  @Get('documents/:docId/annotations')
  @ApiOperation({ summary: 'List annotations for a document' })
  async findByDocument(
    @Param('docId') docId: string,
    @Query() query: QueryAnnotationsDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.annotationsService.findByDocument(docId, query, user);
  }

  // POST /api/v1/documents/:docId/annotations
  @Post('documents/:docId/annotations')
  @ApiOperation({ summary: 'Create an annotation' })
  async create(
    @Param('docId') docId: string,
    @Body() dto: CreateAnnotationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    dto.documentId = docId;
    const annotation = await this.annotationsService.create(dto, user);

    // Broadcast to all viewers of this document (PRD 6.4)
    this.gateway.broadcastAnnotationCreated(docId, annotation);

    return annotation;
  }

  // GET /api/v1/annotations/:id
  @Get('annotations/:id')
  @ApiOperation({ summary: 'Get a single annotation' })
  async findOne(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.annotationsService.findOne(id, user);
  }

  // PUT /api/v1/annotations/:id
  @Put('annotations/:id')
  @ApiOperation({ summary: 'Update an annotation' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateAnnotationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const annotation = await this.annotationsService.update(id, dto, user);

    this.gateway.broadcastAnnotationUpdated(annotation.documentId, annotation);

    return annotation;
  }

  // DELETE /api/v1/annotations/:id
  @Delete('annotations/:id')
  @ApiOperation({ summary: 'Soft-delete an annotation' })
  async remove(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const existing = await this.annotationsService.findOne(id, user);
    const result = await this.annotationsService.remove(id, user);

    this.gateway.broadcastAnnotationDeleted(existing.documentId, id);

    return result;
  }

  // POST /api/v1/annotations/:id/reply
  @Post('annotations/:id/reply')
  @ApiOperation({ summary: 'Reply to an annotation (threaded discussion)' })
  async reply(
    @Param('id') parentId: string,
    @Body() dto: CreateAnnotationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const annotation = await this.annotationsService.reply(parentId, dto, user);

    this.gateway.broadcastAnnotationReplied(annotation.documentId, annotation);

    return annotation;
  }

  // POST /api/v1/annotations/:id/resolve
  @Post('annotations/:id/resolve')
  @ApiOperation({ summary: 'Resolve/close an annotation thread (instructor only)' })
  async resolve(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const annotation = await this.annotationsService.resolve(id, user);

    this.gateway.broadcastAnnotationResolved(annotation.documentId, annotation);

    return annotation;
  }

  // GET /api/v1/courses/:courseId/mentions?q=search
  @Get('courses/:courseId/mentions')
  @ApiOperation({ summary: '@mention autocomplete from course roster' })
  async mentionSearch(
    @Param('courseId') courseId: string,
    @Query('q') query: string,
  ) {
    return this.annotationsService.searchRosterForMentions(courseId, query || '');
  }
}
