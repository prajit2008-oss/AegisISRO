'use client';

import React from 'react';
import { Compass, MapPin, Shield } from 'lucide-react';
import type {
  PriorityZone,
  RouteResult,
  VerifiedGISContext,
} from '@/types/aegis';

interface FacilityRouteSidebarProps {
  gisContext: VerifiedGISContext;
  routes: RouteResult[];
  priorityZones: PriorityZone[];
  onFocusLocation: (lat: number, lon: number, label: string) => void;
}

/**
 * Clean light-mode right sidebar showing nearby hospitals/shelters, passable road ETAs,
 * and AI-ranked priority rescue sectors.
 */
export default function FacilityRouteSidebar({
  gisContext,
  routes,
  priorityZones,
  onFocusLocation,
}: FacilityRouteSidebarProps) {
  const isSnapshot = gisContext.facilitiesSource.includes('Snapshot');

  return (
    <aside className="space-y-4 lg:col-span-4">
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">
            Emergency Hubs (8 km)
          </h2>
          <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-600">
            {isSnapshot ? 'Verified Backup' : 'OSM Live'}
          </span>
        </div>

        <ul className="max-h-[250px] space-y-2 overflow-y-auto pr-1 text-xs">
          {gisContext.facilities.map((fac) => (
            <li key={fac.id}>
              <button
                type="button"
                onClick={() => onFocusLocation(fac.lat, fac.lon, fac.name)}
                className="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-left transition hover:border-sky-400 hover:bg-sky-50/50"
              >
                <div className="min-w-0">
                  <div className="truncate font-semibold text-slate-900">
                    {fac.name}
                  </div>
                  <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-sky-700">
                    {fac.type.replace('_', ' ')}
                  </div>
                </div>
                <span className="shrink-0 font-mono font-semibold tabular-nums text-emerald-700">
                  {fac.distance_km} km
                </span>
              </button>
            </li>
          ))}
          {gisContext.facilities.length === 0 && (
            <li className="py-4 text-center text-slate-500">
              No mapped hubs within 8 km of this coordinate.
            </li>
          )}
        </ul>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
        <div className="flex items-center gap-2">
          <Compass className="h-4 w-4 text-emerald-600" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-slate-900">
            Safest Access Routes
          </h2>
        </div>

        <ul className="space-y-2 text-xs">
          {routes.map((route, idx) => (
            <li
              key={idx}
              className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-semibold text-slate-900">
                  {route.origin.name ?? 'Staging Hub'}
                </span>
                <span className="shrink-0 font-mono font-semibold tabular-nums text-sky-700">
                  {route.distanceKm} km &bull; {route.etaMin} min
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px]">
                <span
                  className={`rounded-full border px-2 py-0.5 font-medium ${
                    route.intersectsFlood
                      ? 'border-amber-200 bg-amber-50 text-amber-800'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  }`}
                >
                  {route.intersectsFlood ? 'Crosses Flood Zone' : 'Clear Road'}
                </span>
                <span className="text-slate-500">
                  {route.provider.includes('OSRM') ? 'OSRM Road' : 'Geodesic'}
                </span>
              </div>
            </li>
          ))}
          {routes.length === 0 && (
            <li className="py-3 text-center text-slate-500">
              Calculating nearest facility access corridors...
            </li>
          )}
        </ul>
      </div>

      {priorityZones.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs space-y-2.5">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-amber-600" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-900">
              AI Priority Rescue Zones
            </h2>
          </div>
          <ul className="space-y-2 text-xs">
            {priorityZones.map((z) => (
              <li key={z.zone_id}>
                <button
                  type="button"
                  onClick={() =>
                    onFocusLocation(z.lat, z.lon, `${z.zone_id}: ${z.label}`)
                  }
                  className="w-full rounded-lg border border-slate-200 bg-amber-50/40 px-3 py-2 text-left transition hover:border-amber-400 hover:bg-amber-50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold text-slate-900">
                      {z.zone_id}: {z.label}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 font-mono font-semibold tabular-nums text-sky-700">
                      <MapPin className="h-3 w-3" aria-hidden="true" />
                      {z.composite_score}/100
                    </span>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </aside>
  );
}
