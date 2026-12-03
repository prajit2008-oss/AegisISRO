import { georeferenceBbox } from '@/lib/georeferencing';
import type {
  CameraIntrinsics,
  DetectionClass,
  DetectionRecord,
  SeverityLevel,
  UAVTelemetry,
  VerifiedGISContext,
} from '@/types/aegis';

export const EDGE_CANVAS_WIDTH = 1280;
export const EDGE_CANVAS_HEIGHT = 720;

export interface RawDetectorBox {
  originX: number;
  originY: number;
  width: number;
  height: number;
  label: string;
  score: number;
}

export type MediaPipeDetectorLike = {
  detect: (input: HTMLCanvasElement | HTMLImageElement | HTMLVideoElement) => {
    detections: Array<{
      boundingBox?: {
        originX: number;
        originY: number;
        width: number;
        height: number;
      };
      categories?: Array<{
        categoryName?: string;
        score?: number;
      }>;
    }>;
  };
  close?: () => void;
};

const BOX_COLORS: Record<DetectionClass, string> = {
  person: '#ef4444',
  vehicle: '#f59e0b',
  building: '#38bdf8',
  boat: '#22d3ee',
  other: '#a78bfa',
};

/**
 * Maps raw COCO object labels from EfficientDet-Lite0 into AegisISRO disaster classes.
 */
export function mapCocoLabelToAegisClass(label: string): DetectionClass {
  const lower = label.toLowerCase();
  if (lower.includes('person') || lower.includes('pedestrian')) return 'person';
  if (
    lower.includes('car') ||
    lower.includes('truck') ||
    lower.includes('bus') ||
    lower.includes('motorcycle') ||
    lower.includes('vehicle')
  ) {
    return 'vehicle';
  }
  if (lower.includes('boat') || lower.includes('ship')) return 'boat';
  if (
    lower.includes('house') ||
    lower.includes('building') ||
    lower.includes('roof') ||
    lower.includes('shelter')
  ) {
    return 'building';
  }
  return 'other';
}

/**
 * Derives baseline severity from object class and active hazard context.
 */
export function inferDetectionSeverity(
  cls: DetectionClass,
  hazardType: VerifiedGISContext['hazardType']
): SeverityLevel {
  if (cls === 'person') return 'Critical';
  if (cls === 'vehicle') return 'Severe';
  if (cls === 'building') {
    return hazardType === 'Landslide' || hazardType === 'Earthquake'
      ? 'Critical'
      : 'Moderate';
  }
  return 'Moderate';
}

/**
 * Runs a MediaPipe ObjectDetector on a canvas and normalizes detections into RawDetectorBox[].
 */
export function extractMediaPipeBoxes(
  detector: MediaPipeDetectorLike | null,
  canvas: HTMLCanvasElement
): RawDetectorBox[] {
  if (!detector) return [];
  try {
    const mp = detector.detect(canvas);
    return (mp.detections ?? [])
      .filter((d) => Boolean(d.boundingBox))
      .map((d) => ({
        originX: d.boundingBox!.originX,
        originY: d.boundingBox!.originY,
        width: d.boundingBox!.width,
        height: d.boundingBox!.height,
        label: d.categories?.[0]?.categoryName ?? 'object',
        score: d.categories?.[0]?.score ?? 0.5,
      }));
  } catch {
    return [];
  }
}

/**
 * Projects 2D pixel bounding boxes into georeferenced WGS84 DetectionRecord items.
 */
