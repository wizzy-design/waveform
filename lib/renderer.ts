import { computeFrameAmplitudes } from './audio';
import { type AudiogramSettings, type Caption } from './types';

export interface RenderFrameParams {
  width: number;
  height: number;
  settings: AudiogramSettings;
  audioBuffer: AudioBuffer;
  /** Time relative to start of trimmed clip (0..clipDurationSec). */
  currentTimeSec: number;
  /** Absolute trim start offset inside audioBuffer (seconds). */
  trimStartSec: number;
  /** Total trimmed clip duration (seconds). */
  clipDurationSec: number;
  captions: Caption[];
  backgroundImage: HTMLImageElement | null;
}

type Any2DContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function wrapText(
  ctx: Any2DContext,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      if (lines.length >= maxLines - 1) {
        current = words.slice(i).join(' ');
        // Truncate last line gracefully if it still overflows
        while (current.length > 1 && ctx.measureText(`${current}…`).width > maxWidth) {
          current = current.slice(0, -1).trimEnd();
        }
        if (ctx.measureText(current).width > maxWidth) {
          current = `${current}…`;
        }
        break;
      }
      current = words[i];
    }
  }

  lines.push(current);
  return lines.slice(0, maxLines);
}

function drawCoverImage(
  ctx: Any2DContext,
  image: HTMLImageElement,
  width: number,
  height: number,
): void {
  const imgRatio = image.naturalWidth / Math.max(1, image.naturalHeight);
  const canvasRatio = width / Math.max(1, height);

  let sx = 0;
  let sy = 0;
  let sw = image.naturalWidth;
  let sh = image.naturalHeight;

  if (imgRatio > canvasRatio) {
    sw = image.naturalHeight * canvasRatio;
    sx = (image.naturalWidth - sw) / 2;
  } else {
    sh = image.naturalWidth / canvasRatio;
    sy = (image.naturalHeight - sh) / 2;
  }

  ctx.drawImage(image, sx, sy, sw, sh, 0, 0, width, height);
}

function drawWaveform(
  ctx: Any2DContext,
  amplitudes: Float32Array,
  style: AudiogramSettings['waveformStyle'],
  color: string,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  const count = amplitudes.length;
  if (count === 0) return;

  const centerY = y + height / 2;
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;

  if (style === 'bars') {
    const step = width / count;
    const gap = Math.max(2, step * 0.34);
    const barW = Math.max(2, step - gap);
    const radius = Math.min(barW / 2, 6);

    for (let i = 0; i < count; i += 1) {
      const amp = amplitudes[i];
      const barH = Math.max(barW, amp * height * 0.9);
      const bx = x + i * step + gap / 2;
      const by = centerY - barH / 2;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(bx, by, barW, barH, radius);
      } else {
        ctx.rect(bx, by, barW, barH);
      }
      ctx.fill();
    }
  } else if (style === 'mirrored') {
    const step = width / count;
    const gap = Math.max(2, step * 0.3);
    const barW = Math.max(2, step - gap);
    const midGap = Math.max(4, height * 0.03);
    const maxHalf = (height - midGap) * 0.48;

    // Upper half (full opacity)
    for (let i = 0; i < count; i += 1) {
      const barH = Math.max(3, amplitudes[i] * maxHalf);
      const bx = x + i * step + gap / 2;
      ctx.globalAlpha = 1;
      ctx.fillRect(bx, centerY - midGap / 2 - barH, barW, barH);

      // Lower reflection (softer opacity)
      ctx.globalAlpha = 0.42;
      ctx.fillRect(bx, centerY + midGap / 2, barW, barH * 0.72);
    }
    ctx.globalAlpha = 1;

    // Center baseline
    ctx.globalAlpha = 0.25;
    ctx.fillRect(x, centerY - 1, width, 2);
    ctx.globalAlpha = 1;
  } else {
    // 'line' style: smooth oscillating line modulated by amplitude envelope
    const points: Array<{ px: number; py: number }> = [];
    for (let i = 0; i < count; i += 1) {
      const ratio = count > 1 ? i / (count - 1) : 0.5;
      const px = x + ratio * width;
      const sign = i % 2 === 0 ? 1 : -1;
      const py = centerY + sign * amplitudes[i] * height * 0.42;
      points.push({ px, py });
    }

    ctx.lineWidth = Math.max(4, height * 0.025);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(points[0].px, points[0].py);

    for (let i = 1; i < points.length - 1; i += 1) {
      const midX = (points[i].px + points[i + 1].px) / 2;
      const midY = (points[i].py + points[i + 1].py) / 2;
      ctx.quadraticCurveTo(points[i].px, points[i].py, midX, midY);
    }
    const last = points[points.length - 1];
    ctx.lineTo(last.px, last.py);
    ctx.stroke();

    // Subtle baseline
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, centerY);
    ctx.lineTo(x + width, centerY);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}

/**
 * Shared frame renderer used identically by BOTH live preview and frame-by-frame MP4 export.
 */
