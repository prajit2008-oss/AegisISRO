'use client';

import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Minus,
  Plus,
  ShieldAlert,
  Truck,
} from 'lucide-react';
import { getSpecsForHazard } from '@/lib/hazardResources';
import type {
  DispatchAgentOutput,
  HazardType,
  IncidentMetadata,
  ResourceInventory,
  ResourceKey,
  VisionAgentOutput,
} from '@/lib/types';

interface RescueDispatchPanelProps {
  hazard: HazardType;
  inventory: ResourceInventory;
  incidentMeta: IncidentMetadata;
  dispatch: DispatchAgentOutput | null;
  vision: VisionAgentOutput | null;
  onUpdateInventory: (key: ResourceKey, nextValue: number) => void;
  onUpdateIncidentMeta: (next: IncidentMetadata) => void;
}

const ALL_RESOURCE_META: { key: ResourceKey; label: string; step: number }[] = [
  { key: 'rescueBoats', label: 'Rescue Boats', step: 1 },
  { key: 'fireTenders', label: 'Fire Engines', step: 1 },
  { key: 'waterTankers', label: 'Water Tankers', step: 1 },
  { key: 'excavators', label: 'Excavators / Diggers', step: 1 },
  { key: 'ambulances', label: 'Ambulances', step: 1 },
  { key: 'medicalTeams', label: 'Medical Teams', step: 1 },
  { key: 'reliefKits', label: 'Food & Relief Kits', step: 25 },
];

