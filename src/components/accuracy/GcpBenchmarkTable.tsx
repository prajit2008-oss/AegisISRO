'use client';

import React from 'react';
import { Compass } from 'lucide-react';
import type { GeoreferencingBenchmark } from '@/types/aegis';

interface GcpBenchmarkTableProps {
  benchmark: GeoreferencingBenchmark;
  maxChartScale: number;
}

/**
 * Displays per-landmark error bars, plain-English projection explanation,
 * and a sticky-header landmark validation table.
 */
export default function GcpBenchmarkTable({
  benchmark,
  maxChartScale,
}: GcpBenchmarkTableProps) {
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      <section className="rounded-xl border border-slate-700/80 bg-slate-900/90 p-4 lg:col-span-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-100">
            Error per Landmark (10m Limit)
          </h3>
          <span className="inline-flex items-center gap-1 text-[11px] text-amber-300">
            <Compass className="h-3.5 w-3.5" aria-hidden="true" />
            Dashed line = 10.0m
          </span>
        </div>

        <div className="relative space-y-2 pt-1">
          <div
            className="pointer-events-none absolute top-0 bottom-0 border-l-2 border-dashed border-amber-400/70"
            style={{
              left: `calc(76px + (100% - 126px) * ${Math.min(
                1,
                10 / maxChartScale
              )})`,
            }}
            aria-hidden="true"
          />

          {benchmark.results.map((r) => {
            const pct = Math.min(100, (r.error_m / maxChartScale) * 100);
            return (
              <div key={r.gcp_id} className="flex items-center gap-2 text-xs">
                <span className="w-16 shrink-0 font-mono text-slate-300">
                  {r.gcp_id}
                </span>
                <div className="h-4 flex-1 overflow-hidden rounded bg-slate-800">
                  <div
                    className={`h-full rounded ${
                      r.meets_10m_target ? 'bg-emerald-500' : 'bg-red-500'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="w-12 shrink-0 text-right font-mono tabular-nums text-slate-200">
                  {r.error_m.toFixed(1)}m
                </span>
              </div>
            );
          })}
        </div>

        <p className="rounded-lg border border-slate-800 bg-slate-950/75 p-3 text-xs text-slate-300">
          Every camera bounding box is undistorted, rotated by live drone yaw/pitch/roll angles, and intersected with the ground plane so rescue crews navigate to exact real-world coordinates.
        </p>
      </section>

      <section className="rounded-xl border border-slate-700/80 bg-slate-900/90 p-4 lg:col-span-7 space-y-3">
        <h3 id="gcp-table-heading" className="text-sm font-semibold text-slate-100">
          Landmark Coordinate Check ({benchmark.results.length} Checkpoints)
        </h3>
        <div
          tabIndex={0}
          role="region"
          aria-labelledby="gcp-table-heading"
          className="max-h-[340px] overflow-auto rounded-lg border border-slate-800"
        >
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-slate-950 text-slate-300">
              <tr className="border-b border-slate-700">
                <th scope="col" className="px-3 py-2">ID</th>
                <th scope="col" className="px-3 py-2">Real Landmark</th>
                <th scope="col" className="px-3 py-2">Actual GPS</th>
                <th scope="col" className="px-3 py-2">Error</th>
                <th scope="col" className="px-3 py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 text-slate-200 tabular-nums">
              {benchmark.results.map((r) => (
                <tr key={r.gcp_id} className="hover:bg-slate-800/50">
                  <td className="px-3 py-2 font-mono text-cyan-300">{r.gcp_id}</td>
                  <td className="px-3 py-2 max-w-[200px] truncate">{r.label}</td>
                  <td className="px-3 py-2 font-mono text-slate-400">
                    {r.actual_lat.toFixed(4)}, {r.actual_lon.toFixed(4)}
                  </td>
                  <td className="px-3 py-2 font-mono">{r.error_m.toFixed(2)} m</td>
                  <td className="px-3 py-2">
                    <span
                      className={`severity-badge inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        r.meets_10m_target
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                          : 'border-red-500/40 bg-red-500/10 text-red-300'
                      }`}
                    >
                      {r.meets_10m_target ? 'PASS' : 'OVER 10m'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
