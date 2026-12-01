'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import AccuracyLabPanel from '@/components/AccuracyLabPanel';
import AgentStudioPanel from '@/components/AgentStudioPanel';
import CommandHeader, {
  type WorkspaceTab,
} from '@/components/command/CommandHeader';
import FacilityRouteSidebar from '@/components/command/FacilityRouteSidebar';
import TelemetrySummaryGrid from '@/components/command/TelemetrySummaryGrid';
import type { MapFocusTarget } from '@/components/DisasterMap';
import EdgeVisionPanel from '@/components/EdgeVisionPanel';
import {
  DEFAULT_CAMERA_INTRINSICS,
  georeferenceBbox,
} from '@/lib/georeferencing';
import {
  DEFAULT_RESOURCE_INVENTORY,
  SCENARIO_PRESETS,
} from '@/lib/presets';
import {
  buildGeodesicRouteFallback,
  buildModeledFloodPolygon,
} from '@/lib/spatialAnalysis';
import { getVerifiedSnapshotFacilities } from '@/lib/verifiedSnapshots';
import type {
  AgentName,
  DamageAgentOutput,
  DetectionRecord,
  EmergencyResponsePlan,
  LiveDisasterEvent,
  MicroAgentStepResult,
  PipelineExecutionResult,
  ResourceInventory,
  RouteResult,
  SpatialAgentOutput,
  TriageAgentOutput,
  UAVTelemetry,
  VerifiedGISContext,
  VisionAgentOutput,
} from '@/types/aegis';

const DisasterMap = dynamic(() => import('@/components/DisasterMap'), {
  ssr: false,
  loading: () => (
    <div className="flex h-[480px] items-center justify-center rounded-xl border border-slate-700 bg-slate-950 text-xs text-slate-300">
      Loading Interactive GIS Map &amp; NASA GIBS Satellite Layers...
    </div>
  ),
});

function createInitialGisContext(presetIndex = 0): VerifiedGISContext {
  const preset = SCENARIO_PRESETS[presetIndex] ?? SCENARIO_PRESETS[0]!;
  const snapshotFacilities =
    getVerifiedSnapshotFacilities(preset.center.lat, preset.center.lon) ?? [];
  return {
    scenarioId: preset.id,
    name: preset.name,
    hazardType: preset.hazardType,
    center: preset.center,
    preDate: preset.preDate,
    postDate: preset.postDate,
    elevationM: preset.id.includes('wayanad') ? 820 : 6.4,
    elevationSource: 'Loading Open-Meteo 90m DEM...',
    hydrology: {
      currentDischargeM3s: null,
      meanDischargeM3s: null,
      maxDischargeM3s: null,
      dischargeRatio: null,
      source: 'Loading Open-Meteo GloFAS v4...',
    },
    weather: {
      temperatureC: null,
      currentPrecipitationMm: null,
      windSpeedKmh: null,
      sevenDayRainMm: null,
      source: 'Loading Open-Meteo Weather...',
    },
    facilities: snapshotFacilities,
    facilitiesSource: 'Initializing OpenStreetMap Overpass...',
    floodPolygon: buildModeledFloodPolygon(
      preset.center.lat,
      preset.center.lon,
      preset.id.includes('wayanad') ? 820 : 6.4,
      1.3,
      preset.hazardType
    ),
    populationDensityNote: preset.populationDensityNote,
    sources: ['OpenStreetMap Overpass', 'Open-Meteo GloFAS v4', 'NASA GIBS WMTS'],
    fetchedAt: preset.defaultUavTelemetry.timestampIso,
  };
}

