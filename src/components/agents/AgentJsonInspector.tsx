'use client';

import React from 'react';
import { Activity, ChevronDown, ChevronRight } from 'lucide-react';
import type { AgentName, PipelineExecutionResult } from '@/types/aegis';

export interface AgentInspectorNodeMeta {
  id: AgentName;
  title: string;
}

interface AgentJsonInspectorProps {
  pipeline: PipelineExecutionResult;
  nodes: AgentInspectorNodeMeta[];
  expandedJson: Partial<Record<AgentName, boolean>>;
  onToggleNode: (agent: AgentName) => void;
}

/**
 * Collapsible structured JSON inspector revealing every micro-agent's input summary,
 * Zod-validated output payload, inference engine provenance, and fallback reason.
 */
export default function AgentJsonInspector({
  pipeline,
  nodes,
  expandedJson,
  onToggleNode,
}: AgentJsonInspectorProps) {
  return (
    <section className="space-y-3 rounded-xl border border-slate-700 bg-slate-900/90 p-4">
      <div className="flex items-center gap-2">
        <Activity className="h-4 w-4 text-cyan-400" aria-hidden="true" />
        <h3 className="text-sm font-semibold text-slate-100">
          Micro-Agent Structured JSON Inspector (Input / Output &amp; Provenance)
        </h3>
      </div>

      <div className="space-y-2">
        {nodes.map((node) => {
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
                onClick={() => onToggleNode(node.id)}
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
  );
}
