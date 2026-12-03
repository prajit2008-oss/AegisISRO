'use client';

import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Radar,
  Satellite,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { AuditAgentOutput, IsroAgentOutput } from '@/lib/types';

interface IsroAuditPanelProps {
  isro: IsroAgentOutput | null;
  audit: AuditAgentOutput | null;
}

export function IsroAuditPanel({ isro, audit }: IsroAuditPanelProps) {
  if (!isro || !audit) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
        <Satellite className="mx-auto h-8 w-8 text-slate-400" />
        <h2 className="mt-3 text-sm font-semibold text-slate-900">
          ISRO DMSP Tasking &amp; Grounding Audit
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Click <span className="font-semibold text-sky-700">Run 5-Agent Pipeline</span> above to
          compute cloud-gated ISRO satellite tasking and cross-agent mathematical verification.
        </p>
      </div>
    );
  }

  let verdictColor = 'border-emerald-200 bg-emerald-50 text-emerald-800';
  let VerdictIcon = CheckCircle2;
  if (audit.auditorVerdict === 'NON_DISASTER_HALT') {
    verdictColor = 'border-rose-200 bg-rose-50 text-rose-800';
    VerdictIcon = XCircle;
  } else if (audit.auditorVerdict === 'WARNING') {
    verdictColor = 'border-amber-200 bg-amber-50 text-amber-800';
    VerdictIcon = AlertTriangle;
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Agent 4: ISRO Satellite Tasking */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-700">
              Agent 4 • ISRO DMSP Satellite Tasking
            </span>
            <h2 className="mt-0.5 text-base font-bold text-slate-900">
              {isro.primarySatellite}
            </h2>
            <p className="text-xs text-slate-500">
              Backup Constellation: {isro.secondarySatellite}
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold ${
              isro.cloudPenetrationNeeded
                ? 'border-sky-200 bg-sky-50 text-sky-800'
                : 'border-slate-200 bg-slate-50 text-slate-700'
            }`}
          >
            {isro.cloudPenetrationNeeded ? (
              <Radar className="h-3.5 w-3.5" />
            ) : (
              <Cloud className="h-3.5 w-3.5" />
            )}
            {isro.cloudPenetrationNeeded ? 'All-Weather SAR' : 'Optical + Thermal'}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2.5">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
            <div className="text-[11px] text-slate-500">Live Cloud Cover</div>
            <div className="mt-0.5 text-sm font-bold text-slate-900">
              {isro.cloudCoverPct}%
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
            <div className="text-[11px] text-slate-500">Sensor Mode</div>
            <div className="mt-0.5 truncate text-sm font-bold text-slate-900">
              {isro.sensorMode}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
            <div className="text-[11px] text-slate-500">Priority Swath</div>
            <div className="mt-0.5 text-sm font-bold text-slate-900">
              {isro.swathPriorityKm2} km²
            </div>
          </div>
        </div>

        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
          <div className="text-xs font-semibold text-slate-800">
            Tasking Decision Rationale
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            {isro.taskingRationale}
          </p>
        </div>

        <div className="mt-4">
          <div className="text-xs font-semibold text-slate-800">
            Recommended Orbital Passes &amp; Products
          </div>
          <ul className="mt-1.5 space-y-1.5">
            {isro.recommendedPasses.map((passText, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2 rounded-md border border-slate-100 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700"
              >
                <Satellite className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600" />
                <span>{passText}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Agent 5: Hallucination & Consistency Audit */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
              Agent 5 • Cross-Agent Verification
            </span>
            <h2 className="mt-0.5 text-base font-bold text-slate-900">
              Grounding &amp; Hallucination Audit
            </h2>
            <p className="text-xs text-slate-500">
              Deterministic check across Vision, Map Telemetry &amp; Dispatch
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold ${verdictColor}`}
          >
            <VerdictIcon className="h-3.5 w-3.5" />
            {audit.auditorVerdict} ({audit.groundedScorePct}%)
          </span>
        </div>

        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Audit Summary
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            {audit.summary}
          </p>
        </div>

        <div className="mt-4 space-y-2">
          <div className="text-xs font-semibold text-slate-800">
            Verification Checks
          </div>
          {audit.consistencyChecks.map((check, idx) => (
            <div
              key={idx}
              className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-white p-2.5"
            >
              {check.passed ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              )}
              <div>
                <div className="text-xs font-semibold text-slate-900">
                  {check.checkName}
                </div>
                <div className="text-xs text-slate-600">{check.detail}</div>
              </div>
            </div>
          ))}
        </div>

        {audit.hallucinationFlags.length > 0 && (
          <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3">
            <div className="text-xs font-semibold text-rose-800">
              Audit Flags Raised
            </div>
            <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-rose-700">
              {audit.hallucinationFlags.map((flag, idx) => (
                <li key={idx}>{flag}</li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
