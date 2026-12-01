import { runDamageAgent } from '@/agents/micro/damageAgent';
import { runDispatchAgent } from '@/agents/micro/dispatchAgent';
import { runSpatialAgent } from '@/agents/micro/spatialAgent';
import { runTriageAgent } from '@/agents/micro/triageAgent';
import { runVisionAgent } from '@/agents/micro/visionAgent';
import type { GeminiResilienceOverrides } from '@/lib/geminiClient';
import type {
  DetectionRecord,
  PipelineExecutionResult,
  ResourceInventory,
  RouteResult,
  VerifiedGISContext,
} from '@/types/aegis';

export interface PipelineInput {
  gisContext: VerifiedGISContext;
  detections: DetectionRecord[];
  routes: RouteResult[];
  inventory: ResourceInventory;
  uavFrameBase64?: string;
  uavFrameMimeType?: string;
  bypassCache?: boolean;
}

/**
 * Orchestrates all 5 modular micro-agents in a structured dataflow:
 * (Vision + Spatial in parallel) -> Damage -> Triage -> Dispatch
 */
export async function runFullAgentPipeline(
  input: PipelineInput,
  overrides?: GeminiResilienceOverrides
): Promise<PipelineExecutionResult> {
  const startedAt = Date.now();

  const [vision, spatial] = await Promise.all([
    runVisionAgent(
      {
        gisContext: input.gisContext,
        detections: input.detections,
        uavFrameBase64: input.uavFrameBase64,
        uavFrameMimeType: input.uavFrameMimeType,
        bypassCache: input.bypassCache,
      },
      overrides
    ),
    runSpatialAgent(
      {
        gisContext: input.gisContext,
        detections: input.detections,
        routes: input.routes,
        bypassCache: input.bypassCache,
      },
      overrides
    ),
  ]);

  const damage = await runDamageAgent(
    {
      gisContext: input.gisContext,
      visionOutput: vision.output,
      bypassCache: input.bypassCache,
    },
    overrides
  );

  const triage = await runTriageAgent(
    {
      gisContext: input.gisContext,
      damageOutput: damage.output,
      spatialOutput: spatial.output,
      detections: input.detections,
      routes: input.routes,
      bypassCache: input.bypassCache,
    },
    overrides
  );

  const dispatch = await runDispatchAgent(
    {
      gisContext: input.gisContext,
      visionOutput: vision.output,
      damageOutput: damage.output,
      spatialOutput: spatial.output,
      triageOutput: triage.output,
      inventory: input.inventory,
      bypassCache: input.bypassCache,
    },
    overrides
  );

  return {
    vision,
    damage,
    spatial,
    triage,
    dispatch,
    totalLatencyMs: Math.max(1, Date.now() - startedAt),
    completedAt: new Date().toISOString(),
  };
}
