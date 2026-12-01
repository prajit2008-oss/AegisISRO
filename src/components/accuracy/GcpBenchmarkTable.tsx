'use client';

import React from 'react';
import { Cpu, Ruler } from 'lucide-react';
import type { GeoreferencingBenchmark } from '@/types/aegis';

interface GcpBenchmarkTableProps {
  benchmark: GeoreferencingBenchmark;
  maxChartScale: number;
}

/**
 * Displays the per-GCP 10.0m positional error distribution bars, 3D collinearity
 * equations reference, Jetson Orin Nano parity block, and full GCP validation table.
 */
export default function GcpBenchmarkTable({
  benchmark,
  maxChartScale,
}: GcpBenchmarkTableProps) {
  return (
    <>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section className="rounded-xl border border-slate-700 bg-slate-900/90 p-4 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-100">
              GCP Positional Error Distribution (10.0 m Threshold)
            </h3>
            <span className="text-[11px] text-slate-400">
              Dashed line = 10.0 m target ceiling
            </span>
          </div>

          <div className="relative space-y-2">
            <div
              className="pointer-events-none absolute top-0 bottom-0 border-l-2 border-dashed border-amber-400/70"
              style={{
                left: `calc(90px + (100% - 140px) * ${Math.min(
                  1,
                  10 / maxChartScale
                )})`,
              }}
              aria-hidden="true"
            />

            {benchmark.results.map((r) => {
              const pct = Math.min(100, (r.error_m / maxChartScale) * 100);
              return (
                <div
                  key={r.gcp_id}
                  className="flex items-center gap-2 text-xs"
                >
                  <span className="w-20 shrink-0 font-mono text-slate-300">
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
                  <span className="w-14 shrink-0 text-right font-mono text-slate-200">
                    {r.error_m.toFixed(2)}m
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="space-y-3 rounded-xl border border-slate-700 bg-slate-900/90 p-4 lg:col-span-5">
          <div className="flex items-center gap-2">
            <Ruler className="h-4 w-4 text-cyan-400" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-slate-100">
              3D Pinhole &amp; Ray-Ground Equations
            </h3>
          </div>
          <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-slate-300">
            <div>
              <span className="text-cyan-300">1. Undistorted Cam Ray:</span>
              <br />
              x_n = (u - cx)/fx, y_n = (v - cy)/fy
              <br />
              d_cam = [x_n/(1+k1·r²), y_n/(1+k1·r²), 1]^T
            </div>
            <div>
              <span className="text-cyan-300">2. 3D Gimbal Rotation:</span>
              <br />
              d_enu = R_U(yaw) · R_E(pitch) · B_0 · R_roll(roll) · d_cam
            </div>
            <div>
              <span className="text-cyan-300">3. Ground Intersection:</span>
              <br />
              t = -alt_AGL / d_U (requires d_U &lt; -1e-4)
              <br />
              &Delta;E = t·d_E, &Delta;N = t·d_N &rarr; WGS84 (lat, lon)
            </div>
          </div>

          <div className="space-y-1.5 rounded-lg border border-slate-700 bg-slate-950/70 p-3 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-emerald-300">
              <Cpu className="h-4 w-4" aria-hidden="true" />
              Embedded GPU Reference: NVIDIA Jetson Orin Nano
            </div>
            <p className="text-slate-300">
              Standalone edge script{' '}
              <code className="text-cyan-300">edge/jetson_uav_pipeline.py</code>{' '}
              mirrors this exact projection matrix using ONNX Runtime /
              TensorRT FP16 / MediaPipe Tasks for &lt; 25 ms/frame onboard UAV
              processing and RFC 7946 GeoJSON / CSV logging.
            </p>
          </div>
        </section>
      </div>

      <section className="rounded-xl border border-slate-700 bg-slate-900/90 p-4">
        <h3 className="mb-3 text-sm font-semibold text-slate-100">
          Ground Control Point (GCP) Validation Table
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <caption className="visually-hidden">
              Ground Control Point positional accuracy benchmark results
            </caption>
            <thead>
              <tr className="border-b border-slate-700 text-slate-300">
                <th scope="col" className="py-2 pr-3">GCP ID</th>
                <th scope="col" className="py-2 pr-3">Verified OSM Landmark</th>
                <th scope="col" className="py-2 pr-3">Actual WGS84</th>
                <th scope="col" className="py-2 pr-3">Estimated WGS84</th>
                <th scope="col" className="py-2 pr-3">Error (m)</th>
                <th scope="col" className="py-2">10m Target</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 text-slate-200">
              {benchmark.results.map((r) => (
                <tr key={r.gcp_id} className="hover:bg-slate-800/50">
                  <td className="py-2 pr-3 font-mono text-cyan-300">
                    {r.gcp_id}
                  </td>
                  <td className="py-2 pr-3">{r.label}</td>
                  <td className="py-2 pr-3 font-mono">
                    {r.actual_lat.toFixed(6)}, {r.actual_lon.toFixed(6)}
                  </td>
                  <td className="py-2 pr-3 font-mono">
                    {r.estimated_lat.toFixed(6)}, {r.estimated_lon.toFixed(6)}
                  </td>
                  <td className="py-2 pr-3 font-mono">{r.error_m.toFixed(2)}</td>
                  <td className="py-2">
                    <span
                      className={`severity-badge inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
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
    </>
  );
}
