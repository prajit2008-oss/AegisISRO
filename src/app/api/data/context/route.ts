import { NextRequest, NextResponse } from 'next/server';
import { TTLCache } from '@/lib/cache';
import { haversineDistanceMeters } from '@/lib/georeferencing';
import { SCENARIO_PRESETS } from '@/lib/presets';
import { coordinatesQuerySchema, sanitizeText } from '@/lib/security';
import { buildModeledFloodPolygon } from '@/lib/spatialAnalysis';
import { getVerifiedSnapshotFacilities } from '@/lib/verifiedSnapshots';
import type {
  DisasterHazardType,
  OSMFacility,
  VerifiedGISContext,
} from '@/types/aegis';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const contextCache = new TTLCache<VerifiedGISContext>(600_000, 100);

interface OverpassElement {
  id: number;
  type: 'node' | 'way' | 'relation';
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

async function fetchJsonWithTimeout<T>(
  url: string,
  init?: RequestInit,
  timeoutMs = 14_000
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      headers: {
        'User-Agent': 'AegisISRO-CommandCenter/1.0',
        ...(init?.headers ?? {}),
      },
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${url}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

function mapOsmAmenityType(amenity?: string): OSMFacility['type'] {
  if (amenity === 'hospital') return 'hospital';
  if (amenity === 'clinic' || amenity === 'doctors') return 'clinic';
  if (amenity === 'fire_station') return 'fire_station';
  if (amenity === 'police') return 'police';
  return 'shelter';
}

async function fetchOverpassFacilities(
  lat: number,
  lon: number
): Promise<{ facilities: OSMFacility[]; source: string }> {
  const query = `[out:json][timeout:8];
(
  node["amenity"~"^(hospital|clinic|fire_station|police|shelter|school)$"](around:8000,${lat},${lon});
  way["amenity"~"^(hospital|clinic|fire_station|police|shelter|school)$"](around:8000,${lat},${lon});
);
out center 25;`;

  const mirrors = [
    {
      name: 'OpenStreetMap Overpass (Primary)',
      url: 'https://overpass-api.de/api/interpreter',
    },
    {
      name: 'OpenStreetMap Overpass (Kumi Mirror)',
      url: 'https://overpass.kumi.systems/api/interpreter',
    },
  ];

  for (const mirror of mirrors) {
    try {
      const data = await fetchJsonWithTimeout<{ elements?: OverpassElement[] }>(
        mirror.url,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: `data=${encodeURIComponent(query)}`,
        },
        9_000
      );

      const facilities: OSMFacility[] = [];
      const seenNames = new Set<string>();

      for (const el of data.elements ?? []) {
        const elLat = el.lat ?? el.center?.lat;
        const elLon = el.lon ?? el.center?.lon;
        const rawName = el.tags?.name?.trim();
        if (elLat === undefined || elLon === undefined || !rawName) continue;
        if (seenNames.has(rawName)) continue;
        seenNames.add(rawName);

        facilities.push({
          id: `osm-${el.type}-${el.id}`,
          name: rawName,
          type: mapOsmAmenityType(el.tags?.amenity),
          lat: Number(elLat.toFixed(6)),
          lon: Number(elLon.toFixed(6)),
          distance_km: Number(
            (haversineDistanceMeters(lat, lon, elLat, elLon) / 1000).toFixed(2)
          ),
          source: mirror.name,
        });
      }

      if (facilities.length > 0) {
        return {
          facilities: facilities
            .sort((a, b) => a.distance_km - b.distance_km)
            .slice(0, 15),
          source: mirror.name,
        };
      }
    } catch {
      // Try next mirror or verified snapshot
    }
  }

  const snapshot = getVerifiedSnapshotFacilities(lat, lon);
  if (snapshot) {
    return {
      facilities: snapshot,
      source: 'Cached Verified OSM Snapshot (Overpass Busy)',
    };
  }

  return {
    facilities: [],
    source: 'Overpass Unavailable (No Local OSM Snapshot for Coordinates)',
  };
}

function isoDaysAgo(days: number): string {
  const d = new Date(Date.now() - days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

export async function GET(req: NextRequest) {
  const rawParams = Object.fromEntries(req.nextUrl.searchParams.entries());
  const parsed = coordinatesQuerySchema.safeParse(rawParams);

  if (!parsed.success) {
    return NextResponse.json(
      {
        error: 'Invalid coordinate or context parameters.',
        details: parsed.error.flatten(),
      },
      { status: 400 }
    );
  }

  const { lat, lon } = parsed.data;
  const presetKey = parsed.data.preset ?? parsed.data.scenarioId;
  const preset = presetKey
    ? SCENARIO_PRESETS.find((p) => p.id === presetKey)
    : undefined;

  const scenarioId = presetKey ?? `custom-${lat.toFixed(3)}-${lon.toFixed(3)}`;
  const hazardType: DisasterHazardType =
    parsed.data.hazardType ?? preset?.hazardType ?? 'Flood';
  const name = sanitizeText(
    parsed.data.name ?? preset?.name ?? `Live Sector (${lat.toFixed(4)}, ${lon.toFixed(4)})`,
    160
  );
  const preDate = parsed.data.preDate ?? preset?.preDate ?? isoDaysAgo(14);
  const postDate = parsed.data.postDate ?? preset?.postDate ?? isoDaysAgo(2);

  const cacheKey = `${scenarioId}:${lat.toFixed(4)}:${lon.toFixed(4)}:${hazardType}`;
  const cached = contextCache.get(cacheKey);
  if (cached) {
    return NextResponse.json({
      coordinates: cached.center,
      elevationM: cached.elevationM,
      hydrology: cached.hydrology,
      weather: cached.weather,
      facilities: cached.facilities,
      facilitiesSource: cached.facilitiesSource,
      sarDemFloodPolygon: cached.floodPolygon,
      fetchedAt: cached.fetchedAt,
      context: cached,
      cached: true,
    });
  }

  const [floodRes, weatherRes, elevRes, osmRes] = await Promise.allSettled([
    fetchJsonWithTimeout<{
      daily?: {
        river_discharge?: Array<number | null>;
        river_discharge_mean?: Array<number | null>;
        river_discharge_max?: Array<number | null>;
      };
    }>(
      `https://flood-api.open-meteo.com/v1/flood?latitude=${lat}&longitude=${lon}&daily=river_discharge,river_discharge_mean,river_discharge_max&past_days=14&forecast_days=7`
    ),
    fetchJsonWithTimeout<{
      current?: {
        temperature_2m?: number | null;
        precipitation?: number | null;
        wind_speed_10m?: number | null;
      };
      daily?: {
        precipitation_sum?: Array<number | null>;
      };
    }>(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,precipitation,rain,wind_speed_10m&daily=precipitation_sum&past_days=7`
    ),
    fetchJsonWithTimeout<{ elevation?: number[] }>(
      `https://api.open-meteo.com/v1/elevation?latitude=${lat}&longitude=${lon}`
    ),
    fetchOverpassFacilities(lat, lon),
  ]);

  let currentDischarge: number | null = null;
  let meanDischarge: number | null = null;
  let maxDischarge: number | null = null;
  let dischargeRatio: number | null = null;
  let hydrologySource = 'Hydrology Feed Temporarily Unavailable';

  if (floodRes.status === 'fulfilled' && floodRes.value.daily) {
    const rd = (floodRes.value.daily.river_discharge ?? []).filter(
      (v): v is number => typeof v === 'number'
    );
    const rdm = (floodRes.value.daily.river_discharge_mean ?? []).filter(
      (v): v is number => typeof v === 'number'
    );
    const rdMax = (floodRes.value.daily.river_discharge_max ?? []).filter(
      (v): v is number => typeof v === 'number'
    );

    if (rd.length > 0) {
      currentDischarge = Number((rd[rd.length - 1] ?? 0).toFixed(2));
      meanDischarge =
        rdm.length > 0
          ? Number(
              (rdm.reduce((a, b) => a + b, 0) / rdm.length).toFixed(2)
            )
          : null;
      maxDischarge =
        rdMax.length > 0 ? Number(Math.max(...rdMax).toFixed(2)) : null;
      dischargeRatio =
        meanDischarge && meanDischarge > 0
          ? Number((currentDischarge / meanDischarge).toFixed(2))
          : null;
      hydrologySource = 'Open-Meteo Global Flood API (GloFAS v4)';
    }
  }

  let temperatureC: number | null = null;
  let currentPrecipitationMm: number | null = null;
  let windSpeedKmh: number | null = null;
  let sevenDayRainMm: number | null = null;
  let weatherSource = 'Open-Meteo Weather (Unavailable)';

  if (weatherRes.status === 'fulfilled') {
    const curr = weatherRes.value.current;
    const dailyRain = (weatherRes.value.daily?.precipitation_sum ?? []).filter(
      (v): v is number => typeof v === 'number'
    );
    temperatureC = curr?.temperature_2m ?? null;
    currentPrecipitationMm = curr?.precipitation ?? null;
    windSpeedKmh = curr?.wind_speed_10m ?? null;
    sevenDayRainMm =
      dailyRain.length > 0
        ? Number(dailyRain.slice(0, 7).reduce((a, b) => a + b, 0).toFixed(1))
        : null;
    weatherSource = 'Open-Meteo Forecast & Precipitation API';
  }

  const elevationM =
    elevRes.status === 'fulfilled' &&
    Array.isArray(elevRes.value.elevation) &&
    typeof elevRes.value.elevation[0] === 'number'
      ? Number(elevRes.value.elevation[0].toFixed(1))
      : null;

  const elevationSource =
    elevationM !== null
      ? 'Open-Meteo 90m Copernicus DEM'
      : 'Open-Meteo 90m DEM (Unavailable)';

  const facilities =
    osmRes.status === 'fulfilled' ? osmRes.value.facilities : [];
  const facilitiesSource =
    osmRes.status === 'fulfilled'
      ? osmRes.value.source
      : 'OpenStreetMap Overpass (Unavailable)';

  const floodPolygon = buildModeledFloodPolygon(
    lat,
    lon,
    elevationM,
    dischargeRatio,
    hazardType
  );

  const sources = Array.from(
    new Set([
      hydrologySource,
      weatherSource,
      elevationSource,
      facilitiesSource,
      'NASA GIBS MODIS Terra WMTS',
    ])
  );

  const context: VerifiedGISContext = {
    scenarioId,
    name,
    hazardType,
    center: { lat, lon },
    preDate,
    postDate,
    elevationM,
    elevationSource,
    hydrology: {
      currentDischargeM3s: currentDischarge,
      meanDischargeM3s: meanDischarge,
      maxDischargeM3s: maxDischarge,
      dischargeRatio,
      source: hydrologySource,
    },
    weather: {
      temperatureC,
      currentPrecipitationMm,
      windSpeedKmh,
      sevenDayRainMm,
      source: weatherSource,
    },
    facilities,
    facilitiesSource,
    floodPolygon,
    populationDensityNote:
      preset?.populationDensityNote ??
      'Derived from OpenStreetMap critical facility density and local terrain context.',
    sources,
    fetchedAt: new Date().toISOString(),
  };

  contextCache.set(cacheKey, context);

  return NextResponse.json({
    coordinates: context.center,
    elevationM: context.elevationM,
    hydrology: context.hydrology,
    weather: context.weather,
    facilities: context.facilities,
    facilitiesSource: context.facilitiesSource,
    sarDemFloodPolygon: context.floodPolygon,
    fetchedAt: context.fetchedAt,
    context,
    cached: false,
  });
}
