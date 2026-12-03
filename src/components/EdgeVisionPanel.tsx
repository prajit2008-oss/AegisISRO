'use client';

import React, { useCallback, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Cpu,
  Download,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Square,
  Upload,
  Video,
} from 'lucide-react';
import DetectionsTable from '@/components/edge/DetectionsTable';
import UavTelemetrySidebar from '@/components/edge/UavTelemetrySidebar';
import { useEdgeVideoLoop } from '@/hooks/useEdgeVideoLoop';
import { useMediaPipeDetector } from '@/hooks/useMediaPipeDetector';
import { callMicroAgent } from '@/lib/clientPipelineRunner';
import {
  EDGE_CANVAS_HEIGHT,
  EDGE_CANVAS_WIDTH,
} from '@/lib/edgeDetectionHelpers';
import { triggerBrowserDownload } from '@/lib/exports';
import { DEFAULT_CAMERA_INTRINSICS } from '@/lib/georeferencing';
import type {
  CameraIntrinsics,
  DetectionRecord,
  MicroAgentStepResult,
  ResourceInventory,
  RouteResult,
  UAVTelemetry,
  VerifiedGISContext,
  VisionAgentOutput,
} from '@/types/aegis';

interface EdgeVisionPanelProps {
  isActive: boolean;
  gisContext: VerifiedGISContext;
  routes: RouteResult[];
  inventory: ResourceInventory;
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
 * Drone Video Upload & AI Scene Analysis tab: plays user-uploaded videos smoothly,
 * runs MediaPipe object detection, and calls Vision AI automatically to explain hazards.
 */
export default function EdgeVisionPanel({
  isActive,
  gisContext,
  routes,
  inventory,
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
  const [analyzingVideo, setAnalyzingVideo] = useState<boolean>(false);
  const [videoAiError, setVideoAiError] = useState<string | null>(null);
  const [videoAnalysis, setVideoAnalysis] =
    useState<MicroAgentStepResult<VisionAgentOutput> | null>(null);

  const { detectorRef, modelReady, delegateStatus } = useMediaPipeDetector();

  const handleAnalyzeUploadedFrame = useCallback(
    async (
      base64: string,
      mimeType: 'image/jpeg',
      records: DetectionRecord[],
      fileName: string
    ) => {
      setAnalyzingVideo(true);
      setVideoAiError(null);
      try {
        const res = await callMicroAgent<VisionAgentOutput>(
          'vision',
          { gisContext, detections: records, routes, inventory },
          {
            uavFrameBase64: base64,
            uavFrameMimeType: mimeType,
            bypassCache: true,
          }
        );
        setVideoAnalysis(res);
        onActionFeedback?.(`AI Video Analysis complete for ${fileName}.`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setVideoAiError(msg);
      } finally {
        setAnalyzingVideo(false);
      }
    },
    [gisContext, inventory, onActionFeedback, routes]
  );

  const {
    fps,
    inferenceMs,
    uploadedKind,
    videoPlaying,
    toggleVideoPlay,
    clearUpload,
    handleFileUpload,
    triggerManualAnalysis,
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
    onAnalyzeUploadedFrame: handleAnalyzeUploadedFrame,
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
    setVideoAnalysis(null);
    setVideoAiError(null);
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
      {/* Unified Media Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-sky-600 px-3.5 py-2 text-xs font-bold text-white shadow-2xs hover:bg-sky-700">
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>Upload Video / Image (&le; 25 MB)</span>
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
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            {isPlayingActive ? (
              <>
                <Square className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                Pause
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                Play
              </>
            )}
          </button>

          <button
            type="button"
            disabled={analyzingVideo}
            onClick={triggerManualAnalysis}
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
          >
            {analyzingVideo ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {analyzingVideo ? 'Analyzing Frame...' : 'Analyze Frame with AI'}
          </button>

          {inputMode === 'upload' && (
            <button
              type="button"
              onClick={handleSwitchToDemo}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <RotateCcw className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
              Back to Demo Feed
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-medium text-emerald-700">
            <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
            {delegateStatus}
          </span>
          <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 font-mono font-semibold tabular-nums text-slate-700">
            {fps.toFixed(1)} FPS &bull; {inferenceMs.toFixed(0)} ms
          </span>
        </div>
      </div>

      {/* Active Feed Status */}
      <div
        role="status"
        className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2 text-xs ${
          inputMode === 'upload'
            ? 'border-sky-200 bg-sky-50 text-sky-900'
            : 'border-slate-200 bg-white text-slate-600'
        }`}
      >
        <span className="inline-flex items-center gap-2">
          <Video className="h-4 w-4 shrink-0 text-sky-600" aria-hidden="true" />
          {inputMode === 'upload' ? (
            <>
              Playing Uploaded Media: <strong>{uploadedFileName}</strong> ({uploadedKind ?? 'media'})
            </>
          ) : (
            <>
              Showing <strong>Demo Drone Stream</strong> for {gisContext.name}. Upload your MP4/WebM clip above to automatically run Vision AI analysis.
            </>
          )}
        </span>
      </div>

      {uploadError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-700"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{uploadError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-8">
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-900 shadow-2xs">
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

          {/* Instant AI Scene Explanation Card */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-slate-900">
                  AI Video &amp; Scene Analysis
                </h3>
              </div>

              <div className="flex items-center gap-2">
                {videoAnalysis && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    {videoAnalysis.engine === 'Live Google Gemini'
                      ? 'Gemini Vision'
                      : 'Spatial Analysis'}{' '}
                    &bull; {(videoAnalysis.output.data_confidence_score * 100).toFixed(0)}% Confidence
                  </span>
                )}
                <button
                  type="button"
                  onClick={toggleRecording}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    isRecording
                      ? 'bg-red-600 text-white hover:bg-red-700'
                      : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Camera className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  {isRecording ? 'Stop & Save Video' : 'Record Annotated Video'}
                </button>
                {recordedBlobUrl && (
                  <a
                    href={recordedBlobUrl}
                    download={`aegis-isro-drone-${gisContext.scenarioId}.webm`}
                    className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Save Clip
                  </a>
                )}
              </div>
            </div>

            {analyzingVideo && (
              <div className="flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-xs font-medium text-indigo-800">
                <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
                Analyzing uploaded video frame for trapped people, vehicles, water levels, and hazards...
              </div>
            )}

            {videoAiError && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                AI analysis notice: {videoAiError}. Click <strong>Analyze Frame with AI</strong> to retry.
              </div>
            )}

            {!analyzingVideo && !videoAnalysis && (
              <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 text-xs text-slate-600">
                Upload a disaster video or image above (or click <strong>Analyze Frame with AI</strong>) to get an immediate AI explanation of what is visible in the footage.
              </p>
            )}

            {videoAnalysis && (
              <div className="space-y-3 text-xs">
                <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-slate-800 leading-relaxed">
                  <strong>Scene Summary:</strong>{' '}
                  {videoAnalysis.output.change_detection_notes}
                </p>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {(
                    [
                      ['People', videoAnalysis.output.detected_summary.person],
                      ['Vehicles', videoAnalysis.output.detected_summary.vehicle],
                      ['Buildings', videoAnalysis.output.detected_summary.building],
                      ['Boats', videoAnalysis.output.detected_summary.boat],
                      ['Total', videoAnalysis.output.detected_summary.total],
                    ] as const
                  ).map(([label, count]) => (
                    <div
                      key={label}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-center"
                    >
                      <div className="text-[11px] text-slate-500">{label}</div>
                      <div className="font-mono text-base font-bold tabular-nums text-slate-900">
                        {count}
                      </div>
                    </div>
                  ))}
                </div>

                {videoAnalysis.output.visual_hazards.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="font-semibold text-slate-700">
                      Observed Hazards:
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {videoAnalysis.output.visual_hazards.map((hz, i) => (
                        <div
                          key={i}
                          className="rounded-lg border border-slate-200 bg-white p-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900">
                              {hz.tag}
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                hz.severity === 'Critical'
                                  ? 'border-red-200 bg-red-50 text-red-700'
                                  : hz.severity === 'Severe'
                                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                                    : 'border-sky-200 bg-sky-50 text-sky-700'
                              }`}
                            >
                              {hz.severity}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-slate-600">
                            {hz.evidence}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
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
