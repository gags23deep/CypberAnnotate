import { Test, TestingModule } from '@nestjs/testing';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { AnnotationsService } from './annotations.service';
import { PrismaService } from '../prisma/prisma.service';
import { AnnotationLayer, AnchorType } from './dto/create-annotation.dto';

describe('AnnotationsService', () => {
  let service: AnnotationsService;

  const mockPrisma = {
    annotation: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    annotationMention: {
      createMany: jest.fn(),
      deleteMany: jest.fn(),
    },
    notification: {
      createMany: jest.fn(),
    },
    user: {
      findMany: jest.fn(),
    },
  };

  const studentUser = {
    id: 'user-1',
    canvasUserId: 'canvas-1',
    displayName: 'Student',
    email: 'student@uw.edu',
    role: 'student',
    courseId: 'course-1',
    internalCourseId: 'course-uuid-1',
  };

  const instructorUser = {
    ...studentUser,
    id: 'user-2',
    displayName: 'Instructor',
    role: 'instructor',
  };

  const taUser = {
    ...studentUser,
    id: 'user-3',
    displayName: 'TA',
    role: 'ta',
  };

  const observerUser = {
    ...studentUser,
    id: 'user-4',
    displayName: 'Observer',
    role: 'observer',
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AnnotationsService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<AnnotationsService>(AnnotationsService);
  });

  afterEach(() => jest.clearAllMocks());

  // =========================================================================
  // CREATE — Layers (PRD 5.6)
  // =========================================================================

  describe('create', () => {
    const baseDto = {
      documentId: 'doc-1',
      anchorType: AnchorType.TEXT,
      anchorData: { startOffset: 0, endOffset: 10, quote: 'hello' },
      body: '<p>Comment</p>',
      bodyPlain: 'Comment',
      layer: AnnotationLayer.PUBLIC,
    };

    it('should create a public annotation for a student', async () => {
      mockPrisma.annotation.create.mockResolvedValue({
        id: 'ann-1',
        ...baseDto,
        authorId: studentUser.id,
      });

      const result = await service.create(baseDto as any, studentUser);
      expect(result.id).toBe('ann-1');
      expect(mockPrisma.annotation.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            authorId: 'user-1',
            layer: 'public',
          }),
        }),
      );
    });

    it('should create a private annotation for a student', async () => {
      const privateDto = { ...baseDto, layer: AnnotationLayer.PRIVATE };
      mockPrisma.annotation.create.mockResolvedValue({ id: 'ann-2' });

      await service.create(privateDto as any, studentUser);
      expect(mockPrisma.annotation.create).toHaveBeenCalled();
    });

    it('should DENY student from posting to instructor layer', async () => {
      const instructorDto = { ...baseDto, layer: AnnotationLayer.INSTRUCTOR };
      await expect(service.create(instructorDto as any, studentUser)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should ALLOW instructor to post to instructor layer', async () => {
      const instructorDto = { ...baseDto, layer: AnnotationLayer.INSTRUCTOR };
      mockPrisma.annotation.create.mockResolvedValue({ id: 'ann-3' });

      await service.create(instructorDto as any, instructorUser);
      expect(mockPrisma.annotation.create).toHaveBeenCalled();
    });

    it('should ALLOW TA to post to instructor layer', async () => {
      const instructorDto = { ...baseDto, layer: AnnotationLayer.INSTRUCTOR };
      mockPrisma.annotation.create.mockResolvedValue({ id: 'ann-4' });

      await service.create(instructorDto as any, taUser);
      expect(mockPrisma.annotation.create).toHaveBeenCalled();
    });

    it('should create @mentions and notifications', async () => {
      const dtoWithMentions = { ...baseDto, mentionUserIds: ['user-5', 'user-6'] };
      mockPrisma.annotation.create.mockResolvedValue({ id: 'ann-5' });
      mockPrisma.annotationMention.createMany.mockResolvedValue({ count: 2 });
      mockPrisma.annotation.findUnique.mockResolvedValue({ authorId: 'user-1', body: 'test' });
      mockPrisma.notification.createMany.mockResolvedValue({ count: 2 });

      await service.create(dtoWithMentions as any, studentUser);

      expect(mockPrisma.annotationMention.createMany).toHaveBeenCalledWith({
        data: [
          { annotationId: 'ann-5', mentionedUserId: 'user-5' },
          { annotationId: 'ann-5', mentionedUserId: 'user-6' },
        ],
      });
      expect(mockPrisma.notification.createMany).toHaveBeenCalledWith({
        data: expect.arrayContaining([
          expect.objectContaining({ userId: 'user-5', type: 'mention' }),
          expect.objectContaining({ userId: 'user-6', type: 'mention' }),
        ]),
      });
    });

    it('should compute word count from body', async () => {
      const dto = { ...baseDto, bodyPlain: 'This is a five word comment' };
      mockPrisma.annotation.create.mockResolvedValue({ id: 'ann-6' });

      await service.create(dto as any, studentUser);

      expect(mockPrisma.annotation.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ wordCount: 6 }),
        }),
      );
    });
  });

  // =========================================================================
  // UPDATE & DELETE — ownership checks
  // =========================================================================

  describe('update', () => {
    it('should allow author to update their own annotation', async () => {
      mockPrisma.annotation.findUnique.mockResolvedValue({
        id: 'ann-1',
        authorId: 'user-1',
        deletedAt: null,
      });
      mockPrisma.annotation.update.mockResolvedValue({ id: 'ann-1', body: 'updated' });

      const result = await service.update('ann-1', { body: 'updated' }, studentUser);
      expect(result.body).toBe('updated');
    });

    it('should deny non-owner student from updating', async () => {
      mockPrisma.annotation.findUnique.mockResolvedValue({
        id: 'ann-1',
        authorId: 'user-99',
        deletedAt: null,
      });

      await expect(
        service.update('ann-1', { body: 'hacked' }, studentUser),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should allow instructor to update any annotation', async () => {
      mockPrisma.annotation.findUnique.mockResolvedValue({
        id: 'ann-1',
        authorId: 'user-99',
        deletedAt: null,
      });
      mockPrisma.annotation.update.mockResolvedValue({ id: 'ann-1' });

      await service.update('ann-1', { body: 'edited by instructor' }, instructorUser);
      expect(mockPrisma.annotation.update).toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('should soft-delete annotation', async () => {
      mockPrisma.annotation.findUnique.mockResolvedValue({
        id: 'ann-1',
        authorId: 'user-1',
        deletedAt: null,
      });
      mockPrisma.annotation.update.mockResolvedValue({});

      const result = await service.remove('ann-1', studentUser);
      expect(result.deleted).toBe(true);
      expect(mockPrisma.annotation.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ deletedAt: expect.any(Date) }),
        }),
      );
    });

    it('should throw NotFoundException for missing annotation', async () => {
      mockPrisma.annotation.findUnique.mockResolvedValue(null);
      await expect(service.remove('non-existent', studentUser)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // =========================================================================
  // RESOLVE (PRD 6.1)
  // =========================================================================

  describe('resolve', () => {
    it('should allow instructor to resolve a thread', async () => {
      mockPrisma.annotation.findUnique.mockResolvedValue({
        id: 'ann-1',
        deletedAt: null,
      });
      mockPrisma.annotation.update.mockResolvedValue({
        id: 'ann-1',
        isResolved: true,
        resolvedBy: 'user-2',
      });

      const result = await service.resolve('ann-1', instructorUser);
      expect(result.isResolved).toBe(true);
    });

    it('should deny student from resolving', async () => {
      await expect(service.resolve('ann-1', studentUser)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  // =========================================================================
  // VIEW — layer visibility (PRD 5.6)
  // =========================================================================

  describe('findOne — layer visibility', () => {
    it('should allow student to view their own private annotation', async () => {
      mockPrisma.annotation.findUnique.mockResolvedValue({
        id: 'ann-1',
        layer: 'private',
        authorId: 'user-1',
        deletedAt: null,
        author: { id: 'user-1', displayName: 'Student' },
        mentions: [],
        replies: [],
      });

      const result = await service.findOne('ann-1', studentUser);
      expect(result.id).toBe('ann-1');
    });

    it('should deny student from viewing another user\'s private annotation', async () => {
      mockPrisma.annotation.findUnique.mockResolvedValue({
        id: 'ann-2',
        layer: 'private',
        authorId: 'user-99',
        deletedAt: null,
        author: { id: 'user-99', displayName: 'Other' },
        mentions: [],
        replies: [],
      });

      await expect(service.findOne('ann-2', studentUser)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should deny student from viewing instructor-layer annotations', async () => {
      mockPrisma.annotation.findUnique.mockResolvedValue({
        id: 'ann-3',
        layer: 'instructor',
        authorId: 'user-2',
        deletedAt: null,
        author: { id: 'user-2', displayName: 'Instructor' },
        mentions: [],
        replies: [],
      });

      await expect(service.findOne('ann-3', studentUser)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should allow instructor to view instructor-layer annotations', async () => {
      mockPrisma.annotation.findUnique.mockResolvedValue({
        id: 'ann-3',
        layer: 'instructor',
        authorId: 'user-2',
        deletedAt: null,
        author: { id: 'user-2', displayName: 'Instructor' },
        mentions: [],
        replies: [],
      });

      const result = await service.findOne('ann-3', instructorUser);
      expect(result.id).toBe('ann-3');
    });
  });

  // =========================================================================
  // MENTIONS autocomplete (PRD 6.3)
  // =========================================================================

  describe('searchRosterForMentions', () => {
    it('should search users in the course by display name', async () => {
      mockPrisma.user.findMany.mockResolvedValue([
        { id: 'user-5', displayName: 'Alice', avatarUrl: null },
      ]);

      const result = await service.searchRosterForMentions('course-1', 'Ali');

      expect(result).toHaveLength(1);
      expect(result[0].displayName).toBe('Alice');
      expect(mockPrisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            displayName: { contains: 'Ali', mode: 'insensitive' },
          }),
          take: 10,
        }),
      );
    });
  });
});
