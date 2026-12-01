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
 * Interactive UAV GNSS, gimbal orientation, and camera intrinsic controls.
 */
export default function UavTelemetrySidebar({
  uavTelemetry,
  onChangeTelemetry,
  intrinsics,
  onChangeIntrinsics,
}: UavTelemetrySidebarProps) {
  return (
    <aside className="space-y-3 rounded-xl border border-slate-700 bg-slate-900/90 p-4 lg:col-span-4">
      <h3 className="text-sm font-semibold text-slate-100">
        UAV GNSS &amp; Gimbal Telemetry
      </h3>
      <p className="text-xs text-slate-300">
        Adjusting altitude or gimbal angles immediately re-projects all bounding
        boxes via the 3D pinhole matrix.
      </p>

      <div className="space-y-3 text-xs">
        <div>
          <label
            htmlFor="uav-alt-slider"
            className="flex justify-between text-slate-200"
          >
            <span>Altitude AGL</span>
            <span className="font-mono text-cyan-300">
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
            aria-valuetext={`${uavTelemetry.altAGL} meters above ground level`}
            onChange={(e) =>
              onChangeTelemetry({
                ...uavTelemetry,
                altAGL: Number(e.target.value),
              })
            }
            className="mt-1 w-full accent-cyan-400"
          />
        </div>

        <div>
          <label
            htmlFor="uav-pitch-slider"
            className="flex justify-between text-slate-200"
          >
            <span>Gimbal Pitch (-90° Nadir)</span>
            <span className="font-mono text-cyan-300">
              {uavTelemetry.pitchDeg}°
            </span>
          </label>
          <input
            id="uav-pitch-slider"
            type="range"
            min={-90}
            max={-35}
            step={1}
            value={uavTelemetry.pitchDeg}
            aria-valuetext={`${uavTelemetry.pitchDeg} degrees`}
            onChange={(e) =>
              onChangeTelemetry({
                ...uavTelemetry,
                pitchDeg: Number(e.target.value),
              })
            }
            className="mt-1 w-full accent-cyan-400"
          />
        </div>

        <div>
          <label
            htmlFor="uav-yaw-slider"
            className="flex justify-between text-slate-200"
          >
            <span>Heading Yaw (0° North)</span>
            <span className="font-mono text-cyan-300">
              {uavTelemetry.yawDeg}°
            </span>
          </label>
          <input
            id="uav-yaw-slider"
            type="range"
            min={0}
            max={359}
            step={5}
            value={uavTelemetry.yawDeg}
            aria-valuetext={`${uavTelemetry.yawDeg} degrees`}
            onChange={(e) =>
              onChangeTelemetry({
                ...uavTelemetry,
                yawDeg: Number(e.target.value),
              })
            }
            className="mt-1 w-full accent-cyan-400"
          />
        </div>

        <div>
          <label
            htmlFor="uav-roll-slider"
            className="flex justify-between text-slate-200"
          >
            <span>Gimbal Roll</span>
            <span className="font-mono text-cyan-300">
              {uavTelemetry.rollDeg}°
            </span>
          </label>
          <input
            id="uav-roll-slider"
            type="range"
            min={-15}
            max={15}
            step={0.5}
            value={uavTelemetry.rollDeg}
            aria-valuetext={`${uavTelemetry.rollDeg} degrees`}
            onChange={(e) =>
              onChangeTelemetry({
                ...uavTelemetry,
                rollDeg: Number(e.target.value),
              })
            }
            className="mt-1 w-full accent-cyan-400"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label
              htmlFor="uav-lat-input"
              className="block text-[11px] text-slate-300"
            >
              GNSS Latitude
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
              className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-slate-100"
            />
          </div>
          <div>
            <label
              htmlFor="uav-lon-input"
              className="block text-[11px] text-slate-300"
            >
              GNSS Longitude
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
              className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-[11px] text-slate-100"
            />
          </div>
        </div>

        <div className="rounded-lg border border-slate-700 bg-slate-950/70 p-3 text-[11px] text-slate-300 space-y-2">
          <div className="text-cyan-400 font-semibold font-mono">
            Camera Intrinsics (1280&times;720)
          </div>
          <div className="grid grid-cols-3 gap-2">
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
                <label htmlFor={`cam-${field}`} className="block text-slate-300">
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
                  className="mt-0.5 w-full rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono text-slate-100"
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
}
