import { useState, useEffect } from 'react';
import { cn } from '@/lib/utils';

/**
 * In-app notification center (bell icon).
 *
 * PRD 6.5:
 *  - In-app notification center (bell icon)
 *  - Notification types: new reply, @mention, instructor feedback, grade posted, thread resolved
 *  - Configurable per-course notification preferences
 */

interface Notification {
  id: string;
  type: 'reply' | 'mention' | 'grade' | 'feedback' | 'resolved';
  message: string;
  read: boolean;
  createdAt: string;
  annotationId?: string;
}

interface NotificationCenterProps {
  notifications: Notification[];
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onClickNotification: (n: Notification) => void;
}

const TYPE_LABELS: Record<string, string> = {
  reply: 'Reply',
  mention: 'Mention',
  grade: 'Grade',
  feedback: 'Feedback',
  resolved: 'Resolved',
};

export function NotificationCenter({
  notifications,
  onMarkRead,
  onMarkAllRead,
  onClickNotification,
}: NotificationCenterProps) {
  const [isOpen, setIsOpen] = useState(false);
  const unreadCount = notifications.filter((n) => !n.read).length;

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [isOpen]);

  return (
    <div className="relative">
      <button
        onClick={() => setIsOpen(!isOpen)}
        aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
        aria-expanded={isOpen}
        aria-haspopup="true"
        className="relative p-2 rounded hover:bg-muted focus:outline-none focus:ring-2 focus:ring-ring"
      >
        {/* Bell icon */}
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path d="M10 2a6 6 0 0 0-6 6v3l-1 2h14l-1-2V8a6 6 0 0 0-6-6Z" stroke="currentColor" strokeWidth="1.5" />
          <path d="M8 15a2 2 0 1 0 4 0" stroke="currentColor" strokeWidth="1.5" />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-destructive text-destructive-foreground text-xs flex items-center justify-center">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          className="absolute right-0 top-full mt-1 w-80 max-h-96 overflow-y-auto
                     border rounded-lg shadow-lg bg-background z-50"
          role="menu"
          aria-label="Notifications"
        >
          <div className="flex items-center justify-between px-3 py-2 border-b">
            <span className="font-medium text-sm">Notifications</span>
            {unreadCount > 0 && (
              <button
                onClick={onMarkAllRead}
                className="text-xs text-primary hover:underline focus:outline-none focus:ring-2 focus:ring-ring rounded"
              >
                Mark all read
              </button>
            )}
          </div>

          {notifications.length === 0 && (
            <p className="p-4 text-sm text-muted-foreground text-center">No notifications</p>
          )}

          {notifications.map((n) => (
            <button
              key={n.id}
              onClick={() => {
                onMarkRead(n.id);
                onClickNotification(n);
                setIsOpen(false);
              }}
              className={cn(
                'w-full text-left px-3 py-2 border-b text-sm transition-colors',
                'hover:bg-muted focus:outline-none focus:bg-muted',
                !n.read && 'bg-primary/5',
              )}
              role="menuitem"
            >
              <div className="flex items-center gap-2">
                {!n.read && <span className="w-2 h-2 rounded-full bg-primary shrink-0" aria-label="Unread" />}
                <span className="text-xs px-1 rounded bg-muted font-medium">
                  {TYPE_LABELS[n.type] || n.type}
                </span>
              </div>
              <p className="mt-0.5 text-muted-foreground line-clamp-2">{n.message}</p>
              <time className="text-xs text-muted-foreground">{new Date(n.createdAt).toLocaleDateString()}</time>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
