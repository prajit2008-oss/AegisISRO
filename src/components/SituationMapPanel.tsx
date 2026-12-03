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
  const [selectedHubId, setSelectedHubId] = useState<string | null>(null);

  const weather = geospatial?.weather ?? telemetry.weather;
  const hydrology = geospatial?.hydrology ?? telemetry.hydrology;
  const hubs = geospatial?.prioritizedHubs ?? telemetry.hubs;
  const routes = geospatial?.routes ?? telemetry.routes;
  const impactRadiusM = geospatial?.impactRadiusM ?? 850;
  const hubsSource = geospatial?.hubsSource ?? telemetry.hubsSource;
  const routingSource = geospatial?.routingSource ?? telemetry.routingSource;

  const floodBadgeClass =
    hydrology.floodRiskBand === 'Severe'
      ? 'bg-rose-100 text-rose-800'
      : hydrology.floodRiskBand === 'Alert'
        ? 'bg-amber-100 text-amber-800'
        : hydrology.floodRiskBand === 'Watch'
          ? 'bg-sky-100 text-sky-800'
          : 'bg-slate-100 text-slate-700';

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
              {routingSource}
            </span>
            {isLoadingTelemetry && (
              <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                Syncing live telemetry...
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
          selectedHubId={selectedHubId}
          onRelocatePin={onRelocatePin}
        />

        {geospatial?.geospatialSummary && (
          <div className="border-t border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-600">
            <span className="font-semibold text-slate-800">Agent 2 Summary: </span>
            {geospatial.geospatialSummary}
          </div>
        )}
      </section>

      {/* Right: Weather + Hydrology DEM + Prioritized Hubs */}
      <aside className="space-y-4 lg:col-span-4">
        {/* Live Weather + 6h Trajectory */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-700">
                Atmosphere &amp; 6h Trajectory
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
                <div className="text-[10px] text-slate-500">Temp / Rain Now</div>
                <div className="text-xs font-bold text-slate-900">
                  {weather.temperatureC}°C · {weather.precipitationMm} mm
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
              <Droplets className="h-4 w-4 text-sky-600" />
              <div>
                <div className="text-[10px] text-slate-500">Next 6h / 24h Rain</div>
                <div className="text-xs font-bold text-slate-900">
                  +{weather.forecastRain6hMm} / {weather.precipitation24hMm} mm
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
              <Wind className="h-4 w-4 text-slate-600" />
              <div>
                <div className="text-[10px] text-slate-500">Wind (6h Peak)</div>
                <div className="text-xs font-bold text-slate-900">
                  {weather.windSpeedKmh} ({weather.forecastMaxWind6hKmh}) km/h
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
              <Cloud className="h-4 w-4 text-indigo-600" />
              <div>
                <div className="text-[10px] text-slate-500">ISRO Cloud Gate</div>
                <div className="text-xs font-bold text-slate-900">
                  {weather.cloudCoverPct}%
                </div>
              </div>
            </div>
          </div>

          {/* DEM Elevation & GloFAS Flood Discharge */}
          <div className="mt-2.5 grid grid-cols-2 gap-2 border-t border-slate-100 pt-2.5">
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
              <Mountain className="h-4 w-4 text-emerald-700" />
              <div>
                <div className="text-[10px] text-slate-500">Ground DEM</div>
                <div className="text-xs font-bold text-slate-900">
                  {hydrology.elevationM !== null ? `${hydrology.elevationM} m ASL` : 'N/A'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
              <Waves className="h-4 w-4 text-sky-700" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1 text-[10px] text-slate-500">
                  <span>GloFAS</span>
                  <span className={`rounded px-1 font-bold ${floodBadgeClass}`}>
                    {hydrology.floodRiskBand}
                  </span>
                </div>
                <div className="truncate text-xs font-bold text-slate-900">
                  {hydrology.riverDischargeM3s !== null
                    ? `${hydrology.riverDischargeM3s} m³/s (${hydrology.floodRatio ?? 1}x)`
                    : 'No river gauge'}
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
                Verified Staging Facilities
              </h2>
            </div>
            <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
              {hubsSource}
            </span>
          </div>

          <div className="mt-3 max-h-[245px] space-y-2 overflow-y-auto pr-1">
            {hubs.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                No mapped emergency facilities returned within 8 km of this pin.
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
                          {typeof hub.elevationDeltaM === 'number' && (
                            <span
                              className={`rounded px-1 text-[10px] font-medium ${
                                hub.elevationDeltaM >= 0
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-amber-50 text-amber-800'
                              }`}
                            >
                              {hub.elevationDeltaM >= 0 ? '+' : ''}
                              {hub.elevationDeltaM}m DEM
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
