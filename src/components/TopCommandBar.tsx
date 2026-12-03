'use client';

import { Download, Loader2, MapPin, Play, ShieldCheck } from 'lucide-react';
import type {
  AuditAgentOutput,
  Coordinates,
  ZonePreset,
  ZonePresetId,
} from '@/lib/types';

interface TopCommandBarProps {
  presets: ZonePreset[];
  selectedPresetId: ZonePresetId;
  center: Coordinates;
  isStreaming: boolean;
  isExportingPdf: boolean;
  audit: AuditAgentOutput | null;
  hasPipelineResult: boolean;
  onSelectPreset: (id: ZonePresetId) => void;
  onRunPipeline: () => void;
  onExportPdf: () => void;
}

export function TopCommandBar({
  presets,
  selectedPresetId,
  center,
  isStreaming,
  isExportingPdf,
  audit,
  hasPipelineResult,
  onSelectPreset,
  onRunPipeline,
  onExportPdf,
}: TopCommandBarProps) {
  let statusText = 'Telemetry Ready';
  let statusClass =
    'border-slate-200 bg-slate-50 text-slate-700';

  if (isStreaming) {
    statusText = 'Streaming 5-Agent Pipeline...';
    statusClass = 'border-sky-200 bg-sky-50 text-sky-700';
  } else if (audit?.auditorVerdict === 'VERIFIED') {
    statusText = `Verified (${audit.groundedScorePct}% Grounded)`;
    statusClass = 'border-emerald-200 bg-emerald-50 text-emerald-700';
  } else if (audit?.auditorVerdict === 'NON_DISASTER_HALT') {
    statusText = 'Non-Disaster Halted';
    statusClass = 'border-rose-200 bg-rose-50 text-rose-700';
  } else if (audit?.auditorVerdict === 'WARNING') {
    statusText = `Review (${audit.groundedScorePct}% Grounded)`;
    statusClass = 'border-amber-200 bg-amber-50 text-amber-800';
  } else if (hasPipelineResult) {
    statusText = 'Assessment Complete';
    statusClass = 'border-emerald-200 bg-emerald-50 text-emerald-700';
  }

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-600 text-white shadow-sm">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">
                AegisISRO <span className="text-sky-600">v2</span>
              </h1>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusClass}`}
              >
                {isStreaming && <Loader2 className="h-3 w-3 animate-spin" />}
                {statusText}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Multimodal Bounding-Box Vision, 5-Agent Dispatch &amp; ISRO DMSP Tasking
            </p>
          </div>
        </div>

        {/* Zone Selectors + Coordinates + CTAs */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1"
            role="group"
            aria-label="Disaster zone presets"
          >
            {presets.map((preset) => {
              const active = preset.id === selectedPresetId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onSelectPreset(preset.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                    active
                      ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-mono text-slate-700">
            <MapPin className="h-3.5 w-3.5 text-sky-600" />
            <span>
              {center.lat.toFixed(4)}°N, {center.lon.toFixed(4)}°E
            </span>
          </div>

          <button
            type="button"
            onClick={onRunPipeline}
            disabled={isStreaming}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isStreaming ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            <span>{isStreaming ? 'Running...' : 'Run 5-Agent Pipeline'}</span>
          </button>

          <button
            type="button"
            onClick={onExportPdf}
            disabled={isExportingPdf || isStreaming}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isExportingPdf ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            <span>Export PDF</span>
          </button>
        </div>
      </div>
    </header>
  );
}
