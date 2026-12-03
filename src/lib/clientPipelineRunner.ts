import type { CommandHealthInfo } from '@/lib/commandDefaults';
import { buildGeodesicRouteFallback } from '@/lib/spatialAnalysis';
import type {
  AgentName,
  DamageAgentOutput,
  DetectionRecord,
  EmergencyResponsePlan,
  LiveDisasterEvent,
  MicroAgentStepResult,
  PipelineExecutionResult,
  ResourceInventory,
  RouteResult,
  SpatialAgentOutput,
  TriageAgentOutput,
  UAVTelemetry,
  VerifiedGISContext,
  VisionAgentOutput,
} from '@/types/aegis';

/** Parameters for loading a preset or live global disaster context. */
export interface ScenarioLoadParams {
  scenarioId: string;
  lat: number;
  lon: number;
  hazardType: VerifiedGISContext['hazardType'];
  name: string;
  preDate?: string;
  postDate?: string;
  telemetryOverride?: UAVTelemetry;
  eqMeta?: VerifiedGISContext['earthquakeMeta'];
}

/** Shared state snapshot sent to every `/api/agents/[agent]` micro-agent call. */
export interface AgentCallContext {
  gisContext: VerifiedGISContext;
  detections: DetectionRecord[];
  routes: RouteResult[];
  inventory: ResourceInventory;
}

/** Optional captured video frame attached when executing the Vision micro-agent. */
export interface CapturedUavFrame {
  base64?: string;
  mimeType?: 'image/jpeg';
}

/**
 * Fetches OSRM driving routes (with hazard-aware geodesic fallback) from the top 3
 * verified OSM emergency facilities toward the scenario epicenter.
 */
export async function fetchRoutesForGisContext(
  ctx: VerifiedGISContext
): Promise<RouteResult[]> {
  const topFacilities = ctx.facilities.slice(0, 3);
  if (topFacilities.length === 0) return [];

  return Promise.all(
    topFacilities.map(async (fac) => {
      try {
        const res = await fetch('/api/data/route', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            origin: { lat: fac.lat, lon: fac.lon },
            destination: { lat: ctx.center.lat, lon: ctx.center.lon },
            hazardType: ctx.hazardType,
          }),
        });
        if (res.ok) {
          const json = (await res.json()) as { route: RouteResult };
          return {
            ...json.route,
            origin: { ...json.route.origin, name: fac.name },
            destination: { ...json.route.destination, name: ctx.name },
          };
        }
      } catch {
        // Fall through to deterministic geodesic computation when OSRM is unreachable
      }

      const fallbackRoute = buildGeodesicRouteFallback(
        fac.lat,
        fac.lon,
        ctx.center.lat,
        ctx.center.lon,
        ctx.hazardType,
        ctx.floodPolygon
      );
      return {
        ...fallbackRoute,
        origin: { ...fallbackRoute.origin, name: fac.name },
        destination: { ...fallbackRoute.destination, name: ctx.name },
      };
    })
  );
}

/**
 * Fetches `/api/data/context` for the selected coordinate/preset and enriches it with
 * earthquake metadata when triggered from a live USGS feed item.
 */
export async function fetchEnrichedScenarioContext(
  params: ScenarioLoadParams
): Promise<VerifiedGISContext> {
  const qs = new URLSearchParams({
    lat: String(params.lat),
    lon: String(params.lon),
    scenarioId: params.scenarioId,
    hazardType: params.hazardType,
    name: params.name,
  });
  if (params.preDate) qs.set('preDate', params.preDate);
  if (params.postDate) qs.set('postDate', params.postDate);

  const res = await fetch(`/api/data/context?${qs.toString()}`);
  if (!res.ok) {
    throw new Error(`Context API returned HTTP ${res.status}`);
  }
  const data = (await res.json()) as { context: VerifiedGISContext };
  if (!params.eqMeta) return data.context;

  return {
    ...data.context,
    earthquakeMeta: params.eqMeta,
    sources: Array.from(
      new Set([...data.context.sources, 'USGS Earthquake Feed'])
    ),
  };
}

