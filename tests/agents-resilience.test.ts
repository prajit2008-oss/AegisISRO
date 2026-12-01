import { beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as pipelinePost } from '@/app/api/agents/pipeline/route';
import { GET as healthGet } from '@/app/api/health/route';
import { runFullAgentPipeline } from '@/agents/orchestrator';
import {
  clearAgentDedupCache,
  MICRO_AGENT_MODEL_CASCADE,
  ORCHESTRATOR_MODEL_CASCADE,
  sanitizeModelCascade,
} from '@/lib/geminiClient';
import { agentRateLimiter } from '@/lib/security';
import { buildModeledFloodPolygon } from '@/lib/spatialAnalysis';
import { getVerifiedSnapshotFacilities } from '@/lib/verifiedSnapshots';
import type { DetectionRecord, VerifiedGISContext } from '@/types/aegis';

const TEST_GIS: VerifiedGISContext = {
  scenarioId: 'chennai-test',
  name: 'Chennai Cyclone Michaung Urban Flood Basin',
  hazardType: 'Flood',
  center: { lat: 12.9756, lon: 80.2207 },
  preDate: '2023-11-28',
  postDate: '2023-12-06',
  elevationM: 6.4,
  elevationSource: 'Open-Meteo 90m DEM',
  hydrology: {
    currentDischargeM3s: 140,
    meanDischargeM3s: 70,
    maxDischargeM3s: 195,
    dischargeRatio: 2.0,
    source: 'Open-Meteo GloFAS v4',
  },
  weather: {
    temperatureC: 27,
    currentPrecipitationMm: 12,
    windSpeedKmh: 30,
    sevenDayRainMm: 165,
    source: 'Open-Meteo Forecast',
  },
  facilities: getVerifiedSnapshotFacilities(12.9756, 80.2207) ?? [],
  facilitiesSource: 'Verified OSM Snapshot',
  floodPolygon: buildModeledFloodPolygon(12.9756, 80.2207, 6.4, 2.0, 'Flood'),
  populationDensityNote: 'Urban basin',
  sources: ['OSM', 'Open-Meteo'],
  fetchedAt: '2023-12-06T08:00:00.000Z',
};

const TEST_DETECTIONS: DetectionRecord[] = [
  {
    id: 'DET-001',
    object_class: 'person',
    raw_label: 'person',
    confidence: 0.91,
    bbox_px: [270, 162, 28, 40],
    latitude: 12.9756,
    longitude: 80.2207,
    altitude_m: 0,
    positional_error_m: 1.8,
    damage_severity: 'Critical',
    source: 'mediapipe-edge-harness',
    timestamp: '2023-12-06T07:45:00.000Z',
  },
];

