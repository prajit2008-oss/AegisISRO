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

/**
 * Applies realistic wet-road / flood-corridor impedance to driving ETAs
 * during heavy precipitation, floods, or landslides.
 */
export function applyWeatherSpeedFactor(
  baseEtaMin: number,
  precipitationMm: number,
  hazard: HazardType
): number {
  let factor = 1.0;
  if (precipitationMm >= 15) {
    factor = 1.3;
  } else if (precipitationMm >= 5) {
    factor = 1.15;
  }
  if (hazard === 'Flood' || hazard === 'Landslide' || hazard === 'Cyclone') {
    factor = Math.max(factor, 1.2);
  }
  return Math.max(2, Math.round(baseEtaMin * factor));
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
 * Ranks emergency hubs by hazard suitability, inverse road distance,
 * emergency room readiness, and elevation refuge safety (higher ground preferred for floods).
 */
export function prioritizeHubsForHazard(
  hubs: EmergencyHub[],
  hazard: HazardType
): EmergencyHub[] {
  return [...hubs]
    .map((hub) => {
      const catWeight = getCategoryWeightForHazard(hub.category, hazard);
      const distPenalty = Math.min(35, hub.distanceKm * 2.4);
      const emergencyBonus = hub.emergencyServices ? 4 : 0;
      let elevationBonus = 0;
      if (
        (hazard === 'Flood' || hazard === 'Cyclone') &&
        typeof hub.elevationDeltaM === 'number'
      ) {
        if (hub.elevationDeltaM >= 2) elevationBonus = 6;
        else if (hub.elevationDeltaM <= -3) elevationBonus = -8;
      }
      const relevanceScore = Number(
        Math.max(
          5,
          Math.min(100, catWeight + 60 + emergencyBonus + elevationBonus - distPenalty)
        ).toFixed(1)
      );
      return { ...hub, relevanceScore };
    })
    .sort((a, b) => b.relevanceScore - a.relevanceScore);
}

/** Builds a clean corridor fallback polyline with synchronized straight/road/ETA figures. */
export function buildRouteLine(
  hub: EmergencyHub,
  incident: Coordinates
): RouteLine {
  const straightKm =
    hub.straightKm ??
    computeHaversineKm(hub.lat, hub.lon, incident.lat, incident.lon);
  const { roadKm, etaMin } = estimateRoadEtaMin(straightKm);

  const midLat = Number(
    ((hub.lat + incident.lat) / 2 + (hub.lon - incident.lon) * 0.03).toFixed(6)
  );
  const midLon = Number(
    ((hub.lon + incident.lon) / 2 - (hub.lat - incident.lat) * 0.03).toFixed(6)
  );

  return {
    hubId: hub.id,
    hubName: hub.name,
    hubCategory: hub.category,
    straightKm,
    roadKm,
    etaMin,
    routingSource: 'Estimated Corridor',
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
