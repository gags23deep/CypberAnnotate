import { useState, useEffect, useCallback, useRef } from 'react';
import type {
  Annotation,
  AnnotationLayer,
  AnchorType,
  AnchorData,
  AnnotationListResponse,
} from '@/types/annotation';
import { HIGHLIGHT_COLORS } from '@/types/annotation';
import { AnnotationThread } from './AnnotationThread';
import { AnnotationEditor, AnnotationEditorRef } from '@/components/editor/AnnotationEditor';
import { ColorPicker } from './ColorPicker';
import { annotationsApi, mentionsApi } from '@/services/api';
import { getSocket, joinDocument, leaveDocument, emitTypingStart, emitTypingStop } from '@/services/socket';
import { cn } from '@/lib/utils';

/**
 * Annotation sidebar — layer filter, new-annotation form, thread list,
 * @mention autocomplete, and real-time updates.
 *
 * PRD 5.6 (layers), 6.1 (threads), 6.3 (mentions), 6.4 (real-time).
 */

interface AnnotationSidebarProps {
  documentId: string;
  courseId: string;
  assignmentId?: string;
  /** Pending anchor from user selection (text, area, etc.) */
  pendingAnchor?: { type: AnchorType; data: AnchorData } | null;
  /** Clear the pending anchor after submission */
  onClearAnchor?: () => void;
  currentUserId: string;
  currentUserName: string;
  userRole: string;
  className?: string;
}

const LAYER_OPTIONS: { value: AnnotationLayer | 'all'; label: string }[] = [
  { value: 'all', label: 'All Layers' },
  { value: 'public', label: 'Public' },
  { value: 'private', label: 'Private' },
  { value: 'instructor', label: 'Instructor' },
  { value: 'group', label: 'Group' },
];

