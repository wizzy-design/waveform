import {
  type AudioAsset,
  MAX_FILE_BYTES,
  SAMPLE_AUDIO_NAME,
  SAMPLE_AUDIO_PATH,
  TIMELINE_PEAK_BUCKETS,
  WARN_FILE_BYTES,
} from './types';

const ALLOWED_EXTENSIONS = new Set(['.mp3', '.wav', '.m4a']);
const ALLOWED_MIME_TYPES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
  'audio/mp4',
  'audio/x-m4a',
  'audio/m4a',
  'audio/aac',
]);

export interface FileValidationResult {
  ok: boolean;
  error?: string;
  warning?: string;
}

function getExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  if (idx === -1) return '';
  return filename.slice(idx).toLowerCase();
}

export function validateAudioFile(file: File): FileValidationResult {
  if (!file || file.size === 0) {
    return {
      ok: false,
      error: 'The selected file is empty. Please choose a valid MP3, WAV, or M4A file.',
    };
  }

  const ext = getExtension(file.name);
  const mime = (file.type || '').toLowerCase();
  const extAllowed = ALLOWED_EXTENSIONS.has(ext);
  const mimeAllowed = mime ? ALLOWED_MIME_TYPES.has(mime) : false;

  if (!extAllowed && !mimeAllowed) {
    return {
      ok: false,
      error: `Unsupported file format ("${file.name}"). Please upload an MP3, WAV, or M4A audio file.`,
    };
  }

  if (file.size > MAX_FILE_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(0);
    return {
      ok: false,
      error: `This file is too large (${mb} MB). Because decoding runs entirely in your browser, please choose a file under 150 MB.`,
    };
  }

  if (file.size > WARN_FILE_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(0);
    return {
      ok: true,
      warning: `Large file (${mb} MB). Decoding and export may take a little longer and use more memory.`,
    };
  }

  return { ok: true };
}

function createAudioContext(): AudioContext {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Your browser does not support the Web Audio API.');
  }
  return new AudioCtx();
}

export function extractWaveformPeaks(buffer: AudioBuffer, bucketCount = TIMELINE_PEAK_BUCKETS): Float32Array {
  const totalSamples = buffer.length;
  const channels = buffer.numberOfChannels;
  const peaks = new Float32Array(bucketCount);

  if (totalSamples === 0 || channels === 0) {
    return peaks;
  }

  const channelData: Float32Array[] = [];
  for (let c = 0; c < channels; c += 1) {
    channelData.push(buffer.getChannelData(c));
  }

  const blockSize = totalSamples / bucketCount;
  let globalMax = 0;

  for (let i = 0; i < bucketCount; i += 1) {
    const start = Math.floor(i * blockSize);
    const end = Math.min(totalSamples, Math.max(start + 1, Math.floor((i + 1) * blockSize)));
    // Stride large blocks so huge files extract instantaneously
    const stride = Math.max(1, Math.floor((end - start) / 256));
    let peak = 0;

    for (let s = start; s < end; s += stride) {
      let sample = 0;
      for (let c = 0; c < channels; c += 1) {
        sample += Math.abs(channelData[c][s]);
      }
      sample /= channels;
      if (sample > peak) peak = sample;
    }

    peaks[i] = peak;
    if (peak > globalMax) globalMax = peak;
  }

  if (globalMax > 0) {
    for (let i = 0; i < bucketCount; i += 1) {
      peaks[i] = Math.min(1, peaks[i] / globalMax);
    }
  }

  return peaks;
}

async function decodeArrayBuffer(arrayBuffer: ArrayBuffer, name: string, fileSize: number): Promise<AudioAsset> {
  const ctx = createAudioContext();
  try {
    // decodeAudioData detaches the buffer, so pass a copy if needed
    const bufferCopy = arrayBuffer.slice(0);
    const buffer = await ctx.decodeAudioData(bufferCopy);
    if (!buffer || buffer.duration <= 0 || buffer.length === 0) {
      throw new Error('Decoded audio has no playable duration.');
    }
    const peaks = extractWaveformPeaks(buffer, TIMELINE_PEAK_BUCKETS);
    return {
      name,
      fileSize,
      duration: buffer.duration,
      sampleRate: buffer.sampleRate,
      numberOfChannels: buffer.numberOfChannels,
      buffer,
      peaks,
    };
  } catch (err) {
    const message =
      err instanceof Error && err.message.includes('no playable duration')
        ? err.message
        : 'Could not decode this audio file. It may be corrupted or use an unsupported codec.';
    throw new Error(message);
  } finally {
    await ctx.close().catch(() => {});
  }
}

