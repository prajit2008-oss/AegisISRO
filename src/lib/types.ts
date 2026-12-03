import { z } from 'zod';

export type ZonePresetId =
  | 'chennai-flood'
  | 'wayanad-landslide'
  | 'urban-fire'
  | 'custom-pin';

export const HAZARD_VALUES = [
  'Flood',
  'Landslide',
  'Wildfire',
  'Urban Fire',
  'Cyclone',
  'Earthquake',
  'None',
] as const;

export type HazardType = (typeof HAZARD_VALUES)[number];

export const SEVERITY_VALUES = [
  'None',
  'Low',
  'Moderate',
  'Severe',
  'Critical',
] as const;

export type SeverityLevel = (typeof SEVERITY_VALUES)[number];

export type HubCategory = 'hospital' | 'fire_station' | 'police' | 'shelter';

export type AgentId = 'vision' | 'geospatial' | 'dispatch' | 'isro' | 'audit';

export type RoutingSource = 'OSRM Live Road Network' | 'Estimated Corridor';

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
  cloudCoverPct: number;
  forecastRain6hMm: number;
  forecastMaxWind6hKmh: number;
  precipitation24hMm: number;
  condition: string;
  source: string;
  updatedAt: string;
}

export interface HydrologyTelemetry {
  elevationM: number | null;
  riverDischargeM3s: number | null;
  riverMedianM3s: number | null;
  floodRatio: number | null;
  floodRiskBand: 'Normal' | 'Watch' | 'Alert' | 'Severe' | 'Unavailable';
  source: string;
}

export interface EmergencyHub {
  id: string;
  name: string;
  category: HubCategory;
  lat: number;
  lon: number;
  straightKm?: number;
  distanceKm: number;
  etaMin: number;
  relevanceScore: number;
  source: string;
  routingSource?: RoutingSource;
  elevationM?: number | null;
  elevationDeltaM?: number | null;
  phone?: string;
  emergencyServices?: boolean;
}

export interface RouteLine {
  hubId: string;
  hubName: string;
  hubCategory: HubCategory;
  straightKm: number;
  roadKm: number;
  etaMin: number;
  routingSource: RoutingSource;
  coordinates: [number, number][];
}

export interface TelemetryResponse {
  zoneName: string;
  center: Coordinates;
  weather: WeatherTelemetry;
  hydrology: HydrologyTelemetry;
  hubs: EmergencyHub[];
  hubsSource: string;
  routingSource: RoutingSource | 'Mixed (OSRM + Corridor)';
  routes: RouteLine[];
}

export interface LiveDisasterEvent {
  id: string;
  title: string;
  category: string;
  hazardType: Exclude<HazardType, 'None'>;
  lat: number;
  lon: number;
  updatedAt: string;
  source: 'NASA EONET Live';
}

export interface GeocodeResult {
  label: string;
  lat: number;
  lon: number;
  region?: string;
  source: string;
}

export interface IncidentMetadata {
  incidentId: string;
  dutyOfficer: string;
  incidentStatus: 'Reported' | 'Assessed' | 'Dispatched';
  fieldNotes: string;
}

export interface ExtractedKeyframe {
  index: number;
  timestampSec: number;
  mimeType: 'image/jpeg';
  dataUrl: string;
  bytes: number;
  motionScore: number;
}

export const detectionBoxZod = z.object({
  id: z.string(),
  label: z.string().min(1).max(60),
  category: z.enum(['person', 'vehicle', 'hazard', 'structure']),
  confidencePct: z.number().int().min(1).max(100),
  frameIndex: z.number().int().min(0).max(7),
  /** Normalized [ymin, xmin, ymax, xmax] in 0..1000 space. */
  box_2d: z.tuple([
    z.number().min(0).max(1000),
    z.number().min(0).max(1000),
    z.number().min(0).max(1000),
    z.number().min(0).max(1000),
  ]),
});

export type DetectionBox = z.infer<typeof detectionBoxZod>;

