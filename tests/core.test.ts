import { describe, expect, it } from 'vitest';
import {
  buildRouteLine,
  computeHaversineKm,
  estimateRoadEtaMin,
  isValidWgs84,
} from '@/lib/geoUtils';
import { runGeminiStructured } from '@/lib/geminiClient';
import {
  estimateDataUrlBytes,
  validateClientMediaFile,
} from '@/lib/mediaExtractor';
import { buildExecutivePdfDoc } from '@/lib/pdfExport';
import {
  DEFAULT_INVENTORY,
  getBaselineHubsForCoords,
  ZONE_PRESETS,
} from '@/lib/presets';
import { z } from 'zod';
import { Type } from '@google/genai';

describe('Geospatial Math & Baseline Presets', () => {
  it('computes accurate Haversine distances and road-factored ETAs', () => {
    const straightKm = computeHaversineKm(12.9756, 80.2207, 13.0087, 80.2141);
    expect(straightKm).toBeGreaterThan(3.5);
    expect(straightKm).toBeLessThan(4.2);

    const { roadKm, etaMin } = estimateRoadEtaMin(straightKm);
    expect(roadKm).toBeCloseTo(Number((straightKm * 1.35).toFixed(2)), 2);
    expect(etaMin).toBeGreaterThanOrEqual(5);

    expect(isValidWgs84(12.9756, 80.2207)).toBe(true);
    expect(isValidWgs84(95, 80.2)).toBe(false);
    expect(isValidWgs84(12.9, 185)).toBe(false);
  });

  it('keeps hub distanceKm and route roadKm mathematically synchronized', () => {
    const chennai = ZONE_PRESETS[0]!;
    const baseline = getBaselineHubsForCoords(chennai.center);
    expect(baseline).not.toBeNull();
    expect(baseline!.hubs.length).toBeGreaterThanOrEqual(5);
    expect(baseline!.routes).toHaveLength(4);

    const firstHub = baseline!.hubs[0]!;
    const firstRoute = baseline!.routes[0]!;
    expect(firstRoute.hubId).toBe(firstHub.id);
    expect(firstRoute.roadKm).toBe(firstHub.distanceKm);
    expect(firstRoute.etaMin).toBe(firstHub.etaMin);

    const built = buildRouteLine(firstHub, chennai.center);
    expect(built.coordinates).toHaveLength(3);
  });
});

describe('Media Keyframe Validation & PDF Export', () => {
  it('validates media files including empty-MIME mp4 uploads and rejects executables', () => {
    expect(
      validateClientMediaFile({ name: 'flood.mp4', type: '', size: 4_000_000 })
    ).toEqual({ ok: true, kind: 'video' });

    expect(
      validateClientMediaFile({
        name: 'drone.jpg',
        type: 'image/jpeg',
        size: 512_000,
      })
    ).toEqual({ ok: true, kind: 'image' });

    expect(
      validateClientMediaFile({
        name: 'bad.exe',
        type: 'application/x-msdownload',
        size: 1024,
      }).ok
    ).toBe(false);

    expect(estimateDataUrlBytes('data:image/jpeg;base64,AAAA')).toBe(3);
  });

  it('generates a clean jsPDF Situation Report containing zone & weather details', () => {
    const baseline = getBaselineHubsForCoords(ZONE_PRESETS[0]!.center)!;
    const doc = buildExecutivePdfDoc({
      telemetry: {
        zoneName: ZONE_PRESETS[0]!.name,
        center: ZONE_PRESETS[0]!.center,
        weather: {
          temperatureC: 30.2,
          precipitationMm: 14.5,
          windSpeedKmh: 22.0,
          condition: 'Moderate Rain',
          source: 'Open-Meteo Live',
          updatedAt: '2026-12-03T12:00:00Z',
        },
        hubs: baseline.hubs,
        hubsSource: 'Verified Baseline Directory',
        routes: baseline.routes,
      },
      assessment: {
        isDisaster: true,
        hazardType: 'Flood',
        severity: 'Severe',
        confidencePct: 91,
        summary: 'Waterlogged residential street with stranded passenger vehicles.',
        exposedPeopleEstimate: 18,
        affectedInfrastructure: ['Arterial Road', 'Ground-floor Shops'],
        recommendedAction: 'Dispatch shallow-draft rescue boats immediately.',
        framesAnalyzed: 4,
        engineUsed: 'Gemini (gemini-3.5-flash-lite)',
        analyzedAt: '2026-12-03T12:01:00Z',
      },
      inventory: DEFAULT_INVENTORY,
      dispatchPlan: null,
    });

    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(1);
    const out = doc.output('arraybuffer');
    expect(out.byteLength).toBeGreaterThan(1000);
  });
});

describe('Gemini Resilience Helper', () => {
  it('falls back cleanly from gemini-3.5-flash-lite to gemini-3.6-flash', async () => {
    const calls: string[] = [];
    const result = await runGeminiStructured({
      systemInstruction: 'Return JSON.',
      promptText: 'Test',
      responseSchema: {
        type: Type.OBJECT,
        properties: { status: { type: Type.STRING } },
        required: ['status'],
      },
      zodSchema: z.object({ status: z.string() }),
      fallback: () => ({ status: 'fallback' }),
      overrideKeys: ['test-key'],
      overrideGenerate: async ({ model }) => {
        calls.push(model);
        if (model === 'gemini-3.5-flash-lite') {
          throw new Error('429 Rate Limited');
        }
        return JSON.stringify({ status: 'ok-from-3.6' });
      },
    });

    expect(calls).toEqual(['gemini-3.5-flash-lite', 'gemini-3.6-flash']);
    expect(result.engineUsed).toBe('Gemini (gemini-3.6-flash)');
    expect(result.data.status).toBe('ok-from-3.6');
  });
});
