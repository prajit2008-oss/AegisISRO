'use client';

import React, { useRef, useState } from 'react';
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
import { useEdgeVideoLoop } from '@/hooks/useEdgeVideoLoop';
import { useMediaPipeDetector } from '@/hooks/useMediaPipeDetector';
import {
  EDGE_CANVAS_HEIGHT,
  EDGE_CANVAS_WIDTH,
} from '@/lib/edgeDetectionHelpers';
import {
  buildCsvReport,
  buildGeoJsonFeatureCollection,
  triggerBrowserDownload,
} from '@/lib/exports';
import { DEFAULT_CAMERA_INTRINSICS } from '@/lib/georeferencing';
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
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  const [inputMode, setInputMode] = useState<'harness' | 'upload'>('harness');
  const [harnessRunning, setHarnessRunning] = useState<boolean>(true);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordedBlobUrl, setRecordedBlobUrl] = useState<string | null>(null);
  const [intrinsics, setIntrinsics] = useState<CameraIntrinsics>(
    DEFAULT_CAMERA_INTRINSICS
  );

  const { detectorRef, modelReady, delegateStatus, modelWarning } =
    useMediaPipeDetector();

  const { fps, inferenceMs, handleFileUpload } = useEdgeVideoLoop({
    canvasRef,
    videoRef,
    detectorRef,
    modelReady,
    inputMode,
    harnessRunning,
    hazardType: gisContext.hazardType,
    uavTelemetry,
    intrinsics,
    uploadedFileName,
    onUpdateDetections,
    onCaptureFrameForAgent,
    onStartUpload: (fileName) => {
      setUploadedFileName(fileName);
      setInputMode('upload');
      setHarnessRunning(false);
    },
    onUploadError: setUploadError,
  });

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
