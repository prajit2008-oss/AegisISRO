'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { Layers, Eye, Navigation, Crosshair } from 'lucide-react';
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

export interface MapFocusTarget {
  lat: number;
  lon: number;
  label?: string;
  zoom?: number;
  nonce: number;
}

interface DisasterMapProps {
  gisContext: VerifiedGISContext;
  detections: DetectionRecord[];
  routes: RouteResult[];
  priorityZones: PriorityZone[];
  dispatchOrders: DispatchOrder[];
  focusTarget: MapFocusTarget | null;
  isVisible?: boolean;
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

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default function DisasterMap({
  gisContext,
  detections,
  routes,
  priorityZones,
  dispatchOrders,
  focusTarget,
  isVisible = true,
}: DisasterMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerRef = useRef<L.TileLayer | null>(null);
  const compareOverlayRef = useRef<L.TileLayer | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);

  const [baseLayer, setBaseLayer] = useState<MapBaseLayerId>('esri');
  const [compareEnabled, setCompareEnabled] = useState<boolean>(false);
  const [postOpacity, setPostOpacity] = useState<number>(0.75);
  const [layersVisible, setLayersVisible] = useState({
    detections: true,
    facilities: true,
    floodExtent: true,
    populationExposure: true,
    triageZones: true,
    routes: true,
  });
  const initialCenterRef = useRef<[number, number]>([
    gisContext.center.lat,
    gisContext.center.lon,
  ]);

