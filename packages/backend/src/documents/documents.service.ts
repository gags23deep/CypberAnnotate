import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateDocumentDto, DocType } from './dto/create-document.dto';

/**
 * Documents service — manages annotatable content.
 *
 * PRD Sections 5.1–5.4:
 *  - Text/HTML, PDF, web URL, audio, video
 *  - Web URL annotation with page snapshot (PRD 5.3)
 */
@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async create(courseId: string, userId: string, dto: CreateDocumentDto) {
    // For web URLs, snapshot the page content (PRD 5.3)
    let metadata = dto.metadata || {};
    if (dto.docType === DocType.URL && dto.sourceUrl) {
      metadata = {
        ...metadata,
        snapshotTakenAt: new Date().toISOString(),
        originalUrl: dto.sourceUrl,
      };
    }

    return this.prisma.document.create({
      data: {
        courseId,
        createdBy: userId,
        title: dto.title,
        docType: dto.docType,
        sourceUrl: dto.sourceUrl,
        s3Key: dto.s3Key,
        fileSizeBytes: dto.fileSizeBytes,
        pageCount: dto.pageCount,
        durationSeconds: dto.durationSeconds,
        metadata,
      },
    });
  }

  async findByCourse(courseId: string) {
    return this.prisma.document.findMany({
      where: { courseId },
      orderBy: { createdAt: 'desc' },
      include: {
        creator: { select: { id: true, displayName: true } },
      },
    });
  }

  async findOne(id: string) {
    const doc = await this.prisma.document.findUnique({
      where: { id },
      include: {
        creator: { select: { id: true, displayName: true } },
      },
    });
    if (!doc) throw new NotFoundException('Document not found');
    return doc;
  }

  async remove(id: string) {
    await this.findOne(id);
    await this.prisma.document.delete({ where: { id } });
    return { deleted: true };
  }

  /**
   * Snapshot a web page for annotation (PRD 5.3).
   * Stores a cached copy of the web page at annotation time.
   * In production this would use a headless browser or readability parser;
   * for now we store the URL and metadata.
   */
  async createWebSnapshot(
    courseId: string,
    userId: string,
    url: string,
    title: string,
  ) {
    return this.create(courseId, userId, {
      title,
      docType: DocType.URL,
      sourceUrl: url,
      metadata: {
        snapshotTakenAt: new Date().toISOString(),
        originalUrl: url,
      },
    });
  }
}
