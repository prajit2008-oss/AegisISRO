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
 * Clean light-mode sticky-header table showing georeferenced detections and map actions.
 */
export default function DetectionsTable({
  detections,
  onFocusMapLocation,
}: DetectionsTableProps) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="detections-table-heading" className="text-sm font-semibold text-slate-900">
          Detected Targets &amp; GPS Locations ({detections.length})
        </h3>
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          Click Locate to jump to the target on the Situation Map
        </span>
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-labelledby="detections-table-heading"
        className="max-h-[300px] overflow-auto rounded-lg border border-slate-200"
      >
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700">
            <tr className="border-b border-slate-200">
              <th scope="col" className="px-3 py-2.5">Target</th>
              <th scope="col" className="px-3 py-2.5">Severity</th>
              <th scope="col" className="px-3 py-2.5">Confidence</th>
              <th scope="col" className="px-3 py-2.5">GPS Coordinates</th>
              <th scope="col" className="px-3 py-2.5">Accuracy</th>
              <th scope="col" className="px-3 py-2.5 text-right">Map Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-slate-800 tabular-nums">
            {detections.map((det) => (
              <tr key={det.id} className="hover:bg-slate-50">
                <td className="px-3 py-2.5">
                  <span className="font-mono font-semibold text-sky-700">{det.id}</span>
                  <span className="ml-2 font-semibold capitalize text-slate-900">
                    {det.object_class}
                  </span>
                </td>
                <td className="px-3 py-2.5">
                  <span
                    className={`severity-badge inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                      det.damage_severity === 'Critical'
                        ? 'border-red-200 bg-red-50 text-red-700'
                        : det.damage_severity === 'Severe'
                          ? 'border-amber-200 bg-amber-50 text-amber-800'
                          : 'border-sky-200 bg-sky-50 text-sky-700'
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
                <td className="px-3 py-2.5 font-mono text-slate-600">
                  {det.latitude.toFixed(5)}&deg;N, {det.longitude.toFixed(5)}&deg;E
                </td>
                <td className="px-3 py-2.5 font-mono font-semibold text-emerald-700">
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
                    className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-100"
                  >
                    <MapPin className="h-3 w-3" aria-hidden="true" />
                    Locate
                  </button>
                </td>
              </tr>
            ))}
            {detections.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-slate-500">
                  No object boxes drawn on this frame—check the AI Video Analysis card above for scene-level hazard details.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
