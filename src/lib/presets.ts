import type { ResourceInventory, ScenarioPreset } from '@/types/aegis';

export const SCENARIO_PRESETS: ScenarioPreset[] = [
  {
    id: 'chennai-flood-2023',
    name: 'Chennai Cyclone Michaung Urban Flood Basin',
    shortLabel: 'Chennai Flood Basin',
    hazardType: 'Flood',
    description:
      'Velachery / Pallikaranai / Adyar low-lying urban flood corridor with real OpenStreetMap hospitals, fire stations, 90m DEM terrain, GloFAS v4 river discharge, and NASA GIBS pre/post Cyclone Michaung satellite imagery.',
    center: { lat: 12.9756, lon: 80.2207 },
    preDate: '2023-11-28',
    postDate: '2023-12-06',
    isroSatelliteNote:
      'ISRO DMSP Alignment: EOS-04 (RISAT-1A) C-band SAR penetrates cyclone cloud decks to delineate urban inundation across Pallikaranai marshland, paired with Resourcesat-2A LISS-IV water-turbidity change detection.',
    populationDensityNote:
      'High-density peri-urban residential and IT corridor (~18,000–24,000 residents/km² in Velachery–Pallikaranai wards).',
    defaultUavTelemetry: {
      lat: 12.9756,
      lon: 80.2207,
      altAGL: 80,
      yawDeg: 18,
      pitchDeg: -82,
      rollDeg: 0.4,
      timestampIso: '2023-12-06T07:45:00.000Z',
      gnssAccuracyM: 1.5,
      gimbalDriftDeg: 0.5,
    },
  },
  {
    id: 'wayanad-landslide-2024',
    name: 'Wayanad Mundakkai–Chooralmala Landslide Corridor',
    shortLabel: 'Wayanad Landslide',
    hazardType: 'Landslide',
    description:
      'High-gradient Western Ghats debris-flow corridor in Wayanad, Kerala with real OSM medical/rescue facilities, steep DEM elevation profile, Chaliyar/Kabini hydrological telemetry, and NASA GIBS pre/post imagery.',
    center: { lat: 11.491, lon: 76.1665 },
    preDate: '2024-07-20',
    postDate: '2024-08-03',
    isroSatelliteNote:
      'ISRO DMSP Alignment: Cartosat-3 sub-meter optical change detection + EOS-04 C-band SAR backscatter loss mapping to identify bridge washouts and slope-failure scar boundaries under monsoon cloud cover.',
    populationDensityNote:
      'Clustered plantation settlements along steep valley streams (~420–850 residents/km² with isolated pocket hamlets).',
    defaultUavTelemetry: {
      lat: 11.491,
      lon: 76.1665,
      altAGL: 95,
      yawDeg: 35,
      pitchDeg: -78,
      rollDeg: -0.6,
      timestampIso: '2024-08-01T06:30:00.000Z',
      gnssAccuracyM: 1.5,
      gimbalDriftDeg: 0.5,
    },
  },
];

export const DEFAULT_RESOURCE_INVENTORY: ResourceInventory = {
  rescueBoats: 8,
  ambulances: 6,
  reconUavs: 3,
  medicalTeams: 5,
  reliefKits: 450,
};

export const ISRO_DMSP_MISSIONS = [
  {
    satellite: 'EOS-04 (RISAT-1A)',
    sensor: 'C-band Synthetic Aperture Radar (SAR)',
    swathResolution: '1m–50m (FRS / MRS / CRS)',
    dmspRole:
      'All-weather, day/night floodwater extent & bridge-clearance monitoring through dense cyclone & monsoon cloud cover.',
  },
  {
    satellite: 'Cartosat-3',
    sensor: 'Panchromatic & Multispectral Optical',
    swathResolution: '0.28m PAN / 1.12m MX',
    dmspRole:
      'Post-event building collapse assessment, landslide scarp mapping, and road blockage verification.',
  },
  {
    satellite: 'Resourcesat-2A / HySIS',
    sensor: 'AWiFS / LISS-IV & Hyperspectral VNIR/SWIR',
    swathResolution: '5.8m LISS-IV / 30m HySIS (55+ bands)',
    dmspRole:
      'Soil moisture saturation stress, silt/turbidity plume discrimination, and agricultural inundation damage grading.',
  },
] as const;
