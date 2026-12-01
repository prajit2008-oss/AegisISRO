import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as singleAgentPost } from '@/app/api/agents/[agent]/route';
import { GET as contextGet } from '@/app/api/data/context/route';
import { POST as routePost } from '@/app/api/data/route/route';
import {
  convertBoxesToDetections,
  mapCocoLabelToAegisClass,
} from '@/lib/edgeDetectionHelpers';
import { DEFAULT_CAMERA_INTRINSICS } from '@/lib/georeferencing';
import { agentRateLimiter } from '@/lib/security';

describe('API Route Contracts & Edge Detection Helpers', () => {
  beforeEach(() => {
    agentRateLimiter.reset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects out-of-range coordinates in GET /api/data/context', async () => {
    const req = new NextRequest(
      'http://localhost/api/data/context?lat=999&lon=80.2207'
    );
    const res = await contextGet(req);
    expect(res.status).toBe(400);
  });

  it('returns Turf Geodesic Fallback when OSRM upstream fails in POST /api/data/route', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(
      new Error('Simulated network timeout')
    );

    const req = new NextRequest('http://localhost/api/data/route', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        origin: { lat: 12.9806, lon: 80.2216 },
        destination: { lat: 12.9756, lon: 80.2207 },
        hazardType: 'Flood',
      }),
    });

    const res = await routePost(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      distanceKm: number;
      durationMin: number;
      routingSource: string;
      geometry: { type: string; coordinates: [number, number][] };
    };
    expect(body.distanceKm).toBeGreaterThan(0);
    expect(body.durationMin).toBeGreaterThan(0);
    expect(body.routingSource).toBe('Turf Geodesic Fallback');
    expect(body.geometry.type).toBe('LineString');
  });

  it('returns 404 for unknown micro-agent and 429 when IP exceeds 30 req/min', async () => {
    const unknownReq = new NextRequest(
      'http://localhost/api/agents/nonexistent',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-real-ip': '10.1.1.5' },
        body: JSON.stringify({}),
      }
    );
    const unknownRes = await singleAgentPost(unknownReq, {
      params: Promise.resolve({ agent: 'nonexistent' }),
    });
    expect(unknownRes.status).toBe(404);

    // Exhaust remaining 29 requests on same IP
    for (let i = 0; i < 29; i++) {
      const req = new NextRequest('http://localhost/api/agents/vision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-real-ip': '10.1.1.5' },
        body: 'bad-json',
      });
      await singleAgentPost(req, {
        params: Promise.resolve({ agent: 'vision' }),
      });
    }

    const limitedReq = new NextRequest('http://localhost/api/agents/vision', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-real-ip': '10.1.1.5' },
      body: JSON.stringify({}),
    });
    const limitedRes = await singleAgentPost(limitedReq, {
      params: Promise.resolve({ agent: 'vision' }),
    });
    expect(limitedRes.status).toBe(429);
    expect(limitedRes.headers.get('Retry-After')).not.toBeNull();
  });

  it('maps COCO labels and projects edge boxes into georeferenced records', () => {
    expect(mapCocoLabelToAegisClass('person')).toBe('person');
    expect(mapCocoLabelToAegisClass('pickup truck')).toBe('vehicle');
    expect(mapCocoLabelToAegisClass('residential building')).toBe('building');

    const records = convertBoxesToDetections(
      [
        {
          originX: 600,
          originY: 320,
          width: 80,
          height: 40,
          label: 'person',
          score: 0.92,
        },
      ],
      'mediapipe-edge-upload',
      DEFAULT_CAMERA_INTRINSICS,
      {
        lat: 12.9756,
        lon: 80.2207,
        altAGL: 80,
        yawDeg: 0,
        pitchDeg: -90,
        rollDeg: 0,
        timestampIso: '2023-12-06T07:45:00.000Z',
      },
      'Flood'
    );

    expect(records).toHaveLength(1);
    expect(records[0]!.object_class).toBe('person');
    expect(records[0]!.damage_severity).toBe('Critical');
    expect(records[0]!.latitude).toBeCloseTo(12.9756, 3);
  });
});
