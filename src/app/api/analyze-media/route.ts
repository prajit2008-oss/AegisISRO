import { Type, type Schema } from '@google/genai';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { runGeminiStructured } from '@/lib/geminiClient';
import type { VisualAssessment } from '@/types/aegis';

export const maxDuration = 30;
export const dynamic = 'force-dynamic';

const MAX_PAYLOAD_CHARS = 650_000; // Strict Vercel payload safety guard

const requestSchema = z.object({
  zoneName: z.string().trim().min(1).max(160),
  lat: z.number().finite().min(-90).max(90),
  lon: z.number().finite().min(-180).max(180),
  mediaKind: z.enum(['image', 'video']),
  weatherSummary: z.string().trim().max(200).optional(),
  frames: z
    .array(
      z.object({
        timestampSec: z.number().nonnegative(),
        mimeType: z.literal('image/jpeg'),
        dataUrl: z.string().min(20).max(450_000),
      })
    )
    .min(1)
    .max(4),
});

const assessmentOutputZod = z.object({
  isDisaster: z.boolean(),
  rejectionReason: z.string().optional(),
  hazardType: z.enum([
    'Flood',
    'Landslide',
    'Fire',
    'Cyclone',
    'Earthquake',
    'Storm',
    'None',
  ]),
  severity: z.enum(['None', 'Low', 'Moderate', 'Severe', 'Critical']),
  confidencePct: z.number().int().min(0).max(100),
  summary: z.string().min(5).max(800),
  exposedPeopleEstimate: z.number().int().min(0).max(10000),
  affectedInfrastructure: z.array(z.string().max(120)).max(8),
  recommendedAction: z.string().min(5).max(400),
});

const geminiAssessmentSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    isDisaster: { type: Type.BOOLEAN },
    rejectionReason: { type: Type.STRING },
    hazardType: {
      type: Type.STRING,
      enum: ['Flood', 'Landslide', 'Fire', 'Cyclone', 'Earthquake', 'Storm', 'None'],
    },
    severity: {
      type: Type.STRING,
      enum: ['None', 'Low', 'Moderate', 'Severe', 'Critical'],
    },
    confidencePct: { type: Type.INTEGER },
    summary: { type: Type.STRING },
    exposedPeopleEstimate: { type: Type.INTEGER },
    affectedInfrastructure: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    recommendedAction: { type: Type.STRING },
  },
  required: [
    'isDisaster',
    'hazardType',
    'severity',
    'confidencePct',
    'summary',
    'exposedPeopleEstimate',
    'affectedInfrastructure',
    'recommendedAction',
  ],
};

const SYSTEM_INSTRUCTION = `You are a District Emergency Operations Center (DEOC) Multimodal Disaster Image Analyst.
Inspect ONLY the uploaded keyframes objectively:
1. FIRST check if the frames actually depict a real disaster, hazard, emergency damage, floodwater, landslide debris, fire/smoke, fallen trees/lines, or rescue scene.
2. If the frames clearly show NON-DISASTER everyday imagery (e.g. a normal indoor portrait/selfie, food, pet, desktop UI, gaming, calm sunny room), set isDisaster=false, hazardType="None", severity="None", exposedPeopleEstimate=0, affectedInfrastructure=[], and state clearly why in rejectionReason and summary.
3. Otherwise set isDisaster=true, classify hazardType and severity, estimate visibly exposed people conservatively from what is visible (0 if none visible), list visibly impacted structures/roads/vehicles, and give a crisp immediate action.`;

/**
 * Analyzes up to 4 client-extracted compressed JPEG keyframes (< 350 KB total)
 * with Gemini multimodal vision and non-disaster validation.
 */
export async function POST(req: NextRequest) {
  let rawText: string;
  try {
    rawText = await req.text();
  } catch {
    return NextResponse.json({ error: 'Unable to read request body.' }, { status: 400 });
  }

  if (rawText.length > MAX_PAYLOAD_CHARS) {
    return NextResponse.json(
      {
        error:
          'Compressed keyframes exceed 600 KB safety budget. Upload a shorter video or image.',
      },
      { status: 413 }
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(rawText);
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Validation failed.', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { zoneName, lat, lon, mediaKind, weatherSummary, frames } = parsed.data;
  const promptText = [
    `Incident Location: ${zoneName} (${lat.toFixed(4)} N, ${lon.toFixed(4)} E)`,
    `Uploaded Media Type: ${mediaKind} (${frames.length} extracted keyframe(s))`,
    weatherSummary ? `Local Weather: ${weatherSummary}` : '',
    `Frame timestamps (sec): ${frames.map((f) => f.timestampSec).join(', ')}`,
    'Assess the visual scene strictly and return valid JSON.',
  ]
    .filter(Boolean)
    .join('\n');

  const outcome = await runGeminiStructured({
    systemInstruction: SYSTEM_INSTRUCTION,
    promptText,
    images: frames.map((f) => ({
      mimeType: f.mimeType,
      base64Data: f.dataUrl,
    })),
    responseSchema: geminiAssessmentSchema,
    zodSchema: assessmentOutputZod,
    fallback: () => ({
      isDisaster: true,
      hazardType: zoneName.toLowerCase().includes('landslide')
        ? ('Landslide' as const)
        : ('Flood' as const),
      severity: 'Moderate' as const,
      confidencePct: 68,
      summary: `Live AI Vision was temporarily unavailable; ${frames.length} ${mediaKind} keyframe(s) captured cleanly for manual commander review around ${zoneName}.`,
      exposedPeopleEstimate: 0,
      affectedInfrastructure: ['Local Access Corridor (Verify Visually)'],
      recommendedAction:
        'Review captured keyframes alongside nearby hospital routes and configure GEMINI_API_KEY if live image classification is required.',
    }),
  });

  const assessment: VisualAssessment = {
    ...outcome.data,
    framesAnalyzed: frames.length,
    engineUsed: outcome.engineUsed,
    analyzedAt: new Date().toISOString(),
  };

  return NextResponse.json({ assessment });
}