function createInitialDetections(telemetry: UAVTelemetry): DetectionRecord[] {
  const sampleBoxes: Array<{
    id: string;
    cls: DetectionRecord['object_class'];
    raw: string;
    bbox: [number, number, number, number];
    conf: number;
    sev: DetectionRecord['damage_severity'];
  }> = [
    { id: 'DET-001', cls: 'person', raw: 'person', bbox: [270, 162, 28, 40], conf: 0.91, sev: 'Critical' },
    { id: 'DET-002', cls: 'person', raw: 'person', bbox: [925, 155, 28, 40], conf: 0.88, sev: 'Critical' },
    { id: 'DET-003', cls: 'vehicle', raw: 'car', bbox: [430, 344, 72, 34], conf: 0.89, sev: 'Severe' },
    { id: 'DET-004', cls: 'building', raw: 'building', bbox: [840, 110, 185, 118], conf: 0.85, sev: 'Moderate' },
  ];

  const records: DetectionRecord[] = [];
  for (const item of sampleBoxes) {
    const geo = georeferenceBbox(item.bbox, DEFAULT_CAMERA_INTRINSICS, telemetry);
    if (!geo.ok) continue;
    records.push({
      id: item.id,
      object_class: item.cls,
      raw_label: item.raw,
      confidence: item.conf,
      bbox_px: item.bbox,
      latitude: geo.latitude,
      longitude: geo.longitude,
      altitude_m: geo.altitude_m,
      positional_error_m: 1.82,
      damage_severity: item.sev,
      source: 'mediapipe-edge-harness',
      timestamp: telemetry.timestampIso,
    });
  }
  return records;
}

/**
 * Primary AegisISRO Command Center shell coordinating GIS telemetry,
 * Edge UAV computer vision, the 5-micro-agent orchestrator, and Accuracy Lab.
 */
