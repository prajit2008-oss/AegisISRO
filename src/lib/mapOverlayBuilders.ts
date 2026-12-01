import L from 'leaflet';
import type {
  DetectionRecord,
  DispatchOrder,
  PriorityZone,
  RouteResult,
  VerifiedGISContext,
} from '@/types/aegis';

/** Selectable base imagery layer IDs in the interactive GIS command map. */
export type MapBaseLayerId =
  | 'esri'
  | 'osm'
  | 'gibs-pre'
  | 'gibs-post'
  | 'gibs-flood';

/** Toggle state for map vector overlays. */
export interface LayerVisibilityState {
  detections: boolean;
  facilities: boolean;
  floodExtent: boolean;
  populationExposure: boolean;
  triageZones: boolean;
  routes: boolean;
}

/** Tile provider metadata for base and satellite imagery layers. */
export interface MapTileConfig {
  url: string;
  attribution: string;
  maxNativeZoom: number;
}

const DETECTION_COLORS: Record<DetectionRecord['object_class'], string> = {
  person: '#ef4444',
  vehicle: '#f59e0b',
  building: '#38bdf8',
  boat: '#22d3ee',
  other: '#a78bfa',
};

const FACILITY_COLORS: Record<string, string> = {
  hospital: '#10b981',
  clinic: '#34d399',
  fire_station: '#f97316',
  police: '#60a5fa',
  shelter: '#c084fc',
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

/** Adds the modeled DEM + GloFAS flood inundation polygon layer to a Leaflet group. */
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
    color: '#22d3ee',
    weight: 2,
    dashArray: '6 4',
    fillColor: '#0284c7',
    fillOpacity: 0.22,
  });
  poly.bindPopup(
    `<div class="text-xs space-y-1">
      <div class="font-semibold text-cyan-300">Modeled SAR / DEM Flood Extent</div>
      <div>Grounded in Open-Meteo 90m DEM + GloFAS v4</div>
      <div>Elevation: ${gisContext.elevationM ?? 'N/A'} m ASL</div>
      <div>Discharge Ratio: ${gisContext.hydrology.dischargeRatio ?? 'N/A'}x</div>
    </div>`
  );
  poly.addTo(group);
}

/** Adds a 1.6 km population & settlement exposure perimeter ring to a Leaflet group. */
export function addPopulationRingLayer(
  group: L.LayerGroup,
  gisContext: VerifiedGISContext
): void {
  const popRing = L.circle([gisContext.center.lat, gisContext.center.lon], {
    radius: 1600,
    color: '#c084fc',
    weight: 1.5,
    dashArray: '4 6',
    fillColor: '#a855f7',
    fillOpacity: 0.08,
  });
  popRing.bindPopup(
    `<div class="text-xs space-y-1 max-w-[240px]">
      <div class="font-semibold text-purple-300">Population &amp; Settlement Exposure Perimeter</div>
      <div>${escapeHtml(gisContext.populationDensityNote)}</div>
      <div>Verified OSM Facilities in Sector: ${gisContext.facilities.length}</div>
    </div>`
  );
  popRing.addTo(group);
}

/** Adds OSRM / geodesic dispatch access polylines and intersection popups. */
export function addRoutesLayer(
  group: L.LayerGroup,
  routes: RouteResult[]
): void {
  for (const route of routes) {
    const latLngs = route.geometry.coordinates.map(
      ([lon, lat]) => [lat, lon] as [number, number]
    );
    const line = L.polyline(latLngs, {
      color: route.intersectsFlood ? '#f59e0b' : '#10b981',
      weight: 4,
      opacity: 0.9,
      dashArray: route.intersectsFlood ? '8 6' : undefined,
    });
    line.bindPopup(
      `<div class="text-xs space-y-1">
        <div class="font-semibold text-emerald-300">Dispatch Access Route</div>
        <div>From: ${escapeHtml(route.origin.name ?? 'Staging Hub')}</div>
        <div>Distance: ${route.distanceKm} km &bull; ETA: ${route.etaMin} min</div>
        <div>Hazard Intersection: ${route.intersectsFlood ? 'CAUTION (Intersects Extent)' : 'Clear'}</div>
        <div class="text-slate-400">Source: ${escapeHtml(route.provider)}</div>
      </div>`
    );
    line.addTo(group);
  }
}

