'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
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
import { validateUploadedFileMeta } from '@/lib/security';
import type {
  CameraIntrinsics,
  DetectionRecord,
  UAVTelemetry,
  VerifiedGISContext,
} from '@/types/aegis';

interface UseEdgeVideoLoopParams {
  isActive: boolean;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  detectorRef: React.RefObject<MediaPipeDetectorLike | null>;
  modelReady: boolean;
  inputMode: 'harness' | 'upload';
  harnessRunning: boolean;
  hazardType: VerifiedGISContext['hazardType'];
  uavTelemetry: UAVTelemetry;
  intrinsics: CameraIntrinsics;
  uploadedFileName: string | null;
  onUpdateDetections: (next: DetectionRecord[]) => void;
  onCaptureFrameForAgent: (
    base64: string | undefined,
    mimeType: 'image/jpeg' | undefined
  ) => void;
  onAnalyzeUploadedFrame?: (
    base64: string,
    mimeType: 'image/jpeg',
    records: DetectionRecord[],
    fileName: string
  ) => void;
  onStartUpload: (fileName: string) => void;
  onUploadError: (message: string | null) => void;
}

/** Captures a compact 640x360 JPEG (~35 KB) so Vercel / Gemini analyzes frames rapidly. */
function captureCompactJpeg(canvas: HTMLCanvasElement): string | undefined {
  try {
    const thumb = document.createElement('canvas');
    thumb.width = 640;
    thumb.height = 360;
    const tctx = thumb.getContext('2d');
    if (!tctx) return canvas.toDataURL('image/jpeg', 0.65);
    tctx.drawImage(canvas, 0, 0, 640, 360);
    return thumb.toDataURL('image/jpeg', 0.68);
  } catch {
    return undefined;
  }
}

function drawMediaFitted(
  ctx: CanvasRenderingContext2D,
  source: HTMLVideoElement | HTMLImageElement,
  srcWidth: number,
  srcHeight: number
) {
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, EDGE_CANVAS_WIDTH, EDGE_CANVAS_HEIGHT);
  if (srcWidth <= 0 || srcHeight <= 0) {
    ctx.drawImage(source, 0, 0, EDGE_CANVAS_WIDTH, EDGE_CANVAS_HEIGHT);
    return;
  }
  const scale = Math.min(
    EDGE_CANVAS_WIDTH / srcWidth,
    EDGE_CANVAS_HEIGHT / srcHeight
  );
  const drawW = srcWidth * scale;
  const drawH = srcHeight * scale;
  const offsetX = (EDGE_CANVAS_WIDTH - drawW) / 2;
  const offsetY = (EDGE_CANVAS_HEIGHT - drawH) / 2;
  ctx.drawImage(source, offsetX, offsetY, drawW, drawH);
}

/**
 * Manages smooth canvas video playback, throttled MediaPipe inference (avoiding
 * main-thread stalls), compact JPEG frame capture, and instant AI scene triggering.
 */
