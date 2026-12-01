import { deterministicDamageFallback } from '@/agents/fallbackEngine';
import { damageGeminiSchema, damageOutputZodSchema } from '@/agents/schemas';
import {
  executeWithGeminiResilience,
  type GeminiResilienceOverrides,
} from '@/lib/geminiClient';
import type {
  DamageAgentOutput,
  MicroAgentStepResult,
  VerifiedGISContext,
  VisionAgentOutput,
} from '@/types/aegis';

const DAMAGE_SYSTEM_PROMPT = `You are the AegisISRO Damage Micro-Agent (Infrastructure & Hazard Severity Assessor).
Evaluate structural, road, and critical-facility impact severity using the Vision Micro-Agent output and verified physical telemetry (Open-Meteo GloFAS v4 river discharge, 7-day precipitation, 90m DEM elevation, and USGS seismic metadata).
Ground EVERY claim strictly in the provided JSON telemetry, real OSM facility list, and detected objects. Never invent facility names, casualty counts, or statistics not present in the input. State data gaps honestly.
Output valid JSON matching the exact schema.`;

export interface DamageAgentInput {
  gisContext: VerifiedGISContext;
  visionOutput: VisionAgentOutput;
  bypassCache?: boolean;
}

/**
 * Runs the Damage & Hazard Severity micro-agent over Vision outputs and live
 * Open-Meteo hydrology, rainfall, DEM elevation, and USGS seismic metrics.
 */
export async function runDamageAgent(
  input: DamageAgentInput,
  overrides?: GeminiResilienceOverrides
): Promise<MicroAgentStepResult<DamageAgentOutput>> {
  const payload = {
    scenario: input.gisContext.name,
    hazardType: input.gisContext.hazardType,
    elevationM: input.gisContext.elevationM,
    elevationSource: input.gisContext.elevationSource,
    hydrology: input.gisContext.hydrology,
    weather: input.gisContext.weather,
    earthquakeMeta: input.gisContext.earthquakeMeta ?? null,
    visionSummary: input.visionOutput,
    facilityCount: input.gisContext.facilities.length,
  };

  return executeWithGeminiResilience(
    {
      agent: 'damage',
      tier: 'micro',
      systemInstruction: DAMAGE_SYSTEM_PROMPT,
      promptText: `Assess disaster damage and infrastructure severity from this telemetry:\n${JSON.stringify(payload, null, 2)}`,
      responseSchema: damageGeminiSchema,
      zodSchema: damageOutputZodSchema,
      inputSummary: {
        hazardType: input.gisContext.hazardType,
        dischargeRatio: input.gisContext.hydrology.dischargeRatio,
        sevenDayRainMm: input.gisContext.weather.sevenDayRainMm,
        elevationM: input.gisContext.elevationM,
      },
      cacheKeyPayload: payload,
      bypassCache: input.bypassCache,
      deterministicFallback: () =>
        deterministicDamageFallback(input.visionOutput, input.gisContext),
    },
    overrides
  );
}
