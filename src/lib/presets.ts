import {
  buildRouteLine,
  computeHaversineKm,
  estimateRoadEtaMin,
  prioritizeHubsForHazard,
} from '@/lib/geoUtils';
import type {
  Coordinates,
  EmergencyHub,
  HazardType,
  HubCategory,
  ResourceInventory,
  RouteLine,
  ZonePreset,
} from '@/lib/types';

export const ZONE_PRESETS: ZonePreset[] = [
  {
    id: 'chennai-flood',
    label: 'Chennai Flood',
    name: 'Chennai — Velachery & Pallikaranai Basin',
    defaultHazard: 'Flood',
    center: { lat: 12.9756, lon: 80.2207 },
    summary: 'Urban monsoon inundation corridor and hospital cluster.',
  },
  {
    id: 'wayanad-landslide',
    label: 'Wayanad Landslide',
    name: 'Wayanad — Meppadi & Chooralmala Sector',
    defaultHazard: 'Landslide',
    center: { lat: 11.5527, lon: 76.1335 },
    summary: 'High-slope Western Ghats terrain with staging shelters.',
  },
  {
    id: 'urban-fire',
    label: 'Urban Fire',
    name: 'Chennai — Guindy Industrial & Fire Zone',
    defaultHazard: 'Urban Fire',
    center: { lat: 13.0067, lon: 80.2206 },
    summary: 'High-density commercial/industrial fire suppression sector.',
  },
  {
    id: 'custom-pin',
    label: 'Custom Pin',
    name: 'Custom Incident Location',
    defaultHazard: 'Flood',
    center: { lat: 13.0827, lon: 80.2707 },
    summary: 'Click anywhere on the map to move this incident pin.',
  },
];

export const DEFAULT_INVENTORY: ResourceInventory = {
  rescueBoats: 6,
  fireTenders: 5,
  waterTankers: 4,
  excavators: 4,
  ambulances: 8,
  medicalTeams: 5,
  reliefKits: 350,
};

interface HubSeed {
  id: string;
  name: string;
  category: HubCategory;
  lat: number;
  lon: number;
}

const CHENNAI_HUBS: HubSeed[] = [
  {
    id: 'hub-chn-1',
    name: 'Prashanth Super Speciality Hospital, Velachery',
    category: 'hospital',
    lat: 12.9806,
    lon: 80.2216,
  },
  {
    id: 'hub-chn-2',
    name: 'Guindy Fire & Rescue Station',
    category: 'fire_station',
    lat: 13.0087,
    lon: 80.2141,
  },
  {
    id: 'hub-chn-3',
    name: 'Velachery Police Station',
    category: 'police',
    lat: 12.9791,
    lon: 80.2185,
  },
  {
    id: 'hub-chn-4',
    name: 'Anna University Relief Shelter, Guindy',
    category: 'shelter',
    lat: 13.011,
    lon: 80.2354,
  },
  {
    id: 'hub-chn-5',
    name: 'Dr. Kamakshi Memorial Hospital, Pallikaranai',
    category: 'hospital',
    lat: 12.9486,
    lon: 80.2093,
  },
  {
    id: 'hub-chn-6',
    name: 'Adyar Fire & Rescue Station',
    category: 'fire_station',
    lat: 13.0044,
    lon: 80.2543,
  },
];

const WAYANAD_HUBS: HubSeed[] = [
  {
    id: 'hub-wyn-1',
    name: "Dr. Moopen's Medical College Hospital, Meppadi",
    category: 'hospital',
    lat: 11.5527,
    lon: 76.1335,
  },
  {
    id: 'hub-wyn-2',
    name: 'Meppadi Fire & Rescue Staging Post',
    category: 'fire_station',
    lat: 11.5546,
    lon: 76.1375,
  },
  {
    id: 'hub-wyn-3',
    name: 'Govt Higher Secondary School Relief Camp, Meppadi',
    category: 'shelter',
    lat: 11.5564,
    lon: 76.1368,
  },
  {
    id: 'hub-wyn-4',
    name: 'Meppadi Police Station',
    category: 'police',
    lat: 11.5579,
    lon: 76.1355,
  },
  {
    id: 'hub-wyn-5',
    name: 'General Hospital, Kalpetta',
    category: 'hospital',
    lat: 11.6105,
    lon: 76.0815,
  },
  {
    id: 'hub-wyn-6',
    name: 'Kalpetta Fire & Rescue Station',
    category: 'fire_station',
    lat: 11.6089,
    lon: 76.0829,
  },
];

/**
 * Returns verified baseline hubs within 35 km with recalculated road distances,
 * ETAs, and hazard-specific priority ranking.
 */
export function getBaselineHubsForCoords(
  target: Coordinates,
  hazard: HazardType = 'Flood'
): { hubs: EmergencyHub[]; routes: RouteLine[] } | null {
  const chnDist = computeHaversineKm(target.lat, target.lon, 12.9756, 80.2207);
  const wynDist = computeHaversineKm(target.lat, target.lon, 11.5527, 76.1335);

  const pool =
    chnDist <= 35 ? CHENNAI_HUBS : wynDist <= 35 ? WAYANAD_HUBS : null;
  if (!pool) return null;

  const rawHubs: EmergencyHub[] = pool.map((seed) => {
    const straightKm = computeHaversineKm(
      seed.lat,
      seed.lon,
      target.lat,
      target.lon
    );
    const { roadKm, etaMin } = estimateRoadEtaMin(straightKm);
    return {
      ...seed,
      straightKm,
      distanceKm: roadKm,
      etaMin,
      relevanceScore: 50,
      source: 'Verified Baseline Directory',
      routingSource: 'Estimated Corridor',
      emergencyServices: seed.category === 'hospital' || seed.category === 'fire_station',
    };
  });

  const hubs = prioritizeHubsForHazard(rawHubs, hazard);
  const routes = hubs.slice(0, 4).map((h) => buildRouteLine(h, target));
  return { hubs, routes };
}
