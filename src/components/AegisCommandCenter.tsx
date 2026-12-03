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
  callMicroAgent,
  executeFullAgentPipeline,
  fetchApiHealthSummary,
  fetchEnrichedScenarioContext,
  fetchLiveEventsFeed,
  fetchRoutesForGisContext,
  type ScenarioLoadParams,
} from '@/lib/clientPipelineRunner';
import {
  createFallbackTelemetry,
  createInitialDetections,
  createInitialGisContext,
  summarizeEngineState,
  type CommandHealthInfo,
} from '@/lib/commandDefaults';
import { triggerBrowserDownload } from '@/lib/exports';
import { buildPdfMissionReport } from '@/lib/pdfReport';
import {
  DEFAULT_RESOURCE_INVENTORY,
  SCENARIO_PRESETS,
} from '@/lib/presets';
import type {
  AgentName,
  DetectionRecord,
  LiveDisasterEvent,
  PipelineExecutionResult,
  ResourceInventory,
  RouteResult,
  UAVTelemetry,
  VerifiedGISContext,
} from '@/types/aegis';

const DisasterMap = dynamic(() => import('@/components/DisasterMap'), {
  ssr: false,
  loading: () => (
    <div className="flex h-[520px] items-center justify-center rounded-xl border border-slate-700 bg-slate-950 text-xs text-slate-300">
      Loading Interactive Situation Map...
    </div>
  ),
});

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
  const [healthInfo, setHealthInfo] = useState<CommandHealthInfo | null>(null);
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

  const loadScenarioContext = useCallback(async (params: ScenarioLoadParams) => {
    setLoadingContext(true);
    setErrorBanner(null);
    setStatusMessage(`Fetching live Open-Meteo & OSM GIS data for ${params.name}...`);

    try {
      const enriched = await fetchEnrichedScenarioContext(params);
      const nextTelemetry = createFallbackTelemetry(
        params.lat,
        params.lon,
        params.telemetryOverride
      );
      setGisContext(enriched);
      setUavTelemetry(nextTelemetry);
      setDetections(createInitialDetections(nextTelemetry));
      setPipeline(null);
      setRoutes(await fetchRoutesForGisContext(enriched));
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
  }, []);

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
    void fetchLiveEventsFeed().then((events) => {
      if (events.length > 0) setLiveEvents(events);
    });
    void fetchApiHealthSummary().then((summary) => {
      if (summary) setHealthInfo(summary);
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

  const handleRunFullPipeline = async () => {
    setRunningAgent('all');
    setErrorBanner(null);

    try {
      const result = await executeFullAgentPipeline(
        { gisContext, detections, routes, inventory },
        capturedFrame,
        (agent, msg) => {
          setRunningAgent(agent === 'vision' ? 'all' : agent);
          setStatusMessage(msg);
        }
      );
      setPipeline(result);
      showActionFeedback(
        `5-Agent Pipeline complete in ${result.totalLatencyMs}ms (${result.dispatch.engine}: ${result.dispatch.modelUsed}).`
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
      const result = await callMicroAgent<unknown>(
        agent,
        { gisContext, detections, routes, inventory },
        {
          visionOutput: pipeline?.vision.output,
          damageOutput: pipeline?.damage.output,
          spatialOutput: pipeline?.spatial.output,
          triageOutput: pipeline?.triage.output,
          uavFrameBase64: agent === 'vision' ? capturedFrame.base64 : undefined,
          uavFrameMimeType:
            agent === 'vision' ? capturedFrame.mimeType : undefined,
          bypassCache: true,
        }
      );
      setPipeline((prev) =>
        prev
          ? ({
              ...prev,
              [agent]: result,
              completedAt: new Date().toISOString(),
            } as PipelineExecutionResult)
          : prev
      );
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

  const handleDownloadPdfReport = useCallback(() => {
    const pdfBytes = buildPdfMissionReport({
      gisContext,
      detections,
      routes,
      inventory,
      pipeline,
    });
    const filename = `aegis-isro-mission-report-${gisContext.scenarioId}.pdf`;
    triggerBrowserDownload(pdfBytes, filename, 'application/pdf');
    showActionFeedback(`Downloaded PDF Mission Report (${filename}).`);
  }, [detections, gisContext, inventory, pipeline, routes, showActionFeedback]);

  const activeEngineSummary = useMemo(
    () => summarizeEngineState(pipeline, healthInfo),
    [pipeline, healthInfo]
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
        onDownloadPdfReport={handleDownloadPdfReport}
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
          className="space-y-4"
        >
          <TelemetrySummaryGrid
            gisContext={gisContext}
            loadingContext={loadingContext}
          />

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="lg:col-span-8">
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
            isActive={activeTab === 'vision'}
            gisContext={gisContext}
            uavTelemetry={uavTelemetry}
            onChangeTelemetry={setUavTelemetry}
            detections={detections}
            onUpdateDetections={setDetections}
            onCaptureFrameForAgent={handleCaptureFrame}
            onFocusMapLocation={handleFocusLocation}
            onDownloadPdfReport={handleDownloadPdfReport}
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
            onDownloadPdfReport={handleDownloadPdfReport}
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
