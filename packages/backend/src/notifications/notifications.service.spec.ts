import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { NotificationsService } from './notifications.service';
import { PrismaService } from '../prisma/prisma.service';

describe('NotificationsService', () => {
  let service: NotificationsService;

  const mockPrisma = {
    notification: {
      create: jest.fn(),
      createMany: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      updateMany: jest.fn(),
    },
    user: {
      findUnique: jest.fn(),
    },
  };

  const mockConfig = {
    get: jest.fn((key: string, def?: string) => def || ''),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: ConfigService, useValue: mockConfig },
      ],
    }).compile();

    service = module.get<NotificationsService>(NotificationsService);
  });

  afterEach(() => jest.clearAllMocks());

  it('should create a notification', async () => {
    mockPrisma.notification.create.mockResolvedValue({ id: 'n1' });

    const result = await service.create({
      userId: 'u1',
      type: 'reply',
      annotationId: 'a1',
      message: 'New reply on your annotation',
    });

    expect(result.id).toBe('n1');
    expect(mockPrisma.notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        userId: 'u1',
        type: 'reply',
        message: 'New reply on your annotation',
      }),
    });
  });

  it('should batch create notifications', async () => {
    mockPrisma.notification.createMany.mockResolvedValue({ count: 3 });

    const result = await service.createBatch(
      ['u1', 'u2', 'u3'],
      'mention',
      'You were mentioned',
      'a1',
    );

    expect(result.created).toBe(3);
  });

  it('should return unread count', async () => {
    mockPrisma.notification.count.mockResolvedValue(5);

    const count = await service.getUnreadCount('u1');
    expect(count).toBe(5);
    expect(mockPrisma.notification.count).toHaveBeenCalledWith({
      where: { userId: 'u1', read: false },
    });
  });

  it('should mark all as read', async () => {
    mockPrisma.notification.updateMany.mockResolvedValue({ count: 3 });

    await service.markAllRead('u1');
    expect(mockPrisma.notification.updateMany).toHaveBeenCalledWith({
      where: { userId: 'u1', read: false },
      data: { read: true },
    });
  });

  it('should build email digest with unsent notifications', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      email: 'alice@uw.edu',
      displayName: 'Alice',
    });
    mockPrisma.notification.findMany.mockResolvedValue([
      { id: 'n1', type: 'reply', message: 'New reply', createdAt: new Date(), emailed: false },
      { id: 'n2', type: 'mention', message: 'You were mentioned', createdAt: new Date(), emailed: false },
    ]);

    const digest = await service.buildDigest('u1');

    expect(digest).not.toBeNull();
    expect(digest!.recipientEmail).toBe('alice@uw.edu');
    expect(digest!.subject).toContain('2 new notifications');
    expect(digest!.html).toContain('New reply');
    expect(digest!.notificationIds).toEqual(['n1', 'n2']);
  });

  it('should return null digest if no email', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ email: null, displayName: 'Bob' });
    const digest = await service.buildDigest('u2');
    expect(digest).toBeNull();
  });

  it('should return null digest if no unsent notifications', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ email: 'bob@uw.edu', displayName: 'Bob' });
    mockPrisma.notification.findMany.mockResolvedValue([]);
    const digest = await service.buildDigest('u2');
    expect(digest).toBeNull();
  });
});
