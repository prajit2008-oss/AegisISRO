import {
  buildRouteLine,
  computeHaversineKm,
  estimateRoadEtaMin,
  prioritizeHubsForHazard,
} from '@/lib/geoUtils';
import { getBaselineHubsForCoords } from '@/lib/presets';
import type {
  EmergencyHub,
  HazardType,
  HubCategory,
  TelemetryResponse,
  WeatherTelemetry,
} from '@/lib/types';

const UPSTREAM_TIMEOUT_MS = 4_000;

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
        'User-Agent': 'AegisISRO-v2/2.0',
        ...(init?.headers ?? {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchLiveWeather(
  lat: number,
  lon: number
): Promise<WeatherTelemetry> {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,precipitation,wind_speed_10m,cloud_cover,weather_code`;
    const res = await fetchWithStrictTimeout(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as {
      current?: {
        temperature_2m?: number;
        precipitation?: number;
        wind_speed_10m?: number;
        cloud_cover?: number;
        weather_code?: number;
      };
    };
    const c = data.current;
    if (!c) throw new Error('Missing current block');

    return {
      temperatureC: Number((c.temperature_2m ?? 28.5).toFixed(1)),
      precipitationMm: Number((c.precipitation ?? 0).toFixed(1)),
      windSpeedKmh: Number((c.wind_speed_10m ?? 12.0).toFixed(1)),
      cloudCoverPct: Math.min(
        100,
        Math.max(0, Math.round(c.cloud_cover ?? 35))
      ),
      condition: decodeWmoCode(c.weather_code),
      source: 'Open-Meteo Live',
      updatedAt: new Date().toISOString(),
    };
  } catch {
    return {
      temperatureC: 28.5,
      precipitationMm: 0.0,
      windSpeedKmh: 12.5,
      cloudCoverPct: 48,
      condition: 'Seasonal Baseline',
      source: 'Regional Climate Baseline',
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

export async function fetchPrioritizedHubs(
  lat: number,
  lon: number,
  hazard: HazardType = 'Flood'
) {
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
    const rawHubs: EmergencyHub[] = [];

    for (const el of payload.elements ?? []) {
      const hLat = el.lat ?? el.center?.lat;
      const hLon = el.lon ?? el.center?.lon;
      const name = el.tags?.name?.trim();
      if (hLat === undefined || hLon === undefined || !name) continue;
      if (seen.has(name)) continue;
      seen.add(name);

      const straightKm = computeHaversineKm(lat, lon, hLat, hLon);
      const { roadKm, etaMin } = estimateRoadEtaMin(straightKm);
      rawHubs.push({
        id: `osm-${el.type}-${el.id}`,
        name,
        category: mapOsmCategory(el.tags?.amenity),
        lat: Number(hLat.toFixed(6)),
        lon: Number(hLon.toFixed(6)),
        distanceKm: roadKm,
        etaMin,
        relevanceScore: 50,
        source: 'OpenStreetMap Live',
      });
    }

    if (rawHubs.length > 0) {
      const ranked = prioritizeHubsForHazard(rawHubs, hazard).slice(0, 12);
      const routes = ranked
        .slice(0, 4)
        .map((h) => buildRouteLine(h, { lat, lon }));
      return {
        hubs: ranked,
        routes,
        hubsSource: 'OpenStreetMap Live (8 km)',
      };
    }
  } catch {
    // Fall through cleanly to verified baseline
  }

  const baseline = getBaselineHubsForCoords({ lat, lon }, hazard);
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

/** Fetches complete synchronized weather + hazard-prioritized hubs + routes in parallel. */
export async function fetchSynchronizedTelemetry(params: {
  lat: number;
  lon: number;
  zoneName: string;
  hazard: HazardType;
}): Promise<TelemetryResponse> {
  const { lat, lon, zoneName, hazard } = params;
  const [weather, hubData] = await Promise.all([
    fetchLiveWeather(lat, lon),
    fetchPrioritizedHubs(lat, lon, hazard),
  ]);

  return {
    zoneName,
    center: { lat, lon },
    weather,
    hubs: hubData.hubs,
    hubsSource: hubData.hubsSource,
    routes: hubData.routes,
  };
}
