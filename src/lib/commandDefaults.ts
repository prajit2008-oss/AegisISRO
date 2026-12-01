import {
  DEFAULT_CAMERA_INTRINSICS,
  georeferenceBbox,
} from '@/lib/georeferencing';
import { SCENARIO_PRESETS } from '@/lib/presets';
import { buildModeledFloodPolygon } from '@/lib/spatialAnalysis';
import { getVerifiedSnapshotFacilities } from '@/lib/verifiedSnapshots';
import type {
  DetectionRecord,
  PipelineExecutionResult,
  UAVTelemetry,
  VerifiedGISContext,
} from '@/types/aegis';

/** Runtime Gemini readiness and active cascade metadata returned by `/api/health`. */
export interface CommandHealthInfo {
  geminiConfigured: boolean;
  backupKeysCount: number;
  microModel: string;
  orchestratorModel: string;
}

/** UI badge state describing the active inference engine. */
export interface EngineSummary {
  isGemini: boolean;
  label: string;
}

const SAMPLE_DETECTION_BOXES: Array<{
  id: string;
  cls: DetectionRecord['object_class'];
  raw: string;
  bbox: [number, number, number, number];
  conf: number;
  sev: DetectionRecord['damage_severity'];
}> = [
  { id: 'DET-001', cls: 'person', raw: 'person', bbox: [270, 162, 28, 40], conf: 0.91, sev: 'Critical' },
  { id: 'DET-002', cls: 'person', raw: 'person', bbox: [925, 155, 28, 40], conf: 0.88, sev: 'Critical' },
  { id: 'DET-003', cls: 'vehicle', raw: 'car', bbox: [430, 344, 72, 34], conf: 0.89, sev: 'Severe' },
  { id: 'DET-004', cls: 'building', raw: 'building', bbox: [840, 110, 185, 118], conf: 0.85, sev: 'Moderate' },
];

/**
 * Builds an initial SSR-safe VerifiedGISContext from a preset scenario while
 * live Open-Meteo and Overpass data loads in the browser.
 */
export function createInitialGisContext(presetIndex = 0): VerifiedGISContext {
  const preset = SCENARIO_PRESETS[presetIndex] ?? SCENARIO_PRESETS[0]!;
  const snapshotFacilities =
    getVerifiedSnapshotFacilities(preset.center.lat, preset.center.lon) ?? [];
  const defaultElevationM = preset.id.includes('wayanad') ? 820 : 6.4;

  return {
    scenarioId: preset.id,
    name: preset.name,
    hazardType: preset.hazardType,
    center: preset.center,
    preDate: preset.preDate,
    postDate: preset.postDate,
    elevationM: defaultElevationM,
    elevationSource: 'Loading Open-Meteo 90m DEM...',
    hydrology: {
      currentDischargeM3s: null,
      meanDischargeM3s: null,
      maxDischargeM3s: null,
      dischargeRatio: null,
      source: 'Loading Open-Meteo GloFAS v4...',
    },
    weather: {
      temperatureC: null,
      currentPrecipitationMm: null,
      windSpeedKmh: null,
      sevenDayRainMm: null,
      source: 'Loading Open-Meteo Weather...',
    },
    facilities: snapshotFacilities,
    facilitiesSource: 'Initializing OpenStreetMap Overpass...',
    floodPolygon: buildModeledFloodPolygon(
      preset.center.lat,
      preset.center.lon,
      defaultElevationM,
      1.3,
      preset.hazardType
    ),
    populationDensityNote: preset.populationDensityNote,
    sources: ['OpenStreetMap Overpass', 'Open-Meteo GloFAS v4', 'NASA GIBS WMTS'],
    fetchedAt: preset.defaultUavTelemetry.timestampIso,
  };
}

/**
 * Generates initial georeferenced UAV detections projected onto WGS-84 coordinates
 * using the collinearity pin-hole camera transform for a given telemetry frame.
 */
export function createInitialDetections(telemetry: UAVTelemetry): DetectionRecord[] {
  const records: DetectionRecord[] = [];
  for (const item of SAMPLE_DETECTION_BOXES) {
    const geo = georeferenceBbox(item.bbox, DEFAULT_CAMERA_INTRINSICS, telemetry);
    if (!geo.ok) continue;
    records.push({
      id: item.id,
      object_class: item.cls,
      raw_label: item.raw,
      confidence: item.conf,
      bbox_px: item.bbox,
      latitude: geo.latitude,
      longitude: geo.longitude,
      altitude_m: geo.altitude_m,
      positional_error_m: 1.82,
      damage_severity: item.sev,
      source: 'mediapipe-edge-harness',
      timestamp: telemetry.timestampIso,
    });
  }
  return records;
}

/**
 * Creates fallback UAV telemetry for live global disaster coordinates when a
 * scenario preset override is not provided.
 */
export function createFallbackTelemetry(
  lat: number,
  lon: number,
  override?: UAVTelemetry
): UAVTelemetry {
  if (override) return override;
  return {
    lat,
    lon,
    altAGL: 80,
    yawDeg: 15,
    pitchDeg: -82,
    rollDeg: 0.3,
    timestampIso: new Date().toISOString(),
    gnssAccuracyM: 1.5,
    gimbalDriftDeg: 0.5,
  };
}

/**
 * Computes the header status pill label and style flag from pipeline execution
 * results or backend Gemini health metadata.
 */
export function summarizeEngineState(
  pipeline: PipelineExecutionResult | null,
  healthInfo: CommandHealthInfo | null
): EngineSummary {
  if (!pipeline) {
    if (healthInfo && !healthInfo.geminiConfigured) {
      return {
        isGemini: false,
        label:
          'Deterministic Spatial Fallback Ready (Set GEMINI_API_KEY for Live Gemini)',
      };
    }
    return {
      isGemini: true,
      label: healthInfo
        ? `Live Google Gemini Ready (${healthInfo.microModel} / ${healthInfo.orchestratorModel})`
        : 'Google Gemini 3.x Cascade Ready',
    };
  }

  const dispatchStep = pipeline.dispatch;
  if (dispatchStep.engine === 'Live Google Gemini') {
    return {
      isGemini: true,
      label: `Engine: Live Google Gemini (${dispatchStep.modelUsed} • ${dispatchStep.latencyMs}ms)`,
    };
  }
  return {
    isGemini: false,
    label: `Engine: Deterministic Spatial Fallback (Gemini Unavailable: ${dispatchStep.fallbackReason ?? 'Quota/Key'})`,
  };
}
