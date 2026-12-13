import { sliceAudioBuffer } from './audio';
import { drawAudiogramFrame } from './renderer';
import {
  ASPECT_RATIO_DIMENSIONS,
  type AudioAsset,
  type AudiogramSettings,
  type Caption,
  EXPORT_FPS,
  type ExportSupportInfo,
} from './types';

let aacFallbackRegistered = false;

export async function checkExportSupport(): Promise<ExportSupportInfo> {
  if (typeof window === 'undefined') {
    return {
      checked: true,
      supported: false,
      needsAacFallback: false,
      videoCodec: null,
      audioCodec: null,
      reason: 'Export only runs in the browser.',
    };
  }

  const hasWebCodecs =
    typeof window.VideoEncoder !== 'undefined' &&
    typeof window.AudioEncoder !== 'undefined' &&
    typeof window.VideoFrame !== 'undefined';

  if (!hasWebCodecs) {
    return {
      checked: true,
      supported: false,
      needsAacFallback: false,
      videoCodec: null,
      audioCodec: null,
      reason: 'Your browser does not support WebCodecs. Try Chrome, Edge, or a recent Firefox/Safari.',
    };
  }

  try {
    const { canEncodeVideo, canEncodeAudio } = await import('mediabunny');
    const videoOk = await canEncodeVideo('avc', {
      width: 1080,
      height: 1080,
      bitrate: 4_000_000,
    });

    if (!videoOk) {
      return {
        checked: true,
        supported: false,
        needsAacFallback: false,
        videoCodec: null,
        audioCodec: null,
        reason: 'This browser cannot encode H.264 (AVC) video for MP4 export.',
      };
    }

    const nativeAacOk = await canEncodeAudio('aac', {
      sampleRate: 48000,
      numberOfChannels: 2,
      bitrate: 128_000,
    });

    return {
      checked: true,
      supported: true,
      needsAacFallback: !nativeAacOk,
      videoCodec: 'avc',
      audioCodec: 'aac',
    };
  } catch (err) {
    return {
      checked: true,
      supported: false,
      needsAacFallback: false,
      videoCodec: null,
      audioCodec: null,
      reason: err instanceof Error ? err.message : 'Could not verify codec support.',
    };
  }
}

export interface ExportMp4Options {
  audioAsset: AudioAsset;
  trimStart: number;
  trimEnd: number;
  settings: AudiogramSettings;
  captions: Caption[];
  backgroundImage: HTMLImageElement | null;
  onProgress: (progress: number) => void;
  signal: AbortSignal;
}

export interface ExportMp4Result {
  blob: Blob;
  filename: string;
}

function makeFilename(audioName: string, aspectRatio: string): string {
  const base = audioName.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-|-$/g, '');
  const ratioSlug = aspectRatio.replace(':', 'x');
  return `${base || 'waveform'}-${ratioSlug}.mp4`;
}

export async function exportAudiogramMp4(options: ExportMp4Options): Promise<ExportMp4Result> {
  const {
    audioAsset,
    trimStart,
    trimEnd,
    settings,
    captions,
    backgroundImage,
    onProgress,
    signal,
  } = options;

  if (signal.aborted) {
    throw new DOMException('Export cancelled', 'AbortError');
  }

  const support = await checkExportSupport();
  if (!support.supported) {
    throw new Error(support.reason || 'MP4 export is not supported in this browser.');
  }

  const mediabunny = await import('mediabunny');
  const {
    Output,
    Mp4OutputFormat,
    BufferTarget,
    CanvasSource,
    AudioBufferSource,
    QUALITY_HIGH,
  } = mediabunny;

  // Register WASM AAC encoder lazily only when the browser lacks native AAC encoding
  if (support.needsAacFallback && !aacFallbackRegistered) {
    const { registerAacEncoder } = await import('@mediabunny/aac-encoder');
    registerAacEncoder();
    aacFallbackRegistered = true;
  }

  const { width, height } = ASPECT_RATIO_DIMENSIONS[settings.aspectRatio];
  const clipDuration = Math.max(0.1, trimEnd - trimStart);
  const fps = EXPORT_FPS;
  const frameDuration = 1 / fps;
  const totalFrames = Math.max(1, Math.ceil(clipDuration * fps));

  // Slice exact audio range
  const trimmedAudio = sliceAudioBuffer(audioAsset.buffer, trimStart, trimEnd);

  // Ensure web fonts (e.g. DM Sans via next/font) are loaded before drawing export frames
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  // Offscreen/detached canvas matching exact export dimensions
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not create canvas context for export.');
  }

  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
    target: new BufferTarget(),
  });

  const videoSource = new CanvasSource(canvas, {
    codec: 'avc',
    bitrate: QUALITY_HIGH,
  });

  const audioSource = new AudioBufferSource({
    codec: 'aac',
    bitrate: 128_000,
  });

  output.addVideoTrack(videoSource, { frameRate: fps });
  output.addAudioTrack(audioSource);

  const onAbort = () => {
    void output.cancel().catch(() => {});
  };
  signal.addEventListener('abort', onAbort, { once: true });

  try {
    await output.start();

    if (signal.aborted) {
      throw new DOMException('Export cancelled', 'AbortError');
    }

    // Encode full trimmed audio buffer once
    await audioSource.add(trimmedAudio);
    audioSource.close();

    // Render and encode frame-by-frame (deterministic, NOT screen recording)
    let lastReport = 0;
    for (let i = 0; i < totalFrames; i += 1) {
      if (signal.aborted) {
        throw new DOMException('Export cancelled', 'AbortError');
      }

      const timestamp = i * frameDuration;
      const duration = Math.min(frameDuration, Math.max(0.001, clipDuration - timestamp));

      drawAudiogramFrame(ctx, {
        width,
        height,
        settings,
        audioBuffer: audioAsset.buffer,
        currentTimeSec: timestamp,
        trimStartSec: trimStart,
        clipDurationSec: clipDuration,
        captions,
        backgroundImage,
      });

      await videoSource.add(timestamp, duration);

      const now = performance.now();
      if (i === totalFrames - 1 || now - lastReport > 50) {
        onProgress((i + 1) / totalFrames);
        lastReport = now;
      }
    }

    videoSource.close();

    if (signal.aborted) {
      throw new DOMException('Export cancelled', 'AbortError');
    }

    await output.finalize();

    const buffer = output.target.buffer;
    if (!buffer || buffer.byteLength === 0) {
      throw new Error('Export finished with an empty MP4 buffer.');
    }

    onProgress(1);
    return {
      blob: new Blob([buffer], { type: 'video/mp4' }),
      filename: makeFilename(audioAsset.name, settings.aspectRatio),
    };
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}
