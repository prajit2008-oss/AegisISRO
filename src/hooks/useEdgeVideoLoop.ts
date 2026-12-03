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
  onStartUpload: (fileName: string) => void;
  onUploadError: (message: string | null) => void;
}

/**
 * Computes aspect-preserving cover/contain placement onto the 1280x720 edge canvas
 * so portrait or ultrawide user videos render crisply without stretching.
 */
function drawMediaFitted(
  ctx: CanvasRenderingContext2D,
  source: HTMLVideoElement | HTMLImageElement,
  srcWidth: number,
  srcHeight: number
) {
  ctx.fillStyle = '#070b14';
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
 * Manages the Edge AI 2D canvas animation loop, uploaded video event listeners,
 * throttled georeferenced detection updates, and image/video file uploads.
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
  onStartUpload,
  onUploadError,
}: UseEdgeVideoLoopParams) {
  const uploadedImgRef = useRef<HTMLImageElement | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const lastDetectionSyncRef = useRef<number>(0);
  const fpsRef = useRef<number>(0);
  const videoObjectUrlRef = useRef<string | null>(null);

  const [fps, setFps] = useState<number>(0);
  const [inferenceMs, setInferenceMs] = useState<number>(0);
  const [uploadedKind, setUploadedKind] = useState<'image' | 'video' | null>(null);
  const [videoPlaying, setVideoPlaying] = useState<boolean>(false);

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
        hazardType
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
      hazardType,
      intrinsics,
      onCaptureFrameForAgent,
      onUpdateDetections,
      uavTelemetry,
    ]
  );

  const renderSinglePass = useCallback(
    (now: number, forceSync = false) => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) return false;

      const t0 = performance.now();
      let boxes: RawDetectorBox[] = [];
      let source: DetectionRecord['source'] = 'mediapipe-edge-harness';
      let drewFrame = false;

      if (inputMode === 'harness') {
        const harnessBoxes = drawHarnessFrame(ctx, now / 1000, hazardType);
        const mpBoxes = modelReady
          ? extractMediaPipeBoxes(detectorRef.current, canvas)
          : [];
        boxes = mpBoxes.length > 0 ? mpBoxes : harnessBoxes;
        drewFrame = true;
      } else if (uploadedKind === 'video' && videoRef.current) {
        const vid = videoRef.current;
        if (vid.readyState >= 2) {
          source = 'mediapipe-edge-upload';
          drawMediaFitted(ctx, vid, vid.videoWidth, vid.videoHeight);
          boxes = modelReady
            ? extractMediaPipeBoxes(detectorRef.current, canvas)
            : [];
          drewFrame = true;
        }
      } else if (uploadedKind === 'image' && uploadedImgRef.current) {
        const img = uploadedImgRef.current;
        source = 'mediapipe-edge-upload';
        drawMediaFitted(ctx, img, img.naturalWidth, img.naturalHeight);
        boxes = modelReady
          ? extractMediaPipeBoxes(detectorRef.current, canvas)
          : [];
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

      if (forceSync || now - lastDetectionSyncRef.current > 1000) {
        lastDetectionSyncRef.current = now;
        syncDetections(boxes, source, canvas);
      }
      return true;
    },
    [
      canvasRef,
      detectorRef,
      hazardType,
      inputMode,
      modelReady,
      syncDetections,
      uavTelemetry,
      uploadedFileName,
      uploadedKind,
      videoRef,
    ]
  );

  // Main animation loop (only runs when tab is visible and either harness or uploaded video is playing)
  useEffect(() => {
    if (!isActive) return;

    const shouldLoop =
      (inputMode === 'harness' && harnessRunning) ||
      (inputMode === 'upload' && uploadedKind === 'video' && videoPlaying);

    if (!shouldLoop) {
      // Draw static preview frame (paused stream or uploaded image)
      renderSinglePass(performance.now(), false);
      return;
    }

    let active = true;
    let frameCount = 0;
    let lastFpsAt = performance.now();

    const step = (now: number) => {
      if (!active) return;
      renderSinglePass(now, false);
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

  // Attach native HTMLVideoElement lifecycle handlers so uploaded videos always load & draw reliably
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;

    const handleLoadedData = () => {
      renderSinglePass(performance.now(), true);
      void vid
        .play()
        .then(() => setVideoPlaying(true))
        .catch(() => setVideoPlaying(false));
    };
    const handlePlay = () => setVideoPlaying(true);
    const handlePause = () => setVideoPlaying(false);
    const handleSeeked = () => renderSinglePass(performance.now(), true);
    const handleError = () => {
      setVideoPlaying(false);
      onUploadError(
        'Could not decode this video file in your browser. Please use an H.264 MP4 or WebM file.'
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
        .catch(() => onUploadError('Click again or unmute to start playback.'));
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
        renderSinglePass(performance.now(), true);
        URL.revokeObjectURL(objectUrl);
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        onUploadError('Unable to decode uploaded image.');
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
  };
}
