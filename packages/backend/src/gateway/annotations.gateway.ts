import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  ConnectedSocket,
  MessageBody,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { Server, Socket } from 'socket.io';

/**
 * Real-time collaboration gateway via Socket.io.
 *
 * PRD Section 6.4:
 *  - WebSocket-based live updates
 *  - See annotations appear in real-time without page refresh
 *  - Typing indicators when someone is composing a reply
 *  - Presence indicators showing who is viewing the document
 *  - Optimistic UI updates with server reconciliation
 *
 * PRD Section 13.2 — WebSocket Events:
 *  - annotation:created
 *  - annotation:updated
 *  - annotation:deleted
 *  - annotation:replied
 *  - user:presence
 *  - typing:start
 *  - typing:stop
 */
@WebSocketGateway({
  cors: {
    origin: process.env.CORS_ORIGINS?.split(',') || ['http://localhost:5173'],
    credentials: true,
  },
  namespace: '/',
})
export class AnnotationsGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(AnnotationsGateway.name);

  /** Track users per document room for presence. */
  private documentPresence = new Map<string, Map<string, { userId: string; displayName: string }>>();

  // -------------------------------------------------------------------------
  // Connection lifecycle
  // -------------------------------------------------------------------------

  handleConnection(client: Socket) {
    this.logger.log(`Client connected: ${client.id}`);
  }

  handleDisconnect(client: Socket) {
    this.logger.log(`Client disconnected: ${client.id}`);
    // Clean up presence from all rooms
    this.documentPresence.forEach((users, docId) => {
      if (users.has(client.id)) {
        users.delete(client.id);
        this.server.to(`doc:${docId}`).emit('user:presence', {
          type: 'leave',
          socketId: client.id,
          viewers: Array.from(users.values()),
        });
      }
    });
  }

  // -------------------------------------------------------------------------
  // Room management — clients join a document room
  // -------------------------------------------------------------------------

  @SubscribeMessage('document:join')
  handleJoinDocument(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { documentId: string; userId: string; displayName: string },
  ) {
    const room = `doc:${data.documentId}`;
    client.join(room);

    // Track presence
    if (!this.documentPresence.has(data.documentId)) {
      this.documentPresence.set(data.documentId, new Map());
    }
    this.documentPresence.get(data.documentId)!.set(client.id, {
      userId: data.userId,
      displayName: data.displayName,
    });

    // Broadcast presence update
    const viewers = Array.from(this.documentPresence.get(data.documentId)!.values());
    this.server.to(room).emit('user:presence', {
      type: 'join',
      userId: data.userId,
      displayName: data.displayName,
      viewers,
    });

    this.logger.log(`${data.displayName} joined document ${data.documentId} (${viewers.length} viewers)`);
  }

  @SubscribeMessage('document:leave')
  handleLeaveDocument(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { documentId: string },
  ) {
    const room = `doc:${data.documentId}`;
    client.leave(room);

    const users = this.documentPresence.get(data.documentId);
    const userInfo = users?.get(client.id);
    users?.delete(client.id);

    if (users && users.size === 0) {
      this.documentPresence.delete(data.documentId);
    }

    this.server.to(room).emit('user:presence', {
      type: 'leave',
      userId: userInfo?.userId,
      displayName: userInfo?.displayName,
      viewers: users ? Array.from(users.values()) : [],
    });
  }

  // -------------------------------------------------------------------------
  // Typing indicators (PRD 6.4)
  // -------------------------------------------------------------------------

  @SubscribeMessage('typing:start')
  handleTypingStart(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { documentId: string; userId: string; displayName: string },
  ) {
    client.to(`doc:${data.documentId}`).emit('typing:start', {
      userId: data.userId,
      displayName: data.displayName,
    });
  }

  @SubscribeMessage('typing:stop')
  handleTypingStop(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { documentId: string; userId: string },
  ) {
    client.to(`doc:${data.documentId}`).emit('typing:stop', {
      userId: data.userId,
    });
  }

  // -------------------------------------------------------------------------
  // Broadcast methods — called by AnnotationsController
  // -------------------------------------------------------------------------

  broadcastAnnotationCreated(documentId: string, annotation: any) {
    this.server.to(`doc:${documentId}`).emit('annotation:created', annotation);
  }

  broadcastAnnotationUpdated(documentId: string, annotation: any) {
    this.server.to(`doc:${documentId}`).emit('annotation:updated', annotation);
  }

  broadcastAnnotationDeleted(documentId: string, annotationId: string) {
    this.server.to(`doc:${documentId}`).emit('annotation:deleted', { id: annotationId });
  }

  broadcastAnnotationReplied(documentId: string, reply: any) {
    this.server.to(`doc:${documentId}`).emit('annotation:replied', reply);
  }

  broadcastAnnotationResolved(documentId: string, annotation: any) {
    this.server.to(`doc:${documentId}`).emit('annotation:resolved', annotation);
  }
}
