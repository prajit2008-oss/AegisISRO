'use client';

import { useState } from 'react';
import {
  Download,
  Globe2,
  Loader2,
  MapPin,
  Play,
  Search,
  ShieldCheck,
} from 'lucide-react';
import type {
  AuditAgentOutput,
  Coordinates,
  GeocodeResult,
  LiveDisasterEvent,
  ZonePreset,
  ZonePresetId,
} from '@/lib/types';

interface TopCommandBarProps {
  presets: ZonePreset[];
  selectedPresetId: ZonePresetId;
  center: Coordinates;
  liveEvents: LiveDisasterEvent[];
  isStreaming: boolean;
  isExportingPdf: boolean;
  audit: AuditAgentOutput | null;
  hasPipelineResult: boolean;
  onSelectPreset: (id: ZonePresetId) => void;
  onSelectGeocode: (result: GeocodeResult) => void;
  onSelectLiveEvent: (event: LiveDisasterEvent) => void;
  onRunPipeline: () => void;
  onExportPdf: () => void;
}

export function TopCommandBar({
  presets,
  selectedPresetId,
  center,
  liveEvents,
  isStreaming,
  isExportingPdf,
  audit,
  hasPipelineResult,
  onSelectPreset,
  onSelectGeocode,
  onSelectLiveEvent,
  onRunPipeline,
  onExportPdf,
}: TopCommandBarProps) {
  const [searchText, setSearchText] = useState('');
  const [searchResults, setSearchResults] = useState<GeocodeResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  let statusText = 'Ready';
  let statusClass = 'border-slate-200 bg-slate-50 text-slate-700';

  if (isStreaming) {
    statusText = 'Checking...';
    statusClass = 'border-sky-200 bg-sky-50 text-sky-700';
  } else if (audit?.auditorVerdict === 'VERIFIED') {
    statusText = 'Plan Verified';
    statusClass = 'border-emerald-200 bg-emerald-50 text-emerald-700';
  } else if (audit?.auditorVerdict === 'NON_DISASTER_HALT') {
    statusText = 'False Alarm Stopped';
    statusClass = 'border-rose-200 bg-rose-50 text-rose-700';
  } else if (audit?.auditorVerdict === 'WARNING') {
    statusText = 'Needs Review';
    statusClass = 'border-amber-200 bg-amber-50 text-amber-800';
  } else if (hasPipelineResult) {
    statusText = 'Ready to Dispatch';
    statusClass = 'border-emerald-200 bg-emerald-50 text-emerald-700';
  }

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (searchText.trim().length < 2) return;
    setIsSearching(true);
    try {
      const res = await fetch(
        `/api/geocode?q=${encodeURIComponent(searchText.trim())}`
      );
      if (res.ok) {
        const data = (await res.json()) as { results?: GeocodeResult[] };
        const hits = data.results ?? [];
        if (hits.length === 1 && hits[0]) {
          onSelectGeocode(hits[0]);
          setSearchResults([]);
          setSearchText('');
        } else {
          setSearchResults(hits);
        }
      }
    } finally {
      setIsSearching(false);
    }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto max-w-7xl space-y-2.5 px-4 py-3 sm:px-6">
        {/* Top Row: Brand & Actions */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-600 text-white shadow-sm">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">
                  AegisISRO
                </h1>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusClass}`}
                >
                  {isStreaming && <Loader2 className="h-3 w-3 animate-spin" />}
                  {statusText}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Simple Disaster Check, Live Map &amp; Rescue Plan
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-mono text-slate-700">
              <MapPin className="h-3.5 w-3.5 text-sky-600" />
              <span>
                {center.lat.toFixed(3)}°N, {center.lon.toFixed(3)}°E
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
              <span>{isStreaming ? 'Checking...' : 'Analyze & Plan Rescue'}</span>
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
              <span>Download PDF</span>
            </button>
          </div>
        </div>

        {/* Bottom Row: Search, Live Events & Sample Zones */}
        <div className="flex flex-col gap-2 border-t border-slate-100 pt-2 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 lg:max-w-md">
            <form onSubmit={handleSearchSubmit} className="flex gap-1.5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Search any city, town, or area..."
                  aria-label="Search any city, town, or area"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={isSearching || searchText.trim().length < 2}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {isSearching ? '...' : 'Find'}
              </button>
            </form>

            {searchResults.length > 0 && (
              <div className="absolute left-0 right-0 top-9 z-40 rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
                {searchResults.map((hit, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      onSelectGeocode(hit);
                      setSearchResults([]);
                      setSearchText('');
                    }}
                    className="flex w-full items-start justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs hover:bg-sky-50"
                  >
                    <span className="line-clamp-1 font-medium text-slate-800">
                      {hit.label}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-slate-500">
                      {hit.lat.toFixed(2)}, {hit.lon.toFixed(2)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {liveEvents.length > 0 && (
              <div className="flex items-center gap-1.5">
                <Globe2 className="h-3.5 w-3.5 text-rose-600" />
                <select
                  aria-label="Jump to an active disaster event"
                  defaultValue=""
                  onChange={(e) => {
                    const picked = liveEvents.find(
                      (ev) => ev.id === e.target.value
                    );
                    if (picked) {
                      onSelectLiveEvent(picked);
                    }
                    e.target.value = '';
                  }}
                  className="max-w-[220px] rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-700"
                >
                  <option value="" disabled>
                    Live Disasters ({liveEvents.length} active)...
                  </option>
                  {liveEvents.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      [{ev.hazardType}] {ev.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div
              className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1"
              role="group"
              aria-label="Quick zone buttons"
            >
              {presets.map((preset) => {
                const active = preset.id === selectedPresetId;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectPreset(preset.id)}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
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
          </div>
        </div>
      </div>
    </header>
  );
}