export function convertBoxesToDetections(
  boxes: RawDetectorBox[],
  source: DetectionRecord['source'],
  intrinsics: CameraIntrinsics,
  uavTelemetry: UAVTelemetry,
  hazardType: VerifiedGISContext['hazardType']
): DetectionRecord[] {
  const nowIso = new Date().toISOString();
  const records: DetectionRecord[] = [];

  boxes.forEach((box, idx) => {
    const cls = mapCocoLabelToAegisClass(box.label);
    const geo = georeferenceBbox(
      [box.originX, box.originY, box.width, box.height],
      intrinsics,
      uavTelemetry
    );
    if (!geo.ok) return;

    const gnssErr = uavTelemetry.gnssAccuracyM ?? 1.5;
    const driftRad = ((uavTelemetry.gimbalDriftDeg ?? 0.5) * Math.PI) / 180;
    const estErrM = Number(
      Math.hypot(gnssErr, geo.slantRange_m * Math.tan(driftRad)).toFixed(2)
    );

    records.push({
      id: `DET-${String(idx + 1).padStart(3, '0')}`,
      object_class: cls,
      raw_label: box.label,
      confidence: Number(box.score.toFixed(3)),
      bbox_px: [
        Math.round(box.originX),
        Math.round(box.originY),
        Math.round(box.width),
        Math.round(box.height),
      ],
      latitude: geo.latitude,
      longitude: geo.longitude,
      altitude_m: geo.altitude_m,
      positional_error_m: estErrM,
      damage_severity: inferDetectionSeverity(cls, hazardType),
      source,
      timestamp: nowIso,
    });
  });

  return records;
}

/**
 * Draws bounding boxes, ground-contact crosshairs, and UAV HUD overlay onto the canvas.
 */
export function drawAnnotatedOverlay(
  ctx: CanvasRenderingContext2D,
  boxes: RawDetectorBox[],
  currentFps: number,
  currentLatencyMs: number,
  modeLabel: string,
  uavTelemetry: UAVTelemetry
): void {
  for (const box of boxes) {
    const cls = mapCocoLabelToAegisClass(box.label);
    const color = BOX_COLORS[cls];
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.strokeRect(box.originX, box.originY, box.width, box.height);

    const gx = box.originX + box.width / 2;
    const gy = box.originY + box.height;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(gx, gy, 4, 0, Math.PI * 2);
    ctx.fill();

    const tag = `${box.label.toUpperCase()} ${(box.score * 100).toFixed(0)}%`;
    ctx.font = 'bold 13px ui-monospace, SFMono-Regular, monospace';
    const textWidth = ctx.measureText(tag).width + 12;
    const labelY = Math.max(20, box.originY - 6);
    ctx.fillStyle = 'rgba(11, 17, 32, 0.88)';
    ctx.fillRect(box.originX, labelY - 16, textWidth, 20);
    ctx.fillStyle = color;
    ctx.fillText(tag, box.originX + 6, labelY - 2);
  }

  ctx.fillStyle = 'rgba(11, 17, 32, 0.84)';
  ctx.fillRect(12, 12, EDGE_CANVAS_WIDTH - 24, 44);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1;
  ctx.strokeRect(12, 12, EDGE_CANVAS_WIDTH - 24, 44);

  ctx.fillStyle = '#22d3ee';
  ctx.font = 'bold 13px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(
    `AEGIS-ISRO EDGE HUD | ${modeLabel} | ${currentFps.toFixed(1)} FPS | ${currentLatencyMs.toFixed(1)} ms`,
    24,
    31
  );

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '12px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(
    `GNSS ${uavTelemetry.lat.toFixed(5)}N, ${uavTelemetry.lon.toFixed(5)}E | AGL ${uavTelemetry.altAGL}m | YAW ${uavTelemetry.yawDeg}° PITCH ${uavTelemetry.pitchDeg}° ROLL ${uavTelemetry.rollDeg}°`,
    24,
    48
  );
}

/**
 * Renders the synthetic aerial disaster test harness frame onto the 1280x720 canvas.
 */
