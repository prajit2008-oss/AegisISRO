import { deterministicDispatchFallback } from '@/agents/fallbackEngine';
import {
  dispatchGeminiSchema,
  dispatchOutputZodSchema,
} from '@/agents/schemas';
import {
  executeWithGeminiResilience,
  type GeminiResilienceOverrides,
} from '@/lib/geminiClient';
import type {
  DamageAgentOutput,
  EmergencyResponsePlan,
  MicroAgentStepResult,
  ResourceInventory,
  SpatialAgentOutput,
  TriageAgentOutput,
  VerifiedGISContext,
  VisionAgentOutput,
} from '@/types/aegis';

const DISPATCH_SYSTEM_PROMPT = `You are the AegisISRO Dispatch Orchestrator Micro-Agent (Explainable Emergency Resource Planner).
Synthesize Vision, Damage, Spatial, and Triage agent outputs with the available emergency resource inventory to issue concrete, explainable deployment orders specifying exact units, real OSM origin facilities, target coordinates, ETAs, resource gaps, and ISRO DMSP satellite tasking (EOS-04 SAR, Cartosat-3, Resourcesat-2A/HySIS).
Ground EVERY claim strictly in the provided JSON telemetry, real OSM facility list, and detected objects. Never invent facility names, casualty counts, or statistics not present in the input. State data gaps honestly.
Output valid JSON matching the exact schema.`;

export interface DispatchAgentInput {
  gisContext: VerifiedGISContext;
  visionOutput: VisionAgentOutput;
  damageOutput: DamageAgentOutput;
  spatialOutput: SpatialAgentOutput;
  triageOutput: TriageAgentOutput;
  inventory: ResourceInventory;
  bypassCache?: boolean;
}

/**
 * Runs the Dispatch Orchestrator micro-agent to synthesize explainable emergency
 * deployment orders, resource-gap alerts, and ISRO DMSP satellite tasking.
 */
export async function runDispatchAgent(
  input: DispatchAgentInput,
  overrides?: GeminiResilienceOverrides
): Promise<MicroAgentStepResult<EmergencyResponsePlan>> {
  const payload = {
    scenario: input.gisContext.name,
    hazardType: input.gisContext.hazardType,
    center: input.gisContext.center,
    availableInventory: input.inventory,
    vision: input.visionOutput,
    damage: input.damageOutput,
    spatial: input.spatialOutput,
    triage: input.triageOutput,
  };

  return executeWithGeminiResilience(
    {
      agent: 'dispatch',
      tier: 'orchestrator',
      systemInstruction: DISPATCH_SYSTEM_PROMPT,
      promptText: `Generate an explainable emergency dispatch plan from these upstream micro-agents:\n${JSON.stringify(payload, null, 2)}`,
      responseSchema: dispatchGeminiSchema,
      zodSchema: dispatchOutputZodSchema,
      inputSummary: {
        priorityZones: input.triageOutput.priority_zones.length,
        inventory: input.inventory,
      },
      cacheKeyPayload: payload,
      bypassCache: input.bypassCache,
      deterministicFallback: () =>
        deterministicDispatchFallback(
          input.gisContext,
          input.spatialOutput,
          input.triageOutput,
          input.inventory
        ),
    },
    overrides
  );
}
