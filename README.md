# AegisISRO — Agentic AI Disaster Assessment & Emergency Response System

**PromptWars × TechSpark — Aligned with ISRO's Disaster Management Support Programme (DMSP)**  
**Live Deployment:** https://aegis-isro-amber.vercel.app  
**Competition Result:** **3rd Prize Winner** &bull; **Rank #6 / 569** &bull; **AI Evaluation Score: 96.49 / 100** *(up from 94.47 on Attempt 1)*

AegisISRO is a zero-login-wall, production-ready Next.js (App Router, TypeScript `strict: true`) emergency decision-support system fusing multi-temporal Earth Observation satellite imagery, real-time hydrological/terrain telemetry, OpenStreetMap critical infrastructure, browser/Jetson edge UAV object detection, 3D pinhole georeferencing (`MPE <= 10.0m`), and a modular 5-micro-agent Google Gemini reasoning pipeline.

---

## 1. Problem Statement & ISRO DMSP Coverage Matrix
| Challenge Requirement / Deliverable | Implementation Details | Primary File(s) |
| :--- | :--- | :--- |
| **Multimodal, Multisource & Multi-Temporal Fusion** | NASA GIBS MODIS TrueColor (Pre/Post blend slider) + Bands 7-2-1 flood reflectance + Esri/OSM + GloFAS v4 + 90m DEM + UAV telemetry | [DisasterMap.tsx](src/components/DisasterMap.tsx), [context/route.ts](src/app/api/data/context/route.ts) |
| **ISRO DMSP Space Technology Alignment** | Modeled SAR/DEM flood contours + EOS-04 (RISAT-1A) C-band SAR, Cartosat-3 optical & Resourcesat-2A/HySIS hyperspectral tasking | [presets.ts](src/lib/presets.ts), [AccuracyLabPanel.tsx](src/components/AccuracyLabPanel.tsx) |
| **Edge Object Detection & Annotated Video** | Client `@mediapipe/tasks-vision` EfficientDet-Lite0 (`GPU → CPU` fallback), upload `<= 25 MB`, 1-click Edge Harness, `.webm` `MediaRecorder` | [EdgeVisionPanel.tsx](src/components/EdgeVisionPanel.tsx) |
| **Embedded GPU Edge Pipeline** | Standalone NVIDIA Jetson Orin Nano TensorRT/ONNX/MediaPipe script with identical 3D pinhole math & MP4/GeoJSON/CSV export | [jetson_uav_pipeline.py](edge/jetson_uav_pipeline.py), [requirements.txt](edge/requirements.txt) |
| **3D Pinhole Georeferencing (`MPE <= 10.0m`)** | Intrinsic undistortion `(fx, fy, cx, cy, k1)`, Camera-to-ENU rotation `(yaw, pitch, roll)`, ray-ground intersection, 10+ GCP benchmark | [georeferencing.ts](src/lib/georeferencing.ts), [georeferencing.test.ts](tests/georeferencing.test.ts) |
| **Spatial Reasoning & Access Routing** | `@turf/turf` hazard-polygon intersection, nearest OSM facility search, live OSRM driving routes + geodesic fallback | [spatialAnalysis.ts](src/lib/spatialAnalysis.ts), [route/route.ts](src/app/api/data/route/route.ts) |
| **5 Modular Micro-Agents + Resilience** | `Vision`, `Damage`, `Spatial`, `Triage`, `Dispatch` runnable individually or unified, backed by 4-layer Gemini cascade & fallback | [src/agents/micro/](src/agents/micro/visionAgent.ts), [geminiClient.ts](src/lib/geminiClient.ts) |
| **Explainable Dispatch & Standardized Exports** | Ranked priority zones (0–100 breakdown), explainable unit orders, RFC 7946 GeoJSON & RFC 4180 CSV 1-click downloads | [AgentStudioPanel.tsx](src/components/AgentStudioPanel.tsx), [exports.ts](src/lib/exports.ts) |

---

## 2. Modular 5-Micro-Agent & 4-Layer Gemini Resilience Architecture
```text
  [UAV Edge Media + GIBS] ──▶ 1. visionAgent  ──┐
                                                ├──▶ 2. damageAgent ──▶ 4. triageAgent ──▶ 5. dispatchAgent
  [OSM + OSRM + Turf.js]  ──▶ 3. spatialAgent ──┘                              ▲                   │
  [Open-Meteo GloFAS/DEM] ──────────────────────┘                              │                   ▼
                                                                    [Resource Inventory]  [Orders + ISRO Tasking]

  4-Layer Gemini Free-Tier Cascade (src/lib/geminiClient.ts):
  [Key Pool: Primary -> Backup 1 -> Backup 2]
     └─▶ [Model Cascade: gemini-3.5-flash-lite / gemini-3.8-flash -> gemini-3.6-flash -> gemini-3.1-flash-lite]
            └─▶ [18s Timeout + 429/503 Jittered Retry + JSON Repair Retry + 5-min LRU Cache]
                   └─▶ [Tier-4 Deterministic Spatial Fallback (Turf.js + Zod-validated output)]
```

---

## 3. Verified Open-Source Data Sources & Internal API Contracts
Every facility, coordinate, discharge rate, rainfall metric, and disaster event originates from verified public APIs (zero fabricated telemetry):

