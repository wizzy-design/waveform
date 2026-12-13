export type AspectRatio = '9:16' | '1:1' | '16:9';

export type WaveformStyle = 'bars' | 'line' | 'mirrored';

export interface Caption {
  id: string;
  /** Seconds relative to the start of the trimmed clip (0..clipDuration). */
  start: number;
  /** Seconds relative to the start of the trimmed clip (0..clipDuration). */
  end: number;
  text: string;
}

export interface AudiogramSettings {
  aspectRatio: AspectRatio;
  waveformStyle: WaveformStyle;
  accentColor: string;
  backgroundColor: string;
  textColor: string;
  backgroundImageUrl: string | null;
  backgroundImageName: string | null;
  title: string;
}

export interface AudioAsset {
  name: string;
  fileSize: number;
  duration: number;
  sampleRate: number;
  numberOfChannels: number;
  buffer: AudioBuffer;
  peaks: Float32Array;
}

export interface ExportState {
  status: 'idle' | 'checking' | 'exporting' | 'done' | 'error' | 'cancelled';
  progress: number;
  message?: string;
  downloadUrl?: string;
  filename?: string;
  sizeBytes?: number;
}

export interface ExportSupportInfo {
  checked: boolean;
  supported: boolean;
  needsAacFallback: boolean;
  videoCodec: 'avc' | null;
  audioCodec: 'aac' | null;
  reason?: string;
}

export const ASPECT_RATIO_DIMENSIONS: Record<AspectRatio, { width: number; height: number; label: string }> = {
  '9:16': { width: 1080, height: 1920, label: '9:16 Vertical' },
  '1:1': { width: 1080, height: 1080, label: '1:1 Square' },
  '16:9': { width: 1920, height: 1080, label: '16:9 Landscape' },
};

export const SAMPLE_AUDIO_PATH = '/sample.m4a';
export const SAMPLE_AUDIO_NAME = 'sample.m4a';

export const SAMPLE_CAPTIONS: Caption[] = [
  {
    id: 'sample-cap-1',
    start: 1.8,
    end: 5.1,
    text: 'Hello everyone, my name is Wisdom Mighty Ochei.',
  },
  {
    id: 'sample-cap-2',
    start: 5.2,
    end: 8.6,
    text: "I'm a full-stack developer based in Nigeria.",
  },
  {
    id: 'sample-cap-3',
    start: 9.2,
    end: 14.9,
    text: 'I have three years of experience across frontend and backend.',
  },
];

export const MAX_CLIP_SECONDS = 60;
export const MIN_CLIP_SECONDS = 1;
export const WARN_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_FILE_BYTES = 150 * 1024 * 1024;
export const EXPORT_FPS = 30;
export const TIMELINE_PEAK_BUCKETS = 360;

export const DEFAULT_SETTINGS: AudiogramSettings = {
  aspectRatio: '1:1',
  waveformStyle: 'bars',
  accentColor: '#14b8a6',
  backgroundColor: '#222732',
  textColor: '#f1f3f7',
  backgroundImageUrl: null,
  backgroundImageName: null,
  title: 'WaveForm Episode Clip',
};
