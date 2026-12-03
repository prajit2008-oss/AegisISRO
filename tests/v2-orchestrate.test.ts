import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_INVENTORY } from '@/lib/presets';
import type {
  AgentStreamEvent,
  AuditAgentOutput,
  DispatchAgentOutput,
  IsroAgentOutput,
  VisionAgentOutput,
} from '@/lib/types';

vi.mock('@/lib/geminiClient', async () => {
  const actual = await vi.importActual<typeof import('@/lib/geminiClient')>(
    '@/lib/geminiClient'
  );
  return {
    ...actual,
    runGeminiStructured: vi.fn(),
  };
});

async function readNdjsonStream(response: Response): Promise<AgentStreamEvent[]> {
  const text = await response.text();
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line) as AgentStreamEvent);
}

describe('AegisISRO DEOC Live Telemetry, Geocoding & 5-Agent API', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('merges Open-Meteo weather + 6h forecast, GloFAS discharge, DEM elevation, and falls back cleanly on OSRM/Overpass timeout', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (urlInput) => {
      const url = String(urlInput);
      if (url.includes('api.open-meteo.com/v1/forecast')) {
        return new Response(
          JSON.stringify({
            current: {
              time: '2026-12-03T14:00',
              temperature_2m: 31.2,
              precipitation: 4.5,
              wind_speed_10m: 14.5,
              cloud_cover: 64,
              weather_code: 63,
            },
            hourly: {
              time: ['2026-12-03T14:00', '2026-12-03T15:00'],
              precipitation: [4.5, 8.0],
              wind_speed_10m: [14.5, 22.0],
            },
          }),
          { status: 200 }
        );
      }
      if (url.includes('flood-api.open-meteo.com')) {
        return new Response(
          JSON.stringify({
            daily: { river_discharge: [12, 12, 12, 28.5] },
          }),
          { status: 200 }
        );
      }
      if (url.includes('api.open-meteo.com/v1/elevation')) {
        return new Response(
          JSON.stringify({ elevation: [5, 11, 12, 9, 8, 10, 7] }),
          { status: 200 }
        );
      }
      throw new Error('Upstream unavailable in offline test');
    });

    const { GET } = await import('@/app/api/telemetry/route');
    const req = new NextRequest(
      'http://localhost/api/telemetry?lat=12.9756&lon=80.2207&zone=Chennai&hazard=Flood'
    );
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.weather.cloudCoverPct).toBe(64);
    expect(body.weather.forecastRain6hMm).toBe(12.5);
    expect(body.hydrology.elevationM).toBe(5);
    expect(body.hydrology.floodRiskBand).toBe('Alert');
    expect(body.hubsSource).toBe('Verified Baseline Directory');
    expect(body.routingSource).toBe('Estimated Corridor');
  });

  it('parses direct WGS84 coordinates in geocodeLocationQuery without network', async () => {
    const { geocodeLocationQuery } = await import('@/lib/telemetryService');
    const hits = await geocodeLocationQuery('16.5062, 80.6480');
    expect(hits).toHaveLength(1);
    expect(hits[0]?.lat).toBe(16.5062);
    expect(hits[0]?.lon).toBe(80.648);
  });

  it('streams all 5 agents for Wildfire frames and couples Fire Tenders only', async () => {
    const { runGeminiStructured } = await import('@/lib/geminiClient');
    const mockGemini = vi.mocked(runGeminiStructured);

    mockGemini
      .mockResolvedValueOnce({
        engineUsed: 'gemini-3.5-flash-lite',
        data: {
          isDisaster: true,
          hazardType: 'Wildfire',
          severity: 'Severe',
          confidencePct: 92,
          hazardCoveragePct: 60,
          exposedPeopleEstimate: 8,
          exposedVehiclesEstimate: 3,
          summary: 'Brush fire advancing near industrial perimeter.',
          timelineProgression: 'Flame front spreads eastward across keyframes.',
          affectedInfrastructure: ['Storage Yard Fence'],
          recommendedImmediateAction: 'Dispatch fire tenders & water bowsers.',
          detections: [
            {
              id: 'det-1',
              label: 'active flame plume',
              category: 'hazard',
              confidencePct: 93,
              frameIndex: 0,
              box_2d: [220, 180, 740, 620],
            },
          ],
        },
      })
      .mockResolvedValueOnce({
        engineUsed: 'gemini-3.5-flash-lite',
        data: {
          commanderBrief:
            'Deploy Fire Tenders and Water Tankers immediately to Guindy firebreak.',
          orderInstructions: [],
        },
      });

    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Offline test'));

    const { POST } = await import('@/app/api/orchestrate/route');
    const req = new NextRequest('http://localhost/api/orchestrate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        zoneName: 'Guindy Industrial Sector',
        lat: 13.0067,
        lon: 80.2206,
        defaultHazard: 'Flood',
        mediaKind: 'video',
        avgMotionScore: 22,
        frames: [
          {
            index: 0,
            timestampSec: 0,
            mimeType: 'image/jpeg',
            dataUrl: `data:image/jpeg;base64,${Buffer.from('frame0').toString('base64')}`,
          },
        ],
        inventory: DEFAULT_INVENTORY,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const events = await readNdjsonStream(res);

    const completes = events.filter((e) => e.type === 'agent_complete');
    expect(completes.map((e) => e.agentId)).toEqual([
      'vision',
      'geospatial',
      'dispatch',
      'isro',
      'audit',
    ]);

    const visionOut = completes[0]!.payload as VisionAgentOutput;
    const dispatchOut = completes[2]!.payload as DispatchAgentOutput;
    const isroOut = completes[3]!.payload as IsroAgentOutput;
    const auditOut = completes[4]!.payload as AuditAgentOutput;

    expect(visionOut.hazardType).toBe('Wildfire');
    expect(visionOut.isTelemetryOnly).toBe(false);
    expect(dispatchOut.orders.some((o) => o.resourceKey === 'fireTenders')).toBe(true);
    expect(dispatchOut.orders.some((o) => o.resourceKey === 'rescueBoats')).toBe(false);
    expect(isroOut.sensorMode).toContain('Thermal Hotspot');
    expect(auditOut.auditorVerdict).toBe('VERIFIED');
  });

  it('does not fabricate visual headcount in telemetry-only mode and halts non-disaster media', async () => {
    const { POST } = await import('@/app/api/orchestrate/route');
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Offline test'));

    const telemetryOnlyReq = new NextRequest('http://localhost/api/orchestrate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        zoneName: 'Chennai — Velachery',
        lat: 12.9756,
        lon: 80.2207,
        defaultHazard: 'Flood',
        mediaKind: 'none',
        avgMotionScore: 0,
        frames: [],
        inventory: DEFAULT_INVENTORY,
      }),
    });
    const telemetryRes = await POST(telemetryOnlyReq);
    const telemetryEvents = await readNdjsonStream(telemetryRes);
    const telemetryVision = telemetryEvents.find(
      (e) => e.type === 'agent_complete' && e.agentId === 'vision'
    );
    const visionPayload = (
      telemetryVision as Extract<AgentStreamEvent, { type: 'agent_complete' }>
    ).payload as VisionAgentOutput;
    expect(visionPayload.isTelemetryOnly).toBe(true);
    expect(visionPayload.confidencePct).toBe(0);
    expect(visionPayload.exposedPeopleEstimate).toBe(0);

    const { runGeminiStructured } = await import('@/lib/geminiClient');
    vi.mocked(runGeminiStructured).mockResolvedValueOnce({
      engineUsed: 'gemini-3.5-flash-lite',
      data: {
        isDisaster: false,
        rejectionReason: 'Indoor desk with no disaster.',
        hazardType: 'None',
        severity: 'None',
        confidencePct: 97,
        hazardCoveragePct: 0,
        exposedPeopleEstimate: 1,
        exposedVehiclesEstimate: 0,
        summary: 'Normal indoor office.',
        timelineProgression: 'No progression.',
        affectedInfrastructure: [],
        recommendedImmediateAction: 'Stand down.',
        detections: [],
      },
    });

    const nonDisasterReq = new NextRequest('http://localhost/api/orchestrate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        zoneName: 'Chennai — Velachery',
        lat: 12.9756,
        lon: 80.2207,
        defaultHazard: 'Flood',
        mediaKind: 'image',
        avgMotionScore: 0,
        frames: [
          {
            index: 0,
            timestampSec: 0,
            mimeType: 'image/jpeg',
            dataUrl: `data:image/jpeg;base64,${Buffer.from('office').toString('base64')}`,
          },
        ],
        inventory: DEFAULT_INVENTORY,
      }),
    });
    const ndRes = await POST(nonDisasterReq);
    const ndEvents = await readNdjsonStream(ndRes);
    const auditOut = (
      ndEvents.find(
        (e) => e.type === 'agent_complete' && e.agentId === 'audit'
      ) as Extract<AgentStreamEvent, { type: 'agent_complete' }>
    ).payload as AuditAgentOutput;
    expect(auditOut.auditorVerdict).toBe('NON_DISASTER_HALT');
  });
});
