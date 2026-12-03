import type { DetectionRecord } from '@/types/aegis';

export interface GeoJSONFeature {
  type: 'Feature';
  id: string;
  geometry: {
    type: 'Point';
    coordinates: [number, number, number];
  };
  properties: {
    id: string;
    object_class: DetectionRecord['object_class'];
    raw_label: string;
    confidence: number;
    bbox_px: [number, number, number, number];
    latitude: number;
    longitude: number;
    altitude_m: number;
    positional_error_m: number;
    damage_severity: DetectionRecord['damage_severity'];
    source: DetectionRecord['source'];
    timestamp: string;
  };
}

export interface GeoJSONFeatureCollection {
  type: 'FeatureCollection';
  name: string;
  generatedAt: string;
  features: GeoJSONFeature[];
}

/**
 * Serializes georeferenced detections into a strict RFC 7946 GeoJSON FeatureCollection.
 */
export function buildGeoJsonFeatureCollection(
  detections: DetectionRecord[],
  collectionName = 'aegis-isro-georeferenced-detections'
): GeoJSONFeatureCollection {
  return {
    type: 'FeatureCollection',
    name: collectionName,
    generatedAt: new Date().toISOString(),
    features: detections.map((det) => ({
      type: 'Feature',
      id: det.id,
      geometry: {
        type: 'Point',
        coordinates: [det.longitude, det.latitude, det.altitude_m],
      },
      properties: {
        id: det.id,
        object_class: det.object_class,
        raw_label: det.raw_label,
        confidence: Number(det.confidence.toFixed(4)),
        bbox_px: det.bbox_px,
        latitude: det.latitude,
        longitude: det.longitude,
        altitude_m: det.altitude_m,
        positional_error_m: det.positional_error_m,
        damage_severity: det.damage_severity,
        source: det.source,
        timestamp: det.timestamp,
      },
    })),
  };
}

/**
 * Escapes a single CSV field according to RFC 4180.
 */
export function escapeCsvField(value: string | number | boolean): string {
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

const CSV_HEADERS = [
  'id',
  'object_class',
  'raw_label',
  'bbox_px',
  'latitude',
  'longitude',
  'altitude_m',
  'confidence',
  'damage_severity',
  'positional_error_m',
  'source',
  'timestamp',
] as const;

/**
 * Serializes georeferenced detections into RFC 4180 CSV format.
 */
export function buildCsvReport(detections: DetectionRecord[]): string {
  const headerLine = CSV_HEADERS.join(',');
  const rows = detections.map((det) => {
    const bboxFormatted = `[${det.bbox_px.map((n) => Math.round(n)).join(',')}]`;
    const values = [
      det.id,
      det.object_class,
      det.raw_label,
      bboxFormatted,
      det.latitude,
      det.longitude,
      det.altitude_m,
      Number(det.confidence.toFixed(4)),
      det.damage_severity,
      det.positional_error_m,
      det.source,
      det.timestamp,
    ];
    return values.map(escapeCsvField).join(',');
  });

  return [headerLine, ...rows].join('\r\n');
}

export function triggerBrowserDownload(
  content: string | Blob | Uint8Array,
  filename: string,
  mimeType: string
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const blob =
    content instanceof Blob
      ? content
      : new Blob(
          [
            content instanceof Uint8Array
              ? content.slice().buffer
              : content,
          ],
          { type: mimeType }
        );
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
