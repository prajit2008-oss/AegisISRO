'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eye, Map as MapIcon, Satellite, Truck } from 'lucide-react';
import { IsroAuditPanel } from '@/components/IsroAuditPanel';
import { LiveAgentTrace } from '@/components/LiveAgentTrace';
import { RescueDispatchPanel } from '@/components/RescueDispatchPanel';
import { SituationMapPanel } from '@/components/SituationMapPanel';
import { TopCommandBar } from '@/components/TopCommandBar';
import { VisualIntelPanel } from '@/components/VisualIntelPanel';
import { downloadAegisPdf } from '@/lib/pdfGenerator';
import {
  DEFAULT_INVENTORY,
  ZONE_PRESETS,
  getBaselineHubsForCoords,
} from '@/lib/presets';
import type {
  AgentStreamEvent,
  AgentTraceItem,
  AuditAgentOutput,
  Coordinates,
  DispatchAgentOutput,
  ExtractedKeyframe,
  GeocodeResult,
  GeospatialAgentOutput,
  HazardType,
  IncidentMetadata,
  IsroAgentOutput,
  LiveDisasterEvent,
  PipelineBundle,
  ResourceInventory,
  ResourceKey,
  TelemetryResponse,
  VisionAgentOutput,
  ZonePresetId,
} from '@/lib/types';
import { processMediaFile } from '@/lib/videoProcessor';

type TabId = 'map' | 'vision' | 'dispatch' | 'isro';

const INITIAL_TRACE: AgentTraceItem[] = [
  {
    agentId: 'vision',
    title: 'Vision Analyst',
    status: 'idle',
    latencyMs: 0,
    engineUsed: '',
    handoffSummary: 'Extracts 2D boxes & hazard',
  },
  {
    agentId: 'geospatial',
    title: 'Geo & Telemetry',
    status: 'idle',
    latencyMs: 0,
    engineUsed: '',
    handoffSummary: 'OSRM roads, DEM & GloFAS',
  },
  {
    agentId: 'dispatch',
    title: 'Rescue Dispatch',
    status: 'idle',
    latencyMs: 0,
    engineUsed: '',
    handoffSummary: 'Matches units & shortages',
  },
  {
    agentId: 'isro',
    title: 'ISRO Tasking',
    status: 'idle',
    latencyMs: 0,
    engineUsed: '',
    handoffSummary: 'Selects SAR vs optical mode',
  },
  {
    agentId: 'audit',
    title: 'Grounding Audit',
    status: 'idle',
    latencyMs: 0,
    engineUsed: '',
    handoffSummary: 'Verifies math & refuge safety',
  },
];

function buildInitialTelemetry(): TelemetryResponse {
  const first = ZONE_PRESETS[0]!;
  const baseline = getBaselineHubsForCoords(first.center, first.defaultHazard);
  const hubs = baseline?.hubs ?? [];
  const routes = baseline?.routes ?? [];
  return {
    zoneName: first.name,
    center: first.center,
    weather: {
      temperatureC: 29.4,
      precipitationMm: 0.0,
      windSpeedKmh: 14.0,
      cloudCoverPct: 50,
      forecastRain6hMm: 0.0,
      forecastMaxWind6hKmh: 16.0,
      precipitation24hMm: 0.0,
      condition: 'Initializing Live Feed...',
      source: 'Regional Baseline',
      updatedAt: new Date().toISOString(),
    },
    hydrology: {
      elevationM: null,
      riverDischargeM3s: null,
      riverMedianM3s: null,
      floodRatio: null,
      floodRiskBand: 'Unavailable',
      source: 'Syncing DEM & GloFAS...',
    },
    hubs,
    hubsSource: 'Verified Baseline Directory',
    routingSource: 'Estimated Corridor',
    routes,
  };
}

function makeIncidentId(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `DEOC-${y}${m}${d}-01`;
}

