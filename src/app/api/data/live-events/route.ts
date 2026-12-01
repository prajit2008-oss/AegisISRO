import { NextResponse } from 'next/server';
import { TTLCache } from '@/lib/cache';
import type { DisasterHazardType, LiveDisasterEvent } from '@/types/aegis';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

interface LiveEventsPayload {
  fetchedAt: string;
  eonetEvents: LiveDisasterEvent[];
  usgsEarthquakes: LiveDisasterEvent[];
  events: LiveDisasterEvent[];
  sources: string[];
}

const liveEventsCache = new TTLCache<LiveEventsPayload>(600_000, 10);

interface EonetEvent {
  id?: string;
  title?: string;
  link?: string;
  categories?: Array<{ id?: string; title?: string }>;
  geometry?: Array<{
    date?: string;
    type?: string;
    coordinates?: unknown;
  }>;
}

interface UsgsFeature {
  id?: string;
  properties?: {
    mag?: number | null;
    place?: string | null;
    time?: number | null;
    url?: string | null;
    title?: string | null;
  };
  geometry?: {
    coordinates?: [number, number, number?];
  };
}

function mapEonetCategory(catId?: string, catTitle?: string): DisasterHazardType {
  const combined = `${catId ?? ''} ${catTitle ?? ''}`.toLowerCase();
  if (combined.includes('flood')) return 'Flood';
  if (combined.includes('landslide')) return 'Landslide';
  if (combined.includes('wildfire') || combined.includes('fire')) return 'Wildfire';
  if (combined.includes('storm') || combined.includes('cyclone')) return 'Storm';
  if (combined.includes('quake')) return 'Earthquake';
  return 'Storm';
}

function extractPointCoords(coords: unknown): [number, number] | null {
  if (!Array.isArray(coords) || coords.length < 2) return null;
  if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
    return [coords[0], coords[1]];
  }
  if (Array.isArray(coords[0]) && Array.isArray(coords[0][0])) {
    const first = coords[0][0];
    if (typeof first[0] === 'number' && typeof first[1] === 'number') {
      return [first[0], first[1]];
    }
  }
  return null;
}

async function fetchWithTimeout(url: string, timeoutMs = 10_000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'AegisISRO-CommandCenter/1.0',
      },
      cache: 'no-store',
    });
  } finally {
    clearTimeout(timer);
  }
}

function parseEonetEvents(rawEvents: EonetEvent[] | undefined): LiveDisasterEvent[] {
  const results: LiveDisasterEvent[] = [];
  for (const ev of rawEvents ?? []) {
    const latestGeom = ev.geometry?.[ev.geometry.length - 1];
    const pt = extractPointCoords(latestGeom?.coordinates);
    if (!pt || !ev.id || !ev.title) continue;
    const [lon, lat] = pt;
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) continue;

    results.push({
      id: `eonet-${ev.id}`,
      title: ev.title,
      category: mapEonetCategory(
        ev.categories?.[0]?.id,
        ev.categories?.[0]?.title
      ),
      lat: Number(lat.toFixed(5)),
      lon: Number(lon.toFixed(5)),
      date: latestGeom?.date ?? new Date().toISOString(),
      sourceName: 'NASA EONET v3',
      sourceUrl:
        ev.link ?? `https://eonet.gsfc.nasa.gov/api/v3/events/${ev.id}`,
    });
  }
  return results;
}

function parseUsgsEarthquakes(
  rawFeatures: UsgsFeature[] | undefined
): LiveDisasterEvent[] {
  const results: LiveDisasterEvent[] = [];
  const quakes = (rawFeatures ?? [])
    .filter((f) => (f.properties?.mag ?? 0) >= 4.5)
    .slice(0, 12);

  for (const q of quakes) {
    const coords = q.geometry?.coordinates;
    if (!coords || coords.length < 2 || !q.id) continue;
    const [lon, lat, depthKm = 10] = coords;
    const mag = q.properties?.mag ?? 4.5;
    results.push({
      id: `usgs-${q.id}`,
      title:
        q.properties?.title ??
        `M${mag.toFixed(1)} Earthquake — ${q.properties?.place ?? 'Verified USGS Event'}`,
      category: 'Earthquake',
      lat: Number(lat.toFixed(5)),
      lon: Number(lon.toFixed(5)),
      date: q.properties?.time
        ? new Date(q.properties.time).toISOString()
        : new Date().toISOString(),
      sourceName: 'USGS Earthquake Feed',
      sourceUrl:
        q.properties?.url ??
        `https://earthquake.usgs.gov/earthquakes/eventpage/${q.id}`,
      magnitude: Number(mag.toFixed(1)),
      depthKm: Number((depthKm ?? 10).toFixed(1)),
    });
  }
  return results;
}

/**
 * Aggregates active NASA EONET v3 events and USGS M>=4.5 earthquakes with 10-minute caching.
 */
export async function GET() {
  const cached = liveEventsCache.get('global-live-events');
  if (cached) {
    return NextResponse.json({ ...cached, cached: true });
  }

  const [eonetRes, usgsRes] = await Promise.allSettled([
    fetchWithTimeout(
      'https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=25'
    ).then((r) => (r.ok ? (r.json() as Promise<{ events?: EonetEvent[] }>) : null)),
    fetchWithTimeout(
      'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_week.geojson'
    ).then((r) => (r.ok ? (r.json() as Promise<{ features?: UsgsFeature[] }>) : null)),
  ]);

  const eonetEvents =
    eonetRes.status === 'fulfilled' && eonetRes.value?.events
      ? parseEonetEvents(eonetRes.value.events)
      : [];
  const usgsEarthquakes =
    usgsRes.status === 'fulfilled' && usgsRes.value?.features
      ? parseUsgsEarthquakes(usgsRes.value.features)
      : [];

  const sources: string[] = [];
  if (eonetRes.status === 'fulfilled' && eonetRes.value?.events) {
    sources.push('NASA EONET v3');
  }
  if (usgsRes.status === 'fulfilled' && usgsRes.value?.features) {
    sources.push('USGS Earthquake GeoJSON');
  }

  const events = [...eonetEvents, ...usgsEarthquakes];
  const payload: LiveEventsPayload = {
    fetchedAt: new Date().toISOString(),
    eonetEvents,
    usgsEarthquakes,
    events,
    sources,
  };

  if (events.length > 0) {
    liveEventsCache.set('global-live-events', payload);
  }

  return NextResponse.json({ ...payload, cached: false });
}
