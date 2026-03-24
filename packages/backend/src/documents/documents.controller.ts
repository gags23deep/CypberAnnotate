import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser, AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { DocumentsService } from './documents.service';
import { CreateDocumentDto } from './dto/create-document.dto';

/**
 * Document endpoints — PRD Section 13.2.
 *
 * GET    /api/v1/courses/:courseId/documents
 * POST   /api/v1/courses/:courseId/documents
 * GET    /api/v1/documents/:id
 * DELETE /api/v1/documents/:id
 */
@ApiTags('documents')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('api/v1')
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Get('courses/:courseId/documents')
  @ApiOperation({ summary: 'List documents in a course' })
  async findByCourse(@Param('courseId') courseId: string) {
    return this.documentsService.findByCourse(courseId);
  }

  @Post('courses/:courseId/documents')
  @Roles('instructor', 'ta')
  @ApiOperation({ summary: 'Create/upload a document (instructor/TA only)' })
  async create(
    @Param('courseId') courseId: string,
    @Body() dto: CreateDocumentDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.documentsService.create(courseId, user.id, dto);
  }

  @Get('documents/:id')
  @ApiOperation({ summary: 'Get a document by ID' })
  async findOne(@Param('id') id: string) {
    return this.documentsService.findOne(id);
  }

  @Delete('documents/:id')
  @Roles('instructor')
  @ApiOperation({ summary: 'Delete a document (instructor only)' })
  async remove(@Param('id') id: string) {
    return this.documentsService.remove(id);
  }

  @Post('courses/:courseId/documents/web-snapshot')
  @Roles('instructor', 'ta')
  @ApiOperation({ summary: 'Create a web page snapshot for annotation (PRD 5.3)' })
  async createWebSnapshot(
    @Param('courseId') courseId: string,
    @Body() body: { url: string; title: string },
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.documentsService.createWebSnapshot(courseId, user.id, body.url, body.title);
  }
}
