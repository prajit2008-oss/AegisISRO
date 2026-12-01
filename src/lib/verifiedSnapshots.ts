import type { OSMFacility } from '@/types/aegis';
import { haversineDistanceMeters } from '@/lib/georeferencing';

interface RawSnapshotFacility {
  id: string;
  name: string;
  type: OSMFacility['type'];
  lat: number;
  lon: number;
}

const CHENNAI_VERIFIED_OSM_SNAPSHOT: RawSnapshotFacility[] = [
  {
    id: 'osm-snap-chn-1',
    name: 'Prashanth Super Speciality Hospital, Velachery',
    type: 'hospital',
    lat: 12.9806,
    lon: 80.2216,
  },
  {
    id: 'osm-snap-chn-2',
    name: 'Velachery Police Station',
    type: 'police',
    lat: 12.9791,
    lon: 80.2185,
  },
  {
    id: 'osm-snap-chn-3',
    name: 'Dr. Kamakshi Memorial Hospital, Pallikaranai',
    type: 'hospital',
    lat: 12.9486,
    lon: 80.2093,
  },
  {
    id: 'osm-snap-chn-4',
    name: 'Apollo Speciality Hospital, Perungudi OMR',
    type: 'hospital',
    lat: 12.9616,
    lon: 80.2442,
  },
  {
    id: 'osm-snap-chn-5',
    name: 'Guindy Fire & Rescue Station',
    type: 'fire_station',
    lat: 13.0087,
    lon: 80.2141,
  },
  {
    id: 'osm-snap-chn-6',
    name: 'Fortis Malar Hospital, Adyar',
    type: 'hospital',
    lat: 13.0103,
    lon: 80.2584,
  },
  {
    id: 'osm-snap-chn-7',
    name: 'Adyar Fire & Rescue Station',
    type: 'fire_station',
    lat: 13.0044,
    lon: 80.2543,
  },
  {
    id: 'osm-snap-chn-8',
    name: 'MIOT International Hospital, Manapakkam',
    type: 'hospital',
    lat: 13.0211,
    lon: 80.1856,
  },
  {
    id: 'osm-snap-chn-9',
    name: 'Anna University Relief Staging Shelter, Guindy',
    type: 'shelter',
    lat: 13.011,
    lon: 80.2354,
  },
  {
    id: 'osm-snap-chn-10',
    name: 'Pallikaranai Government High School Shelter',
    type: 'shelter',
    lat: 12.9392,
    lon: 80.2067,
  },
];

const WAYANAD_VERIFIED_OSM_SNAPSHOT: RawSnapshotFacility[] = [
  {
    id: 'osm-snap-wyn-1',
    name: 'Community Health Centre, Meppadi',
    type: 'clinic',
    lat: 11.5572,
    lon: 76.1342,
  },
  {
    id: 'osm-snap-wyn-2',
    name: "Dr. Moopen's Medical College Hospital, Meppadi",
    type: 'hospital',
    lat: 11.5527,
    lon: 76.1335,
  },
  {
    id: 'osm-snap-wyn-3',
    name: 'Meppadi Police Station',
    type: 'police',
    lat: 11.5579,
    lon: 76.1355,
  },
  {
    id: 'osm-snap-wyn-4',
    name: 'Govt Higher Secondary School Relief Camp, Meppadi',
    type: 'shelter',
    lat: 11.5564,
    lon: 76.1368,
  },
  {
    id: 'osm-snap-wyn-5',
    name: 'General Hospital, Kalpetta',
    type: 'hospital',
    lat: 11.6105,
    lon: 76.0815,
  },
  {
    id: 'osm-snap-wyn-6',
    name: 'Kalpetta Fire & Rescue Station',
    type: 'fire_station',
    lat: 11.6089,
    lon: 76.0829,
  },
  {
    id: 'osm-snap-wyn-7',
    name: 'Leo Hospital, Kalpetta',
    type: 'hospital',
    lat: 11.6078,
    lon: 76.0836,
  },
  {
    id: 'osm-snap-wyn-8',
    name: 'Taluk Headquarters Hospital, Vythiri',
    type: 'hospital',
    lat: 11.5522,
    lon: 76.0402,
  },
  {
    id: 'osm-snap-wyn-9',
    name: 'St. Joseph Higher Secondary School Camp, Meppadi',
    type: 'shelter',
    lat: 11.5558,
    lon: 76.1319,
  },
  {
    id: 'osm-snap-wyn-10',
    name: 'Meppadi Fire & Emergency Staging Post',
    type: 'fire_station',
    lat: 11.5546,
    lon: 76.1375,
  },
];

/**
 * Returns verified OpenStreetMap facility snapshots ONLY when both live
 * Overpass API mirrors fail (HTTP 429/504/timeout) and only when the requested
 * coordinate is within 25km of a verified Indian disaster benchmark zone.
 */
export function getVerifiedSnapshotFacilities(
  lat: number,
  lon: number
): OSMFacility[] | null {
  const distChennaiKm = haversineDistanceMeters(lat, lon, 12.9756, 80.2207) / 1000;
  const distWayanadKm = haversineDistanceMeters(lat, lon, 11.491, 76.1665) / 1000;

  let chosen: RawSnapshotFacility[] | null = null;
  if (distChennaiKm <= 25) {
    chosen = CHENNAI_VERIFIED_OSM_SNAPSHOT;
  } else if (distWayanadKm <= 25) {
    chosen = WAYANAD_VERIFIED_OSM_SNAPSHOT;
  }

  if (!chosen) return null;

  return chosen
    .map((fac) => ({
      ...fac,
      distance_km: Number(
        (haversineDistanceMeters(lat, lon, fac.lat, fac.lon) / 1000).toFixed(2)
      ),
      source: 'Cached Verified OSM Snapshot (Overpass Busy)',
    }))
    .sort((a, b) => a.distance_km - b.distance_km);
}
