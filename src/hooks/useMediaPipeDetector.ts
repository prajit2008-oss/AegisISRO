'use client';

import { useEffect, useRef, useState } from 'react';
import type { MediaPipeDetectorLike } from '@/lib/edgeDetectionHelpers';

const MEDIAPIPE_WASM_ROOT =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm';
const EFFICIENTDET_TFLITE_URL =
  'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/latest/efficientdet_lite0.tflite';

export interface MediaPipeDetectorState {
  detectorRef: React.RefObject<MediaPipeDetectorLike | null>;
  modelReady: boolean;
  delegateStatus: string;
  modelWarning: string | null;
}

/**
 * Dynamically initializes `@mediapipe/tasks-vision` ObjectDetector in the browser
 * with automatic GPU WebGL -> CPU WASM delegate fallback and unmount cleanup.
 */
export function useMediaPipeDetector(): MediaPipeDetectorState {
  const detectorRef = useRef<MediaPipeDetectorLike | null>(null);
  const [delegateStatus, setDelegateStatus] = useState<string>(
    'Initializing MediaPipe EfficientDet-Lite0...'
  );
  const [modelReady, setModelReady] = useState<boolean>(false);
  const [modelWarning, setModelWarning] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function initDetector() {
      try {
        const vision = await import('@mediapipe/tasks-vision');
        const fileset = await vision.FilesetResolver.forVisionTasks(
          MEDIAPIPE_WASM_ROOT
        );

        const createWithDelegate = (delegate: 'GPU' | 'CPU') =>
          vision.ObjectDetector.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: EFFICIENTDET_TFLITE_URL, delegate },
            scoreThreshold: 0.35,
            maxResults: 12,
            runningMode: 'IMAGE',
          });

        let detector: MediaPipeDetectorLike;
        let statusLabel: string;
        try {
          detector = await createWithDelegate('GPU');
          statusLabel = 'MediaPipe EfficientDet-Lite0 (GPU WebGL Delegate)';
        } catch {
          detector = await createWithDelegate('CPU');
          statusLabel = 'MediaPipe EfficientDet-Lite0 (CPU WASM Fallback)';
        }

        if (cancelled) {
          detector.close?.();
          return;
        }
        detectorRef.current = detector;
        setModelReady(true);
        setModelWarning(null);
        setDelegateStatus(statusLabel);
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

  return { detectorRef, modelReady, delegateStatus, modelWarning };
}
