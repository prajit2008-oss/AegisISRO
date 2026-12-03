import { Type, type Schema } from '@google/genai';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { runGeminiStructured } from '@/lib/geminiClient';
import { buildRouteLine, prioritizeHubsForHazard } from '@/lib/geoUtils';
import {
  buildCoupledDispatchPlan,
  getSpecsForHazard,
} from '@/lib/hazardResources';
import { fetchSynchronizedTelemetry } from '@/lib/telemetryService';
import {
  HAZARD_VALUES,
  visionOutputZod,
  type AgentId,
  type AgentStreamEvent,
  type AuditAgentOutput,
  type AuditCheck,
  type DispatchAgentOutput,
  type GeospatialAgentOutput,
  type HazardType,
  type IsroAgentOutput,
  type SeverityLevel,
  type TelemetryResponse,
  type VisionAgentOutput,
} from '@/lib/types';
import {
  computeHazardBoxAreaPct,
  sanitizeBoundingBox,
} from '@/lib/videoProcessor';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const MAX_BODY_CHARS = 3_800_000; // Strict margin below Vercel 4.5 MB limit

const orchestrateRequestSchema = z.object({
  zoneName: z.string().trim().min(1).max(160),
  lat: z.number().finite().min(-90).max(90),
  lon: z.number().finite().min(-180).max(180),
  defaultHazard: z.enum(HAZARD_VALUES).default('Flood'),
  mediaKind: z.enum(['image', 'video', 'none']).default('none'),
  avgMotionScore: z.number().min(0).max(100).default(0),
  frames: z
    .array(
      z.object({
        index: z.number().int().min(0).max(7),
        timestampSec: z.number().nonnegative(),
        mimeType: z.literal('image/jpeg'),
        dataUrl: z.string().min(20).max(500_000),
      })
    )
    .max(8)
    .default([]),
  inventory: z.object({
    rescueBoats: z.number().int().min(0).max(500),
    fireTenders: z.number().int().min(0).max(500),
    waterTankers: z.number().int().min(0).max(500),
    excavators: z.number().int().min(0).max(500),
    ambulances: z.number().int().min(0).max(500),
    medicalTeams: z.number().int().min(0).max(500),
    reliefKits: z.number().int().min(0).max(50000),
  }),
  cachedTelemetry: z.unknown().optional(),
});

const visionGeminiSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    isDisaster: { type: Type.BOOLEAN },
    rejectionReason: { type: Type.STRING },
    hazardType: { type: Type.STRING, enum: [...HAZARD_VALUES] },
    severity: {
      type: Type.STRING,
      enum: ['None', 'Low', 'Moderate', 'Severe', 'Critical'],
    },
    confidencePct: { type: Type.INTEGER },
    hazardCoveragePct: { type: Type.INTEGER },
    exposedPeopleEstimate: { type: Type.INTEGER },
    exposedVehiclesEstimate: { type: Type.INTEGER },
    summary: { type: Type.STRING },
    timelineProgression: { type: Type.STRING },
    affectedInfrastructure: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    recommendedImmediateAction: { type: Type.STRING },
    detections: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          label: { type: Type.STRING },
          category: {
            type: Type.STRING,
            enum: ['person', 'vehicle', 'hazard', 'structure'],
          },
          confidencePct: { type: Type.INTEGER },
          frameIndex: { type: Type.INTEGER },
          box_2d: { type: Type.ARRAY, items: { type: Type.NUMBER } },
        },
        required: [
          'id',
          'label',
          'category',
          'confidencePct',
          'frameIndex',
          'box_2d',
        ],
      },
    },
  },
  required: [
    'isDisaster',
    'hazardType',
    'severity',
    'confidencePct',
    'hazardCoveragePct',
    'exposedPeopleEstimate',
    'exposedVehiclesEstimate',
    'summary',
    'timelineProgression',
    'affectedInfrastructure',
    'recommendedImmediateAction',
    'detections',
  ],
};

