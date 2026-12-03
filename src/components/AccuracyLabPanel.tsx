'use client';

import React, { useMemo, useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import GcpBenchmarkTable from '@/components/accuracy/GcpBenchmarkTable';
import IsroDmspSection from '@/components/accuracy/IsroDmspSection';
import {
  buildGroundControlPoints,
  DEFAULT_CAMERA_INTRINSICS,
  evaluateGeoreferencingAccuracy,
} from '@/lib/georeferencing';
import type { UAVTelemetry, VerifiedGISContext } from '@/types/aegis';

interface AccuracyLabPanelProps {
  gisContext: VerifiedGISContext;
  uavTelemetry: UAVTelemetry;
}

/**
 * Light-mode GPS accuracy verifier confirming drone-spotted coordinates align with real
 * OpenStreetMap landmarks within <= 10.0m, alongside ISRO DMSP satellite roles.
 */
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
      { ...uavTelemetry, altAGL, pitchDeg },
      { gnssNoiseM, gimbalDriftDeg, pixelJitterPx: 1.0 }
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

  const kpiCards = [
    {
      label: 'Mean Positional Error',
      value: `${benchmark.mpe_m.toFixed(2)} m`,
      colorClass: 'text-sky-700',
    },
    {
      label: 'RMSE Error',
      value: `${benchmark.rmse_m.toFixed(2)} m`,
      colorClass: 'text-slate-900',
    },
    {
      label: '95% Accuracy Radius',
      value: `${benchmark.ce95_m.toFixed(2)} m`,
      colorClass: 'text-slate-900',
    },
    {
      label: 'Max Error',
      value: `${benchmark.max_error_m.toFixed(2)} m`,
      colorClass: 'text-amber-700',
    },
  ];

  const telemetrySliders = [
    {
      id: 'lab-alt',
      label: 'Drone Height',
      displayValue: `${altAGL} m`,
      min: 30,
      max: 150,
      step: 5,
      value: altAGL,
      valuetext: `${altAGL} meters`,
      onChange: setAltAGL,
    },
    {
      id: 'lab-pitch',
      label: 'Camera Tilt',
      displayValue: `${pitchDeg}°`,
      min: -90,
      max: -30,
      step: 1,
      value: pitchDeg,
      valuetext: `${pitchDeg} degrees`,
      onChange: setPitchDeg,
    },
    {
      id: 'lab-gnss',
      label: 'GPS Signal Noise (±m)',
      displayValue: `${gnssNoiseM} m`,
      min: 0.2,
      max: 14,
      step: 0.2,
      value: gnssNoiseM,
      valuetext: `plus or minus ${gnssNoiseM} meters`,
      onChange: setGnssNoiseM,
    },
    {
      id: 'lab-gimbal',
      label: 'Camera Drift (±°)',
      displayValue: `${gimbalDriftDeg}°`,
      min: 0.1,
      max: 8,
      step: 0.1,
      value: gimbalDriftDeg,
      valuetext: `plus or minus ${gimbalDriftDeg} degrees`,
      onChange: setGimbalDriftDeg,
    },
  ];

  return (
    <div className="space-y-5">
      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              GPS Pin Accuracy Verification (Target &le; 10.0 m)
            </h2>
            <p className="text-xs text-slate-500">
              Compares projected drone camera coordinates against {benchmark.gcpCount} real OpenStreetMap landmarks in {gisContext.name}.
            </p>
          </div>

          <div
            className={`severity-badge inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-bold tabular-nums ${
              benchmark.meetsTarget10m
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {benchmark.meetsTarget10m ? (
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            ) : (
              <XCircle className="h-4 w-4" aria-hidden="true" />
            )}
            <span>
              {benchmark.meetsTarget10m
                ? `PASS (${benchmark.mpe_m.toFixed(2)} m <= 10.0 m)`
                : `EXCEEDS LIMIT (${benchmark.mpe_m.toFixed(2)} m > 10.0 m)`}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {kpiCards.map((card) => (
            <div
              key={card.label}
              className="tactical-card rounded-lg border border-slate-200 bg-slate-50 p-3"
            >
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                {card.label}
              </div>
              <div className={`mt-1 font-mono text-2xl font-bold tabular-nums ${card.colorClass}`}>
                {card.value}
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
          {telemetrySliders.map((slider) => (
            <div key={slider.id}>
              <label
                htmlFor={slider.id}
                className="flex justify-between font-medium text-slate-700"
              >
                <span>{slider.label}</span>
                <span className="font-mono font-semibold tabular-nums text-sky-700">
                  {slider.displayValue}
                </span>
              </label>
              <input
                id={slider.id}
                type="range"
                min={slider.min}
                max={slider.max}
                step={slider.step}
                value={slider.value}
                aria-valuetext={slider.valuetext}
                onChange={(e) => slider.onChange(Number(e.target.value))}
                className="mt-1.5 w-full accent-sky-600"
              />
            </div>
          ))}
        </div>
      </section>

      <GcpBenchmarkTable benchmark={benchmark} maxChartScale={maxChartScale} />
      <IsroDmspSection />
    </div>
  );
}