/** Fetches the combined NASA EONET + USGS earthquake live feed (best-effort). */
export async function fetchLiveEventsFeed(): Promise<LiveDisasterEvent[]> {
  try {
    const res = await fetch('/api/data/live-events');
    if (!res.ok) return [];
    const data = (await res.json()) as {
      eonetEvents?: LiveDisasterEvent[];
      usgsEarthquakes?: LiveDisasterEvent[];
      events?: LiveDisasterEvent[];
    };
    return (
      data.events ?? [
        ...(data.eonetEvents ?? []),
        ...(data.usgsEarthquakes ?? []),
      ]
    );
  } catch {
    return [];
  }
}

/** Fetches non-secret runtime Gemini availability and active model names. */
export async function fetchApiHealthSummary(): Promise<CommandHealthInfo | null> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return null;
    const data = (await res.json()) as {
      geminiConfigured?: boolean;
      backupKeysCount?: number;
      activeModels?: { micro: string; orchestrator: string };
    };
    return {
      geminiConfigured: Boolean(data.geminiConfigured),
      backupKeysCount: data.backupKeysCount ?? 0,
      microModel: data.activeModels?.micro ?? 'gemini-3.5-flash-lite',
      orchestratorModel:
        data.activeModels?.orchestrator ?? 'gemini-3.8-flash',
    };
  } catch {
    return null;
  }
}

/**
 * Invokes a single Next.js `/api/agents/[agent]` micro-agent endpoint and validates
 * its typed step envelope.
 */
export async function callMicroAgent<T>(
  agent: AgentName,
  context: AgentCallContext,
  extraBody: Record<string, unknown> = {}
): Promise<MicroAgentStepResult<T>> {
  const res = await fetch(`/api/agents/${agent}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      gisContext: context.gisContext,
      detections: context.detections,
      routes: context.routes,
      inventory: context.inventory,
      ...extraBody,
    }),
  });

  const rawText = await res.text();
  let json: { result?: MicroAgentStepResult<T>; error?: string } | null = null;
  try {
    json = JSON.parse(rawText) as {
      result?: MicroAgentStepResult<T>;
      error?: string;
    };
  } catch {
    throw new Error(
      `Server returned a non-JSON response (HTTP ${res.status}). Please retry in a few seconds.`
    );
  }

  if (!res.ok || !json?.result) {
    throw new Error(json?.error ?? `Agent ${agent} returned HTTP ${res.status}`);
  }
  return json.result;
}

/**
 * Runs the 4-stage AegisISRO agent pipeline:
 * 1) Vision + Spatial in parallel -> 2) Damage -> 3) Triage -> 4) Dispatch.
 */
export async function executeFullAgentPipeline(
  context: AgentCallContext,
  capturedFrame: CapturedUavFrame,
  onStepProgress: (agent: AgentName, statusMessage: string) => void
): Promise<PipelineExecutionResult> {
  const startedAt = Date.now();
  onStepProgress(
    'vision',
    'Step 1/4: Running Vision & Spatial micro-agents in parallel...'
  );

  const [vision, spatial] = await Promise.all([
    callMicroAgent<VisionAgentOutput>('vision', context, {
      uavFrameBase64: capturedFrame.base64,
      uavFrameMimeType: capturedFrame.mimeType,
    }),
    callMicroAgent<SpatialAgentOutput>('spatial', context),
  ]);

  onStepProgress('damage', 'Step 2/4: Running Damage assessment micro-agent...');
  const damage = await callMicroAgent<DamageAgentOutput>('damage', context, {
    visionOutput: vision.output,
  });

  onStepProgress('triage', 'Step 3/4: Running Priority Triage micro-agent...');
  const triage = await callMicroAgent<TriageAgentOutput>('triage', context, {
    visionOutput: vision.output,
    damageOutput: damage.output,
    spatialOutput: spatial.output,
  });

  onStepProgress(
    'dispatch',
    'Step 4/4: Running Dispatch Orchestrator micro-agent...'
  );
  const dispatch = await callMicroAgent<EmergencyResponsePlan>(
    'dispatch',
    context,
    {
      visionOutput: vision.output,
      damageOutput: damage.output,
      spatialOutput: spatial.output,
      triageOutput: triage.output,
    }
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
