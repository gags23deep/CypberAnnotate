import { Injectable, ForbiddenException, NotFoundException, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateAnnotationDto, AnnotationLayer } from './dto/create-annotation.dto';
import { UpdateAnnotationDto } from './dto/update-annotation.dto';
import { QueryAnnotationsDto } from './dto/query-annotations.dto';
import { AuthenticatedUser } from '../auth/decorators/current-user.decorator';

/**
 * Core annotation engine — CRUD + layers + threading + mentions.
 *
 * PRD Sections 5 & 6.
 */
@Injectable()
export class AnnotationsService {
  private readonly logger = new Logger(AnnotationsService.name);

  constructor(private readonly prisma: PrismaService) {}

  // -------------------------------------------------------------------------
  // CREATE  (PRD 5.1–5.5, 6.1)
  // -------------------------------------------------------------------------

  async create(dto: CreateAnnotationDto, user: AuthenticatedUser) {
    // Enforce layer permissions
    this.assertLayerPermission(dto.layer, user);

    const wordCount = (dto.bodyPlain || dto.body || '').split(/\s+/).filter(Boolean).length;

    const annotation = await this.prisma.annotation.create({
      data: {
        documentId: dto.documentId,
        assignmentId: dto.assignmentId,
        authorId: user.id,
        parentId: dto.parentId,
        layer: dto.layer,
        groupId: dto.groupId,
        anchorType: dto.anchorType,
        anchorData: dto.anchorData,
        body: dto.body,
        bodyPlain: dto.bodyPlain,
        mediaUrl: dto.mediaUrl,
        mediaType: dto.mediaType,
        mediaDurationSeconds: dto.mediaDurationSeconds,
        highlightColor: dto.highlightColor || '#FFEB3B',
        wordCount,
      },
      include: {
        author: { select: { id: true, displayName: true, avatarUrl: true } },
        replies: false,
      },
    });

    // Process @mentions
    if (dto.mentionUserIds?.length) {
      await this.createMentions(annotation.id, dto.mentionUserIds);
    }

    return annotation;
  }

  // -------------------------------------------------------------------------
  // READ — list for a document (PRD 5.6, 13.2)
  // -------------------------------------------------------------------------

