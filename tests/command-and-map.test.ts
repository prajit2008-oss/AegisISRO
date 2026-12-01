import { describe, expect, it, vi } from 'vitest';

vi.mock('leaflet', () => {
  const makeLayer = () => ({
    bindPopup: vi.fn(),
    addTo: vi.fn(),
  });
  return {
    default: {
      polygon: vi.fn(() => makeLayer()),
      circle: vi.fn(() => makeLayer()),
      polyline: vi.fn(() => makeLayer()),
      circleMarker: vi.fn(() => makeLayer()),
    },
  };
});

import L from 'leaflet';
import {
  createFallbackTelemetry,
  createInitialDetections,
  createInitialGisContext,
  summarizeEngineState,
} from '@/lib/commandDefaults';
import {
  buildMapTileConfigs,
  escapeHtml,
  renderMapOverlays,
} from '@/lib/mapOverlayBuilders';
import { SCENARIO_PRESETS } from '@/lib/presets';
import type {
  EmergencyResponsePlan,
  MicroAgentStepResult,
  PipelineExecutionResult,
} from '@/types/aegis';

describe('Command Center Defaults & Engine Summary Helpers', () => {
  it('builds distinct SSR initial contexts for Chennai Flood and Wayanad Landslide presets', () => {
    const chennai = createInitialGisContext(0);
    const wayanad = createInitialGisContext(1);

    expect(chennai.scenarioId).toBe(SCENARIO_PRESETS[0]!.id);
    expect(chennai.elevationM).toBe(6.4);
    expect(chennai.floodPolygon).not.toBeNull();
    expect(chennai.facilities.length).toBeGreaterThan(0);

    expect(wayanad.scenarioId).toBe(SCENARIO_PRESETS[1]!.id);
    expect(wayanad.elevationM).toBe(820);
  });

  it('georeferences initial detection boxes into WGS-84 coordinates near UAV position', () => {
    const telemetry = SCENARIO_PRESETS[0]!.defaultUavTelemetry;
    const records = createInitialDetections(telemetry);

    expect(records).toHaveLength(4);
    for (const rec of records) {
      expect(Math.abs(rec.latitude - telemetry.lat)).toBeLessThan(0.05);
      expect(Math.abs(rec.longitude - telemetry.lon)).toBeLessThan(0.05);
      expect(rec.positional_error_m).toBeGreaterThan(0);
    }
  });

  it('creates fallback UAV telemetry unless an explicit override is given', () => {
    const generated = createFallbackTelemetry(11.49, 76.16);
    expect(generated.lat).toBe(11.49);
    expect(generated.lon).toBe(76.16);
    expect(generated.altAGL).toBe(80);

    const override = SCENARIO_PRESETS[0]!.defaultUavTelemetry;
    expect(createFallbackTelemetry(0, 0, override)).toBe(override);
  });

  it('summarizes header engine badge across health and pipeline outcomes', () => {
    const noKey = summarizeEngineState(null, {
      geminiConfigured: false,
      backupKeysCount: 0,
      microModel: 'gemini-3.5-flash-lite',
      orchestratorModel: 'gemini-3.8-flash',
    });
    expect(noKey.isGemini).toBe(false);
    expect(noKey.label).toContain('Deterministic Spatial Fallback Ready');

    const ready = summarizeEngineState(null, {
      geminiConfigured: true,
      backupKeysCount: 1,
      microModel: 'gemini-3.5-flash-lite',
      orchestratorModel: 'gemini-3.8-flash',
    });
    expect(ready.isGemini).toBe(true);
    expect(ready.label).toContain('Live Google Gemini Ready');

    const baseDispatch: MicroAgentStepResult<EmergencyResponsePlan> = {
      agent: 'dispatch',
      status: 'completed',
      engine: 'Live Google Gemini',
      modelUsed: 'gemini-3.8-flash',
      latencyMs: 420,
      cached: false,
      inputSummary: {},
      output: {
        mission_commander_brief: 'Deploy units',
        deployment_orders: [],
        unmet_resource_gaps: [],
        isro_satellite_tasking_recommendation: 'RISAT-2B tasking',
      },
      timestamp: '2026-01-01T00:00:00Z',
    };
    const mockPipeline = {
      dispatch: baseDispatch,
    } as unknown as PipelineExecutionResult;

    const liveRes = summarizeEngineState(mockPipeline, null);
    expect(liveRes.isGemini).toBe(true);
    expect(liveRes.label).toContain('gemini-3.8-flash • 420ms');

    const fbPipeline = {
      dispatch: {
        ...baseDispatch,
        engine: 'Deterministic Spatial Fallback',
        fallbackReason: 'Quota exhausted',
      },
    } as unknown as PipelineExecutionResult;
    const fbRes = summarizeEngineState(fbPipeline, null);
    expect(fbRes.isGemini).toBe(false);
    expect(fbRes.label).toContain('Quota exhausted');
  });
});

describe('Map Overlay Builders & XSS-Safe Popups', () => {
  it('escapes HTML special characters against popup script injection', () => {
    expect(escapeHtml('<script>alert("xss"&\'1\')</script>')).toBe(
      '&lt;script&gt;alert(&quot;xss&quot;&amp;&#39;1&#39;)&lt;/script&gt;'
    );
  });

  it('configures NASA GIBS MODIS layers with maxNativeZoom=9 and Esri/OSM with 18', () => {
    const tiles = buildMapTileConfigs('2024-07-20', '2024-08-03');
    expect(tiles.esri.maxNativeZoom).toBe(18);
    expect(tiles.osm.maxNativeZoom).toBe(18);
    expect(tiles['gibs-pre'].maxNativeZoom).toBe(9);
    expect(tiles['gibs-post'].maxNativeZoom).toBe(9);
    expect(tiles['gibs-flood'].maxNativeZoom).toBe(9);
    expect(tiles['gibs-flood'].url).toContain('2024-08-03');
  });

  it('clears previous overlays, skips hidden layers, and escapes facility labels', () => {
    const clearLayers = vi.fn();
    const fakeGroup = { clearLayers } as unknown as L.LayerGroup;
    const ctx = createInitialGisContext(0);
    ctx.facilities = [
      {
        id: 'fac-xss',
        name: '<img src=x onerror=alert(1)>',
        type: 'hospital',
        lat: 13.0,
        lon: 80.2,
        distance_km: 1.2,
        source: 'OSM',
      },
    ];

    renderMapOverlays(fakeGroup, {
      gisContext: ctx,
      detections: [],
      routes: [],
      priorityZones: [],
      dispatchOrders: [],
      layersVisible: {
        detections: false,
        facilities: true,
        floodExtent: false,
        populationExposure: false,
        triageZones: false,
        routes: false,
      },
    });

    expect(clearLayers).toHaveBeenCalledTimes(1);
    const circleMarkerMock = vi.mocked(L.circleMarker);
    expect(circleMarkerMock).toHaveBeenCalledTimes(1);
    const createdMarker = circleMarkerMock.mock.results[0]!.value as {
      bindPopup: ReturnType<typeof vi.fn>;
    };
    const popupHtml = createdMarker.bindPopup.mock.calls[0]![0] as string;
    expect(popupHtml).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(popupHtml).not.toContain('<img src=x');
  });
});
