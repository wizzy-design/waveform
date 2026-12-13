'use client';

import { useEffect, useRef } from 'react';
import {
  ASPECT_RATIO_DIMENSIONS,
  type AspectRatio,
  type AudiogramSettings,
  type Caption,
} from '@/lib/types';
import { drawAudiogramFrame } from '@/lib/renderer';

interface PreviewCanvasProps {
  audioBuffer: AudioBuffer;
  settings: AudiogramSettings;
  currentTimeSec: number; // relative to trimmed clip start
  trimStartSec: number;
  clipDurationSec: number;
  captions: Caption[];
  backgroundImage: HTMLImageElement | null;
  onAspectRatioChange: (ratio: AspectRatio) => void;
}

const ASPECT_OPTIONS: AspectRatio[] = ['9:16', '1:1', '16:9'];

export function PreviewCanvas({
  audioBuffer,
  settings,
  currentTimeSec,
  trimStartSec,
  clipDurationSec,
  captions,
  backgroundImage,
  onAspectRatioChange,
}: PreviewCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { width, height } = ASPECT_RATIO_DIMENSIONS[settings.aspectRatio];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    drawAudiogramFrame(ctx, {
      width,
      height,
      settings,
      audioBuffer,
      currentTimeSec,
      trimStartSec,
      clipDurationSec,
      captions,
      backgroundImage,
    });
  }, [
    width,
    height,
    settings,
    audioBuffer,
    currentTimeSec,
    trimStartSec,
    clipDurationSec,
    captions,
    backgroundImage,
  ]);

  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-4 sm:p-6">
      {/* Aspect ratio switcher */}
      <div
        role="group"
        aria-label="Preview aspect ratio"
        className="inline-flex border border-[var(--wf-border)] bg-[var(--wf-surface)]"
      >
        {ASPECT_OPTIONS.map((ratio) => {
          const active = settings.aspectRatio === ratio;
          return (
            <button
              key={ratio}
              type="button"
              onClick={() => onAspectRatioChange(ratio)}
              aria-pressed={active}
              className={`px-3 py-1.5 font-mono text-xs transition-colors ${
                active
                  ? 'bg-[var(--wf-accent)] font-medium text-[#061311]'
                  : 'text-[var(--wf-muted)] hover:text-[var(--wf-text)]'
              }`}
            >
              {ratio}
            </button>
          );
        })}
      </div>

      {/* Live preview frame */}
      <div className="flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden">
        <canvas
          ref={canvasRef}
          aria-label={`Live ${settings.aspectRatio} audiogram preview`}
          style={{ aspectRatio: `${width} / ${height}` }}
          className="max-h-full max-w-full border border-[var(--wf-border-strong)] bg-black object-contain shadow-2xl"
        />
      </div>

      <p className="font-mono text-[11px] text-[var(--wf-muted)] tabular-nums">
        {width}&times;{height} &middot; 30 fps MP4
      </p>
    </div>
  );
}
