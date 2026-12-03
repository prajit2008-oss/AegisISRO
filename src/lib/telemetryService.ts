import {
  applyWeatherSpeedFactor,
  buildRouteLine,
  computeHaversineKm,
  estimateRoadEtaMin,
  isValidWgs84,
  prioritizeHubsForHazard,
} from '@/lib/geoUtils';
import { getBaselineHubsForCoords } from '@/lib/presets';
import type {
  Coordinates,
  EmergencyHub,
  GeocodeResult,
  HazardType,
  HubCategory,
  HydrologyTelemetry,
  LiveDisasterEvent,
  RouteLine,
  RoutingSource,
  TelemetryResponse,
  WeatherTelemetry,
} from '@/lib/types';

const UPSTREAM_TIMEOUT_MS = 3_200;
const OSRM_TIMEOUT_MS = 2_400;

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
  timeoutMs = UPSTREAM_TIMEOUT_MS,
  init?: RequestInit
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      cache: 'no-store',
      headers: {
        'User-Agent': 'AegisISRO-v2-DEOC/2.1 (contact@aegis-isro.local)',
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
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,precipitation,wind_speed_10m,cloud_cover,weather_code&hourly=precipitation,wind_speed_10m&forecast_days=1&past_days=1&timezone=GMT`;
    const res = await fetchWithStrictTimeout(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as {
      current?: {
        time?: string;
        temperature_2m?: number;
        precipitation?: number;
        wind_speed_10m?: number;
        cloud_cover?: number;
        weather_code?: number;
      };
      hourly?: {
        time?: string[];
        precipitation?: number[];
        wind_speed_10m?: number[];
      };
    };
    const c = data.current;
    if (!c) throw new Error('Missing current block');

    const times = data.hourly?.time ?? [];
    const rains = data.hourly?.precipitation ?? [];
    const winds = data.hourly?.wind_speed_10m ?? [];
    const curPrefix = c.time ? c.time.slice(0, 13) : '';
    const nowIdx = curPrefix
      ? times.findIndex((t) => t.startsWith(curPrefix))
      : -1;
    const pivot = nowIdx >= 0 ? nowIdx : Math.max(0, times.length - 6);

    const next6Rain = rains
      .slice(pivot, pivot + 6)
      .reduce((acc, v) => acc + (Number.isFinite(v) ? v : 0), 0);
    const next6MaxWind = winds
      .slice(pivot, pivot + 6)
      .reduce((mx, v) => (Number.isFinite(v) && v > mx ? v : mx), c.wind_speed_10m ?? 0);
    const past24Rain = rains
      .slice(Math.max(0, pivot - 24), pivot + 1)
      .reduce((acc, v) => acc + (Number.isFinite(v) ? v : 0), 0);

    return {
      temperatureC: Number((c.temperature_2m ?? 28.5).toFixed(1)),
      precipitationMm: Number((c.precipitation ?? 0).toFixed(1)),
      windSpeedKmh: Number((c.wind_speed_10m ?? 12.0).toFixed(1)),
      cloudCoverPct: Math.min(
        100,
        Math.max(0, Math.round(c.cloud_cover ?? 35))
      ),
      forecastRain6hMm: Number(next6Rain.toFixed(1)),
      forecastMaxWind6hKmh: Number(next6MaxWind.toFixed(1)),
      precipitation24hMm: Number(past24Rain.toFixed(1)),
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
      forecastRain6hMm: 0,
      forecastMaxWind6hKmh: 14.0,
      precipitation24hMm: 0,
      condition: 'Seasonal Baseline',
      source: 'Regional Climate Baseline',
      updatedAt: new Date().toISOString(),
    };
  }
}

async function fetchElevations(
  points: Coordinates[]
): Promise<(number | null)[]> {
  if (points.length === 0) return [];
  try {
    const lats = points.map((p) => p.lat.toFixed(5)).join(',');
    const lons = points.map((p) => p.lon.toFixed(5)).join(',');
    const res = await fetchWithStrictTimeout(
      `https://api.open-meteo.com/v1/elevation?latitude=${lats}&longitude=${lons}`,
      2_600
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { elevation?: number[] };
    const list = data.elevation ?? [];
    return points.map((_, idx) => {
      const val = list[idx];
      return typeof val === 'number' && Number.isFinite(val)
        ? Math.round(val)
        : null;
    });
  } catch {
    return points.map(() => null);
  }
}

