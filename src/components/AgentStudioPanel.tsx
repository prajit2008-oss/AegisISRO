'use client';

import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  FileText,
  Play,
  RefreshCw,
  Truck,
} from 'lucide-react';
import AgentJsonInspector from '@/components/agents/AgentJsonInspector';
import DispatchOrdersView from '@/components/agents/DispatchOrdersView';
import type {
  AgentName,
  PipelineExecutionResult,
  ResourceInventory,
} from '@/types/aegis';

interface AgentStudioPanelProps {
  pipeline: PipelineExecutionResult | null;
  runningAgent: AgentName | 'all' | null;
  inventory: ResourceInventory;
  onChangeInventory: (next: ResourceInventory) => void;
  onRunFullPipeline: () => void;
  onRunSingleAgent: (agent: AgentName) => void;
  onFocusMapLocation: (lat: number, lon: number, label: string) => void;
  onDownloadPdfReport: () => void;
}

const AGENT_NODES: Array<{
  id: AgentName;
  title: string;
  subtitle: string;
  tierLabel: string;
}> = [
  {
    id: 'vision',
    title: '1. Vision Analyst',
    subtitle: 'Reads drone feed & hazards',
    tierLabel: 'Fast Parallel',
  },
  {
    id: 'damage',
    title: '2. DamageGrader',
    subtitle: 'River, rain & terrain severity',
    tierLabel: 'Hydrology + DEM',
  },
  {
    id: 'spatial',
    title: '3. Route Scout',
    subtitle: 'Hospital access & corridors',
    tierLabel: 'Fast Parallel',
  },
  {
    id: 'triage',
    title: '4. Priority Triage',
    subtitle: 'Ranks rescue zones (0–100)',
    tierLabel: 'Risk Scoring',
  },
  {
    id: 'dispatch',
    title: '5. Dispatch Planner',
    subtitle: 'Assigns boats, ambulances & teams',
    tierLabel: 'Orchestrator',
  },
];

/**
 * Clean AI Emergency Response Planner displaying how 5 specialist agents turn live
 * telemetry + available field assets into prioritized dispatch orders & PDF reports.
 */
export default function AgentStudioPanel({
  pipeline,
  runningAgent,
  inventory,
  onChangeInventory,
  onRunFullPipeline,
  onRunSingleAgent,
  onFocusMapLocation,
  onDownloadPdfReport,
}: AgentStudioPanelProps) {
  const [expandedJson, setExpandedJson] = useState<Record<string, boolean>>({});

  const toggleJson = (id: string) => {
    setExpandedJson((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-slate-700/80 bg-slate-900/90 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              5-Agent Emergency Response Coordination
            </h2>
            <p className="text-xs text-slate-400">
              Five specialized AI assistants analyze visual damage, river telemetry,
              and safe road corridors to assign rescue teams cleanly.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onDownloadPdfReport}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-100 hover:bg-slate-700"
            >
              <FileText className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              Export PDF Plan
            </button>
            <button
              type="button"
              disabled={runningAgent !== null}
              onClick={onRunFullPipeline}
              className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              {runningAgent === 'all' ? 'Analyzing...' : 'Run AI Assessment'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
          {AGENT_NODES.map((node, idx) => {
            const step = pipeline?.[node.id];
            const isRunning =
              runningAgent === node.id || runningAgent === 'all';
            const isGemini = step?.engine === 'Live Google Gemini';

            return (
              <div
                key={node.id}
                className="flex flex-col justify-between rounded-xl border border-slate-700/80 bg-slate-950/80 p-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold text-cyan-300">
                      {node.title}
                    </span>
                    {idx < AGENT_NODES.length - 1 && (
                      <ArrowRight
                        className="hidden h-3.5 w-3.5 text-slate-500 md:block"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {node.subtitle}
                  </p>

                  <div className="mt-2.5">
                    {isRunning ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-semibold text-cyan-300">
                        <RefreshCw
                          className="h-3 w-3 animate-spin"
                          aria-hidden="true"
                        />
                        Running...
                      </span>
                    ) : step ? (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold tabular-nums ${
                          isGemini
                            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                            : 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                        }`}
                      >
                        {isGemini ? (
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <Cpu className="h-3 w-3" aria-hidden="true" />
                        )}
                        {isGemini ? 'Gemini AI' : 'Spatial Backup'} &bull;{' '}
                        {step.latencyMs}ms
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] text-slate-400">
                        {node.tierLabel}
                      </span>
                    )}
                  </div>
                </div>

                {pipeline && (
                  <button
                    type="button"
                    disabled={runningAgent !== null}
                    onClick={() => onRunSingleAgent(node.id)}
                    className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-[11px] font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-40"
                  >
                    <RefreshCw className="h-3 w-3" aria-hidden="true" />
                    Re-Run Step
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <aside className="space-y-3.5 rounded-xl border border-slate-700/80 bg-slate-900/90 p-4 lg:col-span-4">
          <div className="flex items-center gap-2">
            <Truck className="h-4 w-4 text-cyan-400" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-100">
              Available Field Resources
            </h3>
          </div>
          <p className="text-xs text-slate-400">
            Update available teams and re-run Step 5 to check shortages cleanly.
          </p>

          {(
            [
              ['rescueBoats', 'Rescue Boats', 0, 20, 1],
              ['ambulances', 'Ambulances', 0, 20, 1],
              ['reconUavs', 'Recon Drones', 0, 10, 1],
              ['medicalTeams', 'Medical Teams', 0, 15, 1],
              ['reliefKits', 'Relief Kits', 0, 1000, 50],
            ] as const
          ).map(([key, label, min, max, step]) => (
            <div key={key} className="text-xs">
              <label
                htmlFor={`inv-${key}`}
                className="flex justify-between text-slate-200"
              >
                <span>{label}</span>
                <span className="font-mono font-semibold tabular-nums text-cyan-300">
                  {inventory[key]}
                </span>
              </label>
              <input
                id={`inv-${key}`}
                type="range"
                min={min}
                max={max}
                step={step}
                value={inventory[key]}
                aria-valuetext={`${inventory[key]} ${label}`}
                onChange={(e) =>
                  onChangeInventory({
                    ...inventory,
                    [key]: Number(e.target.value),
                  })
                }
                className="mt-1 w-full accent-cyan-400"
              />
            </div>
          ))}
        </aside>

        <DispatchOrdersView
          pipeline={pipeline}
          onFocusMapLocation={onFocusMapLocation}
        />
      </div>

      {pipeline && (
        <details className="rounded-xl border border-slate-700/80 bg-slate-900/90 p-4">
          <summary className="cursor-pointer text-xs font-semibold text-slate-300 hover:text-cyan-300">
            Technical Audit Log (View Verified Inputs &amp; Structured AI Outputs)
          </summary>
          <div className="mt-3">
            <AgentJsonInspector
              pipeline={pipeline}
              nodes={AGENT_NODES}
              expandedJson={expandedJson}
              onToggleNode={toggleJson}
            />
          </div>
        </details>
      )}
    </div>
  );
}
