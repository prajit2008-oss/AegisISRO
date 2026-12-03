'use client';

import React from 'react';
import { Satellite } from 'lucide-react';
import { ISRO_DMSP_MISSIONS } from '@/lib/presets';

/** Displays ISRO Disaster Management Support Programme (DMSP) satellite integration cards. */
export default function IsroDmspSection() {
  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
      <div className="flex items-center gap-2">
        <Satellite className="h-4 w-4 text-indigo-600" aria-hidden="true" />
        <h3 className="text-sm font-semibold text-slate-900">
          ISRO Disaster Management Support Programme (DMSP) Architecture
        </h3>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {ISRO_DMSP_MISSIONS.map((m) => (
          <div
            key={m.satellite}
            className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs"
          >
            <div className="font-bold text-sky-700">{m.satellite}</div>
            <div className="font-medium text-slate-500">
              {m.sensor} &bull; {m.swathResolution}
            </div>
            <p className="text-slate-700">{m.dmspRole}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
