import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  buildRouteLine,
  computeHaversineKm,
  estimateRoadEtaMin,
  isValidWgs84,
} from '@/lib/geoUtils';
import { getBaselineHubsForCoords } from '@/lib/presets';
import type {
  EmergencyHub,
  HubCategory,
  TelemetryResponse,
  WeatherTelemetry,
} from '@/types/aegis';

export const maxDuration = 30;
export const dynamic = 'force-dynamic';

const UPSTREAM_TIMEOUT_MS = 4_000;

const querySchema = z.object({
  lat: z.coerce.number().finite(),
  lon: z.coerce.number().finite(),
  zone: z.string().trim().max(140).optional(),
});

function decodeWmoCode(code?: number | null): string {
  if (code === undefined || code === null) return 'Partly Cloudy';
  if (code === 0) return 'Clear Sky';
  if (code <= 3) return 'Partly Cloudy';
  if (code <= 48) return 'Fog / Mist';
  if (code <= 57) return 'Drizzle';
  if (code <= 67) return 'Rain';
  if (code <= 77) return 'Snow / Sleet';
  if (code <= 82) return 'Heavy Rain Showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Cloudy';
}

function mapOsmCategory(amenity?: string): HubCategory {
  if (amenity === 'hospital' || amenity === 'clinic' || amenity === 'doctors') {
    return 'hospital';
  }
  if (amenity === 'fire_station') return 'fire_station';
  if (amenity === 'police') return 'police';
  return 'shelter';
}

async function fetchWithStrictTimeout(
  url: string,
  init?: RequestInit
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      cache: 'no-store',
      headers: {
        'User-Agent': 'AegisResponse-DEOC/2.0',
        ...(init?.headers ?? {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchLiveWeather(lat: number, lon: number): Promise<WeatherTelemetry> {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,precipitation,wind_speed_10m,weather_code`;
    const res = await fetchWithStrictTimeout(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as {
      current?: {
        temperature_2m?: number;
        precipitation?: number;
        wind_speed_10m?: number;
        weather_code?: number;
      };
    };
    const curr = data.current;
    if (!curr) throw new Error('Missing current block');

    return {
      temperatureC: Number((curr.temperature_2m ?? 28.5).toFixed(1)),
      precipitationMm: Number((curr.precipitation ?? 0).toFixed(1)),
      windSpeedKmh: Number((curr.wind_speed_10m ?? 11.0).toFixed(1)),
      condition: decodeWmoCode(curr.weather_code),
      source: 'Open-Meteo Live',
      updatedAt: new Date().toISOString(),
    };
  } catch {
    return {
      temperatureC: 28.4,
      precipitationMm: 0.0,
      windSpeedKmh: 12.0,
      condition: 'Nominal Regional Weather',
      source: 'Baseline Weather Fallback',
      updatedAt: new Date().toISOString(),
    };
  }
}

interface OverpassElement {
  id: number;
  type: 'node' | 'way';
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

async function fetchNearbyHubs(lat: number, lon: number) {
  const ql = `[out:json][timeout:4];(node["amenity"~"^(hospital|clinic|fire_station|police|shelter|school)$"](around:8000,${lat},${lon});way["amenity"~"^(hospital|clinic|fire_station|police|shelter|school)$"](around:8000,${lat},${lon}););out center 25;`;

  try {
    const res = await fetchWithStrictTimeout(
      'https://overpass-api.de/api/interpreter',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `data=${encodeURIComponent(ql)}`,
      }
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload = (await res.json()) as { elements?: OverpassElement[] };

    const seen = new Set<string>();
    const hubs: EmergencyHub[] = [];

    for (const el of payload.elements ?? []) {
      const hLat = el.lat ?? el.center?.lat;
      const hLon = el.lon ?? el.center?.lon;
      const name = el.tags?.name?.trim();
      if (hLat === undefined || hLon === undefined || !name) continue;
      if (seen.has(name)) continue;
      seen.add(name);

      const straightKm = computeHaversineKm(lat, lon, hLat, hLon);
      const { roadKm, etaMin } = estimateRoadEtaMin(straightKm);
      hubs.push({
        id: `osm-${el.type}-${el.id}`,
        name,
        category: mapOsmCategory(el.tags?.amenity),
        lat: Number(hLat.toFixed(6)),
        lon: Number(hLon.toFixed(6)),
        distanceKm: roadKm,
        etaMin,
        source: 'OpenStreetMap Live',
      });
    }

    if (hubs.length > 0) {
      const sorted = hubs.sort((a, b) => a.distanceKm - b.distanceKm).slice(0, 12);
      const routes = sorted
        .slice(0, 4)
        .map((hub) => buildRouteLine(hub, { lat, lon }));
      return {
        hubs: sorted,
        routes,
        hubsSource: 'OpenStreetMap Live (8 km)',
      };
    }
  } catch {
    // Fall through smoothly to verified baseline
  }

  const baseline = getBaselineHubsForCoords({ lat, lon });
  if (baseline) {
    return {
      hubs: baseline.hubs,
      routes: baseline.routes,
      hubsSource: 'Verified Baseline Directory',
    };
  }

  return {
    hubs: [] as EmergencyHub[],
    routes: [],
    hubsSource: 'No mapped hubs within 8 km',
  };
}

/**
 * Fast 4s-bounded server proxy returning synchronized weather, emergency hubs, and routes.
 */
export async function GET(req: NextRequest) {
  const raw = Object.fromEntries(req.nextUrl.searchParams.entries());
  const parsed = querySchema.safeParse(raw);
  if (!parsed.success || !isValidWgs84(parsed.data.lat, parsed.data.lon)) {
    return NextResponse.json(
      { error: 'Valid lat [-90..90] and lon [-180..180] are required.' },
      { status: 400 }
    );
  }

  const { lat, lon } = parsed.data;
  const zoneName =
    parsed.data.zone || `Incident Pin (${lat.toFixed(4)}, ${lon.toFixed(4)})`;

  const [weather, hubData] = await Promise.all([
    fetchLiveWeather(lat, lon),
    fetchNearbyHubs(lat, lon),
  ]);

  const body: TelemetryResponse = {
    zoneName,
    center: { lat, lon },
    weather,
    hubs: hubData.hubs,
    hubsSource: hubData.hubsSource,
    routes: hubData.routes,
  };

  return NextResponse.json(body);
}