async function fetchLiveRiverDischarge(
  lat: number,
  lon: number
): Promise<Omit<HydrologyTelemetry, 'elevationM'>> {
  try {
    const url = `https://flood-api.open-meteo.com/v1/flood?latitude=${lat}&longitude=${lon}&daily=river_discharge&past_days=30&forecast_days=1`;
    const res = await fetchWithStrictTimeout(url, 2_800);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as {
      daily?: { river_discharge?: (number | null)[] };
    };
    const values = (data.daily?.river_discharge ?? []).filter(
      (v): v is number => typeof v === 'number' && Number.isFinite(v)
    );
    if (values.length === 0) {
      return {
        riverDischargeM3s: null,
        riverMedianM3s: null,
        floodRatio: null,
        floodRiskBand: 'Unavailable',
        source: 'GloFAS (No river gauge cell)',
      };
    }

    const latest = Number(values[values.length - 1]!.toFixed(2));
    const sorted = [...values].sort((a, b) => a - b);
    const median = Number(
      Math.max(0.1, sorted[Math.floor(sorted.length / 2)]!).toFixed(2)
    );
    const ratio = Number((latest / median).toFixed(2));
    const band: HydrologyTelemetry['floodRiskBand'] =
      ratio >= 3.0 && latest >= 5
        ? 'Severe'
        : ratio >= 2.0 && latest >= 3
          ? 'Alert'
          : ratio >= 1.35 && latest >= 2
            ? 'Watch'
            : 'Normal';

    return {
      riverDischargeM3s: latest,
      riverMedianM3s: median,
      floodRatio: ratio,
      floodRiskBand: band,
      source: 'Open-Meteo GloFAS v4',
    };
  } catch {
    return {
      riverDischargeM3s: null,
      riverMedianM3s: null,
      floodRatio: null,
      floodRiskBand: 'Unavailable',
      source: 'Hydrology Feed Offline',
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

async function fetchOsrmRoute(
  hub: EmergencyHub,
  incident: Coordinates,
  precipitationMm: number,
  hazard: HazardType
): Promise<RouteLine | null> {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${hub.lon},${hub.lat};${incident.lon},${incident.lat}?overview=simplified&geometries=geojson`;
    const res = await fetchWithStrictTimeout(url, OSRM_TIMEOUT_MS);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      code?: string;
      routes?: {
        distance?: number;
        duration?: number;
        geometry?: { coordinates?: [number, number][] };
      }[];
    };
    const r = data.routes?.[0];
    const coords = r?.geometry?.coordinates;
    if (!r || !coords || coords.length < 2) return null;

    const straightKm =
      hub.straightKm ??
      computeHaversineKm(hub.lat, hub.lon, incident.lat, incident.lon);
    const roadKm = Number(Math.max(0.1, (r.distance ?? 0) / 1000).toFixed(2));
    const baseMin = Math.max(2, Math.round((r.duration ?? 120) / 60));
    const etaMin = applyWeatherSpeedFactor(baseMin, precipitationMm, hazard);

    return {
      hubId: hub.id,
      hubName: hub.name,
      hubCategory: hub.category,
      straightKm,
      roadKm,
      etaMin,
      routingSource: 'OSRM Live Road Network',
      coordinates: coords.map(([lng, lt]) => [lt, lng]),
    };
  } catch {
    return null;
  }
}

export async function fetchPrioritizedHubs(
  lat: number,
  lon: number,
  hazard: HazardType = 'Flood',
  precipitationMm = 0
): Promise<{
  hubs: EmergencyHub[];
  routes: RouteLine[];
  hubsSource: string;
  routingSource: RoutingSource | 'Mixed (OSRM + Corridor)';
  incidentElevationM: number | null;
}> {
  const ql = `[out:json][timeout:4];(node["amenity"~"^(hospital|clinic|fire_station|police|shelter|school)$"](around:8000,${lat},${lon});way["amenity"~"^(hospital|clinic|fire_station|police|shelter|school)$"](around:8000,${lat},${lon}););out center 25;`;

  let rawHubs: EmergencyHub[] = [];
  let hubsSource = 'Verified Baseline Directory';

  try {
    const res = await fetchWithStrictTimeout(
      'https://overpass-api.de/api/interpreter',
      UPSTREAM_TIMEOUT_MS,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `data=${encodeURIComponent(ql)}`,
      }
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload = (await res.json()) as { elements?: OverpassElement[] };

    const seen = new Set<string>();
    for (const el of payload.elements ?? []) {
      const hLat = el.lat ?? el.center?.lat;
      const hLon = el.lon ?? el.center?.lon;
      const name = el.tags?.name?.trim();
      if (hLat === undefined || hLon === undefined || !name) continue;
      if (seen.has(name)) continue;
      seen.add(name);

      const category = mapOsmCategory(el.tags?.amenity);
      const straightKm = computeHaversineKm(lat, lon, hLat, hLon);
      const { roadKm, etaMin } = estimateRoadEtaMin(straightKm);
      const phone = el.tags?.['contact:phone'] || el.tags?.phone;
      const emergencyServices =
        el.tags?.emergency === 'yes' ||
        category === 'hospital' ||
        category === 'fire_station';

      rawHubs.push({
        id: `osm-${el.type}-${el.id}`,
        name,
        category,
        lat: Number(hLat.toFixed(6)),
        lon: Number(hLon.toFixed(6)),
        straightKm,
        distanceKm: roadKm,
        etaMin: applyWeatherSpeedFactor(etaMin, precipitationMm, hazard),
        relevanceScore: 50,
        source: 'OpenStreetMap Live',
        routingSource: 'Estimated Corridor',
        phone,
        emergencyServices,
      });
    }

    if (rawHubs.length > 0) {
      hubsSource = 'OpenStreetMap Live (8 km)';
    }
  } catch {
    // Fall through cleanly to verified baseline
  }

  if (rawHubs.length === 0) {
    const baseline = getBaselineHubsForCoords({ lat, lon }, hazard);
    if (baseline) {
      rawHubs = baseline.hubs;
      hubsSource = 'Verified Baseline Directory';
    } else {
      return {
        hubs: [],
        routes: [],
        hubsSource: 'No mapped facilities within 8 km',
        routingSource: 'Estimated Corridor',
        incidentElevationM: null,
      };
    }
  }

  // Enrich top 8 hubs + incident pin with real DEM elevations
  const candidateSlice = prioritizeHubsForHazard(rawHubs, hazard).slice(0, 10);
  const elevPoints: Coordinates[] = [
    { lat, lon },
    ...candidateSlice.map((h) => ({ lat: h.lat, lon: h.lon })),
  ];
  const elevations = await fetchElevations(elevPoints);
  const incidentElevationM = elevations[0] ?? null;

  const elevatedHubs = candidateSlice.map((hub, idx) => {
    const hubElev = elevations[idx + 1] ?? null;
    const delta =
      hubElev !== null && incidentElevationM !== null
        ? hubElev - incidentElevationM
        : null;
    return {
      ...hub,
      elevationM: hubElev,
      elevationDeltaM: delta,
    };
  });

  const ranked = prioritizeHubsForHazard(elevatedHubs, hazard);

  // Fetch real turn-by-turn OSRM road driving routes for the top 4 prioritized hubs
  const topFour = ranked.slice(0, 4);
  const osrmResults = await Promise.all(
    topFour.map((hub) =>
      fetchOsrmRoute(hub, { lat, lon }, precipitationMm, hazard)
    )
  );

  let osrmCount = 0;
  const routes: RouteLine[] = topFour.map((hub, idx) => {
    const osrm = osrmResults[idx];
    if (osrm) {
      osrmCount += 1;
      hub.distanceKm = osrm.roadKm;
      hub.etaMin = osrm.etaMin;
      hub.routingSource = 'OSRM Live Road Network';
      return osrm;
    }
    const fallbackRoute = buildRouteLine(hub, { lat, lon });
    fallbackRoute.etaMin = applyWeatherSpeedFactor(
      fallbackRoute.etaMin,
      precipitationMm,
      hazard
    );
    hub.etaMin = fallbackRoute.etaMin;
    hub.routingSource = 'Estimated Corridor';
    return fallbackRoute;
  });

  const routingSource: TelemetryResponse['routingSource'] =
    osrmCount === topFour.length && topFour.length > 0
      ? 'OSRM Live Road Network'
      : osrmCount > 0
        ? 'Mixed (OSRM + Corridor)'
        : 'Estimated Corridor';

  return {
    hubs: ranked,
    routes,
    hubsSource,
    routingSource,
    incidentElevationM,
  };
}

/** Fetches complete synchronized weather, GloFAS hydrology, DEM elevation, and OSRM-routed hubs. */
export async function fetchSynchronizedTelemetry(params: {
  lat: number;
  lon: number;
  zoneName: string;
  hazard: HazardType;
}): Promise<TelemetryResponse> {
  const { lat, lon, zoneName, hazard } = params;
  const [weather, river] = await Promise.all([
    fetchLiveWeather(lat, lon),
    fetchLiveRiverDischarge(lat, lon),
  ]);

  const hubData = await fetchPrioritizedHubs(
    lat,
    lon,
    hazard,
    weather.precipitationMm
  );

  const hydrology: HydrologyTelemetry = {
    elevationM: hubData.incidentElevationM,
    riverDischargeM3s: river.riverDischargeM3s,
    riverMedianM3s: river.riverMedianM3s,
    floodRatio: river.floodRatio,
    floodRiskBand: river.floodRiskBand,
    source: river.source,
  };

  return {
    zoneName,
    center: { lat, lon },
    weather,
    hydrology,
    hubs: hubData.hubs,
    hubsSource: hubData.hubsSource,
    routingSource: hubData.routingSource,
    routes: hubData.routes,
  };
}

/** Resolves a free-text district/city search OR "lat, lon" pair via OSM Nominatim. */
export async function geocodeLocationQuery(
  query: string
): Promise<GeocodeResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const coordMatch = trimmed.match(
    /^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/
  );
  if (coordMatch) {
    const lat = Number(coordMatch[1]);
    const lon = Number(coordMatch[2]);
    if (isValidWgs84(lat, lon)) {
      return [
        {
          label: `WGS84 Coordinate (${lat.toFixed(4)}°N, ${lon.toFixed(4)}°E)`,
          lat,
          lon,
          source: 'Direct Coordinate Input',
        },
      ];
    }
  }

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=${encodeURIComponent(trimmed)}`;
    const res = await fetchWithStrictTimeout(url, 3_000);
    if (!res.ok) return [];
    const items = (await res.json()) as {
      display_name?: string;
      lat?: string;
      lon?: string;
      type?: string;
    }[];
    const results: GeocodeResult[] = [];
    for (const item of items) {
      const lat = Number(item.lat);
      const lon = Number(item.lon);
      if (!item.display_name || !isValidWgs84(lat, lon)) continue;
      results.push({
        label: item.display_name,
        lat: Number(lat.toFixed(5)),
        lon: Number(lon.toFixed(5)),
        region: item.type,
        source: 'OpenStreetMap Nominatim',
      });
    }
    return results;
  } catch {
    return [];
  }
}

function mapEonetCategory(title: string): Exclude<HazardType, 'None'> {
  const lower = title.toLowerCase();
  if (lower.includes('wildfire') || lower.includes('fire')) return 'Wildfire';
  if (lower.includes('flood')) return 'Flood';
  if (lower.includes('landslide')) return 'Landslide';
  if (lower.includes('cyclone') || lower.includes('storm') || lower.includes('hurricane')) {
    return 'Cyclone';
  }
  if (lower.includes('earthquake')) return 'Earthquake';
  return 'Cyclone';
}

/** Fetches live ongoing disaster events worldwide from NASA EONET v3. */
export async function fetchLiveEonetEvents(): Promise<LiveDisasterEvent[]> {
  try {
    const res = await fetchWithStrictTimeout(
      'https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=18',
      3_000
    );
    if (!res.ok) return [];
    const payload = (await res.json()) as {
      events?: {
        id?: string;
        title?: string;
        categories?: { title?: string }[];
        geometry?: { date?: string; coordinates?: number[] }[];
      }[];
    };

    const events: LiveDisasterEvent[] = [];
    for (const ev of payload.events ?? []) {
      const geo = ev.geometry?.[ev.geometry.length - 1];
      const coords = geo?.coordinates;
      if (!ev.id || !ev.title || !coords || coords.length < 2) continue;
      const lon = Number(coords[0]);
      const lat = Number(coords[1]);
      if (!isValidWgs84(lat, lon)) continue;
      const category = ev.categories?.[0]?.title ?? 'Hazard Event';
      events.push({
        id: ev.id,
        title: ev.title,
        category,
        hazardType: mapEonetCategory(`${category} ${ev.title}`),
        lat: Number(lat.toFixed(4)),
        lon: Number(lon.toFixed(4)),
        updatedAt: geo?.date ?? new Date().toISOString(),
        source: 'NASA EONET Live',
      });
    }
    return events;
  } catch {
    return [];
  }
}
