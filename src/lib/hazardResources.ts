import type {
  DispatchOrder,
  EmergencyHub,
  HazardType,
  HydrologyTelemetry,
  ResourceInventory,
  ResourceKey,
  ResourceShortage,
  SeverityLevel,
  VisionAgentOutput,
  WeatherTelemetry,
} from '@/lib/types';

export interface HazardUnitSpec {
  resourceKey: ResourceKey;
  unitType: string;
  preferredCategories: EmergencyHub['category'][];
  baseRequired: number;
  mitigation: string;
  baseInstruction: (hubName: string) => string;
}

const RESOURCE_CATALOG: Record<HazardType, HazardUnitSpec[]> = {
  Flood: [
    {
      resourceKey: 'rescueBoats',
      unitType: 'Rescue Boats',
      preferredCategories: ['fire_station', 'police'],
      baseRequired: 4,
      mitigation: 'Request SDRF motorized dinghies from adjacent taluk depot.',
      baseInstruction: (hub) =>
        `Launch boat sweep from ${hub} staging edge to evacuate stranded citizens.`,
    },
    {
      resourceKey: 'ambulances',
      unitType: 'Ambulances',
      preferredCategories: ['hospital'],
      baseRequired: 3,
      mitigation: 'Activate EMRI 108 reserve ambulances for perimeter shuttle.',
      baseInstruction: (hub) =>
        `Hold ambulances on high ground outside water line connecting to ${hub}.`,
    },
    {
      resourceKey: 'medicalTeams',
      unitType: 'Medical Teams',
      preferredCategories: ['hospital', 'shelter'],
      baseRequired: 3,
      mitigation: 'Assign mobile primary health trauma teams.',
      baseInstruction: (hub) =>
        `Establish hypothermia & waterborne triage post backed by ${hub}.`,
    },
    {
      resourceKey: 'reliefKits',
      unitType: 'Relief Kits',
      preferredCategories: ['shelter', 'police'],
      baseRequired: 180,
      mitigation: 'Dispatch civil supplies emergency dry-ration replenishment.',
      baseInstruction: (hub) =>
        `Stage clean drinking water & ration kits at ${hub} shelter hub.`,
    },
  ],
  Cyclone: [
    {
      resourceKey: 'rescueBoats',
      unitType: 'Rescue Boats',
      preferredCategories: ['fire_station', 'police'],
      baseRequired: 4,
      mitigation: 'Mobilize NDRF coastal flood boats from nearest reserve.',
      baseInstruction: (hub) =>
        `Deploy storm-surge evacuation boats coordinated via ${hub}.`,
    },
    {
      resourceKey: 'ambulances',
      unitType: 'Ambulances',
      preferredCategories: ['hospital'],
      baseRequired: 4,
      mitigation: 'Request mutual-aid ALS ambulances post wind abatement.',
      baseInstruction: (hub) =>
        `Stage ambulances along cleared arterial corridors to ${hub}.`,
    },
    {
      resourceKey: 'medicalTeams',
      unitType: 'Medical Teams',
      preferredCategories: ['hospital', 'shelter'],
      baseRequired: 3,
      mitigation: 'Deploy reserve district emergency medical units.',
      baseInstruction: (hub) =>
        `Staff cyclone shelter intake clinics linked to ${hub}.`,
    },
    {
      resourceKey: 'reliefKits',
      unitType: 'Relief Kits',
      preferredCategories: ['shelter'],
      baseRequired: 220,
      mitigation: 'Release tarpaulin and dry-ration reserves.',
      baseInstruction: (hub) =>
        `Distribute storm-shelter survival kits at ${hub}.`,
    },
  ],
  Landslide: [
    {
      resourceKey: 'excavators',
      unitType: 'Excavators / USAR',
      preferredCategories: ['fire_station', 'police'],
      baseRequired: 3,
      mitigation: 'Requisition PWD earthmovers and heavy USAR cutters immediately.',
      baseInstruction: (hub) =>
        `Clear debris corridor safely from ${hub} under slope-watch spotters.`,
    },
    {
      resourceKey: 'ambulances',
      unitType: 'Ambulances',
      preferredCategories: ['hospital'],
      baseRequired: 4,
      mitigation: 'Mobilize mountain-terrain 4x4 ambulances.',
      baseInstruction: (hub) =>
        `Establish casualty transfer relay back to ${hub}.`,
    },
    {
      resourceKey: 'medicalTeams',
      unitType: 'Medical Teams',
      preferredCategories: ['hospital'],
      baseRequired: 3,
      mitigation: 'Request crush-injury surgical triage reinforcements.',
      baseInstruction: (hub) =>
        `Deploy crush-trauma medical stabilization teams from ${hub}.`,
    },
    {
      resourceKey: 'reliefKits',
      unitType: 'Relief Kits',
      preferredCategories: ['shelter'],
      baseRequired: 160,
      mitigation: 'Dispatch highland blankets and food packets.',
      baseInstruction: (hub) =>
        `Equip evacuated families safely inside ${hub}.`,
    },
  ],
  Earthquake: [
    {
      resourceKey: 'excavators',
      unitType: 'Excavators / USAR',
      preferredCategories: ['fire_station', 'police'],
      baseRequired: 4,
      mitigation: 'Request NDRF Urban Search & Rescue heavy shoring units.',
      baseInstruction: (hub) =>
        `Deploy structural collapse extraction teams staged at ${hub}.`,
    },
    {
      resourceKey: 'ambulances',
      unitType: 'Ambulances',
      preferredCategories: ['hospital'],
      baseRequired: 5,
      mitigation: 'Route regional trauma ambulances via open avenues.',
      baseInstruction: (hub) =>
        `Run priority casualty evacuation shuttle to ${hub}.`,
    },
    {
      resourceKey: 'medicalTeams',
      unitType: 'Medical Teams',
      preferredCategories: ['hospital', 'shelter'],
      baseRequired: 4,
      mitigation: 'Set up outdoor field trauma tents away from cracked structures.',
      baseInstruction: (hub) =>
        `Operate open-ground field triage supported by ${hub}.`,
    },
    {
      resourceKey: 'reliefKits',
      unitType: 'Relief Kits',
      preferredCategories: ['shelter'],
      baseRequired: 240,
      mitigation: 'Request tentage and emergency lighting supplies.',
      baseInstruction: (hub) =>
        `Coordinate open-park shelter camp kits via ${hub}.`,
    },
  ],
  Wildfire: [
    {
      resourceKey: 'fireTenders',
      unitType: 'Fire Tenders',
      preferredCategories: ['fire_station'],
      baseRequired: 4,
      mitigation: 'Request state Fire & Rescue tenders + forestry firebreak crews.',
      baseInstruction: (hub) =>
        `Dispatch high-pressure fire tenders from ${hub} to establish downwind containment line.`,
    },
    {
      resourceKey: 'waterTankers',
      unitType: 'Water Tankers',
      preferredCategories: ['fire_station', 'police'],
      baseRequired: 3,
      mitigation: 'Commandeer municipal water tankers for continuous pumper refill.',
      baseInstruction: (hub) =>
        `Maintain continuous water shuttle supporting tenders out of ${hub}.`,
    },
    {
      resourceKey: 'ambulances',
      unitType: 'Ambulances',
      preferredCategories: ['hospital'],
      baseRequired: 3,
      mitigation: 'Place burn-capable ALS ambulances upwind of smoke plume.',
      baseInstruction: (hub) =>
        `Stand by upwind for smoke inhalation & burn evacuations to ${hub}.`,
    },
    {
      resourceKey: 'medicalTeams',
      unitType: 'Medical Teams',
      preferredCategories: ['hospital', 'shelter'],
      baseRequired: 2,
      mitigation: 'Assign respiratory & oxygen support medics.',
      baseInstruction: (hub) =>
        `Prepare burn & oxygen triage bays at ${hub}.`,
    },
  ],
  'Urban Fire': [
    {
      resourceKey: 'fireTenders',
      unitType: 'Fire Tenders',
      preferredCategories: ['fire_station'],
      baseRequired: 4,
      mitigation: 'Escalate multi-alarm mutual-aid aerial ladder tenders.',
      baseInstruction: (hub) =>
        `Dispatch multi-tender suppression + thermal hotspot overhaul from ${hub}.`,
    },
    {
      resourceKey: 'waterTankers',
      unitType: 'Water Tankers',
      preferredCategories: ['fire_station', 'police'],
      baseRequired: 3,
      mitigation: 'Route metro water tanker bowsers to nearest hydrant ring.',
      baseInstruction: (hub) =>
        `Connect high-volume water bowsers staged from ${hub}.`,
    },
    {
      resourceKey: 'ambulances',
      unitType: 'Ambulances',
      preferredCategories: ['hospital'],
      baseRequired: 3,
      mitigation: 'Alert regional burn center ambulance fleet.',
      baseInstruction: (hub) =>
        `Stage ambulances on clear upwind perimeter toward ${hub}.`,
    },
    {
      resourceKey: 'medicalTeams',
      unitType: 'Medical Teams',
      preferredCategories: ['hospital'],
      baseRequired: 2,
      mitigation: 'Mobilize burn & smoke inhalation medics.',
      baseInstruction: (hub) =>
        `Ready emergency burn stabilization bays at ${hub}.`,
    },
  ],
  None: [],
};

