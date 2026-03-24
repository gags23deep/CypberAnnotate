import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { SearchService } from './search.service';

@ApiTags('search')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('api/v1/search')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get()
  @ApiOperation({ summary: 'Full-text search annotations' })
  async search(
    @Query('q') query: string,
    @Query('courseId') courseId?: string,
    @Query('documentId') documentId?: string,
    @Query('assignmentId') assignmentId?: string,
    @Query('authorId') authorId?: string,
    @Query('layer') layer?: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    if (!query) return { hits: [], total: 0 };

    return this.searchService.search({
      query,
      courseId,
      documentId,
      assignmentId,
      authorId,
      layer,
      limit: limit ? parseInt(limit, 10) : 20,
      offset: offset ? parseInt(offset, 10) : 0,
    });
  }
}
