import { NextRequest, NextResponse } from 'next/server';
import { TTLCache } from '@/lib/cache';
import {
  routePostBodySchema,
  routeQuerySchema,
} from '@/lib/security';
import {
  buildGeodesicRouteFallback,
  buildModeledFloodPolygon,
  doesRouteIntersectHazard,
} from '@/lib/spatialAnalysis';
import type { DisasterHazardType, RouteResult } from '@/types/aegis';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const routeCache = new TTLCache<RouteResult>(600_000, 200);

interface OsrmResponse {
  code?: string;
  routes?: Array<{
    distance?: number;
    duration?: number;
    geometry?: {
      type?: string;
      coordinates?: [number, number][];
    };
  }>;
}

async function computeRoute(
  fromLat: number,
  fromLon: number,
  toLat: number,
  toLon: number,
  hazardType?: DisasterHazardType
): Promise<{ route: RouteResult; cached: boolean }> {
  const cacheKey = `${fromLat.toFixed(4)},${fromLon.toFixed(4)}->${toLat.toFixed(4)},${toLon.toFixed(4)}`;
  const cached = routeCache.get(cacheKey);
  if (cached) {
    return { route: cached, cached: true };
  }

  const hazardPoly = buildModeledFloodPolygon(
    toLat,
    toLon,
    null,
    1.3,
    hazardType ?? 'Flood'
  );

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);

  try {
    const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${fromLon},${fromLat};${toLon},${toLat}?overview=full&geometries=geojson`;
    const res = await fetch(osrmUrl, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'AegisISRO-CommandCenter/1.0',
      },
      cache: 'no-store',
    });

    if (res.ok) {
      const data = (await res.json()) as OsrmResponse;
      const first = data.routes?.[0];
      const coords = first?.geometry?.coordinates;
      if (
        data.code === 'Ok' &&
        first &&
        Array.isArray(coords) &&
        coords.length >= 2
      ) {
        const result: RouteResult = {
          origin: { lat: fromLat, lon: fromLon },
          destination: { lat: toLat, lon: toLon },
          distanceKm: Number(((first.distance ?? 0) / 1000).toFixed(2)),
          etaMin: Math.max(1, Math.round((first.duration ?? 0) / 60)),
          geometry: {
            type: 'LineString',
            coordinates: coords,
          },
          provider: 'OSRM Public Router',
          intersectsFlood: doesRouteIntersectHazard(coords, hazardPoly),
        };
        routeCache.set(cacheKey, result);
        return { route: result, cached: false };
      }
    }
  } catch {
    // Fall back to Turf.js geodesic routing
  } finally {
    clearTimeout(timer);
  }

  const fallback = buildGeodesicRouteFallback(
    fromLat,
    fromLon,
    toLat,
    toLon,
    hazardType,
    hazardPoly
  );
  routeCache.set(cacheKey, fallback);
  return { route: fallback, cached: false };
}

function formatRouteResponse(route: RouteResult, cached: boolean) {
  return {
    geometry: route.geometry,
    distanceKm: route.distanceKm,
    durationMin: route.etaMin,
    routingSource:
      route.provider === 'OSRM Public Router'
        ? ('OSRM Live' as const)
        : ('Turf Geodesic Fallback' as const),
    route,
    cached,
  };
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = routePostBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid route origin/destination.', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { origin, destination, hazardType } = parsed.data;
  const { route, cached } = await computeRoute(
    origin.lat,
    origin.lon,
    destination.lat,
    destination.lon,
    hazardType
  );
  return NextResponse.json(formatRouteResponse(route, cached));
}

export async function GET(req: NextRequest) {
  const rawParams = Object.fromEntries(req.nextUrl.searchParams.entries());
  const parsed = routeQuerySchema.safeParse(rawParams);

  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid route coordinates.', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { fromLat, fromLon, toLat, toLon, hazardType } = parsed.data;
  const { route, cached } = await computeRoute(
    fromLat,
    fromLon,
    toLat,
    toLon,
    hazardType
  );
  return NextResponse.json(formatRouteResponse(route, cached));
}
