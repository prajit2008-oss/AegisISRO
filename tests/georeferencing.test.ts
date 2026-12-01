import { describe, expect, it } from 'vitest';
import {
  buildGroundControlPoints,
  DEFAULT_CAMERA_INTRINSICS,
  evaluateGeoreferencingAccuracy,
  georeferenceBbox,
  georeferencePixel,
  haversineDistanceMeters,
  projectWorldToPixel,
} from '@/lib/georeferencing';
import { getVerifiedSnapshotFacilities } from '@/lib/verifiedSnapshots';
import type { UAVTelemetry } from '@/types/aegis';

const CHENNAI_TELEMETRY: UAVTelemetry = {
  lat: 12.9756,
  lon: 80.2207,
  altAGL: 80,
  yawDeg: 0,
  pitchDeg: -90,
  rollDeg: 0,
  timestampIso: '2023-12-06T07:45:00.000Z',
  gnssAccuracyM: 1.5,
  gimbalDriftDeg: 0.5,
};

describe('3D Pinhole Georeferencing Engine', () => {
  it('projects nadir principal point directly to UAV GNSS coordinate', () => {
    const res = georeferencePixel(
      DEFAULT_CAMERA_INTRINSICS.cx,
      DEFAULT_CAMERA_INTRINSICS.cy,
      DEFAULT_CAMERA_INTRINSICS,
      CHENNAI_TELEMETRY
    );

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const dist = haversineDistanceMeters(
      CHENNAI_TELEMETRY.lat,
      CHENNAI_TELEMETRY.lon,
      res.latitude,
      res.longitude
    );
    expect(dist).toBeLessThan(0.05);
    expect(res.east_m).toBeCloseTo(0, 3);
    expect(res.north_m).toBeCloseTo(0, 3);
  });

  it('projects oblique gimbal pitch and yaw accurately to East ground offset', () => {
    const oblique: UAVTelemetry = {
      ...CHENNAI_TELEMETRY,
      altAGL: 100,
      yawDeg: 90, // Facing East
      pitchDeg: -45, // 45 deg downward
      rollDeg: 0,
    };

    const res = georeferencePixel(
      DEFAULT_CAMERA_INTRINSICS.cx,
      DEFAULT_CAMERA_INTRINSICS.cy,
      DEFAULT_CAMERA_INTRINSICS,
      oblique
    );

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.east_m).toBeCloseTo(100, 1);
    expect(Math.abs(res.north_m)).toBeLessThan(0.2);
    expect(res.longitude).toBeGreaterThan(oblique.lon);
  });

  it('rejects rays pointing at or above the horizon cleanly', () => {
    const aboveHorizon: UAVTelemetry = {
      ...CHENNAI_TELEMETRY,
      pitchDeg: 5,
    };

    const res = georeferencePixel(
      DEFAULT_CAMERA_INTRINSICS.cx,
      DEFAULT_CAMERA_INTRINSICS.cy,
      DEFAULT_CAMERA_INTRINSICS,
      aboveHorizon
    );

    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toContain('horizon');
  });

  it('inverts pixel projection back to exact world coordinates', () => {
    const bbox: [number, number, number, number] = [420, 310, 80, 40];
    const oblique: UAVTelemetry = {
      ...CHENNAI_TELEMETRY,
      yawDeg: 28,
      pitchDeg: -75,
      rollDeg: 1.2,
    };
    const forward = georeferenceBbox(bbox, DEFAULT_CAMERA_INTRINSICS, oblique);
    expect(forward.ok).toBe(true);
    if (!forward.ok) return;

    const back = projectWorldToPixel(
      forward.latitude,
      forward.longitude,
      DEFAULT_CAMERA_INTRINSICS,
      oblique
    );
    expect(back.ok).toBe(true);
    if (!back.ok) return;

    expect(Math.abs(back.u - (bbox[0] + bbox[2] / 2))).toBeLessThan(0.25);
    expect(Math.abs(back.v - (bbox[1] + bbox[3]))).toBeLessThan(0.25);
  });

  it('proves Mean Positional Error (MPE) <= 10.0m across 10+ Chennai GCP benchmarks', () => {
    const facilities = getVerifiedSnapshotFacilities(12.9756, 80.2207) ?? [];
    const gcps = buildGroundControlPoints(12.9756, 80.2207, facilities);

    expect(gcps.length).toBeGreaterThanOrEqual(10);

    const benchmark = evaluateGeoreferencingAccuracy(
      gcps,
      DEFAULT_CAMERA_INTRINSICS,
      {
        ...CHENNAI_TELEMETRY,
        yawDeg: 18,
        pitchDeg: -82,
        rollDeg: 0.4,
      },
      {
        gnssNoiseM: 1.5,
        gimbalDriftDeg: 0.5,
        pixelJitterPx: 1.0,
      }
    );

    expect(benchmark.gcpCount).toBeGreaterThanOrEqual(10);
    expect(benchmark.mpe_m).toBeLessThanOrEqual(10.0);
    expect(benchmark.meetsTarget10m).toBe(true);
    expect(benchmark.ce95_m).toBeLessThanOrEqual(10.0);
  });

  it('proves Mean Positional Error (MPE) <= 10.0m across Wayanad landslide GCP benchmarks', () => {
    const facilities = getVerifiedSnapshotFacilities(11.491, 76.1665) ?? [];
    const gcps = buildGroundControlPoints(11.491, 76.1665, facilities);

    const benchmark = evaluateGeoreferencingAccuracy(
      gcps,
      DEFAULT_CAMERA_INTRINSICS,
      {
        lat: 11.491,
        lon: 76.1665,
        altAGL: 95,
        yawDeg: 35,
        pitchDeg: -78,
        rollDeg: -0.6,
        timestampIso: '2024-08-01T06:30:00.000Z',
      },
      {
        gnssNoiseM: 1.5,
        gimbalDriftDeg: 0.5,
        pixelJitterPx: 1.0,
      }
    );

    expect(benchmark.gcpCount).toBeGreaterThanOrEqual(10);
    expect(benchmark.mpe_m).toBeLessThanOrEqual(10.0);
    expect(benchmark.meetsTarget10m).toBe(true);
  });
});
