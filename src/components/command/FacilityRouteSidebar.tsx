'use client';

import React from 'react';
import { Compass, MapPin, Shield, Users } from 'lucide-react';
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
 * Right-hand Command Map sidebar listing population exposure context,
 * verified OSM critical facilities, OSRM access routes, and triage zones.
 */
export default function FacilityRouteSidebar({
  gisContext,
  routes,
  priorityZones,
  onFocusLocation,
}: FacilityRouteSidebarProps) {
  return (
    <aside className="space-y-4 lg:col-span-4">
      <div className="rounded-xl border border-slate-700 bg-slate-900/90 p-4 space-y-2">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-cyan-400" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-slate-100">
            Population &amp; Settlement Exposure
          </h2>
        </div>
        <p className="text-xs text-slate-300">
          {gisContext.populationDensityNote}
        </p>
      </div>

      <div className="rounded-xl border border-slate-700 bg-slate-900/90 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-100">
            Verified OSM Facilities (8 km)
          </h2>
          <span className="text-[11px] text-slate-300">Click to locate</span>
        </div>
        <ul className="max-h-60 space-y-2 overflow-y-auto pr-1 text-xs">
          {gisContext.facilities.map((fac) => (
            <li key={fac.id}>
              <button
                type="button"
                onClick={() => onFocusLocation(fac.lat, fac.lon, fac.name)}
                className="flex w-full items-start justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/75 p-2.5 text-left hover:border-cyan-500/50 hover:bg-slate-800/70"
              >
                <div>
                  <div className="font-semibold text-slate-100">
                    {fac.name}
                  </div>
                  <div className="mt-0.5 text-[11px] uppercase tracking-wide text-cyan-300">
                    {fac.type.replace('_', ' ')} &bull;{' '}
                    <span className="normal-case text-slate-300">
                      {fac.source}
                    </span>
                  </div>
                </div>
                <span className="shrink-0 font-mono text-emerald-300">
                  {fac.distance_km} km
                </span>
              </button>
            </li>
          ))}
          {gisContext.facilities.length === 0 && (
            <li className="py-3 text-center text-slate-300">
              No OSM facilities found in 8 km radius for this coordinate.
            </li>
          )}
        </ul>
      </div>

      <div className="rounded-xl border border-slate-700 bg-slate-900/90 p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Compass className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-slate-100">
            Emergency Access Routes
          </h2>
        </div>
        <ul className="space-y-2 text-xs">
          {routes.map((route, idx) => (
            <li
              key={idx}
              className="space-y-1 rounded-lg border border-slate-800 bg-slate-950/75 p-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-semibold text-slate-100">
                  {route.origin.name ?? 'Staging Hub'}
                </span>
                <span className="shrink-0 font-mono text-cyan-300">
                  {route.distanceKm} km &bull; {route.etaMin}m
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px]">
                <span
                  className={
                    route.intersectsFlood ? 'text-amber-300' : 'text-emerald-300'
                  }
                >
                  {route.intersectsFlood
                    ? 'Intersects Hazard Extent'
                    : 'Clear Corridor'}
                </span>
                <span className="text-slate-300">{route.provider}</span>
              </div>
            </li>
          ))}
          {routes.length === 0 && (
            <li className="py-2 text-center text-slate-300">
              Awaiting facility routing...
            </li>
          )}
        </ul>
      </div>

      {priorityZones.length > 0 && (
        <div className="rounded-xl border border-slate-700 bg-slate-900/90 p-4 space-y-2">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-amber-400" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-100">
              Top Triage Priority Zones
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
                  className="w-full rounded-lg border border-slate-800 bg-slate-950/75 p-2.5 text-left hover:border-amber-400/50"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-amber-200">
                      {z.zone_id}: {z.label}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-cyan-300">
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
