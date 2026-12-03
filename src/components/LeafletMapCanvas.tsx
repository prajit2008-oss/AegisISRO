'use client';

import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Crosshair, Layers } from 'lucide-react';
import type {
  Coordinates,
  EmergencyHub,
  HubCategory,
  RouteLine,
} from '@/types/aegis';

interface LeafletMapCanvasProps {
  center: Coordinates;
  zoneName: string;
  hubs: EmergencyHub[];
  routes: RouteLine[];
  focusedHub: EmergencyHub | null;
  isVisible: boolean;
  onRelocateIncident: (coords: Coordinates) => void;
}

const HUB_COLORS: Record<HubCategory, string> = {
  hospital: '#059669',
  fire_station: '#ea580c',
  police: '#2563eb',
  shelter: '#9333ea',
};

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Interactive client-only Leaflet canvas displaying the active incident pin,
 * emergency hub markers, Haversine access routes, and click-anywhere relocation.
 */
export default function LeafletMapCanvas({
  center,
  zoneName,
  hubs,
  routes,
  focusedHub,
  isVisible,
  onRelocateIncident,
}: LeafletMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseTileRef = useRef<L.TileLayer | null>(null);
  const overlayRef = useRef<L.LayerGroup | null>(null);
  const relocateCbRef = useRef(onRelocateIncident);
  relocateCbRef.current = onRelocateIncident;

  const [baseStyle, setBaseStyle] = useState<'osm' | 'satellite'>('osm');
  const initialCenterRef = useRef<[number, number]>([center.lat, center.lon]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: initialCenterRef.current,
      zoom: 13,
      zoomControl: true,
    });
    const overlay = L.layerGroup().addTo(map);

    map.on('click', (ev: L.LeafletMouseEvent) => {
      relocateCbRef.current({
        lat: Number(ev.latlng.lat.toFixed(5)),
        lon: Number(ev.latlng.lng.toFixed(5)),
      });
    });

    mapRef.current = map;
    overlayRef.current = overlay;

    return () => {
      map.remove();
      mapRef.current = null;
      baseTileRef.current = null;
      overlayRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (baseTileRef.current) {
      map.removeLayer(baseTileRef.current);
      baseTileRef.current = null;
    }

    const tileCfg =
      baseStyle === 'satellite'
        ? {
            url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
            attribution: 'Esri World Imagery',
          }
        : {
            url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
            attribution: '&copy; OpenStreetMap contributors',
          };

    baseTileRef.current = L.tileLayer(tileCfg.url, {
      attribution: tileCfg.attribution,
      maxNativeZoom: 18,
      maxZoom: 18,
    }).addTo(map);
  }, [baseStyle]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setView([center.lat, center.lon], 13, { animate: true });
  }, [center.lat, center.lon]);

  useEffect(() => {
    const group = overlayRef.current;
    if (!group) return;
    group.clearLayers();

    // Draw road-factored route polylines
    for (const rt of routes) {
      const line = L.polyline(rt.coordinates, {
        color: '#0284c7',
        weight: 3,
        opacity: 0.78,
        dashArray: '6 5',
      });
      line.bindPopup(
        `<div class="text-xs space-y-0.5 text-slate-800">
          <div class="font-semibold text-sky-700">${escapeHtml(rt.hubName)}</div>
          <div>Est. Road: ${rt.roadKm} km &bull; ETA ${rt.etaMin} min</div>
        </div>`
      );
      line.addTo(group);
    }

    // Draw emergency hub markers
    for (const hub of hubs) {
      const marker = L.circleMarker([hub.lat, hub.lon], {
        radius: 7,
        color: '#ffffff',
        weight: 2,
        fillColor: HUB_COLORS[hub.category],
        fillOpacity: 0.95,
      });
      marker.bindPopup(
        `<div class="text-xs space-y-1 text-slate-800">
          <div class="font-semibold text-slate-900">${escapeHtml(hub.name)}</div>
          <div class="text-[10px] font-semibold uppercase tracking-wide text-sky-700">${escapeHtml(hub.category.replace('_', ' '))}</div>
          <div>Road Distance: ${hub.distanceKm} km &bull; ETA ${hub.etaMin} min</div>
        </div>`
      );
      marker.addTo(group);
    }

    // Draw active incident perimeter & center marker
    L.circle([center.lat, center.lon], {
      radius: 900,
      color: '#dc2626',
      weight: 1.5,
      dashArray: '4 4',
      fillColor: '#ef4444',
      fillOpacity: 0.1,
    }).addTo(group);

    const incidentPin = L.circleMarker([center.lat, center.lon], {
      radius: 9,
      color: '#ffffff',
      weight: 2.5,
      fillColor: '#dc2626',
      fillOpacity: 1,
    });
    incidentPin.bindPopup(
      `<div class="text-xs space-y-1 text-slate-800">
        <div class="font-bold text-red-700">Active Incident Location</div>
        <div class="font-medium">${escapeHtml(zoneName)}</div>
        <div class="font-mono text-[11px] text-slate-600">${center.lat.toFixed(5)}, ${center.lon.toFixed(5)}</div>
      </div>`
    );
    incidentPin.addTo(group);
  }, [center.lat, center.lon, hubs, routes, zoneName]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isVisible) return;
    const id = requestAnimationFrame(() => map.invalidateSize());
    return () => cancelAnimationFrame(id);
  }, [isVisible]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusedHub) return;
    map.invalidateSize();
    map.flyTo([focusedHub.lat, focusedHub.lon], 15, { duration: 0.6 });
    L.popup()
      .setLatLng([focusedHub.lat, focusedHub.lon])
      .setContent(
        `<div class="text-xs space-y-0.5 text-slate-800">
          <div class="font-semibold text-slate-900">${escapeHtml(focusedHub.name)}</div>
          <div>${focusedHub.distanceKm} km &bull; ETA ${focusedHub.etaMin} min</div>
        </div>`
      )
      .openOn(map);
  }, [focusedHub]);

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-sky-600" aria-hidden="true" />
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setBaseStyle('osm')}
              className={`rounded-md px-2.5 py-1 font-semibold transition ${
                baseStyle === 'osm'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Street Map
            </button>
            <button
              type="button"
              onClick={() => setBaseStyle('satellite')}
              className={`rounded-md px-2.5 py-1 font-semibold transition ${
                baseStyle === 'satellite'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Satellite View
            </button>
          </div>
          <span className="hidden text-xs text-slate-500 sm:inline">
            Click anywhere on the map to relocate the incident pin
          </span>
        </div>

        <button
          type="button"
          onClick={() => mapRef.current?.flyTo([center.lat, center.lon], 13)}
          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
        >
          <Crosshair className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
          Re-center
        </button>
      </div>

      <div
        ref={containerRef}
        className="h-[520px] w-full cursor-crosshair"
        role="region"
        aria-label="Interactive Incident Map"
      />

      <div className="flex flex-wrap items-center gap-4 border-t border-slate-200 bg-slate-50 px-3.5 py-2 text-[11px] font-medium text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-red-600" /> Incident Pin
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" /> Hospital
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-orange-600" /> Fire Station
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-blue-600" /> Police
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-purple-600" /> Shelter
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-sky-600" /> Access Route
        </span>
      </div>
    </div>
  );
}
