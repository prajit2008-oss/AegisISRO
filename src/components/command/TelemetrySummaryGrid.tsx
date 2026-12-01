'use client';

import React from 'react';
import { Droplets, Hospital, Mountain, Radar } from 'lucide-react';
import type { VerifiedGISContext } from '@/types/aegis';

interface TelemetrySummaryGridProps {
  gisContext: VerifiedGISContext;
  loadingContext: boolean;
}

/**
 * 4-card live hydrological, weather, DEM terrain, and OSM facility summary strip.
 */
export default function TelemetrySummaryGrid({
  gisContext,
  loadingContext,
}: TelemetrySummaryGridProps) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div className="tactical-card rounded-xl border border-slate-700 bg-slate-900/90 p-3.5">
        <div className="flex items-center justify-between text-xs text-slate-300">
          <span>GloFAS v4 River Discharge</span>
          <Droplets className="h-4 w-4 text-cyan-400" aria-hidden="true" />
        </div>
        {loadingContext ? (
          <div className="mt-2 h-6 w-28 animate-pulse rounded bg-slate-800" />
        ) : (
          <div className="mt-1 text-lg font-bold font-mono text-slate-100">
            {gisContext.hydrology.currentDischargeM3s !== null
              ? `${gisContext.hydrology.currentDischargeM3s} m³/s`
              : 'Unavailable'}
            {gisContext.hydrology.dischargeRatio !== null && (
              <span className="ml-2 text-xs text-amber-300">
                ({gisContext.hydrology.dischargeRatio}x mean)
              </span>
            )}
          </div>
        )}
        <div className="mt-1 text-[11px] text-slate-300">
          {gisContext.hydrology.currentDischargeM3s === null
            ? 'Hydrology Feed Temporarily Unavailable'
            : gisContext.hydrology.source}
        </div>
      </div>

      <div className="tactical-card rounded-xl border border-slate-700 bg-slate-900/90 p-3.5">
        <div className="flex items-center justify-between text-xs text-slate-300">
          <span>7-Day Rainfall &amp; Wind</span>
          <Radar className="h-4 w-4 text-sky-400" aria-hidden="true" />
        </div>
        {loadingContext ? (
          <div className="mt-2 h-6 w-28 animate-pulse rounded bg-slate-800" />
        ) : (
          <div className="mt-1 text-lg font-bold font-mono text-slate-100">
            {gisContext.weather.sevenDayRainMm !== null
              ? `${gisContext.weather.sevenDayRainMm} mm`
              : 'N/A'}
            <span className="ml-2 text-xs text-slate-300">
              {gisContext.weather.windSpeedKmh !== null
                ? `${gisContext.weather.windSpeedKmh} km/h`
                : ''}
            </span>
          </div>
        )}
        <div className="mt-1 text-[11px] text-slate-300">
          {gisContext.weather.source}
        </div>
      </div>

      <div className="tactical-card rounded-xl border border-slate-700 bg-slate-900/90 p-3.5">
        <div className="flex items-center justify-between text-xs text-slate-300">
          <span>90m Copernicus DEM</span>
          <Mountain className="h-4 w-4 text-emerald-400" aria-hidden="true" />
        </div>
        {loadingContext ? (
          <div className="mt-2 h-6 w-24 animate-pulse rounded bg-slate-800" />
        ) : (
          <div className="mt-1 text-lg font-bold font-mono text-slate-100">
            {gisContext.elevationM !== null
              ? `${gisContext.elevationM} m ASL`
              : 'N/A'}
          </div>
        )}
        <div className="mt-1 text-[11px] text-slate-300">
          {gisContext.elevationSource}
        </div>
      </div>

      <div className="tactical-card rounded-xl border border-slate-700 bg-slate-900/90 p-3.5">
        <div className="flex items-center justify-between text-xs text-slate-300">
          <span>OSM Critical Facilities</span>
          <Hospital className="h-4 w-4 text-emerald-400" aria-hidden="true" />
        </div>
        {loadingContext ? (
          <div className="mt-2 h-6 w-24 animate-pulse rounded bg-slate-800" />
        ) : (
          <div className="mt-1 text-lg font-bold font-mono text-slate-100">
            {gisContext.facilities.length} Mapped
          </div>
        )}
        <div className="mt-1 truncate text-[11px] text-slate-300">
          {gisContext.facilitiesSource}
        </div>
      </div>
    </div>
  );
}
