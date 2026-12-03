'use client';

import React, { useRef } from 'react';
import {
  Camera,
  CheckCircle2,
  ClipboardList,
  FileDown,
  Map as MapIcon,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { ZONE_PRESETS } from '@/lib/presets';
import type { Coordinates, ZonePresetId } from '@/types/aegis';

export type ActiveTabId = 'map' | 'visual' | 'dispatch';

interface HeaderBarProps {
  activeTab: ActiveTabId;
  onChangeTab: (tab: ActiveTabId) => void;
  selectedPreset: ZonePresetId;
  onSelectPreset: (id: ZonePresetId) => void;
  coordinates: Coordinates;
  loadingTelemetry: boolean;
  statusNote: string;
  onExportPdf: () => void;
}

const TABS: ReadonlyArray<{
  id: ActiveTabId;
  label: string;
  Icon: typeof MapIcon;
}> = [
  { id: 'map', label: 'Situation Map', Icon: MapIcon },
  { id: 'visual', label: 'Visual Intel', Icon: Camera },
  { id: 'dispatch', label: 'Dispatch Plan', Icon: ClipboardList },
];

/**
 * Clean top Command Header housing Zone Selector, live telemetry status, single
 * Export PDF trigger, and single-row keyboard-navigable 3-tab switcher.
 */
export default function HeaderBar({
  activeTab,
  onChangeTab,
  selectedPreset,
  onSelectPreset,
  coordinates,
  loadingTelemetry,
  statusNote,
  onExportPdf,
}: HeaderBarProps) {
  const tabRefs = useRef<Record<ActiveTabId, HTMLButtonElement | null>>({
    map: null,
    visual: null,
    dispatch: null,
  });

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    current: ActiveTabId
  ) => {
    const idx = TABS.findIndex((t) => t.id === current);
    let nextIdx = -1;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % TABS.length;
    else if (e.key === 'ArrowLeft')
      nextIdx = (idx - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = TABS.length - 1;

    if (nextIdx >= 0) {
      e.preventDefault();
      const target = TABS[nextIdx]!.id;
      onChangeTab(target);
      tabRefs.current[target]?.focus();
    }
  };

  return (
    <header className="border-b border-slate-200 bg-white shadow-2xs">
      <div className="mx-auto max-w-[1380px] px-4 pt-3 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-sky-400">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900">
                AegisResponse
              </h1>
              <p className="text-xs text-slate-500">
                District Emergency Operations &amp; Disaster Dispatch
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
              {loadingTelemetry ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{loadingTelemetry ? 'Syncing Area...' : statusNote}</span>
            </div>

            <button
              type="button"
              onClick={onExportPdf}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-slate-800"
            >
              <FileDown className="h-4 w-4 text-sky-400" aria-hidden="true" />
              Export PDF
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Incident Zone:
            </span>
            {ZONE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectPreset(preset.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  selectedPreset === preset.id
                    ? 'border border-sky-600 bg-sky-50 text-sky-800'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <span className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs tabular-nums text-slate-700">
            {coordinates.lat.toFixed(4)}&deg;N, {coordinates.lon.toFixed(4)}&deg;E
          </span>
        </div>

        <nav aria-label="Primary Workspace" className="-mb-px">
          <div
            role="tablist"
            aria-label="AegisResponse Modules"
            className="flex flex-nowrap gap-1 overflow-x-auto"
          >
            {TABS.map(({ id, label, Icon }) => {
              const selected = activeTab === id;
              return (
                <button
                  key={id}
                  ref={(el) => {
                    tabRefs.current[id] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`tab-${id}`}
                  tabIndex={selected ? 0 : -1}
                  aria-selected={selected}
                  onClick={() => onChangeTab(id)}
                  onKeyDown={(e) => handleKeyDown(e, id)}
                  className={`relative inline-flex shrink-0 whitespace-nowrap items-center gap-2 px-4 py-2.5 text-xs font-semibold transition ${
                    selected
                      ? 'text-sky-700 after:absolute after:inset-x-0 after:bottom-0 after:border-b-[3px] after:border-sky-600'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </header>
  );
}
