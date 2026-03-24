import { useCallback, useRef, useEffect } from 'react';
import type { TextAnchor } from '@/types/annotation';

/**
 * Text/HTML annotation component with selection anchoring.
 *
 * PRD Section 5.1 / 5.3:
 *  - Highlight text selections with configurable colors
 *  - Anchor annotations to specific text positions
 *  - Multiple overlapping annotations on the same text passage
 *  - Support annotation on HTML content, EPUB, and plain text
 */

export interface TextAnnotatorProps {
  /** HTML content to render and annotate */
  htmlContent: string;
  /** Called when user selects text */
  onTextSelect?: (anchor: TextAnchor) => void;
  /** Existing highlights to render */
  highlights?: Array<{
    id: string;
    anchor: TextAnchor;
    color: string;
    active?: boolean;
    onClick?: () => void;
  }>;
  className?: string;
}

export function TextAnnotator({
  htmlContent,
  onTextSelect,
  highlights = [],
  className,
}: TextAnnotatorProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  // Apply highlight overlays to the rendered HTML
  useEffect(() => {
    if (!containerRef.current || !highlights.length) return;

    // Remove previous highlight marks
    containerRef.current
      .querySelectorAll('mark[data-annotation-id]')
      .forEach((el) => {
        const parent = el.parentNode!;
        while (el.firstChild) parent.insertBefore(el.firstChild, el);
        parent.removeChild(el);
      });

    // Apply highlights using TreeWalker to find text nodes
    for (const hl of highlights) {
      applyHighlight(containerRef.current, hl);
    }
  }, [highlights, htmlContent]);

  const handleMouseUp = useCallback(() => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !onTextSelect || !containerRef.current) return;

    // Ensure selection is within our container
    if (!containerRef.current.contains(sel.anchorNode)) return;

    const text = sel.toString().trim();
    if (!text) return;

    const range = sel.getRangeAt(0);

    // Compute offsets relative to the container's text content
    const preRange = document.createRange();
    preRange.selectNodeContents(containerRef.current);
    preRange.setEnd(range.startContainer, range.startOffset);
    const startOffset = preRange.toString().length;

    const anchor: TextAnchor = {
      startOffset,
      endOffset: startOffset + text.length,
      quote: text,
      context: {
        prefix: containerRef.current.textContent?.slice(
          Math.max(0, startOffset - 50),
          startOffset,
        ),
        suffix: containerRef.current.textContent?.slice(
          startOffset + text.length,
          startOffset + text.length + 50,
        ),
      },
    };

    onTextSelect(anchor);
  }, [onTextSelect]);

  return (
    <div
      ref={containerRef}
      className={className}
      onMouseUp={handleMouseUp}
      // eslint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{ __html: htmlContent }}
    />
  );
}

/** Walk text nodes and wrap matching ranges with <mark>. */
function applyHighlight(
  container: HTMLElement,
  hl: {
    id: string;
    anchor: TextAnchor;
    color: string;
    active?: boolean;
    onClick?: () => void;
  },
) {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  let charIndex = 0;
  let node: Text | null;

  while ((node = walker.nextNode() as Text | null)) {
    const nodeLen = node.textContent?.length || 0;
    const nodeEnd = charIndex + nodeLen;

    // Check if this text node overlaps with the highlight range
    if (nodeEnd > hl.anchor.startOffset && charIndex < hl.anchor.endOffset) {
      const localStart = Math.max(0, hl.anchor.startOffset - charIndex);
      const localEnd = Math.min(nodeLen, hl.anchor.endOffset - charIndex);

      if (localStart < localEnd) {
        const range = document.createRange();
        range.setStart(node, localStart);
        range.setEnd(node, localEnd);

        const mark = document.createElement('mark');
        mark.setAttribute('data-annotation-id', hl.id);
        mark.style.backgroundColor = `${hl.color}66`;
        mark.style.borderBottom = `2px solid ${hl.color}`;
        mark.style.cursor = 'pointer';
        mark.style.borderRadius = '2px';
        if (hl.active) {
          mark.style.backgroundColor = `${hl.color}AA`;
        }
        if (hl.onClick) {
          mark.addEventListener('click', hl.onClick);
        }

        range.surroundContents(mark);
        // After surround, the walker position may have shifted; break and re-apply
        break;
      }
    }

    charIndex = nodeEnd;
  }
}
