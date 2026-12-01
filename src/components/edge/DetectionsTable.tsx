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
 * Accessible tabular view of georeferenced UAV detections with click-to-fly map sync.
 */
export default function DetectionsTable({
  detections,
  onFocusMapLocation,
}: DetectionsTableProps) {
  return (
    <section className="rounded-xl border border-slate-700 bg-slate-900/90 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-100">
          Georeferenced Detection Records ({detections.length})
        </h3>
        <span className="inline-flex items-center gap-1 text-xs text-emerald-300">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          Click any row to fly the Command Map to exact WGS84 coordinates
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <caption className="visually-hidden">
            Georeferenced UAV object detections with bounding boxes and WGS84
            coordinates
          </caption>
          <thead>
            <tr className="border-b border-slate-700 text-slate-300">
              <th scope="col" className="py-2 pr-3">ID</th>
              <th scope="col" className="py-2 pr-3">Class</th>
              <th scope="col" className="py-2 pr-3">BBox (px)</th>
              <th scope="col" className="py-2 pr-3">Latitude</th>
              <th scope="col" className="py-2 pr-3">Longitude</th>
              <th scope="col" className="py-2 pr-3">Conf.</th>
              <th scope="col" className="py-2 pr-3">Severity</th>
              <th scope="col" className="py-2 pr-3">Est. Error</th>
              <th scope="col" className="py-2">Map</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800 text-slate-200">
            {detections.map((det) => (
              <tr key={det.id} className="hover:bg-slate-800/60">
                <td className="py-2 pr-3 font-mono text-cyan-300">{det.id}</td>
                <td className="py-2 pr-3 uppercase font-semibold">
                  {det.object_class}
                </td>
                <td className="py-2 pr-3 font-mono">
                  [{det.bbox_px.join(', ')}]
                </td>
                <td className="py-2 pr-3 font-mono">
                  {det.latitude.toFixed(6)}
                </td>
                <td className="py-2 pr-3 font-mono">
                  {det.longitude.toFixed(6)}
                </td>
                <td className="py-2 pr-3 font-mono">
                  {(det.confidence * 100).toFixed(0)}%
                </td>
                <td className="py-2 pr-3">
                  <span
                    className={`severity-badge inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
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
                <td className="py-2 pr-3 font-mono text-emerald-300">
                  {det.positional_error_m.toFixed(2)} m
                </td>
                <td className="py-2">
                  <button
                    type="button"
                    aria-label={`Locate ${det.id} ${det.object_class} on Command Map`}
                    onClick={() =>
                      onFocusMapLocation(
                        det.latitude,
                        det.longitude,
                        `${det.id}: ${det.object_class}`
                      )
                    }
                    className="inline-flex items-center gap-1 rounded border border-cyan-500/40 bg-cyan-500/10 px-2 py-1 text-[11px] text-cyan-300 hover:bg-cyan-500/20"
                  >
                    <MapPin className="h-3 w-3" aria-hidden="true" />
                    Locate
                  </button>
                </td>
              </tr>
            ))}
            {detections.length === 0 && (
              <tr>
                <td colSpan={9} className="py-6 text-center text-slate-300">
                  No detections captured yet. Start the Edge Pipeline Test
                  Harness or upload UAV imagery.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
