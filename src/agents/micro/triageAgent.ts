import { deterministicTriageFallback } from '@/agents/fallbackEngine';
import { triageGeminiSchema, triageOutputZodSchema } from '@/agents/schemas';
import {
  executeWithGeminiResilience,
  type GeminiResilienceOverrides,
} from '@/lib/geminiClient';
import type {
  DamageAgentOutput,
  DetectionRecord,
  MicroAgentStepResult,
  RouteResult,
  SpatialAgentOutput,
  TriageAgentOutput,
  VerifiedGISContext,
} from '@/types/aegis';

const TRIAGE_SYSTEM_PROMPT = `You are the AegisISRO Triage Micro-Agent (High-Risk Area Prioritization Engine).
Rank priority response zones using a transparent 0-100 composite score:
- life_safety (0-40): exposed people, stranded vehicles, affected buildings
- damage_severity (0-35): hazard index, flood discharge/rain or seismic magnitude
- isolation_factor (0-25): distance to nearest OSM facility and blocked corridors
Ground EVERY claim strictly in the provided JSON telemetry, real OSM facility list, and detected objects. Never invent facility names, casualty counts, or statistics not present in the input. State data gaps honestly.
Output valid JSON matching the exact schema.`;

export interface TriageAgentInput {
  gisContext: VerifiedGISContext;
  damageOutput: DamageAgentOutput;
  spatialOutput: SpatialAgentOutput;
  detections: DetectionRecord[];
  routes: RouteResult[];
  bypassCache?: boolean;
}

/**
 * Runs the Priority Triage micro-agent to score and rank affected zones (0–100)
 * across life safety, damage severity, and spatial isolation factors.
 */
export async function runTriageAgent(
  input: TriageAgentInput,
  overrides?: GeminiResilienceOverrides
): Promise<MicroAgentStepResult<TriageAgentOutput>> {
  const payload = {
    scenario: input.gisContext.name,
    populationDensityNote: input.gisContext.populationDensityNote,
    damage: input.damageOutput,
    spatial: input.spatialOutput,
    detectionCoords: input.detections.slice(0, 20).map((d) => ({
      id: d.id,
      class: d.object_class,
      lat: d.latitude,
      lon: d.longitude,
      severity: d.damage_severity,
    })),
  };

  return executeWithGeminiResilience(
    {
      agent: 'triage',
      tier: 'micro',
      systemInstruction: TRIAGE_SYSTEM_PROMPT,
      promptText: `Prioritize high-risk zones with explicit score breakdowns:\n${JSON.stringify(payload, null, 2)}`,
      responseSchema: triageGeminiSchema,
      zodSchema: triageOutputZodSchema,
      inputSummary: {
        overallSeverity: input.damageOutput.overall_severity,
        isolatedHotspots: input.spatialOutput.isolated_hotspots.length,
        detectionCount: input.detections.length,
      },
      cacheKeyPayload: payload,
      bypassCache: input.bypassCache,
      deterministicFallback: () =>
        deterministicTriageFallback(
          input.gisContext,
          input.detections,
          input.routes
        ),
    },
    overrides
  );
}
