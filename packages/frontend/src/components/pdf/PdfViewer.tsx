import { useEffect, useRef, useState, useCallback } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import type { TextAnchor, AreaAnchor } from '@/types/annotation';
import { cn } from '@/lib/utils';

// Configure PDF.js worker
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.mjs`;

/**
 * PDF viewer using PDF.js with text-layer annotation.
 *
 * PRD Section 5.2:
 *  - Render PDFs in-browser using PDF.js
 *  - Text-layer annotation: select and highlight text within PDFs
 *  - Area annotation: draw rectangles on PDF pages
 *  - Page-level comments
 *  - Multi-page navigation with annotation markers
 *  - Support PDF files up to 100MB
 *  - Preserve annotation positions across zoom levels
 */

export interface PdfViewerProps {
  /** URL or Uint8Array of the PDF */
  src: string | Uint8Array;
  /** Current zoom scale (default 1.0) */
  scale?: number;
  /** Called when user selects text in the PDF */
  onTextSelect?: (anchor: TextAnchor) => void;
  /** Called when user draws an area selection */
  onAreaSelect?: (anchor: AreaAnchor) => void;
  /** Highlight overlays to render */
  highlights?: Array<{
    id: string;
    anchor: TextAnchor | AreaAnchor;
    anchorType: 'text' | 'area';
    color: string;
    onClick?: () => void;
  }>;
  className?: string;
}

export function PdfViewer({
  src,
  scale = 1.0,
  onTextSelect,
  onAreaSelect,
  highlights = [],
  className,
}: PdfViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [isDrawing, setIsDrawing] = useState(false);
  const [drawStart, setDrawStart] = useState<{ x: number; y: number } | null>(null);
  const canvasRefs = useRef<Map<number, HTMLCanvasElement>>(new Map());
  const textLayerRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  // Load PDF document
  useEffect(() => {
    let cancelled = false;

    async function loadPdf() {
      const loadingTask = pdfjsLib.getDocument(src);
      const doc = await loadingTask.promise;
      if (!cancelled) {
        setPdf(doc);
        setTotalPages(doc.numPages);
      }
    }

    loadPdf().catch(console.error);
    return () => { cancelled = true; };
  }, [src]);

  // Render current page
  useEffect(() => {
    if (!pdf) return;

    async function renderPage() {
      const page = await pdf!.getPage(currentPage);
      const viewport = page.getViewport({ scale });

      // Canvas rendering
      const canvas = canvasRefs.current.get(currentPage);
      if (canvas) {
        const ctx = canvas.getContext('2d')!;
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvasContext: ctx, viewport }).promise;
      }

      // Text layer rendering for text selection
      const textLayerDiv = textLayerRefs.current.get(currentPage);
      if (textLayerDiv) {
        textLayerDiv.innerHTML = '';
        textLayerDiv.style.width = `${viewport.width}px`;
        textLayerDiv.style.height = `${viewport.height}px`;

        const textContent = await page.getTextContent();

        // Render text spans for selection
        for (const item of textContent.items) {
          if (!('str' in item)) continue;
          const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
          const span = document.createElement('span');
          span.textContent = item.str;
          span.style.position = 'absolute';
          span.style.left = `${tx[4]}px`;
          span.style.top = `${tx[5] - item.height * scale}px`;
          span.style.fontSize = `${item.height * scale}px`;
          span.style.fontFamily = item.fontName || 'sans-serif';
          span.style.color = 'transparent';
          span.style.whiteSpace = 'pre';
          textLayerDiv.appendChild(span);
        }
      }
    }

    renderPage().catch(console.error);
  }, [pdf, currentPage, scale]);

  // Handle text selection from the text layer
  const handleMouseUp = useCallback(() => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !onTextSelect) return;

    const text = sel.toString().trim();
    if (!text) return;

    const range = sel.getRangeAt(0);
    const anchor: TextAnchor = {
      startOffset: range.startOffset,
      endOffset: range.endOffset,
      quote: text,
      context: {
        prefix: range.startContainer.textContent?.slice(
          Math.max(0, range.startOffset - 32),
          range.startOffset,
        ),
        suffix: range.startContainer.textContent?.slice(
          range.endOffset,
          range.endOffset + 32,
        ),
        pageNumber: currentPage,
      },
    };

    onTextSelect(anchor);
  }, [onTextSelect, currentPage]);

  // Area selection (draw rectangle) for annotating images/charts (PRD 5.2)
  const handleCanvasMouseDown = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (!onAreaSelect) return;
      const rect = e.currentTarget.getBoundingClientRect();
      setIsDrawing(true);
      setDrawStart({
        x: (e.clientX - rect.left) / scale,
        y: (e.clientY - rect.top) / scale,
      });
    },
    [onAreaSelect, scale],
  );

  const handleCanvasMouseUp = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      if (!isDrawing || !drawStart || !onAreaSelect) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const endX = (e.clientX - rect.left) / scale;
      const endY = (e.clientY - rect.top) / scale;

      const area: AreaAnchor = {
        page: currentPage,
        x: Math.min(drawStart.x, endX),
        y: Math.min(drawStart.y, endY),
        width: Math.abs(endX - drawStart.x),
        height: Math.abs(endY - drawStart.y),
      };

      // Only fire if area is meaningful (> 10px)
      if (area.width > 10 && area.height > 10) {
        onAreaSelect(area);
      }

      setIsDrawing(false);
      setDrawStart(null);
    },
    [isDrawing, drawStart, onAreaSelect, currentPage, scale],
  );

  return (
    <div className={cn('flex flex-col items-center', className)}>
      {/* Page navigation toolbar */}
      <div className="flex items-center gap-4 py-2 px-4 border-b w-full bg-muted/30">
        <button
          onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
          disabled={currentPage <= 1}
          className="px-2 py-1 border rounded text-sm disabled:opacity-50"
        >
          Prev
        </button>
        <span className="text-sm">
          Page {currentPage} of {totalPages}
        </span>
        <button
          onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
          disabled={currentPage >= totalPages}
          className="px-2 py-1 border rounded text-sm disabled:opacity-50"
        >
          Next
        </button>
        <span className="text-xs text-muted-foreground ml-auto">
          Zoom: {Math.round(scale * 100)}%
        </span>
      </div>

      {/* PDF page canvas + text layer */}
      <div className="relative overflow-auto flex-1 w-full flex justify-center p-4">
        <div className="relative inline-block shadow-lg">
          <canvas
            ref={(el) => {
              if (el) canvasRefs.current.set(currentPage, el);
            }}
            onMouseDown={handleCanvasMouseDown}
            onMouseUp={handleCanvasMouseUp}
            className="block"
          />
          {/* Transparent text layer over canvas for text selection */}
          <div
            ref={(el) => {
              if (el) textLayerRefs.current.set(currentPage, el);
            }}
            className="absolute top-0 left-0 select-text"
            style={{ zIndex: 2 }}
            onMouseUp={handleMouseUp}
          />

          {/* Highlight overlays */}
          {highlights
            .filter(
              (h) =>
                h.anchorType === 'area' &&
                (h.anchor as AreaAnchor).page === currentPage,
            )
            .map((h) => {
              const a = h.anchor as AreaAnchor;
              return (
                <div
                  key={h.id}
                  onClick={h.onClick}
                  className="absolute cursor-pointer border-2 transition-opacity hover:opacity-80"
                  style={{
                    left: a.x * scale,
                    top: a.y * scale,
                    width: a.width * scale,
                    height: a.height * scale,
                    backgroundColor: `${h.color}33`,
                    borderColor: h.color,
                    zIndex: 3,
                  }}
                />
              );
            })}
        </div>
      </div>
    </div>
  );
}
