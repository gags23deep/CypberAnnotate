import { HIGHLIGHT_COLORS } from '@/types/annotation';
import { cn } from '@/lib/utils';

/**
 * Mobile-responsive touch-optimized annotation tools.
 *
 * PRD 9.1: Minimum touch target size of 44x44px for mobile
 * PRD 9.5: Touch-optimized annotation tools for tablets and phones
 * PRD 9.4: Contextual toolbars — annotation tools appear only when relevant
 */

interface TouchAnnotationToolbarProps {
  visible: boolean;
  position: { x: number; y: number };
  selectedColor: string;
  onColorChange: (color: string) => void;
  onHighlight: () => void;
  onComment: () => void;
  onDismiss: () => void;
}

export function TouchAnnotationToolbar({
  visible,
  position,
  selectedColor,
  onColorChange,
  onHighlight,
  onComment,
  onDismiss,
}: TouchAnnotationToolbarProps) {
  if (!visible) return null;

  return (
    <div
      className="fixed z-50 bg-background border rounded-xl shadow-xl p-2
                 flex flex-col items-center gap-2 animate-in fade-in zoom-in-95"
      style={{
        left: Math.min(position.x, window.innerWidth - 200),
        top: Math.max(position.y - 120, 10),
      }}
      role="toolbar"
      aria-label="Annotation tools"
    >
      {/* Action buttons — 44x44px minimum (PRD 9.1) */}
      <div className="flex gap-2">
        <button
          onClick={onHighlight}
          className="w-11 h-11 flex items-center justify-center rounded-lg border
                     hover:bg-muted active:bg-muted/80
                     focus:outline-none focus:ring-2 focus:ring-ring"
          aria-label="Highlight selection"
          style={{ backgroundColor: `${selectedColor}33` }}
        >
          <svg width="20" height="20" viewBox="0 0 20 20" fill={selectedColor} aria-hidden="true">
            <rect x="2" y="12" width="16" height="4" rx="1" opacity="0.6" />
            <path d="M4 4h12v8H4z" fill="none" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </button>
        <button
          onClick={onComment}
          className="w-11 h-11 flex items-center justify-center rounded-lg border
                     hover:bg-muted active:bg-muted/80
                     focus:outline-none focus:ring-2 focus:ring-ring"
          aria-label="Add comment"
        >
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
            <path d="M3 4h14a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H7l-4 3V5a1 1 0 0 1 1-1Z" />
          </svg>
        </button>
        <button
          onClick={onDismiss}
          className="w-11 h-11 flex items-center justify-center rounded-lg border
                     hover:bg-muted active:bg-muted/80
                     focus:outline-none focus:ring-2 focus:ring-ring"
          aria-label="Dismiss"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M4 4l8 8M12 4l-8 8" />
          </svg>
        </button>
      </div>

      {/* Color picker row — 44px targets */}
      <div className="flex gap-1" role="radiogroup" aria-label="Highlight color">
        {HIGHLIGHT_COLORS.slice(0, 6).map((c) => (
          <button
            key={c.hex}
            onClick={() => onColorChange(c.hex)}
            role="radio"
            aria-checked={selectedColor === c.hex}
            aria-label={c.name}
            className={cn(
              'w-11 h-11 rounded-full border-2 transition-transform',
              'focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-1',
              selectedColor === c.hex ? 'border-foreground scale-110' : 'border-transparent',
            )}
            style={{ backgroundColor: c.hex, minWidth: 44, minHeight: 44 }}
          />
        ))}
      </div>
    </div>
  );
}
