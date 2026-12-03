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
          Satellite Selection &amp; Safety Checks
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Click <span className="font-semibold text-sky-700">Analyze &amp; Plan Rescue</span> above to
          see which ISRO satellite fits today&apos;s sky and verify the rescue plan.
        </p>
      </div>
    );
  }

  let verdictText = `All Checks Passed (${audit.groundedScorePct}%)`;
  let verdictColor = 'border-emerald-200 bg-emerald-50 text-emerald-800';
  let VerdictIcon = CheckCircle2;
  if (audit.auditorVerdict === 'NON_DISASTER_HALT') {
    verdictText = 'Stopped (Not a Disaster)';
    verdictColor = 'border-rose-200 bg-rose-50 text-rose-800';
    VerdictIcon = XCircle;
  } else if (audit.auditorVerdict === 'WARNING') {
    verdictText = `Needs Review (${audit.groundedScorePct}%)`;
    verdictColor = 'border-amber-200 bg-amber-50 text-amber-800';
    VerdictIcon = AlertTriangle;
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Satellite Plan */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-sky-700">
              ISRO Satellite Plan
            </span>
            <h2 className="mt-0.5 text-base font-bold text-slate-900">
              {isro.primarySatellite}
            </h2>
            <p className="text-xs text-slate-500">
              Backup: {isro.secondarySatellite}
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
            {isro.cloudPenetrationNeeded ? 'Cloud-Piercing Radar' : 'Clear-Sky Camera'}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2.5">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
            <div className="text-[11px] text-slate-500">Sky Clouds</div>
            <div className="mt-0.5 text-sm font-bold text-slate-900">
              {isro.cloudCoverPct}%
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
            <div className="text-[11px] text-slate-500">Scan Type</div>
            <div className="mt-0.5 truncate text-xs font-bold text-slate-900">
              {isro.cloudPenetrationNeeded ? 'Radar Scan' : 'Clear Photo'}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
            <div className="text-[11px] text-slate-500">Area Covered</div>
            <div className="mt-0.5 text-sm font-bold text-slate-900">
              {isro.swathPriorityKm2} sq km
            </div>
          </div>
        </div>

        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
          <div className="text-xs font-semibold text-slate-800">
            Why This Satellite Was Picked
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            {isro.taskingRationale}
          </p>
        </div>

        {isro.recommendedPasses.length > 0 && (
          <div className="mt-4">
            <div className="text-xs font-semibold text-slate-800">
              Planned Satellite Passes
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
        )}
      </section>

      {/* Safety & Accuracy Checks */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
              Safety &amp; Accuracy Checks
            </span>
            <h2 className="mt-0.5 text-base font-bold text-slate-900">
              Automatic Plan Verification
            </h2>
            <p className="text-xs text-slate-500">
              Confirms equipment, map locations, and weather match cleanly
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold ${verdictColor}`}
          >
            <VerdictIcon className="h-3.5 w-3.5" />
            {verdictText}
          </span>
        </div>

        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Result
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            {audit.summary}
          </p>
        </div>

        <div className="mt-4 space-y-2">
          <div className="text-xs font-semibold text-slate-800">
            What Was Verified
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
              Items Needing Review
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
