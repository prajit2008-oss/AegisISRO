'use client';

import React from 'react';
import { MapPin, Satellite, ShieldAlert } from 'lucide-react';
import type { PipelineExecutionResult } from '@/types/aegis';

interface DispatchOrdersViewProps {
  pipeline: PipelineExecutionResult | null;
  onFocusMapLocation: (lat: number, lon: number, label: string) => void;
}

/**
 * Renders the Orchestrator Dispatch Commander Brief, prioritized deployment orders,
 * unmet resource gaps, and ISRO DMSP satellite tasking recommendations.
 */
export default function DispatchOrdersView({
  pipeline,
  onFocusMapLocation,
}: DispatchOrdersViewProps) {
  return (
    <section className="space-y-4 rounded-xl border border-slate-700 bg-slate-900/90 p-4 lg:col-span-8">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-amber-400" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-slate-100">
            Explainable Emergency Dispatch Orders &amp; ISRO Tasking
          </h3>
        </div>
        {pipeline && (
          <span className="text-xs font-mono text-slate-400">
            Pipeline Latency: {pipeline.totalLatencyMs} ms
          </span>
        )}
      </div>

      {!pipeline ? (
        <div className="rounded-lg border border-dashed border-slate-700 bg-slate-950/60 p-8 text-center text-xs text-slate-400">
          Click <strong>Run 5-Agent Pipeline</strong> to synthesize damage
          assessments, priority triage scores, and explainable deployment orders
          grounded in live GIS telemetry.
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 p-3 text-xs text-cyan-100">
            <strong>Mission Commander Brief:</strong>{' '}
            {pipeline.dispatch.output.mission_commander_brief}
          </div>

          <div className="space-y-3">
            {pipeline.dispatch.output.deployment_orders.map((order) => (
              <article
                key={order.order_id}
                className="space-y-2 rounded-xl border border-slate-700 bg-slate-950/80 p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-slate-100">
                    <span className="mr-2 rounded bg-cyan-500/20 px-2 py-0.5 font-mono text-cyan-300">
                      {order.order_id}
                    </span>
                    {order.units_assigned}x {order.unit_type}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-emerald-300">
                      ETA {order.route_eta_min} min
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onFocusMapLocation(
                          order.target_coords[0],
                          order.target_coords[1],
                          `${order.order_id} → ${order.target_zone_id}`
                        )
                      }
                      className="inline-flex items-center gap-1 rounded border border-cyan-500/40 bg-cyan-500/10 px-2 py-1 text-[11px] text-cyan-300 hover:bg-cyan-500/20"
                    >
                      <MapPin className="h-3 w-3" aria-hidden="true" />
                      View Target
                    </button>
                  </div>
                </div>

                <div className="text-slate-300">
                  <strong>Staging Origin:</strong> {order.origin_facility}{' '}
                  &rarr; <strong>{order.target_zone_id}</strong> (
                  {order.target_coords[0].toFixed(4)},{' '}
                  {order.target_coords[1].toFixed(4)})
                </div>

                <ul className="list-disc space-y-0.5 pl-5 text-slate-300">
                  {order.action_steps.map((stepText, idx) => (
                    <li key={idx}>{stepText}</li>
                  ))}
                </ul>

                <div className="rounded border border-slate-800 bg-slate-900/90 p-2 text-slate-300">
                  <strong className="text-amber-300">
                    Explainability Rationale:
                  </strong>{' '}
                  {order.explainability_why}
                </div>
              </article>
            ))}
          </div>

          {pipeline.dispatch.output.unmet_resource_gaps.length > 0 && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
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

          <div className="flex items-start gap-2.5 rounded-lg border border-indigo-500/40 bg-indigo-500/10 p-3 text-xs text-indigo-100">
            <Satellite
              className="mt-0.5 h-4 w-4 shrink-0 text-indigo-300"
              aria-hidden="true"
            />
            <div>
              <strong>ISRO DMSP Satellite Tasking Recommendation:</strong>{' '}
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
