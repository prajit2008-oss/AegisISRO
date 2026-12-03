'use client';

import React from 'react';
import { Droplets, Hospital, Mountain, Radar } from 'lucide-react';
import type { VerifiedGISContext } from '@/types/aegis';

interface TelemetrySummaryGridProps {
  gisContext: VerifiedGISContext;
  loadingContext: boolean;
}

function getHydrologyBadge(ratio: number | null) {
  if (ratio === null) {
    return { label: 'No River Sensor', tone: 'text-slate-400 bg-slate-800 border-slate-700' };
  }
  if (ratio >= 2.2) {
    return { label: `Flood Surge (${ratio}x avg)`, tone: 'text-red-200 bg-red-500/15 border-red-500/40' };
  }
  if (ratio >= 1.4) {
    return { label: `Elevated (${ratio}x avg)`, tone: 'text-amber-200 bg-amber-500/15 border-amber-500/40' };
  }
  return { label: `Normal Flow (${ratio}x avg)`, tone: 'text-emerald-200 bg-emerald-500/15 border-emerald-500/40' };
}

function getRainBadge(rainMm: number | null) {
  if (rainMm === null) {
    return { label: 'Pending', tone: 'text-slate-400 bg-slate-800 border-slate-700' };
  }
  if (rainMm >= 80) {
    return { label: 'Heavy Rain Alert', tone: 'text-red-200 bg-red-500/15 border-red-500/40' };
  }
  if (rainMm >= 25) {
    return { label: 'Moderate Rain', tone: 'text-amber-200 bg-amber-500/15 border-amber-500/40' };
  }
  return { label: 'Light / Dry', tone: 'text-emerald-200 bg-emerald-500/15 border-emerald-500/40' };
}

function getElevationBadge(elevM: number | null) {
  if (elevM === null) {
    return { label: 'Pending', tone: 'text-slate-400 bg-slate-800 border-slate-700' };
  }
  if (elevM <= 25) {
    return { label: 'Low Floodplain', tone: 'text-amber-200 bg-amber-500/15 border-amber-500/40' };
  }
  if (elevM >= 300) {
    return { label: 'Highland Slope', tone: 'text-sky-200 bg-sky-500/15 border-sky-500/40' };
  }
  return { label: 'Midland Basin', tone: 'text-slate-200 bg-slate-800 border-slate-700' };
}

/**
 * Plain-English 4-card situation strip translating raw hydrology, rainfall,
 * elevation, and OSM hub counts into clear operational status indicators.
 */
export default function TelemetrySummaryGrid({
  gisContext,
  loadingContext,
}: TelemetrySummaryGridProps) {
  const hydro = getHydrologyBadge(gisContext.hydrology.dischargeRatio);
  const rain = getRainBadge(gisContext.weather.sevenDayRainMm);
  const terrain = getElevationBadge(gisContext.elevationM);

  const hospitalsCount = gisContext.facilities.filter(
    (f) => f.type === 'hospital' || f.type === 'clinic'
  ).length;
  const sheltersCount = gisContext.facilities.filter(
    (f) => f.type === 'shelter'
  ).length;

  const cards = [
    {
      title: 'River Water Flow',
      Icon: Droplets,
      iconColor: 'text-cyan-400',
      value:
        gisContext.hydrology.currentDischargeM3s !== null
          ? `${gisContext.hydrology.currentDischargeM3s} m³/s`
          : 'Unavailable',
      badge: hydro,
      subtitle: 'Open-Meteo GloFAS v4',
    },
    {
      title: '7-Day Rainfall & Wind',
      Icon: Radar,
      iconColor: 'text-sky-400',
      value:
        gisContext.weather.sevenDayRainMm !== null
          ? `${gisContext.weather.sevenDayRainMm} mm`
          : 'N/A',
      extra:
        gisContext.weather.windSpeedKmh !== null
          ? `${gisContext.weather.windSpeedKmh} km/h wind`
          : undefined,
      badge: rain,
      subtitle: 'Open-Meteo Weather',
    },
    {
      title: 'Terrain Height',
      Icon: Mountain,
      iconColor: 'text-emerald-400',
      value:
        gisContext.elevationM !== null ? `${gisContext.elevationM} m ASL` : 'N/A',
      badge: terrain,
      subtitle: '90m Copernicus DEM',
    },
    {
      title: 'Nearby Rescue Hubs',
      Icon: Hospital,
      iconColor: 'text-emerald-400',
      value: `${gisContext.facilities.length} Mapped`,
      badge: {
        label: `${hospitalsCount} Medical • ${sheltersCount} Shelters`,
        tone: 'text-cyan-200 bg-cyan-500/15 border-cyan-500/30',
      },
      subtitle: gisContext.facilitiesSource.includes('Snapshot')
        ? 'Verified OSM Backup (8 km)'
        : 'OpenStreetMap Live (8 km)',
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map(({ title, Icon, iconColor, value, extra, badge, subtitle }) => (
        <div
          key={title}
          className="tactical-card flex flex-col justify-between rounded-xl border border-slate-700/80 bg-slate-900/90 p-3.5"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-300">
            <span>{title}</span>
            <Icon className={`h-4 w-4 ${iconColor}`} aria-hidden="true" />
          </div>

          {loadingContext ? (
            <div className="my-2.5 h-6 w-28 animate-pulse rounded bg-slate-800" />
          ) : (
            <div className="my-1.5 flex items-baseline gap-2">
              <span className="font-mono text-xl font-bold tabular-nums text-slate-50">
                {value}
              </span>
              {extra && (
                <span className="text-xs text-slate-400 tabular-nums">{extra}</span>
              )}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            <span
              className={`severity-badge inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badge.tone}`}
            >
              {badge.label}
            </span>
            <span className="truncate text-[11px] text-slate-400">{subtitle}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
