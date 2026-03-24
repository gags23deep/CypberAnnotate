import { useState, useRef, useCallback, useEffect } from 'react';
import { cn } from '@/lib/utils';

/**
 * In-browser audio/video recording via MediaRecorder API.
 *
 * PRD Section 5.5:
 *  - Students can record and post audio annotations (voice comments)
 *  - Students can record and post video annotations (webcam recordings)
 *  - In-browser recording using MediaRecorder API
 *  - Maximum recording length: 3 minutes (configurable by instructor)
 *  - Recordings stored in S3, streamed on playback
 *  - Transcription of audio annotations (accessibility requirement)
 */

interface MediaRecorderWidgetProps {
  /** 'audio' or 'video' */
  mode: 'audio' | 'video';
  /** Max recording duration in seconds (PRD: 3 minutes default) */
  maxDuration?: number;
  /** Called with the recorded Blob when recording is complete */
  onRecordingComplete: (blob: Blob, durationSeconds: number) => void;
  /** Called on error */
  onError?: (error: string) => void;
  className?: string;
}

type RecordingState = 'idle' | 'requesting' | 'recording' | 'stopped';

export function MediaRecorderWidget({
  mode,
  maxDuration = 180, // 3 minutes default (PRD 5.5)
  onRecordingComplete,
  onError,
  className,
}: MediaRecorderWidgetProps) {
  const [state, setState] = useState<RecordingState>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const previewRef = useRef<HTMLVideoElement | null>(null);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopStream();
      if (timerRef.current) clearInterval(timerRef.current);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const stopStream = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  const startRecording = useCallback(async () => {
    setState('requesting');
    chunksRef.current = [];
    setElapsed(0);
    setPreviewUrl(null);

    try {
      const constraints: MediaStreamConstraints =
        mode === 'video'
          ? { audio: true, video: { width: 640, height: 480, facingMode: 'user' } }
          : { audio: true, video: false };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;

      // Show live preview for video
      if (mode === 'video' && previewRef.current) {
        previewRef.current.srcObject = stream;
        previewRef.current.play();
      }

      const mimeType = mode === 'video'
        ? (MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm')
        : (MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm');

      const recorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mimeType });
        const url = URL.createObjectURL(blob);
        setPreviewUrl(url);
        onRecordingComplete(blob, elapsed);
        stopStream();
      };

      recorder.start(1000); // Collect data every second
      setState('recording');

      // Timer with max duration enforcement (PRD 5.5)
      timerRef.current = setInterval(() => {
        setElapsed((prev) => {
          const next = prev + 1;
          if (next >= maxDuration) {
            stopRecording();
          }
          return next;
        });
      }, 1000);
    } catch (err: any) {
      setState('idle');
      onError?.(err.message || 'Failed to access media device');
    }
  }, [mode, maxDuration, onRecordingComplete, onError, elapsed]);

  const stopRecording = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRecorderRef.current?.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
    setState('stopped');
  }, []);

  const resetRecording = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setState('idle');
    setElapsed(0);
  };

  const remaining = maxDuration - elapsed;
  const progress = (elapsed / maxDuration) * 100;

  return (
    <div className={cn('space-y-3', className)} role="region" aria-label={`${mode} recorder`}>
      {/* Live preview (video mode) */}
      {mode === 'video' && state === 'recording' && (
        <video
          ref={previewRef}
          muted
          playsInline
          className="w-full max-w-sm rounded border bg-black"
          aria-label="Camera preview"
        />
      )}

      {/* Playback preview after recording */}
      {previewUrl && (
        <div>
          {mode === 'video' ? (
            <video src={previewUrl} controls className="w-full max-w-sm rounded border" aria-label="Recorded video preview" />
          ) : (
            <audio src={previewUrl} controls className="w-full" aria-label="Recorded audio preview" />
          )}
        </div>
      )}

      {/* Recording progress */}
      {state === 'recording' && (
        <div className="space-y-1">
          <div className="flex items-center justify-between text-sm">
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" aria-hidden="true" />
              Recording
            </span>
            <span className={cn(remaining <= 30 && 'text-red-500 font-medium')} aria-live="polite">
              {formatDuration(elapsed)} / {formatDuration(maxDuration)}
            </span>
          </div>
          <div
            className="h-1.5 bg-muted rounded-full overflow-hidden"
            role="progressbar"
            aria-valuenow={elapsed}
            aria-valuemin={0}
            aria-valuemax={maxDuration}
            aria-label="Recording progress"
          >
            <div
              className={cn('h-full rounded-full transition-all', remaining <= 30 ? 'bg-red-500' : 'bg-primary')}
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}

      {/* Controls */}
      <div className="flex items-center gap-2">
        {state === 'idle' && (
          <button
            onClick={startRecording}
            className="px-4 py-2 text-sm bg-red-500 text-white rounded-full hover:bg-red-600 focus:outline-none focus:ring-2 focus:ring-ring min-w-[44px] min-h-[44px]"
            aria-label={`Start ${mode} recording (max ${formatDuration(maxDuration)})`}
          >
            Record {mode === 'video' ? 'Video' : 'Audio'}
          </button>
        )}

        {state === 'requesting' && (
          <span className="text-sm text-muted-foreground">Requesting access...</span>
        )}

        {state === 'recording' && (
          <button
            onClick={stopRecording}
            className="px-4 py-2 text-sm bg-foreground text-background rounded-full hover:opacity-80 focus:outline-none focus:ring-2 focus:ring-ring min-w-[44px] min-h-[44px]"
            aria-label="Stop recording"
          >
            Stop
          </button>
        )}

        {state === 'stopped' && (
          <button
            onClick={resetRecording}
            className="px-3 py-1.5 text-sm border rounded hover:bg-muted focus:outline-none focus:ring-2 focus:ring-ring"
          >
            Re-record
          </button>
        )}
      </div>

      <p className="text-xs text-muted-foreground">
        Maximum recording length: {formatDuration(maxDuration)}
      </p>
    </div>
  );
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}
