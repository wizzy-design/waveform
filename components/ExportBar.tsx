'use client';

import { Download, X, AlertTriangle, Loader2 } from 'lucide-react';
import { type ExportState, type ExportSupportInfo } from '@/lib/types';
import { formatFileSize } from '@/lib/timecode';

interface ExportBarProps {
  support: ExportSupportInfo;
  exportState: ExportState;
  canExport: boolean;
  onExport: () => void;
  onCancel: () => void;
}

export function ExportBar({
  support,
  exportState,
  canExport,
  onExport,
  onCancel,
}: ExportBarProps) {
  const isExporting = exportState.status === 'exporting' || exportState.status === 'checking';
  const pct = Math.round(Math.min(1, Math.max(0, exportState.progress)) * 100);

  return (
    <div className="flex flex-wrap items-center gap-3">
      {support.checked && !support.supported && (
        <span
          role="alert"
          className="inline-flex max-w-xs items-center gap-1.5 text-xs text-amber-300"
          title={support.reason}
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{support.reason || 'WebCodecs MP4 export unavailable.'}</span>
        </span>
      )}

      {isExporting ? (
        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-2">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--wf-accent)]" aria-hidden="true" />
            <div className="h-1.5 w-28 overflow-hidden bg-[var(--wf-border-strong)]">
              <div
                className="h-full bg-[var(--wf-accent)] transition-[width] duration-150"
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="w-9 font-mono text-xs text-[var(--wf-text)] tabular-nums">
              {pct}%
            </span>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1 border border-[var(--wf-border-strong)] px-2.5 py-1.5 text-xs text-[var(--wf-text)] transition-colors hover:border-red-400/60 hover:text-red-300"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            Cancel
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2.5">
          {exportState.status === 'done' && exportState.downloadUrl && (
            <a
              href={exportState.downloadUrl}
              download={exportState.filename || 'waveform-clip.mp4'}
              className="hidden items-center gap-1.5 font-mono text-xs text-[var(--wf-accent)] underline underline-offset-4 hover:opacity-80 sm:inline-flex"
            >
              Download again
              {typeof exportState.sizeBytes === 'number' && ` (${formatFileSize(exportState.sizeBytes)})`}
            </a>
          )}
          <button
            type="button"
            onClick={onExport}
            disabled={!canExport || (support.checked && !support.supported)}
            className="inline-flex items-center gap-2 bg-[var(--wf-accent)] px-3.5 py-1.5 text-xs font-medium text-[#061311] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export MP4
          </button>
        </div>
      )}

      {exportState.status === 'error' && exportState.message && (
        <span role="alert" className="text-xs text-red-400">
          {exportState.message}
        </span>
      )}

      {exportState.status === 'cancelled' && (
        <span role="status" className="text-xs text-[var(--wf-muted)]">
          Export cancelled
        </span>
      )}
    </div>
  );
}
