import { useState } from 'react';
import { cn } from '@/lib/utils';

/**
 * Clean, distraction-free reading environment.
 *
 * PRD 9.3:
 *  - Clean, distraction-free reading environment (reader mode)
 *  - Customizable font size (75%–200% zoom without horizontal scroll)
 */

interface ReaderModeProps {
  children: React.ReactNode;
}

export function ReaderMode({ children }: ReaderModeProps) {
  const [fontSize, setFontSize] = useState(100);
  const [readerMode, setReaderMode] = useState(false);

  return (
    <div className="relative">
      {/* Reader mode controls */}
      <div
        className={cn(
          'flex items-center gap-2 px-3 py-1 border-b bg-muted/30 text-sm',
          readerMode && 'fixed top-0 left-0 right-0 z-40 bg-background/95 backdrop-blur',
        )}
        role="toolbar"
        aria-label="Reader controls"
      >
        <button
          onClick={() => setReaderMode(!readerMode)}
          aria-pressed={readerMode}
          className="px-2 py-0.5 border rounded text-xs hover:bg-muted focus:outline-none focus:ring-2 focus:ring-ring"
        >
          {readerMode ? 'Exit Reader' : 'Reader Mode'}
        </button>

        {/* Font size control (PRD 9.1: 75%–200% zoom) */}
        <label className="flex items-center gap-1">
          <span className="text-xs text-muted-foreground" id="font-size-label">Font:</span>
          <button
            onClick={() => setFontSize((s) => Math.max(75, s - 10))}
            disabled={fontSize <= 75}
            aria-label="Decrease font size"
            className="w-6 h-6 flex items-center justify-center border rounded text-xs disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-ring"
          >
            A-
          </button>
          <span className="text-xs w-10 text-center" aria-live="polite">
            {fontSize}%
          </span>
          <button
            onClick={() => setFontSize((s) => Math.min(200, s + 10))}
            disabled={fontSize >= 200}
            aria-label="Increase font size"
            className="w-6 h-6 flex items-center justify-center border rounded text-xs disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-ring"
          >
            A+
          </button>
          <input
            type="range"
            min="75"
            max="200"
            step="5"
            value={fontSize}
            onChange={(e) => setFontSize(Number(e.target.value))}
            aria-labelledby="font-size-label"
            className="w-20 hidden sm:block"
          />
        </label>
      </div>

      {/* Content */}
      <div
        className={cn(
          'transition-all',
          readerMode && 'max-w-3xl mx-auto px-8 pt-14',
        )}
        style={{ fontSize: `${fontSize}%` }}
      >
        {children}
      </div>
    </div>
  );
}
