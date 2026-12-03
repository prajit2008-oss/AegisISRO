import { describe, expect, it } from 'vitest';
import { createInitialGisContext } from '@/lib/commandDefaults';
import {
  buildCsvReport,
  buildGeoJsonFeatureCollection,
  escapeCsvField,
} from '@/lib/exports';
import { buildPdfMissionReport } from '@/lib/pdfReport';
import { DEFAULT_RESOURCE_INVENTORY } from '@/lib/presets';
import type { DetectionRecord } from '@/types/aegis';

const SAMPLE_DETECTIONS: DetectionRecord[] = [
  {
    id: 'DET-001',
    object_class: 'person',
    raw_label: 'person',
    confidence: 0.91234,
    bbox_px: [270, 162, 28, 40],
    latitude: 12.975612,
    longitude: 80.220734,
    altitude_m: 0,
    positional_error_m: 1.82,
    damage_severity: 'Critical',
    source: 'mediapipe-edge-upload',
    timestamp: '2023-12-06T07:45:00.000Z',
  },
  {
    id: 'DET-002',
    object_class: 'vehicle',
    raw_label: 'car, "stranded"',
    confidence: 0.875,
    bbox_px: [430, 344, 72, 34],
    latitude: 12.9761,
    longitude: 80.2212,
    altitude_m: 0,
    positional_error_m: 2.04,
    damage_severity: 'Severe',
    source: 'mediapipe-edge-harness',
    timestamp: '2023-12-06T07:45:02.000Z',
  },
];

describe('RFC 7946 GeoJSON & RFC 4180 CSV Exports', () => {
  it('generates valid RFC 7946 FeatureCollection with required detection properties', () => {
    const fc = buildGeoJsonFeatureCollection(SAMPLE_DETECTIONS);

    expect(fc.type).toBe('FeatureCollection');
    expect(fc.features).toHaveLength(2);

    const first = fc.features[0]!;
    expect(first.type).toBe('Feature');
    expect(first.geometry.type).toBe('Point');
    expect(first.geometry.coordinates).toEqual([80.220734, 12.975612, 0]);
    expect(first.properties.object_class).toBe('person');
    expect(first.properties.bbox_px).toEqual([270, 162, 28, 40]);
    expect(first.properties.latitude).toBe(12.975612);
    expect(first.properties.longitude).toBe(80.220734);
    expect(first.properties.timestamp).toBe('2023-12-06T07:45:00.000Z');
  });

  it('properly escapes RFC 4180 CSV fields and includes all required columns', () => {
    expect(escapeCsvField('a,b')).toBe('"a,b"');
    expect(escapeCsvField('say "hi"')).toBe('"say ""hi"""');

    const csv = buildCsvReport(SAMPLE_DETECTIONS);
    const lines = csv.split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('object_class');
    expect(lines[0]).toContain('bbox_px');
    expect(lines[0]).toContain('latitude');
    expect(lines[0]).toContain('longitude');
    expect(lines[0]).toContain('timestamp');
    expect(lines[1]).toContain('"[270,162,28,40]"');
    expect(lines[2]).toContain('"car, ""stranded"""');
  });

  it('builds a valid PDF 1.4 mission report with situation context and detections', () => {
    const gisContext = createInitialGisContext(0);
    const pdfBytes = buildPdfMissionReport({
      gisContext,
      detections: SAMPLE_DETECTIONS,
      routes: [],
      inventory: DEFAULT_RESOURCE_INVENTORY,
      pipeline: null,
    });
    const decoded = new TextDecoder().decode(pdfBytes);
    expect(decoded.startsWith('%PDF-1.4')).toBe(true);
    expect(decoded).toContain('AEGIS-ISRO MISSION SITUATION REPORT');
    expect(decoded).toContain('Chennai Cyclone Michaung Urban Flood Basin');
    expect(decoded).toContain('DET-001');
    expect(decoded.trim().endsWith('%%EOF')).toBe(true);
  });
});
