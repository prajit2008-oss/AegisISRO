import { describe, expect, it } from 'vitest';
import { runGeminiStructured } from '@/lib/geminiClient';
import {
  buildRouteLine,
  computeHaversineKm,
  estimateRoadEtaMin,
  prioritizeHubsForHazard,
} from '@/lib/geoUtils';
import { buildCoupledDispatchPlan } from '@/lib/hazardResources';
import { buildAegisPdfDoc } from '@/lib/pdfGenerator';
import { DEFAULT_INVENTORY, getBaselineHubsForCoords } from '@/lib/presets';
import type { EmergencyHub, TelemetryResponse, VisionAgentOutput } from '@/lib/types';
import {
  computeSceneCutSafeMotion,
  estimateDataUrlBytes,
  validateMediaFile,
} from '@/lib/videoProcessor';

describe('AegisISRO v2 Core Geospatial, Dispatch & Vision Math', () => {
  it('computes Haversine distances and 1.35x road ETA accurately', () => {
    const straightKm = computeHaversineKm(12.9756, 80.2207, 13.0087, 80.2141);
    expect(straightKm).toBeGreaterThan(3);
    expect(straightKm).toBeLessThan(5);

    const { roadKm, etaMin } = estimateRoadEtaMin(straightKm);
    expect(roadKm).toBeCloseTo(straightKm * 1.35, 1);
    expect(etaMin).toBeGreaterThanOrEqual(2);
  });

  it('re-ranks hubs strictly based on detected hazard category', () => {
    const center = { lat: 12.9756, lon: 80.2207 };
    const hubs: EmergencyHub[] = [
      {
        id: 'shelter-1',
        name: 'Community Shelter',
        category: 'shelter',
        lat: 12.98,
        lon: 80.221,
        distanceKm: 0.5,
        etaMin: 3,
        relevanceScore: 50,
        source: 'Test',
      },
      {
        id: 'fire-1',
        name: 'Guindy Fire Station',
        category: 'fire_station',
        lat: 12.981,
        lon: 80.222,
        distanceKm: 0.7,
        etaMin: 3,
        relevanceScore: 50,
        source: 'Test',
      },
    ];

    const wildfireRanked = prioritizeHubsForHazard(hubs, 'Wildfire');
    expect(wildfireRanked[0]?.id).toBe('fire-1');

    const floodRanked = prioritizeHubsForHazard(hubs, 'Flood');
    expect(floodRanked[0]?.id).toBe('shelter-1');

    const route = buildRouteLine(wildfireRanked[0]!, center);
    expect(route.coordinates).toHaveLength(3);
    expect(route.roadKm).toBeGreaterThan(0);
  });

  it('couples Wildfire strictly to Fire Tenders & Water Tankers without Rescue Boats', () => {
    const center = { lat: 13.0067, lon: 80.2206 };
    const baseline = getBaselineHubsForCoords(center, 'Wildfire');
    const hubs = baseline?.hubs ?? [];
    const wildfireVision: VisionAgentOutput = {
      isDisaster: true,
      hazardType: 'Wildfire',
      severity: 'Severe',
      confidencePct: 91,
      hazardCoveragePct: 58,
      exposedPeopleEstimate: 12,
      exposedVehiclesEstimate: 4,
      summary: 'Active brush fire encroaching industrial treeline.',
      timelineProgression: 'Smoke column thickening from frame 1 to frame 8.',
      affectedInfrastructure: ['Perimeter Fencing'],
      recommendedImmediateAction: 'Deploy downwind firebreak tenders.',
      detections: [],
      framesAnalyzed: 8,
      engineUsed: 'gemini-3.5-flash-lite',
      avgMotionScore: 24,
    };

    const plan = buildCoupledDispatchPlan({
      hazardType: 'Wildfire',
      vision: wildfireVision,
      weather: {
        temperatureC: 35,
        precipitationMm: 0,
        windSpeedKmh: 22,
        cloudCoverPct: 18,
        condition: 'Clear Sky',
        source: 'Open-Meteo Live',
        updatedAt: new Date().toISOString(),
      },
      hubs,
      inventory: DEFAULT_INVENTORY,
    });

    const unitKeys = plan.orders.map((o) => o.resourceKey);
    expect(unitKeys).toContain('fireTenders');
    expect(unitKeys).toContain('waterTankers');
    expect(unitKeys).not.toContain('rescueBoats');
    expect(unitKeys).not.toContain('excavators');
  });

  it('flags exact resource shortages and emits 0 orders for Non-Disaster media', () => {
    const center = { lat: 12.9756, lon: 80.2207 };
    const baseline = getBaselineHubsForCoords(center, 'Flood');
    const hubs = baseline?.hubs ?? [];
    const severeFlood: VisionAgentOutput = {
      isDisaster: true,
      hazardType: 'Flood',
      severity: 'Critical',
      confidencePct: 95,
      hazardCoveragePct: 80,
      exposedPeopleEstimate: 40,
      exposedVehiclesEstimate: 10,
      summary: 'Severe urban street inundation.',
      timelineProgression: 'Water level steady across frames.',
      affectedInfrastructure: ['Main Arterial Road'],
      recommendedImmediateAction: 'Evacuate stranded motorists.',
      detections: [],
      framesAnalyzed: 4,
      engineUsed: 'gemini-3.5-flash-lite',
      avgMotionScore: 15,
    };

    const tightPlan = buildCoupledDispatchPlan({
      hazardType: 'Flood',
      vision: severeFlood,
      weather: {
        temperatureC: 27,
        precipitationMm: 18,
        windSpeedKmh: 28,
        cloudCoverPct: 85,
        condition: 'Heavy Rain Showers',
        source: 'Open-Meteo Live',
        updatedAt: new Date().toISOString(),
      },
      hubs,
      inventory: {
        ...DEFAULT_INVENTORY,
        rescueBoats: 1,
      },
    });

    const boatShortage = tightPlan.shortages.find(
      (s) => s.resourceKey === 'rescueBoats'
    );
    expect(boatShortage).toBeDefined();
    expect(boatShortage!.available).toBe(1);
    expect(boatShortage!.deficit).toBe(boatShortage!.required - 1);

    const nonDisasterPlan = buildCoupledDispatchPlan({
      hazardType: 'None',
      vision: { ...severeFlood, isDisaster: false, hazardType: 'None', severity: 'None' },
      weather: {
        temperatureC: 29,
        precipitationMm: 0,
        windSpeedKmh: 10,
        cloudCoverPct: 10,
        condition: 'Clear Sky',
        source: 'Open-Meteo Live',
        updatedAt: new Date().toISOString(),
      },
      hubs,
      inventory: DEFAULT_INVENTORY,
    });
    expect(nonDisasterPlan.orders).toHaveLength(0);
    expect(nonDisasterPlan.shortages).toHaveLength(0);
  });

  it('caps scene-cut full-frame jumps in motion scoring and validates files', () => {
    const frameA = new Uint8ClampedArray(16).fill(10);
    const frameJump = new Uint8ClampedArray(16).fill(240);
    expect(computeSceneCutSafeMotion(frameA, frameJump)).toBe(18);

    const frameMild = new Uint8ClampedArray(16).fill(22);
    expect(computeSceneCutSafeMotion(frameA, frameMild)).toBeLessThan(35);

    expect(
      validateMediaFile({ name: 'clip.mp4', type: 'video/mp4', size: 1024 }).ok
    ).toBe(true);
    expect(
      validateMediaFile({ name: 'bad.exe', type: 'application/x-msdownload', size: 1024 }).ok
    ).toBe(false);

    const sampleB64 = Buffer.from('hello-jpeg').toString('base64');
    expect(estimateDataUrlBytes(`data:image/jpeg;base64,${sampleB64}`)).toBe(10);
  });

  it('cascades from gemini-3.5-flash-lite to gemini-3.6-flash on upstream failure', async () => {
    const calledModels: string[] = [];
    const { z } = await import('zod');
    const { Type } = await import('@google/genai');

    const outcome = await runGeminiStructured({
      systemInstruction: 'Return JSON.',
      promptText: 'Test',
      overrideKeys: ['test-key-1'],
      responseSchema: {
        type: Type.OBJECT,
        properties: { ok: { type: Type.BOOLEAN } },
        required: ['ok'],
      },
      zodSchema: z.object({ ok: z.boolean() }),
      fallback: () => ({ ok: false }),
      overrideGenerate: async ({ model }) => {
        calledModels.push(model);
        if (model === 'gemini-3.5-flash-lite') {
          throw new Error('429 rate limited');
        }
        return JSON.stringify({ ok: true });
      },
    });

    expect(calledModels).toEqual(['gemini-3.5-flash-lite', 'gemini-3.6-flash']);
    expect(outcome.engineUsed).toBe('Gemini (gemini-3.6-flash)');
    expect(outcome.data.ok).toBe(true);
  });

  it('compiles a 2-page jsPDF executive brief cleanly', async () => {
    const center = { lat: 12.9756, lon: 80.2207 };
    const baseline = getBaselineHubsForCoords(center, 'Flood');
    const hubs = baseline?.hubs ?? [];
    const telemetry: TelemetryResponse = {
      zoneName: 'Chennai Flood Zone',
      center,
      weather: {
        temperatureC: 29,
        precipitationMm: 12,
        windSpeedKmh: 20,
        cloudCoverPct: 75,
        condition: 'Heavy Rain',
        source: 'Open-Meteo Live',
        updatedAt: new Date().toISOString(),
      },
      hubs,
      hubsSource: 'Verified District Baseline',
      routes: hubs.slice(0, 3).map((h) => buildRouteLine(h, center)),
    };

    const doc = await buildAegisPdfDoc({
      zoneName: telemetry.zoneName,
      center,
      telemetry,
      frames: [],
      pipeline: null,
    });
    expect(doc.getNumberOfPages()).toBe(2);
  });
});
