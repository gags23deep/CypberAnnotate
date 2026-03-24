import { io, Socket } from 'socket.io-client';

/**
 * Singleton Socket.io client for real-time collaboration.
 *
 * PRD 6.4 — WebSocket Events:
 *  annotation:created, annotation:updated, annotation:deleted, annotation:replied
 *  user:presence, typing:start, typing:stop
 */

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) {
    socket = io(window.location.origin, {
      autoConnect: false,
      withCredentials: true,
    });
  }
  return socket;
}

export function connectSocket(): Socket {
  const s = getSocket();
  if (!s.connected) s.connect();
  return s;
}

export function disconnectSocket(): void {
  if (socket?.connected) {
    socket.disconnect();
  }
}

export function joinDocument(documentId: string, userId: string, displayName: string): void {
  const s = connectSocket();
  s.emit('document:join', { documentId, userId, displayName });
}

export function leaveDocument(documentId: string): void {
  getSocket().emit('document:leave', { documentId });
}

export function emitTypingStart(documentId: string, userId: string, displayName: string): void {
  getSocket().emit('typing:start', { documentId, userId, displayName });
}

export function emitTypingStop(documentId: string, userId: string): void {
  getSocket().emit('typing:stop', { documentId, userId });
}