const dispatchBriefZod = z.object({
  commanderBrief: z.string().min(10).max(600),
  orderInstructions: z
    .array(
      z.object({
        orderId: z.string(),
        instructions: z.string().min(5).max(300),
      })
    )
    .max(8),
});

const dispatchBriefGeminiSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    commanderBrief: { type: Type.STRING },
    orderInstructions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          orderId: { type: Type.STRING },
          instructions: { type: Type.STRING },
        },
        required: ['orderId', 'instructions'],
      },
    },
  },
  required: ['commanderBrief', 'orderInstructions'],
};

function selectIsroTasking(
  hazard: HazardType,
  weather: TelemetryResponse['weather'],
  severity: VisionAgentOutput['severity']
): IsroAgentOutput {
  const cloudPct = weather.cloudCoverPct;
  const cloudy = cloudPct >= 45;
  const isFire = hazard === 'Wildfire' || hazard === 'Urban Fire';

  if (hazard === 'None') {
    return {
      primarySatellite: 'No Tasking Requested',
      secondarySatellite: 'Standby Routine Catalog',
      cloudCoverPct: cloudPct,
      cloudPenetrationNeeded: cloudy,
      sensorMode: 'Idle (Non-Disaster Media)',
      swathPriorityKm2: 0,
      taskingRationale:
        'Satellite re-tasking withheld because visual intelligence flagged non-disaster media.',
      recommendedPasses: [],
    };
  }

  const swathPriorityKm2 =
    severity === 'Critical' ? 25 : severity === 'Severe' ? 16 : 9;

  if (isFire) {
    return {
      primarySatellite: cloudy
        ? 'EOS-04 (RISAT-1A) C-Band SAR + Smoke Penetrating Thermal'
        : 'Resourcesat-2A / HySIS VNIR-SWIR Thermal',
      secondarySatellite: 'Cartosat-3 (0.28m Optical Corridor Check)',
      cloudCoverPct: cloudPct,
      cloudPenetrationNeeded: cloudy,
      sensorMode: 'Thermal Hotspot & Firebreak Burn Scar Mapping',
      swathPriorityKm2,
      taskingRationale: `Detected ${hazard} under ${cloudPct}% cloud cover. Thermal SWIR bands pinpoint active fire fronts through smoke while Cartosat-3 confirms clear access corridors.`,
      recommendedPasses: [
        'T+00h: Thermal hotspot perimeter lock',
        'T+06h: Downwind ember & road clearance verification',
      ],
    };
  }

  if (cloudy) {
    return {
      primarySatellite: 'EOS-04 (RISAT-1A) C-Band SAR',
      secondarySatellite: 'Resourcesat-2A LISS-IV (5.8m)',
      cloudCoverPct: cloudPct,
      cloudPenetrationNeeded: true,
      sensorMode: 'Fine Resolution Stripmap SAR (Cloud-Penetrating)',
      swathPriorityKm2,
      taskingRationale: `Live cloud cover is ${cloudPct}% (>= 45% optical threshold). EOS-04 C-band SAR penetrates storm clouds to map ${hazard.toLowerCase()} footprint reliably day or night.`,
      recommendedPasses: [
        'T+00h: EOS-04 C-band SAR inundation/scarp acquisition',
        'T+12h: Descending pass flood/debris delta check',
      ],
    };
  }

  return {
    primarySatellite: 'Cartosat-3 (0.28m Panchromatic Optical)',
    secondarySatellite: 'EOS-04 (RISAT-1A) C-Band SAR',
    cloudCoverPct: cloudPct,
    cloudPenetrationNeeded: false,
    sensorMode: 'Sub-Meter Optical Collapse & Corridor Mapping',
    swathPriorityKm2,
    taskingRationale: `Low cloud cover (${cloudPct}% < 45%) enables crisp sub-meter Cartosat-3 optical acquisition for road blockage and structural ${hazard.toLowerCase()} verification.`,
    recommendedPasses: [
      'T+00h: Cartosat-3 0.28m optical nadir strip',
      'T+12h: Resourcesat-2A moisture/turbidity sweep',
    ],
  };
}

