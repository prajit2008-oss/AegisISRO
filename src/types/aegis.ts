export type DisasterHazardType =
  | 'Flood'
  | 'Landslide'
  | 'Cyclone'
  | 'Earthquake'
  | 'Wildfire'
  | 'Storm';

export type SeverityLevel = 'Low' | 'Moderate' | 'Severe' | 'Critical';

export type PriorityLevel = 'Critical' | 'High' | 'Medium' | 'Low';

export type AgentName = 'vision' | 'damage' | 'spatial' | 'triage' | 'dispatch';

export type EngineMode =
  | 'Live Google Gemini'
  | 'Deterministic Spatial Fallback';

export interface CameraIntrinsics {
  widthPx: number;
  heightPx: number;
  fx: number;
  fy: number;
  cx: number;
  cy: number;
  k1: number;
}

export interface UAVTelemetry {
  lat: number;
  lon: number;
  altAGL: number;
  yawDeg: number;
  pitchDeg: number;
  rollDeg: number;
  timestampIso: string;
  gnssAccuracyM?: number;
  gimbalDriftDeg?: number;
}

export type DetectionClass =
  | 'person'
  | 'vehicle'
  | 'building'
  | 'boat'
  | 'other';

export interface DetectionRecord {
  id: string;
  object_class: DetectionClass;
  raw_label: string;
  confidence: number;
  bbox_px: [number, number, number, number];
  latitude: number;
  longitude: number;
  altitude_m: number;
  positional_error_m: number;
  damage_severity: SeverityLevel;
  source: 'mediapipe-edge-upload' | 'mediapipe-edge-harness';
  timestamp: string;
}

export interface GCPValidationResult {
  gcp_id: string;
  label: string;
  actual_lat: number;
  actual_lon: number;
  estimated_lat: number;
  estimated_lon: number;
  error_m: number;
  meets_10m_target: boolean;
}

export interface GeoreferencingBenchmark {
  gcpCount: number;
  mpe_m: number;
  rmse_m: number;
  ce95_m: number;
  max_error_m: number;
  meetsTarget10m: boolean;
  results: GCPValidationResult[];
}

export interface OSMFacility {
  id: string;
  name: string;
  type: 'hospital' | 'clinic' | 'fire_station' | 'police' | 'shelter';
  lat: number;
  lon: number;
  distance_km: number;
  source: string;
}

export interface HydrologyTelemetry {
  currentDischargeM3s: number | null;
  meanDischargeM3s: number | null;
  maxDischargeM3s: number | null;
  dischargeRatio: number | null;
  source: string;
}

export interface WeatherTelemetry {
  temperatureC: number | null;
  currentPrecipitationMm: number | null;
  windSpeedKmh: number | null;
  sevenDayRainMm: number | null;
  source: string;
}

export interface GeoJSONPolygonFeature {
  type: 'Feature';
  properties: Record<string, string | number | boolean>;
  geometry: {
    type: 'Polygon';
    coordinates: number[][][];
  };
}

export interface VerifiedGISContext {
  scenarioId: string;
  name: string;
  hazardType: DisasterHazardType;
  center: { lat: number; lon: number };
  preDate: string;
  postDate: string;
  elevationM: number | null;
  elevationSource: string;
  hydrology: HydrologyTelemetry;
  weather: WeatherTelemetry;
  facilities: OSMFacility[];
  facilitiesSource: string;
  floodPolygon: GeoJSONPolygonFeature | null;
  earthquakeMeta?: {
    magnitude: number;
    depthKm: number;
    place: string;
    sourceUrl: string;
  };
  populationDensityNote: string;
  sources: string[];
  fetchedAt: string;
}

export interface LiveDisasterEvent {
  id: string;
  title: string;
  category: DisasterHazardType;
  lat: number;
  lon: number;
  date: string;
  sourceName: 'NASA EONET v3' | 'USGS Earthquake Feed';
  sourceUrl: string;
  magnitude?: number;
  depthKm?: number;
}

