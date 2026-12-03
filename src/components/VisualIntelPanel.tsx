'use client';

import { useEffect, useRef, useState } from 'react';
import NextImage from 'next/image';
import {
  AlertOctagon,
  CheckCircle2,
  Eye,
  EyeOff,
  Film,
  Image as ImageIcon,
  Info,
  Layers,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ExtractedKeyframe, VisionAgentOutput } from '@/lib/types';
import { drawBoxesOnContext } from '@/lib/videoProcessor';

interface VisualIntelPanelProps {
  mediaKind: 'image' | 'video' | 'none';
  mediaFileName: string | null;
  mediaPreviewUrl: string | null;
  frames: ExtractedKeyframe[];
  totalBytes: number;
  avgMotionScore: number;
  mediaError: string | null;
  isProcessingMedia: boolean;
  vision: VisionAgentOutput | null;
  onFileSelected: (file: File) => void;
  onClearMedia: () => void;
}

export function VisualIntelPanel({
  mediaKind,
  mediaFileName,
  mediaPreviewUrl,
  frames,
  totalBytes,
  avgMotionScore,
  mediaError,
  isProcessingMedia,
  vision,
  onFileSelected,
  onClearMedia,
}: VisualIntelPanelProps) {
  const [selectedFrameIdx, setSelectedFrameIdx] = useState(0);
  const [highlightedBoxId, setHighlightedBoxId] = useState<string | null>(null);
  const [showBoxes, setShowBoxes] = useState(true);
  const [viewMode, setViewMode] = useState<'canvas' | 'video'>('canvas');
  const [isDragging, setIsDragging] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const safeFrameIdx =
    selectedFrameIdx < frames.length ? selectedFrameIdx : 0;
  const activeFrame = frames[safeFrameIdx] ?? null;

  const frameDetections = (vision?.detections ?? []).filter(
    (d) => d.frameIndex === (activeFrame?.index ?? 0)
  );

  useEffect(() => {
    setSelectedFrameIdx(0);
    setHighlightedBoxId(null);
    setViewMode('canvas');
  }, [frames]);

  useEffect(() => {
    if (viewMode !== 'canvas' || !activeFrame) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      const w = img.naturalWidth || 640;
      const h = img.naturalHeight || 360;
      canvas.width = w;
      canvas.height = h;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      if (showBoxes && frameDetections.length > 0) {
        drawBoxesOnContext(ctx, w, h, frameDetections, highlightedBoxId);
      }
    };
    img.src = activeFrame.dataUrl;

    return () => {
      cancelled = true;
    };
  }, [activeFrame, frameDetections, highlightedBoxId, showBoxes, viewMode]);

  const handleFiles = (files: FileList | null) => {
    const file = files?.[0];
    if (file) {
      onFileSelected(file);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Left: Upload + Canvas Viewer + 8-Keyframe Filmstrip */}
      <section className="space-y-4 lg:col-span-7">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            handleFiles(e.dataTransfer.files);
          }}
          className={`rounded-xl border-2 border-dashed bg-white p-4 transition ${
            isDragging
              ? 'border-sky-500 bg-sky-50/70'
              : 'border-slate-300 hover:border-slate-400'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.jpg,.jpeg,.png,.webp"
            className="hidden"
            onChange={(e) => handleFiles(e.target.files)}
          />
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
                <Upload className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  {mediaFileName
                    ? mediaFileName
                    : 'Upload Drone / Ground Photo or Video'}
                </h2>
                <p className="text-xs text-slate-500">
                  {frames.length > 0
                    ? `${frames.length} keyframe(s) extracted (${(
                        totalBytes / 1024
                      ).toFixed(0)} KB total, avg motion ${avgMotionScore}/100)`
                    : 'Browser extracts up to 8 sharp keyframes (< 900 KB) — zero large server uploads.'}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                disabled={isProcessingMedia}
                onClick={() => fileInputRef.current?.click()}
                className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
              >
                {isProcessingMedia ? 'Extracting...' : 'Choose Media'}
              </button>
              {frames.length > 0 && (
                <button
                  type="button"
                  onClick={onClearMedia}
                  aria-label="Clear uploaded media"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear
                </button>
              )}
            </div>
          </div>

          {mediaError && (
            <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {mediaError}
            </div>
          )}
        </div>

        {/* Viewer Surface */}
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              {mediaKind === 'video' ? (
                <Film className="h-4 w-4 text-sky-600" />
              ) : (
                <ImageIcon className="h-4 w-4 text-sky-600" />
              )}
              <span>
                {activeFrame
                  ? `Keyframe ${activeFrame.index + 1}/${frames.length} @ ${activeFrame.timestampSec.toFixed(1)}s`
                  : 'Visual Frame Preview'}
              </span>
              {activeFrame && (
                <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-mono text-slate-700">
                  {frameDetections.length} boxes
                </span>
              )}
            </div>

            {frames.length > 0 && (
              <div className="flex items-center gap-2">
                {mediaKind === 'video' && mediaPreviewUrl && (
                  <div className="flex rounded-md border border-slate-200 bg-white p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setViewMode('canvas')}
                      className={`rounded px-2 py-0.5 font-medium ${
                        viewMode === 'canvas'
                          ? 'bg-sky-600 text-white'
                          : 'text-slate-600'
                      }`}
                    >
                      AI Boxes
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('video')}
                      className={`rounded px-2 py-0.5 font-medium ${
                        viewMode === 'video'
                          ? 'bg-sky-600 text-white'
                          : 'text-slate-600'
                      }`}
                    >
                      Play Video
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setShowBoxes((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  {showBoxes ? (
                    <Eye className="h-3.5 w-3.5 text-sky-600" />
                  ) : (
                    <EyeOff className="h-3.5 w-3.5 text-slate-400" />
                  )}
                  <span>{showBoxes ? 'Boxes On' : 'Boxes Off'}</span>
                </button>
              </div>
            )}
          </div>

          <div className="relative flex min-h-[280px] items-center justify-center bg-slate-900/95 p-2">
            {frames.length === 0 ? (
              <div className="p-8 text-center text-slate-300">
                <Layers className="mx-auto h-8 w-8 text-slate-400" />
                <p className="mt-2 text-xs font-medium">
                  No media loaded yet. Drop an MP4/JPG clip to enable AI object detection.
                </p>
              </div>
            ) : viewMode === 'video' && mediaPreviewUrl ? (
              <video
                src={mediaPreviewUrl}
                controls
                muted
                playsInline
                className="max-h-[380px] w-full rounded object-contain"
              />
            ) : (
              <canvas
                ref={canvasRef}
                className="max-h-[380px] w-auto max-w-full rounded object-contain"
              />
            )}
          </div>

          {/* Box Color Legend */}
          {frames.length > 0 && (
            <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 bg-white px-4 py-1.5 text-[10px] font-medium text-slate-600">
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs bg-rose-600" /> Person
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs bg-amber-600" /> Vehicle
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs bg-sky-600" /> Active Hazard
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs bg-indigo-600" /> Structure
              </span>
            </div>
          )}

          {/* 8-Keyframe Filmstrip */}
          {frames.length > 0 && (
            <div className="border-t border-slate-200 bg-slate-50 p-3">
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
                {frames.map((frame, i) => {
                  const isSelected = i === safeFrameIdx && viewMode === 'canvas';
                  const boxCount = (vision?.detections ?? []).filter(
                    (d) => d.frameIndex === frame.index
                  ).length;
                  return (
                    <button
                      key={frame.index}
                      type="button"
                      onClick={() => {
                        setSelectedFrameIdx(i);
                        setHighlightedBoxId(null);
                        setViewMode('canvas');
                      }}
                      className={`group overflow-hidden rounded-lg border text-left transition ${
                        isSelected
                          ? 'border-sky-600 ring-2 ring-sky-200'
                          : 'border-slate-200 bg-white hover:border-slate-400'
                      }`}
                    >
                      <div className="relative aspect-video w-full bg-slate-900">
                        <NextImage
                          src={frame.dataUrl}
                          alt={`Keyframe ${frame.index + 1}`}
                          fill
                          unoptimized
                          className="object-cover"
                        />
                        {boxCount > 0 && (
                          <span className="absolute right-1 top-1 rounded bg-sky-600 px-1 text-[9px] font-bold text-white">
                            {boxCount}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between px-1.5 py-1 text-[10px] font-mono text-slate-600">
                        <span>{frame.timestampSec.toFixed(1)}s</span>
                        <span>M:{frame.motionScore}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Right: Agent 1 Assessment & Detection Chips */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
        <div className="border-b border-slate-100 pb-3">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-700">
            Agent 1 • Multimodal Vision Assessment
          </span>
          <h2 className="mt-0.5 text-base font-bold text-slate-900">
            Detected Hazard, Impact &amp; Object Boxes
          </h2>
        </div>

        {!vision ? (
          <div className="py-10 text-center">
            <ImageIcon className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-2 text-xs text-slate-500">
              Upload a photo/video and click{' '}
              <span className="font-semibold text-sky-700">
                Run 5-Agent Pipeline
              </span>{' '}
              to receive Gemini 2D bounding boxes and strict hazard classification.
            </p>
          </div>
        ) : !vision.isDisaster ? (
          <div className="mt-4 space-y-3 rounded-xl border border-rose-200 bg-rose-50 p-4">
            <div className="flex items-center gap-2 text-sm font-bold text-rose-800">
              <AlertOctagon className="h-5 w-5 text-rose-600" />
              Non-Disaster Media Rejected
            </div>
            <p className="text-xs leading-relaxed text-rose-700">
              {vision.rejectionReason || vision.summary}
            </p>
            <div className="rounded-lg bg-white/80 px-3 py-2 text-[11px] font-medium text-rose-800">
              Rescue dispatch orders were automatically halted (0 units allocated) to prevent false-alarm resource waste.
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {vision.isTelemetryOnly && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div>
                  <div className="font-bold">Telemetry-Only Mode (No Imagery)</div>
                  <p className="mt-0.5 text-[11px] text-amber-800">
                    Visual confidence is 0% because no field photo or drone video was attached. Severity reflects live Open-Meteo weather and GloFAS river telemetry only.
                  </p>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-bold text-sky-800">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {vision.hazardType}
              </span>
              <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-800">
                Severity: {vision.severity}
              </span>
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700">
                {vision.isTelemetryOnly
                  ? 'Visual Conf: 0% (No Media)'
                  : `Confidence ${vision.confidencePct}%`}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <div className="text-[11px] text-slate-500">Hazard Coverage</div>
                <div className="text-sm font-bold text-slate-900">
                  {vision.hazardCoveragePct}%
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <div className="text-[11px] text-slate-500">Exposed People</div>
                <div className="text-sm font-bold text-slate-900">
                  {vision.isTelemetryOnly ? 'N/A (No media)' : `~${vision.exposedPeopleEstimate}`}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <div className="text-[11px] text-slate-500">Exposed Vehicles</div>
                <div className="text-sm font-bold text-slate-900">
                  {vision.isTelemetryOnly ? 'N/A (No media)' : `~${vision.exposedVehiclesEstimate}`}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <div className="text-[11px] text-slate-500">Motion Index</div>
                <div className="text-sm font-bold text-slate-900">
                  {vision.avgMotionScore}/100
                </div>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div>
                <span className="font-semibold text-slate-800">Assessment: </span>
                <span className="text-slate-600">{vision.summary}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-800">Timeline: </span>
                <span className="text-slate-600">
                  {vision.timelineProgression}
                </span>
              </div>
              <div className="rounded-lg border border-sky-100 bg-sky-50/70 p-2.5 text-sky-900">
                <span className="font-semibold">Immediate Action: </span>
                {vision.recommendedImmediateAction}
              </div>
            </div>

            {vision.affectedInfrastructure.length > 0 && (
              <div>
                <div className="text-xs font-semibold text-slate-800">
                  Affected Infrastructure
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {vision.affectedInfrastructure.map((item, idx) => (
                    <span
                      key={idx}
                      className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div>
              <div className="text-xs font-semibold text-slate-800">
                2D Object Bounding Boxes ({vision.detections.length})
              </div>
              {vision.detections.length === 0 ? (
                <p className="mt-1 text-xs text-slate-500">
                  No distinct bounding boxes returned for current input.
                </p>
              ) : (
                <div className="mt-1.5 flex max-h-36 flex-wrap gap-1.5 overflow-y-auto pr-1">
                  {vision.detections.map((det) => {
                    const active = highlightedBoxId === det.id;
                    return (
                      <button
                        key={det.id}
                        type="button"
                        onClick={() => {
                          setSelectedFrameIdx(det.frameIndex);
                          setHighlightedBoxId(det.id);
                          setViewMode('canvas');
                          setShowBoxes(true);
                        }}
                        className={`rounded-md border px-2 py-1 text-[11px] shadow-2xs transition ${
                          active
                            ? 'border-sky-600 bg-sky-50 text-sky-900'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-sky-400 hover:bg-sky-50'
                        }`}
                      >
                        <span className="font-semibold">{det.label}</span>{' '}
                        <span className="text-slate-400">
                          F{det.frameIndex + 1} · {det.confidencePct}%
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