function runAgent5Audit(params: {
  vision: VisionAgentOutput;
  geospatial: GeospatialAgentOutput;
  dispatch: DispatchAgentOutput;
  isro: IsroAgentOutput;
}): AuditAgentOutput {
  const { vision, geospatial, dispatch, isro } = params;
  const checks: AuditCheck[] = [];
  const flags: string[] = [];

  if (!vision.isDisaster) {
    const cleanHalt =
      dispatch.orders.length === 0 && isro.swathPriorityKm2 === 0;
    checks.push({
      checkName: 'Non-Disaster Safeguard',
      passed: cleanHalt,
      detail: cleanHalt
        ? 'Correctly halted rescue dispatch and satellite tasking for non-disaster media.'
        : 'Mismatch: units assigned despite non-disaster classification.',
    });
    return {
      groundedScorePct: cleanHalt ? 100 : 50,
      auditorVerdict: 'NON_DISASTER_HALT',
      hallucinationFlags: cleanHalt ? [] : ['Units generated for non-disaster upload'],
      consistencyChecks: checks,
      summary:
        'Auditor confirmed non-disaster safeguard: no false emergency dispatch was triggered.',
    };
  }

  // Check 1: Hazard matches Dispatch unit types strictly
  const allowedKeys = new Set(
    getSpecsForHazard(vision.hazardType).map((s) => s.resourceKey)
  );
  const badOrders = dispatch.orders.filter(
    (o) => !allowedKeys.has(o.resourceKey)
  );
  checks.push({
    checkName: 'Hazard-to-Unit Coupling',
    passed: badOrders.length === 0,
    detail:
      badOrders.length === 0
        ? `All ${dispatch.orders.length} order(s) strictly match ${vision.hazardType} doctrine.`
        : `Mismatched units for ${vision.hazardType}: ${badOrders.map((b) => b.unitType).join(', ')}`,
  });
  if (badOrders.length > 0) flags.push('Hazard/unit mismatch detected');

  // Check 2: Every originHubName exists in prioritizedHubs (zero hallucinated hospitals)
  const hubNames = new Set(geospatial.prioritizedHubs.map((h) => h.name));
  const fallbackName = 'District Emergency Staging Point';
  const inventedHubs = dispatch.orders.filter(
    (o) => !hubNames.has(o.originHubName) && o.originHubName !== fallbackName
  );
  checks.push({
    checkName: 'Real Facility Grounding',
    passed: inventedHubs.length === 0,
    detail:
      inventedHubs.length === 0
        ? '100% of dispatch origins verified in live/baseline hub directory.'
        : `Unverified hub references: ${inventedHubs.map((h) => h.originHubName).join(', ')}`,
  });
  if (inventedHubs.length > 0) flags.push('Invented dispatch hub detected');

  // Check 3: Shortage arithmetic exactness
  const badMath = dispatch.shortages.filter(
    (s) => s.deficit !== s.required - s.available || s.deficit <= 0
  );
  checks.push({
    checkName: 'Resource Shortage Arithmetic',
    passed: badMath.length === 0,
    detail:
      badMath.length === 0
        ? `${dispatch.shortages.length} shortage check(s) verified mathematically.`
        : 'Deficit math mismatch found.',
  });
  if (badMath.length > 0) flags.push('Shortage arithmetic mismatch');

  // Check 4: ISRO Cloud-Cover Synchronization
  const expectedSar = geospatial.weather.cloudCoverPct >= 45;
  const isroMatch = isro.cloudPenetrationNeeded === expectedSar;
  checks.push({
    checkName: 'ISRO Cloud-Cover Synchronization',
    passed: isroMatch,
    detail: isroMatch
      ? `ISRO sensor aligns cleanly with ${geospatial.weather.cloudCoverPct}% live cloud cover.`
      : 'Cloud-penetration flag disagrees with weather telemetry.',
  });
  if (!isroMatch) flags.push('ISRO cloud flag mismatch');

  // Check 5: Flood/Cyclone Elevation Refuge Check (when DEM data is available)
  if (
    (vision.hazardType === 'Flood' || vision.hazardType === 'Cyclone') &&
    geospatial.hydrology.elevationM !== null &&
    dispatch.orders.length > 0
  ) {
    const lowHubs = dispatch.orders.filter((order) => {
      const hub = geospatial.prioritizedHubs.find(
        (h) => h.name === order.originHubName
      );
      return (
        typeof hub?.elevationDeltaM === 'number' && hub.elevationDeltaM <= -4
      );
    });
    checks.push({
      checkName: 'Flood Elevation Refuge Safety',
      passed: lowHubs.length === 0,
      detail:
        lowHubs.length === 0
          ? `All dispatch staging hubs sit safely above deep inundation basin (incident DEM ${geospatial.hydrology.elevationM}m ASL).`
          : `${lowHubs.length} staging hub(s) sit >= 4m lower than incident basin — verify local road passability.`,
    });
  }

  const passedCount = checks.filter((c) => c.passed).length;
  const groundedScorePct = Math.round((passedCount / checks.length) * 100);

  return {
    groundedScorePct,
    auditorVerdict: flags.length === 0 ? 'VERIFIED' : 'WARNING',
    hallucinationFlags: flags,
    consistencyChecks: checks,
    summary:
      flags.length === 0
        ? `Verified 100% cross-agent grounding across ${checks.length} automated invariants for ${vision.hazardType}.`
        : `Audit flagged ${flags.length} issue(s) across cross-agent outputs.`,
  };
}

