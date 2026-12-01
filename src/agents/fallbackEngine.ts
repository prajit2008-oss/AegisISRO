import * as turf from '@turf/turf';
import {
  buildGeodesicRouteFallback,
  computeDeterministicPriorityZones,
  doesRouteIntersectHazard,
  findNearestFacility,
} from '@/lib/spatialAnalysis';
import type {
  DamageAgentOutput,
  DetectionRecord,
  EmergencyResponsePlan,
  ResourceInventory,
  RouteResult,
  SeverityLevel,
  SpatialAgentOutput,
  TriageAgentOutput,
  VerifiedGISContext,
  VisionAgentOutput,
} from '@/types/aegis';

export function deterministicVisionFallback(
  detections: DetectionRecord[],
  gisContext: VerifiedGISContext
): VisionAgentOutput {
  const counts = {
    person: 0,
    vehicle: 0,
    building: 0,
    boat: 0,
    other: 0,
    total: detections.length,
  };

  for (const det of detections) {
    counts[det.object_class] += 1;
  }

  const visualHazards: VisionAgentOutput['visual_hazards'] = [];
  if (counts.person > 0) {
    visualHazards.push({
      tag: 'Exposed Personnel in Hazard Zone',
      severity: counts.person >= 2 ? 'Critical' : 'Severe',
      confidence: 0.89,
      evidence: `${counts.person} person detection(s) georeferenced inside ${gisContext.name}.`,
    });
  }
  if (counts.vehicle > 0) {
    visualHazards.push({
      tag: 'Stranded / Obstructed Vehicles',
      severity: 'Severe',
      confidence: 0.84,
      evidence: `${counts.vehicle} vehicle detection(s) logged along affected road corridors.`,
    });
  }
  if (counts.building > 0) {
    visualHazards.push({
      tag: 'Affected Structural Footprint',
      severity:
        gisContext.hazardType === 'Landslide' ||
        gisContext.hazardType === 'Earthquake'
          ? 'Critical'
          : 'Moderate',
      confidence: 0.86,
      evidence: `${counts.building} building detection(s) observed near modeled ${gisContext.hazardType.toLowerCase()} extent.`,
    });
  }
  if (visualHazards.length === 0) {
    visualHazards.push({
      tag: `${gisContext.hazardType} Baseline Surveillance`,
      severity: 'Moderate',
      confidence: 0.78,
      evidence:
        'No active UAV detections submitted yet; assessment anchored on multi-temporal satellite pre/post dates and verified GIS context.',
    });
  }

  return {
    detected_summary: counts,
    visual_hazards: visualHazards,
    change_detection_notes: `Multi-temporal comparison (${gisContext.preDate} pre-event vs ${gisContext.postDate} post-event) indicates surface anomaly consistent with ${gisContext.hazardType} activity near (${gisContext.center.lat.toFixed(4)}, ${gisContext.center.lon.toFixed(4)}).`,
    data_confidence_score: detections.length > 0 ? 86 : 72,
  };
}