export function AnnotationSidebar({
  documentId,
  courseId,
  assignmentId,
  pendingAnchor,
  onClearAnchor,
  currentUserId,
  currentUserName,
  userRole,
  className,
}: AnnotationSidebarProps) {
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [layerFilter, setLayerFilter] = useState<AnnotationLayer | 'all'>('all');
  const [highlightColor, setHighlightColor] = useState(HIGHLIGHT_COLORS[0].hex);
  const [viewers, setViewers] = useState<Array<{ userId: string; displayName: string }>>([]);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const editorRef = useRef<AnnotationEditorRef>(null);

  const isInstructor = userRole === 'instructor' || userRole === 'super_admin' || userRole === 'ta';

  // ── Fetch annotations ───────────────────────────────────────────────────

  const fetchAnnotations = useCallback(async () => {
    const params: Record<string, string> = {};
    if (layerFilter !== 'all') params.layer = layerFilter;
    if (assignmentId) params.assignmentId = assignmentId;

    const res: AnnotationListResponse = await annotationsApi.list(documentId, params);
    setAnnotations(res.data);
  }, [documentId, layerFilter, assignmentId]);

  useEffect(() => {
    fetchAnnotations();
  }, [fetchAnnotations]);

  // ── Socket.io real-time (PRD 6.4) ──────────────────────────────────────

  useEffect(() => {
    joinDocument(documentId, currentUserId, currentUserName);

    const socket = getSocket();

    socket.on('annotation:created', (ann: Annotation) => {
      setAnnotations((prev) => [...prev, ann]);
    });
    socket.on('annotation:updated', (ann: Annotation) => {
      setAnnotations((prev) => prev.map((a) => (a.id === ann.id ? ann : a)));
    });
    socket.on('annotation:deleted', ({ id }: { id: string }) => {
      setAnnotations((prev) => prev.filter((a) => a.id !== id));
    });
    socket.on('annotation:replied', (reply: Annotation) => {
      setAnnotations((prev) =>
        prev.map((a) => {
          if (a.id === reply.parentId) {
            return { ...a, replies: [...(a.replies || []), reply] };
          }
          return a;
        }),
      );
    });
    socket.on('annotation:resolved', (resolved: Annotation) => {
      setAnnotations((prev) =>
        prev.map((a) => (a.id === resolved.id ? { ...a, isResolved: true } : a)),
      );
    });
    socket.on('user:presence', (data: { viewers: Array<{ userId: string; displayName: string }> }) => {
      setViewers(data.viewers);
    });
    socket.on('typing:start', (data: { displayName: string }) => {
      setTypingUsers((prev) =>
        prev.includes(data.displayName) ? prev : [...prev, data.displayName],
      );
    });
    socket.on('typing:stop', (data: { userId: string }) => {
      setTypingUsers((prev) => prev.filter((n) => n !== data.userId));
    });

    return () => {
      leaveDocument(documentId);
      socket.off('annotation:created');
      socket.off('annotation:updated');
      socket.off('annotation:deleted');
      socket.off('annotation:resolved');
      socket.off('annotation:replied');
      socket.off('user:presence');
      socket.off('typing:start');
      socket.off('typing:stop');
    };
  }, [documentId, currentUserId, currentUserName]);

  // ── Create annotation ───────────────────────────────────────────────────

  const handleCreate = async () => {
    if (!pendingAnchor || !editorRef.current) return;
    const html = editorRef.current.getHTML();
    const plain = editorRef.current.getPlainText();
    if (!plain.trim()) return;

    await annotationsApi.create(documentId, {
      documentId,
      assignmentId,
      anchorType: pendingAnchor.type,
      anchorData: pendingAnchor.data,
      body: html,
      bodyPlain: plain,
      layer: layerFilter === 'all' ? 'public' : layerFilter,
      highlightColor,
    });

    editorRef.current.clear();
    onClearAnchor?.();
    await fetchAnnotations();
  };

  // ── Reply ───────────────────────────────────────────────────────────────

  const handleReply = async (parentId: string, body: string, bodyPlain: string) => {
    // Fetch parent annotation to inherit context (PRD 6.1 — threaded replies
    // inherit parent's anchor, layer, and group context). The backend also
    // enforces this, but passing correct values avoids validation issues.
    const parent = await annotationsApi.get(parentId);
    await annotationsApi.reply(parentId, {
      body,
      bodyPlain,
      anchorType: parent.anchorType,
      anchorData: parent.anchorData,
      layer: parent.layer,
      groupId: parent.groupId,
    });
    await fetchAnnotations();
  };

  const handleResolve = async (id: string) => {
    await annotationsApi.resolve(id);
    await fetchAnnotations();
  };

  const handleDelete = async (id: string) => {
    await annotationsApi.delete(id);
    await fetchAnnotations();
  };

  return (
    <aside className={cn('flex flex-col h-full border-l bg-background', className)}>
      {/* Header */}
      <div className="p-3 border-b space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-sm">Annotations</h2>
          <span className="text-xs text-muted-foreground">
            {viewers.length} viewing
          </span>
        </div>

        {/* Layer filter (PRD 5.6) */}
        <div className="flex gap-1 flex-wrap">
          {LAYER_OPTIONS.filter(
            (opt) =>
              opt.value === 'all' ||
              opt.value === 'public' ||
              opt.value === 'private' ||
              (isInstructor && opt.value === 'instructor') ||
              opt.value === 'group',
          ).map((opt) => (
            <button
              key={opt.value}
              onClick={() => setLayerFilter(opt.value as any)}
              className={cn(
                'px-2 py-0.5 rounded text-xs border',
                layerFilter === opt.value
                  ? 'bg-primary text-primary-foreground'
                  : 'hover:bg-muted',
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* New annotation form (visible when user has selected something) */}
      {pendingAnchor && (
        <div className="p-3 border-b space-y-2 bg-muted/30">
          <p className="text-xs text-muted-foreground">
            {pendingAnchor.type === 'text' && `Selected: "${(pendingAnchor.data as any).quote?.slice(0, 60)}..."`}
            {pendingAnchor.type === 'area' && 'Area selection on page'}
          </p>
          <ColorPicker value={highlightColor} onChange={setHighlightColor} />
          <AnnotationEditor
            ref={editorRef}
            placeholder="Add a comment... (use @ to mention)"
            onChange={() => {
              emitTypingStart(documentId, currentUserId, currentUserName);
              // Debounce stop
              setTimeout(() => emitTypingStop(documentId, currentUserId), 2000);
            }}
            onMentionQuery={async (query) => {
              const users = await mentionsApi.search(courseId, query);
              return users.map((u: any) => ({ id: u.id, label: u.displayName }));
            }}
          />
          <div className="flex gap-2">
            <button
              onClick={handleCreate}
              className="px-3 py-1 bg-primary text-primary-foreground rounded text-sm"
            >
              Post
            </button>
            <button
              onClick={onClearAnchor}
              className="px-3 py-1 text-sm text-muted-foreground"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Typing indicator (PRD 6.4) */}
      {typingUsers.length > 0 && (
        <div className="px-3 py-1 text-xs text-muted-foreground italic border-b">
          {typingUsers.join(', ')} {typingUsers.length === 1 ? 'is' : 'are'} typing...
        </div>
      )}

      {/* Annotation list */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {annotations.length === 0 && (
          <p className="text-sm text-muted-foreground text-center py-8">
            No annotations yet. Select text or an area to start annotating.
          </p>
        )}
        {annotations.map((ann) => (
          <AnnotationThread
            key={ann.id}
            annotation={ann}
            onReply={handleReply}
            onResolve={handleResolve}
            onDelete={handleDelete}
            isInstructor={isInstructor}
            currentUserId={currentUserId}
          />
        ))}
      </div>
    </aside>
  );
}