export async function decodeAudioFile(file: File): Promise<AudioAsset> {
  const arrayBuffer = await file.arrayBuffer();
  return decodeArrayBuffer(arrayBuffer, file.name, file.size);
}

export async function loadSampleAudio(): Promise<AudioAsset> {
  const res = await fetch(SAMPLE_AUDIO_PATH);
  if (!res.ok) {
    throw new Error(`Could not load sample audio (${SAMPLE_AUDIO_PATH}, HTTP ${res.status}).`);
  }
  const arrayBuffer = await res.arrayBuffer();
  if (arrayBuffer.byteLength === 0) {
    throw new Error('Sample audio file is empty.');
  }
  return decodeArrayBuffer(arrayBuffer, SAMPLE_AUDIO_NAME, arrayBuffer.byteLength);
}

/**
 * Slices a decoded AudioBuffer to the exact trimmed [startSec, endSec] range.
 */
export function sliceAudioBuffer(buffer: AudioBuffer, startSec: number, endSec: number): AudioBuffer {
  const sampleRate = buffer.sampleRate;
  const startSample = Math.max(0, Math.min(buffer.length - 1, Math.floor(startSec * sampleRate)));
  const endSample = Math.max(startSample + 1, Math.min(buffer.length, Math.floor(endSec * sampleRate)));
  const frameCount = endSample - startSample;

  const sliced = new AudioBuffer({
    length: frameCount,
    numberOfChannels: buffer.numberOfChannels,
    sampleRate,
  });

  for (let c = 0; c < buffer.numberOfChannels; c += 1) {
    const sourceData = buffer.getChannelData(c);
    const targetData = sliced.getChannelData(c);
    targetData.set(sourceData.subarray(startSample, endSample));
  }

  return sliced;
}

/**
 * Deterministic amplitude envelope centered at `timeSec` for frame-exact preview and export.
 */
export function computeFrameAmplitudes(
  buffer: AudioBuffer,
  timeSec: number,
  barCount: number,
  windowSec = 0.72,
): Float32Array {
  const values = new Float32Array(barCount);
  const sampleRate = buffer.sampleRate;
  const totalSamples = buffer.length;
  const channels = buffer.numberOfChannels;

  if (totalSamples === 0 || channels === 0 || barCount <= 0) {
    return values;
  }

  const windowSamples = Math.max(barCount, Math.floor(windowSec * sampleRate));
  const halfWindow = Math.floor(windowSamples / 2);
  const centerSample = Math.floor(timeSec * sampleRate);
  const startBase = centerSample - halfWindow;
  const samplesPerBar = windowSamples / barCount;

  const channelData: Float32Array[] = [];
  for (let c = 0; c < channels; c += 1) {
    channelData.push(buffer.getChannelData(c));
  }

  for (let i = 0; i < barCount; i += 1) {
    const segStart = Math.floor(startBase + i * samplesPerBar);
    const segEnd = Math.floor(startBase + (i + 1) * samplesPerBar);
    const clampedStart = Math.max(0, segStart);
    const clampedEnd = Math.min(totalSamples, segEnd);

    if (clampedEnd <= clampedStart) {
      values[i] = 0.04;
      continue;
    }

    const stride = Math.max(1, Math.floor((clampedEnd - clampedStart) / 64));
    let sumSq = 0;
    let count = 0;

    for (let s = clampedStart; s < clampedEnd; s += stride) {
      let sample = 0;
      for (let c = 0; c < channels; c += 1) {
        sample += channelData[c][s];
      }
      sample /= channels;
      sumSq += sample * sample;
      count += 1;
    }

    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    // Slight perceptual boost so quiet speech reads nicely on screen
    const normalized = Math.min(1, Math.pow(rms * 2.8, 0.72));
    // Gentle edge taper across the window
    const normPos = barCount > 1 ? i / (barCount - 1) : 0.5;
    const taper = 0.35 + 0.65 * Math.sin(normPos * Math.PI);
    values[i] = Math.max(0.05, normalized * taper);
  }

  return values;
}