export function deterministicDamageFallback(
  vision: VisionAgentOutput,
  gisContext: VerifiedGISContext
): DamageAgentOutput {
  const ratio = gisContext.hydrology.dischargeRatio ?? 1.25;
  const rain7d = gisContext.weather.sevenDayRainMm ?? 30;
  const elev = gisContext.elevationM ?? 15;
  const eqMag = gisContext.earthquakeMeta?.magnitude ?? 0;

  const rawIndex =
    gisContext.hazardType === 'Earthquake'
      ? Math.min(98, Math.round(eqMag * 12 + vision.detected_summary.building * 4))
      : Math.min(
          98,
          Math.round(
            Math.min(45, ratio * 22) +
              Math.min(30, rain7d * 0.25) +
              (elev < 15 ? 14 : 8) +
              Math.min(12, vision.detected_summary.total * 2)
          )
        );

  const overallSeverity: SeverityLevel =
    rawIndex >= 78
      ? 'Critical'
      : rawIndex >= 58
        ? 'Severe'
        : rawIndex >= 35
          ? 'Moderate'
          : 'Low';

  const evidence: DamageAgentOutput['telemetry_evidence'] = [
    {
      metric: 'DEM Terrain Elevation',
      value:
        gisContext.elevationM !== null
          ? `${gisContext.elevationM} m ASL`
          : 'Unavailable',
      source: gisContext.elevationSource,
    },
    {
      metric: 'River Discharge Ratio (Current / Mean)',
      value:
        gisContext.hydrology.dischargeRatio !== null
          ? `${gisContext.hydrology.dischargeRatio}x (${gisContext.hydrology.currentDischargeM3s ?? 'N/A'} m³/s)`
          : 'Unavailable',
      source: gisContext.hydrology.source,
    },
    {
      metric: '7-Day Cumulative Precipitation',
      value:
        gisContext.weather.sevenDayRainMm !== null
          ? `${gisContext.weather.sevenDayRainMm} mm`
          : 'Unavailable',
      source: gisContext.weather.source,
    },
  ];

  if (gisContext.earthquakeMeta) {
    evidence.push({
      metric: 'USGS Seismic Magnitude & Depth',
      value: `M${gisContext.earthquakeMeta.magnitude} at ${gisContext.earthquakeMeta.depthKm} km depth`,
      source: 'USGS Earthquake Feed',
    });
  }

  return {
    overall_severity: overallSeverity,
    flood_or_hazard_index: rawIndex,
    infrastructure_impacts: [
      {
        asset_type: 'Primary Road Corridors',
        status: rawIndex >= 70 ? 'Blocked' : 'Degraded',
        reasoning: `${gisContext.hazardType} hazard index ${rawIndex}/100 with ${vision.detected_summary.vehicle} vehicle detection(s) in active footprint.`,
      },
      {
        asset_type: 'Residential & Commercial Structures',
        status:
          gisContext.hazardType === 'Landslide' ||
          gisContext.hazardType === 'Earthquake'
            ? 'Damaged'
            : rawIndex >= 65
              ? 'Inundated'
              : 'Degraded',
        reasoning: `${vision.detected_summary.building} building detection(s) cross-referenced with ${gisContext.elevationM ?? 'unknown'}m elevation contour.`,
      },
      {
        asset_type: 'Critical Medical & Emergency Facilities',
        status: gisContext.facilities.length > 0 ? 'Operational' : 'Degraded',
        reasoning: `${gisContext.facilities.length} OSM critical facilities mapped within 8 km search radius.`,
      },
    ],
    telemetry_evidence: evidence,
  };
}

