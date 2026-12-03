'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import {
  Building2,
  Cloud,
  Droplets,
  Flame,
  Home,
  MapPin,
  Shield,
  Thermometer,
  Wind,
} from 'lucide-react';
import type {
  Coordinates,
  GeospatialAgentOutput,
  HazardType,
  HubCategory,
  TelemetryResponse,
} from '@/lib/types';

const LeafletInnerMap = dynamic(() => import('@/components/LeafletInnerMap'), {
  ssr: false,
  loading: () => (
    <div className="flex h-[430px] items-center justify-center bg-slate-100 text-xs font-medium text-slate-500">
      Initializing interactive Leaflet situation map...
    </div>
  ),
});

interface SituationMapPanelProps {
  center: Coordinates;
  hazard: HazardType;
  telemetry: TelemetryResponse;
  geospatial: GeospatialAgentOutput | null;
  isLoadingTelemetry: boolean;
  onRelocatePin: (coords: Coordinates) => void;
}

function HubIcon({ category }: { category: HubCategory }) {
  if (category === 'hospital') {
    return <Building2 className="h-4 w-4 text-rose-600" />;
  }
  if (category === 'fire_station') {
    return <Flame className="h-4 w-4 text-amber-600" />;
  }
  if (category === 'police') {
    return <Shield className="h-4 w-4 text-indigo-600" />;
  }
  return <Home className="h-4 w-4 text-emerald-600" />;
}

export function SituationMapPanel({
  center,
  hazard,
  telemetry,
  geospatial,
  isLoadingTelemetry,
  onRelocatePin,
}: SituationMapPanelProps) {
  const [basemap, setBasemap] = useState<'street' | 'satellite'>('street');

  const weather = geospatial?.weather ?? telemetry.weather;
  const hubs = geospatial?.prioritizedHubs ?? telemetry.hubs;
  const routes = geospatial?.routes ?? telemetry.routes;
  const impactRadiusM = geospatial?.impactRadiusM ?? 850;
  const hubsSource = geospatial?.hubsSource ?? telemetry.hubsSource;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Left: Interactive Map */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-sky-600" />
            <span className="text-xs font-semibold text-slate-800">
              {telemetry.zoneName}
            </span>
            {isLoadingTelemetry && (
              <span className="rounded bg-sky-100 px-2 py-0.5 text-[10px] font-medium text-sky-700">
                Updating telemetry...
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden text-[11px] text-slate-500 sm:inline">
              Click map to relocate pin
            </span>
            <div className="flex rounded-md border border-slate-200 bg-white p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setBasemap('street')}
                className={`rounded px-2 py-0.5 font-medium ${
                  basemap === 'street'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600'
                }`}
              >
                Street
              </button>
              <button
                type="button"
                onClick={() => setBasemap('satellite')}
                className={`rounded px-2 py-0.5 font-medium ${
                  basemap === 'satellite'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600'
                }`}
              >
                Satellite
              </button>
            </div>
          </div>
        </div>

        <LeafletInnerMap
          center={center}
          hubs={hubs}
          routes={routes}
          impactRadiusM={impactRadiusM}
          basemap={basemap}
          onRelocatePin={onRelocatePin}
        />

        {geospatial?.geospatialSummary && (
          <div className="border-t border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-600">
            <span className="font-semibold text-slate-800">Agent 2 Summary: </span>
            {geospatial.geospatialSummary}
          </div>
        )}
      </section>

      {/* Right: Live Weather & Prioritized Hubs */}
      <aside className="space-y-4 lg:col-span-4">
        {/* Live Weather */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-700">
                Live Weather &amp; Cloud Gate
              </span>
              <h2 className="text-sm font-bold text-slate-900">
                {weather.condition}
              </h2>
            </div>
            <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
              {weather.source}
            </span>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
              <Thermometer className="h-4 w-4 text-amber-600" />
              <div>
                <div className="text-[10px] text-slate-500">Temperature</div>
                <div className="text-xs font-bold text-slate-900">
                  {weather.temperatureC}°C
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
              <Droplets className="h-4 w-4 text-sky-600" />
              <div>
                <div className="text-[10px] text-slate-500">Precipitation</div>
                <div className="text-xs font-bold text-slate-900">
                  {weather.precipitationMm} mm
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
              <Wind className="h-4 w-4 text-slate-600" />
              <div>
                <div className="text-[10px] text-slate-500">Wind 10m</div>
                <div className="text-xs font-bold text-slate-900">
                  {weather.windSpeedKmh} km/h
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
              <Cloud className="h-4 w-4 text-indigo-600" />
              <div>
                <div className="text-[10px] text-slate-500">Cloud Cover</div>
                <div className="text-xs font-bold text-slate-900">
                  {weather.cloudCoverPct}%
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Emergency Hubs */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-700">
                Hazard-Ranked Hubs ({hazard})
              </span>
              <h2 className="text-sm font-bold text-slate-900">
                Nearest Verified Facilities
              </h2>
            </div>
            <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
              {hubsSource}
            </span>
          </div>

          <div className="mt-3 max-h-[260px] space-y-2 overflow-y-auto pr-1">
            {hubs.map((hub) => (
              <div
                key={hub.id}
                className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/60 p-2.5"
              >
                <div className="flex items-start gap-2">
                  <div className="mt-0.5">
                    <HubIcon category={hub.category} />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-900">
                      {hub.name}
                    </div>
                    <div className="text-[11px] capitalize text-slate-500">
                      {hub.category.replace('_', ' ')} · Score {hub.relevanceScore}
                    </div>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="text-xs font-bold text-slate-800">
                    {hub.distanceKm.toFixed(1)} km
                  </div>
                  <div className="text-[11px] text-sky-700">~{hub.etaMin} min</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}
