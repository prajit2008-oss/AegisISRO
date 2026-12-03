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
 * Light-mode collapsible audit trail revealing verified inputs, outputs, and fallback info.
 */
export default function AgentJsonInspector({
  pipeline,
  nodes,
  expandedJson,
  onToggleNode,
}: AgentJsonInspectorProps) {
  return (
    <section className="space-y-3">
      <div className="flex items-center gap-2">
        <Activity className="h-4 w-4 text-sky-600" aria-hidden="true" />
        <h3 className="text-sm font-semibold text-slate-900">
          Structured Input / Output Provenance
        </h3>
      </div>

      <div className="space-y-2">
        {nodes.map((node) => {
          const step = pipeline[node.id];
          const open = Boolean(expandedJson[node.id]);
          return (
            <div
              key={node.id}
              className="rounded-lg border border-slate-200 bg-slate-50"
            >
              <button
                type="button"
                aria-expanded={open}
                onClick={() => onToggleNode(node.id)}
                className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold text-slate-800 hover:bg-slate-100"
              >
                <span className="inline-flex items-center gap-2">
                  {open ? (
                    <ChevronDown className="h-4 w-4 text-sky-600" />
                  ) : (
                    <ChevronRight className="h-4 w-4 text-slate-500" />
                  )}
                  {node.title}
                  <span className="font-normal text-slate-500">
                    &mdash; {step.engine} ({step.modelUsed}) &bull;{' '}
                    {step.latencyMs}ms{step.cached ? ' (Cached)' : ''}
                  </span>
                </span>
                <span className="font-mono text-[11px] text-sky-700">
                  {open ? 'Hide' : 'Inspect'}
                </span>
              </button>

              {open && (
                <div className="grid grid-cols-1 gap-3 border-t border-slate-200 bg-white p-3 md:grid-cols-2">
                  <div>
                    <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Verified Input Summary
                    </div>
                    <pre className="max-h-64 overflow-auto rounded border border-slate-200 bg-slate-50 p-2.5 font-mono text-[11px] text-slate-800">
                      {JSON.stringify(step.inputSummary, null, 2)}
                    </pre>
                    {step.fallbackReason && (
                      <div className="mt-2 rounded border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-800">
                        Notice: {step.fallbackReason}
                      </div>
                    )}
                  </div>
                  <div>
                    <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Structured Output
                    </div>
                    <pre className="max-h-64 overflow-auto rounded border border-slate-200 bg-slate-50 p-2.5 font-mono text-[11px] text-emerald-900">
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
