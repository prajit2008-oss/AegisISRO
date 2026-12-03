import { Type, type Schema } from '@google/genai';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { runGeminiStructured } from '@/lib/geminiClient';
import type {
  DispatchOrder,
  DispatchPlan,
  EmergencyHub,
  ResourceInventory,
  ResourceShortage,
  SeverityLevel,
  VisualAssessment,
  WeatherTelemetry,
} from '@/types/aegis';

export const maxDuration = 30;
export const dynamic = 'force-dynamic';

const hubSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: z.enum(['hospital', 'fire_station', 'police', 'shelter']),
  lat: z.number(),
  lon: z.number(),
  distanceKm: z.number().nonnegative(),
  etaMin: z.number().int().positive(),
  source: z.string(),
});

const requestSchema = z.object({
  zoneName: z.string().trim().min(1).max(160),
  lat: z.number().finite().min(-90).max(90),
  lon: z.number().finite().min(-180).max(180),
  weather: z.object({
    temperatureC: z.number(),
    precipitationMm: z.number(),
    windSpeedKmh: z.number(),
    condition: z.string(),
    source: z.string(),
    updatedAt: z.string(),
  }),
  hubs: z.array(hubSchema).max(20),
  visualAssessment: z
    .object({
      isDisaster: z.boolean(),
      hazardType: z.enum([
        'Flood',
        'Landslide',
        'Fire',
        'Cyclone',
        'Earthquake',
        'Storm',
        'None',
      ]),
      severity: z.enum(['None', 'Low', 'Moderate', 'Severe', 'Critical']),
      confidencePct: z.number(),
      summary: z.string(),
      exposedPeopleEstimate: z.number(),
      affectedInfrastructure: z.array(z.string()),
      recommendedAction: z.string(),
      framesAnalyzed: z.number(),
      engineUsed: z.string(),
      analyzedAt: z.string(),
    })
    .nullable(),
  inventory: z.object({
    rescueBoats: z.number().int().min(0).max(500),
    ambulances: z.number().int().min(0).max(500),
    medicalTeams: z.number().int().min(0).max(500),
    reliefKits: z.number().int().min(0).max(50000),
  }),
});

/**
 * Computes deterministic operational resource demand and exact shortages from
 * active hazard severity, weather intensity, and estimated exposed people.
 */
function computeRequiredDemand(
  weather: WeatherTelemetry,
  assessment: VisualAssessment | null,
  inventory: ResourceInventory
): {
  riskScore: number;
  priorityLevel: SeverityLevel;
  required: ResourceInventory;
  shortages: ResourceShortage[];
} {
  const sev = assessment?.isDisaster ? assessment.severity : 'Moderate';
  const sevScore =
    sev === 'Critical'
      ? 55
      : sev === 'Severe'
        ? 42
        : sev === 'Moderate'
          ? 28
          : 15;
  const weatherBoost =
    (weather.precipitationMm >= 10 ? 20 : weather.precipitationMm > 0 ? 10 : 4) +
    (weather.windSpeedKmh >= 45 ? 12 : 4);
  const peopleScore = Math.min(
    20,
    Math.round((assessment?.exposedPeopleEstimate ?? 10) * 0.5)
  );
  const riskScore = Math.min(100, sevScore + weatherBoost + peopleScore);

  const priorityLevel: SeverityLevel =
    riskScore >= 78
      ? 'Critical'
      : riskScore >= 58
        ? 'Severe'
        : riskScore >= 36
          ? 'Moderate'
          : 'Low';

  const isFlood = !assessment || assessment.hazardType === 'Flood' || assessment.hazardType === 'Cyclone';
  const scale = priorityLevel === 'Critical' ? 2 : priorityLevel === 'Severe' ? 1.5 : 1;

  const required: ResourceInventory = {
    rescueBoats: isFlood ? Math.round(4 * scale) : Math.round(1 * scale),
    ambulances: Math.round(4 * scale),
    medicalTeams: Math.round(3 * scale),
    reliefKits: Math.max(
      150,
      Math.round((assessment?.exposedPeopleEstimate ?? 40) * 5 * scale)
    ),
  };

  const checks: Array<[string, number, number, string]> = [
    [
      'Rescue Boats',
      required.rescueBoats,
      inventory.rescueBoats,
      'Request mutual-aid watercraft from adjacent district SDRF depot.',
    ],
    [
      'Ambulances',
      required.ambulances,
      inventory.ambulances,
      'Mobilize EMRI 108 reserve ambulances from neighboring taluks.',
    ],
    [
      'Medical Teams',
      required.medicalTeams,
      inventory.medicalTeams,
      'Activate on-call district primary health clinic mobile units.',
    ],
    [
      'Relief Kits',
      required.reliefKits,
      inventory.reliefKits,
      'Dispatch civil supplies emergency ration replenishment.',
    ],
  ];

  const shortages: ResourceShortage[] = checks
    .filter(([, reqQty, avail]) => reqQty > avail)
    .map(([resource, reqQty, available, mitigation]) => ({
      resource,
      required: reqQty,
      available,
      deficit: reqQty - available,
      mitigation,
    }));

  return { riskScore, priorityLevel, required, shortages };
}

