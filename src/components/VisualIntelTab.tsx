'use client';

import React, { useEffect, useRef, useState } from 'react';
import NextImage from 'next/image';
import {
  AlertTriangle,
  CheckCircle2,
  Image as ImageIcon,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trash2,
  UploadCloud,
  Video,
} from 'lucide-react';
import { extractMediaKeyframes } from '@/lib/mediaExtractor';
import type {
  ExtractedFrame,
  TelemetryResponse,
  VisualAssessment,
} from '@/types/aegis';

interface VisualIntelTabProps {
  telemetry: TelemetryResponse;
  assessment: VisualAssessment | null;
  onAssessmentComplete: (result: VisualAssessment | null) => void;
  onFeedback: (message: string) => void;
}

/**
 * Tab 2: Upload any disaster photo or video clip, preview locally in real time,
 * inspect client-extracted compressed keyframes (< 350 KB total), and run fast
 * Gemini multimodal assessment with explicit non-disaster rejection.
 */
export default function VisualIntelTab({
  telemetry,
  assessment,
  onAssessmentComplete,
  onFeedback,
}: VisualIntelTabProps) {
  const previewUrlRef = useRef<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [mediaFileName, setMediaFileName] = useState<string | null>(null);
  const [mediaKind, setMediaKind] = useState<'image' | 'video' | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [frames, setFrames] = useState<ExtractedFrame[]>([]);
  const [totalBytes, setTotalBytes] = useState<number>(0);
  const [extracting, setExtracting] = useState<boolean>(false);
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  const analyzeExtractedFrames = async (
    kind: 'image' | 'video',
    extracted: ExtractedFrame[],
    fileName: string
  ) => {
    setAnalyzing(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/analyze-media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          zoneName: telemetry.zoneName,
          lat: telemetry.center.lat,
          lon: telemetry.center.lon,
          mediaKind: kind,
          weatherSummary: `${telemetry.weather.condition}, ${telemetry.weather.temperatureC} C, ${telemetry.weather.precipitationMm} mm rain`,
          frames: extracted.map((f) => ({
            timestampSec: f.timestampSec,
            mimeType: f.mimeType,
            dataUrl: f.dataUrl,
          })),
        }),
      });

      const raw = await res.text();
      let parsed: { assessment?: VisualAssessment; error?: string } | null = null;
      try {
        parsed = JSON.parse(raw) as {
          assessment?: VisualAssessment;
          error?: string;
        };
      } catch {
        throw new Error(`Unexpected response from server (HTTP ${res.status}).`);
      }

      if (!res.ok || !parsed?.assessment) {
        throw new Error(parsed?.error ?? `Analysis failed (HTTP ${res.status}).`);
      }

      onAssessmentComplete(parsed.assessment);
      onFeedback(
        parsed.assessment.isDisaster
          ? `Verified ${parsed.assessment.hazardType} (${parsed.assessment.severity}) in ${fileName}.`
          : `Checked ${fileName}: flagged as non-disaster media.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSelectedFile = async (file: File) => {
    setErrorMsg(null);
    setExtracting(true);
    onAssessmentComplete(null);

    try {
      const result = await extractMediaKeyframes(file);
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
      const nextUrl = URL.createObjectURL(file);
      previewUrlRef.current = nextUrl;

      setPreviewUrl(nextUrl);
      setMediaFileName(file.name);
      setMediaKind(result.kind);
      setFrames(result.frames);
      setTotalBytes(result.totalBytes);
      setExtracting(false);

      await analyzeExtractedFrames(result.kind, result.frames, file.name);
    } catch (err) {
      setExtracting(false);
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleClear = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewUrl(null);
    setMediaFileName(null);
    setMediaKind(null);
    setFrames([]);
    setTotalBytes(0);
    setErrorMsg(null);
    onAssessmentComplete(null);
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Left: Drag-and-drop Upload, Native Media Player & Extracted Keyframe Strip */}
      <div className="space-y-4 lg:col-span-7">
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped) void handleSelectedFile(dropped);
          }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition ${
            dragActive
              ? 'border-sky-500 bg-sky-50'
              : 'border-slate-300 bg-white hover:border-sky-400 hover:bg-slate-50'
          }`}
        >
          <UploadCloud className="h-8 w-8 text-sky-600" aria-hidden="true" />
          <div className="mt-2 text-sm font-semibold text-slate-900">
            Drop disaster photo or video here, or click to browse
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Supports JPG, PNG, WebP, MP4, WebM, MOV. Keyframes are compressed in your browser (&lt; 350 KB) before fast AI upload.
          </p>
          <input
            type="file"
            aria-label="Upload disaster photo or video"
            accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime,.jpg,.jpeg,.png,.webp,.mp4,.webm,.mov,.m4v"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void handleSelectedFile(f);
            }}
            className="sr-only"
          />
        </label>

        {errorMsg && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        {previewUrl && (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
              <span className="inline-flex items-center gap-2 font-semibold text-slate-800">
                {mediaKind === 'video' ? (
                  <Video className="h-4 w-4 text-sky-600" aria-hidden="true" />
                ) : (
                  <ImageIcon className="h-4 w-4 text-sky-600" aria-hidden="true" />
                )}
                {mediaFileName}
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={analyzing || extracting || frames.length === 0 || !mediaKind}
                  onClick={() => {
                    if (mediaKind && mediaFileName) {
                      void analyzeExtractedFrames(mediaKind, frames, mediaFileName);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
                >
                  {analyzing ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {analyzing ? 'Analyzing...' : 'Re-Analyze'}
                </button>
                <button
                  type="button"
                  onClick={handleClear}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Clear
                </button>
              </div>
            </div>

            <div className="bg-slate-950 flex items-center justify-center">
              {mediaKind === 'video' ? (
                <video
                  src={previewUrl}
                  controls
                  muted
                  playsInline
                  className="max-h-[360px] w-full object-contain"
                />
              ) : (
                <NextImage
                  src={previewUrl}
                  alt={mediaFileName ?? 'Uploaded disaster photo'}
                  width={960}
                  height={540}
                  unoptimized
                  className="max-h-[360px] w-full object-contain"
                />
              )}
            </div>

            {frames.length > 0 && (
              <div className="border-t border-slate-200 bg-slate-50 p-3 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-medium text-slate-600">
                  <span>
                    Extracted Keyframes Sent to AI ({frames.length})
                  </span>
                  <span className="font-mono text-emerald-700">
                    {(totalBytes / 1024).toFixed(1)} KB total (&lt; 350 KB limit)
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {frames.map((frame) => (
                    <div
                      key={frame.index}
                      className="overflow-hidden rounded-lg border border-slate-200 bg-white"
                    >
                      <NextImage
                        src={frame.dataUrl}
                        alt={`Keyframe at ${frame.timestampSec}s`}
                        width={640}
                        height={360}
                        unoptimized
                        className="aspect-video w-full object-cover"
                      />
                      <div className="px-1.5 py-1 text-center font-mono text-[10px] text-slate-500">
                        {mediaKind === 'video' ? `${frame.timestampSec}s` : 'Photo'}{' '}
                        &bull; {Math.round(frame.bytes / 1024)} KB
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right: Verified Visual Assessment Results */}
      <aside className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900">
            Visual Incident Assessment
          </h2>
          {assessment && (
            <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
              {assessment.engineUsed}
            </span>
          )}
        </div>

        {(extracting || analyzing) && (
          <div className="flex items-center gap-2.5 rounded-lg border border-sky-200 bg-sky-50 p-3.5 text-xs font-medium text-sky-900">
            <RefreshCw className="h-4 w-4 animate-spin text-sky-600" aria-hidden="true" />
            <span>
              {extracting
                ? 'Extracting compressed keyframes from media...'
                : 'Inspecting frames with Gemini Vision AI...'}
            </span>
          </div>
        )}

        {!extracting && !analyzing && !assessment && (
          <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500 leading-relaxed">
            Upload a disaster photo or short video clip on the left. Extracted keyframes are inspected automatically for hazard type, severity, affected infrastructure, and non-disaster verification.
          </div>
        )}

        {assessment && !assessment.isDisaster && (
          <div className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
            <div className="flex items-center gap-2 font-bold text-amber-800">
              <ShieldAlert className="h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
              No Disaster Hazard Detected (Non-Emergency Media)
            </div>
            <p className="text-slate-800 leading-relaxed">
              {assessment.rejectionReason ?? assessment.summary}
            </p>
            <div className="rounded-lg border border-amber-200 bg-white px-3 py-2 text-[11px] text-slate-700">
              <strong>Guidance:</strong> Please upload authentic flood, landslide, fire, storm, or structural damage footage to activate rescue dispatch.
            </div>
          </div>
        )}

        {assessment && assessment.isDisaster && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 font-bold text-sky-800">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Hazard: {assessment.hazardType}
              </span>
              <span
                className={`rounded-full border px-3 py-1 font-bold ${
                  assessment.severity === 'Critical'
                    ? 'border-red-200 bg-red-50 text-red-700'
                    : assessment.severity === 'Severe'
                      ? 'border-amber-200 bg-amber-50 text-amber-800'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                }`}
              >
                Severity: {assessment.severity}
              </span>
              <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 font-mono font-semibold text-slate-700">
                {assessment.confidencePct}% Confidence
              </span>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-slate-800 leading-relaxed">
              <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                AI Visual Summary
              </div>
              {assessment.summary}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-slate-200 bg-white p-3">
                <div className="text-[11px] text-slate-500">
                  Exposed People (Est.)
                </div>
                <div className="mt-1 font-mono text-lg font-bold text-slate-900">
                  ~{assessment.exposedPeopleEstimate}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-3">
                <div className="text-[11px] text-slate-500">Frames Checked</div>
                <div className="mt-1 font-mono text-lg font-bold text-slate-900">
                  {assessment.framesAnalyzed}
                </div>
              </div>
            </div>

            {assessment.affectedInfrastructure.length > 0 && (
              <div className="space-y-1.5">
                <div className="font-semibold text-slate-700">
                  Visible Impacted Elements:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {assessment.affectedInfrastructure.map((item, i) => (
                    <span
                      key={i}
                      className="rounded-md border border-slate-200 bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-800"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-950">
              <strong>Immediate Action:</strong> {assessment.recommendedAction}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
