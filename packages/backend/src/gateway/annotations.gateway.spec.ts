import { Test, TestingModule } from '@nestjs/testing';
import { AnnotationsGateway } from './annotations.gateway';

describe('AnnotationsGateway', () => {
  let gateway: AnnotationsGateway;

  const mockServer = {
    to: jest.fn().mockReturnThis(),
    emit: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [AnnotationsGateway],
    }).compile();

    gateway = module.get<AnnotationsGateway>(AnnotationsGateway);
    (gateway as any).server = mockServer;
  });

  afterEach(() => jest.clearAllMocks());

  describe('document:join', () => {
    it('should add client to document room and track presence', () => {
      const client = {
        id: 'socket-1',
        join: jest.fn(),
        to: jest.fn().mockReturnThis(),
        emit: jest.fn(),
      } as any;

      gateway.handleJoinDocument(client, {
        documentId: 'doc-1',
        userId: 'user-1',
        displayName: 'Alice',
      });

      expect(client.join).toHaveBeenCalledWith('doc:doc-1');
      expect(mockServer.to).toHaveBeenCalledWith('doc:doc-1');
      expect(mockServer.emit).toHaveBeenCalledWith(
        'user:presence',
        expect.objectContaining({
          type: 'join',
          userId: 'user-1',
          displayName: 'Alice',
        }),
      );
    });
  });

  describe('document:leave', () => {
    it('should remove client from room and update presence', () => {
      const client = {
        id: 'socket-1',
        join: jest.fn(),
        leave: jest.fn(),
      } as any;

      // Join first
      gateway.handleJoinDocument(client, {
        documentId: 'doc-1',
        userId: 'user-1',
        displayName: 'Alice',
      });

      jest.clearAllMocks();

      gateway.handleLeaveDocument(client, { documentId: 'doc-1' });

      expect(client.leave).toHaveBeenCalledWith('doc:doc-1');
      expect(mockServer.to).toHaveBeenCalledWith('doc:doc-1');
      expect(mockServer.emit).toHaveBeenCalledWith(
        'user:presence',
        expect.objectContaining({ type: 'leave' }),
      );
    });
  });

  describe('typing indicators', () => {
    it('should broadcast typing:start to document room', () => {
      const client = {
        id: 'socket-1',
        to: jest.fn().mockReturnValue({ emit: jest.fn() }),
      } as any;

      gateway.handleTypingStart(client, {
        documentId: 'doc-1',
        userId: 'user-1',
        displayName: 'Alice',
      });

      expect(client.to).toHaveBeenCalledWith('doc:doc-1');
    });

    it('should broadcast typing:stop to document room', () => {
      const client = {
        id: 'socket-1',
        to: jest.fn().mockReturnValue({ emit: jest.fn() }),
      } as any;

      gateway.handleTypingStop(client, {
        documentId: 'doc-1',
        userId: 'user-1',
      });

      expect(client.to).toHaveBeenCalledWith('doc:doc-1');
    });
  });

  describe('broadcast methods', () => {
    it('should broadcast annotation:created to document room', () => {
      gateway.broadcastAnnotationCreated('doc-1', { id: 'ann-1' });
      expect(mockServer.to).toHaveBeenCalledWith('doc:doc-1');
      expect(mockServer.emit).toHaveBeenCalledWith('annotation:created', { id: 'ann-1' });
    });

    it('should broadcast annotation:updated to document room', () => {
      gateway.broadcastAnnotationUpdated('doc-1', { id: 'ann-1', body: 'updated' });
      expect(mockServer.emit).toHaveBeenCalledWith('annotation:updated', expect.objectContaining({ id: 'ann-1' }));
    });

    it('should broadcast annotation:deleted to document room', () => {
      gateway.broadcastAnnotationDeleted('doc-1', 'ann-1');
      expect(mockServer.emit).toHaveBeenCalledWith('annotation:deleted', { id: 'ann-1' });
    });

    it('should broadcast annotation:replied to document room', () => {
      gateway.broadcastAnnotationReplied('doc-1', { id: 'reply-1', parentId: 'ann-1' });
      expect(mockServer.emit).toHaveBeenCalledWith('annotation:replied', expect.objectContaining({ id: 'reply-1' }));
    });

    it('should broadcast annotation:resolved to document room', () => {
      gateway.broadcastAnnotationResolved('doc-1', { id: 'ann-1', isResolved: true });
      expect(mockServer.to).toHaveBeenCalledWith('doc:doc-1');
      expect(mockServer.emit).toHaveBeenCalledWith('annotation:resolved', expect.objectContaining({ id: 'ann-1', isResolved: true }));
    });
  });
});