function buildDeterministicOrders(
  hubs: EmergencyHub[],
  required: ResourceInventory,
  inventory: ResourceInventory
): DispatchOrder[] {
  const fallbackHub: EmergencyHub = hubs[0] ?? {
    id: 'local-staging',
    name: 'District Emergency Staging Point',
    category: 'fire_station',
    lat: 0,
    lon: 0,
    distanceKm: 4.0,
    etaMin: 10,
    source: 'Baseline',
  };

  const findHub = (cats: EmergencyHub['category'][]) =>
    hubs.find((h) => cats.includes(h.category)) ?? fallbackHub;

  const fireHub = findHub(['fire_station', 'police']);
  const medHub = findHub(['hospital']);
  const shelterHub = findHub(['shelter', 'police']);

  const assignCount = (req: number, avail: number) => Math.min(req, avail);

  const candidates: Array<DispatchOrder | null> = [
    assignCount(required.rescueBoats, inventory.rescueBoats) > 0
      ? {
          orderId: 'ORD-01',
          unitType: 'Rescue Boats',
          unitsAssigned: assignCount(required.rescueBoats, inventory.rescueBoats),
          originHubName: fireHub.name,
          originCategory: fireHub.category,
          distanceKm: fireHub.distanceKm,
          etaMin: fireHub.etaMin,
          priority: 'Immediate',
          instructions: `Stage boats along nearest perimeter to evacuate stranded civilians and patrol low-lying lanes.`,
        }
      : null,
    assignCount(required.ambulances, inventory.ambulances) > 0
      ? {
          orderId: 'ORD-02',
          unitType: 'Ambulances',
          unitsAssigned: assignCount(required.ambulances, inventory.ambulances),
          originHubName: medHub.name,
          originCategory: medHub.category,
          distanceKm: medHub.distanceKm,
          etaMin: medHub.etaMin,
          priority: 'Immediate',
          instructions: `Establish ambulance shuttle triage loop back to ${medHub.name}.`,
        }
      : null,
    assignCount(required.medicalTeams, inventory.medicalTeams) > 0
      ? {
          orderId: 'ORD-03',
          unitType: 'Medical Teams',
          unitsAssigned: assignCount(required.medicalTeams, inventory.medicalTeams),
          originHubName: medHub.name,
          originCategory: medHub.category,
          distanceKm: medHub.distanceKm,
          etaMin: medHub.etaMin,
          priority: 'High',
          instructions: `Deploy trauma & triage medical teams alongside evacuation intake.`,
        }
      : null,
    assignCount(required.reliefKits, inventory.reliefKits) > 0
      ? {
          orderId: 'ORD-04',
          unitType: 'Relief Kits',
          unitsAssigned: assignCount(required.reliefKits, inventory.reliefKits),
          originHubName: shelterHub.name,
          originCategory: shelterHub.category,
          distanceKm: shelterHub.distanceKm,
          etaMin: shelterHub.etaMin,
          priority: 'Standard',
          instructions: `Pre-position food, clean water, and emergency kits at ${shelterHub.name}.`,
        }
      : null,
  ];

  const validOrders = candidates.filter((o): o is DispatchOrder => o !== null);
  return validOrders.length > 0
    ? validOrders
    : [
        {
          orderId: 'ORD-01',
          unitType: 'Medical Teams',
          unitsAssigned: 0,
          originHubName: fallbackHub.name,
          originCategory: fallbackHub.category,
          distanceKm: fallbackHub.distanceKm,
          etaMin: fallbackHub.etaMin,
          priority: 'Immediate',
          instructions:
            'Local resource stock is 0. Immediately activate district mutual-aid reserve requests listed under shortages.',
        },
      ];
}

