'use client';

import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  MapPin,
  ShieldAlert,
} from 'lucide-react';
import type { DetectionRecord } from '@/types/aegis';

interface DetectionsTableProps {
  detections: DetectionRecord[];
  onFocusMapLocation: (lat: number, lon: number, label: string) => void;
}

/**
 * Accessible sticky-header table displaying georeferenced aerial detections
 * with direct fly-to map synchronization.
 */
export default function DetectionsTable({
  detections,
  onFocusMapLocation,
}: DetectionsTableProps) {
  return (
    <section className="rounded-xl border border-slate-700/80 bg-slate-900/90 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="detections-table-heading" className="text-sm font-semibold text-slate-100">
          Spotted Targets &amp; GPS Locations ({detections.length})
        </h3>
        <span className="inline-flex items-center gap-1.5 text-xs text-emerald-300">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          Select Locate to center the Situation Map on that coordinate
        </span>
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-labelledby="detections-table-heading"
        className="max-h-[320px] overflow-auto rounded-lg border border-slate-800"
      >
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 bg-slate-950 text-slate-300">
            <tr className="border-b border-slate-700">
              <th scope="col" className="px-3 py-2.5">Target</th>
              <th scope="col" className="px-3 py-2.5">Risk Level</th>
              <th scope="col" className="px-3 py-2.5">Confidence</th>
              <th scope="col" className="px-3 py-2.5">GPS Coordinates</th>
              <th scope="col" className="px-3 py-2.5">Accuracy</th>
              <th scope="col" className="px-3 py-2.5 text-right">Map Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800 text-slate-200 tabular-nums">
            {detections.map((det) => (
              <tr key={det.id} className="hover:bg-slate-800/50">
                <td className="px-3 py-2.5">
                  <span className="font-mono text-cyan-300">{det.id}</span>
                  <span className="ml-2 font-semibold capitalize text-slate-100">
                    {det.object_class}
                  </span>
                </td>
                <td className="px-3 py-2.5">
                  <span
                    className={`severity-badge inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                      det.damage_severity === 'Critical'
                        ? 'border-red-500/50 bg-red-500/15 text-red-200'
                        : det.damage_severity === 'Severe'
                          ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                          : 'border-sky-500/40 bg-sky-500/15 text-sky-200'
                    }`}
                  >
                    {det.damage_severity === 'Critical' ? (
                      <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                    ) : det.damage_severity === 'Severe' ? (
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <Info className="h-3 w-3" aria-hidden="true" />
                    )}
                    {det.damage_severity}
                  </span>
                </td>
                <td className="px-3 py-2.5 font-mono">
                  {(det.confidence * 100).toFixed(0)}%
                </td>
                <td className="px-3 py-2.5 font-mono text-slate-300">
                  {det.latitude.toFixed(5)}&deg;N, {det.longitude.toFixed(5)}&deg;E
                </td>
                <td className="px-3 py-2.5 font-mono text-emerald-300">
                  &plusmn;{det.positional_error_m.toFixed(1)} m
                </td>
                <td className="px-3 py-2.5 text-right">
                  <button
                    type="button"
                    aria-label={`Locate ${det.id} ${det.object_class} on Situation Map`}
                    onClick={() =>
                      onFocusMapLocation(
                        det.latitude,
                        det.longitude,
                        `${det.id}: ${det.object_class}`
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/20"
                  >
                    <MapPin className="h-3 w-3" aria-hidden="true" />
                    Locate
                  </button>
                </td>
              </tr>
            ))}
            {detections.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-slate-400">
                  No targets detected in the current frame. Try a clearer aerial photo/video or adjust camera tilt.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
