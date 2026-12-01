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
 * Manages the Edge AI 2D canvas animation loop (`requestAnimationFrame`),
 * throttled georeferenced detection synchronization, and UAV image/video upload handling.
 */
export function useEdgeVideoLoop({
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
        // Ignore tainted canvas when cross-origin frames are drawn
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
        const harnessBoxes = drawHarnessFrame(ctx, now / 1000, hazardType);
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
        ctx.drawImage(videoRef.current, 0, 0, EDGE_CANVAS_WIDTH, EDGE_CANVAS_HEIGHT);
        boxes = modelReady
          ? extractMediaPipeBoxes(detectorRef.current, canvas)
          : [];
      } else if (inputMode === 'upload' && uploadedImgRef.current) {
        source = 'mediapipe-edge-upload';
        ctx.drawImage(uploadedImgRef.current, 0, 0, EDGE_CANVAS_WIDTH, EDGE_CANVAS_HEIGHT);
        boxes = modelReady
          ? extractMediaPipeBoxes(detectorRef.current, canvas)
          : [];
      }

      const elapsedMs = performance.now() - t0;
      frameCount++;
      if (now - lastFpsAt >= 500) {
        const nextFps = Number(((frameCount * 1000) / (now - lastFpsAt)).toFixed(1));
        fpsRef.current = nextFps;
        setFps(nextFps);
        setInferenceMs(Number(elapsedMs.toFixed(1)));
        frameCount = 0;
        lastFpsAt = now;
      }

      if (boxes.length > 0 || inputMode === 'harness') {
        drawAnnotatedOverlay(
          ctx,
          boxes,
          fpsRef.current || 24,
          elapsedMs,
          inputMode === 'harness' ? 'TEST HARNESS' : uploadedFileName ?? 'UAV UPLOAD',
          uavTelemetry
        );
      }

      if (boxes.length > 0 && now - lastDetectionSyncRef.current > 1200) {
        lastDetectionSyncRef.current = now;
        syncDetections(boxes, source, canvas);
      }

      const keepAnimating =
        (inputMode === 'harness' && harnessRunning) ||
        (inputMode === 'upload' &&
          Boolean(videoRef.current) &&
          !videoRef.current?.paused &&
          !videoRef.current?.ended);
      if (keepAnimating) {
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
    canvasRef,
    detectorRef,
    harnessRunning,
    hazardType,
    inputMode,
    modelReady,
    syncDetections,
    uavTelemetry,
    uploadedFileName,
    videoRef,
  ]);

  useEffect(() => {
    return () => {
      if (videoObjectUrlRef.current) {
        URL.revokeObjectURL(videoObjectUrlRef.current);
      }
    };
  }, []);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    onUploadError(null);
    const file = e.target.files?.[0];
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

    onStartUpload(file.name);
    if (videoObjectUrlRef.current) {
      URL.revokeObjectURL(videoObjectUrlRef.current);
      videoObjectUrlRef.current = null;
    }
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
      videoObjectUrlRef.current = objectUrl;
      const vid = videoRef.current;
      vid.src = objectUrl;
      vid.loop = true;
      vid.muted = true;
      void vid.play();
    }
  };

  return { fps, inferenceMs, handleFileUpload };
}
