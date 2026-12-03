import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as analyzeMediaPost } from '@/app/api/analyze-media/route';
import { POST as dispatchPlanPost } from '@/app/api/dispatch-plan/route';
import { GET as telemetryGet } from '@/app/api/telemetry/route';
import { getBaselineHubsForCoords, ZONE_PRESETS } from '@/lib/presets';
import type { DispatchPlan, TelemetryResponse, VisualAssessment } from '@/types/aegis';

describe('AegisResponse API Routes', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects out-of-range coordinates on GET /api/telemetry and falls back cleanly on timeouts', async () => {
    const badReq = new NextRequest('http://localhost/api/telemetry?lat=120&lon=80');
    const badRes = await telemetryGet(badReq);
    expect(badRes.status).toBe(400);

    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Simulated timeout'));

    const okReq = new NextRequest(
      'http://localhost/api/telemetry?lat=12.9756&lon=80.2207&zone=Chennai%20Flood'
    );
    const okRes = await telemetryGet(okReq);
    expect(okRes.status).toBe(200);

    const body = (await okRes.json()) as TelemetryResponse;
    expect(body.weather.condition).toBeTruthy();
    expect(body.hubs.length).toBeGreaterThan(0);
    expect(body.routes.length).toBeGreaterThan(0);
    expect(body.routes[0]!.roadKm).toBe(body.hubs[0]!.distanceKm);
  });

  it('rejects oversized frame payloads cleanly in POST /api/analyze-media and returns structured assessment', async () => {
    const bigPayload = JSON.stringify({
      zoneName: 'Chennai Flood',
      lat: 12.97,
      lon: 80.22,
      mediaKind: 'video',
      frames: [
        {
          timestampSec: 0.5,
          mimeType: 'image/jpeg',
          dataUrl: `data:image/jpeg;base64,${'A'.repeat(700_000)}`,
        },
      ],
    });
    const bigReq = new NextRequest('http://localhost/api/analyze-media', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: bigPayload,
    });
    const bigRes = await analyzeMediaPost(bigReq);
    expect(bigRes.status).toBe(413);

    const validReq = new NextRequest('http://localhost/api/analyze-media', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        zoneName: 'Chennai Flood Zone',
        lat: 12.9756,
        lon: 80.2207,
        mediaKind: 'image',
        frames: [
          {
            timestampSec: 0,
            mimeType: 'image/jpeg',
            dataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==',
          },
        ],
      }),
    });
    const validRes = await analyzeMediaPost(validReq);
    expect(validRes.status).toBe(200);
    const { assessment } = (await validRes.json()) as {
      assessment: VisualAssessment;
    };
    expect(assessment.framesAnalyzed).toBe(1);
    expect(assessment.summary.length).toBeGreaterThan(5);
  });

  it('computes accurate resource shortages in POST /api/dispatch-plan tied to real hubs', async () => {
    const center = ZONE_PRESETS[0]!.center;
    const baseline = getBaselineHubsForCoords(center)!;

    const req = new NextRequest('http://localhost/api/dispatch-plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        zoneName: ZONE_PRESETS[0]!.name,
        lat: center.lat,
        lon: center.lon,
        weather: {
          temperatureC: 27.5,
          precipitationMm: 22.0,
          windSpeedKmh: 48.0,
          condition: 'Heavy Rain Showers',
          source: 'Open-Meteo Live',
          updatedAt: '2026-12-03T12:00:00Z',
        },
        hubs: baseline.hubs,
        visualAssessment: {
          isDisaster: true,
          hazardType: 'Flood',
          severity: 'Critical',
          confidencePct: 92,
          summary: 'Severe street flooding with trapped vehicles.',
          exposedPeopleEstimate: 40,
          affectedInfrastructure: ['Submerged road', 'Parked vehicles'],
          recommendedAction: 'Deploy boats immediately.',
          framesAnalyzed: 3,
          engineUsed: 'Gemini (gemini-3.5-flash-lite)',
          analyzedAt: '2026-12-03T12:00:00Z',
        },
        inventory: {
          rescueBoats: 1,
          ambulances: 1,
          medicalTeams: 0,
          reliefKits: 50,
        },
      }),
    });

    const res = await dispatchPlanPost(req);
    expect(res.status).toBe(200);
    const { plan } = (await res.json()) as { plan: DispatchPlan };

    expect(plan.overallRiskScore).toBeGreaterThanOrEqual(78);
    expect(plan.priorityLevel).toBe('Critical');
    expect(plan.shortages.length).toBeGreaterThanOrEqual(3);
    const boatShortage = plan.shortages.find((s) => s.resource === 'Rescue Boats');
    expect(boatShortage).toBeDefined();
    expect(boatShortage!.deficit).toBe(boatShortage!.required - 1);
    expect(
      baseline.hubs.some((h) => h.name === plan.orders[0]!.originHubName)
    ).toBe(true);
  });
});
