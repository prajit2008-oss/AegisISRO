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
 * Clean EOC right-hand sidebar showing nearest emergency hubs, passable/blocked
 * road ETAs, and AI-prioritized rescue sectors without repetitive metadata noise.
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
      <div className="rounded-xl border border-slate-700/80 bg-slate-900/90 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-100">
            Emergency Hubs (8 km)
          </h2>
          <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-300">
            {isSnapshot ? 'Verified Snapshot' : 'OSM Live'}
          </span>
        </div>

        <ul className="max-h-[250px] space-y-2 overflow-y-auto pr-1 text-xs">
          {gisContext.facilities.map((fac) => (
            <li key={fac.id}>
              <button
                type="button"
                onClick={() => onFocusLocation(fac.lat, fac.lon, fac.name)}
                className="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/75 px-3 py-2 text-left transition hover:border-cyan-500/50 hover:bg-slate-800/70"
              >
                <div className="min-w-0">
                  <div className="truncate font-semibold text-slate-100">
                    {fac.name}
                  </div>
                  <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                    {fac.type.replace('_', ' ')}
                  </div>
                </div>
                <span className="shrink-0 font-mono tabular-nums text-emerald-300">
                  {fac.distance_km} km
                </span>
              </button>
            </li>
          ))}
          {gisContext.facilities.length === 0 && (
            <li className="py-4 text-center text-slate-400">
              No mapped hubs within 8 km of this coordinate.
            </li>
          )}
        </ul>
      </div>

      <div className="rounded-xl border border-slate-700/80 bg-slate-900/90 p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Compass className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-slate-100">
            Safest Access Routes
          </h2>
        </div>

        <ul className="space-y-2 text-xs">
          {routes.map((route, idx) => (
            <li
              key={idx}
              className="space-y-1.5 rounded-lg border border-slate-800 bg-slate-950/75 px-3 py-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-semibold text-slate-100">
                  {route.origin.name ?? 'Staging Hub'}
                </span>
                <span className="shrink-0 font-mono tabular-nums text-cyan-300">
                  {route.distanceKm} km &bull; {route.etaMin} min
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px]">
                <span
                  className={`rounded-full border px-2 py-0.5 font-medium ${
                    route.intersectsFlood
                      ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                      : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  }`}
                >
                  {route.intersectsFlood ? 'Crosses Flood Zone' : 'Clear Road'}
                </span>
                <span className="text-slate-400">
                  {route.provider.includes('OSRM') ? 'OSRM Road' : 'Geodesic'}
                </span>
              </div>
            </li>
          ))}
          {routes.length === 0 && (
            <li className="py-3 text-center text-slate-400">
              Calculating nearest facility access corridors...
            </li>
          )}
        </ul>
      </div>

      {priorityZones.length > 0 && (
        <div className="rounded-xl border border-slate-700/80 bg-slate-900/90 p-4 space-y-2.5">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-amber-400" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-100">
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
                  className="w-full rounded-lg border border-slate-800 bg-slate-950/75 px-3 py-2 text-left transition hover:border-amber-400/50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold text-amber-200">
                      {z.zone_id}: {z.label}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 font-mono tabular-nums text-cyan-300">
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
