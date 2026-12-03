import L from 'leaflet';
import type {
  DetectionRecord,
  DispatchOrder,
  PriorityZone,
  RouteResult,
  VerifiedGISContext,
} from '@/types/aegis';

export type MapBaseLayerId =
  | 'esri'
  | 'osm'
  | 'gibs-pre'
  | 'gibs-post'
  | 'gibs-flood';

export interface LayerVisibilityState {
  detections: boolean;
  facilities: boolean;
  floodExtent: boolean;
  populationExposure: boolean;
  triageZones: boolean;
  routes: boolean;
}

export interface MapTileConfig {
  url: string;
  attribution: string;
  maxNativeZoom: number;
}

const DETECTION_COLORS: Record<DetectionRecord['object_class'], string> = {
  person: '#dc2626',
  vehicle: '#d97706',
  building: '#0284c7',
  boat: '#0891b2',
  other: '#7c3aed',
};

const FACILITY_COLORS: Record<string, string> = {
  hospital: '#059669',
  clinic: '#10b981',
  fire_station: '#ea580c',
  police: '#2563eb',
  shelter: '#9333ea',
};

/** Escapes HTML special characters before interpolating strings into Leaflet popups. */
export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Builds imagery tile templates for Esri World Imagery, OSM Streets, and NASA
 * GIBS MODIS Terra pre/post/Bands-7-2-1 layers (`maxNativeZoom: 9` prevents grey tiles).
 */
export function buildMapTileConfigs(
  preDate: string,
  postDate: string
): Record<MapBaseLayerId, MapTileConfig> {
  return {
    esri: {
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      attribution: 'Esri World Imagery',
      maxNativeZoom: 18,
    },
    osm: {
      url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      attribution: '&copy; OpenStreetMap contributors',
      maxNativeZoom: 18,
    },
    'gibs-pre': {
      url: `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_CorrectedReflectance_TrueColor/default/${preDate}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`,
      attribution: `NASA GIBS MODIS Terra (${preDate})`,
      maxNativeZoom: 9,
    },
    'gibs-post': {
      url: `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_CorrectedReflectance_TrueColor/default/${postDate}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`,
      attribution: `NASA GIBS MODIS Terra (${postDate})`,
      maxNativeZoom: 9,
    },
    'gibs-flood': {
      url: `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_CorrectedReflectance_Bands721/default/${postDate}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`,
      attribution: `NASA GIBS Bands 7-2-1 Flood Reflectance (${postDate})`,
      maxNativeZoom: 9,
    },
  };
}

export function addFloodPolygonLayer(
  group: L.LayerGroup,
  gisContext: VerifiedGISContext
): void {
  if (!gisContext.floodPolygon) return;
  const ring = gisContext.floodPolygon.geometry.coordinates[0] ?? [];
  const latLngs = ring.map(
    ([lon, lat]) => [lat ?? 0, lon ?? 0] as [number, number]
  );
  const poly = L.polygon(latLngs, {
    color: '#0284c7',
    weight: 2,
    dashArray: '6 4',
    fillColor: '#38bdf8',
    fillOpacity: 0.25,
  });
  poly.bindPopup(
    `<div class="text-xs space-y-1 text-slate-800">
      <div class="font-semibold text-sky-700">Estimated Flood / Hazard Extent</div>
      <div>Based on 90m Elevation + River Flow</div>
      <div>Elevation: ${gisContext.elevationM ?? 'N/A'} m ASL</div>
      <div>Flow Ratio: ${gisContext.hydrology.dischargeRatio ?? 'N/A'}x normal</div>
    </div>`
  );
  poly.addTo(group);
}

export function addPopulationRingLayer(
  group: L.LayerGroup,
  gisContext: VerifiedGISContext
): void {
  const popRing = L.circle([gisContext.center.lat, gisContext.center.lon], {
    radius: 1600,
    color: '#9333ea',
    weight: 1.5,
    dashArray: '4 6',
    fillColor: '#a855f7',
    fillOpacity: 0.08,
  });
  popRing.bindPopup(
    `<div class="text-xs space-y-1 max-w-[240px] text-slate-800">
      <div class="font-semibold text-purple-700">Settlement Exposure Perimeter (1.6 km)</div>
      <div>${escapeHtml(gisContext.populationDensityNote)}</div>
      <div>Emergency Hubs Mapped: ${gisContext.facilities.length}</div>
    </div>`
  );
  popRing.addTo(group);
}

export function addRoutesLayer(
  group: L.LayerGroup,
  routes: RouteResult[]
): void {
  for (const route of routes) {
    const latLngs = route.geometry.coordinates.map(
      ([lon, lat]) => [lat, lon] as [number, number]
    );
    const line = L.polyline(latLngs, {
      color: route.intersectsFlood ? '#d97706' : '#059669',
      weight: 4,
      opacity: 0.9,
      dashArray: route.intersectsFlood ? '8 6' : undefined,
    });
    line.bindPopup(
      `<div class="text-xs space-y-1 text-slate-800">
        <div class="font-semibold text-emerald-700">Emergency Access Route</div>
        <div>From: ${escapeHtml(route.origin.name ?? 'Staging Hub')}</div>
        <div>Distance: ${route.distanceKm} km &bull; ETA: ${route.etaMin} min</div>
        <div>Status: ${route.intersectsFlood ? 'Caution (Crosses Hazard Extent)' : 'Clear Road'}</div>
      </div>`
    );
    line.addTo(group);
  }
}

