'use client';

import {
  useEffect,
  useRef,
  useState,
  useCallback,
  type PointerEvent as ReactPointerEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { Play, Pause } from 'lucide-react';
import { MAX_CLIP_SECONDS } from '@/lib/types';
import { clamp, clampTrimEnd, clampTrimStart, formatTimecode } from '@/lib/timecode';

interface TrimTimelineProps {
  peaks: Float32Array;
  duration: number;
  trimStart: number;
  trimEnd: number;
  currentTime: number; // absolute time within full audio (seconds)
  isPlaying: boolean;
  accentColor: string;
  onTrimChange: (start: number, end: number) => void;
  onSeek: (timeSec: number) => void;
  onTogglePlay: () => void;
}

type DragTarget = 'start' | 'end' | 'playhead' | null;

export function TrimTimeline({
  peaks,
  duration,
  trimStart,
  trimEnd,
  currentTime,
  isPlaying,
  accentColor,
  onTrimChange,
  onSeek,
  onTogglePlay,
}: TrimTimelineProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [dragTarget, setDragTarget] = useState<DragTarget>(null);
  const [trackWidth, setTrackWidth] = useState(0);

  const clipDuration = Math.max(0, trimEnd - trimStart);
  const safeDuration = Math.max(0.01, duration);

  const startPct = (trimStart / safeDuration) * 100;
  const endPct = (trimEnd / safeDuration) * 100;
  const playheadPct = clamp((currentTime / safeDuration) * 100, 0, 100);

  // Measure track container for crisp DPR waveform canvas
  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;

    const updateWidth = () => {
      setTrackWidth(el.clientWidth);
    };
    updateWidth();

    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Draw full waveform canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || trackWidth <= 0) return;

    const height = 64;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(trackWidth * dpr);
    canvas.height = Math.round(height * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, trackWidth, height);

    const count = peaks.length;
    if (count === 0) return;

    const barStep = trackWidth / count;
    const barWidth = Math.max(1, barStep - 1);
    const centerY = height / 2;
    const maxAmp = height * 0.44;

    const startRatio = trimStart / safeDuration;
    const endRatio = trimEnd / safeDuration;

    for (let i = 0; i < count; i += 1) {
      const ratio = i / count;
      const inRange = ratio >= startRatio && ratio <= endRatio;
      const amp = Math.max(0.06, peaks[i]) * maxAmp;
      const x = i * barStep;

      ctx.fillStyle = inRange ? accentColor : '#3a3e48';
      ctx.globalAlpha = inRange ? 0.85 : 0.65;
      ctx.fillRect(x, centerY - amp, barWidth, amp * 2);
    }
    ctx.globalAlpha = 1;
  }, [peaks, trackWidth, trimStart, trimEnd, safeDuration, accentColor]);

  const timeFromClientX = useCallback(
    (clientX: number): number => {
      const el = trackRef.current;
      if (!el) return 0;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return 0;
      const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
      return ratio * duration;
    },
    [duration],
  );

  const handlePointerDown = (target: DragTarget) => (e: ReactPointerEvent<HTMLElement>) => {
    if (!target) return;
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragTarget(target);

    if (target === 'playhead') {
      const t = clamp(timeFromClientX(e.clientX), trimStart, trimEnd);
      onSeek(t);
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    if (!dragTarget) return;
    const t = timeFromClientX(e.clientX);

    if (dragTarget === 'start') {
      const next = clampTrimStart(t, trimEnd, duration);
      onTrimChange(next.start, next.end);
      if (currentTime < next.start) onSeek(next.start);
    } else if (dragTarget === 'end') {
      const next = clampTrimEnd(t, trimStart, duration);
      onTrimChange(next.start, next.end);
      if (currentTime > next.end) onSeek(next.end);
    } else if (dragTarget === 'playhead') {
      onSeek(clamp(t, trimStart, trimEnd));
    }
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLElement>) => {
    if (!dragTarget) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragTarget(null);
  };

  const handleHandleKeyDown =
    (which: 'start' | 'end') => (e: ReactKeyboardEvent<HTMLDivElement>) => {
      const step = e.shiftKey ? 1 : 0.2;
      let delta = 0;
      if (e.key === 'ArrowLeft') delta = -step;
      else if (e.key === 'ArrowRight') delta = step;
      else if (e.key === 'Home') {
        e.preventDefault();
        if (which === 'start') {
          const next = clampTrimStart(0, trimEnd, duration);
          onTrimChange(next.start, next.end);
        }
        return;
      } else if (e.key === 'End') {
        e.preventDefault();
        if (which === 'end') {
          const next = clampTrimEnd(duration, trimStart, duration);
          onTrimChange(next.start, next.end);
        }
        return;
      } else {
        return;
      }

      e.preventDefault();
      if (which === 'start') {
        const next = clampTrimStart(trimStart + delta, trimEnd, duration);
        onTrimChange(next.start, next.end);
      } else {
        const next = clampTrimEnd(trimEnd + delta, trimStart, duration);
        onTrimChange(next.start, next.end);
      }
    };

  return (
    <section
      aria-label="Trim timeline"
      className="border-t border-[var(--wf-border)] bg-[var(--wf-surface)] px-4 py-3 sm:px-5"
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause clip' : 'Play clip'}
            className="inline-flex h-8 w-8 items-center justify-center bg-[var(--wf-accent)] text-[#061311] transition-opacity hover:opacity-90"
          >
            {isPlaying ? (
              <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4 translate-x-[1px] fill-current" aria-hidden="true" />
            )}
          </button>

          <div className="flex items-baseline gap-2 font-mono text-xs tabular-nums">
            <span className="text-sm font-medium text-[var(--wf-text)]">
              {formatTimecode(Math.max(0, currentTime - trimStart))}
            </span>
            <span className="text-[var(--wf-muted)]">/</span>
            <span className="text-[var(--wf-muted)]">{formatTimecode(clipDuration)}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 font-mono text-xs text-[var(--wf-muted)] tabular-nums">
          <span>
            In <strong className="font-medium text-[var(--wf-text)]">{formatTimecode(trimStart)}</strong>
          </span>
          <span>
            Out <strong className="font-medium text-[var(--wf-text)]">{formatTimecode(trimEnd)}</strong>
          </span>
          <span>
            Max <strong className="font-medium text-[var(--wf-text)]">{MAX_CLIP_SECONDS}s</strong>
          </span>
        </div>
      </div>

      {/* Waveform scrubber track */}
      <div
        ref={trackRef}
        onPointerDown={handlePointerDown('playhead')}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="relative h-16 w-full cursor-crosshair touch-none select-none overflow-hidden border border-[var(--wf-border)] bg-[var(--wf-well)]"
      >
        <canvas
          ref={canvasRef}
          className="pointer-events-none block h-full w-full"
          aria-hidden="true"
        />

        {/* Dimmed outside regions */}
        <div
          className="pointer-events-none absolute inset-y-0 left-0 bg-black/55"
          style={{ width: `${startPct}%` }}
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute inset-y-0 right-0 bg-black/55"
          style={{ width: `${Math.max(0, 100 - endPct)}%` }}
          aria-hidden="true"
        />

        {/* Selected region top & bottom border */}
        <div
          className="pointer-events-none absolute inset-y-0 border-y-2 border-[var(--wf-accent)]"
          style={{
            left: `${startPct}%`,
            width: `${Math.max(0, endPct - startPct)}%`,
          }}
          aria-hidden="true"
        />

        {/* Playhead line */}
        <div
          className="pointer-events-none absolute inset-y-0 w-[2px] bg-white shadow-[0_0_6px_rgba(0,0,0,0.6)]"
          style={{ left: `calc(${playheadPct}% - 1px)` }}
          aria-hidden="true"
        />

        {/* Trim start handle */}
        <div
          role="slider"
          tabIndex={0}
          aria-label="Trim start handle"
          aria-valuemin={0}
          aria-valuemax={Number(trimEnd.toFixed(2))}
          aria-valuenow={Number(trimStart.toFixed(2))}
          aria-valuetext={formatTimecode(trimStart)}
          onPointerDown={handlePointerDown('start')}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onKeyDown={handleHandleKeyDown('start')}
          style={{ left: `calc(${startPct}% - 6px)` }}
          className="group absolute inset-y-0 z-10 flex w-3 cursor-ew-resize items-center justify-center bg-[var(--wf-accent)] outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-1 focus-visible:ring-offset-black"
        >
          <span className="h-5 w-[2px] bg-[#061311]/70" aria-hidden="true" />
        </div>

        {/* Trim end handle */}
        <div
          role="slider"
          tabIndex={0}
          aria-label="Trim end handle"
          aria-valuemin={Number(trimStart.toFixed(2))}
          aria-valuemax={Number(Math.min(duration, trimStart + MAX_CLIP_SECONDS).toFixed(2))}
          aria-valuenow={Number(trimEnd.toFixed(2))}
          aria-valuetext={formatTimecode(trimEnd)}
          onPointerDown={handlePointerDown('end')}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onKeyDown={handleHandleKeyDown('end')}
          style={{ left: `calc(${endPct}% - 6px)` }}
          className="group absolute inset-y-0 z-10 flex w-3 cursor-ew-resize items-center justify-center bg-[var(--wf-accent)] outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-1 focus-visible:ring-offset-black"
        >
          <span className="h-5 w-[2px] bg-[#061311]/70" aria-hidden="true" />
        </div>
      </div>
    </section>
  );
}