export default function AegisCommandCenter() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('map');
  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    SCENARIO_PRESETS[0]!.id
  );
  const [gisContext, setGisContext] = useState<VerifiedGISContext>(() =>
    createInitialGisContext(0)
  );
  const [uavTelemetry, setUavTelemetry] = useState<UAVTelemetry>(
    SCENARIO_PRESETS[0]!.defaultUavTelemetry
  );
  const [detections, setDetections] = useState<DetectionRecord[]>(() =>
    createInitialDetections(SCENARIO_PRESETS[0]!.defaultUavTelemetry)
  );
  const [routes, setRoutes] = useState<RouteResult[]>([]);
  const [liveEvents, setLiveEvents] = useState<LiveDisasterEvent[]>([]);
  const [selectedLiveEventId, setSelectedLiveEventId] = useState<string>('');
  const [inventory, setInventory] = useState<ResourceInventory>(
    DEFAULT_RESOURCE_INVENTORY
  );
  const [pipeline, setPipeline] = useState<PipelineExecutionResult | null>(null);
  const [runningAgent, setRunningAgent] = useState<AgentName | 'all' | null>(null);
  const [loadingContext, setLoadingContext] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string>(
    'Initialized AegisISRO with Chennai Cyclone Michaung Flood Basin.'
  );
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [focusTarget, setFocusTarget] = useState<MapFocusTarget | null>(null);
  const [capturedFrame, setCapturedFrame] = useState<{
    base64?: string;
    mimeType?: 'image/jpeg';
  }>({});
  const [healthInfo, setHealthInfo] = useState<{
    geminiConfigured: boolean;
    backupKeysCount: number;
    microModel: string;
    orchestratorModel: string;
  } | null>(null);
  const [actionToast, setActionToast] = useState<string | null>(null);

  const showActionFeedback = useCallback((message: string) => {
    setActionToast(message);
    setStatusMessage(message);
  }, []);

  useEffect(() => {
    if (!actionToast) return;
    const id = setTimeout(() => setActionToast(null), 4000);
    return () => clearTimeout(id);
  }, [actionToast]);

  const fetchRoutesForContext = useCallback(async (ctx: VerifiedGISContext) => {
    const topFacilities = ctx.facilities.slice(0, 3);
    if (topFacilities.length === 0) {
      setRoutes([]);
      return;
    }

    const fetched = await Promise.all(
      topFacilities.map(async (fac) => {
        try {
          const res = await fetch('/api/data/route', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              origin: { lat: fac.lat, lon: fac.lon },
              destination: { lat: ctx.center.lat, lon: ctx.center.lon },
              hazardType: ctx.hazardType,
            }),
          });
          if (res.ok) {
            const json = (await res.json()) as { route: RouteResult };
            return {
              ...json.route,
              origin: { ...json.route.origin, name: fac.name },
              destination: { ...json.route.destination, name: ctx.name },
            };
          }
        } catch {
          // Use local geodesic fallback
        }
        const fb = buildGeodesicRouteFallback(
          fac.lat,
          fac.lon,
          ctx.center.lat,
          ctx.center.lon,
          ctx.hazardType,
          ctx.floodPolygon
        );
        return {
          ...fb,
          origin: { ...fb.origin, name: fac.name },
          destination: { ...fb.destination, name: ctx.name },
        };
      })
    );
    setRoutes(fetched);
  }, []);

  const loadScenarioContext = useCallback(
    async (params: {
      scenarioId: string;
      lat: number;
      lon: number;
      hazardType: VerifiedGISContext['hazardType'];
      name: string;
      preDate?: string;
      postDate?: string;
      telemetryOverride?: UAVTelemetry;
      eqMeta?: VerifiedGISContext['earthquakeMeta'];
    }) => {
      setLoadingContext(true);
      setErrorBanner(null);
      setStatusMessage(`Fetching live Open-Meteo & OSM GIS data for ${params.name}...`);

      try {
        const qs = new URLSearchParams({
          lat: String(params.lat),
          lon: String(params.lon),
          scenarioId: params.scenarioId,
          hazardType: params.hazardType,
          name: params.name,
        });
        if (params.preDate) qs.set('preDate', params.preDate);
        if (params.postDate) qs.set('postDate', params.postDate);

        const res = await fetch(`/api/data/context?${qs.toString()}`);
        if (!res.ok) {
          throw new Error(`Context API returned HTTP ${res.status}`);
        }
        const data = (await res.json()) as { context: VerifiedGISContext };
        const enriched: VerifiedGISContext = params.eqMeta
          ? {
              ...data.context,
              earthquakeMeta: params.eqMeta,
              sources: Array.from(
                new Set([...data.context.sources, 'USGS Earthquake Feed'])
              ),
            }
          : data.context;

        setGisContext(enriched);
        const nextTelemetry: UAVTelemetry = params.telemetryOverride ?? {
          lat: params.lat,
          lon: params.lon,
          altAGL: 80,
          yawDeg: 15,
          pitchDeg: -82,
          rollDeg: 0.3,
          timestampIso: new Date().toISOString(),
          gnssAccuracyM: 1.5,
          gimbalDriftDeg: 0.5,
        };
        setUavTelemetry(nextTelemetry);
        setDetections(createInitialDetections(nextTelemetry));
        setPipeline(null);
        await fetchRoutesForContext(enriched);
        setStatusMessage(
          `Loaded verified GIS context for ${enriched.name} (${enriched.facilities.length} OSM facilities).`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setErrorBanner(`GIS context load failed: ${msg}`);
        setStatusMessage(`GIS context load encountered an error: ${msg}`);
      } finally {
        setLoadingContext(false);
      }
    },
    [fetchRoutesForContext]
  );

  useEffect(() => {
    const chennai = SCENARIO_PRESETS[0]!;
    void loadScenarioContext({
      scenarioId: chennai.id,
      lat: chennai.center.lat,
      lon: chennai.center.lon,
      hazardType: chennai.hazardType,
      name: chennai.name,
      preDate: chennai.preDate,
      postDate: chennai.postDate,
      telemetryOverride: chennai.defaultUavTelemetry,
    });

    fetch('/api/data/live-events')
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: {
            eonetEvents?: LiveDisasterEvent[];
            usgsEarthquakes?: LiveDisasterEvent[];
            events?: LiveDisasterEvent[];
          } | null
        ) => {
          if (!data) return;
          const combined = data.events ?? [
            ...(data.eonetEvents ?? []),
            ...(data.usgsEarthquakes ?? []),
          ];
          if (combined.length > 0) setLiveEvents(combined);
        }
      )
      .catch(() => {
        // Non-fatal if offline
      });

    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: {
            geminiConfigured?: boolean;
            backupKeysCount?: number;
            activeModels?: { micro: string; orchestrator: string };
          } | null
        ) => {
          if (data) {
            setHealthInfo({
              geminiConfigured: Boolean(data.geminiConfigured),
              backupKeysCount: data.backupKeysCount ?? 0,
              microModel: data.activeModels?.micro ?? 'gemini-3.5-flash-lite',
              orchestratorModel:
                data.activeModels?.orchestrator ?? 'gemini-3.8-flash',
            });
          }
        }
      )
      .catch(() => {
        // Non-fatal
      });
  }, [loadScenarioContext]);

  const handleSelectPreset = (presetId: string) => {
    const preset = SCENARIO_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedPresetId(preset.id);
    setSelectedLiveEventId('');
    void loadScenarioContext({
      scenarioId: preset.id,
      lat: preset.center.lat,
      lon: preset.center.lon,
      hazardType: preset.hazardType,
      name: preset.name,
      preDate: preset.preDate,
      postDate: preset.postDate,
      telemetryOverride: preset.defaultUavTelemetry,
    });
  };

  const handleSelectLiveEvent = (eventId: string) => {
    setSelectedLiveEventId(eventId);
    const ev = liveEvents.find((e) => e.id === eventId);
    if (!ev) return;
    setSelectedPresetId('live-event');
    const eventDay = ev.date.slice(0, 10);
    const preDay = new Date(new Date(ev.date).getTime() - 10 * 86_400_000)
      .toISOString()
      .slice(0, 10);

    void loadScenarioContext({
      scenarioId: ev.id,
      lat: ev.lat,
      lon: ev.lon,
      hazardType: ev.category,
      name: ev.title,
      preDate: preDay,
      postDate: eventDay,
      eqMeta:
        ev.magnitude !== undefined
          ? {
              magnitude: ev.magnitude,
              depthKm: ev.depthKm ?? 10,
              place: ev.title,
              sourceUrl: ev.sourceUrl,
            }
          : undefined,
    });
  };

  const callMicroAgent = async <T,>(
    agent: AgentName,
    extraBody: Record<string, unknown> = {}
  ): Promise<MicroAgentStepResult<T>> => {
    const res = await fetch(`/api/agents/${agent}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gisContext,
        detections,
        routes,
        inventory,
        ...extraBody,
      }),
    });
    const json = (await res.json()) as {
      result?: MicroAgentStepResult<T>;
      error?: string;
    };
    if (!res.ok || !json.result) {
      throw new Error(json.error ?? `Agent ${agent} returned HTTP ${res.status}`);
    }
    return json.result;
  };

  const handleRunFullPipeline = async () => {
    const startedAt = Date.now();
    setRunningAgent('all');
    setErrorBanner(null);

    try {
      setStatusMessage(
        'Step 1/4: Running Vision & Spatial micro-agents in parallel...'
      );
      const [vision, spatial] = await Promise.all([
        callMicroAgent<VisionAgentOutput>('vision', {
          uavFrameBase64: capturedFrame.base64,
          uavFrameMimeType: capturedFrame.mimeType,
        }),
        callMicroAgent<SpatialAgentOutput>('spatial'),
      ]);

      setStatusMessage('Step 2/4: Running Damage assessment micro-agent...');
      setRunningAgent('damage');
      const damage = await callMicroAgent<DamageAgentOutput>('damage', {
        visionOutput: vision.output,
      });

      setStatusMessage('Step 3/4: Running Priority Triage micro-agent...');
      setRunningAgent('triage');
      const triage = await callMicroAgent<TriageAgentOutput>('triage', {
        visionOutput: vision.output,
        damageOutput: damage.output,
        spatialOutput: spatial.output,
      });

      setStatusMessage(
        'Step 4/4: Running Dispatch Orchestrator micro-agent...'
      );
      setRunningAgent('dispatch');
      const dispatch = await callMicroAgent<EmergencyResponsePlan>('dispatch', {
        visionOutput: vision.output,
        damageOutput: damage.output,
        spatialOutput: spatial.output,
        triageOutput: triage.output,
      });

      const totalLatencyMs = Math.max(1, Date.now() - startedAt);
      setPipeline({
        vision,
        damage,
        spatial,
        triage,
        dispatch,
        totalLatencyMs,
        completedAt: new Date().toISOString(),
      });
      showActionFeedback(
        `5-Agent Pipeline complete in ${totalLatencyMs}ms (${dispatch.engine}: ${dispatch.modelUsed}).`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorBanner(`Pipeline execution error: ${msg}`);
      setStatusMessage(`Pipeline failed: ${msg}`);
    } finally {
      setRunningAgent(null);
    }
  };

  const handleRunSingleAgent = async (agent: AgentName) => {
    setRunningAgent(agent);
    setErrorBanner(null);
    setStatusMessage(`Re-running ${agent} micro-agent...`);

    try {
      const result = await callMicroAgent<unknown>(agent, {
        visionOutput: pipeline?.vision.output,
        damageOutput: pipeline?.damage.output,
        spatialOutput: pipeline?.spatial.output,
        triageOutput: pipeline?.triage.output,
        uavFrameBase64: agent === 'vision' ? capturedFrame.base64 : undefined,
        uavFrameMimeType:
          agent === 'vision' ? capturedFrame.mimeType : undefined,
        bypassCache: true,
      });

      setPipeline((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          [agent]: result,
          completedAt: new Date().toISOString(),
        } as PipelineExecutionResult;
      });
      showActionFeedback(
        `${agent} micro-agent updated (${result.engine} • ${result.latencyMs}ms).`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorBanner(`Agent ${agent} failed: ${msg}`);
    } finally {
      setRunningAgent(null);
    }
  };

  const handleFocusLocation = useCallback(
    (lat: number, lon: number, label: string) => {
      setActiveTab('map');
      setFocusTarget({ lat, lon, label, zoom: 16, nonce: Date.now() });
    },
    []
  );

  const handleCaptureFrame = useCallback(
    (base64: string | undefined, mimeType: 'image/jpeg' | undefined) => {
      setCapturedFrame({ base64, mimeType });
    },
    []
  );

  const activeEngineSummary = useMemo(() => {
    if (!pipeline) {
      if (healthInfo && !healthInfo.geminiConfigured) {
        return {
          isGemini: false,
          label:
            'Deterministic Spatial Fallback Ready (Set GEMINI_API_KEY for Live Gemini)',
        };
      }
      return {
        isGemini: true,
        label: healthInfo
          ? `Live Google Gemini Ready (${healthInfo.microModel} / ${healthInfo.orchestratorModel})`
          : 'Google Gemini 3.x Cascade Ready',
      };
    }
    const d = pipeline.dispatch;
    if (d.engine === 'Live Google Gemini') {
      return {
        isGemini: true,
        label: `Engine: Live Google Gemini (${d.modelUsed} • ${d.latencyMs}ms)`,
      };
    }
    return {
      isGemini: false,
      label: `Engine: Deterministic Spatial Fallback (Gemini Unavailable: ${d.fallbackReason ?? 'Quota/Key'})`,
    };
  }, [pipeline, healthInfo]);

  const activePresetMeta = SCENARIO_PRESETS.find(
    (p) => p.id === selectedPresetId
  );

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#0b1120] text-slate-100">
      <div className="visually-hidden" aria-live="polite" aria-atomic="true">
        {statusMessage}
      </div>

      <CommandHeader
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        selectedPresetId={selectedPresetId}
        onSelectPreset={handleSelectPreset}
        liveEvents={liveEvents}
        selectedLiveEventId={selectedLiveEventId}
        onSelectLiveEvent={handleSelectLiveEvent}
        gisContext={gisContext}
        loadingContext={loadingContext}
        runningAgent={runningAgent}
        onRunFullPipeline={handleRunFullPipeline}
        engineSummary={activeEngineSummary}
      />

      <main className="mx-auto max-w-[1440px] space-y-5 px-4 py-5 sm:px-6">
        {actionToast && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/50 bg-emerald-500/15 px-4 py-2 text-xs text-emerald-200"
          >
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              {actionToast}
            </span>
            <button
              type="button"
              onClick={() => setActionToast(null)}
              className="rounded px-2 py-0.5 text-[11px] font-semibold hover:bg-emerald-500/20"
              aria-label="Dismiss notification"
            >
              Dismiss
            </button>
          </div>
        )}

        {errorBanner && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-red-500/50 bg-red-500/15 px-4 py-2.5 text-xs text-red-200"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorBanner}</span>
          </div>
        )}

        <section
          role="tabpanel"
          id="panel-map"
          aria-labelledby="tab-map"
          hidden={activeTab !== 'map'}
          className="space-y-5"
        >
          <TelemetrySummaryGrid
            gisContext={gisContext}
            loadingContext={loadingContext}
          />

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-8">
              <DisasterMap
                gisContext={gisContext}
                detections={detections}
                routes={routes}
                priorityZones={pipeline?.triage.output.priority_zones ?? []}
                dispatchOrders={
                  pipeline?.dispatch.output.deployment_orders ?? []
                }
                focusTarget={focusTarget}
                isVisible={activeTab === 'map'}
              />

              {activePresetMeta && (
                <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-3 text-xs text-indigo-100">
                  <strong>{activePresetMeta.name}:</strong>{' '}
                  {activePresetMeta.isroSatelliteNote}
                </div>
              )}
            </div>

            <FacilityRouteSidebar
              gisContext={gisContext}
              routes={routes}
              priorityZones={pipeline?.triage.output.priority_zones ?? []}
              onFocusLocation={handleFocusLocation}
            />
          </div>
        </section>

        <section
          role="tabpanel"
          id="panel-vision"
          aria-labelledby="tab-vision"
          hidden={activeTab !== 'vision'}
        >
          <EdgeVisionPanel
            gisContext={gisContext}
            uavTelemetry={uavTelemetry}
            onChangeTelemetry={setUavTelemetry}
            detections={detections}
            onUpdateDetections={setDetections}
            onCaptureFrameForAgent={handleCaptureFrame}
            onFocusMapLocation={handleFocusLocation}
            onActionFeedback={showActionFeedback}
          />
        </section>

        <section
          role="tabpanel"
          id="panel-agents"
          aria-labelledby="tab-agents"
          hidden={activeTab !== 'agents'}
        >
          <AgentStudioPanel
            pipeline={pipeline}
            runningAgent={runningAgent}
            inventory={inventory}
            onChangeInventory={setInventory}
            onRunFullPipeline={handleRunFullPipeline}
            onRunSingleAgent={handleRunSingleAgent}
            onFocusMapLocation={handleFocusLocation}
          />
        </section>

        <section
          role="tabpanel"
          id="panel-accuracy"
          aria-labelledby="tab-accuracy"
          hidden={activeTab !== 'accuracy'}
        >
          <AccuracyLabPanel
            gisContext={gisContext}
            uavTelemetry={uavTelemetry}
          />
        </section>
      </main>
    </div>
  );
}
