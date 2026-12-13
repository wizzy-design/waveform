'use client';

import { useRef, useState, type ChangeEvent } from 'react';
import { Plus, Trash2, Image as ImageIcon, X } from 'lucide-react';
import {
  type AudiogramSettings,
  type Caption,
  type WaveformStyle,
} from '@/lib/types';
import { formatTimecode } from '@/lib/timecode';

interface InspectorPanelProps {
  settings: AudiogramSettings;
  captions: Caption[];
  clipDuration: number;
  currentRelativeTime: number;
  onSettingsChange: (patch: Partial<AudiogramSettings>) => void;
  onBackgroundImageSelect: (file: File | null) => void;
  onCaptionsChange: (captions: Caption[]) => void;
  onSeekRelative: (relativeSec: number) => void;
}

const WAVEFORM_STYLES: Array<{ id: WaveformStyle; label: string }> = [
  { id: 'bars', label: 'Bars' },
  { id: 'line', label: 'Line' },
  { id: 'mirrored', label: 'Mirrored' },
];

const ACCENT_PRESETS = ['#14b8a6', '#f59e0b', '#f43f5e', '#38bdf8', '#e5e7eb'];

export function InspectorPanel({
  settings,
  captions,
  clipDuration,
  currentRelativeTime,
  onSettingsChange,
  onBackgroundImageSelect,
  onCaptionsChange,
  onSeekRelative,
}: InspectorPanelProps) {
  const [activeTab, setActiveTab] = useState<'style' | 'captions'>('style');
  const bgInputRef = useRef<HTMLInputElement>(null);

  const handleImageInput = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (file) {
      onBackgroundImageSelect(file);
    }
    e.target.value = '';
  };

  const handleAddCaption = () => {
    const start = Number(Math.min(clipDuration, Math.max(0, currentRelativeTime)).toFixed(1));
    const end = Number(Math.min(clipDuration, Math.max(start + 0.5, start + 3)).toFixed(1));
    const next: Caption = {
      id: `cap-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      start,
      end,
      text: '',
    };
    onCaptionsChange([...captions, next].sort((a, b) => a.start - b.start));
  };

  const updateCaption = (id: string, patch: Partial<Caption>) => {
    onCaptionsChange(
      captions.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    );
  };

  const removeCaption = (id: string) => {
    onCaptionsChange(captions.filter((c) => c.id !== id));
  };

  return (
    <aside
      aria-label="Editor controls"
      className="flex h-full w-full flex-col border-t border-[var(--wf-border)] bg-[var(--wf-surface)] lg:w-80 lg:shrink-0 lg:border-t-0 lg:border-l"
    >
      {/* Tabs */}
      <div role="tablist" aria-label="Inspector sections" className="flex border-b border-[var(--wf-border)]">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'style'}
          onClick={() => setActiveTab('style')}
          className={`flex-1 py-2.5 text-xs font-medium tracking-wide uppercase transition-colors ${
            activeTab === 'style'
              ? 'border-b-2 border-[var(--wf-accent)] text-[var(--wf-text)]'
              : 'text-[var(--wf-muted)] hover:text-[var(--wf-text)]'
          }`}
        >
          Style
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'captions'}
          onClick={() => setActiveTab('captions')}
          className={`flex-1 py-2.5 text-xs font-medium tracking-wide uppercase transition-colors ${
            activeTab === 'captions'
              ? 'border-b-2 border-[var(--wf-accent)] text-[var(--wf-text)]'
              : 'text-[var(--wf-muted)] hover:text-[var(--wf-text)]'
          }`}
        >
          Captions ({captions.length})
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {activeTab === 'style' ? (
          <div className="space-y-5">
            {/* Title */}
            <div>
              <label
                htmlFor="wf-title-input"
                className="mb-1.5 block text-xs font-medium text-[var(--wf-muted)]"
              >
                Title text
              </label>
              <input
                id="wf-title-input"
                type="text"
                value={settings.title}
                maxLength={120}
                onChange={(e) => onSettingsChange({ title: e.target.value })}
                placeholder="Episode title or hook…"
                className="w-full border border-[var(--wf-border)] bg-[var(--wf-well)] px-3 py-2 text-sm text-[var(--wf-text)] placeholder:text-[var(--wf-muted)]/60"
              />
            </div>

            {/* Waveform style */}
            <fieldset>
              <legend className="mb-1.5 block text-xs font-medium text-[var(--wf-muted)]">
                Waveform style
              </legend>
              <div className="grid grid-cols-3 border border-[var(--wf-border)]">
                {WAVEFORM_STYLES.map((opt) => {
                  const active = settings.waveformStyle === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onSettingsChange({ waveformStyle: opt.id })}
                      aria-pressed={active}
                      className={`py-2 text-xs font-medium transition-colors ${
                        active
                          ? 'bg-[var(--wf-accent)] text-[#061311]'
                          : 'bg-[var(--wf-well)] text-[var(--wf-muted)] hover:text-[var(--wf-text)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {/* Accent / Waveform colour */}
            <div>
              <label
                htmlFor="wf-accent-color"
                className="mb-1.5 block text-xs font-medium text-[var(--wf-muted)]"
              >
                Waveform colour
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="wf-accent-color"
                  type="color"
                  value={settings.accentColor}
                  onChange={(e) => onSettingsChange({ accentColor: e.target.value })}
                  className="h-8 w-10 cursor-pointer border border-[var(--wf-border)] bg-transparent p-0.5"
                />
                <div className="flex items-center gap-1.5">
                  {ACCENT_PRESETS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Set waveform colour to ${hex}`}
                      onClick={() => onSettingsChange({ accentColor: hex })}
                      className={`h-6 w-6 border transition-transform hover:scale-105 ${
                        settings.accentColor.toLowerCase() === hex.toLowerCase()
                          ? 'border-white'
                          : 'border-[var(--wf-border)]'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Background colour & Text colour */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="wf-bg-color"
                  className="mb-1.5 block text-xs font-medium text-[var(--wf-muted)]"
                >
                  Background
                </label>
                <div className="flex items-center gap-2 border border-[var(--wf-border)] bg-[var(--wf-well)] px-2 py-1">
                  <input
                    id="wf-bg-color"
                    type="color"
                    value={settings.backgroundColor}
                    onChange={(e) => onSettingsChange({ backgroundColor: e.target.value })}
                    className="h-6 w-7 cursor-pointer border-0 bg-transparent p-0"
                  />
                  <span className="font-mono text-xs text-[var(--wf-text)] uppercase">
                    {settings.backgroundColor}
                  </span>
                </div>
              </div>

              <div>
                <label
                  htmlFor="wf-text-color"
                  className="mb-1.5 block text-xs font-medium text-[var(--wf-muted)]"
                >
                  Text
                </label>
                <div className="flex items-center gap-2 border border-[var(--wf-border)] bg-[var(--wf-well)] px-2 py-1">
                  <input
                    id="wf-text-color"
                    type="color"
                    value={settings.textColor}
                    onChange={(e) => onSettingsChange({ textColor: e.target.value })}
                    className="h-6 w-7 cursor-pointer border-0 bg-transparent p-0"
                  />
                  <span className="font-mono text-xs text-[var(--wf-text)] uppercase">
                    {settings.textColor}
                  </span>
                </div>
              </div>
            </div>

            {/* Background image */}
            <div>
              <span className="mb-1.5 block text-xs font-medium text-[var(--wf-muted)]">
                Background image
              </span>
              <input
                ref={bgInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleImageInput}
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
              />
              {settings.backgroundImageUrl ? (
                <div className="flex items-center justify-between gap-2 border border-[var(--wf-border)] bg-[var(--wf-well)] px-2.5 py-2 text-xs">
                  <span className="inline-flex min-w-0 items-center gap-2 text-[var(--wf-text)]">
                    <ImageIcon className="h-3.5 w-3.5 shrink-0 text-[var(--wf-accent)]" aria-hidden="true" />
                    <span className="truncate">{settings.backgroundImageName || 'Image loaded'}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => onBackgroundImageSelect(null)}
                    aria-label="Remove background image"
                    className="p-0.5 text-[var(--wf-muted)] hover:text-[var(--wf-text)]"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => bgInputRef.current?.click()}
                  className="inline-flex w-full items-center justify-center gap-2 border border-dashed border-[var(--wf-border-strong)] py-2 text-xs text-[var(--wf-muted)] transition-colors hover:border-[var(--wf-accent)] hover:text-[var(--wf-text)]"
                >
                  <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  Upload cover image
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-[var(--wf-muted)]">
                Times are relative to clip start (<span className="font-mono">00:00.0</span>&ndash;
                <span className="font-mono">{formatTimecode(clipDuration)}</span>).
              </p>
              <button
                type="button"
                onClick={handleAddCaption}
                className="inline-flex shrink-0 items-center gap-1 bg-[var(--wf-accent)] px-2.5 py-1.5 text-xs font-medium text-[#061311] transition-opacity hover:opacity-90"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add
              </button>
            </div>

            {captions.length === 0 ? (
              <div className="border border-dashed border-[var(--wf-border)] px-3 py-6 text-center text-xs text-[var(--wf-muted)]">
                No captions yet. Add a line synced to your playhead.
              </div>
            ) : (
              <ul className="space-y-3">
                {captions.map((cap, index) => {
                  const invalidRange = cap.end <= cap.start;
                  return (
                    <li
                      key={cap.id}
                      className="space-y-2 border border-[var(--wf-border)] bg-[var(--wf-well)] p-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onSeekRelative(cap.start)}
                          className="font-mono text-[11px] text-[var(--wf-accent)] hover:underline"
                        >
                          Line {index + 1} &middot; {formatTimecode(cap.start)}
                        </button>
                        <button
                          type="button"
                          onClick={() => removeCaption(cap.id)}
                          aria-label={`Remove caption line ${index + 1}`}
                          className="p-0.5 text-[var(--wf-muted)] hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <label className="block">
                          <span className="mb-0.5 block text-[10px] uppercase text-[var(--wf-muted)]">
                            Start (s)
                          </span>
                          <input
                            type="number"
                            min={0}
                            max={clipDuration}
                            step={0.1}
                            value={cap.start}
                            onChange={(e) => {
                              const v = parseFloat(e.target.value);
                              updateCaption(cap.id, { start: Number.isFinite(v) ? Math.max(0, v) : 0 });
                            }}
                            className="w-full border border-[var(--wf-border)] bg-[var(--wf-surface)] px-2 py-1 font-mono text-xs text-[var(--wf-text)] tabular-nums"
                          />
                        </label>
                        <label className="block">
                          <span className="mb-0.5 block text-[10px] uppercase text-[var(--wf-muted)]">
                            End (s)
                          </span>
                          <input
                            type="number"
                            min={0}
                            max={clipDuration}
                            step={0.1}
                            value={cap.end}
                            onChange={(e) => {
                              const v = parseFloat(e.target.value);
                              updateCaption(cap.id, { end: Number.isFinite(v) ? Math.max(0, v) : 0 });
                            }}
                            className="w-full border border-[var(--wf-border)] bg-[var(--wf-surface)] px-2 py-1 font-mono text-xs text-[var(--wf-text)] tabular-nums"
                          />
                        </label>
                      </div>

                      {invalidRange && (
                        <p role="alert" className="text-[11px] text-red-400">
                          End time must be after start time.
                        </p>
                      )}

                      <textarea
                        rows={2}
                        value={cap.text}
                        onChange={(e) => updateCaption(cap.id, { text: e.target.value })}
                        placeholder="Type caption text…"
                        aria-label={`Caption line ${index + 1} text`}
                        className="w-full resize-none border border-[var(--wf-border)] bg-[var(--wf-surface)] px-2 py-1.5 text-xs text-[var(--wf-text)] placeholder:text-[var(--wf-muted)]/60"
                      />
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
