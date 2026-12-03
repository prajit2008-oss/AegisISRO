import type {
  Coordinates,
  EmergencyHub,
  HazardType,
  HubCategory,
  RouteLine,
} from '@/lib/types';

const EARTH_RADIUS_KM = 6371.0088;
const ROAD_DETOUR_FACTOR = 1.35;
const AVERAGE_RESPONSE_SPEED_KMH = 30;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** Computes great-circle Haversine distance in km between two WGS-84 points. */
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

/** Converts straight-line distance into 1.35x road distance and response ETA (min). */
export function estimateRoadEtaMin(
  straightKm: number,
  roadFactor = ROAD_DETOUR_FACTOR,
  speedKmh = AVERAGE_RESPONSE_SPEED_KMH
): { roadKm: number; etaMin: number } {
  const roadKm = Number(Math.max(0.2, straightKm * roadFactor).toFixed(2));
  const etaMin = Math.max(2, Math.round((roadKm / speedKmh) * 60));
  return { roadKm, etaMin };
}

/** Category priority weights tuned per detected disaster hazard. */
function getCategoryWeightForHazard(
  category: HubCategory,
  hazard: HazardType
): number {
  if (hazard === 'Wildfire' || hazard === 'Urban Fire') {
    if (category === 'fire_station') return 40;
    if (category === 'hospital') return 26;
    if (category === 'police') return 14;
    return 10;
  }
  if (hazard === 'Landslide' || hazard === 'Earthquake') {
    if (category === 'hospital') return 36;
    if (category === 'fire_station') return 28;
    if (category === 'shelter') return 20;
    return 12;
  }
  // Flood / Cyclone / default
  if (category === 'shelter') return 32;
  if (category === 'hospital') return 30;
  if (category === 'fire_station') return 26;
  return 14;
}

/**
 * Ranks emergency hubs by combined hazard relevance and inverse road distance,
 * keeping dispatch hubs strictly tailored to the active disaster type.
 */
export function prioritizeHubsForHazard(
  hubs: EmergencyHub[],
  hazard: HazardType
): EmergencyHub[] {
  return [...hubs]
    .map((hub) => {
      const catWeight = getCategoryWeightForHazard(hub.category, hazard);
      const distPenalty = Math.min(35, hub.distanceKm * 2.4);
      const relevanceScore = Number(
        Math.max(5, Math.min(100, catWeight + 60 - distPenalty)).toFixed(1)
      );
      return { ...hub, relevanceScore };
    })
    .sort((a, b) => b.relevanceScore - a.relevanceScore);
}

/** Builds a clean 3-point Leaflet route corridor polyline with synchronized distance/ETA. */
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