/** Adds OpenStreetMap critical infrastructure markers (hospitals, fire stations, shelters). */
export function addFacilitiesLayer(
  group: L.LayerGroup,
  facilities: VerifiedGISContext['facilities']
): void {
  for (const fac of facilities) {
    const color = FACILITY_COLORS[fac.type] ?? '#94a3b8';
    const marker = L.circleMarker([fac.lat, fac.lon], {
      radius: 7,
      color: '#0b1120',
      weight: 2,
      fillColor: color,
      fillOpacity: 0.95,
    });
    marker.bindPopup(
      `<div class="text-xs space-y-1">
        <div class="font-semibold text-slate-100">${escapeHtml(fac.name)}</div>
        <div class="uppercase tracking-wide text-[10px] text-cyan-300">${escapeHtml(fac.type.replace('_', ' '))}</div>
        <div>Distance from center: ${fac.distance_km} km</div>
        <div>Coords: ${fac.lat.toFixed(5)}, ${fac.lon.toFixed(5)}</div>
        <div class="text-slate-400">Source: ${escapeHtml(fac.source)}</div>
      </div>`
    );
    marker.addTo(group);
  }
}

/** Adds priority triage zone rings linked with assigned micro-agent dispatch orders. */
export function addTriageZonesLayer(
  group: L.LayerGroup,
  priorityZones: PriorityZone[],
  dispatchOrders: DispatchOrder[]
): void {
  for (const zone of priorityZones) {
    const color =
      zone.priority_level === 'Critical'
        ? '#ef4444'
        : zone.priority_level === 'High'
          ? '#f59e0b'
          : '#38bdf8';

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
        ? `<div class="pt-1 border-t border-slate-700 text-emerald-300">Assigned: ${escapeHtml(
            matchingOrders
              .map((o) => `${o.units_assigned}x ${o.unit_type}`)
              .join(', ')
          )}</div>`
        : '';

    ring.bindPopup(
      `<div class="text-xs space-y-1 max-w-[240px]">
        <div class="font-semibold text-amber-300">${escapeHtml(zone.zone_id)}: ${escapeHtml(zone.label)}</div>
        <div>Priority: <strong>${escapeHtml(zone.priority_level)}</strong> (${zone.composite_score}/100)</div>
        <div>${escapeHtml(zone.explainable_rationale)}</div>
        ${assignedHtml}
      </div>`
    );
    ring.addTo(group);
  }
}

/** Adds georeferenced UAV detection circle markers with bounding box and MPE telemetry. */
export function addDetectionsLayer(
  group: L.LayerGroup,
  detections: DetectionRecord[]
): void {
  for (const det of detections) {
    const color = DETECTION_COLORS[det.object_class] ?? '#a78bfa';
    const marker = L.circleMarker([det.latitude, det.longitude], {
      radius: 6,
      color: '#ffffff',
      weight: 1.5,
      fillColor: color,
      fillOpacity: 0.95,
    });
    marker.bindPopup(
      `<div class="text-xs space-y-1">
        <div class="font-semibold text-cyan-200 uppercase">${escapeHtml(det.object_class)} (${escapeHtml(det.raw_label)})</div>
        <div>Confidence: ${(det.confidence * 100).toFixed(1)}% &bull; Severity: ${escapeHtml(det.damage_severity)}</div>
        <div>BBox px: [${det.bbox_px.map((n) => Math.round(n)).join(', ')}]</div>
        <div>WGS84: ${det.latitude.toFixed(6)}, ${det.longitude.toFixed(6)}</div>
        <div>Est. Positional Error: ${det.positional_error_m.toFixed(2)} m</div>
        <div class="text-slate-400">Time: ${escapeHtml(det.timestamp)}</div>
      </div>`
    );
    marker.addTo(group);
  }
}

/** Clears and re-renders enabled vector overlays on the Leaflet overlay group. */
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
