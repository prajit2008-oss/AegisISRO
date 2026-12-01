'use client';

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import dynamic from 'next/dynamic';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Compass,
  Cpu,
  Droplets,
  Globe,
  Hospital,
  Layers,
  MapPin,
  Mountain,
  Play,
  Radar,
  RefreshCw,
  Ruler,
  Satellite,
  Shield,
  Video,
} from 'lucide-react';
import AccuracyLabPanel from '@/components/AccuracyLabPanel';
import AgentStudioPanel from '@/components/AgentStudioPanel';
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
    <div className="flex h-[480px] items-center justify-center rounded-xl border border-slate-700 bg-slate-950 text-xs text-slate-400">
      Loading Interactive GIS Map &amp; NASA GIBS Satellite Layers...
    </div>
  ),
});

type WorkspaceTab = 'map' | 'vision' | 'agents' | 'accuracy';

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
    {
      id: 'DET-001',
      cls: 'person',
      raw: 'person',
      bbox: [270, 162, 28, 40],
      conf: 0.91,
      sev: 'Critical',
    },
    {
      id: 'DET-002',
      cls: 'person',
      raw: 'person',
      bbox: [925, 155, 28, 40],
      conf: 0.88,
      sev: 'Critical',
    },
    {
      id: 'DET-003',
      cls: 'vehicle',
      raw: 'car',
      bbox: [430, 344, 72, 34],
      conf: 0.89,
      sev: 'Severe',
    },
    {
      id: 'DET-004',
      cls: 'building',
      raw: 'building',
      bbox: [840, 110, 185, 118],
      conf: 0.85,
      sev: 'Moderate',
    },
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
  const [runningAgent, setRunningAgent] = useState<AgentName | 'all' | null>(
    null
  );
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
  const tabButtonRefs = useRef<Record<WorkspaceTab, HTMLButtonElement | null>>({
    map: null,
    vision: null,
    agents: null,
    accuracy: null,
  });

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

  // Initial load: Chennai Flood Basin live GIS + global NASA EONET / USGS events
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
    const preDay = new Date(
      new Date(ev.date).getTime() - 10 * 86_400_000
    )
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
      setStatusMessage(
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
      const res = await fetch(`/api/agents/${agent}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          gisContext,
          detections,
          routes,
          inventory,
          visionOutput: pipeline?.vision.output,
          damageOutput: pipeline?.damage.output,
          spatialOutput: pipeline?.spatial.output,
          triageOutput: pipeline?.triage.output,
          uavFrameBase64:
            agent === 'vision' ? capturedFrame.base64 : undefined,
          uavFrameMimeType:
            agent === 'vision' ? capturedFrame.mimeType : undefined,
          bypassCache: true,
        }),
      });
      const json = (await res.json()) as {
        result?: MicroAgentStepResult<unknown>;
        error?: string;
      };
      if (!res.ok || !json.result) {
        throw new Error(json.error ?? `HTTP ${res.status}`);
      }

      setPipeline((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          [agent]: json.result,
          completedAt: new Date().toISOString(),
        } as PipelineExecutionResult;
      });
      setStatusMessage(
        `${agent} micro-agent updated (${json.result.engine} • ${json.result.latencyMs}ms).`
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
          label: 'Deterministic Spatial Fallback Ready (Set GEMINI_API_KEY for Live Gemini)',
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

  const tabOrder: WorkspaceTab[] = ['map', 'vision', 'agents', 'accuracy'];

  const handleTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    currentTab: WorkspaceTab
  ) => {
    const idx = tabOrder.indexOf(currentTab);
    let nextIdx = -1;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabOrder.length;
    else if (e.key === 'ArrowLeft')
      nextIdx = (idx - 1 + tabOrder.length) % tabOrder.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = tabOrder.length - 1;

    if (nextIdx >= 0) {
      e.preventDefault();
      const nextTab = tabOrder[nextIdx]!;
      setActiveTab(nextTab);
      tabButtonRefs.current[nextTab]?.focus();
    }
  };

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#0b1120] text-slate-100">
      {/* Screen-reader polite status announcer */}
      <div className="visually-hidden" aria-live="polite" aria-atomic="true">
        {statusMessage}
      </div>

      {/* Top Mission Control Header */}
      <header className="border-b border-slate-800 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto max-w-[1440px] px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-500/40 bg-cyan-500/15 text-cyan-300">
                <Satellite className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h1
                  id="main-content"
                  tabIndex={-1}
                  className="text-lg font-bold tracking-tight text-slate-50"
                >
                  AegisISRO Command Center
                </h1>
                <p className="text-xs text-slate-400">
                  Agentic AI Disaster Assessment &amp; Response &bull; ISRO DMSP
                  Alignment
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Live System Status Pill */}
              <div
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
                  activeEngineSummary.isGemini
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                    : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                }`}
              >
                {activeEngineSummary.isGemini ? (
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span className="max-w-[340px] truncate">
                  {activeEngineSummary.label}
                </span>
              </div>

              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900 px-3 py-1 text-xs text-slate-300">
                <Globe className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                {gisContext.sources.length} Verified Sources
              </span>

              <button
                type="button"
                onClick={handleRunFullPipeline}
                disabled={runningAgent !== null || loadingContext}
                className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-bold text-slate-950 shadow-sm hover:bg-cyan-400 disabled:opacity-50"
              >
                {runningAgent !== null ? (
                  <RefreshCw
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Play className="h-4 w-4" aria-hidden="true" />
                )}
                {runningAgent !== null
                  ? `Running (${runningAgent === 'all' ? 'Vision & Spatial' : runningAgent})...`
                  : 'Run 5-Agent Pipeline'}
              </button>
            </div>
          </div>

          {/* Scenario Switcher Bar */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Active Theatre:
              </span>
              {SCENARIO_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectPreset(preset.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    selectedPresetId === preset.id
                      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/60'
                      : 'border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {preset.shortLabel}
                </button>
              ))}

              <div className="flex items-center gap-1.5">
                <label
                  htmlFor="live-event-select"
                  className="text-xs text-slate-400"
                >
                  Live NASA/USGS:
                </label>
                <select
                  id="live-event-select"
                  value={selectedLiveEventId}
                  onChange={(e) => handleSelectLiveEvent(e.target.value)}
                  className="max-w-[280px] rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100"
                >
                  <option value="">
                    {liveEvents.length > 0
                      ? `Select Active Global Event (${liveEvents.length})...`
                      : 'Loading NASA EONET + USGS Feed...'}
                  </option>
                  {liveEvents.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      [{ev.sourceName === 'NASA EONET v3' ? 'NASA' : 'USGS'}]{' '}
                      {ev.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-400">
              {loadingContext && (
                <span className="inline-flex items-center gap-1 text-cyan-300">
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  Syncing Live Telemetry...
                </span>
              )}
              <span className="font-mono text-slate-300">
                {gisContext.center.lat.toFixed(4)}&deg;N,{' '}
                {gisContext.center.lon.toFixed(4)}&deg;E
              </span>
            </div>
          </div>

          {/* 4-Tab Primary Navigation */}
          <nav aria-label="Workspace Views" className="mt-3">
            <div
              role="tablist"
              aria-label="AegisISRO Modules"
              className="flex flex-wrap gap-2"
            >
              {(
                [
                  ['map', 'Command Map & Satellite', Layers],
                  ['vision', 'Edge UAV Video & Detections', Video],
                  ['agents', 'Modular 5-Agent Studio', Activity],
                  ['accuracy', 'Georeferencing Lab (<=10m) & ISRO', Ruler],
                ] as const
              ).map(([tabId, label, Icon]) => {
                const selected = activeTab === tabId;
                return (
                  <button
                    key={tabId}
                    ref={(el) => {
                      tabButtonRefs.current[tabId] = el;
                    }}
                    type="button"
                    role="tab"
                    id={`tab-${tabId}`}
                    tabIndex={selected ? 0 : -1}
                    aria-selected={selected}
                    aria-controls={`panel-${tabId}`}
                    onClick={() => setActiveTab(tabId)}
                    onKeyDown={(e) => handleTabKeyDown(e, tabId)}
                    className={`inline-flex items-center gap-2 rounded-t-lg border-b-2 px-3.5 py-2 text-xs font-semibold transition ${
                      selected
                        ? 'border-cyan-400 bg-slate-900 text-cyan-300'
                        : 'border-transparent text-slate-300 hover:bg-slate-900/50 hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {label}
                  </button>
                );
              })}
            </div>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6 space-y-5">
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

        {/* Tab 1: Command Map & Multi-Temporal Satellite */}
        <section
          role="tabpanel"
          id="panel-map"
          aria-labelledby="tab-map"
          hidden={activeTab !== 'map'}
          className="space-y-5"
        >
          {/* Live Telemetry Summary Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="tactical-card rounded-xl border border-slate-700 bg-slate-900/90 p-3.5">
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>GloFAS v4 River Discharge</span>
                <Droplets className="h-4 w-4 text-cyan-400" aria-hidden="true" />
              </div>
              {loadingContext ? (
                <div className="mt-2 h-6 w-28 animate-pulse rounded bg-slate-800" />
              ) : (
                <div className="mt-1 text-lg font-bold font-mono text-slate-100">
                  {gisContext.hydrology.currentDischargeM3s !== null
                    ? `${gisContext.hydrology.currentDischargeM3s} m³/s`
                    : 'Unavailable'}
                  {gisContext.hydrology.dischargeRatio !== null && (
                    <span className="ml-2 text-xs text-amber-300">
                      ({gisContext.hydrology.dischargeRatio}x mean)
                    </span>
                  )}
                </div>
              )}
              <div className="mt-1 text-[11px] text-slate-300">
                {gisContext.hydrology.currentDischargeM3s === null
                  ? 'Hydrology Feed Temporarily Unavailable'
                  : gisContext.hydrology.source}
              </div>
            </div>

            <div className="tactical-card rounded-xl border border-slate-700 bg-slate-900/90 p-3.5">
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>7-Day Rainfall &amp; Wind</span>
                <Radar className="h-4 w-4 text-sky-400" aria-hidden="true" />
              </div>
              {loadingContext ? (
                <div className="mt-2 h-6 w-28 animate-pulse rounded bg-slate-800" />
              ) : (
                <div className="mt-1 text-lg font-bold font-mono text-slate-100">
                  {gisContext.weather.sevenDayRainMm !== null
                    ? `${gisContext.weather.sevenDayRainMm} mm`
                    : 'N/A'}
                  <span className="ml-2 text-xs text-slate-300">
                    {gisContext.weather.windSpeedKmh !== null
                      ? `${gisContext.weather.windSpeedKmh} km/h`
                      : ''}
                  </span>
                </div>
              )}
              <div className="mt-1 text-[11px] text-slate-300">
                {gisContext.weather.source}
              </div>
            </div>

            <div className="tactical-card rounded-xl border border-slate-700 bg-slate-900/90 p-3.5">
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>90m Copernicus DEM</span>
                <Mountain
                  className="h-4 w-4 text-emerald-400"
                  aria-hidden="true"
                />
              </div>
              {loadingContext ? (
                <div className="mt-2 h-6 w-24 animate-pulse rounded bg-slate-800" />
              ) : (
                <div className="mt-1 text-lg font-bold font-mono text-slate-100">
                  {gisContext.elevationM !== null
                    ? `${gisContext.elevationM} m ASL`
                    : 'N/A'}
                </div>
              )}
              <div className="mt-1 text-[11px] text-slate-300">
                {gisContext.elevationSource}
              </div>
            </div>

            <div className="tactical-card rounded-xl border border-slate-700 bg-slate-900/90 p-3.5">
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>OSM Critical Facilities</span>
                <Hospital
                  className="h-4 w-4 text-emerald-400"
                  aria-hidden="true"
                />
              </div>
              {loadingContext ? (
                <div className="mt-2 h-6 w-24 animate-pulse rounded bg-slate-800" />
              ) : (
                <div className="mt-1 text-lg font-bold font-mono text-slate-100">
                  {gisContext.facilities.length} Mapped
                </div>
              )}
              <div className="mt-1 truncate text-[11px] text-slate-300">
                {gisContext.facilitiesSource}
              </div>
            </div>
          </div>

          {/* Interactive Map + Facility/Route Sidebar */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="lg:col-span-8 space-y-3">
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

            <aside className="space-y-4 lg:col-span-4">
              {/* Verified OSM Facilities List */}
              <div className="rounded-xl border border-slate-700 bg-slate-900/90 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-100">
                    Verified OSM Facilities (8 km)
                  </h2>
                  <span className="text-[11px] text-slate-400">
                    Click to locate
                  </span>
                </div>
                <ul className="max-h-64 space-y-2 overflow-y-auto pr-1 text-xs">
                  {gisContext.facilities.map((fac) => (
                    <li key={fac.id}>
                      <button
                        type="button"
                        onClick={() =>
                          handleFocusLocation(fac.lat, fac.lon, fac.name)
                        }
                        className="flex w-full items-start justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/75 p-2.5 text-left hover:border-cyan-500/50 hover:bg-slate-800/70"
                      >
                        <div>
                          <div className="font-semibold text-slate-100">
                            {fac.name}
                          </div>
                          <div className="mt-0.5 text-[11px] uppercase tracking-wide text-cyan-300">
                            {fac.type.replace('_', ' ')} &bull;{' '}
                            <span className="normal-case text-slate-400">
                              {fac.source}
                            </span>
                          </div>
                        </div>
                        <span className="shrink-0 font-mono text-emerald-300">
                          {fac.distance_km} km
                        </span>
                      </button>
                    </li>
                  ))}
                  {gisContext.facilities.length === 0 && (
                    <li className="text-slate-400 py-3 text-center">
                      No OSM facilities found in 8 km radius for this ocean or
                      remote coordinate.
                    </li>
                  )}
                </ul>
              </div>

              {/* Real OSRM Routes & ETAs */}
              <div className="rounded-xl border border-slate-700 bg-slate-900/90 p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Compass
                    className="h-4 w-4 text-emerald-400"
                    aria-hidden="true"
                  />
                  <h2 className="text-sm font-semibold text-slate-100">
                    Emergency Access Routes
                  </h2>
                </div>
                <ul className="space-y-2 text-xs">
                  {routes.map((route, idx) => (
                    <li
                      key={idx}
                      className="rounded-lg border border-slate-800 bg-slate-950/75 p-2.5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-100 truncate">
                          {route.origin.name ?? 'Staging Hub'}
                        </span>
                        <span className="shrink-0 font-mono text-cyan-300">
                          {route.distanceKm} km &bull; {route.etaMin}m
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span
                          className={
                            route.intersectsFlood
                              ? 'text-amber-300'
                              : 'text-emerald-300'
                          }
                        >
                          {route.intersectsFlood
                            ? 'Intersects Hazard Extent'
                            : 'Clear Corridor'}
                        </span>
                        <span className="text-slate-400">{route.provider}</span>
                      </div>
                    </li>
                  ))}
                  {routes.length === 0 && (
                    <li className="text-slate-400 text-center py-2">
                      Awaiting facility routing...
                    </li>
                  )}
                </ul>
              </div>

              {/* Priority Triage Quick Summary */}
              {pipeline && (
                <div className="rounded-xl border border-slate-700 bg-slate-900/90 p-4 space-y-2">
                  <div className="flex items-center gap-2">
                    <Shield
                      className="h-4 w-4 text-amber-400"
                      aria-hidden="true"
                    />
                    <h2 className="text-sm font-semibold text-slate-100">
                      Top Triage Priority Zones
                    </h2>
                  </div>
                  <ul className="space-y-2 text-xs">
                    {pipeline.triage.output.priority_zones.map((z) => (
                      <li key={z.zone_id}>
                        <button
                          type="button"
                          onClick={() =>
                            handleFocusLocation(
                              z.lat,
                              z.lon,
                              `${z.zone_id}: ${z.label}`
                            )
                          }
                          className="w-full rounded-lg border border-slate-800 bg-slate-950/75 p-2.5 text-left hover:border-amber-400/50"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-amber-200">
                              {z.zone_id}: {z.label}
                            </span>
                            <span className="inline-flex items-center gap-1 font-mono text-cyan-300">
                              <MapPin className="h-3 w-3" />
                              {z.composite_score}/100
                            </span>
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </aside>
          </div>
        </section>

        {/* Tab 2: Edge UAV Video & Object Detection */}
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

        {/* Tab 3: Modular 5-Agent Studio */}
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

        {/* Tab 4: Georeferencing Accuracy Lab (<= 10m) & ISRO DMSP */}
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
