import type { Coordinates, EmergencyHub, RouteLine } from '@/types/aegis';

const EARTH_RADIUS_KM = 6371.0088;
const DEFAULT_ROAD_DETOUR_FACTOR = 1.35;
const AVERAGE_DISASTER_SPEED_KMH = 30;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Computes great-circle Haversine distance in kilometers between two WGS-84 points.
 */
export function computeHaversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((EARTH_RADIUS_KM * c).toFixed(2));
}

/**
 * Converts straight-line distance into estimated disaster-corridor road distance
 * (`1.35x` road winding factor) and travel ETA at 30 km/h operational speed.
 */
export function estimateRoadEtaMin(
  straightKm: number,
  roadFactor = DEFAULT_ROAD_DETOUR_FACTOR,
  speedKmh = AVERAGE_DISASTER_SPEED_KMH
): { roadKm: number; etaMin: number } {
  const roadKm = Number(Math.max(0.2, straightKm * roadFactor).toFixed(2));
  const etaMin = Math.max(2, Math.round((roadKm / speedKmh) * 60));
  return { roadKm, etaMin };
}

/**
 * Builds a deterministic GeoJSON/Leaflet route polyline connecting an emergency hub
 * to the target incident location with consistent midpoint curvature and exact metrics.
 */
export function buildRouteLine(
  hub: EmergencyHub,
  incident: Coordinates
): RouteLine {
  const straightKm = computeHaversineKm(
    hub.lat,
    hub.lon,
    incident.lat,
    incident.lon
  );
  const { roadKm, etaMin } = estimateRoadEtaMin(straightKm);

  const midLat = Number(
    ((hub.lat + incident.lat) / 2 + (hub.lon - incident.lon) * 0.04).toFixed(6)
  );
  const midLon = Number(
    ((hub.lon + incident.lon) / 2 - (hub.lat - incident.lat) * 0.04).toFixed(6)
  );

  return {
    hubId: hub.id,
    hubName: hub.name,
    hubCategory: hub.category,
    straightKm,
    roadKm,
    etaMin,
    coordinates: [
      [hub.lat, hub.lon],
      [midLat, midLon],
      [incident.lat, incident.lon],
    ],
  };
}

/** Validates finite WGS-84 coordinates within [-90, 90] and [-180, 180]. */
export function isValidWgs84(lat: number, lon: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}
