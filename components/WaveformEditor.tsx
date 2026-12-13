"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AudioLines } from "lucide-react";
import {
  type AspectRatio,
  type AudioAsset,
  type AudiogramSettings,
  type Caption,
  DEFAULT_SETTINGS,
  type ExportState,
  type ExportSupportInfo,
  SAMPLE_CAPTIONS,
} from "@/lib/types";
import {
  decodeAudioFile,
  loadSampleAudio,
  validateAudioFile,
} from "@/lib/audio";
import { clamp, initialTrimRange } from "@/lib/timecode";
import { checkExportSupport, exportAudiogramMp4 } from "@/lib/exporter";
import { AudioDropzone } from "./AudioDropzone";
import { PreviewCanvas } from "./PreviewCanvas";
import { InspectorPanel } from "./InspectorPanel";
import { TrimTimeline } from "./TrimTimeline";
import { ExportBar } from "./ExportBar";

export function WaveformEditor() {
  const [audioAsset, setAudioAsset] = useState<AudioAsset | null>(null);
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [audioWarning, setAudioWarning] = useState<string | null>(null);

  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [currentTime, setCurrentTime] = useState(0); // absolute seconds inside full audio
  const [isPlaying, setIsPlaying] = useState(false);

  const [settings, setSettings] = useState<AudiogramSettings>(DEFAULT_SETTINGS);
  const [captions, setCaptions] = useState<Caption[]>([]);
  const [bgImageElement, setBgImageElement] = useState<HTMLImageElement | null>(
    null,
  );

  const [support, setSupport] = useState<ExportSupportInfo>({
    checked: false,
    supported: true,
    needsAacFallback: false,
    videoCodec: null,
    audioCodec: null,
  });
  const [exportState, setExportState] = useState<ExportState>({
    status: "idle",
    progress: 0,
  });

  // Playback engine refs (Web Audio API)
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const playStartCtxTimeRef = useRef(0);
  const playStartOffsetRef = useRef(0);
  const exportAbortRef = useRef<AbortController | null>(null);
  const lastDownloadUrlRef = useRef<string | null>(null);
  const bgObjectUrlRef = useRef<string | null>(null);

  const clipDuration = Math.max(0, trimEnd - trimStart);
  const currentRelativeTime = clamp(currentTime - trimStart, 0, clipDuration);

  // Check WebCodecs / MP4 support once on mount
  useEffect(() => {
    let active = true;
    void checkExportSupport().then((info) => {
      if (active) setSupport(info);
    });
    return () => {
      active = false;
    };
  }, []);

  const stopPlaybackInternal = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.onended = null;
        sourceNodeRef.current.stop();
      } catch {
        // node may already have stopped
      }
      sourceNodeRef.current.disconnect();
      sourceNodeRef.current = null;
    }
    setIsPlaying(false);
  }, []);

  // Cleanup object URLs & AudioContext on unmount
  useEffect(() => {
    return () => {
      stopPlaybackInternal();
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
      }
      if (lastDownloadUrlRef.current) {
        URL.revokeObjectURL(lastDownloadUrlRef.current);
      }
      if (bgObjectUrlRef.current) {
        URL.revokeObjectURL(bgObjectUrlRef.current);
      }
      exportAbortRef.current?.abort();
    };
  }, [stopPlaybackInternal]);

  const startPlayback = useCallback(
    (fromAbsoluteSec: number) => {
      if (!audioAsset) return;
      stopPlaybackInternal();

      const startOffset =
        fromAbsoluteSec >= trimEnd - 0.05 || fromAbsoluteSec < trimStart
          ? trimStart
          : fromAbsoluteSec;
      const playLength = Math.max(0.05, trimEnd - startOffset);

      if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === "suspended") {
        void ctx.resume();
      }

      const source = ctx.createBufferSource();
      source.buffer = audioAsset.buffer;
      source.connect(ctx.destination);

      playStartCtxTimeRef.current = ctx.currentTime;
      playStartOffsetRef.current = startOffset;
      sourceNodeRef.current = source;

      source.onended = () => {
        if (sourceNodeRef.current === source) {
          stopPlaybackInternal();
          setCurrentTime(trimStart);
        }
      };

      source.start(0, startOffset, playLength);
      setIsPlaying(true);

      const tick = () => {
        const elapsed = ctx.currentTime - playStartCtxTimeRef.current;
        const pos = playStartOffsetRef.current + elapsed;
        if (pos >= trimEnd) {
          stopPlaybackInternal();
          setCurrentTime(trimStart);
          return;
        }
        setCurrentTime(pos);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [audioAsset, trimStart, trimEnd, stopPlaybackInternal],
  );

  const handleTogglePlay = useCallback(() => {
    if (!audioAsset) return;
    if (isPlaying) {
      stopPlaybackInternal();
    } else {
      startPlayback(currentTime);
    }
  }, [audioAsset, isPlaying, currentTime, startPlayback, stopPlaybackInternal]);

  // Global Space shortcut for play/pause when not typing in inputs
  useEffect(() => {
    if (!audioAsset) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName.toLowerCase();
      if (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        target?.isContentEditable
      ) {
        return;
      }
      e.preventDefault();
      handleTogglePlay();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [audioAsset, handleTogglePlay]);

  const applyLoadedAsset = useCallback(
    (asset: AudioAsset, initialCaptions: Caption[] = []) => {
      stopPlaybackInternal();
      const range = initialTrimRange(asset.duration);
      setAudioAsset(asset);
      setTrimStart(range.start);
      setTrimEnd(range.end);
      setCurrentTime(range.start);
      setCaptions(
        initialCaptions
          .filter((cap) => cap.start < range.end)
          .map((cap) => ({
            ...cap,
            end: Math.min(cap.end, Number(range.end.toFixed(1))),
          })),
      );
      setExportState({ status: "idle", progress: 0 });
      setSettings((prev) => ({
        ...prev,
        title:
          asset.name
            .replace(/\.[^.]+$/, "")
            .replace(/[-_]+/g, " ")
            .trim() || prev.title,
      }));
    },
    [stopPlaybackInternal],
  );

  const handleFileSelected = useCallback(
    async (file: File) => {
      setAudioError(null);
      setAudioWarning(null);
      const validation = validateAudioFile(file);
      if (!validation.ok) {
        setAudioError(validation.error || "Invalid audio file.");
        return;
      }
      if (validation.warning) {
        setAudioWarning(validation.warning);
      }

      setIsLoadingAudio(true);
      try {
        const asset = await decodeAudioFile(file);
        applyLoadedAsset(asset);
      } catch (err) {
        setAudioError(
          err instanceof Error ? err.message : "Failed to decode audio.",
        );
      } finally {
        setIsLoadingAudio(false);
      }
    },
    [applyLoadedAsset],
  );

  const handleLoadSample = useCallback(async () => {
    setAudioError(null);
    setAudioWarning(null);
    setIsLoadingAudio(true);
    try {
      const asset = await loadSampleAudio();
      applyLoadedAsset(asset, SAMPLE_CAPTIONS);
    } catch (err) {
      setAudioError(
        err instanceof Error ? err.message : "Failed to load sample audio.",
      );
    } finally {
      setIsLoadingAudio(false);
    }
  }, [applyLoadedAsset]);

  const handleTrimChange = useCallback(
    (nextStart: number, nextEnd: number) => {
      if (isPlaying) {
        stopPlaybackInternal();
      }
      setTrimStart(nextStart);
      setTrimEnd(nextEnd);
      setCurrentTime((prev) => clamp(prev, nextStart, nextEnd));
    },
    [isPlaying, stopPlaybackInternal],
  );

  const handleSeek = useCallback(
    (absoluteSec: number) => {
      const clamped = clamp(absoluteSec, trimStart, trimEnd);
      setCurrentTime(clamped);
      if (isPlaying) {
        startPlayback(clamped);
      }
    },
    [trimStart, trimEnd, isPlaying, startPlayback],
  );

  const handleSeekRelative = useCallback(
    (relativeSec: number) => {
      handleSeek(trimStart + relativeSec);
    },
    [handleSeek, trimStart],
  );

  const handleSettingsChange = useCallback(
    (patch: Partial<AudiogramSettings>) => {
      setSettings((prev) => ({ ...prev, ...patch }));
    },
    [],
  );

  const handleAspectRatioChange = useCallback((aspectRatio: AspectRatio) => {
    setSettings((prev) => ({ ...prev, aspectRatio }));
  }, []);

  const handleBackgroundImageSelect = useCallback((file: File | null) => {
    if (bgObjectUrlRef.current) {
      URL.revokeObjectURL(bgObjectUrlRef.current);
      bgObjectUrlRef.current = null;
    }

    if (!file) {
      setBgImageElement(null);
      setSettings((prev) => ({
        ...prev,
        backgroundImageUrl: null,
        backgroundImageName: null,
      }));
      return;
    }

    if (!file.type.startsWith("image/")) {
      setAudioError("Background file must be an image (PNG, JPG, or WebP).");
      return;
    }

    const url = URL.createObjectURL(file);
    bgObjectUrlRef.current = url;
    const img = new Image();
    img.onload = () => {
      setBgImageElement(img);
      setSettings((prev) => ({
        ...prev,
        backgroundImageUrl: url,
        backgroundImageName: file.name,
      }));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      bgObjectUrlRef.current = null;
      setAudioError("Could not load background image.");
    };
    img.src = url;
  }, []);

  const handleExport = useCallback(async () => {
    if (!audioAsset || clipDuration <= 0) return;

    if (isPlaying) {
      stopPlaybackInternal();
    }

    exportAbortRef.current?.abort();
    const controller = new AbortController();
    exportAbortRef.current = controller;

    setExportState({ status: "exporting", progress: 0 });

    try {
      const result = await exportAudiogramMp4({
        audioAsset,
        trimStart,
        trimEnd,
        settings,
        captions,
        backgroundImage: bgImageElement,
        onProgress: (progress) => {
          setExportState((prev) =>
            prev.status === "exporting" ? { ...prev, progress } : prev,
          );
        },
        signal: controller.signal,
      });

      if (lastDownloadUrlRef.current) {
        URL.revokeObjectURL(lastDownloadUrlRef.current);
      }
      const url = URL.createObjectURL(result.blob);
      lastDownloadUrlRef.current = url;

      setExportState({
        status: "done",
        progress: 1,
        downloadUrl: url,
        filename: result.filename,
        sizeBytes: result.blob.size,
      });

      // Trigger automatic browser download
      const a = document.createElement("a");
      a.href = url;
      a.download = result.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setExportState({ status: "cancelled", progress: 0 });
      } else {
        setExportState({
          status: "error",
          progress: 0,
          message: err instanceof Error ? err.message : "Export failed.",
        });
      }
    } finally {
      if (exportAbortRef.current === controller) {
        exportAbortRef.current = null;
      }
    }
  }, [
    audioAsset,
    clipDuration,
    isPlaying,
    stopPlaybackInternal,
    trimStart,
    trimEnd,
    settings,
    captions,
    bgImageElement,
  ]);

  const handleCancelExport = useCallback(() => {
    exportAbortRef.current?.abort();
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-[var(--wf-bg)] text-[var(--wf-text)] lg:h-screen lg:overflow-hidden">
      {/* Top workspace bar */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--wf-border)] bg-[var(--wf-surface)] px-5 py-3">
        <div className="flex flex-wrap items-center gap-4">
          <h1 className="inline-flex items-center gap-2 text-sm font-semibold tracking-tight text-[var(--wf-text)]">
            <AudioLines
              className="h-4 w-4 text-[var(--wf-accent)]"
              aria-hidden="true"
            />
            WaveForm
          </h1>
          {audioAsset && (
            <>
              <span
                className="hidden h-4 w-px bg-[var(--wf-border-strong)] sm:block"
                aria-hidden="true"
              />
              <AudioDropzone
                hasAudio
                audioName={audioAsset.name}
                audioSize={audioAsset.fileSize}
                isLoading={isLoadingAudio}
                error={audioError}
                warning={audioWarning}
                onFileSelected={handleFileSelected}
                onLoadSample={handleLoadSample}
              />
            </>
          )}
        </div>

        <ExportBar
          support={support}
          exportState={exportState}
          canExport={Boolean(audioAsset && clipDuration >= 0.5)}
          onExport={handleExport}
          onCancel={handleCancelExport}
        />
      </header>

      {/* Main workspace: preview centrepiece + inspector panel beside it (stacked on mobile) */}
      <main className="flex flex-1 flex-col lg:min-h-0 lg:flex-row">
        <div className="flex min-h-[380px] flex-1 items-center justify-center lg:min-h-0">
          {audioAsset ? (
            <PreviewCanvas
              audioBuffer={audioAsset.buffer}
              settings={settings}
              currentTimeSec={currentRelativeTime}
              trimStartSec={trimStart}
              clipDurationSec={clipDuration}
              captions={captions}
              backgroundImage={bgImageElement}
              onAspectRatioChange={handleAspectRatioChange}
            />
          ) : (
            <div className="p-6">
              <AudioDropzone
                hasAudio={false}
                isLoading={isLoadingAudio}
                error={audioError}
                warning={audioWarning}
                onFileSelected={handleFileSelected}
                onLoadSample={handleLoadSample}
              />
            </div>
          )}
        </div>

        {audioAsset && (
          <InspectorPanel
            settings={settings}
            captions={captions}
            clipDuration={clipDuration}
            currentRelativeTime={currentRelativeTime}
            onSettingsChange={handleSettingsChange}
            onBackgroundImageSelect={handleBackgroundImageSelect}
            onCaptionsChange={setCaptions}
            onSeekRelative={handleSeekRelative}
          />
        )}
      </main>

      {/* Bottom trim timeline */}
      {audioAsset && (
        <TrimTimeline
          peaks={audioAsset.peaks}
          duration={audioAsset.duration}
          trimStart={trimStart}
          trimEnd={trimEnd}
          currentTime={currentTime}
          isPlaying={isPlaying}
          accentColor={settings.accentColor}
          onTrimChange={handleTrimChange}
          onSeek={handleSeek}
          onTogglePlay={handleTogglePlay}
        />
      )}
    </div>
  );
}