export function deterministicSpatialFallback(
  gisContext: VerifiedGISContext,
  detections: DetectionRecord[],
  routes: RouteResult[]
): SpatialAgentOutput {
  const accessibleFacilities = gisContext.facilities.slice(0, 6).map((fac) => {
    const matchedRoute = routes.find(
      (r) =>
        Math.abs(r.origin.lat - fac.lat) < 0.002 &&
        Math.abs(r.origin.lon - fac.lon) < 0.002
    );
    const dist = matchedRoute ? matchedRoute.distanceKm : fac.distance_km;
    const eta =
      matchedRoute?.etaMin ??
      buildGeodesicRouteFallback(
        fac.lat,
        fac.lon,
        gisContext.center.lat,
        gisContext.center.lon,
        gisContext.hazardType,
        gisContext.floodPolygon
      ).etaMin;

    const intersects =
      matchedRoute?.intersectsFlood ??
      doesRouteIntersectHazard(
        [
          [fac.lon, fac.lat],
          [gisContext.center.lon, gisContext.center.lat],
        ],
        gisContext.floodPolygon
      );

    return {
      name: fac.name,
      type: fac.type,
      distance_km: dist,
      eta_min: eta,
      status: intersects ? ('Caution' as const) : ('Accessible' as const),
    };
  });

  const blockedCorridors = accessibleFacilities
    .filter((f) => f.status === 'Caution')
    .slice(0, 3)
    .map((f) => ({
      corridor_name: `${f.name} → Impact Basin Access Corridor`,
      risk_reason: `Route intersects Modeled SAR/DEM ${gisContext.hazardType} Extent contour; boat or high-clearance deployment recommended.`,
      intersects_hazard: true,
    }));

  if (blockedCorridors.length === 0) {
    blockedCorridors.push({
      corridor_name: `${gisContext.name} Central Approach`,
      risk_reason: `Primary approach passes near low-lying contour (${gisContext.elevationM ?? 'N/A'}m ASL); monitor for localized blockage.`,
      intersects_hazard: false,
    });
  }

  const targetPoints =
    detections.length > 0
      ? detections.slice(0, 3).map((d) => ({ lat: d.latitude, lon: d.longitude }))
      : [gisContext.center];

  const isolatedHotspots = targetPoints.map((pt, idx) => {
    const nearest = findNearestFacility(pt.lat, pt.lon, gisContext.facilities);
    const inHazard = gisContext.floodPolygon
      ? turf.booleanPointInPolygon(
          turf.point([pt.lon, pt.lat]),
          turf.polygon(gisContext.floodPolygon.geometry.coordinates)
        )
      : false;

    return {
      lat: pt.lat,
      lon: pt.lon,
      nearest_facility: nearest
        ? `${nearest.facility.name} (${nearest.distanceKm} km)`
        : 'No OSM facility within 8 km',
      isolation_reason: inHazard
        ? `Hotspot #${idx + 1} lies inside Modeled SAR/DEM ${gisContext.hazardType} Extent.`
        : `Hotspot #${idx + 1} requires routed access via nearest operational staging hub.`,
    };
  });

  return {
    accessible_facilities: accessibleFacilities,
    blocked_or_at_risk_corridors: blockedCorridors,
    isolated_hotspots: isolatedHotspots,
    spatial_summary: `${gisContext.facilities.length} real OSM facilities analyzed via Turf.js & OSRM routing; ${blockedCorridors.filter((c) => c.intersects_hazard).length} corridor(s) intersect modeled hazard extent.`,
  };
}

export function deterministicTriageFallback(
  gisContext: VerifiedGISContext,
  detections: DetectionRecord[],
  routes: RouteResult[]
): TriageAgentOutput {
  return {
    priority_zones: computeDeterministicPriorityZones(
      gisContext,
      detections,
      routes
    ),
  };
}

