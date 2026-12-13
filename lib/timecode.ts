import { MAX_CLIP_SECONDS, MIN_CLIP_SECONDS } from './types';

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function formatTimecode(seconds: number, includeTenths = true): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  if (!includeTenths) {
    return `${mm}:${ss}`;
  }
  const tenths = Math.floor((safe % 1) * 10);
  return `${mm}:${ss}.${tenths}`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

export function clampTrimStart(
  nextStart: number,
  currentEnd: number,
  duration: number,
): { start: number; end: number } {
  const minClip = Math.min(MIN_CLIP_SECONDS, duration);
  const maxStart = Math.max(0, currentEnd - minClip);
  const start = clamp(nextStart, 0, maxStart);
  const maxEnd = Math.min(duration, start + MAX_CLIP_SECONDS);
  const end = currentEnd > maxEnd ? maxEnd : currentEnd;
  return {
    start: Number(start.toFixed(2)),
    end: Number(end.toFixed(2)),
  };
}

export function clampTrimEnd(
  nextEnd: number,
  currentStart: number,
  duration: number,
): { start: number; end: number } {
  const minClip = Math.min(MIN_CLIP_SECONDS, duration);
  const minEnd = Math.min(duration, currentStart + minClip);
  const maxEnd = Math.min(duration, currentStart + MAX_CLIP_SECONDS);
  const end = clamp(nextEnd, minEnd, maxEnd);
  return {
    start: Number(currentStart.toFixed(2)),
    end: Number(end.toFixed(2)),
  };
}

export function initialTrimRange(duration: number): { start: number; end: number } {
  const safeDuration = Math.max(0, duration);
  return {
    start: 0,
    end: Number(Math.min(safeDuration, MAX_CLIP_SECONDS).toFixed(2)),
  };
}
