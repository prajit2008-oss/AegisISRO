import { deterministicSpatialFallback } from '@/agents/fallbackEngine';
import { spatialGeminiSchema, spatialOutputZodSchema } from '@/agents/schemas';
import {
  executeWithGeminiResilience,
  type GeminiResilienceOverrides,
} from '@/lib/geminiClient';
import type {
  DetectionRecord,
  MicroAgentStepResult,
  RouteResult,
  SpatialAgentOutput,
  VerifiedGISContext,
} from '@/types/aegis';

const SPATIAL_SYSTEM_PROMPT = `You are the AegisISRO Spatial Micro-Agent (Geospatial & Route Accessibility Analyst).
Analyze real OpenStreetMap critical facilities, OSRM / Turf.js route distances and ETAs, hazard-polygon intersections, and georeferenced detection coordinates to identify accessible facilities, at-risk corridors, and isolated hotspots.
Ground EVERY claim strictly in the provided JSON telemetry, real OSM facility list, and detected objects. Never invent facility names, casualty counts, or statistics not present in the input. State data gaps honestly.
Output valid JSON matching the exact schema.`;

export interface SpatialAgentInput {
  gisContext: VerifiedGISContext;
  detections: DetectionRecord[];
  routes: RouteResult[];
  bypassCache?: boolean;
}

/**
 * Runs the Geospatial & Accessibility micro-agent over verified OSM facilities,
 * OSRM/Turf routes, hazard-polygon intersections, and georeferenced detections.
 */
export async function runSpatialAgent(
  input: SpatialAgentInput,
  overrides?: GeminiResilienceOverrides
): Promise<MicroAgentStepResult<SpatialAgentOutput>> {
  const payload = {
    scenario: input.gisContext.name,
    hazardType: input.gisContext.hazardType,
    center: input.gisContext.center,
    facilities: input.gisContext.facilities.slice(0, 12),
    routes: input.routes.map((r) => ({
      origin: r.origin,
      destination: r.destination,
      distanceKm: r.distanceKm,
      etaMin: r.etaMin,
      provider: r.provider,
      intersectsFlood: r.intersectsFlood,
    })),
    floodPolygonProperties: input.gisContext.floodPolygon?.properties ?? null,
    detectionCoords: input.detections.slice(0, 20).map((d) => ({
      id: d.id,
      class: d.object_class,
      lat: d.latitude,
      lon: d.longitude,
    })),
  };

  return executeWithGeminiResilience(
    {
      agent: 'spatial',
      tier: 'micro',
      systemInstruction: SPATIAL_SYSTEM_PROMPT,
      promptText: `Analyze spatial accessibility and corridors using this verified GIS payload:\n${JSON.stringify(payload, null, 2)}`,
      responseSchema: spatialGeminiSchema,
      zodSchema: spatialOutputZodSchema,
      inputSummary: {
        osmFacilityCount: input.gisContext.facilities.length,
        routeCount: input.routes.length,
        detectionCount: input.detections.length,
      },
      cacheKeyPayload: payload,
      bypassCache: input.bypassCache,
      deterministicFallback: () =>
        deterministicSpatialFallback(
          input.gisContext,
          input.detections,
          input.routes
        ),
    },
    overrides
  );
}
