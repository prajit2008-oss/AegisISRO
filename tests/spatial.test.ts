import { describe, expect, it } from 'vitest';
import {
  buildGeodesicRouteFallback,
  buildModeledFloodPolygon,
  computeDeterministicPriorityZones,
  doesRouteIntersectHazard,
  findNearestFacility,
} from '@/lib/spatialAnalysis';
import { getVerifiedSnapshotFacilities } from '@/lib/verifiedSnapshots';
import type { DetectionRecord, VerifiedGISContext } from '@/types/aegis';

describe('Turf.js Spatial Reasoning & Triage Prioritization', () => {
  const facilities = getVerifiedSnapshotFacilities(12.9756, 80.2207) ?? [];
  const floodPolygon = buildModeledFloodPolygon(
    12.9756,
    80.2207,
    6.4,
    2.1,
    'Flood'
  );

  const mockGis: VerifiedGISContext = {
    scenarioId: 'chennai-flood-2023',
    name: 'Chennai Cyclone Michaung Urban Flood Basin',
    hazardType: 'Flood',
    center: { lat: 12.9756, lon: 80.2207 },
    preDate: '2023-11-28',
    postDate: '2023-12-06',
    elevationM: 6.4,
    elevationSource: 'Open-Meteo 90m DEM',
    hydrology: {
      currentDischargeM3s: 145,
      meanDischargeM3s: 68,
      maxDischargeM3s: 210,
      dischargeRatio: 2.13,
      source: 'Open-Meteo GloFAS v4',
    },
    weather: {
      temperatureC: 27.1,
      currentPrecipitationMm: 14,
      windSpeedKmh: 34,
      sevenDayRainMm: 185,
      source: 'Open-Meteo Forecast',
    },
    facilities,
    facilitiesSource: 'Verified OSM Snapshot',
    floodPolygon,
    populationDensityNote: 'High density',
    sources: ['Open-Meteo', 'OSM'],
    fetchedAt: '2023-12-06T08:00:00.000Z',
  };

  it('finds the nearest verified hospital using Turf.js geodesic distance', () => {
    const nearest = findNearestFacility(12.9756, 80.2207, facilities, [
      'hospital',
    ]);
    expect(nearest).not.toBeNull();
    expect(nearest!.facility.type).toBe('hospital');
    expect(nearest!.distanceKm).toBeLessThan(2.0);
  });

  it('flags routes that cross the modeled SAR/DEM flood polygon', () => {
    const intersects = doesRouteIntersectHazard(
      [
        [80.2584, 13.0103], // Fortis Malar outside core
        [80.2207, 12.9756], // Center inside flood polygon
      ],
      floodPolygon
    );
    expect(intersects).toBe(true);

    const route = buildGeodesicRouteFallback(
      13.0103,
      80.2584,
      12.9756,
      80.2207,
      'Flood',
      floodPolygon
    );
    expect(route.intersectsFlood).toBe(true);
    expect(route.etaMin).toBeGreaterThan(0);
  });

  it('ranks priority zones descending by composite risk score', () => {
    const detections: DetectionRecord[] = [
      {
        id: 'DET-1',
        object_class: 'person',
        raw_label: 'person',
        confidence: 0.92,
        bbox_px: [200, 200, 30, 42],
        latitude: 12.9756,
        longitude: 80.2207,
        altitude_m: 0,
        positional_error_m: 1.7,
        damage_severity: 'Critical',
        source: 'mediapipe-edge-harness',
        timestamp: '2023-12-06T07:45:00.000Z',
      },
      {
        id: 'DET-2',
        object_class: 'vehicle',
        raw_label: 'car',
        confidence: 0.85,
        bbox_px: [400, 300, 60, 32],
        latitude: 12.984,
        longitude: 80.229,
        altitude_m: 0,
        positional_error_m: 1.9,
        damage_severity: 'Severe',
        source: 'mediapipe-edge-harness',
        timestamp: '2023-12-06T07:45:00.000Z',
      },
    ];

    const zones = computeDeterministicPriorityZones(mockGis, detections, []);
    expect(zones.length).toBeGreaterThanOrEqual(2);
    expect(zones[0]!.composite_score).toBeGreaterThanOrEqual(
      zones[1]!.composite_score
    );
    expect(zones[0]!.score_breakdown.life_safety).toBeLessThanOrEqual(40);
    expect(zones[0]!.score_breakdown.damage_severity).toBeLessThanOrEqual(35);
    expect(zones[0]!.score_breakdown.isolation_factor).toBeLessThanOrEqual(25);
  });
});