  const layerUrls = useMemo(() => {
    const pre = gisContext.preDate;
    const post = gisContext.postDate;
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
        url: `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_CorrectedReflectance_TrueColor/default/${pre}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`,
        attribution: `NASA GIBS MODIS Terra (${pre})`,
        maxNativeZoom: 9,
      },
      'gibs-post': {
        url: `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_CorrectedReflectance_TrueColor/default/${post}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`,
        attribution: `NASA GIBS MODIS Terra (${post})`,
        maxNativeZoom: 9,
      },
      'gibs-flood': {
        url: `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_CorrectedReflectance_Bands721/default/${post}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`,
        attribution: `NASA GIBS Bands 7-2-1 Flood Reflectance (${post})`,
        maxNativeZoom: 9,
      },
    };
  }, [gisContext.preDate, gisContext.postDate]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: initialCenterRef.current,
      zoom: 13,
      zoomControl: true,
    });

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    overlayGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      baseLayerRef.current = null;
      compareOverlayRef.current = null;
      overlayGroupRef.current = null;
    };
  }, []);

  // Re-center when scenario center changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setView([gisContext.center.lat, gisContext.center.lon], 13, {
      animate: true,
    });
  }, [gisContext.scenarioId, gisContext.center.lat, gisContext.center.lon]);

  // Update base tile layer + optional NASA GIBS before/after opacity blend
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (baseLayerRef.current) {
      map.removeLayer(baseLayerRef.current);
      baseLayerRef.current = null;
    }
    if (compareOverlayRef.current) {
      map.removeLayer(compareOverlayRef.current);
      compareOverlayRef.current = null;
    }

    if (compareEnabled) {
      // Base: NASA GIBS Pre-Disaster; Overlay: NASA GIBS Post-Disaster with adjustable opacity
      const preCfg = layerUrls['gibs-pre'];
      const postCfg = layerUrls['gibs-post'];

      baseLayerRef.current = L.tileLayer(preCfg.url, {
        attribution: preCfg.attribution,
        maxNativeZoom: 9,
        maxZoom: 18,
        tileSize: 256,
      }).addTo(map);

      compareOverlayRef.current = L.tileLayer(postCfg.url, {
        attribution: postCfg.attribution,
        maxNativeZoom: 9,
        maxZoom: 18,
        tileSize: 256,
        opacity: postOpacity,
      }).addTo(map);
    } else {
      const cfg = layerUrls[baseLayer];
      baseLayerRef.current = L.tileLayer(cfg.url, {
        attribution: cfg.attribution,
        maxNativeZoom: cfg.maxNativeZoom,
        maxZoom: 18,
        tileSize: 256,
      }).addTo(map);
    }
  }, [baseLayer, compareEnabled, postOpacity, layerUrls]);

  // Render overlays (Flood polygon, OSM facilities, Routes, Triage Zones, Detections)
  useEffect(() => {
    const group = overlayGroupRef.current;
    if (!group) return;
    group.clearLayers();

    if (layersVisible.floodExtent && gisContext.floodPolygon) {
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

    if (layersVisible.populationExposure) {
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

    if (layersVisible.routes) {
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

    if (layersVisible.facilities) {
      for (const fac of gisContext.facilities) {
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

    if (layersVisible.triageZones) {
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
        ring.bindPopup(
          `<div class="text-xs space-y-1 max-w-[240px]">
            <div class="font-semibold text-amber-300">${escapeHtml(zone.zone_id)}: ${escapeHtml(zone.label)}</div>
            <div>Priority: <strong>${escapeHtml(zone.priority_level)}</strong> (${zone.composite_score}/100)</div>
            <div>${escapeHtml(zone.explainable_rationale)}</div>
            ${
              matchingOrders.length > 0
                ? `<div class="pt-1 border-t border-slate-700 text-emerald-300">Assigned: ${escapeHtml(
                    matchingOrders
                      .map((o) => `${o.units_assigned}x ${o.unit_type}`)
                      .join(', ')
                  )}</div>`
                : ''
            }
          </div>`
        );
        ring.addTo(group);
      }
    }

    if (layersVisible.detections) {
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
  }, [
    gisContext,
    detections,
    routes,
    priorityZones,
    dispatchOrders,
    layersVisible,
  ]);

  // Refresh Leaflet tile layout whenever the Command Map tab becomes visible
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isVisible) return;
    const id = requestAnimationFrame(() => {
      map.invalidateSize();
    });
    return () => cancelAnimationFrame(id);
  }, [isVisible]);

  // Bi-directional flyTo sync when user clicks a table row or dispatch order
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusTarget) return;
    map.invalidateSize();
    map.flyTo([focusTarget.lat, focusTarget.lon], focusTarget.zoom ?? 16, {
      duration: 0.75,
    });
    if (focusTarget.label) {
      L.popup()
        .setLatLng([focusTarget.lat, focusTarget.lon])
        .setContent(
          `<div class="text-xs font-semibold text-cyan-200">${escapeHtml(
            focusTarget.label
          )}</div><div class="text-[11px] text-slate-300">${focusTarget.lat.toFixed(
            6
          )}, ${focusTarget.lon.toFixed(6)}</div>`
        )
        .openOn(map);
    }
  }, [focusTarget]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-700 bg-slate-900/90 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <Layers className="h-4 w-4 text-cyan-400" aria-hidden="true" />
            Imagery Layer:
          </span>
          {(
            [
              ['esri', 'Esri High-Res'],
              ['osm', 'OSM Streets'],
              ['gibs-pre', `NASA Pre (${gisContext.preDate})`],
              ['gibs-post', `NASA Post (${gisContext.postDate})`],
              ['gibs-flood', 'NASA Flood/Moisture 7-2-1'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              disabled={compareEnabled}
              onClick={() => setBaseLayer(id)}
              className={`rounded px-2.5 py-1.5 text-xs font-medium transition ${
                !compareEnabled && baseLayer === id
                  ? 'bg-cyan-500 text-slate-950 font-semibold'
                  : 'border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700 disabled:opacity-40'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-100">
            <input
              type="checkbox"
              checked={compareEnabled}
              onChange={(e) => setCompareEnabled(e.target.checked)}
              className="accent-cyan-400"
            />
            <span>Before / After NASA GIBS Blend</span>
          </label>
          {compareEnabled && (
            <div className="flex items-center gap-2">
              <label
                htmlFor="gibs-opacity-slider"
                className="text-xs text-slate-300"
              >
                Post Opacity: {Math.round(postOpacity * 100)}%
              </label>
              <input
                id="gibs-opacity-slider"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={postOpacity}
                aria-valuetext={`${Math.round(postOpacity * 100)} percent post-disaster imagery opacity`}
                onChange={(e) => setPostOpacity(Number(e.target.value))}
                className="w-28 accent-cyan-400"
              />
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/70 px-3 py-2 text-xs">
        <span className="inline-flex items-center gap-1 font-semibold text-slate-300 mr-1">
          <Eye className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
          Overlays:
        </span>
        {(
          [
            ['detections', `Detections (${detections.length})`],
            ['facilities', `OSM Facilities (${gisContext.facilities.length})`],
            ['floodExtent', 'SAR/DEM Flood Extent'],
            ['populationExposure', 'Population Exposure'],
            ['triageZones', `Priority Zones (${priorityZones.length})`],
            ['routes', `OSRM Routes (${routes.length})`],
          ] as const
        ).map(([key, label]) => (
          <label
            key={key}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-slate-700 bg-slate-800/80 px-2 py-1 text-slate-200"
          >
            <input
              type="checkbox"
              checked={layersVisible[key]}
              onChange={(e) =>
                setLayersVisible((prev) => ({
                  ...prev,
                  [key]: e.target.checked,
                }))
              }
              className="accent-cyan-400"
            />
            <span>{label}</span>
          </label>
        ))}

        <button
          type="button"
          onClick={() =>
            mapRef.current?.flyTo(
              [gisContext.center.lat, gisContext.center.lon],
              13
            )
          }
          className="ml-auto inline-flex items-center gap-1 rounded border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-cyan-300 hover:bg-cyan-500/20"
          aria-label="Re-center map on active disaster coordinates"
        >
          <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
          Re-center
        </button>
      </div>

      <div className="relative overflow-hidden rounded-xl border border-slate-700 bg-slate-950">
        <div
          ref={containerRef}
          className="h-[480px] w-full"
          role="region"
          aria-label="Interactive Geospatial Disaster Map"
        />
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-slate-900/95 px-3 py-2 text-[11px] text-slate-300">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-red-500" /> Person
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Vehicle
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-sky-400" /> Building
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />{' '}
              Hospital / Clear Route
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-orange-500" /> Fire /
              Rescue
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-cyan-400" />{' '}
              Modeled SAR/DEM Extent
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-slate-300">
            <Navigation className="h-3 w-3 text-cyan-400" aria-hidden="true" />
            NASA GIBS Zoom-Safe Upscaling Active (Native L9 → L18)
          </span>
        </div>
        <div className="visually-hidden">
          Map contains {detections.length} georeferenced detections,{' '}
          {gisContext.facilities.length} OpenStreetMap critical facilities,{' '}
          {priorityZones.length} priority triage zones, and {routes.length}{' '}
          access routes centered at {gisContext.center.lat.toFixed(4)} N,{' '}
          {gisContext.center.lon.toFixed(4)} E.
        </div>
      </div>
    </div>
  );
}
