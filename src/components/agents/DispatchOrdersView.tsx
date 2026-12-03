'use client';

import React from 'react';
import { MapPin, Satellite, ShieldAlert } from 'lucide-react';
import type { PipelineExecutionResult } from '@/types/aegis';

interface DispatchOrdersViewProps {
  pipeline: PipelineExecutionResult | null;
  onFocusMapLocation: (lat: number, lon: number, label: string) => void;
}

/**
 * Light-mode view rendering Commander Brief, prioritized rescue orders,
 * resource shortage alerts, and ISRO satellite tasking notes.
 */
export default function DispatchOrdersView({
  pipeline,
  onFocusMapLocation,
}: DispatchOrdersViewProps) {
  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs lg:col-span-8">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-amber-600" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-slate-900">
            Priority Rescue Orders &amp; ISRO Satellite Tasking
          </h3>
        </div>
        {pipeline && (
          <span className="text-xs font-mono tabular-nums text-slate-500">
            Completed in {pipeline.totalLatencyMs} ms
          </span>
        )}
      </div>

      {!pipeline ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-xs text-slate-600">
          Click <strong>Run AI Assessment</strong> in the top header to synthesize damage reports, priority zone scores, and step-by-step rescue dispatch orders.
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs text-sky-950">
            <strong>Commander Brief:</strong>{' '}
            {pipeline.dispatch.output.mission_commander_brief}
          </div>

          <div className="space-y-3">
            {pipeline.dispatch.output.deployment_orders.map((order) => (
              <article
                key={order.order_id}
                className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-slate-900">
                    <span className="mr-2 rounded bg-sky-100 px-2 py-0.5 font-mono text-sky-800">
                      {order.order_id}
                    </span>
                    {order.units_assigned}x {order.unit_type}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono font-semibold tabular-nums text-emerald-700">
                      ETA {order.route_eta_min} min
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onFocusMapLocation(
                          order.target_coords[0],
                          order.target_coords[1],
                          `${order.order_id} -> ${order.target_zone_id}`
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-sky-700 hover:bg-sky-50"
                    >
                      <MapPin className="h-3 w-3" aria-hidden="true" />
                      View Target
                    </button>
                  </div>
                </div>

                <div className="text-slate-700">
                  <strong>Staging Origin:</strong> {order.origin_facility}{' '}
                  &rarr; <strong>{order.target_zone_id}</strong> (
                  {order.target_coords[0].toFixed(4)},{' '}
                  {order.target_coords[1].toFixed(4)})
                </div>

                <ul className="list-disc space-y-0.5 pl-5 text-slate-700">
                  {order.action_steps.map((stepText, idx) => (
                    <li key={idx}>{stepText}</li>
                  ))}
                </ul>

                <div className="rounded border border-slate-200 bg-white p-2.5 text-slate-700">
                  <strong className="text-amber-700">Why this priority:</strong>{' '}
                  {order.explainability_why}
                </div>
              </article>
            ))}
          </div>

          {pipeline.dispatch.output.unmet_resource_gaps.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <strong>Unmet Resource Gaps:</strong>
              <ul className="mt-1 list-disc pl-5">
                {pipeline.dispatch.output.unmet_resource_gaps.map(
                  (gap, idx) => (
                    <li key={idx}>{gap}</li>
                  )
                )}
              </ul>
            </div>
          )}

          <div className="flex items-start gap-2.5 rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-950">
            <Satellite
              className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600"
              aria-hidden="true"
            />
            <div>
              <strong>ISRO DMSP Satellite Tasking:</strong>{' '}
              {
                pipeline.dispatch.output
                  .isro_satellite_tasking_recommendation
              }
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