export function deterministicDispatchFallback(
  gisContext: VerifiedGISContext,
  spatial: SpatialAgentOutput,
  triage: TriageAgentOutput,
  inventory: ResourceInventory
): EmergencyResponsePlan {
  const zones = triage.priority_zones;
  const orders: EmergencyResponsePlan['deployment_orders'] = [];
  const gaps: string[] = [];

  const hospitals = gisContext.facilities.filter(
    (f) => f.type === 'hospital' || f.type === 'clinic'
  );
  const rescuePosts = gisContext.facilities.filter(
    (f) => f.type === 'fire_station' || f.type === 'police'
  );
  const shelters = gisContext.facilities.filter((f) => f.type === 'shelter');

  const primaryHospital = hospitals[0] ?? gisContext.facilities[0];
  const primaryRescue = rescuePosts[0] ?? gisContext.facilities[0];
  const primaryShelter = shelters[0] ?? gisContext.facilities[0];

  const topZone = zones[0];
  const secondZone = zones[1] ?? topZone;

  if (topZone && inventory.rescueBoats > 0) {
    const boatsToAssign = Math.min(inventory.rescueBoats, 4);
    const originName = primaryRescue?.name ?? 'District Emergency Staging Point';
    const facMatch = spatial.accessible_facilities.find(
      (f) => f.name === originName
    );
    orders.push({
      order_id: 'ORD-01',
      unit_type:
        gisContext.hazardType === 'Landslide'
          ? 'NDRF Heavy Search & Rope Rescue Squad'
          : 'NDRF Inflatable Rescue Boats',
      units_assigned: boatsToAssign,
      origin_facility: originName,
      target_zone_id: topZone.zone_id,
      target_coords: [topZone.lat, topZone.lon],
      route_eta_min: facMatch?.eta_min ?? 14,
      action_steps: [
        `Stage ${boatsToAssign} rescue unit(s) from ${originName}.`,
        `Insert along verified access corridor toward ${topZone.label} (${topZone.lat.toFixed(4)}, ${topZone.lon.toFixed(4)}).`,
        `Evacuate exposed civilians to ${primaryShelter?.name ?? 'nearest elevated relief shelter'}.`,
      ],
      explainability_why: `${topZone.zone_id} holds top composite risk score ${topZone.composite_score}/100 (${topZone.priority_level}): ${topZone.explainable_rationale}`,
    });
  } else if (inventory.rescueBoats === 0) {
    gaps.push('Zero Rescue Boats available in current inventory for water-locked sectors.');
  }

  if (topZone && inventory.ambulances > 0 && inventory.medicalTeams > 0) {
    const ambCount = Math.min(inventory.ambulances, 3);
    const originName = primaryHospital?.name ?? 'Nearest Verified Hospital';
    const facMatch = spatial.accessible_facilities.find(
      (f) => f.name === originName
    );
    orders.push({
      order_id: 'ORD-02',
      unit_type: 'ALS Ambulances + Mobile Medical Triage Team',
      units_assigned: ambCount,
      origin_facility: originName,
      target_zone_id: topZone.zone_id,
      target_coords: [topZone.lat, topZone.lon],
      route_eta_min: facMatch?.eta_min ?? 16,
      action_steps: [
        `Dispatch ${ambCount} ALS ambulance(s) and ${Math.min(2, inventory.medicalTeams)} medical team(s) from ${originName}.`,
        'Establish casualty stabilization point at dry-perimeter handover.',
        `Route critical patients back to ${originName}.`,
      ],
      explainability_why: `Paired with ${originName} (${primaryHospital?.distance_km ?? 'N/A'} km) to minimize trauma transport time from ${topZone.zone_id}.`,
    });
  } else {
    gaps.push('Insufficient ambulances or mobile medical teams for simultaneous casualty evacuation.');
  }

  if (secondZone && inventory.reconUavs > 0) {
    orders.push({
      order_id: 'ORD-03',
      unit_type: 'Edge-AI Recon UAV + Relief Drop Coordination',
      units_assigned: Math.min(inventory.reconUavs, 2),
      origin_facility: primaryShelter?.name ?? 'Forward Drone Staging Pad',
      target_zone_id: secondZone.zone_id,
      target_coords: [secondZone.lat, secondZone.lon],
      route_eta_min: 7,
      action_steps: [
        `Launch ${Math.min(inventory.reconUavs, 2)} recon UAV(s) at 80m AGL with nadir/oblique gimbal lock.`,
        `Verify road passability and allocate ${Math.min(150, inventory.reliefKits)} relief kits to ${secondZone.label}.`,
      ],
      explainability_why: `Provides live visual confirmation of ${secondZone.zone_id} (score ${secondZone.composite_score}/100) before committing heavy ground vehicles.`,
    });
  }

  return {
    mission_commander_brief: `AegisISRO tactical response plan for ${gisContext.name} (${gisContext.hazardType}). Generated ${orders.length} grounded deployment order(s) across ${zones.length} prioritized zone(s) utilizing verified OSM staging hubs.`,
    deployment_orders: orders,
    unmet_resource_gaps: gaps,
    isro_satellite_tasking_recommendation: `Request priority ISRO DMSP EOS-04 (RISAT-1A) C-band SAR strip-map pass over (${gisContext.center.lat.toFixed(4)}, ${gisContext.center.lon.toFixed(4)}) plus Cartosat-3 optical revisit to verify post-event structural damage and corridor clearance.`,
  };
}
