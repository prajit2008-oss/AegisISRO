'use client';

import React, { useState } from 'react';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cpu,
  MapPin,
  Play,
  RefreshCw,
  Satellite,
  ShieldAlert,
  Truck,
} from 'lucide-react';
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
}

const AGENT_NODES: Array<{
  id: AgentName;
  title: string;
  subtitle: string;
  tierLabel: string;
}> = [
  {
    id: 'vision',
    title: '1. Vision Agent',
    subtitle: 'Multimodal & Multi-Temporal',
    tierLabel: 'Micro Cascade',
  },
  {
    id: 'damage',
    title: '2. Damage Agent',
    subtitle: 'Hydrology, DEM & Structural',
    tierLabel: 'Micro Cascade',
  },
  {
    id: 'spatial',
    title: '3. Spatial Agent',
    subtitle: 'OSM Facilities & OSRM Access',
    tierLabel: 'Micro Cascade',
  },
  {
    id: 'triage',
    title: '4. Triage Agent',
    subtitle: 'Explainable Risk Scoring',
    tierLabel: 'Micro Cascade',
  },
  {
    id: 'dispatch',
    title: '5. Dispatch Agent',
    subtitle: 'Resource Orders & ISRO Tasking',
    tierLabel: 'Orchestrator',
  },
];

