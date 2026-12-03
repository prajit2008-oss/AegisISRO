# AegisISRO v2 — Multi-Agent Multimodal Disaster Intelligence Platform

**AegisISRO v2** turns any uploaded ground/drone photo or video clip plus incident coordinates into a verified multimodal visual assessment, hazard-ranked geospatial situation map, tightly coupled rescue dispatch orders, cloud-gated ISRO DMSP satellite tasking, and a 2-page executive PDF report.

## Architecture Highlights

- **Client-Side 8-Keyframe Extractor (`src/lib/videoProcessor.ts`):** Uses HTML5 `<video>` and `<canvas>` to extract up to 8 compressed JPEG keyframes (`<= 900 KB` total payload — strictly safe under Vercel's 4.5 MB request limit) with a scene-cut-safe visual motion index (`0–100`) and interactive 2D bounding-box (`box_2d`) overlay rendering.
- **Live Streaming 5-Agent Pipeline (`src/app/api/orchestrate/route.ts`):** Streams real-time NDJSON progress events across five tightly coupled agents:
  1. **Agent 1 — Vision Analyst:** Structured Gemini multimodal assessment (`gemini-3.5-flash-lite` primary with `gemini-3.6-flash` fallback) returning normalized `box_2d` coordinates, timeline progression, exposed headcount, and explicit non-disaster rejection.
  2. **Agent 2 — Geo & Telemetry:** Syncs live Open-Meteo weather (including `cloud_cover %`) and OSM Overpass emergency hubs (with 4-second timeout + deterministic regional baseline fallback) and re-ranks hubs by hazard category and `1.35x` road ETA.
  3. **Agent 3 — Hazard-Coupled Dispatch:** Maps `Wildfire`/`Urban Fire` strictly to Fire Tenders & Water Tankers (never Rescue Boats), `Landslide`/`Earthquake` to Excavators/USAR, and `Flood`/`Cyclone` to Rescue Boats, computing live inventory shortages.
  4. **Agent 4 — ISRO DMSP Tasking:** Selects cloud-penetrating EOS-04 C-Band SAR (`>= 45%` cloud cover) vs Cartosat-3 / HySIS optical-thermal passes cleanly.
  5. **Agent 5 — Grounding & Hallucination Audit:** Deterministic cross-agent mathematical verification producing `VERIFIED`, `WARNING`, or `NON_DISASTER_HALT`.
- **Interactive Map & 2-Page PDF Export:** Dynamic client-only Leaflet map (`src/components/LeafletInnerMap.tsx`) with Street/Satellite basemaps and click-to-relocate pin, paired with pure browser `jsPDF` export (`src/lib/pdfGenerator.ts`) embedding bounding-box annotated keyframes.

## Local Development & Verification

```bash
npm install
npx next dev
```

Set `GEMINI_API_KEY` (and optional `GEMINI_API_KEY_BACKUP_1`, `GEMINI_API_KEY_BACKUP_2`) in `.env.local` for live Gemini multimodal inference. Without keys, the server safely exercises deterministic fallback outputs without hanging or crashing.

```bash
npm run test
npm run lint
npm run build
```
