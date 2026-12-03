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
      {/* Left: Upload + Frame Viewer */}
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
                    : 'Upload Disaster Photo or Video'}
                </h2>
                <p className="text-xs text-slate-500">
                  {frames.length > 0
                    ? `Ready: ${frames.length} clear photo frame(s) (${(
                        totalBytes / 1024
                      ).toFixed(0)} KB)`
                    : 'Pick any JPG, PNG, or MP4 clip. Key frames are picked automatically.'}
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
                {isProcessingMedia ? 'Reading...' : 'Choose File'}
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
                  ? `Frame ${activeFrame.index + 1} of ${frames.length} (${activeFrame.timestampSec.toFixed(1)}s)`
                  : 'Photo & Video Preview'}
              </span>
              {activeFrame && frameDetections.length > 0 && (
                <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800">
                  {frameDetections.length} spotted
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
                      Frames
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
                      Watch Video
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
                  <span>{showBoxes ? 'Hide Boxes' : 'Show Boxes'}</span>
                </button>
              </div>
            )}
          </div>

          <div className="relative flex min-h-[280px] items-center justify-center bg-slate-900/95 p-2">
            {frames.length === 0 ? (
              <div className="p-8 text-center text-slate-300">
                <Layers className="mx-auto h-8 w-8 text-slate-400" />
                <p className="mt-2 text-xs font-medium">
                  Upload a photo or video above so the AI can spot damage and people.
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

          {/* Color Legend */}
          {frames.length > 0 && (
            <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 bg-white px-4 py-1.5 text-[10px] font-medium text-slate-600">
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs bg-rose-600" /> Person
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs bg-amber-600" /> Vehicle
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs bg-sky-600" /> Danger Area
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-xs bg-indigo-600" /> Building
              </span>
            </div>
          )}

          {/* Filmstrip */}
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
                          alt={`Frame ${frame.index + 1}`}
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
                      <div className="px-1.5 py-1 text-center text-[10px] font-mono text-slate-600">
                        {frame.timestampSec.toFixed(1)}s
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Right: Plain Summary & Spotted Items */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
        <div className="border-b border-slate-100 pb-3">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-700">
            Visual Check Result
          </span>
          <h2 className="mt-0.5 text-base font-bold text-slate-900">
            What We Found in the Media
          </h2>
        </div>

        {!vision ? (
          <div className="py-10 text-center">
            <ImageIcon className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-2 text-xs text-slate-500">
              Upload a photo or video and click{' '}
              <span className="font-semibold text-sky-700">
                Analyze &amp; Plan Rescue
              </span>{' '}
              to see what the AI spots.
            </p>
          </div>
        ) : !vision.isDisaster ? (
          <div className="mt-4 space-y-3 rounded-xl border border-rose-200 bg-rose-50 p-4">
            <div className="flex items-center gap-2 text-sm font-bold text-rose-800">
              <AlertOctagon className="h-5 w-5 text-rose-600" />
              No Disaster Seen in File
            </div>
            <p className="text-xs leading-relaxed text-rose-700">
              {vision.rejectionReason || vision.summary}
            </p>
            <div className="rounded-lg bg-white/80 px-3 py-2 text-[11px] font-medium text-rose-800">
              No rescue teams were sent out so resources stay free for real emergencies.
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {vision.isTelemetryOnly && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div>
                  <div className="font-bold">No Photo or Video Added Yet</div>
                  <p className="mt-0.5 text-[11px] text-amber-800">
                    The danger level below comes from live weather and river data. Upload a photo or video clip for visual proof.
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
                Level: {vision.severity}
              </span>
              {!vision.isTelemetryOnly && (
                <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700">
                  {vision.confidencePct}% Sure
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <div className="text-[11px] text-slate-500">Area Covered</div>
                <div className="text-sm font-bold text-slate-900">
                  {vision.hazardCoveragePct}%
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <div className="text-[11px] text-slate-500">People Seen</div>
                <div className="text-sm font-bold text-slate-900">
                  {vision.isTelemetryOnly ? 'No photo yet' : `~${vision.exposedPeopleEstimate}`}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <div className="text-[11px] text-slate-500">Vehicles Seen</div>
                <div className="text-sm font-bold text-slate-900">
                  {vision.isTelemetryOnly ? 'No photo yet' : `~${vision.exposedVehiclesEstimate}`}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <div className="text-[11px] text-slate-500">Frames Checked</div>
                <div className="text-sm font-bold text-slate-900">
                  {vision.framesAnalyzed}
                </div>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div>
                <span className="font-semibold text-slate-800">Summary: </span>
                <span className="text-slate-600">{vision.summary}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-800">What Changed: </span>
                <span className="text-slate-600">
                  {vision.timelineProgression}
                </span>
              </div>
              <div className="rounded-lg border border-sky-100 bg-sky-50/70 p-2.5 text-sky-900">
                <span className="font-semibold">Do Right Now: </span>
                {vision.recommendedImmediateAction}
              </div>
            </div>

            {vision.affectedInfrastructure.length > 0 && (
              <div>
                <div className="text-xs font-semibold text-slate-800">
                  Affected Places &amp; Roads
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
                Spotted Items ({vision.detections.length}) — Click to view
              </div>
              {vision.detections.length === 0 ? (
                <p className="mt-1 text-xs text-slate-500">
                  No separate object boxes drawn yet.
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
                          Photo {det.frameIndex + 1}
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
