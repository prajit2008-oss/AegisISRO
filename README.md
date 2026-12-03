# AegisResponse — District Emergency Operations & Disaster Dispatch

**Live Deployment:** https://aegis-isro-amber.vercel.app  
**Stack:** Next.js 15 (App Router), TypeScript (`strict: true`), Tailwind CSS, Leaflet, Google Gemini (`@google/genai`), jsPDF, Zod

AegisResponse turns raw disaster photos or short video clips + incident coordinates into a verified visual hazard assessment, live geospatial map of nearby hospitals/fire stations/shelters, actionable rescue dispatch orders with exact resource shortage alerts, and a clean executive PDF Situation Report.

---

## Core Capabilities

1. **Situation Map (`src/components/SituationMapTab.tsx` + `src/components/LeafletMapCanvas.tsx`):**
   - Preset zones (**Chennai Flood Zone**, **Wayanad Landslide Zone**, **Custom Map Pin**) plus click-anywhere map relocation.
   - Live Open-Meteo weather telemetry + OpenStreetMap Overpass emergency hubs within 8 km (4s bounded timeout with verified baseline hub fallback).
   - Consistent Haversine road-factor (`1.35x`) route polylines and ETAs.
2. **Visual Intel (`src/components/VisualIntelTab.tsx` + `src/lib/mediaExtractor.ts`):**
   - Drag-and-drop photo/video upload (`JPG`, `PNG`, `WebP`, `MP4`, `WebM`, `MOV`).
   - Browser-side HTML5 `<video>`/`<canvas>` keyframe extractor compresses **<= 4 JPEG frames (< 350 KB total)**—never uploading raw videos to Vercel serverless routes.
   - Fast Gemini multimodal verification (`gemini-3.5-flash-lite` -> `gemini-3.6-flash`) with explicit non-disaster rejection.
3. **Dispatch Plan & Executive PDF (`src/components/DispatchPlanTab.tsx` + `src/lib/pdfExport.ts`):**
   - Adjust district resources (`Rescue Boats`, `Ambulances`, `Medical Teams`, `Relief Kits`) to generate hub-linked deployment orders and exact shortfall calculations.
   - Pure client-side **jsPDF** executive report (`Export PDF`).

---

## Verification & Local Development

```bash
npm install
npx tsc --noEmit
npm run lint
npm run test
npm run build
```

Configure `GEMINI_API_KEY` (and optional `GEMINI_API_KEY_BACKUP_1`, `GEMINI_API_KEY_BACKUP_2`) in `.env.local` or Vercel Environment Variables.
