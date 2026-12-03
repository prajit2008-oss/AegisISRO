'use client';

import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import { CloudRain, Compass, Thermometer, Wind } from 'lucide-react';
import type {
  Coordinates,
  EmergencyHub,
  TelemetryResponse,
} from '@/types/aegis';

const LeafletMapCanvas = dynamic(
  () => import('@/components/LeafletMapCanvas'),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[520px] items-center justify-center rounded-xl border border-slate-200 bg-white text-xs text-slate-500">
        Loading Interactive Map...
      </div>
    ),
  }
);

interface SituationMapTabProps {
  telemetry: TelemetryResponse;
  isVisible: boolean;
  onRelocateIncident: (coords: Coordinates) => void;
}

/**
 * Tab 1: Spatial Common Operating Picture displaying the interactive click-to-relocate
 * map, live local weather conditions, and nearest verified emergency hubs with ETAs.
 */
export default function SituationMapTab({
  telemetry,
  isVisible,
  onRelocateIncident,
}: SituationMapTabProps) {
  const [focusedHub, setFocusedHub] = useState<EmergencyHub | null>(null);

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      <div className="lg:col-span-8">
        <LeafletMapCanvas
          center={telemetry.center}
          zoneName={telemetry.zoneName}
          hubs={telemetry.hubs}
          routes={telemetry.routes}
          focusedHub={focusedHub}
          isVisible={isVisible}
          onRelocateIncident={onRelocateIncident}
        />
      </div>

      <aside className="space-y-4 lg:col-span-4">
        {/* Live Weather Conditions Card */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              Live Field Weather
            </h2>
            <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
              {telemetry.weather.source}
            </span>
          </div>

          <div className="rounded-lg border border-sky-100 bg-sky-50/70 px-3 py-2 text-xs font-semibold text-sky-900">
            Condition: {telemetry.weather.condition}
          </div>

          <div className="grid grid-cols-3 gap-2.5 text-center">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
              <Thermometer
                className="mx-auto h-4 w-4 text-amber-600"
                aria-hidden="true"
              />
              <div className="mt-1 font-mono text-sm font-bold tabular-nums text-slate-900">
                {telemetry.weather.temperatureC}&deg;C
              </div>
              <div className="text-[10px] text-slate-500">Temp</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
              <CloudRain
                className="mx-auto h-4 w-4 text-sky-600"
                aria-hidden="true"
              />
              <div className="mt-1 font-mono text-sm font-bold tabular-nums text-slate-900">
                {telemetry.weather.precipitationMm} mm
              </div>
              <div className="text-[10px] text-slate-500">Rain</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
              <Wind
                className="mx-auto h-4 w-4 text-emerald-600"
                aria-hidden="true"
              />
              <div className="mt-1 font-mono text-sm font-bold tabular-nums text-slate-900">
                {telemetry.weather.windSpeedKmh} km/h
              </div>
              <div className="text-[10px] text-slate-500">Wind</div>
            </div>
          </div>
        </section>

        {/* Nearby Emergency Hubs List */}
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Compass className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-900">
                Nearby Emergency Hubs ({telemetry.hubs.length})
              </h2>
            </div>
            <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600">
              {telemetry.hubsSource}
            </span>
          </div>

          <ul className="max-h-[370px] space-y-2 overflow-y-auto pr-1 text-xs">
            {telemetry.hubs.map((hub) => (
              <li key={hub.id}>
                <button
                  type="button"
                  onClick={() => setFocusedHub({ ...hub })}
                  className="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-left transition hover:border-sky-400 hover:bg-sky-50/60"
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-slate-900">
                      {hub.name}
                    </div>
                    <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-sky-700">
                      {hub.category.replace('_', ' ')}
                    </div>
                  </div>
                  <div className="shrink-0 text-right font-mono tabular-nums">
                    <div className="font-bold text-slate-900">
                      {hub.distanceKm} km
                    </div>
                    <div className="text-[11px] font-semibold text-emerald-700">
                      ETA {hub.etaMin} min
                    </div>
                  </div>
                </button>
              </li>
            ))}
            {telemetry.hubs.length === 0 && (
              <li className="rounded-lg border border-dashed border-slate-300 bg-slate-50 py-6 text-center text-slate-500">
                No emergency hubs mapped within 8 km of this pin. Try clicking closer to an urban center or selecting Chennai / Wayanad preset.
              </li>
            )}
          </ul>
        </section>
      </aside>
    </div>
  );
}