export default function AegisCommandWorkspace() {
  const [selectedPresetId, setSelectedPresetId] =
    useState<ZonePresetId>('chennai-flood');
  const [center, setCenter] = useState<Coordinates>(ZONE_PRESETS[0]!.center);
  const [zoneName, setZoneName] = useState<string>(ZONE_PRESETS[0]!.name);
  const [defaultHazard, setDefaultHazard] = useState<Exclude<HazardType, 'None'>>(
    ZONE_PRESETS[0]!.defaultHazard
  );

  const [telemetry, setTelemetry] = useState<TelemetryResponse>(
    buildInitialTelemetry
  );
  const [isLoadingTelemetry, setIsLoadingTelemetry] = useState(false);
  const [liveEvents, setLiveEvents] = useState<LiveDisasterEvent[]>([]);

  const [incidentMeta, setIncidentMeta] = useState<IncidentMetadata>(() => ({
    incidentId: makeIncidentId(),
    dutyOfficer: 'DEOC Duty Commander',
    incidentStatus: 'Reported',
    fieldNotes: '',
  }));

  const [activeTab, setActiveTab] = useState<TabId>('map');
  const tabRefs = useRef<Record<TabId, HTMLButtonElement | null>>({
    map: null,
    vision: null,
    dispatch: null,
    isro: null,
  });

  // Uploaded media state
  const [mediaKind, setMediaKind] = useState<'image' | 'video' | 'none'>('none');
  const [mediaFileName, setMediaFileName] = useState<string | null>(null);
  const [mediaPreviewUrl, setMediaPreviewUrl] = useState<string | null>(null);
  const [frames, setFrames] = useState<ExtractedKeyframe[]>([]);
  const [totalBytes, setTotalBytes] = useState(0);
  const [avgMotionScore, setAvgMotionScore] = useState(0);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [isProcessingMedia, setIsProcessingMedia] = useState(false);

  // Inventory
  const [inventory, setInventory] =
    useState<ResourceInventory>(DEFAULT_INVENTORY);

  // 5-Agent streaming state
  const [agentSteps, setAgentSteps] =
    useState<AgentTraceItem[]>(INITIAL_TRACE);
  const [vision, setVision] = useState<VisionAgentOutput | null>(null);
  const [geospatial, setGeospatial] = useState<GeospatialAgentOutput | null>(
    null
  );
  const [dispatch, setDispatch] = useState<DispatchAgentOutput | null>(null);
  const [isro, setIsro] = useState<IsroAgentOutput | null>(null);
  const [audit, setAudit] = useState<AuditAgentOutput | null>(null);
  const [totalLatencyMs, setTotalLatencyMs] = useState<number | null>(null);
  const [completedAt, setCompletedAt] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [pipelineError, setPipelineError] = useState<string | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const activeHazard: HazardType = vision?.isDisaster
    ? vision.hazardType
    : defaultHazard;

  const pipelineBundle: PipelineBundle | null = useMemo(() => {
    if (!vision || !geospatial || !dispatch || !isro || !audit) return null;
    return {
      vision,
      geospatial,
      dispatch,
      isro,
      audit,
      totalLatencyMs: totalLatencyMs ?? 0,
      completedAt: completedAt ?? new Date().toISOString(),
    };
  }, [vision, geospatial, dispatch, isro, audit, totalLatencyMs, completedAt]);

  useEffect(() => {
    return () => {
      if (mediaPreviewUrl) {
        URL.revokeObjectURL(mediaPreviewUrl);
      }
    };
  }, [mediaPreviewUrl]);

  // Fetch NASA EONET live active disasters cleanly on startup
  useEffect(() => {
    let active = true;
    fetch('/api/events')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { events?: LiveDisasterEvent[] } | null) => {
        if (active && data?.events) {
          setLiveEvents(data.events);
        }
      })
      .catch(() => {
        // Non-critical feed
      });
    return () => {
      active = false;
    };
  }, []);

  // Fetch synchronized Open-Meteo + GloFAS + DEM + OSRM telemetry on zone/pin change
  const refreshTelemetry = useCallback(
    async (coords: Coordinates, zName: string, hazard: HazardType) => {
      setIsLoadingTelemetry(true);
      try {
        const params = new URLSearchParams({
          lat: String(coords.lat),
          lon: String(coords.lon),
          zone: zName,
          hazard,
        });
        const res = await fetch(`/api/telemetry?${params.toString()}`, {
          cache: 'no-store',
        });
        if (res.ok) {
          const data = (await res.json()) as TelemetryResponse;
          setTelemetry(data);
        }
      } catch {
        // Retain current telemetry cleanly if offline
      } finally {
        setIsLoadingTelemetry(false);
      }
    },
    []
  );

  useEffect(() => {
    void refreshTelemetry(center, zoneName, activeHazard);
  }, [center, zoneName, activeHazard, refreshTelemetry]);

  const resetPipelineOutputs = () => {
    setPipelineError(null);
    setVision(null);
    setGeospatial(null);
    setDispatch(null);
    setIsro(null);
    setAudit(null);
    setTotalLatencyMs(null);
    setAgentSteps(INITIAL_TRACE);
  };

  const handleSelectPreset = (id: ZonePresetId) => {
    const preset = ZONE_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    setSelectedPresetId(id);
    setCenter(preset.center);
    setZoneName(preset.name);
    setDefaultHazard(preset.defaultHazard);
    resetPipelineOutputs();
  };

  const handleSelectGeocode = (hit: GeocodeResult) => {
    setSelectedPresetId('custom-pin');
    setCenter({ lat: hit.lat, lon: hit.lon });
    setZoneName(hit.label.split(',').slice(0, 2).join(', '));
    resetPipelineOutputs();
  };

  const handleSelectLiveEvent = (event: LiveDisasterEvent) => {
    setSelectedPresetId('custom-pin');
    setCenter({ lat: event.lat, lon: event.lon });
    setZoneName(`${event.title} (NASA EONET)`);
    setDefaultHazard(event.hazardType);
    resetPipelineOutputs();
  };

  const handleRelocatePin = (coords: Coordinates) => {
    setSelectedPresetId('custom-pin');
    setCenter(coords);
    setZoneName(
      `Custom Pin (${coords.lat.toFixed(3)}°N, ${coords.lon.toFixed(3)}°E)`
    );
    resetPipelineOutputs();
  };

  const handleFileSelected = async (file: File) => {
    setMediaError(null);
    setIsProcessingMedia(true);
    try {
      const result = await processMediaFile(file);
      if (mediaPreviewUrl) {
        URL.revokeObjectURL(mediaPreviewUrl);
      }
      setMediaKind(result.kind);
      setMediaFileName(file.name);
      setMediaPreviewUrl(
        result.kind === 'video' ? URL.createObjectURL(file) : null
      );
      setFrames(result.frames);
      setTotalBytes(result.totalBytes);
      setAvgMotionScore(result.avgMotionScore);
      setActiveTab('vision');
    } catch (err) {
      setMediaError(
        err instanceof Error ? err.message : 'Unable to process media file.'
      );
    } finally {
      setIsProcessingMedia(false);
    }
  };

  const handleClearMedia = () => {
    if (mediaPreviewUrl) {
      URL.revokeObjectURL(mediaPreviewUrl);
    }
    setMediaKind('none');
    setMediaFileName(null);
    setMediaPreviewUrl(null);
    setFrames([]);
    setTotalBytes(0);
    setAvgMotionScore(0);
    setMediaError(null);
  };

  const handleUpdateInventory = (key: ResourceKey, nextValue: number) => {
    setInventory((prev) => ({ ...prev, [key]: nextValue }));
  };

  const handleRunPipeline = async () => {
    setIsStreaming(true);
    setPipelineError(null);
    setTotalLatencyMs(null);
    setAgentSteps(INITIAL_TRACE.map((s) => ({ ...s, status: 'idle', latencyMs: 0 })));
    setVision(null);
    setGeospatial(null);
    setDispatch(null);
    setIsro(null);
    setAudit(null);

    try {
      const response = await fetch('/api/orchestrate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          zoneName,
          lat: center.lat,
          lon: center.lon,
          defaultHazard,
          mediaKind,
          avgMotionScore,
          frames: frames.map((f) => ({
            index: f.index,
            timestampSec: f.timestampSec,
            mimeType: f.mimeType,
            dataUrl: f.dataUrl,
          })),
          inventory,
          cachedTelemetry: telemetry,
        }),
      });

      if (!response.ok || !response.body) {
        const text = await response.text().catch(() => '');
        throw new Error(
          text || `Pipeline request failed with HTTP ${response.status}`
        );
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      const applyEvent = (evt: AgentStreamEvent) => {
        if (evt.type === 'agent_start') {
          setAgentSteps((prev) =>
            prev.map((step) =>
              step.agentId === evt.agentId
                ? { ...step, status: 'running', handoffSummary: 'Executing...' }
                : step
            )
          );
          return;
        }
        if (evt.type === 'agent_complete') {
          setAgentSteps((prev) =>
            prev.map((step) =>
              step.agentId === evt.agentId
                ? {
                    ...step,
                    status: 'completed',
                    latencyMs: evt.latencyMs,
                    engineUsed: evt.engineUsed,
                    handoffSummary: evt.handoffSummary,
                  }
                : step
            )
          );
          if (evt.agentId === 'vision') {
            setVision(evt.payload as VisionAgentOutput);
          } else if (evt.agentId === 'geospatial') {
            setGeospatial(evt.payload as GeospatialAgentOutput);
          } else if (evt.agentId === 'dispatch') {
            const dPayload = evt.payload as DispatchAgentOutput;
            setDispatch(dPayload);
            if (dPayload.orders.length > 0) {
              setIncidentMeta((prev) =>
                prev.incidentStatus === 'Reported'
                  ? { ...prev, incidentStatus: 'Assessed' }
                  : prev
              );
            }
          } else if (evt.agentId === 'isro') {
            setIsro(evt.payload as IsroAgentOutput);
          } else if (evt.agentId === 'audit') {
            setAudit(evt.payload as AuditAgentOutput);
          }
          return;
        }
        if (evt.type === 'pipeline_complete') {
          setTotalLatencyMs(evt.totalLatencyMs);
          setCompletedAt(new Date().toISOString());
          return;
        }
        if (evt.type === 'pipeline_error') {
          setPipelineError(evt.message);
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const raw of lines) {
          const trimmed = raw.trim();
          if (!trimmed) continue;
          try {
            applyEvent(JSON.parse(trimmed) as AgentStreamEvent);
          } catch {
            // Ignore malformed line
          }
        }
      }

      if (buffer.trim()) {
        try {
          applyEvent(JSON.parse(buffer.trim()) as AgentStreamEvent);
        } catch {
          // Ignore trailing incomplete line
        }
      }
    } catch (err) {
      setPipelineError(
        err instanceof Error ? err.message : '5-Agent execution error.'
      );
      setAgentSteps((prev) =>
        prev.map((step) =>
          step.status === 'running' ? { ...step, status: 'error' } : step
        )
      );
    } finally {
      setIsStreaming(false);
    }
  };

  const handleExportPdf = async () => {
    setIsExportingPdf(true);
    try {
      await downloadAegisPdf({
        zoneName,
        center,
        telemetry,
        frames,
        pipeline: pipelineBundle,
        incidentMeta,
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  const tabs: { id: TabId; label: string; badge?: string }[] = [
    { id: 'map', label: 'Situation Map', badge: `${telemetry.hubs.length} hubs` },
    {
      id: 'vision',
      label: 'Visual Intel',
      badge: vision
        ? `${vision.detections.length} boxes`
        : frames.length > 0
          ? `${frames.length} frames`
          : undefined,
    },
    {
      id: 'dispatch',
      label: 'Rescue Dispatch',
      badge: dispatch ? `${dispatch.orders.length} orders` : undefined,
    },
    {
      id: 'isro',
      label: 'ISRO & Audit',
      badge: audit ? audit.auditorVerdict : undefined,
    },
  ];

  const selectTab = (id: TabId, focus = false) => {
    setActiveTab(id);
    const el = tabRefs.current[id];
    if (el) {
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      if (focus) el.focus();
    }
  };

  const handleTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      selectTab(tabs[(idx + 1) % tabs.length]!.id, true);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      selectTab(tabs[(idx - 1 + tabs.length) % tabs.length]!.id, true);
    } else if (e.key === 'Home') {
      e.preventDefault();
      selectTab(tabs[0]!.id, true);
    } else if (e.key === 'End') {
      e.preventDefault();
      selectTab(tabs[tabs.length - 1]!.id, true);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <TopCommandBar
        incidentId={incidentMeta.incidentId}
        presets={ZONE_PRESETS}
        selectedPresetId={selectedPresetId}
        center={center}
        liveEvents={liveEvents}
        isStreaming={isStreaming}
        isExportingPdf={isExportingPdf}
        audit={audit}
        hasPipelineResult={pipelineBundle !== null}
        onSelectPreset={handleSelectPreset}
        onSelectGeocode={handleSelectGeocode}
        onSelectLiveEvent={handleSelectLiveEvent}
        onRunPipeline={handleRunPipeline}
        onExportPdf={handleExportPdf}
      />

      <main className="mx-auto max-w-7xl space-y-4 px-4 py-4 sm:px-6">
        <LiveAgentTrace steps={agentSteps} totalLatencyMs={totalLatencyMs} />

        {pipelineError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
          >
            Pipeline Error: {pipelineError}
          </div>
        )}

        {/* Single-row accessible Tablist */}
        <div className="rounded-t-xl border-x border-t border-b border-slate-200 bg-white px-2 pt-1">
          <div
            role="tablist"
            aria-label="Command workspace panels"
            className="aegis-tablist gap-1"
          >
            {tabs.map((tab, idx) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[tab.id] = el;
                  }}
                  id={`tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => selectTab(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`aegis-tab inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold transition ${
                    selected
                      ? 'text-sky-700'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.id === 'map' && <MapIcon className="h-4 w-4" />}
                  {tab.id === 'vision' && <Eye className="h-4 w-4" />}
                  {tab.id === 'dispatch' && <Truck className="h-4 w-4" />}
                  {tab.id === 'isro' && <Satellite className="h-4 w-4" />}
                  <span>{tab.label}</span>
                  {tab.badge && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Panel */}
        <div
          role="tabpanel"
          aria-labelledby={`tab-${activeTab}`}
          className="pt-1"
        >
          {activeTab === 'map' && (
            <SituationMapPanel
              center={center}
              hazard={activeHazard}
              telemetry={telemetry}
              geospatial={geospatial}
              isLoadingTelemetry={isLoadingTelemetry}
              onRelocatePin={handleRelocatePin}
            />
          )}
          {activeTab === 'vision' && (
            <VisualIntelPanel
              mediaKind={mediaKind}
              mediaFileName={mediaFileName}
              mediaPreviewUrl={mediaPreviewUrl}
              frames={frames}
              totalBytes={totalBytes}
              avgMotionScore={avgMotionScore}
              mediaError={mediaError}
              isProcessingMedia={isProcessingMedia}
              vision={vision}
              onFileSelected={handleFileSelected}
              onClearMedia={handleClearMedia}
            />
          )}
          {activeTab === 'dispatch' && (
            <RescueDispatchPanel
              hazard={activeHazard}
              inventory={inventory}
              incidentMeta={incidentMeta}
              dispatch={dispatch}
              vision={vision}
              onUpdateInventory={handleUpdateInventory}
              onUpdateIncidentMeta={setIncidentMeta}
            />
          )}
          {activeTab === 'isro' && (
            <IsroAuditPanel isro={isro} audit={audit} />
          )}
        </div>
      </main>
    </div>
  );
}