export function drawAudiogramFrame(
  ctx: Any2DContext,
  params: RenderFrameParams,
): void {
  const {
    width,
    height,
    settings,
    audioBuffer,
    currentTimeSec,
    trimStartSec,
    clipDurationSec,
    captions,
    backgroundImage,
  } = params;

  const isPortrait = height > width;
  const isLandscape = width > height;
  const padX = Math.round(width * (isLandscape ? 0.09 : 0.1));
  const contentWidth = width - padX * 2;
  const resolvedFontVar =
    typeof window !== 'undefined'
      ? getComputedStyle(document.documentElement).getPropertyValue('--font-dm-sans').trim()
      : '';
  const fontFamily = resolvedFontVar
    ? `${resolvedFontVar}, "DM Sans", system-ui, -apple-system, sans-serif`
    : '"DM Sans", system-ui, -apple-system, sans-serif';

  // 1. Background colour or cover image
  ctx.fillStyle = settings.backgroundColor || '#111318';
  ctx.fillRect(0, 0, width, height);

  if (backgroundImage && backgroundImage.complete && backgroundImage.naturalWidth > 0) {
    drawCoverImage(ctx, backgroundImage, width, height);
    // Subtle dark scrim so waveform & text stay legible
    ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
    ctx.fillRect(0, 0, width, height);
  }

  // 2. Title text
  const titleText = settings.title.trim();
  const titleSize = isPortrait ? 68 : isLandscape ? 58 : 62;
  if (titleText) {
    ctx.save();
    ctx.font = `600 ${titleSize}px ${fontFamily}`;
    ctx.fillStyle = settings.textColor || '#f3f4f6';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const titleLines = wrapText(ctx, titleText, contentWidth, 3);
    const lineHeight = titleSize * 1.18;
    const titleTop = isPortrait
      ? height * 0.17
      : isLandscape
        ? height * 0.14
        : height * 0.14;

    titleLines.forEach((line, idx) => {
      ctx.fillText(line, width / 2, titleTop + idx * lineHeight);
    });
    ctx.restore();
  }

  // 3. Deterministic audio waveform
  const barCount = settings.waveformStyle === 'line' ? 56 : isLandscape ? 52 : 40;
  const absTime = trimStartSec + Math.max(0, currentTimeSec);
  const amplitudes = computeFrameAmplitudes(audioBuffer, absTime, barCount);

  const waveHeight = isPortrait ? height * 0.2 : isLandscape ? height * 0.28 : height * 0.26;
  const waveTop = isPortrait
    ? height * 0.42
    : isLandscape
      ? height * 0.37
      : height * 0.39;

  drawWaveform(
    ctx,
    amplitudes,
    settings.waveformStyle,
    settings.accentColor || '#14b8a6',
    padX,
    waveTop,
    contentWidth,
    waveHeight,
  );

  // 4. Synced caption line
  const activeCaption = captions.find(
    (c) =>
      c.text.trim().length > 0 &&
      currentTimeSec >= c.start &&
      currentTimeSec <= c.end,
  );

  if (activeCaption) {
    const capSize = isPortrait ? 48 : isLandscape ? 42 : 44;
    ctx.save();
    ctx.font = `500 ${capSize}px ${fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const lines = wrapText(ctx, activeCaption.text, contentWidth * 0.92, 3);
    const lineHeight = capSize * 1.3;
    const totalTextHeight = lines.length * lineHeight;
    const capCenterY = isPortrait
      ? height * 0.77
      : isLandscape
        ? height * 0.8
        : height * 0.8;

    // Subtle backing pill behind caption for readability on any background
    const widest = lines.reduce((max, l) => Math.max(max, ctx.measureText(l).width), 0);
    const pillPadX = capSize * 0.55;
    const pillPadY = capSize * 0.32;
    const pillW = Math.min(contentWidth, widest + pillPadX * 2);
    const pillH = totalTextHeight + pillPadY * 2;
    const pillX = (width - pillW) / 2;
    const pillY = capCenterY - pillH / 2;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(pillX, pillY, pillW, pillH, 12);
    } else {
      ctx.rect(pillX, pillY, pillW, pillH);
    }
    ctx.fill();

    ctx.fillStyle = settings.textColor || '#f3f4f6';
    const firstLineY = capCenterY - totalTextHeight / 2 + lineHeight / 2;
    lines.forEach((line, idx) => {
      ctx.fillText(line, width / 2, firstLineY + idx * lineHeight);
    });
    ctx.restore();
  }

  // 5. Minimal progress hairline along bottom edge
  const progress =
    clipDurationSec > 0
      ? Math.min(1, Math.max(0, currentTimeSec / clipDurationSec))
      : 0;
  const barHeight = Math.max(6, Math.round(height * 0.007));
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.fillRect(0, height - barHeight, width, barHeight);
  ctx.fillStyle = settings.accentColor || '#14b8a6';
  ctx.fillRect(0, height - barHeight, width * progress, barHeight);
}
