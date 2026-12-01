'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Cpu,
  Download,
  FileJson,
  FileSpreadsheet,
  Play,
  Square,
  Upload,
  Video,
} from 'lucide-react';
import DetectionsTable from '@/components/edge/DetectionsTable';
import UavTelemetrySidebar from '@/components/edge/UavTelemetrySidebar';
import {
  convertBoxesToDetections,
  drawAnnotatedOverlay,
  drawHarnessFrame,
  EDGE_CANVAS_HEIGHT,
  EDGE_CANVAS_WIDTH,
  extractMediaPipeBoxes,
  type MediaPipeDetectorLike,
  type RawDetectorBox,
} from '@/lib/edgeDetectionHelpers';
import {
  buildCsvReport,
  buildGeoJsonFeatureCollection,
  triggerBrowserDownload,
} from '@/lib/exports';
import { DEFAULT_CAMERA_INTRINSICS } from '@/lib/georeferencing';
import { validateUploadedFileMeta } from '@/lib/security';
import type {
  CameraIntrinsics,
  DetectionRecord,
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

/**
 * Real-time browser Edge AI object detection, pinhole georeferencing,
 * `.webm` annotated video recorder, and RFC 7946/4180 GIS exporter.
 */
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
  const detectorRef = useRef<MediaPipeDetectorLike | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const lastDetectionSyncRef = useRef<number>(0);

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

  // Dynamic client-only @mediapipe/tasks-vision initialization (GPU -> CPU fallback)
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
          `MediaPipe WASM/TFLite CDN unreachable (${msg}). Synthetic test harness tracks georeferenced test targets.`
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

  const syncDetections = useCallback(
    (
      boxes: RawDetectorBox[],
      source: DetectionRecord['source'],
      canvas: HTMLCanvasElement
    ) => {
      const records = convertBoxesToDetections(
        boxes,
        source,
        intrinsics,
        uavTelemetry,
        gisContext.hazardType
      );
      onUpdateDetections(records);
      try {
        onCaptureFrameForAgent(
          canvas.toDataURL('image/jpeg', 0.72),
          'image/jpeg'
        );
      } catch {
        // Ignore tainted canvas
      }
    },
    [
      gisContext.hazardType,
      intrinsics,
      onCaptureFrameForAgent,
      onUpdateDetections,
      uavTelemetry,
    ]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    let active = true;
    let frameCount = 0;
    let lastFpsAt = performance.now();

    const step = (now: number) => {
      if (!active) return;

      const t0 = performance.now();
      let boxes: RawDetectorBox[] = [];
      let source: DetectionRecord['source'] = 'mediapipe-edge-harness';

      if (inputMode === 'harness' && harnessRunning) {
        const harnessBoxes = drawHarnessFrame(
          ctx,
          now / 1000,
          gisContext.hazardType
        );
        const mpBoxes = modelReady
          ? extractMediaPipeBoxes(detectorRef.current, canvas)
          : [];
        boxes = mpBoxes.length > 0 ? mpBoxes : harnessBoxes;
      } else if (
        inputMode === 'upload' &&
        videoRef.current &&
        videoRef.current.readyState >= 2 &&
        !videoRef.current.paused
      ) {
        source = 'mediapipe-edge-upload';
        ctx.drawImage(
          videoRef.current,
          0,
          0,
          EDGE_CANVAS_WIDTH,
          EDGE_CANVAS_HEIGHT
        );
        boxes = modelReady
          ? extractMediaPipeBoxes(detectorRef.current, canvas)
          : [];
      } else if (inputMode === 'upload' && uploadedImgRef.current) {
        source = 'mediapipe-edge-upload';
        ctx.drawImage(
          uploadedImgRef.current,
          0,
          0,
          EDGE_CANVAS_WIDTH,
          EDGE_CANVAS_HEIGHT
        );
        boxes = modelReady
          ? extractMediaPipeBoxes(detectorRef.current, canvas)
          : [];
      }

      const elapsedMs = performance.now() - t0;
      frameCount++;
      if (now - lastFpsAt >= 500) {
        setFps(Number(((frameCount * 1000) / (now - lastFpsAt)).toFixed(1)));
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
            : uploadedFileName ?? 'UAV UPLOAD',
          uavTelemetry
        );
      }

      if (boxes.length > 0 && now - lastDetectionSyncRef.current > 1200) {
        lastDetectionSyncRef.current = now;
        syncDetections(boxes, source, canvas);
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
    fps,
    gisContext.hazardType,
    harnessRunning,
    inputMode,
    modelReady,
    syncDetections,
    uavTelemetry,
    uploadedFileName,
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
          ctx.drawImage(img, 0, 0, EDGE_CANVAS_WIDTH, EDGE_CANVAS_HEIGHT);
          const t0 = performance.now();
          const boxes = modelReady
            ? extractMediaPipeBoxes(detectorRef.current, canvas)
            : [];
          const dt = performance.now() - t0;
          setInferenceMs(Number(dt.toFixed(1)));
          drawAnnotatedOverlay(ctx, boxes, 1, dt, file.name, uavTelemetry);
          syncDetections(boxes, 'mediapipe-edge-upload', canvas);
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
      <div>
        <h2 className="text-base font-semibold text-slate-100">
          Edge UAV Computer Vision &amp; 3D Pinhole Georeferencing
        </h2>
        <p className="text-xs text-slate-300">
          On-device MediaPipe EfficientDet-Lite0 inference with real-time WGS84
          projection and annotated video/GIS exports.
        </p>
      </div>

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
              aria-label="Upload real UAV image or video up to 25 MB"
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
            to Override) &mdash; Synchronized with{' '}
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

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-8">
          <div className="overflow-hidden rounded-xl border border-slate-700 bg-slate-950">
            <canvas
              ref={canvasRef}
              width={EDGE_CANVAS_WIDTH}
              height={EDGE_CANVAS_HEIGHT}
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

        <UavTelemetrySidebar
          uavTelemetry={uavTelemetry}
          onChangeTelemetry={onChangeTelemetry}
          intrinsics={intrinsics}
          onChangeIntrinsics={setIntrinsics}
        />
      </div>

      <DetectionsTable
        detections={detections}
        onFocusMapLocation={onFocusMapLocation}
      />
    </div>
  );
}
