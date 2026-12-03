export type ZonePresetId = 'chennai-flood' | 'wayanad-landslide' | 'custom-pin';

export type HazardType =
  | 'Flood'
  | 'Landslide'
  | 'Fire'
  | 'Cyclone'
  | 'Earthquake'
  | 'Storm'
  | 'None';

export type SeverityLevel = 'None' | 'Low' | 'Moderate' | 'Severe' | 'Critical';

export type HubCategory =
  | 'hospital'
  | 'fire_station'
  | 'police'
  | 'shelter';

export interface Coordinates {
  lat: number;
  lon: number;
}

export interface ZonePreset {
  id: ZonePresetId;
  label: string;
  name: string;
  defaultHazard: Exclude<HazardType, 'None'>;
  center: Coordinates;
  summary: string;
}

export interface WeatherTelemetry {
  temperatureC: number;
  precipitationMm: number;
  windSpeedKmh: number;
  condition: string;
  source: string;
  updatedAt: string;
}

export interface EmergencyHub {
  id: string;
  name: string;
  category: HubCategory;
  lat: number;
  lon: number;
  distanceKm: number;
  etaMin: number;
  source: string;
}

export interface RouteLine {
  hubId: string;
  hubName: string;
  hubCategory: HubCategory;
  straightKm: number;
  roadKm: number;
  etaMin: number;
  coordinates: [number, number][]; // [lat, lon] pairs for Leaflet polyline
}

export interface TelemetryResponse {
  zoneName: string;
  center: Coordinates;
  weather: WeatherTelemetry;
  hubs: EmergencyHub[];
  hubsSource: string;
  routes: RouteLine[];
}

export interface ExtractedFrame {
  index: number;
  timestampSec: number;
  mimeType: 'image/jpeg';
  dataUrl: string; // Full data:image/jpeg;base64,... string
  bytes: number;
}

export interface VisualAssessment {
  isDisaster: boolean;
  rejectionReason?: string;
  hazardType: HazardType;
  severity: SeverityLevel;
  confidencePct: number;
  summary: string;
  exposedPeopleEstimate: number;
  affectedInfrastructure: string[];
  recommendedAction: string;
  framesAnalyzed: number;
  engineUsed: string;
  analyzedAt: string;
}

export interface ResourceInventory {
  rescueBoats: number;
  ambulances: number;
  medicalTeams: number;
  reliefKits: number;
}

export interface DispatchOrder {
  orderId: string;
  unitType: 'Rescue Boats' | 'Ambulances' | 'Medical Teams' | 'Relief Kits';
  unitsAssigned: number;
  originHubName: string;
  originCategory: HubCategory;
  distanceKm: number;
  etaMin: number;
  priority: 'Immediate' | 'High' | 'Standard';
  instructions: string;
}

export interface ResourceShortage {
  resource: string;
  required: number;
  available: number;
  deficit: number;
  mitigation: string;
}

export interface DispatchPlan {
  commanderBrief: string;
  overallRiskScore: number; // 0-100
  priorityLevel: SeverityLevel;
  orders: DispatchOrder[];
  shortages: ResourceShortage[];
  engineUsed: string;
  generatedAt: string;
}