export function addFacilitiesLayer(
  group: L.LayerGroup,
  facilities: VerifiedGISContext['facilities']
): void {
  for (const fac of facilities) {
    const color = FACILITY_COLORS[fac.type] ?? '#64748b';
    const marker = L.circleMarker([fac.lat, fac.lon], {
      radius: 7,
      color: '#ffffff',
      weight: 2,
      fillColor: color,
      fillOpacity: 0.95,
    });
    marker.bindPopup(
      `<div class="text-xs space-y-1 text-slate-800">
        <div class="font-semibold text-slate-900">${escapeHtml(fac.name)}</div>
        <div class="uppercase tracking-wide text-[10px] font-semibold text-sky-700">${escapeHtml(fac.type.replace('_', ' '))}</div>
        <div>Distance: ${fac.distance_km} km</div>
        <div>Coords: ${fac.lat.toFixed(5)}, ${fac.lon.toFixed(5)}</div>
      </div>`
    );
    marker.addTo(group);
  }
}

export function addTriageZonesLayer(
  group: L.LayerGroup,
  priorityZones: PriorityZone[],
  dispatchOrders: DispatchOrder[]
): void {
  for (const zone of priorityZones) {
    const color =
      zone.priority_level === 'Critical'
        ? '#dc2626'
        : zone.priority_level === 'High'
          ? '#d97706'
          : '#0284c7';

    const ring = L.circle([zone.lat, zone.lon], {
      radius: 260,
      color,
      weight: 2,
      fillColor: color,
      fillOpacity: 0.16,
    });

    const matchingOrders = dispatchOrders.filter(
      (o) => o.target_zone_id === zone.zone_id
    );
    const assignedHtml =
      matchingOrders.length > 0
        ? `<div class="pt-1 border-t border-slate-200 font-semibold text-emerald-700">Assigned: ${escapeHtml(
            matchingOrders
              .map((o) => `${o.units_assigned}x ${o.unit_type}`)
              .join(', ')
          )}</div>`
        : '';

    ring.bindPopup(
      `<div class="text-xs space-y-1 max-w-[240px] text-slate-800">
        <div class="font-semibold text-amber-700">${escapeHtml(zone.zone_id)}: ${escapeHtml(zone.label)}</div>
        <div>Priority: <strong>${escapeHtml(zone.priority_level)}</strong> (${zone.composite_score}/100)</div>
        <div>${escapeHtml(zone.explainable_rationale)}</div>
        ${assignedHtml}
      </div>`
    );
    ring.addTo(group);
  }
}

export function addDetectionsLayer(
  group: L.LayerGroup,
  detections: DetectionRecord[]
): void {
  for (const det of detections) {
    const color = DETECTION_COLORS[det.object_class] ?? '#7c3aed';
    const marker = L.circleMarker([det.latitude, det.longitude], {
      radius: 6,
      color: '#ffffff',
      weight: 2,
      fillColor: color,
      fillOpacity: 0.95,
    });
    marker.bindPopup(
      `<div class="text-xs space-y-1 text-slate-800">
        <div class="font-semibold text-sky-700 uppercase">${escapeHtml(det.object_class)}</div>
        <div>Confidence: ${(det.confidence * 100).toFixed(0)}% &bull; Severity: ${escapeHtml(det.damage_severity)}</div>
        <div>GPS: ${det.latitude.toFixed(5)}, ${det.longitude.toFixed(5)}</div>
        <div>Accuracy: &plusmn;${det.positional_error_m.toFixed(1)} m</div>
      </div>`
    );
    marker.addTo(group);
  }
}

export function renderMapOverlays(
  group: L.LayerGroup,
  params: {
    gisContext: VerifiedGISContext;
    detections: DetectionRecord[];
    routes: RouteResult[];
    priorityZones: PriorityZone[];
    dispatchOrders: DispatchOrder[];
    layersVisible: LayerVisibilityState;
  }
): void {
  group.clearLayers();
  const { gisContext, detections, routes, priorityZones, dispatchOrders, layersVisible } =
    params;

  if (layersVisible.floodExtent) addFloodPolygonLayer(group, gisContext);
  if (layersVisible.populationExposure) addPopulationRingLayer(group, gisContext);
  if (layersVisible.routes) addRoutesLayer(group, routes);
  if (layersVisible.facilities) addFacilitiesLayer(group, gisContext.facilities);
  if (layersVisible.triageZones) addTriageZonesLayer(group, priorityZones, dispatchOrders);
  if (layersVisible.detections) addDetectionsLayer(group, detections);
}
