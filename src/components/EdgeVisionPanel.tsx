'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Cpu,
  Download,
  FileSpreadsheet,
  FileJson,
  Info,
  MapPin,
  Play,
  ShieldAlert,
  Square,
  Upload,
  Video,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import {
  buildCsvReport,
  buildGeoJsonFeatureCollection,
  triggerBrowserDownload,
} from '@/lib/exports';
import {
  DEFAULT_CAMERA_INTRINSICS,
  georeferenceBbox,
} from '@/lib/georeferencing';
import { validateUploadedFileMeta } from '@/lib/security';
import type {
  CameraIntrinsics,
  DetectionClass,
  DetectionRecord,
  SeverityLevel,
  UAVTelemetry,
  VerifiedGISContext,
} from '@/types/aegis';

interface EdgeVisionPanelProps {
  gisContext: VerifiedGISContext;
  uavTelemetry: UAVTelemetry;
  onChangeTelemetry: (next: UAVTelemetry) => void;
  detections: DetectionRecord[];
  onUpdateDetections: (next: DetectionRecord[]) => void;
  onCaptureFrameForAgent: (
    base64: string | undefined,
    mimeType: 'image/jpeg' | undefined
  ) => void;
  onFocusMapLocation: (lat: number, lon: number, label: string) => void;
  onActionFeedback?: (message: string) => void;
}

interface RawDetectorBox {
  originX: number;
  originY: number;
  width: number;
  height: number;
  label: string;
  score: number;
}

