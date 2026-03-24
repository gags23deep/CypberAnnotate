import { useRef, useState, useEffect, useCallback } from 'react';
import videojs from 'video.js';
import type Player from 'video.js/dist/types/player';
import 'video.js/dist/video-js.css';
import type { TimestampAnchor, Annotation } from '@/types/annotation';
import { cn } from '@/lib/utils';

/**
 * Audio/video annotation with time-stamped comments using Video.js.
 *
 * PRD Section 5.4:
 *  - Audio annotation: time-stamped comments on audio files (MP3, WAV, OGG)
 *  - Video annotation: time-stamped comments on video files (MP4, WebM) and YouTube/Vimeo URLs
 *  - Visual timeline with annotation density markers
 *  - Playback jumps to annotation timestamp on click
 *  - Support for instructor-uploaded media and externally hosted media
 */

interface MediaAnnotatorProps {
  /** Media source URL */
  src: string;
  /** Media type: 'audio' or 'video' */
  mediaType: 'audio' | 'video';
  /** MIME type (e.g. 'video/mp4', 'audio/mpeg') */
  mimeType?: string;
  /** Existing time-stamped annotations to display on timeline */
  annotations?: Annotation[];
  /** Called when user selects a time range for annotation */
  onTimeSelect?: (anchor: TimestampAnchor) => void;
  /** Called when user clicks an annotation marker */
  onAnnotationClick?: (annotation: Annotation) => void;
  className?: string;
}

export function MediaAnnotator({
  src,
  mediaType,
  mimeType,
  annotations = [],
  onTimeSelect,
  onAnnotationClick,
  className,
}: MediaAnnotatorProps) {
  const videoRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<Player | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [markStart, setMarkStart] = useState<number | null>(null);

  // Initialize Video.js player
  useEffect(() => {
    if (!videoRef.current) return;

    const el = document.createElement(mediaType === 'video' ? 'video-js' : 'audio');
    el.classList.add('vjs-big-play-centered');
    if (mediaType === 'audio') {
      el.classList.add('video-js', 'vjs-default-skin');
      el.setAttribute('data-setup', '{}');
    }
    videoRef.current.appendChild(el);

    const player = videojs(el, {
      controls: true,
      responsive: true,
      fluid: mediaType === 'video',
      sources: [{ src, type: mimeType || (mediaType === 'video' ? 'video/mp4' : 'audio/mpeg') }],
      controlBar: {
        pictureInPictureToggle: false,
      },
    });

    player.on('timeupdate', () => {
      setCurrentTime(player.currentTime() || 0);
    });

    player.on('loadedmetadata', () => {
      setDuration(player.duration() || 0);
    });

    playerRef.current = player;

    return () => {
      if (playerRef.current) {
        playerRef.current.dispose();
        playerRef.current = null;
      }
    };
  }, [src, mediaType, mimeType]);

  // Jump to timestamp
  const seekTo = useCallback((time: number) => {
    if (playerRef.current) {
      playerRef.current.currentTime(time);
    }
  }, []);

  // Handle time range selection for annotation
  const handleMarkStart = () => {
    setMarkStart(currentTime);
  };

  const handleMarkEnd = () => {
    if (markStart !== null && onTimeSelect) {
      const anchor: TimestampAnchor = {
        startTime: Math.min(markStart, currentTime),
        endTime: Math.max(markStart, currentTime),
      };
      onTimeSelect(anchor);
      setMarkStart(null);
    }
  };

  const handleCancelMark = () => {
    setMarkStart(null);
  };

  return (
    <div className={cn('flex flex-col', className)}>
      {/* Video.js player */}
      <div ref={videoRef} className="w-full" data-vjs-player />

      {/* Annotation timeline (PRD 5.4: visual timeline with annotation density markers) */}
      {duration > 0 && (
        <div className="relative mt-2">
          {/* Timeline bar */}
          <div
            className="relative h-8 bg-muted rounded-full overflow-hidden cursor-pointer"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const pct = (e.clientX - rect.left) / rect.width;
              seekTo(pct * duration);
            }}
            role="slider"
            aria-label="Media timeline with annotation markers"
            aria-valuenow={Math.round(currentTime)}
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') seekTo(Math.min(duration, currentTime + 5));
              if (e.key === 'ArrowLeft') seekTo(Math.max(0, currentTime - 5));
            }}
          >
            {/* Playback progress */}
            <div
              className="absolute inset-y-0 left-0 bg-primary/30"
              style={{ width: `${(currentTime / duration) * 100}%` }}
            />

            {/* Mark-in-progress region */}
            {markStart !== null && (
              <div
                className="absolute inset-y-0 bg-yellow-300/40 border-x-2 border-yellow-500"
                style={{
                  left: `${(Math.min(markStart, currentTime) / duration) * 100}%`,
                  width: `${(Math.abs(currentTime - markStart) / duration) * 100}%`,
                }}
              />
            )}

            {/* Annotation density markers */}
            {annotations.map((ann) => {
              const anchor = ann.anchorData as TimestampAnchor;
              if (!anchor.startTime && anchor.startTime !== 0) return null;
              const left = (anchor.startTime / duration) * 100;
              const width = ((anchor.endTime - anchor.startTime) / duration) * 100;
              return (
                <button
                  key={ann.id}
                  className="absolute top-1 h-6 rounded-sm opacity-70 hover:opacity-100 transition-opacity min-w-[4px]"
                  style={{
                    left: `${left}%`,
                    width: `${Math.max(width, 0.5)}%`,
                    backgroundColor: ann.highlightColor,
                  }}
                  title={`${ann.author.displayName}: ${(ann.bodyPlain || '').slice(0, 50)}`}
                  aria-label={`Annotation at ${formatTime(anchor.startTime)}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    seekTo(anchor.startTime);
                    onAnnotationClick?.(ann);
                  }}
                />
              );
            })}

            {/* Playhead */}
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-foreground"
              style={{ left: `${(currentTime / duration) * 100}%` }}
            />
          </div>

          {/* Time display */}
          <div className="flex items-center justify-between mt-1 text-xs text-muted-foreground">
            <span>{formatTime(currentTime)}</span>
            <span>{formatTime(duration)}</span>
          </div>
        </div>
      )}

      {/* Mark controls */}
      <div className="flex items-center gap-2 mt-2" role="toolbar" aria-label="Time range marking">
        {markStart === null ? (
          <button
            onClick={handleMarkStart}
            className="px-3 py-1.5 text-sm border rounded hover:bg-muted focus:outline-none focus:ring-2 focus:ring-ring"
            aria-label="Mark start of annotation range"
          >
            Mark In ({formatTime(currentTime)})
          </button>
        ) : (
          <>
            <span className="text-xs text-muted-foreground">
              From {formatTime(markStart)}
            </span>
            <button
              onClick={handleMarkEnd}
              className="px-3 py-1.5 text-sm bg-primary text-primary-foreground rounded focus:outline-none focus:ring-2 focus:ring-ring"
              aria-label="Mark end of annotation range"
            >
              Mark Out ({formatTime(currentTime)})
            </button>
            <button
              onClick={handleCancelMark}
              className="px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground"
            >
              Cancel
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}
