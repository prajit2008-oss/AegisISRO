'use client';

import React from 'react';
import type { CameraIntrinsics, UAVTelemetry } from '@/types/aegis';

interface UavTelemetrySidebarProps {
  uavTelemetry: UAVTelemetry;
  onChangeTelemetry: (next: UAVTelemetry) => void;
  intrinsics: CameraIntrinsics;
  onChangeIntrinsics: React.Dispatch<React.SetStateAction<CameraIntrinsics>>;
}

/**
 * Light-mode Drone flight position & camera angle sidebar with collapsible lens calibration.
 */
export default function UavTelemetrySidebar({
  uavTelemetry,
  onChangeTelemetry,
  intrinsics,
  onChangeIntrinsics,
}: UavTelemetrySidebarProps) {
  return (
    <aside className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs lg:col-span-4">
      <div>
        <h3 className="text-sm font-semibold text-slate-900">
          Drone Position &amp; Camera Angle
        </h3>
        <p className="mt-0.5 text-xs text-slate-500">
          Maps spotted targets from video pixels onto GPS coordinates.
        </p>
      </div>

      <div className="space-y-3.5 text-xs">
        <div>
          <label
            htmlFor="uav-alt-slider"
            className="flex justify-between font-medium text-slate-700"
          >
            <span>Drone Altitude (Height)</span>
            <span className="font-mono font-semibold tabular-nums text-sky-700">
              {uavTelemetry.altAGL} m
            </span>
          </label>
          <input
            id="uav-alt-slider"
            type="range"
            min={30}
            max={150}
            step={5}
            value={uavTelemetry.altAGL}
            aria-valuetext={`${uavTelemetry.altAGL} meters above ground`}
            onChange={(e) =>
              onChangeTelemetry({
                ...uavTelemetry,
                altAGL: Number(e.target.value),
              })
            }
            className="mt-1.5 w-full accent-sky-600"
          />
        </div>

        <div>
          <label
            htmlFor="uav-pitch-slider"
            className="flex justify-between font-medium text-slate-700"
          >
            <span>Camera Tilt (-90&deg; Straight Down)</span>
            <span className="font-mono font-semibold tabular-nums text-sky-700">
              {uavTelemetry.pitchDeg}&deg;
            </span>
          </label>
          <input
            id="uav-pitch-slider"
            type="range"
            min={-90}
            max={-35}
            step={1}
            value={uavTelemetry.pitchDeg}
            aria-valuetext={`${uavTelemetry.pitchDeg} degrees tilt`}
            onChange={(e) =>
              onChangeTelemetry({
                ...uavTelemetry,
                pitchDeg: Number(e.target.value),
              })
            }
            className="mt-1.5 w-full accent-sky-600"
          />
        </div>

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <div>
            <label
              htmlFor="uav-lat-input"
              className="block text-[11px] font-medium text-slate-600"
            >
              Drone Latitude
            </label>
            <input
              id="uav-lat-input"
              type="number"
              step={0.0001}
              min={-90}
              max={90}
              value={uavTelemetry.lat}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (Number.isFinite(val) && val >= -90 && val <= 90) {
                  onChangeTelemetry({ ...uavTelemetry, lat: val });
                }
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] tabular-nums text-slate-900"
            />
          </div>
          <div>
            <label
              htmlFor="uav-lon-input"
              className="block text-[11px] font-medium text-slate-600"
            >
              Drone Longitude
            </label>
            <input
              id="uav-lon-input"
              type="number"
              step={0.0001}
              min={-180}
              max={180}
              value={uavTelemetry.lon}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (Number.isFinite(val) && val >= -180 && val <= 180) {
                  onChangeTelemetry({ ...uavTelemetry, lon: val });
                }
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] tabular-nums text-slate-900"
            />
          </div>
        </div>

        <details className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <summary className="cursor-pointer font-semibold text-slate-700 hover:text-sky-700">
            Advanced Orientation &amp; Lens Settings
          </summary>
          <div className="mt-3 space-y-3">
            <div>
              <label
                htmlFor="uav-yaw-slider"
                className="flex justify-between text-slate-700"
              >
                <span>Heading Yaw</span>
                <span className="font-mono font-semibold text-sky-700">
                  {uavTelemetry.yawDeg}&deg;
                </span>
              </label>
              <input
                id="uav-yaw-slider"
                type="range"
                min={0}
                max={359}
                step={5}
                value={uavTelemetry.yawDeg}
                onChange={(e) =>
                  onChangeTelemetry({
                    ...uavTelemetry,
                    yawDeg: Number(e.target.value),
                  })
                }
                className="mt-1 w-full accent-sky-600"
              />
            </div>

            <div>
              <label
                htmlFor="uav-roll-slider"
                className="flex justify-between text-slate-700"
              >
                <span>Gimbal Roll</span>
                <span className="font-mono font-semibold text-sky-700">
                  {uavTelemetry.rollDeg}&deg;
                </span>
              </label>
              <input
                id="uav-roll-slider"
                type="range"
                min={-15}
                max={15}
                step={0.5}
                value={uavTelemetry.rollDeg}
                onChange={(e) =>
                  onChangeTelemetry({
                    ...uavTelemetry,
                    rollDeg: Number(e.target.value),
                  })
                }
                className="mt-1 w-full accent-sky-600"
              />
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1 text-[11px]">
              {(
                [
                  ['fx', 'fx (px)', 100, 5000, 10],
                  ['fy', 'fy (px)', 100, 5000, 10],
                  ['k1', 'k1', -0.5, 0.5, 0.005],
                  ['cx', 'cx (px)', 0, 1280, 1],
                  ['cy', 'cy (px)', 0, 720, 1],
                ] as const
              ).map(([field, label, min, max, step]) => (
                <div key={field}>
                  <label htmlFor={`cam-${field}`} className="block text-slate-600">
                    {label}
                  </label>
                  <input
                    id={`cam-${field}`}
                    type="number"
                    min={min}
                    max={max}
                    step={step}
                    value={intrinsics[field]}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (
                        Number.isFinite(val) &&
                        (field === 'fx' || field === 'fy' ? val > 0 : true)
                      ) {
                        onChangeIntrinsics((prev) => ({
                          ...prev,
                          [field]: val,
                        }));
                      }
                    }}
                    className="mt-0.5 w-full rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-slate-900"
                  />
                </div>
              ))}
            </div>
          </div>
        </details>
      </div>
    </aside>
  );
}