export function drawHarnessFrame(
  ctx: CanvasRenderingContext2D,
  tSec: number,
  hazardType: VerifiedGISContext['hazardType']
): RawDetectorBox[] {
  const grad = ctx.createLinearGradient(0, 0, EDGE_CANVAS_WIDTH, EDGE_CANVAS_HEIGHT);
  grad.addColorStop(0, '#1e293b');
  grad.addColorStop(0.5, '#0f3042');
  grad.addColorStop(1, '#1c2b26');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, EDGE_CANVAS_WIDTH, EDGE_CANVAS_HEIGHT);

  ctx.fillStyle = hazardType === 'Landslide' ? '#5c4033' : '#0c4a6e';
  ctx.beginPath();
  ctx.moveTo(0, 260);
  ctx.bezierCurveTo(360, 210, 740, 390, EDGE_CANVAS_WIDTH, 300);
  ctx.lineTo(EDGE_CANVAS_WIDTH, 530);
  ctx.bezierCurveTo(800, 560, 380, 400, 0, 460);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 335, EDGE_CANVAS_WIDTH, 52);
  ctx.strokeStyle = '#94a3b8';
  ctx.setLineDash([24, 18]);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 361);
  ctx.lineTo(EDGE_CANVAS_WIDTH, 361);
  ctx.stroke();
  ctx.setLineDash([]);

  const driftX = Math.sin(tSec * 0.7) * 28;
  const driftY = Math.cos(tSec * 0.5) * 14;

  const buildings = [
    { x: 210 + driftX * 0.4, y: 125 + driftY * 0.4, w: 155, h: 105 },
    { x: 840 + driftX * 0.4, y: 110 + driftY * 0.4, w: 185, h: 118 },
  ];
  for (const b of buildings) {
    ctx.fillStyle = '#475569';
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.strokeRect(b.x, b.y, b.w, b.h);
  }

  const vehicles = [
    { x: 430 + driftX, y: 344 + driftY * 0.6, w: 72, h: 34 },
    { x: 675 + driftX * 0.8, y: 350 + driftY * 0.6, w: 76, h: 36 },
  ];
  for (const v of vehicles) {
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(v.x, v.y, v.w, v.h);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(v.x + 12, v.y + 6, v.w - 24, v.h - 12);
  }

  const persons = [
    { x: 270 + driftX * 0.4, y: 162 + driftY * 0.4, w: 28, h: 40 },
    { x: 925 + driftX * 0.4, y: 155 + driftY * 0.4, w: 28, h: 40 },
    { x: 560 + driftX * 0.6, y: 555 + driftY * 0.5, w: 30, h: 42 },
  ];
  for (const p of persons) {
    ctx.fillStyle = '#f87171';
    ctx.beginPath();
    ctx.arc(p.x + p.w / 2, p.y + 10, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fca5a5';
    ctx.fillRect(p.x + 7, p.y + 18, 14, 18);
  }

  const boat = {
    x: 980 - ((tSec * 22) % 180),
    y: 445 + Math.sin(tSec * 2) * 5,
    w: 88,
    h: 34,
  };
  ctx.fillStyle = '#fb923c';
  ctx.beginPath();
  ctx.ellipse(
    boat.x + boat.w / 2,
    boat.y + boat.h / 2,
    boat.w / 2,
    boat.h / 2,
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();

  return [
    { originX: persons[0]!.x, originY: persons[0]!.y, width: persons[0]!.w, height: persons[0]!.h, label: 'person', score: 0.91 },
    { originX: persons[1]!.x, originY: persons[1]!.y, width: persons[1]!.w, height: persons[1]!.h, label: 'person', score: 0.88 },
    { originX: persons[2]!.x, originY: persons[2]!.y, width: persons[2]!.w, height: persons[2]!.h, label: 'person', score: 0.85 },
    { originX: vehicles[0]!.x, originY: vehicles[0]!.y, width: vehicles[0]!.w, height: vehicles[0]!.h, label: 'car', score: 0.89 },
    { originX: vehicles[1]!.x, originY: vehicles[1]!.y, width: vehicles[1]!.w, height: vehicles[1]!.h, label: 'truck', score: 0.84 },
    { originX: buildings[0]!.x, originY: buildings[0]!.y, width: buildings[0]!.w, height: buildings[0]!.h, label: 'building', score: 0.87 },
    { originX: buildings[1]!.x, originY: buildings[1]!.y, width: buildings[1]!.w, height: buildings[1]!.h, label: 'building', score: 0.83 },
    { originX: boat.x, originY: boat.y, width: boat.w, height: boat.h, label: 'boat', score: 0.86 },
  ];
}
