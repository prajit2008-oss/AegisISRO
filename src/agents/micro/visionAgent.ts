import { deterministicVisionFallback } from '@/agents/fallbackEngine';
import { visionGeminiSchema, visionOutputZodSchema } from '@/agents/schemas';
import {
  executeWithGeminiResilience,
  type GeminiResilienceOverrides,
} from '@/lib/geminiClient';
import type {
  DetectionRecord,
  MicroAgentStepResult,
  VerifiedGISContext,
  VisionAgentOutput,
} from '@/types/aegis';

const VISION_SYSTEM_PROMPT = `You are the AegisISRO Vision Micro-Agent (Image & Multi-Temporal Interpreter) supporting ISRO's Disaster Management Support Programme (DMSP).
Analyze the provided MediaPipe UAV object detections, optional UAV camera frame image, and multi-temporal satellite dates (pre-disaster vs post-disaster optical/SAR context).
Ground EVERY claim strictly in the provided JSON telemetry, real OSM facility list, and detected objects. Never invent facility names, casualty counts, or statistics not present in the input. State data gaps honestly.
Output valid JSON matching the exact schema.`;

export interface VisionAgentInput {
  gisContext: VerifiedGISContext;
  detections: DetectionRecord[];
  uavFrameBase64?: string;
  uavFrameMimeType?: string;
  bypassCache?: boolean;
}

/**
 * Runs the Vision & Multi-Temporal Fusion micro-agent over MediaPipe object
 * detections, optional inline UAV camera frame, and pre/post satellite dates.
 */
export async function runVisionAgent(
  input: VisionAgentInput,
  overrides?: GeminiResilienceOverrides
): Promise<MicroAgentStepResult<VisionAgentOutput>> {
  const detectionCounts = input.detections.reduce(
    (acc, d) => {
      acc[d.object_class] += 1;
      acc.total += 1;
      return acc;
    },
    { person: 0, vehicle: 0, building: 0, boat: 0, other: 0, total: 0 }
  );

  const compactDetections = input.detections.slice(0, 30).map((d) => ({
    id: d.id,
    class: d.object_class,
    raw_label: d.raw_label,
    confidence: Number(d.confidence.toFixed(2)),
    lat: d.latitude,
    lon: d.longitude,
    bbox_px: d.bbox_px,
    severity: d.damage_severity,
  }));

  const payload = {
    scenario: input.gisContext.name,
    hazardType: input.gisContext.hazardType,
    center: input.gisContext.center,
    satelliteDates: {
      preDate: input.gisContext.preDate,
      postDate: input.gisContext.postDate,
    },
    detectionCounts,
    detections: compactDetections,
    hasAttachedUavImage: Boolean(input.uavFrameBase64),
  };

  return executeWithGeminiResilience(
    {
      agent: 'vision',
      tier: 'micro',
      systemInstruction: VISION_SYSTEM_PROMPT,
      promptText: `Analyze this multimodal disaster observation payload:\n${JSON.stringify(payload, null, 2)}`,
      inlineImage:
        input.uavFrameBase64 && input.uavFrameMimeType
          ? {
              base64Data: input.uavFrameBase64,
              mimeType: input.uavFrameMimeType,
            }
          : undefined,
      responseSchema: visionGeminiSchema,
      zodSchema: visionOutputZodSchema,
      inputSummary: {
        scenario: input.gisContext.name,
        detectionCount: input.detections.length,
        hasUavFrame: Boolean(input.uavFrameBase64),
        preDate: input.gisContext.preDate,
        postDate: input.gisContext.postDate,
      },
      cacheKeyPayload: {
        payload,
        imageHashLen: input.uavFrameBase64?.length ?? 0,
      },
      bypassCache: input.bypassCache,
      deterministicFallback: () =>
        deterministicVisionFallback(input.detections, input.gisContext),
    },
    overrides
  );
}
