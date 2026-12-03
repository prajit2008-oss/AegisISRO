'use client';

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type {
  Coordinates,
  EmergencyHub,
  HubCategory,
  RouteLine,
} from '@/lib/types';

interface LeafletInnerMapProps {
  center: Coordinates;
  hubs: EmergencyHub[];
  routes: RouteLine[];
  impactRadiusM: number;
  basemap: 'street' | 'satellite';
  selectedHubId: string | null;
  onRelocatePin: (coords: Coordinates) => void;
}

const HUB_COLORS: Record<HubCategory, string> = {
  hospital: '#e11d48',
  fire_station: '#d97706',
  police: '#4f46e5',
  shelter: '#059669',
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default function LeafletInnerMap({
  center,
  hubs,
  routes,
  impactRadiusM,
  basemap,
  selectedHubId,
  onRelocatePin,
}: LeafletInnerMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileRef = useRef<L.TileLayer | null>(null);
  const overlayRef = useRef<L.LayerGroup | null>(null);
  const markerByIdRef = useRef<Map<string, L.CircleMarker>>(new Map());
  const relocateCbRef = useRef(onRelocatePin);
  const initialCenterRef = useRef(center);

  relocateCbRef.current = onRelocatePin;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [initialCenterRef.current.lat, initialCenterRef.current.lon],
      zoom: 13,
      zoomControl: true,
    });

    const overlay = L.layerGroup().addTo(map);
    map.on('click', (e: L.LeafletMouseEvent) => {
      relocateCbRef.current({
        lat: Number(e.latlng.lat.toFixed(5)),
        lon: Number(e.latlng.lng.toFixed(5)),
      });
    });

    mapRef.current = map;
    overlayRef.current = overlay;

    return () => {
      map.remove();
      mapRef.current = null;
      tileRef.current = null;
      overlayRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileRef.current) {
      map.removeLayer(tileRef.current);
    }

    const url =
      basemap === 'satellite'
        ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
        : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
    const attribution =
      basemap === 'satellite'
        ? 'Tiles &copy; Esri'
        : '&copy; OpenStreetMap contributors';

    const nextTile = L.tileLayer(url, { attribution, maxZoom: 18 }).addTo(map);
    tileRef.current = nextTile;
  }, [basemap]);

  useEffect(() => {
    const map = mapRef.current;
    const overlay = overlayRef.current;
    if (!map || !overlay) return;

    overlay.clearLayers();
    markerByIdRef.current.clear();

    // Impact ring
    L.circle([center.lat, center.lon], {
      radius: impactRadiusM,
      color: '#0284c7',
      weight: 2,
      fillColor: '#0284c7',
      fillOpacity: 0.12,
    }).addTo(overlay);

    // Incident pin
    L.circleMarker([center.lat, center.lon], {
      radius: 9,
      color: '#ffffff',
      weight: 3,
      fillColor: '#0284c7',
      fillOpacity: 1,
    })
      .bindPopup(
        `<strong>Incident Pin</strong><br/>${center.lat.toFixed(4)}°N, ${center.lon.toFixed(4)}°E`
      )
      .addTo(overlay);

    // OSRM Live Roads (solid blue) vs Corridor Fallback (dashed slate-blue)
    for (const route of routes) {
      const isOsrm = route.routingSource === 'OSRM Live Road Network';
      L.polyline(route.coordinates, {
        color: isOsrm ? '#0284c7' : '#64748b',
        weight: isOsrm ? 3.5 : 2.2,
        dashArray: isOsrm ? undefined : '6 6',
        opacity: isOsrm ? 0.9 : 0.75,
      })
        .bindPopup(
          `<div style="font-size:12px;">
            <strong>${escapeHtml(route.hubName)}</strong><br/>
            <span>${route.roadKm.toFixed(1)} km · ~${route.etaMin} min (${escapeHtml(route.routingSource)})</span>
          </div>`
        )
        .addTo(overlay);
    }

    // Emergency hubs
    for (const hub of hubs) {
      const color = HUB_COLORS[hub.category] ?? '#334155';
      const safeName = escapeHtml(hub.name);
      const safeCat = escapeHtml(hub.category.replace('_', ' '));
      const elevInfo =
        typeof hub.elevationDeltaM === 'number'
          ? `<br/>DEM Elevation: ${hub.elevationM}m (${hub.elevationDeltaM >= 0 ? '+' : ''}${hub.elevationDeltaM}m vs pin)`
          : '';
      const phoneInfo = hub.phone ? `<br/>Phone: ${escapeHtml(hub.phone)}` : '';

      const marker = L.circleMarker([hub.lat, hub.lon], {
        radius: hub.id === selectedHubId ? 10 : 7,
        color: '#ffffff',
        weight: hub.id === selectedHubId ? 3 : 2,
        fillColor: color,
        fillOpacity: 0.95,
      })
        .bindPopup(
          `<div style="font-size:12px;">
            <strong>${safeName}</strong><br/>
            <span>${safeCat.toUpperCase()} · ${hub.distanceKm.toFixed(1)} km (~${hub.etaMin} min)</span>
            ${elevInfo}${phoneInfo}
          </div>`
        )
        .addTo(overlay);

      markerByIdRef.current.set(hub.id, marker);
    }

    map.setView([center.lat, center.lon], map.getZoom(), { animate: true });
  }, [center, hubs, routes, impactRadiusM, selectedHubId]);

  useEffect(() => {
    if (!selectedHubId) return;
    const marker = markerByIdRef.current.get(selectedHubId);
    if (marker) {
      marker.openPopup();
    }
  }, [selectedHubId]);

  return (
    <div
      ref={containerRef}
      className="h-[460px] w-full bg-slate-100"
      aria-label="Interactive Geospatial Situation Map"
    />
  );
}