const geminiBriefZod = z.object({
  commanderBrief: z.string().min(10).max(600),
  orderInstructions: z
    .array(
      z.object({
        orderId: z.string(),
        instructions: z.string().min(5).max(300),
      })
    )
    .max(6),
});

const geminiBriefSchema: Schema = {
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

/**
 * Generates a mathematically consistent rescue dispatch plan tied strictly to real
 * mapped emergency hubs and exact field resource counts.
 */
export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Validation failed.', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { zoneName, weather, hubs, visualAssessment, inventory } = parsed.data;
  const { riskScore, priorityLevel, required, shortages } = computeRequiredDemand(
    weather,
    visualAssessment,
    inventory
  );
  const baseOrders = buildDeterministicOrders(hubs, required, inventory);

  const fallbackBrief = `Incident risk assessed at ${riskScore}/100 (${priorityLevel}) for ${zoneName} under ${weather.condition} (${weather.temperatureC} C). Deploying ${baseOrders.map((o) => `${o.unitsAssigned}x ${o.unitType}`).join(', ')} from nearest verified staging hubs.${shortages.length > 0 ? ` Flagged ${shortages.length} resource shortage(s) requiring mutual aid.` : ''}`;

  const promptText = [
    `Zone: ${zoneName}`,
    `Weather: ${weather.condition}, ${weather.temperatureC} C, ${weather.precipitationMm} mm rain, ${weather.windSpeedKmh} km/h wind`,
    visualAssessment
      ? `Visual Intel: ${visualAssessment.hazardType} (${visualAssessment.severity}) — ${visualAssessment.summary}`
      : 'Visual Intel: Pending (base orders on telemetry & risk level)',
    `Computed Risk: ${riskScore}/100 (${priorityLevel})`,
    `Exact Orders to refine instructions for: ${JSON.stringify(baseOrders)}`,
    `Shortages: ${JSON.stringify(shortages)}`,
    'Write a concise 2-sentence commanderBrief and specific tactical instructions per orderId without changing quantities, hub names, distances, or ETAs.',
  ].join('\n');

  const outcome = await runGeminiStructured({
    systemInstruction:
      'You are an Emergency Dispatch Coordinator writing crisp, factual deployment briefings grounded ONLY in provided hubs, distances, and quantities.',
    promptText,
    responseSchema: geminiBriefSchema,
    zodSchema: geminiBriefZod,
    fallback: () => ({
      commanderBrief: fallbackBrief,
      orderInstructions: baseOrders.map((o) => ({
        orderId: o.orderId,
        instructions: o.instructions,
      })),
    }),
  });

  const instructionMap = new Map(
    outcome.data.orderInstructions.map((item) => [item.orderId, item.instructions])
  );

  const orders: DispatchOrder[] = baseOrders.map((ord) => ({
    ...ord,
    instructions: instructionMap.get(ord.orderId) ?? ord.instructions,
  }));

  const plan: DispatchPlan = {
    commanderBrief: outcome.data.commanderBrief,
    overallRiskScore: riskScore,
    priorityLevel,
    orders,
    shortages,
    engineUsed: outcome.engineUsed,
    generatedAt: new Date().toISOString(),
  };

  return NextResponse.json({ plan });
}
