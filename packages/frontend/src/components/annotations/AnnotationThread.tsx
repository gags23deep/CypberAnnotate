import { useState } from 'react';
import type { Annotation } from '@/types/annotation';
import { AnnotationEditor } from '@/components/editor/AnnotationEditor';
import { cn } from '@/lib/utils';

/**
 * Renders an annotation with its threaded replies.
 *
 * PRD 6.1: Multi-level reply chains (minimum 5 levels deep),
 *          reply notifications, resolve/close threads.
 */

interface AnnotationThreadProps {
  annotation: Annotation;
  depth?: number;
  maxDepth?: number;
  onReply?: (parentId: string, body: string, bodyPlain: string) => void;
  onResolve?: (id: string) => void;
  onDelete?: (id: string) => void;
  isInstructor?: boolean;
  currentUserId?: string;
}

export function AnnotationThread({
  annotation,
  depth = 0,
  maxDepth = 5,
  onReply,
  onResolve,
  onDelete,
  isInstructor = false,
  currentUserId,
}: AnnotationThreadProps) {
  const [replying, setReplying] = useState(false);
  const [replyHtml, setReplyHtml] = useState('');
  const [replyPlain, setReplyPlain] = useState('');

  const handleSubmitReply = () => {
    if (replyPlain.trim() && onReply) {
      onReply(annotation.id, replyHtml, replyPlain);
      setReplying(false);
      setReplyHtml('');
      setReplyPlain('');
    }
  };

  const isOwner = currentUserId === annotation.authorId;
  const timeAgo = formatTimeAgo(annotation.createdAt);

  return (
    <div
      className={cn(
        'border-l-2 pl-3 py-2',
        annotation.isResolved ? 'border-muted opacity-60' : 'border-primary/30',
        depth > 0 && 'ml-4',
      )}
    >
      {/* Header */}
      <div className="flex items-center gap-2 text-sm">
        <span
          className="w-6 h-6 rounded-full bg-primary/20 flex items-center justify-center text-xs font-bold"
          style={{ borderLeft: `3px solid ${annotation.highlightColor}` }}
        >
          {annotation.author.displayName.charAt(0).toUpperCase()}
        </span>
        <span className="font-medium">{annotation.author.displayName}</span>
        <span className="text-muted-foreground text-xs">{timeAgo}</span>
        {annotation.isResolved && (
          <span className="text-xs bg-green-100 text-green-700 px-1 rounded">Resolved</span>
        )}
        <span
          className="text-xs px-1 rounded capitalize"
          style={{ backgroundColor: `${annotation.highlightColor}33`, color: annotation.highlightColor }}
        >
          {annotation.layer}
        </span>
      </div>

      {/* Body */}
      <div
        className="prose prose-sm dark:prose-invert mt-1 max-w-none"
        dangerouslySetInnerHTML={{ __html: annotation.body }}
      />

      {/* Mentions */}
      {annotation.mentions && annotation.mentions.length > 0 && (
        <div className="flex gap-1 mt-1 flex-wrap">
          {annotation.mentions.map((m) => (
            <span key={m.id} className="text-xs text-blue-600 font-semibold">
              @{m.mentionedUser.displayName}
            </span>
          ))}
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center gap-2 mt-1">
        {depth < maxDepth && !annotation.isResolved && (
          <button
            onClick={() => setReplying(!replying)}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            Reply
          </button>
        )}
        {isInstructor && !annotation.isResolved && depth === 0 && (
          <button
            onClick={() => onResolve?.(annotation.id)}
            className="text-xs text-green-600 hover:text-green-700"
          >
            Resolve
          </button>
        )}
        {(isOwner || isInstructor) && (
          <button
            onClick={() => onDelete?.(annotation.id)}
            className="text-xs text-red-500 hover:text-red-600"
          >
            Delete
          </button>
        )}
      </div>

      {/* Reply editor */}
      {replying && (
        <div className="mt-2 space-y-2">
          <AnnotationEditor
            placeholder="Write a reply..."
            onChange={(html, plain) => {
              setReplyHtml(html);
              setReplyPlain(plain);
            }}
          />
          <div className="flex gap-2">
            <button
              onClick={handleSubmitReply}
              className="px-3 py-1 bg-primary text-primary-foreground rounded text-sm"
            >
              Post Reply
            </button>
            <button
              onClick={() => setReplying(false)}
              className="px-3 py-1 text-sm text-muted-foreground"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Nested replies (PRD 6.1 — minimum 5 levels) */}
      {annotation.replies?.map((reply) => (
        <AnnotationThread
          key={reply.id}
          annotation={reply}
          depth={depth + 1}
          maxDepth={maxDepth}
          onReply={onReply}
          onResolve={onResolve}
          onDelete={onDelete}
          isInstructor={isInstructor}
          currentUserId={currentUserId}
        />
      ))}
    </div>
  );
}

function formatTimeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}