export interface RouteResult {
  origin: { lat: number; lon: number; name?: string };
  destination: { lat: number; lon: number; name?: string };
  distanceKm: number;
  etaMin: number;
  geometry: {
    type: 'LineString';
    coordinates: [number, number][];
  };
  provider: 'OSRM Public Router' | 'Geodesic Fallback (OSRM Busy)';
  intersectsFlood: boolean;
}

export interface ResourceInventory {
  rescueBoats: number;
  ambulances: number;
  reconUavs: number;
  medicalTeams: number;
  reliefKits: number;
}

export interface VisionAgentOutput {
  detected_summary: {
    person: number;
    vehicle: number;
    building: number;
    boat: number;
    other: number;
    total: number;
  };
  visual_hazards: Array<{
    tag: string;
    severity: SeverityLevel;
    confidence: number;
    evidence: string;
  }>;
  change_detection_notes: string;
  data_confidence_score: number;
}

export interface DamageAgentOutput {
  overall_severity: SeverityLevel;
  flood_or_hazard_index: number;
  infrastructure_impacts: Array<{
    asset_type: string;
    status: 'Operational' | 'Degraded' | 'Inundated' | 'Damaged' | 'Blocked';
    reasoning: string;
  }>;
  telemetry_evidence: Array<{
    metric: string;
    value: string;
    source: string;
  }>;
}

export interface SpatialAgentOutput {
  accessible_facilities: Array<{
    name: string;
    type: string;
    distance_km: number;
    eta_min: number;
    status: 'Accessible' | 'Caution' | 'Impaired';
  }>;
  blocked_or_at_risk_corridors: Array<{
    corridor_name: string;
    risk_reason: string;
    intersects_hazard: boolean;
  }>;
  isolated_hotspots: Array<{
    lat: number;
    lon: number;
    nearest_facility: string;
    isolation_reason: string;
  }>;
  spatial_summary: string;
}

export interface PriorityZone {
  zone_id: string;
  label: string;
  lat: number;
  lon: number;
  priority_level: PriorityLevel;
  composite_score: number;
  score_breakdown: {
    life_safety: number;
    damage_severity: number;
    isolation_factor: number;
  };
  explainable_rationale: string;
}

export interface TriageAgentOutput {
  priority_zones: PriorityZone[];
}

export interface DispatchOrder {
  order_id: string;
  unit_type: string;
  units_assigned: number;
  origin_facility: string;
  target_zone_id: string;
  target_coords: [number, number];
  route_eta_min: number;
  action_steps: string[];
  explainability_why: string;
}

export interface EmergencyResponsePlan {
  mission_commander_brief: string;
  deployment_orders: DispatchOrder[];
  unmet_resource_gaps: string[];
  isro_satellite_tasking_recommendation: string;
}

export interface MicroAgentStepResult<T> {
  agent: AgentName;
  status: 'idle' | 'running' | 'completed' | 'error';
  engine: EngineMode;
  modelUsed: string;
  latencyMs: number;
  fallbackReason?: string;
  cached: boolean;
  inputSummary: Record<string, unknown>;
  output: T;
  timestamp: string;
}

export interface PipelineExecutionResult {
  vision: MicroAgentStepResult<VisionAgentOutput>;
  damage: MicroAgentStepResult<DamageAgentOutput>;
  spatial: MicroAgentStepResult<SpatialAgentOutput>;
  triage: MicroAgentStepResult<TriageAgentOutput>;
  dispatch: MicroAgentStepResult<EmergencyResponsePlan>;
  totalLatencyMs: number;
  completedAt: string;
}

export interface ScenarioPreset {
  id: string;
  name: string;
  shortLabel: string;
  hazardType: DisasterHazardType;
  description: string;
  center: { lat: number; lon: number };
  preDate: string;
  postDate: string;
  isroSatelliteNote: string;
  populationDensityNote: string;
  defaultUavTelemetry: UAVTelemetry;
}
