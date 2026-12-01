'use client';

import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Ruler,
  Satellite,
  XCircle,
} from 'lucide-react';
import {
  buildGroundControlPoints,
  DEFAULT_CAMERA_INTRINSICS,
  evaluateGeoreferencingAccuracy,
} from '@/lib/georeferencing';
import { ISRO_DMSP_MISSIONS } from '@/lib/presets';
import type { UAVTelemetry, VerifiedGISContext } from '@/types/aegis';

interface AccuracyLabPanelProps {
  gisContext: VerifiedGISContext;
  uavTelemetry: UAVTelemetry;
}

export default function AccuracyLabPanel({
  gisContext,
  uavTelemetry,
}: AccuracyLabPanelProps) {
  const [altAGL, setAltAGL] = useState<number>(uavTelemetry.altAGL);
  const [pitchDeg, setPitchDeg] = useState<number>(uavTelemetry.pitchDeg);
  const [gnssNoiseM, setGnssNoiseM] = useState<number>(
    uavTelemetry.gnssAccuracyM ?? 1.5
  );
  const [gimbalDriftDeg, setGimbalDriftDeg] = useState<number>(
    uavTelemetry.gimbalDriftDeg ?? 0.5
  );

  const benchmark = useMemo(() => {
    const gcps = buildGroundControlPoints(
      gisContext.center.lat,
      gisContext.center.lon,
      gisContext.facilities
    );
    return evaluateGeoreferencingAccuracy(
      gcps,
      DEFAULT_CAMERA_INTRINSICS,
      {
        ...uavTelemetry,
        altAGL,
        pitchDeg,
      },
      {
        gnssNoiseM,
        gimbalDriftDeg,
        pixelJitterPx: 1.0,
      }
    );
  }, [
    gisContext.center.lat,
    gisContext.center.lon,
    gisContext.facilities,
    uavTelemetry,
    altAGL,
    pitchDeg,
    gnssNoiseM,
    gimbalDriftDeg,
  ]);

  const maxChartScale = Math.max(12, benchmark.max_error_m + 1);

  return (
    <div className="space-y-6">
      {/* KPI Metrics & PASS / FAIL Banner */}
      <section className="rounded-xl border border-slate-700 bg-slate-900/90 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Georeferencing Accuracy Evaluation Lab (Target: MPE &le; 10.0 m)
            </h2>
            <p className="text-xs text-slate-400">
              Evaluates 3D pinhole projection accuracy across{' '}
              {benchmark.gcpCount} Ground Control Points anchored to verified
              OpenStreetMap landmarks in {gisContext.name}.
            </p>
          </div>

          <div
            className={`severity-badge inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-bold ${
              benchmark.meetsTarget10m
                ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                : 'border-red-500/60 bg-red-500/15 text-red-300'
            }`}
          >
            {benchmark.meetsTarget10m ? (
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            ) : (
              <XCircle className="h-4 w-4" aria-hidden="true" />
            )}
            <span>
              {benchmark.meetsTarget10m
                ? `PASS — MPE ${benchmark.mpe_m} m <= 10.0 m Target`
                : `FAIL — MPE ${benchmark.mpe_m} m > 10.0 m Target`}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="tactical-card rounded-lg border border-slate-700 bg-slate-950/80 p-3">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Mean Positional Error (MPE)
            </div>
            <div className="mt-1 text-2xl font-bold font-mono text-cyan-300">
              {benchmark.mpe_m.toFixed(2)} m
            </div>
          </div>
          <div className="tactical-card rounded-lg border border-slate-700 bg-slate-950/80 p-3">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              RMSE
            </div>
            <div className="mt-1 text-2xl font-bold font-mono text-slate-100">
              {benchmark.rmse_m.toFixed(2)} m
            </div>
          </div>
          <div className="tactical-card rounded-lg border border-slate-700 bg-slate-950/80 p-3">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              CE95 (95th Percentile)
            </div>
            <div className="mt-1 text-2xl font-bold font-mono text-slate-100">
              {benchmark.ce95_m.toFixed(2)} m
            </div>
          </div>
          <div className="tactical-card rounded-lg border border-slate-700 bg-slate-950/80 p-3">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Max Error
            </div>
            <div className="mt-1 text-2xl font-bold font-mono text-amber-300">
              {benchmark.max_error_m.toFixed(2)} m
            </div>
          </div>
        </div>

        {/* Sensor Noise & Flight Parameter Sliders */}
        <div className="grid grid-cols-1 gap-4 rounded-lg border border-slate-700 bg-slate-950/70 p-4 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div>
            <label
              htmlFor="lab-alt"
              className="flex justify-between text-slate-200"
            >
              <span>Altitude AGL</span>
              <span className="font-mono text-cyan-300">{altAGL} m</span>
            </label>
            <input
              id="lab-alt"
              type="range"
              min={30}
              max={150}
              step={5}
              value={altAGL}
              aria-valuetext={`${altAGL} meters`}
              onChange={(e) => setAltAGL(Number(e.target.value))}
              className="mt-1 w-full accent-cyan-400"
            />
          </div>

          <div>
            <label
              htmlFor="lab-pitch"
              className="flex justify-between text-slate-200"
            >
              <span>Gimbal Pitch</span>
              <span className="font-mono text-cyan-300">{pitchDeg}°</span>
            </label>
            <input
              id="lab-pitch"
              type="range"
              min={-90}
              max={-30}
              step={1}
              value={pitchDeg}
              aria-valuetext={`${pitchDeg} degrees`}
              onChange={(e) => setPitchDeg(Number(e.target.value))}
              className="mt-1 w-full accent-cyan-400"
            />
          </div>

          <div>
            <label
              htmlFor="lab-gnss"
              className="flex justify-between text-slate-200"
            >
              <span>GNSS Error (&plusmn;m)</span>
              <span className="font-mono text-cyan-300">{gnssNoiseM} m</span>
            </label>
            <input
              id="lab-gnss"
              type="range"
              min={0.2}
              max={14}
              step={0.2}
              value={gnssNoiseM}
              aria-valuetext={`plus or minus ${gnssNoiseM} meters`}
              onChange={(e) => setGnssNoiseM(Number(e.target.value))}
              className="mt-1 w-full accent-cyan-400"
            />
          </div>

          <div>
            <label
              htmlFor="lab-gimbal"
              className="flex justify-between text-slate-200"
            >
              <span>IMU Gimbal Drift (&plusmn;°)</span>
              <span className="font-mono text-cyan-300">
                {gimbalDriftDeg}°
              </span>
            </label>
            <input
              id="lab-gimbal"
              type="range"
              min={0.1}
              max={8}
              step={0.1}
              value={gimbalDriftDeg}
              aria-valuetext={`plus or minus ${gimbalDriftDeg} degrees`}
              onChange={(e) => setGimbalDriftDeg(Number(e.target.value))}
              className="mt-1 w-full accent-cyan-400"
            />
          </div>
        </div>
      </section>

      {/* Error Distribution Chart + Mathematical Model Summary */}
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
            {/* 10m vertical threshold guide */}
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

          <div className="rounded-lg border border-slate-700 bg-slate-950/70 p-3 text-xs space-y-1.5">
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

      {/* GCP Benchmark Table */}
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

      {/* ISRO DMSP Space Technology Alignment */}
      <section className="rounded-xl border border-slate-700 bg-slate-900/90 p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Satellite className="h-4 w-4 text-indigo-400" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-slate-100">
            ISRO Disaster Management Support Programme (DMSP) Architecture
          </h3>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {ISRO_DMSP_MISSIONS.map((m) => (
            <div
              key={m.satellite}
              className="rounded-lg border border-slate-700 bg-slate-950/75 p-3 text-xs space-y-1.5"
            >
              <div className="font-bold text-cyan-300">{m.satellite}</div>
              <div className="text-slate-400">
                {m.sensor} &bull; {m.swathResolution}
              </div>
              <p className="text-slate-200">{m.dmspRole}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