export default function AgentStudioPanel({
  pipeline,
  runningAgent,
  inventory,
  onChangeInventory,
  onRunFullPipeline,
  onRunSingleAgent,
  onFocusMapLocation,
}: AgentStudioPanelProps) {
  const [expandedJson, setExpandedJson] = useState<Record<string, boolean>>({});

  const toggleJson = (id: string) => {
    setExpandedJson((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-6">
      {/* Horizontal 5-Micro-Agent Workflow Graph */}
      <section className="rounded-xl border border-slate-700 bg-slate-900/90 p-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Modular 5-Micro-Agent Orchestration Graph
            </h2>
            <p className="text-xs text-slate-400">
              Run the unified pipeline or re-run any individual micro-agent with
              automatic Gemini model/key failover &amp; Turf.js deterministic
              recovery.
            </p>
          </div>
          <button
            type="button"
            disabled={runningAgent !== null}
            onClick={onRunFullPipeline}
            className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            {runningAgent === 'all'
              ? 'Running All 5 Agents...'
              : 'Execute Full 5-Agent Pipeline'}
          </button>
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
                className="relative flex flex-col justify-between rounded-xl border border-slate-700 bg-slate-950/80 p-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold text-cyan-300">
                      {node.title}
                    </span>
                    {idx < AGENT_NODES.length - 1 && (
                      <ArrowRight
                        className="hidden h-3.5 w-3.5 text-slate-400 md:block"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {node.subtitle}
                  </p>

                  <div className="mt-3">
                    {isRunning ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-cyan-500/40 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-semibold text-cyan-300">
                        <RefreshCw
                          className="h-3 w-3 animate-spin"
                          aria-hidden="true"
                        />
                        Executing...
                      </span>
                    ) : step ? (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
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
                        {isGemini
                          ? `${step.modelUsed} • ${step.latencyMs}ms`
                          : `Fallback • ${step.latencyMs}ms`}
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] text-slate-400">
                        Ready ({node.tierLabel})
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={runningAgent !== null}
                  onClick={() => onRunSingleAgent(node.id)}
                  className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-[11px] font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-40"
                >
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  Re-Run {node.id.charAt(0).toUpperCase() + node.id.slice(1)}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Resource Inventory Sliders + Explainable Dispatch Orders */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <aside className="space-y-4 rounded-xl border border-slate-700 bg-slate-900/90 p-4 lg:col-span-4">
          <div className="flex items-center gap-2">
            <Truck className="h-4 w-4 text-cyan-400" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-100">
              Available Emergency Resources
            </h3>
          </div>
          <p className="text-xs text-slate-400">
            Adjust available regional assets and re-run the Dispatch Agent to
            observe dynamic reallocation and resource-gap flags.
          </p>

          {(
            [
              ['rescueBoats', 'NDRF Rescue Boats', 0, 20, 1],
              ['ambulances', 'ALS Ambulances', 0, 20, 1],
              ['reconUavs', 'Reconnaissance UAVs', 0, 10, 1],
              ['medicalTeams', 'Mobile Medical Teams', 0, 15, 1],
              ['reliefKits', 'Emergency Relief Kits', 0, 1000, 50],
            ] as const
          ).map(([key, label, min, max, step]) => (
            <div key={key} className="text-xs">
              <label
                htmlFor={`inv-${key}`}
                className="flex justify-between text-slate-200"
              >
                <span>{label}</span>
                <span className="font-mono font-semibold text-cyan-300">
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

        <section className="space-y-4 rounded-xl border border-slate-700 bg-slate-900/90 p-4 lg:col-span-8">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldAlert
                className="h-4 w-4 text-amber-400"
                aria-hidden="true"
              />
              <h3 className="text-sm font-semibold text-slate-100">
                Explainable Emergency Dispatch Orders &amp; ISRO Tasking
              </h3>
            </div>
            {pipeline && (
              <span className="text-xs font-mono text-slate-400">
                Pipeline Latency: {pipeline.totalLatencyMs} ms
              </span>
            )}
          </div>

          {!pipeline ? (
            <div className="rounded-lg border border-dashed border-slate-700 bg-slate-950/60 p-8 text-center text-xs text-slate-400">
              Click <strong>Run 5-Agent Pipeline</strong> to synthesize damage
              assessments, priority triage scores, and explainable deployment
              orders grounded in live GIS telemetry.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 p-3 text-xs text-cyan-100">
                <strong>Mission Commander Brief:</strong>{' '}
                {pipeline.dispatch.output.mission_commander_brief}
              </div>

              <div className="space-y-3">
                {pipeline.dispatch.output.deployment_orders.map((order) => (
                  <article
                    key={order.order_id}
                    className="rounded-xl border border-slate-700 bg-slate-950/80 p-3.5 text-xs space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-semibold text-slate-100">
                        <span className="mr-2 rounded bg-cyan-500/20 px-2 py-0.5 font-mono text-cyan-300">
                          {order.order_id}
                        </span>
                        {order.units_assigned}x {order.unit_type}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-emerald-300">
                          ETA {order.route_eta_min} min
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onFocusMapLocation(
                              order.target_coords[0],
                              order.target_coords[1],
                              `${order.order_id} → ${order.target_zone_id}`
                            )
                          }
                          className="inline-flex items-center gap-1 rounded border border-cyan-500/40 bg-cyan-500/10 px-2 py-1 text-[11px] text-cyan-300 hover:bg-cyan-500/20"
                        >
                          <MapPin className="h-3 w-3" aria-hidden="true" />
                          View Target
                        </button>
                      </div>
                    </div>

                    <div className="text-slate-300">
                      <strong>Staging Origin:</strong> {order.origin_facility}{' '}
                      &rarr; <strong>{order.target_zone_id}</strong> (
                      {order.target_coords[0].toFixed(4)},{' '}
                      {order.target_coords[1].toFixed(4)})
                    </div>

                    <ul className="list-disc pl-5 space-y-0.5 text-slate-300">
                      {order.action_steps.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>

                    <div className="rounded border border-slate-800 bg-slate-900/90 p-2 text-slate-300">
                      <strong className="text-amber-300">
                        Explainability Rationale:
                      </strong>{' '}
                      {order.explainability_why}
                    </div>
                  </article>
                ))}
              </div>

              {pipeline.dispatch.output.unmet_resource_gaps.length > 0 && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
                  <strong>Unmet Resource Gaps:</strong>
                  <ul className="mt-1 list-disc pl-5">
                    {pipeline.dispatch.output.unmet_resource_gaps.map(
                      (g, i) => (
                        <li key={i}>{g}</li>
                      )
                    )}
                  </ul>
                </div>
              )}

              <div className="flex items-start gap-2.5 rounded-lg border border-indigo-500/40 bg-indigo-500/10 p-3 text-xs text-indigo-100">
                <Satellite
                  className="mt-0.5 h-4 w-4 shrink-0 text-indigo-300"
                  aria-hidden="true"
                />
                <div>
                  <strong>ISRO DMSP Satellite Tasking Recommendation:</strong>{' '}
                  {
                    pipeline.dispatch.output
                      .isro_satellite_tasking_recommendation
                  }
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Collapsible JSON Input / Output Inspector for all 5 Micro-Agents */}
      {pipeline && (
        <section className="rounded-xl border border-slate-700 bg-slate-900/90 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-cyan-400" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-100">
              Micro-Agent Structured JSON Inspector (Input / Output &amp;
              Provenance)
            </h3>
          </div>

          <div className="space-y-2">
            {AGENT_NODES.map((node) => {
              const step = pipeline[node.id];
              const open = Boolean(expandedJson[node.id]);
              return (
                <div
                  key={node.id}
                  className="rounded-lg border border-slate-700 bg-slate-950/80"
                >
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => toggleJson(node.id)}
                    className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold text-slate-200 hover:bg-slate-800/50"
                  >
                    <span className="inline-flex items-center gap-2">
                      {open ? (
                        <ChevronDown className="h-4 w-4 text-cyan-400" />
                      ) : (
                        <ChevronRight className="h-4 w-4 text-slate-400" />
                      )}
                      {node.title}
                      <span className="font-normal text-slate-400">
                        &mdash; Engine: {step.engine} ({step.modelUsed}) &bull;{' '}
                        {step.latencyMs}ms{step.cached ? ' (Cached)' : ''}
                      </span>
                    </span>
                    <span className="font-mono text-[11px] text-cyan-300">
                      {open ? 'Hide JSON' : 'Inspect JSON'}
                    </span>
                  </button>

                  {open && (
                    <div className="grid grid-cols-1 gap-3 border-t border-slate-800 p-3 md:grid-cols-2">
                      <div>
                        <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                          Input Summary
                        </div>
                        <pre className="max-h-64 overflow-auto rounded bg-slate-900 p-2.5 font-mono text-[11px] text-slate-300">
                          {JSON.stringify(step.inputSummary, null, 2)}
                        </pre>
                        {step.fallbackReason && (
                          <div className="mt-2 rounded border border-amber-500/40 bg-amber-500/10 p-2 text-[11px] text-amber-200">
                            Fallback Reason: {step.fallbackReason}
                          </div>
                        )}
                      </div>
                      <div>
                        <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                          Zod-Validated Structured Output
                        </div>
                        <pre className="max-h-64 overflow-auto rounded bg-slate-900 p-2.5 font-mono text-[11px] text-emerald-200">
                          {JSON.stringify(step.output, null, 2)}
                        </pre>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
