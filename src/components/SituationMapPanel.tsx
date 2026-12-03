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
  Mountain,
  Phone,
  Route,
  Shield,
  Thermometer,
  Waves,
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
    <div className="flex h-[460px] items-center justify-center bg-slate-100 text-xs font-medium text-slate-500">
      Loading interactive map...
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

function formatRiverStatus(band: TelemetryResponse['hydrology']['floodRiskBand']): {
  label: string;
  badgeClass: string;
} {
  if (band === 'Severe') {
    return { label: 'High Flood Risk', badgeClass: 'bg-rose-100 text-rose-800' };
  }
  if (band === 'Alert') {
    return { label: 'Rising Fast', badgeClass: 'bg-amber-100 text-amber-800' };
  }
  if (band === 'Watch') {
    return { label: 'Slightly High', badgeClass: 'bg-sky-100 text-sky-800' };
  }
  if (band === 'Normal') {
    return { label: 'Normal', badgeClass: 'bg-emerald-100 text-emerald-800' };
  }
  return { label: 'No River Nearby', badgeClass: 'bg-slate-100 text-slate-700' };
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
  const [selectedHubId, setSelectedHubId] = useState<string | null>(null);

  const weather = geospatial?.weather ?? telemetry.weather;
  const hydrology = geospatial?.hydrology ?? telemetry.hydrology;
  const hubs = geospatial?.prioritizedHubs ?? telemetry.hubs;
  const routes = geospatial?.routes ?? telemetry.routes;
  const impactRadiusM = geospatial?.impactRadiusM ?? 850;
  const routingSource = geospatial?.routingSource ?? telemetry.routingSource;
  const roadLabel = routingSource.includes('OSRM')
    ? 'Real Driving Roads'
    : 'Estimated Road Paths';

  const riverInfo = formatRiverStatus(hydrology.floodRiskBand);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Left: Interactive Map */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <MapPin className="h-4 w-4 text-sky-600" />
            <span className="text-xs font-semibold text-slate-800">
              {telemetry.zoneName}
            </span>
            <span className="inline-flex items-center gap-1 rounded bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
              <Route className="h-3 w-3" />
              {roadLabel}
            </span>
            {isLoadingTelemetry && (
              <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                Updating map...
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden text-[11px] text-slate-500 sm:inline">
              Click map to move pin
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
                Map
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
          selectedHubId={selectedHubId}
          onRelocatePin={onRelocatePin}
        />

        {geospatial?.geospatialSummary && (
          <div className="border-t border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-600">
            {geospatial.geospatialSummary}
          </div>
        )}
      </section>

      {/* Right: Simple Weather & Rescue Hubs */}
      <aside className="space-y-4 lg:col-span-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-700">
              Local Weather &amp; Flood Check
            </span>
            <h2 className="text-sm font-bold text-slate-900">
              {weather.condition}
            </h2>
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
                <div className="text-[10px] text-slate-500">Rain (Next 6h)</div>
                <div className="text-xs font-bold text-slate-900">
                  {weather.precipitationMm} mm (+{weather.forecastRain6hMm})
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
              <Wind className="h-4 w-4 text-slate-600" />
              <div>
                <div className="text-[10px] text-slate-500">Wind Speed</div>
                <div className="text-xs font-bold text-slate-900">
                  {weather.windSpeedKmh} km/h
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
              <Cloud className="h-4 w-4 text-indigo-600" />
              <div>
                <div className="text-[10px] text-slate-500">Sky Clouds</div>
                <div className="text-xs font-bold text-slate-900">
                  {weather.cloudCoverPct}% cloudy
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
              <Mountain className="h-4 w-4 text-emerald-700" />
              <div>
                <div className="text-[10px] text-slate-500">Ground Height</div>
                <div className="text-xs font-bold text-slate-900">
                  {hydrology.elevationM !== null ? `${hydrology.elevationM} m` : 'N/A'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
              <Waves className="h-4 w-4 text-sky-700" />
              <div>
                <div className="text-[10px] text-slate-500">River Level</div>
                <span
                  className={`inline-block rounded px-1.5 py-0.5 text-[11px] font-bold ${riverInfo.badgeClass}`}
                >
                  {riverInfo.label}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Nearest Hubs */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-700">
              Best Match for {hazard}
            </span>
            <h2 className="text-sm font-bold text-slate-900">
              Nearest Rescue Centers
            </h2>
          </div>

          <div className="mt-3 max-h-[250px] space-y-2 overflow-y-auto pr-1">
            {hubs.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                No mapped hospitals or stations found within 8 km of this pin.
              </p>
            ) : (
              hubs.map((hub) => {
                const isSelected = hub.id === selectedHubId;
                return (
                  <button
                    key={hub.id}
                    type="button"
                    onClick={() => setSelectedHubId(hub.id)}
                    className={`flex w-full items-start justify-between gap-2 rounded-lg border p-2.5 text-left transition ${
                      isSelected
                        ? 'border-sky-500 bg-sky-50/70'
                        : 'border-slate-200 bg-slate-50/60 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <div className="mt-0.5">
                        <HubIcon category={hub.category} />
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-slate-900">
                          {hub.name}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                          <span className="capitalize">
                            {hub.category.replace('_', ' ')}
                          </span>
                          {typeof hub.elevationDeltaM === 'number' &&
                            hub.elevationDeltaM >= 2 && (
                              <span className="rounded bg-emerald-50 px-1 text-[10px] font-medium text-emerald-700">
                                Higher safe ground
                              </span>
                            )}
                          {hub.phone && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] text-slate-600">
                              <Phone className="h-2.5 w-2.5" />
                              {hub.phone}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-xs font-bold text-slate-800">
                        {hub.distanceKm.toFixed(1)} km
                      </div>
                      <div className="text-[11px] text-sky-700">
                        ~{hub.etaMin} min
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