export function RescueDispatchPanel({
  hazard,
  inventory,
  incidentMeta,
  dispatch,
  vision,
  onUpdateInventory,
  onUpdateIncidentMeta,
}: RescueDispatchPanelProps) {
  const matchedSpecs = getSpecsForHazard(hazard);
  const matchedKeys = new Set(matchedSpecs.map((s) => s.resourceKey));
  const sortedResources = [
    ...ALL_RESOURCE_META.filter((m) => matchedKeys.has(m.key)),
    ...ALL_RESOURCE_META.filter((m) => !matchedKeys.has(m.key)),
  ];

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Left: Available Equipment & Officer Notes */}
      <section className="space-y-4 lg:col-span-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="border-b border-slate-100 pb-3">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-700">
              Your Local Resources
            </span>
            <h2 className="mt-0.5 text-base font-bold text-slate-900">
              Available Units ({hazard})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Highlighted items are needed for {hazard.toLowerCase()}. Adjust counts to check shortages.
            </p>
          </div>

          <div className="mt-4 space-y-2.5">
            {sortedResources.map((item) => {
              const isMatched = matchedKeys.has(item.key);
              const val = inventory[item.key];
              return (
                <div
                  key={item.key}
                  className={`flex items-center justify-between rounded-lg border px-3 py-2 ${
                    isMatched
                      ? 'border-sky-200 bg-sky-50/50'
                      : 'border-slate-200 bg-slate-50/40'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                    <span>{item.label}</span>
                    {isMatched && (
                      <span className="rounded bg-sky-600 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
                        Needed
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={`Decrease ${item.label}`}
                      onClick={() =>
                        onUpdateInventory(item.key, Math.max(0, val - item.step))
                      }
                      className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <input
                      type="number"
                      min={0}
                      max={item.key === 'reliefKits' ? 50000 : 500}
                      value={val}
                      aria-label={item.label}
                      onChange={(e) => {
                        const num = Number(e.target.value);
                        if (Number.isFinite(num)) {
                          onUpdateInventory(item.key, Math.max(0, Math.round(num)));
                        }
                      }}
                      className="w-14 rounded-md border border-slate-300 bg-white py-1 text-center text-xs font-bold text-slate-900"
                    />
                    <button
                      type="button"
                      aria-label={`Increase ${item.label}`}
                      onClick={() =>
                        onUpdateInventory(item.key, val + item.step)
                      }
                      className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
            <ClipboardCheck className="h-4 w-4 text-sky-600" />
            <h2 className="text-sm font-bold text-slate-900">
              Officer Sign-Off Notes
            </h2>
          </div>

          <div className="mt-3 space-y-2.5">
            <div>
              <label
                htmlFor="duty-officer-input"
                className="block text-[11px] font-medium text-slate-600"
              >
                Officer Name
              </label>
              <input
                id="duty-officer-input"
                type="text"
                value={incidentMeta.dutyOfficer}
                onChange={(e) =>
                  onUpdateIncidentMeta({
                    ...incidentMeta,
                    dutyOfficer: e.target.value,
                  })
                }
                placeholder="Enter duty officer name"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="incident-status-select"
                className="block text-[11px] font-medium text-slate-600"
              >
                Current Status
              </label>
              <select
                id="incident-status-select"
                value={incidentMeta.incidentStatus}
                onChange={(e) =>
                  onUpdateIncidentMeta({
                    ...incidentMeta,
                    incidentStatus: e.target.value as IncidentMetadata['incidentStatus'],
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-900"
              >
                <option value="Reported">Reported</option>
                <option value="Assessed">Verified</option>
                <option value="Dispatched">Teams Sent Out</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="field-notes-input"
                className="block text-[11px] font-medium text-slate-600"
              >
                Notes for PDF Report
              </label>
              <textarea
                id="field-notes-input"
                rows={2}
                value={incidentMeta.fieldNotes}
                onChange={(e) =>
                  onUpdateIncidentMeta({
                    ...incidentMeta,
                    fieldNotes: e.target.value,
                  })
                }
                placeholder="Add road closure details or instructions..."
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:bg-white focus:outline-none"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Right: Simple Action Plan & Shortages */}
      <section className="space-y-4 lg:col-span-8">
        {!dispatch ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <Truck className="mx-auto h-8 w-8 text-slate-400" />
            <h2 className="mt-3 text-sm font-semibold text-slate-900">
              Rescue Action Plan
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Set your available equipment on the left and click{' '}
              <span className="font-semibold text-sky-700">
                Analyze &amp; Plan Rescue
              </span>{' '}
              to build the team plan.
            </p>
          </div>
        ) : vision && !vision.isDisaster ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-6">
            <div className="flex items-center gap-2 text-sm font-bold text-rose-800">
              <ShieldAlert className="h-5 w-5 text-rose-600" />
              Stopped — No Disaster Found
            </div>
            <p className="mt-1 text-xs text-rose-700">
              {dispatch.commanderBrief}
            </p>
          </div>
        ) : (
          <>
            {/* Brief & Risk Score */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-700">
                    Action Summary
                  </span>
                  <h2 className="mt-0.5 text-base font-bold text-slate-900">
                    {dispatch.hazardType} Rescue Plan
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-bold text-slate-800">
                    Risk Score: {dispatch.overallRiskScore}/100
                  </span>
                  <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">
                    Priority: {dispatch.priorityLevel}
                  </span>
                </div>
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-slate-700">
                {dispatch.commanderBrief}
              </p>

              {dispatch.riskFormulaBreakdown.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {dispatch.riskFormulaBreakdown.map((item, idx) => (
                    <span
                      key={idx}
                      className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Extra Equipment Needed */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Extra Equipment Needed (Shortage Check)
              </h3>
              {dispatch.shortages.length === 0 ? (
                <div className="mt-3 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-medium text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  You have enough equipment available for this {dispatch.hazardType.toLowerCase()}.
                </div>
              ) : (
                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {dispatch.shortages.map((s) => (
                    <div
                      key={s.resourceKey}
                      className="rounded-lg border border-rose-200 bg-rose-50/70 p-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-xs font-bold text-rose-900">
                          <AlertTriangle className="h-4 w-4 text-rose-600" />
                          {s.resourceLabel}
                        </span>
                        <span className="rounded bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
                          Need {s.deficit} more
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] text-rose-800">
                        Need {s.required} total · Only {s.available} ready
                      </div>
                      <p className="mt-1 text-[11px] text-rose-700">
                        {s.mitigation}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Teams to Send */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Teams &amp; Equipment to Send ({dispatch.orders.length})
              </h3>
              <div className="mt-3 space-y-2.5">
                {dispatch.orders.map((order) => (
                  <div
                    key={order.orderId}
                    className="rounded-lg border border-slate-200 bg-slate-50/50 p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-900">
                          Send {order.unitsAssigned}x {order.unitType}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-[11px]">
                        <span className="font-medium text-slate-600">
                          {order.distanceKm.toFixed(1)} km · ~{order.etaMin} min drive
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 font-semibold ${
                            order.priority === 'Immediate'
                              ? 'bg-rose-100 text-rose-800'
                              : order.priority === 'High'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-sky-100 text-sky-800'
                          }`}
                        >
                          {order.priority}
                        </span>
                      </div>
                    </div>
                    <div className="mt-1 text-xs font-medium text-slate-700">
                      From: {order.originHubName}
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      {order.instructions}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
