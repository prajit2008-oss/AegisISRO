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
    return { label: 'No River Sensor', tone: 'text-slate-600 bg-slate-100 border-slate-200' };
  }
  if (ratio >= 2.2) {
    return { label: `Flood Surge (${ratio}x avg)`, tone: 'text-red-700 bg-red-50 border-red-200' };
  }
  if (ratio >= 1.4) {
    return { label: `Elevated (${ratio}x avg)`, tone: 'text-amber-800 bg-amber-50 border-amber-200' };
  }
  return { label: `Normal Flow (${ratio}x avg)`, tone: 'text-emerald-700 bg-emerald-50 border-emerald-200' };
}

function getRainBadge(rainMm: number | null) {
  if (rainMm === null) {
    return { label: 'Pending', tone: 'text-slate-600 bg-slate-100 border-slate-200' };
  }
  if (rainMm >= 80) {
    return { label: 'Heavy Rain Alert', tone: 'text-red-700 bg-red-50 border-red-200' };
  }
  if (rainMm >= 25) {
    return { label: 'Moderate Rain', tone: 'text-amber-800 bg-amber-50 border-amber-200' };
  }
  return { label: 'Light / Dry', tone: 'text-emerald-700 bg-emerald-50 border-emerald-200' };
}

function getElevationBadge(elevM: number | null) {
  if (elevM === null) {
    return { label: 'Pending', tone: 'text-slate-600 bg-slate-100 border-slate-200' };
  }
  if (elevM <= 25) {
    return { label: 'Low Floodplain', tone: 'text-amber-800 bg-amber-50 border-amber-200' };
  }
  if (elevM >= 300) {
    return { label: 'Highland Slope', tone: 'text-sky-700 bg-sky-50 border-sky-200' };
  }
  return { label: 'Midland Basin', tone: 'text-slate-700 bg-slate-100 border-slate-200' };
}

/**
 * Light-mode 4-card situation strip translating live telemetry into crisp plain-English indicators.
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
      iconBg: 'bg-sky-50 text-sky-600',
      value:
        gisContext.hydrology.currentDischargeM3s !== null
          ? `${gisContext.hydrology.currentDischargeM3s} m³/s`
          : 'Unavailable',
      badge: hydro,
      subtitle: 'GloFAS v4 Hydrology',
    },
    {
      title: '7-Day Rainfall & Wind',
      Icon: Radar,
      iconBg: 'bg-indigo-50 text-indigo-600',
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
      iconBg: 'bg-emerald-50 text-emerald-600',
      value:
        gisContext.elevationM !== null ? `${gisContext.elevationM} m ASL` : 'N/A',
      badge: terrain,
      subtitle: 'Copernicus 90m DEM',
    },
    {
      title: 'Nearby Rescue Hubs',
      Icon: Hospital,
      iconBg: 'bg-emerald-50 text-emerald-600',
      value: `${gisContext.facilities.length} Mapped`,
      badge: {
        label: `${hospitalsCount} Medical • ${sheltersCount} Shelters`,
        tone: 'text-sky-700 bg-sky-50 border-sky-200',
      },
      subtitle: gisContext.facilitiesSource.includes('Snapshot')
        ? 'Verified Backup (8 km)'
        : 'OpenStreetMap (8 km)',
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map(({ title, Icon, iconBg, value, extra, badge, subtitle }) => (
        <div
          key={title}
          className="tactical-card flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-2xs"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
            <span>{title}</span>
            <span className={`rounded-lg p-1.5 ${iconBg}`}>
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
          </div>

          {loadingContext ? (
            <div className="my-2.5 h-6 w-28 animate-pulse rounded bg-slate-200" />
          ) : (
            <div className="my-1.5 flex items-baseline gap-2">
              <span className="font-mono text-xl font-bold tabular-nums text-slate-900">
                {value}
              </span>
              {extra && (
                <span className="text-xs text-slate-500 tabular-nums">{extra}</span>
              )}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            <span
              className={`severity-badge inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.tone}`}
            >
              {badge.label}
            </span>
            <span className="truncate text-[11px] text-slate-500">{subtitle}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
