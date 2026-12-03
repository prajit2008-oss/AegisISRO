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

describe('AegisISRO v2 Telemetry & 5-Agent Streaming API', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns Open-Meteo cloud cover and falls back cleanly on network abort', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            current: {
              temperature_2m: 31.2,
              precipitation: 0,
              wind_speed_10m: 14.5,
              cloud_cover: 64,
              weather_code: 3,
            },
          }),
          { status: 200 }
        )
      )
      .mockRejectedValueOnce(new Error('Overpass timeout'));

    const { GET } = await import('@/app/api/telemetry/route');
    const req = new NextRequest(
      'http://localhost/api/telemetry?lat=12.9756&lon=80.2207&zone=Chennai&hazard=Flood'
    );
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.weather.cloudCoverPct).toBe(64);
    expect(body.weather.source).toBe('Open-Meteo Live');
    expect(body.hubs.length).toBeGreaterThan(0);
    expect(body.hubsSource).toBe('Verified Baseline Directory');
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('streams all 5 agents for a Wildfire video and couples Fire Tenders only', async () => {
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
    expect(dispatchOut.orders.some((o) => o.resourceKey === 'fireTenders')).toBe(true);
    expect(dispatchOut.orders.some((o) => o.resourceKey === 'rescueBoats')).toBe(false);
    expect(isroOut.sensorMode).toContain('Thermal Hotspot');
    expect(auditOut.auditorVerdict).toBe('VERIFIED');
  });

  it('halts dispatch and marks NON_DISASTER_HALT when Agent 1 rejects non-disaster media', async () => {
    const { runGeminiStructured } = await import('@/lib/geminiClient');
    const mockGemini = vi.mocked(runGeminiStructured);

    mockGemini.mockResolvedValueOnce({
      engineUsed: 'gemini-3.5-flash-lite',
      data: {
        isDisaster: false,
        rejectionReason: 'Clip shows an indoor office hallway with no emergency.',
        hazardType: 'None',
        severity: 'None',
        confidencePct: 97,
        hazardCoveragePct: 0,
        exposedPeopleEstimate: 1,
        exposedVehiclesEstimate: 0,
        summary: 'Normal indoor scene — no disaster present.',
        timelineProgression: 'No hazard progression detected.',
        affectedInfrastructure: [],
        recommendedImmediateAction: 'Stand down — verify media source.',
        detections: [],
      },
    });

    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Offline test'));

    const { POST } = await import('@/app/api/orchestrate/route');
    const req = new NextRequest('http://localhost/api/orchestrate', {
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

    const res = await POST(req);
    const events = await readNdjsonStream(res);
    const completes = events.filter((e) => e.type === 'agent_complete');
    const dispatchOut = completes[2]!.payload as DispatchAgentOutput;
    const isroOut = completes[3]!.payload as IsroAgentOutput;
    const auditOut = completes[4]!.payload as AuditAgentOutput;

    expect(dispatchOut.orders).toHaveLength(0);
    expect(isroOut.swathPriorityKm2).toBe(0);
    expect(auditOut.auditorVerdict).toBe('NON_DISASTER_HALT');
  });
});
