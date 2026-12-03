'use client';

import React, { useRef } from 'react';
import {
  Activity,
  CheckCircle2,
  Cpu,
  FileText,
  Layers,
  Play,
  RefreshCw,
  Ruler,
  Satellite,
  Video,
  type LucideIcon,
} from 'lucide-react';
import { SCENARIO_PRESETS } from '@/lib/presets';
import type {
  AgentName,
  LiveDisasterEvent,
  VerifiedGISContext,
} from '@/types/aegis';

export type WorkspaceTab = 'map' | 'vision' | 'agents' | 'accuracy';

interface CommandHeaderProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  selectedPresetId: string;
  onSelectPreset: (presetId: string) => void;
  liveEvents: LiveDisasterEvent[];
  selectedLiveEventId: string;
  onSelectLiveEvent: (eventId: string) => void;
  gisContext: VerifiedGISContext;
  loadingContext: boolean;
  runningAgent: AgentName | 'all' | null;
  onRunFullPipeline: () => void;
  onDownloadPdfReport: () => void;
  engineSummary: { isGemini: boolean; label: string };
}

const TAB_ITEMS: ReadonlyArray<{
  id: WorkspaceTab;
  label: string;
  Icon: LucideIcon;
}> = [
  { id: 'map', label: 'Situation Map', Icon: Layers },
  { id: 'vision', label: 'Drone Video & AI', Icon: Video },
  { id: 'agents', label: 'Rescue Plan', Icon: Activity },
  { id: 'accuracy', label: 'Accuracy & ISRO', Icon: Ruler },
];

/**
 * Clean light-mode Command Header housing the single global PDF Export button,
 * single Run AI Assessment action, theatre switcher, and single-row tab navigation.
 */
export default function CommandHeader({
  activeTab,
  onSelectTab,
  selectedPresetId,
  onSelectPreset,
  liveEvents,
  selectedLiveEventId,
  onSelectLiveEvent,
  gisContext,
  loadingContext,
  runningAgent,
  onRunFullPipeline,
  onDownloadPdfReport,
  engineSummary,
}: CommandHeaderProps) {
  const tabRefs = useRef<Record<WorkspaceTab, HTMLButtonElement | null>>({
    map: null,
    vision: null,
    agents: null,
    accuracy: null,
  });

  const handleTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    currentTab: WorkspaceTab
  ) => {
    const idx = TAB_ITEMS.findIndex((t) => t.id === currentTab);
    let nextIdx = -1;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % TAB_ITEMS.length;
    else if (e.key === 'ArrowLeft')
      nextIdx = (idx - 1 + TAB_ITEMS.length) % TAB_ITEMS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = TAB_ITEMS.length - 1;

    if (nextIdx >= 0) {
      e.preventDefault();
      const nextTab = TAB_ITEMS[nextIdx]!.id;
      onSelectTab(nextTab);
      tabRefs.current[nextTab]?.focus();
    }
  };

  return (
    <header className="border-b border-slate-200 bg-white shadow-xs">
      <div className="mx-auto max-w-[1440px] px-4 pt-3 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-sky-400 shadow-xs">
              <Satellite className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1
                id="main-content"
                tabIndex={-1}
                className="text-lg font-bold tracking-tight text-slate-900"
              >
                AegisISRO Command Center
              </h1>
              <p className="text-xs text-slate-500">
                Disaster Situation Assessment, Drone Vision &amp; Rescue Dispatch
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
                engineSummary.isGemini
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
              }`}
            >
              {engineSummary.isGemini ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Cpu className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>{engineSummary.label}</span>
            </div>

            <button
              type="button"
              onClick={onDownloadPdfReport}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50"
            >
              <FileText className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
              Export PDF Report
            </button>

            <button
              type="button"
              onClick={onRunFullPipeline}
              disabled={runningAgent !== null || loadingContext}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-sky-700 disabled:opacity-50"
            >
              {runningAgent !== null ? (
                <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4" aria-hidden="true" />
              )}
              {runningAgent !== null
                ? `Analyzing (${runningAgent === 'all' ? 'Vision & Map' : runningAgent})...`
                : 'Run AI Assessment'}
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Disaster Zone:
            </span>
            {SCENARIO_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectPreset(preset.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  selectedPresetId === preset.id
                    ? 'border border-sky-600 bg-sky-50 text-sky-800'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {preset.shortLabel}
              </button>
            ))}

            <div className="flex items-center gap-1.5 pl-1">
              <label
                htmlFor="live-event-select"
                className="text-xs font-medium text-slate-500"
              >
                Live Global:
              </label>
              <select
                id="live-event-select"
                value={selectedLiveEventId}
                onChange={(e) => onSelectLiveEvent(e.target.value)}
                className="max-w-[260px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
              >
                <option value="">
                  {liveEvents.length > 0
                    ? `Select Live Event (${liveEvents.length})...`
                    : 'Loading NASA/USGS Feed...'}
                </option>
                {liveEvents.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    [{ev.sourceName === 'NASA EONET v3' ? 'NASA' : 'USGS'}]{' '}
                    {ev.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-2.5 text-xs text-slate-600">
            {loadingContext && (
              <span className="inline-flex items-center gap-1 font-medium text-sky-700">
                <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Syncing Telemetry...
              </span>
            )}
            <span className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono tabular-nums text-slate-700">
              {gisContext.center.lat.toFixed(4)}&deg;N,{' '}
              {gisContext.center.lon.toFixed(4)}&deg;E
            </span>
          </div>
        </div>

        <nav aria-label="Workspace Views" className="-mb-px">
          <div
            role="tablist"
            aria-label="AegisISRO Modules"
            className="flex flex-nowrap gap-1 overflow-x-auto"
          >
            {TAB_ITEMS.map(({ id, label, Icon }) => {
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
                  onClick={() => onSelectTab(id)}
                  onKeyDown={(e) => handleTabKeyDown(e, id)}
                  className={`relative shrink-0 whitespace-nowrap inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold transition ${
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