/** Returns the exact hazard-appropriate field resource unit keys for the UI & planner. */
export function getSpecsForHazard(hazard: HazardType): HazardUnitSpec[] {
  return RESOURCE_CATALOG[hazard] ?? RESOURCE_CATALOG.Flood;
}

/**
 * Generates mathematically consistent dispatch orders and shortages strictly coupled
 * to the detected hazard type (e.g., never Rescue Boats for Fire), real mapped hubs,
 * and exact resource counts.
 */
export function buildCoupledDispatchPlan(params: {
  hazardType: HazardType;
  vision: VisionAgentOutput | null;
  weather: WeatherTelemetry;
  hydrology?: HydrologyTelemetry | null;
  hubs: EmergencyHub[];
  inventory: ResourceInventory;
}): {
  overallRiskScore: number;
  priorityLevel: SeverityLevel;
  orders: DispatchOrder[];
  shortages: ResourceShortage[];
  riskFormulaBreakdown: string[];
  weatherEscalationApplied: boolean;
} {
  const { hazardType, vision, weather, hydrology, hubs, inventory } = params;

  if (vision && !vision.isDisaster) {
    return {
      overallRiskScore: 0,
      priorityLevel: 'None',
      orders: [],
      shortages: [],
      riskFormulaBreakdown: ['Halted: non-disaster visual verification triggered 0 demand.'],
      weatherEscalationApplied: false,
    };
  }

  const effectiveHazard: HazardType =
    hazardType === 'None' ? 'Flood' : hazardType;
  const sev = vision?.severity ?? 'Moderate';
  const sevBase =
    sev === 'Critical'
      ? 54
      : sev === 'Severe'
        ? 42
        : sev === 'Moderate'
          ? 28
          : 16;

  const rainScore =
    weather.precipitationMm >= 10 ? 12 : weather.precipitationMm > 0 ? 6 : 2;
  const forecastScore =
    weather.forecastRain6hMm >= 25
      ? 10
      : weather.forecastRain6hMm >= 10
        ? 5
        : 0;
  const windScore = weather.windSpeedKmh >= 40 ? 10 : 3;
  const floodScore =
    hydrology?.floodRiskBand === 'Severe'
      ? 12
      : hydrology?.floodRiskBand === 'Alert'
        ? 8
        : hydrology?.floodRiskBand === 'Watch'
          ? 4
          : 0;

  const peopleCount = vision?.isTelemetryOnly
    ? 0
    : (vision?.exposedPeopleEstimate ?? 0);
  const peopleWeight = Math.min(14, Math.round(peopleCount * 0.4));

  const overallRiskScore = Math.min(
    100,
    sevBase + rainScore + forecastScore + windScore + floodScore + peopleWeight
  );

  const weatherEscalationApplied =
    weather.forecastRain6hMm >= 25 ||
    hydrology?.floodRiskBand === 'Severe' ||
    hydrology?.floodRiskBand === 'Alert';

  const priorityLevel: SeverityLevel =
    overallRiskScore >= 76
      ? 'Critical'
      : overallRiskScore >= 56
        ? 'Severe'
        : overallRiskScore >= 34
          ? 'Moderate'
          : 'Low';

  const baseMultiplier =
    priorityLevel === 'Critical'
      ? 1.5
      : priorityLevel === 'Severe'
        ? 1.25
        : 1.0;
  const multiplier = weatherEscalationApplied
    ? Math.min(1.75, baseMultiplier + 0.15)
    : baseMultiplier;

  const riskFormulaBreakdown: string[] = [
    `Severity (${sev}): +${sevBase} pts`,
    `Current Weather (Rain ${weather.precipitationMm}mm, Wind ${weather.windSpeedKmh}km/h): +${rainScore + windScore} pts`,
    `6h Rain Trajectory (+${weather.forecastRain6hMm}mm expected): +${forecastScore} pts`,
    ...(floodScore > 0
      ? [`GloFAS River Band (${hydrology?.floodRiskBand}): +${floodScore} pts`]
      : []),
    ...(peopleWeight > 0
      ? [`Exposed People Visual Count (~${peopleCount}): +${peopleWeight} pts`]
      : [`Telemetry Mode: 0 assumed headcount until imagery uploaded`]),
    `Demand Multiplier: ${multiplier.toFixed(2)}x${weatherEscalationApplied ? ' (Weather/Flood Buffer Active)' : ''}`,
  ];

  const fallbackHub: EmergencyHub = hubs[0] ?? {
    id: 'local-staging',
    name: 'District Emergency Staging Point',
    category: 'fire_station',
    lat: 0,
    lon: 0,
    distanceKm: 3.5,
    etaMin: 9,
    relevanceScore: 50,
    source: 'Baseline',
    routingSource: 'Estimated Corridor',
  };

  const specs = getSpecsForHazard(effectiveHazard);
  const orders: DispatchOrder[] = [];
  const shortages: ResourceShortage[] = [];

  specs.forEach((spec, idx) => {
    const required = Math.max(1, Math.round(spec.baseRequired * multiplier));
    const available = inventory[spec.resourceKey];
    const assigned = Math.min(required, available);

    const originHub =
      hubs.find((h) => spec.preferredCategories.includes(h.category)) ??
      fallbackHub;

    if (assigned > 0) {
      orders.push({
        orderId: `ORD-${String(orders.length + 1).padStart(2, '0')}`,
        unitType: spec.unitType,
        resourceKey: spec.resourceKey,
        unitsAssigned: assigned,
        originHubName: originHub.name,
        originCategory: originHub.category,
        distanceKm: originHub.distanceKm,
        etaMin: originHub.etaMin,
        routingSource: originHub.routingSource ?? 'Estimated Corridor',
        priority: idx < 2 ? 'Immediate' : idx === 2 ? 'High' : 'Standard',
        instructions: spec.baseInstruction(originHub.name),
      });
    }

    if (required > available) {
      shortages.push({
        resourceKey: spec.resourceKey,
        resourceLabel: spec.unitType,
        required,
        available,
        deficit: required - available,
        mitigation: spec.mitigation,
      });
    }
  });

  return {
    overallRiskScore,
    priorityLevel,
    orders,
    shortages,
    riskFormulaBreakdown,
    weatherEscalationApplied,
  };
}