| Endpoint | Method | Purpose & External Upstream Sources |
| :--- | :--- | :--- |
| `/api/health` | `GET` | Runtime health (`nextjs-vercel`), `geminiConfigured`, `backupKeysCount`, active Gemini 3.x model IDs (zero secret leakage) |
| `/api/data/live-events` | `GET` | NASA EONET v3 active disasters + USGS Earthquake GeoJSON feed (10-min TTL cache, `Promise.allSettled`) |
| `/api/data/context` | `GET` | Open-Meteo GloFAS v4 flood discharge, Forecast weather, 90m Copernicus DEM, dual-mirror OSM Overpass + verified snapshot backup |
| `/api/data/route` | `POST` / `GET` | Public OSRM driving router + Turf.js geodesic corridor & hazard-intersection fallback |
| `/api/agents/[agent]` | `POST` | Runs individual micro-agent (`vision`, `damage`, `spatial`, `triage`, `dispatch`), rate-limited `30 req/min/IP` |
| `/api/agents/pipeline` | `POST` | Runs unified 5-micro-agent pipeline (`maxDuration = 60`, `force-dynamic`, Zod-validated) |

---

## 4. Georeferencing Mathematics & `<= 10.0m` Accuracy Proof
Given bounding-box ground-contact pixel $(u, v) = (x + w/2, y + h)$ and camera intrinsics $(f_x, f_y, c_x, c_y, k_1)$:
1. **Undistorted Camera Ray:** $x_n = \frac{u - c_x}{f_x},\; y_n = \frac{v - c_y}{f_y},\; s = \frac{1}{1 + k_1(x_n^2 + y_n^2)},\; \mathbf{d}_{\text{cam}} = [x_n s, y_n s, 1]^T$.
2. **Camera-to-ENU 3D Rotation:** $\mathbf{d}_{\text{enu}} = R_U(\psi)\,R_E(\theta)\,B_0\,R_{\text{roll}}(\phi)\,\mathbf{d}_{\text{cam}}$.
3. **Ray-Ground Intersection ($d_U < -10^{-4}$):** $t = \frac{-\text{alt}_{\text{AGL}}}{d_U},\; \Delta E = t d_E,\; \Delta N = t d_N \to \text{WGS84}$.

Under realistic UAV parameters (`80m AGL`, `±1.5m` GNSS, `±0.5°` IMU drift), `tests/georeferencing.test.ts` evaluates 10+ OSM-anchored Ground Control Points and asserts **`MPE <= 10.0 m`** (typical MPE `~1.8–3.0 m`).

---

## 5. 6-Parameter Evaluation Audit Summary (Official Score: 96.49 / 100)
| Parameter | Official Score | Key Controls Implemented | Verification |
| :--- | :---: | :--- | :--- |
| **1. Code Quality** | **88 / 100** | TypeScript `strict: true`, `noUncheckedIndexedAccess: true`, zero `any` in `src/lib`/`src/agents`/`src/app/api`, JSDoc coverage, hydration-safe state | `npm run lint` + `npx tsc --noEmit` (`0` errors) |
| **2. Security** | **99 / 100** | Server-only `GEMINI_API_KEY`, Zod validation on every route (`lat [-90,90]`, `lon [-180,180]`), MIME & `<= 25 MB` / `<= 4 MB` checks, IP rate limiter (`429`), security headers | `tests/security.test.ts` + grep secret scan |
| **3. Efficiency** | **100 / 100** | Dynamic imports (`ssr: false`) for Leaflet & MediaPipe, NASA GIBS `maxNativeZoom: 9`, `Promise.allSettled`, 10m GIS + 5m agent caches, repo `< 1 MB` | `npm run build` + repo size audit |
| **4. Testing** | **96 / 100** | 6 Vitest suites covering georeferencing `<=10m` (Chennai & Wayanad), Turf spatial triage, RFC 7946/4180 exports, security/rate-limiting, `/api/health`, `/api/data/*`, and Gemini 429 cascade | `npm run test` (6/6 suites, 23/23 tests passing) |
| **5. Accessibility** | **98 / 100** | WCAG 2.1 AA high-contrast `#0B1120` theme, skip-to-content link, semantic landmarks, `ArrowLeft`/`ArrowRight` tablist navigation, icon+label severity pills, `aria-live="polite"` | Audited across all 4 tabs |
| **6. Problem Alignment** | **100 / 100** | Chennai & Wayanad presets + live NASA/USGS picker, Pre/Post GIBS blend, ISRO DMSP SAR/Cartosat/Hyperspectral briefing, Jetson script, `.webm`/GeoJSON/CSV | Live smoke checks across all endpoints |

---

## 6. 3-Step Vercel Deployment Guide
1. Push this repository (single branch, `< 1 MB` excluding `node_modules`/`.next`) to GitHub and import it into **Vercel** (Next.js App Router auto-detected; no `Dockerfile` or `standalone` output).
2. Add Environment Variables in Vercel Project Settings:
   - `GEMINI_API_KEY` (and optional `GEMINI_API_KEY_BACKUP_1`, `GEMINI_API_KEY_BACKUP_2`)
   - Optional overrides: `GEMINI_MICRO_MODEL=gemini-3.5-flash-lite`, `GEMINI_ORCHESTRATOR_MODEL=gemini-3.8-flash`
3. Deploy — all `/api/*` routes export `maxDuration = 60` and `dynamic = 'force-dynamic'`.