  async findByDocument(
    documentId: string,
    query: QueryAnnotationsDto,
    user: AuthenticatedUser,
  ) {
    const where: any = {
      documentId,
      deletedAt: null,
      parentId: null, // Top-level only; replies are nested
    };

    // Layer filtering (PRD 5.6)
    if (query.layer) {
      where.layer = query.layer;
    } else {
      // Return layers the user is allowed to see
      where.OR = this.visibleLayerFilters(user);
    }

    if (query.assignmentId) {
      where.assignmentId = query.assignmentId;
    }
    if (query.groupId) {
      where.groupId = query.groupId;
    }

    // Cursor-based pagination (PRD 13.1)
    const findArgs: any = {
      where,
      take: query.limit || 50,
      orderBy: { createdAt: 'asc' },
      include: {
        author: { select: { id: true, displayName: true, avatarUrl: true } },
        mentions: {
          include: {
            mentionedUser: { select: { id: true, displayName: true } },
          },
        },
        replies: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'asc' },
          include: {
            author: { select: { id: true, displayName: true, avatarUrl: true } },
            mentions: {
              include: {
                mentionedUser: { select: { id: true, displayName: true } },
              },
            },
            // 5 levels of nesting (PRD 6.1 — minimum 5 levels)
            replies: {
              where: { deletedAt: null },
              orderBy: { createdAt: 'asc' },
              include: {
                author: { select: { id: true, displayName: true, avatarUrl: true } },
                replies: {
                  where: { deletedAt: null },
                  orderBy: { createdAt: 'asc' },
                  include: {
                    author: { select: { id: true, displayName: true, avatarUrl: true } },
                    replies: {
                      where: { deletedAt: null },
                      orderBy: { createdAt: 'asc' },
                      include: {
                        author: { select: { id: true, displayName: true, avatarUrl: true } },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    };

    if (query.cursor) {
      findArgs.skip = 1;
      findArgs.cursor = { id: query.cursor };
    }

    const annotations = await this.prisma.annotation.findMany(findArgs);
    const nextCursor =
      annotations.length === (query.limit || 50)
        ? annotations[annotations.length - 1]?.id
        : null;

    return { data: annotations, nextCursor };
  }

  // -------------------------------------------------------------------------
  // READ — single annotation
  // -------------------------------------------------------------------------

  async findOne(id: string, user: AuthenticatedUser) {
    const annotation = await this.prisma.annotation.findUnique({
      where: { id },
      include: {
        author: { select: { id: true, displayName: true, avatarUrl: true } },
        mentions: {
          include: {
            mentionedUser: { select: { id: true, displayName: true } },
          },
        },
        replies: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'asc' },
          include: {
            author: { select: { id: true, displayName: true, avatarUrl: true } },
          },
        },
      },
    });

    if (!annotation || annotation.deletedAt) {
      throw new NotFoundException('Annotation not found');
    }
    this.assertCanView(annotation, user);

    // Filter nested replies by layer visibility (PRD 5.6)
    if (annotation.replies) {
      annotation.replies = annotation.replies.filter((reply: any) => {
        try {
          this.assertCanView(reply, user);
          return true;
        } catch {
          return false;
        }
      });
    }

    return annotation;
  }

  // -------------------------------------------------------------------------
  // UPDATE  (PRD 13.2)
  // -------------------------------------------------------------------------

  async update(id: string, dto: UpdateAnnotationDto, user: AuthenticatedUser) {
    const existing = await this.prisma.annotation.findUnique({ where: { id } });
    if (!existing || existing.deletedAt) {
      throw new NotFoundException('Annotation not found');
    }
    if (existing.authorId !== user.id && !this.isInstructorOrAbove(user)) {
      throw new ForbiddenException('You can only edit your own annotations');
    }

    const wordCount = dto.body
      ? (dto.bodyPlain || dto.body).split(/\s+/).filter(Boolean).length
      : undefined;

    const annotation = await this.prisma.annotation.update({
      where: { id },
      data: {
        ...(dto.body !== undefined && { body: dto.body }),
        ...(dto.bodyPlain !== undefined && { bodyPlain: dto.bodyPlain }),
        ...(dto.highlightColor !== undefined && { highlightColor: dto.highlightColor }),
        ...(wordCount !== undefined && { wordCount }),
      },
      include: {
        author: { select: { id: true, displayName: true, avatarUrl: true } },
      },
    });

    // Re-process @mentions
    if (dto.mentionUserIds) {
      await this.prisma.annotationMention.deleteMany({ where: { annotationId: id } });
      if (dto.mentionUserIds.length) {
        await this.createMentions(id, dto.mentionUserIds);
      }
    }

    return annotation;
  }

  // -------------------------------------------------------------------------
  // DELETE (soft delete — PRD 12.1 deletedAt)
  // -------------------------------------------------------------------------

  async remove(id: string, user: AuthenticatedUser) {
    const existing = await this.prisma.annotation.findUnique({ where: { id } });
    if (!existing || existing.deletedAt) {
      throw new NotFoundException('Annotation not found');
    }
    if (existing.authorId !== user.id && !this.isInstructorOrAbove(user)) {
      throw new ForbiddenException('You can only delete your own annotations');
    }

    await this.prisma.annotation.update({
      where: { id },
      data: { deletedAt: new Date() },
    });

    return { deleted: true };
  }

  // -------------------------------------------------------------------------
  // REPLY  (PRD 6.1 — threaded discussions)
  // -------------------------------------------------------------------------

  async reply(
    parentId: string,
    dto: CreateAnnotationDto,
    user: AuthenticatedUser,
  ) {
    const parent = await this.prisma.annotation.findUnique({
      where: { id: parentId },
    });
    if (!parent || parent.deletedAt) {
      throw new NotFoundException('Parent annotation not found');
    }

    dto.parentId = parentId;
    dto.documentId = parent.documentId;
    dto.assignmentId = parent.assignmentId || undefined;
    dto.anchorType = parent.anchorType as any;
    dto.anchorData = parent.anchorData as any;
    dto.layer = parent.layer as any;
    dto.groupId = parent.groupId || undefined;

    return this.create(dto, user);
  }

  // -------------------------------------------------------------------------
  // RESOLVE (PRD 6.1 — instructor can resolve/close threads)
  // -------------------------------------------------------------------------

  async resolve(id: string, user: AuthenticatedUser) {
    if (!this.isInstructorOrAbove(user)) {
      throw new ForbiddenException('Only instructors can resolve threads');
    }
    const existing = await this.prisma.annotation.findUnique({ where: { id } });
    if (!existing || existing.deletedAt) {
      throw new NotFoundException('Annotation not found');
    }

    return this.prisma.annotation.update({
      where: { id },
      data: {
        isResolved: true,
        resolvedBy: user.id,
        resolvedAt: new Date(),
      },
      include: {
        author: { select: { id: true, displayName: true, avatarUrl: true } },
      },
    });
  }

  // -------------------------------------------------------------------------
  // MENTIONS roster autocomplete (PRD 6.3)
  // -------------------------------------------------------------------------

  async searchRosterForMentions(courseId: string, query: string) {
    return this.prisma.user.findMany({
      where: {
        enrollments: {
          some: { courseId, active: true },
        },
        displayName: { contains: query, mode: 'insensitive' },
      },
      select: { id: true, displayName: true, avatarUrl: true },
      take: 10,
    });
  }

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  private async createMentions(annotationId: string, userIds: string[]) {
    const data = userIds.map((uid) => ({
      annotationId,
      mentionedUserId: uid,
    }));
    await this.prisma.annotationMention.createMany({ data });

    // Create notifications for mentioned users
    const annotation = await this.prisma.annotation.findUnique({
      where: { id: annotationId },
      select: { authorId: true, body: true },
    });

    if (annotation) {
      const notifications = userIds.map((uid) => ({
        userId: uid,
        type: 'mention',
        annotationId,
        message: `You were mentioned in an annotation`,
      }));
      await this.prisma.notification.createMany({ data: notifications });
    }
  }

  /** Layer visibility filters based on user role. */
  private visibleLayerFilters(user: AuthenticatedUser): any[] {
    const filters: any[] = [{ layer: AnnotationLayer.PUBLIC }];

    // Private: only own annotations
    filters.push({ layer: AnnotationLayer.PRIVATE, authorId: user.id });

    // Instructor layer: visible to instructors + TAs + super_admins
    if (this.isInstructorOrAbove(user) || user.role === 'ta') {
      filters.push({ layer: AnnotationLayer.INSTRUCTOR });
    }

    // Group layer: would filter by group membership (simplified — returns all group layers the user can see)
    filters.push({ layer: AnnotationLayer.GROUP });

    return filters;
  }

  private assertLayerPermission(layer: AnnotationLayer, user: AuthenticatedUser) {
    if (layer === AnnotationLayer.INSTRUCTOR && !this.isInstructorOrAbove(user) && user.role !== 'ta') {
      throw new ForbiddenException('Only instructors/TAs can post to the instructor layer');
    }
  }

  private assertCanView(annotation: any, user: AuthenticatedUser) {
    if (annotation.layer === AnnotationLayer.PRIVATE && annotation.authorId !== user.id) {
      throw new ForbiddenException('Cannot view private annotations of other users');
    }
    if (
      annotation.layer === AnnotationLayer.INSTRUCTOR &&
      !this.isInstructorOrAbove(user) &&
      user.role !== 'ta'
    ) {
      throw new ForbiddenException('Cannot view instructor-layer annotations');
    }
  }

  private isInstructorOrAbove(user: AuthenticatedUser): boolean {
    return user.role === 'instructor' || user.role === 'super_admin';
  }
}