export function useEdgeVideoLoop({
  isActive,
  canvasRef,
  videoRef,
  detectorRef,
  modelReady,
  inputMode,
  harnessRunning,
  hazardType,
  uavTelemetry,
  intrinsics,
  uploadedFileName,
  onUpdateDetections,
  onCaptureFrameForAgent,
  onAnalyzeUploadedFrame,
  onStartUpload,
  onUploadError,
}: UseEdgeVideoLoopParams) {
  const uploadedImgRef = useRef<HTMLImageElement | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const lastDetectionSyncRef = useRef<number>(0);
  const lastInferenceAtRef = useRef<number>(0);
  const cachedBoxesRef = useRef<RawDetectorBox[]>([]);
  const fpsRef = useRef<number>(0);
  const videoObjectUrlRef = useRef<string | null>(null);
  const pendingAutoAnalyzeRef = useRef<string | null>(null);

  const [fps, setFps] = useState<number>(0);
  const [inferenceMs, setInferenceMs] = useState<number>(0);
  const [uploadedKind, setUploadedKind] = useState<'image' | 'video' | null>(null);
  const [videoPlaying, setVideoPlaying] = useState<boolean>(false);

  const syncDetections = useCallback(
    (
      boxes: RawDetectorBox[],
      source: DetectionRecord['source'],
      canvas: HTMLCanvasElement
    ): DetectionRecord[] => {
      const records = convertBoxesToDetections(
        boxes,
        source,
        intrinsics,
        uavTelemetry,
        hazardType
      );
      onUpdateDetections(records);
      const compact = captureCompactJpeg(canvas);
      if (compact) {
        onCaptureFrameForAgent(compact, 'image/jpeg');
      }
      return records;
    },
    [
      hazardType,
      intrinsics,
      onCaptureFrameForAgent,
      onUpdateDetections,
      uavTelemetry,
    ]
  );

  const renderSinglePass = useCallback(
    (now: number, forceDetect = false, triggerAiIfPending = false) => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) return false;

      const t0 = performance.now();
      let boxes: RawDetectorBox[] = cachedBoxesRef.current;
      let source: DetectionRecord['source'] = 'mediapipe-edge-harness';
      let drewFrame = false;

      if (inputMode === 'harness') {
        const harnessBoxes = drawHarnessFrame(ctx, now / 1000, hazardType);
        const shouldDetect = forceDetect || now - lastInferenceAtRef.current >= 250;
        if (shouldDetect && modelReady) {
          lastInferenceAtRef.current = now;
          const mp = extractMediaPipeBoxes(detectorRef.current, canvas);
          boxes = mp.length > 0 ? mp : harnessBoxes;
        } else {
          boxes = harnessBoxes;
        }
        cachedBoxesRef.current = boxes;
        drewFrame = true;
      } else if (uploadedKind === 'video' && videoRef.current) {
        const vid = videoRef.current;
        if (vid.readyState >= 2) {
          source = 'mediapipe-edge-upload';
          drawMediaFitted(ctx, vid, vid.videoWidth, vid.videoHeight);
          if (modelReady && (forceDetect || now - lastInferenceAtRef.current >= 250)) {
            lastInferenceAtRef.current = now;
            boxes = extractMediaPipeBoxes(detectorRef.current, canvas);
            cachedBoxesRef.current = boxes;
          } else if (!modelReady) {
            boxes = [];
          }
          drewFrame = true;
        }
      } else if (uploadedKind === 'image' && uploadedImgRef.current) {
        const img = uploadedImgRef.current;
        source = 'mediapipe-edge-upload';
        drawMediaFitted(ctx, img, img.naturalWidth, img.naturalHeight);
        if (modelReady && (forceDetect || now - lastInferenceAtRef.current >= 250)) {
          lastInferenceAtRef.current = now;
          boxes = extractMediaPipeBoxes(detectorRef.current, canvas);
          cachedBoxesRef.current = boxes;
        } else if (!modelReady) {
          boxes = [];
        }
        drewFrame = true;
      }

      if (!drewFrame) return false;

      const elapsedMs = performance.now() - t0;
      setInferenceMs(Number(elapsedMs.toFixed(1)));
      drawAnnotatedOverlay(
        ctx,
        boxes,
        fpsRef.current || (uploadedKind === 'image' ? 1 : 24),
        elapsedMs,
        inputMode === 'harness'
          ? 'DEMO STREAM'
          : uploadedFileName ?? 'UAV UPLOAD',
        uavTelemetry
      );

      if (forceDetect || now - lastDetectionSyncRef.current > 900) {
        lastDetectionSyncRef.current = now;
        const records = syncDetections(boxes, source, canvas);
        if (triggerAiIfPending && pendingAutoAnalyzeRef.current) {
          const fileName = pendingAutoAnalyzeRef.current;
          pendingAutoAnalyzeRef.current = null;
          const compact = captureCompactJpeg(canvas);
          if (compact && onAnalyzeUploadedFrame) {
            onAnalyzeUploadedFrame(compact, 'image/jpeg', records, fileName);
          }
        }
      }
      return true;
    },
    [
      canvasRef,
      detectorRef,
      hazardType,
      inputMode,
      modelReady,
      onAnalyzeUploadedFrame,
      syncDetections,
      uavTelemetry,
      uploadedFileName,
      uploadedKind,
      videoRef,
    ]
  );

  const triggerManualAnalysis = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !onAnalyzeUploadedFrame) return;
    renderSinglePass(performance.now(), true, false);
    const compact = captureCompactJpeg(canvas);
    if (!compact) return;
    const records = convertBoxesToDetections(
      cachedBoxesRef.current,
      inputMode === 'upload' ? 'mediapipe-edge-upload' : 'mediapipe-edge-harness',
      intrinsics,
      uavTelemetry,
      hazardType
    );
    onAnalyzeUploadedFrame(
      compact,
      'image/jpeg',
      records,
      uploadedFileName ?? 'Aerial Frame'
    );
  }, [
    canvasRef,
    hazardType,
    inputMode,
    intrinsics,
    onAnalyzeUploadedFrame,
    renderSinglePass,
    uavTelemetry,
    uploadedFileName,
  ]);

  useEffect(() => {
    if (!isActive) return;

    const shouldLoop =
      (inputMode === 'harness' && harnessRunning) ||
      (inputMode === 'upload' && uploadedKind === 'video' && videoPlaying);

    if (!shouldLoop) {
      renderSinglePass(performance.now(), false, false);
      return;
    }

    let active = true;
    let frameCount = 0;
    let lastFpsAt = performance.now();

    const step = (now: number) => {
      if (!active) return;
      renderSinglePass(now, false, false);
      frameCount++;
      if (now - lastFpsAt >= 500) {
        const nextFps = Number(
          ((frameCount * 1000) / (now - lastFpsAt)).toFixed(1)
        );
        fpsRef.current = nextFps;
        setFps(nextFps);
        frameCount = 0;
        lastFpsAt = now;
      }
      animFrameRef.current = requestAnimationFrame(step);
    };

    animFrameRef.current = requestAnimationFrame(step);
    return () => {
      active = false;
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
    };
  }, [
    harnessRunning,
    inputMode,
    isActive,
    renderSinglePass,
    uploadedKind,
    videoPlaying,
  ]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;

    const handleLoadedData = () => {
      // Advance slightly past frame 0 black fade-in if duration permits, or draw immediately
      renderSinglePass(performance.now(), true, true);
      void vid
        .play()
        .then(() => setVideoPlaying(true))
        .catch(() => setVideoPlaying(false));
    };
    const handlePlay = () => setVideoPlaying(true);
    const handlePause = () => setVideoPlaying(false);
    const handleSeeked = () => renderSinglePass(performance.now(), true, false);
    const handleError = () => {
      setVideoPlaying(false);
      pendingAutoAnalyzeRef.current = null;
      onUploadError(
        'Could not play this video codec in your browser. Please use an H.264 MP4 or WebM file.'
      );
    };

    vid.addEventListener('loadeddata', handleLoadedData);
    vid.addEventListener('play', handlePlay);
    vid.addEventListener('pause', handlePause);
    vid.addEventListener('seeked', handleSeeked);
    vid.addEventListener('error', handleError);

    return () => {
      vid.removeEventListener('loadeddata', handleLoadedData);
      vid.removeEventListener('play', handlePlay);
      vid.removeEventListener('pause', handlePause);
      vid.removeEventListener('seeked', handleSeeked);
      vid.removeEventListener('error', handleError);
    };
  }, [onUploadError, renderSinglePass, videoRef]);

  useEffect(() => {
    return () => {
      if (videoObjectUrlRef.current) {
        URL.revokeObjectURL(videoObjectUrlRef.current);
      }
    };
  }, []);

  const toggleVideoPlay = useCallback(() => {
    const vid = videoRef.current;
    if (!vid || uploadedKind !== 'video') return;
    if (vid.paused) {
      void vid
        .play()
        .then(() => setVideoPlaying(true))
        .catch(() => onUploadError('Press Play again to resume video.'));
    } else {
      vid.pause();
      setVideoPlaying(false);
    }
  }, [onUploadError, uploadedKind, videoRef]);

  const clearUpload = useCallback(() => {
    const vid = videoRef.current;
    if (vid) {
      vid.pause();
      vid.removeAttribute('src');
      vid.load();
    }
    if (videoObjectUrlRef.current) {
      URL.revokeObjectURL(videoObjectUrlRef.current);
      videoObjectUrlRef.current = null;
    }
    uploadedImgRef.current = null;
    cachedBoxesRef.current = [];
    pendingAutoAnalyzeRef.current = null;
    setUploadedKind(null);
    setVideoPlaying(false);
  }, [videoRef]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    onUploadError(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const validation = validateUploadedFileMeta({
      type: file.type,
      size: file.size,
      name: file.name,
    });
    if (!validation.ok) {
      onUploadError(validation.error);
      return;
    }

    if (videoObjectUrlRef.current) {
      URL.revokeObjectURL(videoObjectUrlRef.current);
      videoObjectUrlRef.current = null;
    }
    const objectUrl = URL.createObjectURL(file);
    const isImage =
      file.type.startsWith('image/') ||
      /\.(jpe?g|png|webp)$/i.test(file.name);
    const isVideo =
      file.type.startsWith('video/') ||
      /\.(mp4|webm|mov|m4v)$/i.test(file.name);

    cachedBoxesRef.current = [];
    pendingAutoAnalyzeRef.current = file.name;
    onStartUpload(file.name);

    if (isImage) {
      const vid = videoRef.current;
      if (vid) {
        vid.pause();
        vid.removeAttribute('src');
      }
      setVideoPlaying(false);
      setUploadedKind('image');

      const img = new Image();
      img.onload = () => {
        uploadedImgRef.current = img;
        renderSinglePass(performance.now(), true, true);
        URL.revokeObjectURL(objectUrl);
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        pendingAutoAnalyzeRef.current = null;
        onUploadError('Unable to read uploaded image.');
      };
      img.src = objectUrl;
      return;
    }

    if (isVideo && videoRef.current) {
      uploadedImgRef.current = null;
      videoObjectUrlRef.current = objectUrl;
      setUploadedKind('video');
      const vid = videoRef.current;
      vid.src = objectUrl;
      vid.loop = true;
      vid.muted = true;
      vid.playsInline = true;
      vid.preload = 'auto';
      vid.load();
    }
  };

  return {
    fps,
    inferenceMs,
    uploadedKind,
    videoPlaying,
    toggleVideoPlay,
    clearUpload,
    handleFileUpload,
    triggerManualAnalysis,
  };
}
