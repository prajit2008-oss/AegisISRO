import { buildRouteLine, computeHaversineKm, estimateRoadEtaMin } from '@/lib/geoUtils';
import type {
  Coordinates,
  EmergencyHub,
  HubCategory,
  ResourceInventory,
  RouteLine,
  ZonePreset,
} from '@/types/aegis';

export const ZONE_PRESETS: ZonePreset[] = [
  {
    id: 'chennai-flood',
    label: 'Chennai Flood Zone',
    name: 'Chennai — Velachery & Pallikaranai Basin',
    defaultHazard: 'Flood',
    center: { lat: 12.9756, lon: 80.2207 },
    summary: 'Urban flood-prone residential & hospital corridor in South Chennai.',
  },
  {
    id: 'wayanad-landslide',
    label: 'Wayanad Landslide Zone',
    name: 'Wayanad — Meppadi & Chooralmala Sector',
    defaultHazard: 'Landslide',
    center: { lat: 11.5527, lon: 76.1335 },
    summary: 'High-relief Western Ghats hill corridor and emergency staging zone.',
  },
  {
    id: 'custom-pin',
    label: 'Custom Map Pin',
    name: 'Custom Incident Coordinates',
    defaultHazard: 'Flood',
    center: { lat: 13.0827, lon: 80.2707 },
    summary: 'Click anywhere on the Situation Map to relocate this incident pin.',
  },
];

export const DEFAULT_INVENTORY: ResourceInventory = {
  rescueBoats: 6,
  ambulances: 8,
  medicalTeams: 5,
  reliefKits: 350,
};

interface BaselineHubSeed {
  id: string;
  name: string;
  category: HubCategory;
  lat: number;
  lon: number;
}

const CHENNAI_BASELINE_HUBS: BaselineHubSeed[] = [
  {
    id: 'hub-chn-1',
    name: 'Prashanth Super Speciality Hospital, Velachery',
    category: 'hospital',
    lat: 12.9806,
    lon: 80.2216,
  },
  {
    id: 'hub-chn-2',
    name: 'Velachery Police Station',
    category: 'police',
    lat: 12.9791,
    lon: 80.2185,
  },
  {
    id: 'hub-chn-3',
    name: 'Dr. Kamakshi Memorial Hospital, Pallikaranai',
    category: 'hospital',
    lat: 12.9486,
    lon: 80.2093,
  },
  {
    id: 'hub-chn-4',
    name: 'Guindy Fire & Rescue Station',
    category: 'fire_station',
    lat: 13.0087,
    lon: 80.2141,
  },
  {
    id: 'hub-chn-5',
    name: 'Anna University Relief Shelter, Guindy',
    category: 'shelter',
    lat: 13.011,
    lon: 80.2354,
  },
  {
    id: 'hub-chn-6',
    name: 'Apollo Speciality Hospital, Perungudi',
    category: 'hospital',
    lat: 12.9616,
    lon: 80.2442,
  },
];

const WAYANAD_BASELINE_HUBS: BaselineHubSeed[] = [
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
    name: 'Meppadi Police Station',
    category: 'police',
    lat: 11.5579,
    lon: 76.1355,
  },
  {
    id: 'hub-wyn-4',
    name: 'Govt Higher Secondary School Relief Camp, Meppadi',
    category: 'shelter',
    lat: 11.5564,
    lon: 76.1368,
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
 * Computes consistent distanceKm and etaMin from any baseline seed hubs within 35 km
 * of the target coordinate, guaranteeing zero missing-hub states if OSM times out.
 */
export function getBaselineHubsForCoords(target: Coordinates): {
  hubs: EmergencyHub[];
  routes: RouteLine[];
} | null {
  const chnDist = computeHaversineKm(target.lat, target.lon, 12.9756, 80.2207);
  const wynDist = computeHaversineKm(target.lat, target.lon, 11.5527, 76.1335);

  const pool =
    chnDist <= 35
      ? CHENNAI_BASELINE_HUBS
      : wynDist <= 35
        ? WAYANAD_BASELINE_HUBS
        : null;

  if (!pool) return null;

  const hubs: EmergencyHub[] = pool
    .map((seed) => {
      const straightKm = computeHaversineKm(
        seed.lat,
        seed.lon,
        target.lat,
        target.lon
      );
      const { roadKm, etaMin } = estimateRoadEtaMin(straightKm);
      return {
        ...seed,
        distanceKm: roadKm,
        etaMin,
        source: 'Verified Baseline Directory',
      };
    })
    .sort((a, b) => a.distanceKm - b.distanceKm);

  const routes = hubs.slice(0, 4).map((hub) => buildRouteLine(hub, target));
  return { hubs, routes };
}
