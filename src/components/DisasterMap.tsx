'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { Layers, Eye, Navigation, Crosshair } from 'lucide-react';
import {
  buildMapTileConfigs,
  escapeHtml,
  renderMapOverlays,
  type LayerVisibilityState,
  type MapBaseLayerId,
} from '@/lib/mapOverlayBuilders';
import type {
  DetectionRecord,
  DispatchOrder,
  PriorityZone,
  RouteResult,
  VerifiedGISContext,
} from '@/types/aegis';

export type { MapBaseLayerId };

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

/**
 * Interactive Leaflet GIS map displaying satellite imagery (Esri, OSM, NASA GIBS WMTS)
 * and layered vector overlays for flood extent, facilities, routes, triage zones, and detections.
 */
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
  const [layersVisible, setLayersVisible] = useState<LayerVisibilityState>({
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

  const layerUrls = useMemo(
    () => buildMapTileConfigs(gisContext.preDate, gisContext.postDate),
    [gisContext.preDate, gisContext.postDate]
  );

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
      return;
    }

    const cfg = layerUrls[baseLayer];
    baseLayerRef.current = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxNativeZoom: cfg.maxNativeZoom,
      maxZoom: 18,
      tileSize: 256,
    }).addTo(map);
  }, [baseLayer, compareEnabled, postOpacity, layerUrls]);

  // Render vector overlays (Flood polygon, Population ring, Routes, Facilities, Triage Zones, Detections)
  useEffect(() => {
    const group = overlayGroupRef.current;
    if (!group) return;
    renderMapOverlays(group, {
      gisContext,
      detections,
      routes,
      priorityZones,
      dispatchOrders,
      layersVisible,
    });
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
    <div className="overflow-hidden rounded-xl border border-slate-700/80 bg-slate-950">
      {/* Compact Unified Map Controls Bar */}
      <div className="border-b border-slate-800 bg-slate-900/95 px-3 py-2.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Layers className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
              Imagery:
            </span>
            {(
              [
                ['esri', 'Esri Satellite'],
                ['osm', 'Street Map'],
                ['gibs-pre', `Pre (${gisContext.preDate})`],
                ['gibs-post', `Post (${gisContext.postDate})`],
                ['gibs-flood', 'Flood Bands 7-2-1'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                disabled={compareEnabled}
                onClick={() => setBaseLayer(id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  !compareEnabled && baseLayer === id
                    ? 'bg-cyan-500 font-semibold text-slate-950'
                    : 'border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700 disabled:opacity-40'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-100">
              <input
                type="checkbox"
                checked={compareEnabled}
                onChange={(e) => setCompareEnabled(e.target.checked)}
                className="accent-cyan-400"
              />
              <span>Before / After Blend</span>
            </label>
            {compareEnabled && (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="gibs-opacity-slider"
                  className="text-xs text-slate-300 tabular-nums"
                >
                  {Math.round(postOpacity * 100)}%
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
                  className="w-24 accent-cyan-400"
                />
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            <Eye className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
            Layers:
          </span>
          {(
            [
              ['detections', `Detections (${detections.length})`],
              ['facilities', `Hubs (${gisContext.facilities.length})`],
              ['floodExtent', 'Flood Extent'],
              ['populationExposure', 'Population Ring'],
              ['triageZones', `Priority (${priorityZones.length})`],
              ['routes', `Routes (${routes.length})`],
            ] as const
          ).map(([key, label]) => (
            <label
              key={key}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-700/80 bg-slate-800/70 px-2 py-0.5 text-[11px] text-slate-200 hover:bg-slate-800"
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
            className="ml-auto inline-flex items-center gap-1 rounded-md border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/20"
            aria-label="Re-center map on active disaster coordinates"
          >
            <Crosshair className="h-3 w-3" aria-hidden="true" />
            Re-center
          </button>
        </div>
      </div>

      <div
        ref={containerRef}
        className="h-[520px] w-full"
        role="region"
        aria-label="Interactive Geospatial Disaster Map"
      />
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-slate-900/95 px-3 py-2 text-[11px] text-slate-300">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-red-500" /> Person
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" /> Vehicle
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-400" /> Building
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />{' '}
            Hospital / Clear Road
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-orange-500" /> Fire &amp;
            Rescue
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-cyan-400" />{' '}
            Flood / Hazard Zone
          </span>
        </div>
        <span className="inline-flex items-center gap-1 text-slate-400">
          <Navigation className="h-3 w-3 text-cyan-400" aria-hidden="true" />
          NASA GIBS • Esri • OpenStreetMap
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
  );
}