export const visionOutputZod = z.object({
  isDisaster: z.boolean(),
  rejectionReason: z.string().optional(),
  hazardType: z.enum(HAZARD_VALUES),
  severity: z.enum(SEVERITY_VALUES),
  confidencePct: z.number().int().min(0).max(100),
  hazardCoveragePct: z.number().int().min(0).max(100),
  exposedPeopleEstimate: z.number().int().min(0).max(10000),
  exposedVehiclesEstimate: z.number().int().min(0).max(5000),
  summary: z.string().min(5).max(800),
  timelineProgression: z.string().min(5).max(500),
  affectedInfrastructure: z.array(z.string().max(120)).max(8),
  recommendedImmediateAction: z.string().min(5).max(400),
  detections: z.array(detectionBoxZod).max(24),
});

export interface VisionAgentOutput extends z.infer<typeof visionOutputZod> {
  framesAnalyzed: number;
  engineUsed: string;
  avgMotionScore: number;
  isTelemetryOnly?: boolean;
}

export interface GeospatialAgentOutput {
  hazardType: HazardType;
  impactRadiusM: number;
  weather: WeatherTelemetry;
  hydrology: HydrologyTelemetry;
  prioritizedHubs: EmergencyHub[];
  routes: RouteLine[];
  hubsSource: string;
  routingSource: RoutingSource | 'Mixed (OSRM + Corridor)';
  geospatialSummary: string;
}

export type ResourceKey =
  | 'rescueBoats'
  | 'fireTenders'
  | 'waterTankers'
  | 'excavators'
  | 'ambulances'
  | 'medicalTeams'
  | 'reliefKits';

export type ResourceInventory = Record<ResourceKey, number>;

export interface DispatchOrder {
  orderId: string;
  unitType: string;
  resourceKey: ResourceKey;
  unitsAssigned: number;
  originHubName: string;
  originCategory: HubCategory;
  distanceKm: number;
  etaMin: number;
  routingSource?: RoutingSource;
  priority: 'Immediate' | 'High' | 'Standard';
  instructions: string;
}

export interface ResourceShortage {
  resourceKey: ResourceKey;
  resourceLabel: string;
  required: number;
  available: number;
  deficit: number;
  mitigation: string;
}

export interface DispatchAgentOutput {
  commanderBrief: string;
  hazardType: HazardType;
  overallRiskScore: number;
  priorityLevel: SeverityLevel;
  orders: DispatchOrder[];
  shortages: ResourceShortage[];
  riskFormulaBreakdown: string[];
  weatherEscalationApplied: boolean;
  engineUsed: string;
}

export interface IsroAgentOutput {
  primarySatellite: string;
  secondarySatellite: string;
  cloudCoverPct: number;
  cloudPenetrationNeeded: boolean;
  sensorMode: string;
  swathPriorityKm2: number;
  taskingRationale: string;
  recommendedPasses: string[];
}

export interface AuditCheck {
  checkName: string;
  passed: boolean;
  detail: string;
}

export interface AuditAgentOutput {
  groundedScorePct: number;
  auditorVerdict: 'VERIFIED' | 'WARNING' | 'NON_DISASTER_HALT';
  hallucinationFlags: string[];
  consistencyChecks: AuditCheck[];
  summary: string;
}

export interface AgentTraceItem {
  agentId: AgentId;
  title: string;
  status: 'idle' | 'running' | 'completed' | 'error';
  latencyMs: number;
  engineUsed: string;
  handoffSummary: string;
}

export interface PipelineBundle {
  vision: VisionAgentOutput;
  geospatial: GeospatialAgentOutput;
  dispatch: DispatchAgentOutput;
  isro: IsroAgentOutput;
  audit: AuditAgentOutput;
  totalLatencyMs: number;
  completedAt: string;
}

export type AgentStreamEvent =
  | { type: 'agent_start'; agentId: AgentId; title: string }
  | {
      type: 'agent_complete';
      agentId: AgentId;
      latencyMs: number;
      engineUsed: string;
      handoffSummary: string;
      payload: unknown;
    }
  | { type: 'pipeline_complete'; totalLatencyMs: number }
  | { type: 'pipeline_error'; message: string };
