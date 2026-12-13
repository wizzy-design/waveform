'use client';

import { useRef, useState, type DragEvent, type ChangeEvent } from 'react';
import { Upload, AlertCircle, AudioLines } from 'lucide-react';
import { formatFileSize } from '@/lib/timecode';

interface AudioDropzoneProps {
  hasAudio: boolean;
  audioName?: string;
  audioSize?: number;
  isLoading: boolean;
  error: string | null;
  warning: string | null;
  onFileSelected: (file: File) => void;
  onLoadSample: () => void;
}

export function AudioDropzone({
  hasAudio,
  audioName,
  audioSize,
  isLoading,
  error,
  warning,
  onFileSelected,
  onLoadSample,
}: AudioDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onFileSelected(file);
    }
  };

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onFileSelected(file);
    }
    e.target.value = '';
  };

  const triggerPicker = () => {
    inputRef.current?.click();
  };

  if (hasAudio) {
    return (
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <input
          ref={inputRef}
          type="file"
          accept=".mp3,.wav,.m4a,audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a"
          onChange={handleInputChange}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
        />
        <span className="inline-flex min-w-0 items-center gap-2 text-[var(--wf-text)]">
          <AudioLines className="h-4 w-4 shrink-0 text-[var(--wf-accent)]" aria-hidden="true" />
          <span className="max-w-[180px] truncate font-medium sm:max-w-[240px]" title={audioName}>
            {audioName}
          </span>
          {typeof audioSize === 'number' && (
            <span className="font-mono text-xs text-[var(--wf-muted)] tabular-nums">
              {formatFileSize(audioSize)}
            </span>
          )}
        </span>
        <button
          type="button"
          onClick={triggerPicker}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 border border-[var(--wf-border)] px-2.5 py-1 text-xs text-[var(--wf-muted)] transition-colors hover:border-[var(--wf-border-strong)] hover:text-[var(--wf-text)] disabled:opacity-50"
        >
          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
          Replace
        </button>
        {warning && (
          <span role="status" className="text-xs text-amber-400">
            {warning}
          </span>
        )}
        {error && (
          <span role="alert" className="inline-flex items-center gap-1 text-xs text-red-400">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {error}
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`flex w-full max-w-md flex-col items-center justify-center border border-dashed px-6 py-10 text-center transition-colors ${
        isDragging
          ? 'border-[var(--wf-accent)] bg-[var(--wf-accent)]/5'
          : 'border-[var(--wf-border-strong)] bg-[var(--wf-surface)]'
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".mp3,.wav,.m4a,audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a"
        onChange={handleInputChange}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
      />

      <AudioLines className="mb-4 h-8 w-8 text-[var(--wf-accent)]" aria-hidden="true" />
      <h2 className="text-base font-medium text-[var(--wf-text)]">
        Drop an audio clip to begin
      </h2>
      <p className="mt-1.5 text-sm text-[var(--wf-muted)]">
        MP3, WAV, or M4A &middot; Trim up to 60 seconds &middot; Stays in your browser
      </p>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={triggerPicker}
          disabled={isLoading}
          className="inline-flex items-center gap-2 bg-[var(--wf-accent)] px-4 py-2 text-sm font-medium text-[#061311] transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          <Upload className="h-4 w-4" aria-hidden="true" />
          {isLoading ? 'Decoding…' : 'Upload audio'}
        </button>
        <button
          type="button"
          onClick={onLoadSample}
          disabled={isLoading}
          className="inline-flex items-center gap-2 border border-[var(--wf-border-strong)] px-4 py-2 text-sm font-medium text-[var(--wf-text)] transition-colors hover:border-[var(--wf-accent)] hover:text-[var(--wf-accent)] disabled:opacity-50"
        >
          Try a sample
        </button>
      </div>

      {warning && (
        <p role="status" className="mt-4 text-xs text-amber-400">
          {warning}
        </p>
      )}

      {error && (
        <div
          role="alert"
          className="mt-4 flex max-w-sm items-start gap-2 border border-red-500/30 bg-red-500/10 px-3 py-2 text-left text-xs text-red-300"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
