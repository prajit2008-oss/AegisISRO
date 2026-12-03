'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import DispatchPlanTab from '@/components/DispatchPlanTab';
import HeaderBar, { type ActiveTabId } from '@/components/HeaderBar';
import SituationMapTab from '@/components/SituationMapTab';
import VisualIntelTab from '@/components/VisualIntelTab';
import { downloadExecutivePdf } from '@/lib/pdfExport';
import {
  DEFAULT_INVENTORY,
  getBaselineHubsForCoords,
  ZONE_PRESETS,
} from '@/lib/presets';
import type {
  Coordinates,
  DispatchPlan,
  ResourceInventory,
  TelemetryResponse,
  VisualAssessment,
  ZonePresetId,
} from '@/types/aegis';

function createInitialTelemetry(): TelemetryResponse {
  const first = ZONE_PRESETS[0]!;
  const baseline = getBaselineHubsForCoords(first.center);
  return {
    zoneName: first.name,
    center: first.center,
    weather: {
      temperatureC: 29.0,
      precipitationMm: 0.0,
      windSpeedKmh: 12.0,
      condition: 'Syncing Live Weather...',
      source: 'Open-Meteo Live',
      updatedAt: new Date().toISOString(),
    },
    hubs: baseline?.hubs ?? [],
    hubsSource: 'Verified Baseline Directory',
    routes: baseline?.routes ?? [],
  };
}

/**
 * Primary single-page District Emergency Operations Center workspace uniting
 * Situation Map, Visual Intel, Dispatch Plan, and Executive PDF reporting.
 */
export default function AegisResponseWorkspace() {
  const [activeTab, setActiveTab] = useState<ActiveTabId>('map');
  const [selectedPreset, setSelectedPreset] =
    useState<ZonePresetId>('chennai-flood');
  const [telemetry, setTelemetry] = useState<TelemetryResponse>(
    createInitialTelemetry
  );
  const [loadingTelemetry, setLoadingTelemetry] = useState<boolean>(false);
  const [assessment, setAssessment] = useState<VisualAssessment | null>(null);
  const [inventory, setInventory] =
    useState<ResourceInventory>(DEFAULT_INVENTORY);
  const [dispatchPlan, setDispatchPlan] = useState<DispatchPlan | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(id);
  }, [toast]);

  const loadTelemetry = useCallback(async (coords: Coordinates, zoneName: string) => {
    setLoadingTelemetry(true);
    try {
      const qs = new URLSearchParams({
        lat: String(coords.lat),
        lon: String(coords.lon),
        zone: zoneName,
      });
      const res = await fetch(`/api/telemetry?${qs.toString()}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as TelemetryResponse;
      setTelemetry(data);
    } catch {
      // Keep consistent mathematical baseline if offline
      const baseline = getBaselineHubsForCoords(coords);
      setTelemetry((prev) => ({
        ...prev,
        zoneName,
        center: coords,
        hubs: baseline?.hubs ?? [],
        routes: baseline?.routes ?? [],
      }));
    } finally {
      setLoadingTelemetry(false);
    }
  }, []);

  useEffect(() => {
    const first = ZONE_PRESETS[0]!;
    void loadTelemetry(first.center, first.name);
  }, [loadTelemetry]);

  const handleSelectPreset = (id: ZonePresetId) => {
    setSelectedPreset(id);
    setDispatchPlan(null);
    const preset = ZONE_PRESETS.find((p) => p.id === id) ?? ZONE_PRESETS[0]!;
    void loadTelemetry(preset.center, preset.name);
  };

  const handleRelocateIncident = useCallback(
    (coords: Coordinates) => {
      setSelectedPreset('custom-pin');
      setDispatchPlan(null);
      const customName = `Custom Incident (${coords.lat.toFixed(4)}, ${coords.lon.toFixed(4)})`;
      void loadTelemetry(coords, customName);
      showToast(`Relocated incident pin to ${coords.lat.toFixed(4)}, ${coords.lon.toFixed(4)}.`);
    },
    [loadTelemetry, showToast]
  );

  const handleExportPdf = () => {
    const fileName = downloadExecutivePdf({
      telemetry,
      assessment,
      inventory,
      dispatchPlan,
    });
    showToast(`Downloaded Executive PDF Report: ${fileName}`);
  };

  const statusNote = assessment
    ? `Visual Intel Ready (${assessment.hazardType})`
    : `${telemetry.hubs.length} Hubs & Weather Synced`;

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900">
      <HeaderBar
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        selectedPreset={selectedPreset}
        onSelectPreset={handleSelectPreset}
        coordinates={telemetry.center}
        loadingTelemetry={loadingTelemetry}
        statusNote={statusNote}
        onExportPdf={handleExportPdf}
      />

      <main className="mx-auto max-w-[1380px] space-y-5 px-4 py-5 sm:px-6">
        {toast && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800"
          >
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              {toast}
            </span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="rounded px-2 py-0.5 text-[11px] font-semibold hover:bg-emerald-100"
            >
              Dismiss
            </button>
          </div>
        )}

        <section
          role="tabpanel"
          id="panel-map"
          aria-labelledby="tab-map"
          hidden={activeTab !== 'map'}
        >
          <SituationMapTab
            telemetry={telemetry}
            isVisible={activeTab === 'map'}
            onRelocateIncident={handleRelocateIncident}
          />
        </section>

        <section
          role="tabpanel"
          id="panel-visual"
          aria-labelledby="tab-visual"
          hidden={activeTab !== 'visual'}
        >
          <VisualIntelTab
            telemetry={telemetry}
            assessment={assessment}
            onAssessmentComplete={(res) => {
              setAssessment(res);
              setDispatchPlan(null);
            }}
            onFeedback={showToast}
          />
        </section>

        <section
          role="tabpanel"
          id="panel-dispatch"
          aria-labelledby="tab-dispatch"
          hidden={activeTab !== 'dispatch'}
        >
          <DispatchPlanTab
            telemetry={telemetry}
            assessment={assessment}
            inventory={inventory}
            onChangeInventory={(next) => {
              setInventory(next);
              setDispatchPlan(null);
            }}
            plan={dispatchPlan}
            onPlanGenerated={setDispatchPlan}
            onFeedback={showToast}
          />
        </section>
      </main>
    </div>
  );
}
