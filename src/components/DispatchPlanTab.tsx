'use client';

import React, { useState } from 'react';
import {
  AlertTriangle,
  ClipboardCheck,
  Play,
  RefreshCw,
  Truck,
} from 'lucide-react';
import type {
  DispatchPlan,
  ResourceInventory,
  TelemetryResponse,
  VisualAssessment,
} from '@/types/aegis';

interface DispatchPlanTabProps {
  telemetry: TelemetryResponse;
  assessment: VisualAssessment | null;
  inventory: ResourceInventory;
  onChangeInventory: (next: ResourceInventory) => void;
  plan: DispatchPlan | null;
  onPlanGenerated: (plan: DispatchPlan) => void;
  onFeedback: (message: string) => void;
}

/**
 * Tab 3: Field resource planner generating mathematically verified emergency
 * deployment orders tied strictly to mapped hubs and exact resource shortages.
 */
export default function DispatchPlanTab({
  telemetry,
  assessment,
  inventory,
  onChangeInventory,
  plan,
  onPlanGenerated,
  onFeedback,
}: DispatchPlanTabProps) {
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleGenerate = async () => {
    setGenerating(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/dispatch-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          zoneName: telemetry.zoneName,
          lat: telemetry.center.lat,
          lon: telemetry.center.lon,
          weather: telemetry.weather,
          hubs: telemetry.hubs,
          visualAssessment: assessment,
          inventory,
        }),
      });

      const raw = await res.text();
      let parsed: { plan?: DispatchPlan; error?: string } | null = null;
      try {
        parsed = JSON.parse(raw) as { plan?: DispatchPlan; error?: string };
      } catch {
        throw new Error(`Unexpected response from server (HTTP ${res.status}).`);
      }

      if (!res.ok || !parsed?.plan) {
        throw new Error(parsed?.error ?? `Dispatch API error (HTTP ${res.status}).`);
      }

      onPlanGenerated(parsed.plan);
      onFeedback(
        `Dispatch plan generated (${parsed.plan.orders.length} order(s), ${parsed.plan.shortages.length} shortage(s)).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setGenerating(false);
    }
  };

  const fields: Array<{
    key: keyof ResourceInventory;
    label: string;
    max: number;
    step: number;
  }> = [
    { key: 'rescueBoats', label: 'Rescue Boats', max: 100, step: 1 },
    { key: 'ambulances', label: 'Ambulances', max: 100, step: 1 },
    { key: 'medicalTeams', label: 'Medical Teams', max: 100, step: 1 },
    { key: 'reliefKits', label: 'Relief Kits', max: 10000, step: 25 },
  ];

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Left: Available Resource Inputs + Generate CTA */}
      <aside className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-4 space-y-4">
        <div className="flex items-center gap-2">
          <Truck className="h-4 w-4 text-sky-600" aria-hidden="true" />
          <h2 className="text-sm font-bold text-slate-900">
            Available Field Resources
          </h2>
        </div>
        <p className="text-xs text-slate-500">
          Enter ready units in this district. Orders and shortage gaps calculate cleanly against these exact counts.
        </p>

        <div className="space-y-3 text-xs">
          {fields.map(({ key, label, max, step }) => (
            <div key={key}>
              <label
                htmlFor={`res-${key}`}
                className="flex justify-between font-medium text-slate-700"
              >
                <span>{label}</span>
                <span className="font-mono font-bold tabular-nums text-sky-700">
                  {inventory[key]}
                </span>
              </label>
              <div className="mt-1 flex items-center gap-2">
                <input
                  id={`res-${key}`}
                  type="range"
                  min={0}
                  max={max}
                  step={step}
                  value={inventory[key]}
                  onChange={(e) =>
                    onChangeInventory({
                      ...inventory,
                      [key]: Number(e.target.value),
                    })
                  }
                  className="flex-1 accent-sky-600"
                />
                <input
                  type="number"
                  aria-label={`${label} count`}
                  min={0}
                  max={max}
                  value={inventory[key]}
                  onChange={(e) => {
                    const n = Math.max(0, Math.min(max, Number(e.target.value) || 0));
                    onChangeInventory({ ...inventory, [key]: Math.round(n) });
                  }}
                  className="w-16 rounded-md border border-slate-300 bg-slate-50 px-2 py-1 text-right font-mono tabular-nums text-slate-900"
                />
              </div>
            </div>
          ))}
        </div>

        <button
          type="button"
          disabled={generating}
          onClick={handleGenerate}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-xs font-bold text-white shadow-2xs hover:bg-sky-700 disabled:opacity-50"
        >
          {generating ? (
            <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Play className="h-4 w-4" aria-hidden="true" />
          )}
          {generating ? 'Building Rescue Plan...' : 'Generate Dispatch Plan'}
        </button>

        {errorMsg && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700"
          >
            {errorMsg}
          </div>
        )}
      </aside>

      {/* Right: Commander Brief, Orders & Shortage Check */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs lg:col-span-8 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
            <h2 className="text-base font-bold text-slate-900">
              Actionable Rescue Dispatch Plan
            </h2>
          </div>

          {plan && (
            <div className="flex items-center gap-2 text-xs">
              <span
                className={`rounded-full border px-3 py-0.5 font-bold ${
                  plan.priorityLevel === 'Critical'
                    ? 'border-red-200 bg-red-50 text-red-700'
                    : plan.priorityLevel === 'Severe'
                      ? 'border-amber-200 bg-amber-50 text-amber-800'
                      : 'border-sky-200 bg-sky-50 text-sky-700'
                }`}
              >
                Risk {plan.overallRiskScore}/100 ({plan.priorityLevel})
              </span>
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                {plan.engineUsed}
              </span>
            </div>
          )}
        </div>

        {!plan ? (
          <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-xs text-slate-500">
            Set available boats, ambulances, medical teams, and relief kits on the left, then click <strong>Generate Dispatch Plan</strong> to assign emergency units from the closest mapped staging hubs.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-lg border border-sky-200 bg-sky-50 p-3.5 text-xs text-sky-950 leading-relaxed">
              <strong>Commander Brief:</strong> {plan.commanderBrief}
            </div>

            <div className="space-y-3">
              {plan.orders.map((ord) => (
                <article
                  key={ord.orderId}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-slate-900">
                      <span className="mr-2 rounded bg-sky-100 px-2 py-0.5 font-mono text-sky-800">
                        {ord.orderId}
                      </span>
                      {ord.unitsAssigned}x {ord.unitType}
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                          ord.priority === 'Immediate'
                            ? 'border-red-200 bg-red-50 text-red-700'
                            : ord.priority === 'High'
                              ? 'border-amber-200 bg-amber-50 text-amber-800'
                              : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        {ord.priority}
                      </span>
                      <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono font-semibold tabular-nums text-emerald-700">
                        {ord.distanceKm} km &bull; ETA {ord.etaMin} min
                      </span>
                    </div>
                  </div>

                  <div className="text-slate-700">
                    <strong>Staging Hub:</strong> {ord.originHubName} (
                    {ord.originCategory.replace('_', ' ')})
                  </div>
                  <p className="rounded-lg border border-slate-200 bg-white p-2.5 text-slate-700">
                    {ord.instructions}
                  </p>
                </article>
              ))}
            </div>

            {plan.shortages.length > 0 && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs space-y-2">
                <div className="flex items-center gap-2 font-bold text-amber-900">
                  <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
                  Resource Shortages Flagged ({plan.shortages.length})
                </div>
                <ul className="space-y-1.5 text-amber-950">
                  {plan.shortages.map((sh) => (
                    <li
                      key={sh.resource}
                      className="rounded-lg border border-amber-200 bg-white px-3 py-2"
                    >
                      <strong>{sh.resource}:</strong> Need{' '}
                      <span className="font-mono">{sh.required}</span>, Available{' '}
                      <span className="font-mono">{sh.available}</span> &rarr;{' '}
                      <span className="font-bold text-red-700">
                        Shortfall {sh.deficit}
                      </span>
                      . <span className="text-slate-600">{sh.mitigation}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
