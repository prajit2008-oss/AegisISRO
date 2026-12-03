'use client';

import { AlertCircle, CheckCircle2, Clock, Loader2 } from 'lucide-react';
import type { AgentTraceItem } from '@/lib/types';

interface LiveAgentTraceProps {
  steps: AgentTraceItem[];
  totalLatencyMs: number | null;
}

export function LiveAgentTrace({ steps, totalLatencyMs }: LiveAgentTraceProps) {
  return (
    <section
      aria-label="Live 5-Agent Orchestration Pipeline"
      className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4"
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Live 5-Agent Orchestration Stream
          </span>
          <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
            NDJSON Real-Time Trace
          </span>
        </div>
        {totalLatencyMs !== null && (
          <span className="text-xs font-medium text-slate-600">
            Completed in {(totalLatencyMs / 1000).toFixed(2)}s
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
        {steps.map((step, idx) => {
          let cardStyle = 'border-slate-200 bg-slate-50/70';
          let badgeStyle = 'bg-slate-200 text-slate-700';
          let statusLabel = 'Idle';
          let Icon = Clock;

          if (step.status === 'running') {
            cardStyle = 'border-sky-300 bg-sky-50/80 ring-1 ring-sky-200';
            badgeStyle = 'bg-sky-600 text-white';
            statusLabel = 'Running';
            Icon = Loader2;
          } else if (step.status === 'completed') {
            cardStyle = 'border-emerald-200 bg-emerald-50/50';
            badgeStyle = 'bg-emerald-600 text-white';
            statusLabel = `${step.latencyMs}ms`;
            Icon = CheckCircle2;
          } else if (step.status === 'error') {
            cardStyle = 'border-rose-200 bg-rose-50/70';
            badgeStyle = 'bg-rose-600 text-white';
            statusLabel = 'Error';
            Icon = AlertCircle;
          }

          return (
            <div
              key={step.agentId}
              className={`flex flex-col justify-between rounded-lg border p-2.5 transition ${cardStyle}`}
            >
              <div>
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[11px] font-bold text-slate-800">
                    {idx + 1}. {step.title}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${badgeStyle}`}
                  >
                    <Icon
                      className={`h-3 w-3 ${
                        step.status === 'running' ? 'animate-spin' : ''
                      }`}
                    />
                    {statusLabel}
                  </span>
                </div>
                <p className="mt-1.5 line-clamp-2 text-[11px] leading-snug text-slate-600">
                  {step.handoffSummary || 'Waiting to execute...'}
                </p>
              </div>
              {step.engineUsed && (
                <div className="mt-2 truncate border-t border-slate-200/70 pt-1 text-[10px] font-mono text-slate-500">
                  {step.engineUsed}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
