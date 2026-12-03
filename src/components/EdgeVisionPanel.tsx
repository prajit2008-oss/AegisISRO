'use client';

import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Cpu,
  Download,
  FileText,
  Play,
  RotateCcw,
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
import { triggerBrowserDownload } from '@/lib/exports';
import { DEFAULT_CAMERA_INTRINSICS } from '@/lib/georeferencing';
import type {
  CameraIntrinsics,
  DetectionRecord,
  UAVTelemetry,
  VerifiedGISContext,
} from '@/types/aegis';

interface EdgeVisionPanelProps {
  isActive: boolean;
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
  onDownloadPdfReport: () => void;
  onActionFeedback?: (message: string) => void;
}

/**
 * Drone & Aerial Video Analysis view supporting real video/image uploads (<= 25 MB),
 * on-device MediaPipe detection, GPS coordinate projection, and PDF Mission Reports.
 */
export default function EdgeVisionPanel({
  isActive,
  gisContext,
  uavTelemetry,
  onChangeTelemetry,
  detections,
  onUpdateDetections,
  onCaptureFrameForAgent,
  onFocusMapLocation,
  onDownloadPdfReport,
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

  const {
    fps,
    inferenceMs,
    uploadedKind,
    videoPlaying,
    toggleVideoPlay,
    clearUpload,
    handleFileUpload,
  } = useEdgeVideoLoop({
    isActive,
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

  const handleSwitchToDemo = () => {
    clearUpload();
    setUploadedFileName(null);
    setUploadError(null);
    setInputMode('harness');
    setHarnessRunning(true);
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
      setUploadError('Video recording is not supported in this browser.');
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
      const filename = `aegis-isro-drone-${gisContext.scenarioId}.webm`;
      triggerBrowserDownload(blob, filename, 'video/webm');
      onActionFeedback?.(`Saved annotated drone clip: ${filename}`);
    };

    mediaRecorderRef.current = recorder;
    recorder.start();
    setIsRecording(true);
    onActionFeedback?.('Recording annotated drone feed...');
  };

  const isPlayingActive =
    inputMode === 'harness' ? harnessRunning : videoPlaying;

  return (
    <div className="space-y-4">
      {/* Unified Media Control Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-700/80 bg-slate-900/90 p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-cyan-500 px-3.5 py-2 text-xs font-bold text-slate-950 shadow-sm hover:bg-cyan-400">
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>Upload Drone Video / Image (&le; 25 MB)</span>
            <input
              type="file"
              aria-label="Upload drone video or image up to 25 MB"
              accept="video/mp4,video/webm,video/quicktime,image/jpeg,image/png,image/webp,.mp4,.webm,.mov,.jpg,.jpeg,.png,.webp"
              onChange={handleFileUpload}
              className="sr-only"
            />
          </label>

          <button
            type="button"
            onClick={
              inputMode === 'harness'
                ? () => setHarnessRunning((v) => !v)
                : toggleVideoPlay
            }
            disabled={inputMode === 'upload' && uploadedKind === 'image'}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-40"
          >
            {isPlayingActive ? (
              <>
                <Square className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                Pause
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                Play
              </>
            )}
          </button>

          {inputMode === 'upload' && (
            <button
              type="button"
              onClick={handleSwitchToDemo}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              <RotateCcw className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
              Back to Demo Feed
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-emerald-300">
            <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
            {delegateStatus}
          </span>
          <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-1 font-mono tabular-nums text-cyan-300">
            {fps.toFixed(1)} FPS &bull; {inferenceMs.toFixed(0)} ms
          </span>
        </div>
      </div>

      {/* Clear Active Source Banner */}
      <div
        role="status"
        className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2 text-xs ${
          inputMode === 'upload'
            ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-100'
            : 'border-slate-700 bg-slate-900/70 text-slate-300'
        }`}
      >
        <span className="inline-flex items-center gap-2">
          <Video className="h-4 w-4 text-cyan-400 shrink-0" aria-hidden="true" />
          {inputMode === 'upload' ? (
            <>
              Active Feed: <strong>{uploadedFileName}</strong> ({uploadedKind ?? 'media'})
            </>
          ) : (
            <>
              Showing <strong>Aerial Demo Simulation</strong> for {gisContext.name}. Upload your own MP4/WebM or photo above for live detection.
            </>
          )}
        </span>
        {modelWarning && (
          <span className="text-[11px] text-amber-300">
            Offline AI fallback active (browser model CDN unreachable)
          </span>
        )}
      </div>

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
          <div className="overflow-hidden rounded-xl border border-slate-700/80 bg-slate-950">
            <canvas
              ref={canvasRef}
              width={EDGE_CANVAS_WIDTH}
              height={EDGE_CANVAS_HEIGHT}
              className="block aspect-video w-full object-contain"
              aria-label="Annotated drone object detection video canvas"
            />
            <video
              ref={videoRef}
              className="pointer-events-none fixed -top-[9999px] h-px w-px opacity-0"
              muted
              playsInline
              loop
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-700/80 bg-slate-900/90 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={toggleRecording}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                  isRecording
                    ? 'bg-red-600 text-white hover:bg-red-500'
                    : 'border border-slate-600 bg-slate-800 text-slate-100 hover:bg-slate-700'
                }`}
              >
                <Camera className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                {isRecording ? 'Stop & Save Clip (.webm)' : 'Record Annotated Video'}
              </button>

              {recordedBlobUrl && (
                <a
                  href={recordedBlobUrl}
                  download={`aegis-isro-drone-${gisContext.scenarioId}.webm`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-2 text-xs font-medium text-cyan-300 hover:bg-cyan-500/20"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Save Last Clip
                </a>
              )}
            </div>

            <button
              type="button"
              onClick={onDownloadPdfReport}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-500"
            >
              <FileText className="h-4 w-4" aria-hidden="true" />
              Download PDF Report
            </button>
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