/**
 * Streaming NDJSON 5-Agent Orchestrator:
 * Vision -> Geospatial -> Coupled Dispatch -> ISRO Tasking -> Hallucination Audit.
 */
export async function POST(req: NextRequest) {
  let rawText: string;
  try {
    rawText = await req.text();
  } catch {
    return NextResponse.json({ error: 'Unable to read request.' }, { status: 400 });
  }

  if (rawText.length > MAX_BODY_CHARS) {
    return NextResponse.json(
      { error: 'Keyframes exceed 3.8 MB limit. Upload fewer frames.' },
      { status: 413 }
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(rawText);
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = orchestrateRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Validation failed.', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const emit = (ev: AgentStreamEvent) => {
        controller.enqueue(encoder.encode(`${JSON.stringify(ev)}\n`));
      };

      const startAgent = (agentId: AgentId, title: string) => {
        emit({ type: 'agent_start', agentId, title });
        return Date.now();
      };

      const pipelineStart = Date.now();

      try {
        // 1. AGENT 1: VISUAL MULTIMODAL ANALYST (bounding boxes + non-disaster guard)
        const t1 = startAgent('vision', 'Agent 1: Visual Multimodal Analyst');
        let visionResult: VisionAgentOutput;

        if (input.frames.length > 0) {
          const prompt = [
            `Location Context: ${input.zoneName} (${input.lat.toFixed(4)} N, ${input.lon.toFixed(4)} E)`,
            `Media Kind: ${input.mediaKind} (${input.frames.length} keyframe(s), avg motion score ${input.avgMotionScore}/100)`,
            `Timestamps (sec): ${input.frames.map((f) => `[${f.index}: ${f.timestampSec}s]`).join(' ')}`,
            'Instructions: First inspect whether the images show a real disaster/emergency. If not (selfie, desk, pet, gaming, calm room, stock portrait), set isDisaster=false, hazardType="None", severity="None", exposedPeopleEstimate=0, exposedVehiclesEstimate=0, detections=[] and explain why in rejectionReason. Otherwise classify the exact hazard, progression across timestamps, exposed counts, and return tight 2D bounding boxes box_2d=[ymin,xmin,ymax,xmax] normalized 0..1000 with exact frameIndex.',
          ].join('\n');

          const outcome = await runGeminiStructured({
            systemInstruction:
              'You are Agent 1 (Multimodal Vision Analyst). Return strictly grounded JSON matching the schema with normalized 0..1000 box_2d coordinates [ymin,xmin,ymax,xmax]. Never invent detections.',
            promptText: prompt,
            images: input.frames.map((f) => ({
              mimeType: f.mimeType,
              base64Data: f.dataUrl,
            })),
            responseSchema: visionGeminiSchema,
            zodSchema: visionOutputZod,
            fallback: () => ({
              isDisaster: true,
              hazardType: input.defaultHazard,
              severity: 'Moderate' as const,
              confidencePct: 70,
              hazardCoveragePct: 35,
              exposedPeopleEstimate: 0,
              exposedVehiclesEstimate: 0,
              summary: `Captured ${input.frames.length} ${input.mediaKind} keyframe(s) around ${input.zoneName} with avg visual motion ${input.avgMotionScore}/100 (AI key offline or throttled—review frames directly).`,
              timelineProgression: `Across ${input.frames.length} extracted frames, scene activity averaged ${input.avgMotionScore}/100.`,
              affectedInfrastructure: ['Primary Local Corridor'],
              recommendedImmediateAction:
                'Verify frame details visually and execute mapped hub routing.',
              detections: [],
            }),
          });

          const sanitizedDetections = outcome.data.detections.map((d) => ({
            ...d,
            frameIndex: Math.min(input.frames.length - 1, Math.max(0, d.frameIndex)),
            box_2d: sanitizeBoundingBox(d.box_2d),
          }));

          const boxCoverage = computeHazardBoxAreaPct(sanitizedDetections);
          const mergedCoverage =
            boxCoverage > 0 && outcome.data.hazardCoveragePct === 0
              ? boxCoverage
              : outcome.data.hazardCoveragePct;

          visionResult = {
            ...outcome.data,
            hazardCoveragePct: mergedCoverage,
            detections: sanitizedDetections,
            framesAnalyzed: input.frames.length,
            engineUsed: outcome.engineUsed,
            avgMotionScore: input.avgMotionScore,
            isTelemetryOnly: false,
          };
        } else {
          visionResult = {
            isDisaster: true,
            hazardType: input.defaultHazard,
            severity: 'Moderate',
            confidencePct: 0,
            hazardCoveragePct: 0,
            exposedPeopleEstimate: 0,
            exposedVehiclesEstimate: 0,
            summary: `Telemetry-only operational baseline for ${input.zoneName} (${input.defaultHazard}). No photo/video uploaded—visual confidence is 0% until imagery is attached.`,
            timelineProgression: 'No video keyframes submitted; dispatching from physical weather, GloFAS flood, and DEM terrain telemetry.',
            affectedInfrastructure: [],
            recommendedImmediateAction: `Verify conditions on ground or upload drone/citizen media in Visual Intel for live object detection.`,
            detections: [],
            framesAnalyzed: 0,
            engineUsed: 'Telemetry Baseline (No Imagery)',
            avgMotionScore: 0,
            isTelemetryOnly: true,
          };
        }

        emit({
          type: 'agent_complete',
          agentId: 'vision',
          latencyMs: Math.max(1, Date.now() - t1),
          engineUsed: visionResult.engineUsed,
          handoffSummary: visionResult.isTelemetryOnly
            ? `No media uploaded • Telemetry assessment (${visionResult.hazardType})`
            : visionResult.isDisaster
              ? `${visionResult.hazardType} (${visionResult.severity}) • ${visionResult.detections.length} bounding boxes`
              : 'Non-disaster media rejected',
          payload: visionResult,
        });

        // 2. AGENT 2: GEOSPATIAL, DEM ELEVATION, GLOFAS & OSRM ROUTER
        const t2 = startAgent('geospatial', 'Agent 2: Geospatial & Hub Router');
        const effectiveHazard: HazardType = visionResult.isDisaster
          ? visionResult.hazardType
          : input.defaultHazard;

        const cached = input.cachedTelemetry as TelemetryResponse | undefined;
        const canReuseCached =
          Boolean(cached?.weather) &&
          Boolean(cached?.hydrology) &&
          Array.isArray(cached?.hubs) &&
          cached!.hubs.length > 0 &&
          Math.abs(cached!.center.lat - input.lat) < 0.001 &&
          Math.abs(cached!.center.lon - input.lon) < 0.001 &&
          effectiveHazard === input.defaultHazard;

        const baseTelemetry = canReuseCached
          ? cached!
          : await fetchSynchronizedTelemetry({
              lat: input.lat,
              lon: input.lon,
              zoneName: input.zoneName,
              hazard: effectiveHazard,
            });

        // If imagery changed from defaultHazard -> telemetry-only severity now uses real weather/hydrology!
        if (visionResult.isTelemetryOnly) {
          const w = baseTelemetry.weather;
          const h = baseTelemetry.hydrology;
          let physicalSev: SeverityLevel = 'Low';
          if (
            w.precipitationMm >= 20 ||
            w.forecastRain6hMm >= 40 ||
            w.windSpeedKmh >= 60 ||
            h.floodRiskBand === 'Severe'
          ) {
            physicalSev = 'Critical';
          } else if (
            w.precipitationMm >= 8 ||
            w.forecastRain6hMm >= 20 ||
            w.windSpeedKmh >= 35 ||
            h.floodRiskBand === 'Alert'
          ) {
            physicalSev = 'Severe';
          } else if (
            w.precipitationMm >= 2 ||
            w.forecastRain6hMm >= 6 ||
            h.floodRiskBand === 'Watch'
          ) {
            physicalSev = 'Moderate';
          }
          visionResult = { ...visionResult, severity: physicalSev };
        }

        const prioritizedHubs = prioritizeHubsForHazard(
          baseTelemetry.hubs,
          effectiveHazard
        );
        const routeByHubId = new Map(
          baseTelemetry.routes.map((r) => [r.hubId, r])
        );
        const routes = prioritizedHubs
          .slice(0, 4)
          .map(
            (h) =>
              routeByHubId.get(h.id) ??
              buildRouteLine(h, { lat: input.lat, lon: input.lon })
          );

        const impactRadiusM =
          visionResult.severity === 'Critical'
            ? 1400
            : visionResult.severity === 'Severe'
              ? 1000
              : 650;

        const geoResult: GeospatialAgentOutput = {
          hazardType: effectiveHazard,
          impactRadiusM,
          weather: baseTelemetry.weather,
          hydrology: baseTelemetry.hydrology,
          prioritizedHubs,
          routes,
          hubsSource: baseTelemetry.hubsSource,
          routingSource: baseTelemetry.routingSource,
          geospatialSummary: `${prioritizedHubs.length} hubs ranked for ${effectiveHazard} (${baseTelemetry.routingSource}). Top hub: ${prioritizedHubs[0]?.name ?? 'District Perimeter'} (${prioritizedHubs[0]?.distanceKm ?? 0} km, ~${prioritizedHubs[0]?.etaMin ?? 0} min).`,
        };

        emit({
          type: 'agent_complete',
          agentId: 'geospatial',
          latencyMs: Math.max(1, Date.now() - t2),
          engineUsed: `${baseTelemetry.weather.source} + ${baseTelemetry.routingSource}`,
          handoffSummary: `${prioritizedHubs.length} hubs • DEM ${baseTelemetry.hydrology.elevationM ?? '—'}m • ${baseTelemetry.weather.cloudCoverPct}% clouds`,
          payload: geoResult,
        });

        // 3. AGENT 3: HAZARD-COUPLED RESCUE DISPATCH PLANNER
        const t3 = startAgent('dispatch', 'Agent 3: Coupled Dispatch Planner');
        const coupled = buildCoupledDispatchPlan({
          hazardType: visionResult.isDisaster ? visionResult.hazardType : 'None',
          vision: visionResult,
          weather: geoResult.weather,
          hydrology: geoResult.hydrology,
          hubs: geoResult.prioritizedHubs,
          inventory: input.inventory,
        });

        let commanderBrief = !visionResult.isDisaster
          ? 'Dispatch halted automatically: uploaded media does not depict a disaster.'
          : `Risk ${coupled.overallRiskScore}/100 (${coupled.priorityLevel}) for ${visionResult.hazardType}. Deploying ${coupled.orders.map((o) => `${o.unitsAssigned}x ${o.unitType}`).join(', ')} via ${geoResult.routingSource}.`;
        let dispatchEngine = 'Coupled Spatial Planner';
        let finalOrders = coupled.orders;

        if (visionResult.isDisaster && coupled.orders.length > 0) {
          const dispatchOutcome = await runGeminiStructured({
            systemInstruction:
              'You are Agent 3 (Emergency Dispatch Coordinator). Write a concise 2-sentence commanderBrief and tactical instructions per orderId without changing any quantities, unitType, originHubName, distanceKm, or etaMin.',
            promptText: JSON.stringify({
              zoneName: input.zoneName,
              hazardType: visionResult.hazardType,
              severity: visionResult.severity,
              weather: geoResult.weather,
              hydrology: geoResult.hydrology,
              orders: coupled.orders,
              shortages: coupled.shortages,
            }),
            responseSchema: dispatchBriefGeminiSchema,
            zodSchema: dispatchBriefZod,
            timeoutMs: 3_500,
            fallback: () => ({
              commanderBrief,
              orderInstructions: coupled.orders.map((o) => ({
                orderId: o.orderId,
                instructions: o.instructions,
              })),
            }),
          });

          commanderBrief = dispatchOutcome.data.commanderBrief;
          dispatchEngine = dispatchOutcome.engineUsed;
          const instrMap = new Map(
            dispatchOutcome.data.orderInstructions.map((i) => [
              i.orderId,
              i.instructions,
            ])
          );
          finalOrders = coupled.orders.map((o) => ({
            ...o,
            instructions: instrMap.get(o.orderId) ?? o.instructions,
          }));
        }

        const dispatchResult: DispatchAgentOutput = {
          commanderBrief,
          hazardType: visionResult.hazardType,
          overallRiskScore: coupled.overallRiskScore,
          priorityLevel: coupled.priorityLevel,
          orders: finalOrders,
          shortages: coupled.shortages,
          riskFormulaBreakdown: coupled.riskFormulaBreakdown,
          weatherEscalationApplied: coupled.weatherEscalationApplied,
          engineUsed: dispatchEngine,
        };

        emit({
          type: 'agent_complete',
          agentId: 'dispatch',
          latencyMs: Math.max(1, Date.now() - t3),
          engineUsed: dispatchEngine,
          handoffSummary: visionResult.isDisaster
            ? `${finalOrders.length} ${visionResult.hazardType} orders • ${coupled.shortages.length} shortage(s)`
            : '0 orders (Halted)',
          payload: dispatchResult,
        });

        // 4. AGENT 4: ISRO DMSP SATELLITE TASKING ADVISOR
        const t4 = startAgent('isro', 'Agent 4: ISRO DMSP Satellite Tasking');
        const isroResult = selectIsroTasking(
          visionResult.hazardType,
          geoResult.weather,
          visionResult.severity
        );
        emit({
          type: 'agent_complete',
          agentId: 'isro',
          latencyMs: Math.max(1, Date.now() - t4),
          engineUsed: 'ISRO DMSP Matrix',
          handoffSummary: `${isroResult.primarySatellite} (${isroResult.cloudCoverPct}% cloud)`,
          payload: isroResult,
        });

        // 5. AGENT 5: HALLUCINATION & GROUNDING AUDITOR
        const t5 = startAgent('audit', 'Agent 5: Hallucination & Grounding Audit');
        const auditResult = runAgent5Audit({
          vision: visionResult,
          geospatial: geoResult,
          dispatch: dispatchResult,
          isro: isroResult,
        });
        emit({
          type: 'agent_complete',
          agentId: 'audit',
          latencyMs: Math.max(1, Date.now() - t5),
          engineUsed: 'Deterministic Auditor',
          handoffSummary: `${auditResult.auditorVerdict} • ${auditResult.groundedScorePct}% grounded`,
          payload: auditResult,
        });

        emit({
          type: 'pipeline_complete',
          totalLatencyMs: Math.max(1, Date.now() - pipelineStart),
        });
      } catch (err) {
        emit({
          type: 'pipeline_error',
          message: err instanceof Error ? err.message : 'Orchestrator error',
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
    },
  });
}