type DetectorInstance = {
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

const CANVAS_W = 1280;
const CANVAS_H = 720;

function mapCocoLabelToAegisClass(label: string): DetectionClass {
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

function inferSeverity(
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

const BOX_COLORS: Record<DetectionClass, string> = {
  person: '#ef4444',
  vehicle: '#f59e0b',
  building: '#38bdf8',
  boat: '#22d3ee',
  other: '#a78bfa',
};

export default function EdgeVisionPanel({
  gisContext,
  uavTelemetry,
  onChangeTelemetry,
  detections,
  onUpdateDetections,
  onCaptureFrameForAgent,
  onFocusMapLocation,
  onActionFeedback,
}: EdgeVisionPanelProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const uploadedImgRef = useRef<HTMLImageElement | null>(null);
  const detectorRef = useRef<DetectorInstance | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  const [inputMode, setInputMode] = useState<'harness' | 'upload'>('harness');
  const [harnessRunning, setHarnessRunning] = useState<boolean>(true);
  const [delegateStatus, setDelegateStatus] = useState<string>(
    'Initializing MediaPipe EfficientDet-Lite0...'
  );
  const [modelReady, setModelReady] = useState<boolean>(false);
  const [modelWarning, setModelWarning] = useState<string | null>(null);
  const [fps, setFps] = useState<number>(0);
  const [inferenceMs, setInferenceMs] = useState<number>(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordedBlobUrl, setRecordedBlobUrl] = useState<string | null>(null);
  const [intrinsics, setIntrinsics] = useState<CameraIntrinsics>(
    DEFAULT_CAMERA_INTRINSICS
  );

  const lastDetectionSyncRef = useRef<number>(0);

  // Initialize MediaPipe EfficientDet-Lite0 dynamically with GPU -> CPU fallback
  useEffect(() => {
    let cancelled = false;

    async function initDetector() {
      try {
        const vision = await import('@mediapipe/tasks-vision');
        const fileset = await vision.FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm'
        );

        const modelAssetPath =
          'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/latest/efficientdet_lite0.tflite';

        try {
          const gpuDetector = await vision.ObjectDetector.createFromOptions(
            fileset,
            {
              baseOptions: { modelAssetPath, delegate: 'GPU' },
              scoreThreshold: 0.35,
              maxResults: 12,
              runningMode: 'IMAGE',
            }
          );
          if (cancelled) {
            gpuDetector.close();
            return;
          }
          detectorRef.current = gpuDetector;
          setModelReady(true);
          setModelWarning(null);
          setDelegateStatus('MediaPipe EfficientDet-Lite0 (GPU WebGL Delegate)');
        } catch {
          const cpuDetector = await vision.ObjectDetector.createFromOptions(
            fileset,
            {
              baseOptions: { modelAssetPath, delegate: 'CPU' },
              scoreThreshold: 0.35,
              maxResults: 12,
              runningMode: 'IMAGE',
            }
          );
          if (cancelled) {
            cpuDetector.close();
            return;
          }
          detectorRef.current = cpuDetector;
          setModelReady(true);
          setModelWarning(null);
          setDelegateStatus('MediaPipe EfficientDet-Lite0 (CPU WASM Fallback)');
        }
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        setModelReady(false);
        setDelegateStatus('MediaPipe CDN Offline (Telemetry Pipeline Ready)');
        setModelWarning(
          `MediaPipe WASM/TFLite CDN unreachable (${msg}). Synthetic test harness tracks georeferenced test targets; upload real media when online for TFLite detection.`
        );
      }
    }

    void initDetector();
    return () => {
      cancelled = true;
      detectorRef.current?.close?.();
      detectorRef.current = null;
    };
  }, []);

  const convertBoxesToDetections = useCallback(
    (
      boxes: RawDetectorBox[],
      source: DetectionRecord['source']
    ): DetectionRecord[] => {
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

        // Analytical horizontal error estimate from GNSS + IMU drift at current slant range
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
          damage_severity: inferSeverity(cls, gisContext.hazardType),
          source,
          timestamp: nowIso,
        });
      });

      return records;
    },
    [gisContext.hazardType, intrinsics, uavTelemetry]
  );

  const drawAnnotatedOverlay = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      boxes: RawDetectorBox[],
      currentFps: number,
      currentLatencyMs: number,
      modeLabel: string
    ) => {
      // Draw bounding boxes
      for (const box of boxes) {
        const cls = mapCocoLabelToAegisClass(box.label);
        const color = BOX_COLORS[cls];
        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        ctx.strokeRect(box.originX, box.originY, box.width, box.height);

        // Ground-contact anchor crosshair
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

      // Tactical UAV HUD bar
      ctx.fillStyle = 'rgba(11, 17, 32, 0.84)';
      ctx.fillRect(12, 12, CANVAS_W - 24, 44);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1;
      ctx.strokeRect(12, 12, CANVAS_W - 24, 44);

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
    },
    [uavTelemetry]
  );

  // Synthetic Edge Pipeline Test Harness Renderer + MediaPipe Loop
  const drawHarnessFrame = useCallback(
    (ctx: CanvasRenderingContext2D, tSec: number): RawDetectorBox[] => {
      // Aerial disaster terrain backdrop
      const grad = ctx.createLinearGradient(0, 0, CANVAS_W, CANVAS_H);
      grad.addColorStop(0, '#1e293b');
      grad.addColorStop(0.5, '#0f3042');
      grad.addColorStop(1, '#1c2b26');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      // Flooded river/road corridor
      ctx.fillStyle =
        gisContext.hazardType === 'Landslide' ? '#5c4033' : '#0c4a6e';
      ctx.beginPath();
      ctx.moveTo(0, 260);
      ctx.bezierCurveTo(360, 210, 740, 390, CANVAS_W, 300);
      ctx.lineTo(CANVAS_W, 530);
      ctx.bezierCurveTo(800, 560, 380, 400, 0, 460);
      ctx.closePath();
      ctx.fill();

      // Submerged arterial road with dashed lane markings
      ctx.fillStyle = '#334155';
      ctx.fillRect(0, 335, CANVAS_W, 52);
      ctx.strokeStyle = '#94a3b8';
      ctx.setLineDash([24, 18]);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 361);
      ctx.lineTo(CANVAS_W, 361);
      ctx.stroke();
      ctx.setLineDash([]);

      // Building rooftops
      const driftX = Math.sin(tSec * 0.7) * 28;
      const driftY = Math.cos(tSec * 0.5) * 14;

      const b1 = { x: 210 + driftX * 0.4, y: 125 + driftY * 0.4, w: 155, h: 105 };
      const b2 = { x: 840 + driftX * 0.4, y: 110 + driftY * 0.4, w: 185, h: 118 };

      for (const b of [b1, b2]) {
        ctx.fillStyle = '#475569';
        ctx.fillRect(b.x, b.y, b.w, b.h);
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 2;
        ctx.strokeRect(b.x, b.y, b.w, b.h);
      }

      // Stranded vehicles on corridor
      const v1 = { x: 430 + driftX, y: 344 + driftY * 0.6, w: 72, h: 34 };
      const v2 = { x: 675 + driftX * 0.8, y: 350 + driftY * 0.6, w: 76, h: 36 };
      for (const v of [v1, v2]) {
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(v.x, v.y, v.w, v.h);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(v.x + 12, v.y + 6, v.w - 24, v.h - 12);
      }

      // Exposed persons on rooftop / elevated shoulder
      const p1 = { x: 270 + driftX * 0.4, y: 162 + driftY * 0.4, w: 28, h: 40 };
      const p2 = { x: 925 + driftX * 0.4, y: 155 + driftY * 0.4, w: 28, h: 40 };
      const p3 = { x: 560 + driftX * 0.6, y: 555 + driftY * 0.5, w: 30, h: 42 };
      for (const p of [p1, p2, p3]) {
        ctx.fillStyle = '#f87171';
        ctx.beginPath();
        ctx.arc(p.x + p.w / 2, p.y + 10, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fca5a5';
        ctx.fillRect(p.x + 7, p.y + 18, 14, 18);
      }

      // Rescue boat on flooded sector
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
        { originX: p1.x, originY: p1.y, width: p1.w, height: p1.h, label: 'person', score: 0.91 },
        { originX: p2.x, originY: p2.y, width: p2.w, height: p2.h, label: 'person', score: 0.88 },
        { originX: p3.x, originY: p3.y, width: p3.w, height: p3.h, label: 'person', score: 0.85 },
        { originX: v1.x, originY: v1.y, width: v1.w, height: v1.h, label: 'car', score: 0.89 },
        { originX: v2.x, originY: v2.y, width: v2.w, height: v2.h, label: 'truck', score: 0.84 },
        { originX: b1.x, originY: b1.y, width: b1.w, height: b1.h, label: 'building', score: 0.87 },
        { originX: b2.x, originY: b2.y, width: b2.w, height: b2.h, label: 'building', score: 0.83 },
        { originX: boat.x, originY: boat.y, width: boat.w, height: boat.h, label: 'boat', score: 0.86 },
      ];
    },
    [gisContext.hazardType]
  );

  // Main animation loop for synthetic harness or uploaded video
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let active = true;
    let frameCount = 0;
    let lastFpsAt = performance.now();

    const step = (now: number) => {
      if (!active) return;

      const t0 = performance.now();
      let boxes: RawDetectorBox[] = [];
      let source: DetectionRecord['source'] = 'mediapipe-edge-harness';

      if (inputMode === 'harness' && harnessRunning) {
        const harnessBoxes = drawHarnessFrame(ctx, now / 1000);
        if (detectorRef.current && modelReady) {
          const mp = detectorRef.current.detect(canvas);
          const mpBoxes: RawDetectorBox[] = mp.detections
            .filter((d) => d.boundingBox)
            .map((d) => ({
              originX: d.boundingBox!.originX,
              originY: d.boundingBox!.originY,
              width: d.boundingBox!.width,
              height: d.boundingBox!.height,
              label: d.categories?.[0]?.categoryName ?? 'object',
              score: d.categories?.[0]?.score ?? 0.5,
            }));
          boxes = mpBoxes.length > 0 ? mpBoxes : harnessBoxes;
        } else {
          boxes = harnessBoxes;
        }
      } else if (
        inputMode === 'upload' &&
        videoRef.current &&
        videoRef.current.readyState >= 2 &&
        !videoRef.current.paused
      ) {
        source = 'mediapipe-edge-upload';
        ctx.drawImage(videoRef.current, 0, 0, CANVAS_W, CANVAS_H);
        if (detectorRef.current && modelReady) {
          const mp = detectorRef.current.detect(canvas);
          boxes = mp.detections
            .filter((d) => d.boundingBox)
            .map((d) => ({
              originX: d.boundingBox!.originX,
              originY: d.boundingBox!.originY,
              width: d.boundingBox!.width,
              height: d.boundingBox!.height,
              label: d.categories?.[0]?.categoryName ?? 'object',
              score: d.categories?.[0]?.score ?? 0.5,
            }));
        }
      } else if (inputMode === 'upload' && uploadedImgRef.current) {
        source = 'mediapipe-edge-upload';
        ctx.drawImage(uploadedImgRef.current, 0, 0, CANVAS_W, CANVAS_H);
        if (detectorRef.current && modelReady) {
          const mp = detectorRef.current.detect(canvas);
          boxes = mp.detections
            .filter((d) => d.boundingBox)
            .map((d) => ({
              originX: d.boundingBox!.originX,
              originY: d.boundingBox!.originY,
              width: d.boundingBox!.width,
              height: d.boundingBox!.height,
              label: d.categories?.[0]?.categoryName ?? 'object',
              score: d.categories?.[0]?.score ?? 0.5,
            }));
        }
      }

      const elapsedMs = performance.now() - t0;
      frameCount++;
      if (now - lastFpsAt >= 500) {
        const measuredFps = (frameCount * 1000) / (now - lastFpsAt);
        setFps(Number(measuredFps.toFixed(1)));
        setInferenceMs(Number(elapsedMs.toFixed(1)));
        frameCount = 0;
        lastFpsAt = now;
      }

      if (boxes.length > 0 || inputMode === 'harness') {
        drawAnnotatedOverlay(
          ctx,
          boxes,
          fps || 24,
          elapsedMs,
          inputMode === 'harness'
            ? 'TEST HARNESS'
            : uploadedFileName ?? 'UAV UPLOAD'
        );
      }

      // Sync georeferenced records to React state every 1.2s to keep UI smooth
      if (boxes.length > 0 && now - lastDetectionSyncRef.current > 1200) {
        lastDetectionSyncRef.current = now;
        const records = convertBoxesToDetections(boxes, source);
        onUpdateDetections(records);
        try {
          const frameDataUrl = canvas.toDataURL('image/jpeg', 0.72);
          onCaptureFrameForAgent(frameDataUrl, 'image/jpeg');
        } catch {
          // Ignore tainted canvas
        }
      }

      if (
        (inputMode === 'harness' && harnessRunning) ||
        (inputMode === 'upload' &&
          videoRef.current &&
          !videoRef.current.paused &&
          !videoRef.current.ended)
      ) {
        animFrameRef.current = requestAnimationFrame(step);
      }
    };

    if (inputMode === 'harness' && harnessRunning) {
      animFrameRef.current = requestAnimationFrame(step);
    } else if (inputMode === 'upload' && uploadedImgRef.current) {
      step(performance.now());
    }

    return () => {
      active = false;
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
      }
    };
  }, [
    inputMode,
    harnessRunning,
    modelReady,
    uploadedFileName,
    drawHarnessFrame,
    drawAnnotatedOverlay,
    convertBoxesToDetections,
    onUpdateDetections,
    onCaptureFrameForAgent,
    fps,
  ]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const validation = validateUploadedFileMeta({
      type: file.type,
      size: file.size,
      name: file.name,
    });
    if (!validation.ok) {
      setUploadError(validation.error);
      return;
    }

    setUploadedFileName(file.name);
    setInputMode('upload');
    setHarnessRunning(false);
    const objectUrl = URL.createObjectURL(file);

    if (file.type.startsWith('image/')) {
      const img = new Image();
      img.onload = () => {
        uploadedImgRef.current = img;
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (canvas && ctx) {
          ctx.drawImage(img, 0, 0, CANVAS_W, CANVAS_H);
          const t0 = performance.now();
          let boxes: RawDetectorBox[] = [];
          if (detectorRef.current && modelReady) {
            const mp = detectorRef.current.detect(canvas);
            boxes = mp.detections
              .filter((d) => d.boundingBox)
              .map((d) => ({
                originX: d.boundingBox!.originX,
                originY: d.boundingBox!.originY,
                width: d.boundingBox!.width,
                height: d.boundingBox!.height,
                label: d.categories?.[0]?.categoryName ?? 'object',
                score: d.categories?.[0]?.score ?? 0.5,
              }));
          }
          const dt = performance.now() - t0;
          setInferenceMs(Number(dt.toFixed(1)));
          drawAnnotatedOverlay(ctx, boxes, 1, dt, file.name);
          const records = convertBoxesToDetections(boxes, 'mediapipe-edge-upload');
          onUpdateDetections(records);
          onCaptureFrameForAgent(
            canvas.toDataURL('image/jpeg', 0.82),
            'image/jpeg'
          );
        }
        URL.revokeObjectURL(objectUrl);
      };
      img.src = objectUrl;
    } else if (file.type.startsWith('video/') && videoRef.current) {
      uploadedImgRef.current = null;
      const vid = videoRef.current;
      vid.src = objectUrl;
      vid.loop = true;
      vid.muted = true;
      void vid.play();
    }
  };

  const toggleRecording = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      return;
    }

    if (typeof MediaRecorder === 'undefined') {
      setUploadError('MediaRecorder API is not supported in this browser.');
      return;
    }

    recordedChunksRef.current = [];
    const stream = canvas.captureStream(30);
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm';

    const recorder = new MediaRecorder(stream, { mimeType });
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(recordedChunksRef.current, { type: 'video/webm' });
      const url = URL.createObjectURL(blob);
      setRecordedBlobUrl(url);
      const filename = `aegis-isro-annotated-uav-${gisContext.scenarioId}.webm`;
      triggerBrowserDownload(blob, filename, 'video/webm');
      onActionFeedback?.(`Saved annotated UAV video: ${filename}`);
    };

    mediaRecorderRef.current = recorder;
    recorder.start();
    setIsRecording(true);
    onActionFeedback?.('Recording annotated UAV feed (.webm)...');
  };

  const handleExportGeoJson = () => {
    const fc = buildGeoJsonFeatureCollection(detections);
    const filename = `aegis-isro-detections-${gisContext.scenarioId}.geojson`;
    triggerBrowserDownload(
      JSON.stringify(fc, null, 2),
      filename,
      'application/geo+json'
    );
    onActionFeedback?.(
      `Exported ${detections.length} detection(s) to RFC 7946 GeoJSON (${filename}).`
    );
  };

  const handleExportCsv = () => {
    const csv = buildCsvReport(detections);
    const filename = `aegis-isro-detections-${gisContext.scenarioId}.csv`;
    triggerBrowserDownload(csv, filename, 'text/csv;charset=utf-8');
    onActionFeedback?.(
      `Exported ${detections.length} detection(s) to RFC 4180 CSV (${filename}).`
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            Edge UAV Computer Vision &amp; 3D Pinhole Georeferencing
          </h2>
          <p className="text-xs text-slate-300">
            On-device MediaPipe EfficientDet-Lite0 inference with real-time
            WGS84 projection and annotated video/GIS exports.
          </p>
        </div>
      </div>

      {/* Mode & Hardware Telemetry Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-700 bg-slate-900/90 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setInputMode('harness');
              setHarnessRunning(true);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
              inputMode === 'harness'
                ? 'bg-cyan-500 text-slate-950'
                : 'border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
            }`}
          >
            <Video className="h-4 w-4" aria-hidden="true" />
            Edge Pipeline Test Harness
          </button>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-100 hover:bg-slate-700">
            <Upload className="h-4 w-4 text-cyan-400" aria-hidden="true" />
            <span>Upload Real UAV Image / Video (&le; 25 MB)</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
              onChange={handleFileUpload}
              className="sr-only"
            />
          </label>

          {inputMode === 'harness' && (
            <button
              type="button"
              onClick={() => setHarnessRunning((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              {harnessRunning ? (
                <>
                  <Square className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                  Pause Feed
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  Resume Feed
                </>
              )}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-emerald-300">
            <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
            {delegateStatus}
          </span>
          <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-1 font-mono text-cyan-300">
            {fps.toFixed(1)} FPS &bull; {inferenceMs.toFixed(1)} ms
          </span>
        </div>
      </div>

      {inputMode === 'harness' && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200"
        >
          <span>
            <strong>Edge Pipeline Test Harness</strong> (Upload Real UAV Media
            to Override) &mdash; Synchronized with real{' '}
            <strong>{gisContext.name}</strong> GNSS coordinates for live
            bounding-box tracking, pinhole georeferencing, and `.webm` export.
          </span>
          {modelWarning && (
            <span className="inline-flex items-center gap-1 text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              {modelWarning}
            </span>
          )}
        </div>
      )}

      {uploadError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-red-500/50 bg-red-500/15 px-3.5 py-2 text-xs text-red-200"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{uploadError}</span>
        </div>
      )}

      {/* Video Canvas + UAV Telemetry Sliders */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-8">
          <div className="overflow-hidden rounded-xl border border-slate-700 bg-slate-950">
            <canvas
              ref={canvasRef}
              width={CANVAS_W}
              height={CANVAS_H}
              className="aspect-video w-full object-contain"
              aria-label="Annotated UAV edge object detection video canvas"
            />
            <video ref={videoRef} className="hidden" playsInline />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-700 bg-slate-900/90 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={toggleRecording}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  isRecording
                    ? 'bg-red-600 text-white hover:bg-red-500'
                    : 'bg-emerald-600 text-white hover:bg-emerald-500'
                }`}
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
                {isRecording
                  ? 'Stop & Save Annotated .webm'
                  : 'Record Annotated Video (.webm)'}
              </button>

              {recordedBlobUrl && (
                <a
                  href={recordedBlobUrl}
                  download={`aegis-isro-annotated-uav-${gisContext.scenarioId}.webm`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-2 text-xs font-medium text-cyan-300 hover:bg-cyan-500/20"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Re-download Last .webm
                </a>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportGeoJson}
                disabled={detections.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-40"
              >
                <FileJson className="h-4 w-4 text-cyan-400" aria-hidden="true" />
                Export GeoJSON
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={detections.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-40"
              >
                <FileSpreadsheet
                  className="h-4 w-4 text-emerald-400"
                  aria-hidden="true"
                />
                Export CSV
              </button>
            </div>
          </div>
        </div>

        {/* Live UAV Gimbal & GNSS Controls */}
        <aside className="space-y-3 rounded-xl border border-slate-700 bg-slate-900/90 p-4 lg:col-span-4">
          <h3 className="text-sm font-semibold text-slate-100">
            UAV GNSS &amp; Gimbal Telemetry
          </h3>
          <p className="text-xs text-slate-400">
            Adjusting altitude or gimbal angles immediately re-projects all
            bounding boxes via the 3D pinhole matrix.
          </p>

          <div className="space-y-3 text-xs">
            <div>
              <label
                htmlFor="uav-alt-slider"
                className="flex justify-between text-slate-200"
              >
                <span>Altitude AGL</span>
                <span className="font-mono text-cyan-300">
                  {uavTelemetry.altAGL} m
                </span>
              </label>
              <input
                id="uav-alt-slider"
                type="range"
                min={30}
                max={150}
                step={5}
                value={uavTelemetry.altAGL}
                onChange={(e) =>
                  onChangeTelemetry({
                    ...uavTelemetry,
                    altAGL: Number(e.target.value),
                  })
                }
                className="mt-1 w-full accent-cyan-400"
              />
            </div>

            <div>
              <label
                htmlFor="uav-pitch-slider"
                className="flex justify-between text-slate-200"
              >
                <span>Gimbal Pitch (-90° Nadir)</span>
                <span className="font-mono text-cyan-300">
                  {uavTelemetry.pitchDeg}°
                </span>
              </label>
              <input
                id="uav-pitch-slider"
                type="range"
                min={-90}
                max={-35}
                step={1}
                value={uavTelemetry.pitchDeg}
                onChange={(e) =>
                  onChangeTelemetry({
                    ...uavTelemetry,
                    pitchDeg: Number(e.target.value),
                  })
                }
                className="mt-1 w-full accent-cyan-400"
              />
            </div>

            <div>
              <label
                htmlFor="uav-yaw-slider"
                className="flex justify-between text-slate-200"
              >
                <span>Heading Yaw (0° North)</span>
                <span className="font-mono text-cyan-300">
                  {uavTelemetry.yawDeg}°
                </span>
              </label>
              <input
                id="uav-yaw-slider"
                type="range"
                min={0}
                max={359}
                step={5}
                value={uavTelemetry.yawDeg}
                onChange={(e) =>
                  onChangeTelemetry({
                    ...uavTelemetry,
                    yawDeg: Number(e.target.value),
                  })
                }
                className="mt-1 w-full accent-cyan-400"
              />
            </div>

            <div>
              <label
                htmlFor="uav-roll-slider"
                className="flex justify-between text-slate-200"
              >
                <span>Gimbal Roll</span>
                <span className="font-mono text-cyan-300">
                  {uavTelemetry.rollDeg}°
                </span>
              </label>
              <input
                id="uav-roll-slider"
                type="range"
                min={-15}
                max={15}
                step={0.5}
                value={uavTelemetry.rollDeg}
                onChange={(e) =>
                  onChangeTelemetry({
                    ...uavTelemetry,
                    rollDeg: Number(e.target.value),
                  })
                }
                className="mt-1 w-full accent-cyan-400"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor="uav-lat-input"
                  className="block text-[11px] text-slate-300"
                >
                  GNSS Latitude
                </label>
                <input
                  id="uav-lat-input"
                  type="number"
                  step={0.0001}
                  min={-90}
                  max={90}
                  value={uavTelemetry.lat}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val) && val >= -90 && val <= 90) {
                      onChangeTelemetry({ ...uavTelemetry, lat: val });
                    }
                  }}
                  className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-slate-100"
                />
              </div>
              <div>
                <label
                  htmlFor="uav-lon-input"
                  className="block text-[11px] text-slate-300"
                >
                  GNSS Longitude
                </label>
                <input
                  id="uav-lon-input"
                  type="number"
                  step={0.0001}
                  min={-180}
                  max={180}
                  value={uavTelemetry.lon}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val) && val >= -180 && val <= 180) {
                      onChangeTelemetry({ ...uavTelemetry, lon: val });
                    }
                  }}
                  className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-slate-100"
                />
              </div>
            </div>

            <div className="rounded-lg border border-slate-700 bg-slate-950/70 p-3 text-[11px] text-slate-300 space-y-2">
              <div className="text-cyan-400 font-semibold font-mono">
                Camera Intrinsics (1280&times;720)
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label htmlFor="cam-fx" className="block text-slate-400">
                    fx (px)
                  </label>
                  <input
                    id="cam-fx"
                    type="number"
                    min={100}
                    max={5000}
                    step={10}
                    value={intrinsics.fx}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val) && val > 0) {
                        setIntrinsics((p) => ({ ...p, fx: val }));
                      }
                    }}
                    className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="cam-fy" className="block text-slate-400">
                    fy (px)
                  </label>
                  <input
                    id="cam-fy"
                    type="number"
                    min={100}
                    max={5000}
                    step={10}
                    value={intrinsics.fy}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val) && val > 0) {
                        setIntrinsics((p) => ({ ...p, fy: val }));
                      }
                    }}
                    className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="cam-k1" className="block text-slate-400">
                    k1
                  </label>
                  <input
                    id="cam-k1"
                    type="number"
                    min={-0.5}
                    max={0.5}
                    step={0.005}
                    value={intrinsics.k1}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val)) {
                        setIntrinsics((p) => ({ ...p, k1: val }));
                      }
                    }}
                    className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="cam-cx" className="block text-slate-400">
                    cx (px)
                  </label>
                  <input
                    id="cam-cx"
                    type="number"
                    min={0}
                    max={1280}
                    step={1}
                    value={intrinsics.cx}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val)) {
                        setIntrinsics((p) => ({ ...p, cx: val }));
                      }
                    }}
                    className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="cam-cy" className="block text-slate-400">
                    cy (px)
                  </label>
                  <input
                    id="cam-cy"
                    type="number"
                    min={0}
                    max={720}
                    step={1}
                    value={intrinsics.cy}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val)) {
                        setIntrinsics((p) => ({ ...p, cy: val }));
                      }
                    }}
                    className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono text-slate-100"
                  />
                </div>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* Georeferenced Detections Table */}
      <section className="rounded-xl border border-slate-700 bg-slate-900/90 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-100">
            Georeferenced Detection Records ({detections.length})
          </h3>
          <span className="inline-flex items-center gap-1 text-xs text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            Click any row to fly the Command Map to exact WGS84 coordinates
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <caption className="visually-hidden">
              Georeferenced UAV object detections with bounding boxes and WGS84 coordinates
            </caption>
            <thead>
              <tr className="border-b border-slate-700 text-slate-300">
                <th scope="col" className="py-2 pr-3">ID</th>
                <th scope="col" className="py-2 pr-3">Class</th>
                <th scope="col" className="py-2 pr-3">BBox (px)</th>
                <th scope="col" className="py-2 pr-3">Latitude</th>
                <th scope="col" className="py-2 pr-3">Longitude</th>
                <th scope="col" className="py-2 pr-3">Conf.</th>
                <th scope="col" className="py-2 pr-3">Severity</th>
                <th scope="col" className="py-2 pr-3">Est. Error</th>
                <th scope="col" className="py-2">Map</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 text-slate-200">
              {detections.map((det) => (
                <tr key={det.id} className="hover:bg-slate-800/60">
                  <td className="py-2 pr-3 font-mono text-cyan-300">{det.id}</td>
                  <td className="py-2 pr-3 uppercase font-semibold">
                    {det.object_class}
                  </td>
                  <td className="py-2 pr-3 font-mono">
                    [{det.bbox_px.join(', ')}]
                  </td>
                  <td className="py-2 pr-3 font-mono">
                    {det.latitude.toFixed(6)}
                  </td>
                  <td className="py-2 pr-3 font-mono">
                    {det.longitude.toFixed(6)}
                  </td>
                  <td className="py-2 pr-3 font-mono">
                    {(det.confidence * 100).toFixed(0)}%
                  </td>
                  <td className="py-2 pr-3">
                    <span
                      className={`severity-badge inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                        det.damage_severity === 'Critical'
                          ? 'border-red-500/50 bg-red-500/15 text-red-200'
                          : det.damage_severity === 'Severe'
                            ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                            : 'border-sky-500/40 bg-sky-500/15 text-sky-200'
                      }`}
                    >
                      {det.damage_severity === 'Critical' ? (
                        <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                      ) : det.damage_severity === 'Severe' ? (
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <Info className="h-3 w-3" aria-hidden="true" />
                      )}
                      {det.damage_severity}
                    </span>
                  </td>
                  <td className="py-2 pr-3 font-mono text-emerald-300">
                    {det.positional_error_m.toFixed(2)} m
                  </td>
                  <td className="py-2">
                    <button
                      type="button"
                      aria-label={`Locate ${det.id} ${det.object_class} on Command Map`}
                      onClick={() =>
                        onFocusMapLocation(
                          det.latitude,
                          det.longitude,
                          `${det.id}: ${det.object_class}`
                        )
                      }
                      className="inline-flex items-center gap-1 rounded border border-cyan-500/40 bg-cyan-500/10 px-2 py-1 text-[11px] text-cyan-300 hover:bg-cyan-500/20"
                    >
                      <MapPin className="h-3 w-3" aria-hidden="true" />
                      Locate
                    </button>
                  </td>
                </tr>
              ))}
              {detections.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-6 text-center text-slate-400">
                    No detections captured yet. Start the Edge Pipeline Test
                    Harness or upload UAV imagery.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