describe('5-Micro-Agent Resilience & Model Cascade', () => {
  beforeEach(() => {
    clearAgentDedupCache();
  });

  it('never uses deprecated gemini-2.0 or gemini-2.5 models in cascades', () => {
    for (const model of [
      ...MICRO_AGENT_MODEL_CASCADE,
      ...ORCHESTRATOR_MODEL_CASCADE,
    ]) {
      expect(model).not.toMatch(/^gemini-(2\.0|2\.5|1\.5)/);
    }

    const sanitized = sanitizeModelCascade([
      'gemini-2.0-flash',
      'gemini-2.5-pro',
      'gemini-3.6-flash',
    ]);
    expect(sanitized).toEqual(['gemini-3.6-flash']);
  });

  it('automatically fails over from 429 rate-limited primary model to backup Gemini model', async () => {
    const calledModels: string[] = [];

    const pipeline = await runFullAgentPipeline(
      {
        gisContext: TEST_GIS,
        detections: TEST_DETECTIONS,
        routes: [],
        inventory: {
          rescueBoats: 6,
          ambulances: 4,
          reconUavs: 2,
          medicalTeams: 3,
          reliefKits: 200,
        },
        bypassCache: true,
      },
      {
        apiKeys: ['test-key-1'],
        retryDelayMs: 0,
        generateFn: async ({ model }) => {
          calledModels.push(model);
          if (model === 'gemini-3.5-flash-lite' || model === 'gemini-3.8-flash') {
            const err = new Error('429 RESOURCE_EXHAUSTED');
            (err as Error & { status?: number }).status = 429;
            throw err;
          }

          if (model === 'gemini-3.6-flash') {
            // Return valid JSON depending on which agent schema is requested
            // We detect by checking which keys might match; easiest is returning a union or checking call order
            return JSON.stringify({
              detected_summary: {
                person: 1,
                vehicle: 0,
                building: 0,
                boat: 0,
                other: 0,
                total: 1,
              },
              visual_hazards: [
                {
                  tag: 'Flooded Street',
                  severity: 'Critical',
                  confidence: 0.9,
                  evidence: 'Person detected at 12.9756, 80.2207',
                },
              ],
              change_detection_notes: 'Pre/post flood shift observed.',
              data_confidence_score: 88,
              // Spatial fields
              accessible_facilities: [
                {
                  name: 'Prashanth Super Speciality Hospital, Velachery',
                  type: 'hospital',
                  distance_km: 0.56,
                  eta_min: 4,
                  status: 'Accessible',
                },
              ],
              blocked_or_at_risk_corridors: [
                {
                  corridor_name: 'Velachery Main Rd',
                  risk_reason: 'Flood polygon overlap',
                  intersects_hazard: true,
                },
              ],
              isolated_hotspots: [
                {
                  lat: 12.9756,
                  lon: 80.2207,
                  nearest_facility: 'Prashanth Super Speciality Hospital, Velachery',
                  isolation_reason: 'Inside modeled SAR extent',
                },
              ],
              spatial_summary: '1 hospital reachable.',
              // Damage fields
              overall_severity: 'Severe',
              flood_or_hazard_index: 76,
              infrastructure_impacts: [
                {
                  asset_type: 'Roads',
                  status: 'Inundated',
                  reasoning: '2.0x GloFAS discharge ratio.',
                },
              ],
              telemetry_evidence: [
                {
                  metric: 'Discharge Ratio',
                  value: '2.0x',
                  source: 'Open-Meteo GloFAS v4',
                },
              ],
              // Triage fields
              priority_zones: [
                {
                  zone_id: 'ZONE-1',
                  label: 'Velachery Core',
                  lat: 12.9756,
                  lon: 80.2207,
                  priority_level: 'Critical',
                  composite_score: 84,
                  score_breakdown: {
                    life_safety: 34,
                    damage_severity: 30,
                    isolation_factor: 20,
                  },
                  explainable_rationale: 'High life-safety and flood index.',
                },
              ],
              // Dispatch fields
              mission_commander_brief: 'Deploy rescue boats to ZONE-1.',
              deployment_orders: [
                {
                  order_id: 'ORD-01',
                  unit_type: 'NDRF Rescue Boats',
                  units_assigned: 4,
                  origin_facility: 'Guindy Fire & Rescue Station',
                  target_zone_id: 'ZONE-1',
                  target_coords: [12.9756, 80.2207],
                  route_eta_min: 11,
                  action_steps: ['Launch boats from Guindy staging hub.'],
                  explainability_why: 'ZONE-1 scored 84/100 Critical.',
                },
              ],
              unmet_resource_gaps: [],
              isro_satellite_tasking_recommendation:
                'Task EOS-04 C-band SAR strip-map pass.',
            });
          }

          throw new Error('Unexpected model');
        },
      }
    );

    expect(calledModels).toContain('gemini-3.5-flash-lite');
    expect(calledModels).toContain('gemini-3.8-flash');
    expect(calledModels).toContain('gemini-3.6-flash');

    expect(pipeline.vision.engine).toBe('Live Google Gemini');
    expect(pipeline.vision.modelUsed).toBe('gemini-3.6-flash');
    expect(pipeline.dispatch.engine).toBe('Live Google Gemini');
    expect(pipeline.dispatch.modelUsed).toBe('gemini-3.6-flash');
  });

  it('recovers cleanly via Tier-4 deterministic Turf.js fallback when all Gemini models fail', async () => {
    const pipeline = await runFullAgentPipeline(
      {
        gisContext: TEST_GIS,
        detections: TEST_DETECTIONS,
        routes: [],
        inventory: {
          rescueBoats: 8,
          ambulances: 6,
          reconUavs: 3,
          medicalTeams: 5,
          reliefKits: 450,
        },
        bypassCache: true,
      },
      {
        apiKeys: [],
      }
    );

    expect(pipeline.vision.engine).toBe('Deterministic Spatial Fallback');
    expect(pipeline.damage.engine).toBe('Deterministic Spatial Fallback');
    expect(pipeline.spatial.engine).toBe('Deterministic Spatial Fallback');
    expect(pipeline.triage.engine).toBe('Deterministic Spatial Fallback');
    expect(pipeline.dispatch.engine).toBe('Deterministic Spatial Fallback');

    expect(pipeline.vision.fallbackReason).toContain('GEMINI_API_KEY');
    expect(pipeline.triage.output.priority_zones.length).toBeGreaterThan(0);
    expect(
      pipeline.dispatch.output.deployment_orders.length
    ).toBeGreaterThan(0);
    expect(
      pipeline.dispatch.output.isro_satellite_tasking_recommendation
    ).toContain('EOS-04');
  });

  it('serves /api/health without leaking secrets and enforces /api/agents/pipeline validation', async () => {
    agentRateLimiter.reset();

    const healthRes = await healthGet();
    expect(healthRes.status).toBe(200);
    const healthBody = (await healthRes.json()) as {
      status: string;
      runtime: string;
      geminiConfigured: boolean;
      activeModels: { micro: string; orchestrator: string };
    };
    expect(healthBody.status).toBe('ok');
    expect(healthBody.runtime).toBe('nextjs-vercel');
    expect(healthBody.activeModels.micro).not.toMatch(/^gemini-(2\.0|2\.5)/);
    expect(healthBody.activeModels.orchestrator).not.toMatch(
      /^gemini-(2\.0|2\.5)/
    );
    expect(JSON.stringify(healthBody)).not.toContain('AIza');

    const badReq = new NextRequest('http://localhost/api/agents/pipeline', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gisContext: { invalid: true } }),
    });
    const badRes = await pipelinePost(badReq);
    expect(badRes.status).toBe(400);
  });
});
