import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { runDamageAgent } from '@/agents/micro/damageAgent';
import { runDispatchAgent } from '@/agents/micro/dispatchAgent';
import { runSpatialAgent } from '@/agents/micro/spatialAgent';
import { runTriageAgent } from '@/agents/micro/triageAgent';
import { runVisionAgent } from '@/agents/micro/visionAgent';
import {
  damageOutputZodSchema,
  spatialOutputZodSchema,
  triageOutputZodSchema,
  visionOutputZodSchema,
} from '@/agents/schemas';
import {
  agentRateLimiter,
  detectionRecordSchema,
  getClientIp,
  gisContextSchema,
  resourceInventorySchema,
  routeItemSchema,
  validateBase64ImageSize,
} from '@/lib/security';
import type { VerifiedGISContext } from '@/types/aegis';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

const agentRequestSchema = z.object({
  gisContext: gisContextSchema,
  detections: z.array(detectionRecordSchema).max(100).default([]),
  routes: z.array(routeItemSchema).max(20).default([]),
  inventory: resourceInventorySchema.optional(),
  visionOutput: visionOutputZodSchema.optional(),
  damageOutput: damageOutputZodSchema.optional(),
  spatialOutput: spatialOutputZodSchema.optional(),
  triageOutput: triageOutputZodSchema.optional(),
  uavFrameBase64: z.string().max(8_000_000).optional(),
  uavFrameMimeType: z
    .enum(['image/jpeg', 'image/png', 'image/webp'])
    .optional(),
  bypassCache: z.boolean().optional(),
});

/**
 * Executes an individual micro-agent (`vision`, `damage`, `spatial`, `triage`, or `dispatch`).
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ agent: string }> }
) {
  const ip = getClientIp(req.headers);
  const limit = agentRateLimiter.check(ip);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: 'Rate limit exceeded (max 30 agent requests/minute per IP).',
        retryAfterSec: limit.retryAfterSec,
      },
      {
        status: 429,
        headers: { 'Retry-After': String(limit.retryAfterSec) },
      }
    );
  }

  const { agent } = await context.params;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = agentRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Validation failed.', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const data = parsed.data;
  if (data.uavFrameBase64) {
    const imgCheck = validateBase64ImageSize(data.uavFrameBase64);
    if (!imgCheck.ok) {
      return NextResponse.json({ error: imgCheck.error }, { status: 400 });
    }
  }
  const gisContext = data.gisContext as VerifiedGISContext;

  if (agent === 'vision') {
    const result = await runVisionAgent({
      gisContext,
      detections: data.detections,
      uavFrameBase64: data.uavFrameBase64,
      uavFrameMimeType: data.uavFrameMimeType,
      bypassCache: data.bypassCache,
    });
    return NextResponse.json({ result });
  }

  if (agent === 'damage') {
    const visionOutput =
      data.visionOutput ??
      (
        await runVisionAgent({
          gisContext,
          detections: data.detections,
          bypassCache: data.bypassCache,
        })
      ).output;

    const result = await runDamageAgent({
      gisContext,
      visionOutput,
      bypassCache: data.bypassCache,
    });
    return NextResponse.json({ result });
  }

  if (agent === 'spatial') {
    const result = await runSpatialAgent({
      gisContext,
      detections: data.detections,
      routes: data.routes,
      bypassCache: data.bypassCache,
    });
    return NextResponse.json({ result });
  }

  if (agent === 'triage') {
    const visionOutput =
      data.visionOutput ??
      (
        await runVisionAgent({
          gisContext,
          detections: data.detections,
        })
      ).output;
    const damageOutput =
      data.damageOutput ??
      (
        await runDamageAgent({
          gisContext,
          visionOutput,
        })
      ).output;
    const spatialOutput =
      data.spatialOutput ??
      (
        await runSpatialAgent({
          gisContext,
          detections: data.detections,
          routes: data.routes,
        })
      ).output;

    const result = await runTriageAgent({
      gisContext,
      damageOutput,
      spatialOutput,
      detections: data.detections,
      routes: data.routes,
      bypassCache: data.bypassCache,
    });
    return NextResponse.json({ result });
  }

  if (agent === 'dispatch') {
    const visionOutput =
      data.visionOutput ??
      (
        await runVisionAgent({
          gisContext,
          detections: data.detections,
        })
      ).output;
    const spatialOutput =
      data.spatialOutput ??
      (
        await runSpatialAgent({
          gisContext,
          detections: data.detections,
          routes: data.routes,
        })
      ).output;
    const damageOutput =
      data.damageOutput ??
      (
        await runDamageAgent({
          gisContext,
          visionOutput,
        })
      ).output;
    const triageOutput =
      data.triageOutput ??
      (
        await runTriageAgent({
          gisContext,
          damageOutput,
          spatialOutput,
          detections: data.detections,
          routes: data.routes,
        })
      ).output;

    const result = await runDispatchAgent({
      gisContext,
      visionOutput,
      damageOutput,
      spatialOutput,
      triageOutput,
      inventory: data.inventory ?? {
        rescueBoats: 8,
        ambulances: 6,
        reconUavs: 3,
        medicalTeams: 5,
        reliefKits: 450,
      },
      bypassCache: data.bypassCache,
    });
    return NextResponse.json({ result });
  }

  return NextResponse.json(
    {
      error: `Unknown micro-agent "${agent}". Must be one of: vision, damage, spatial, triage, dispatch.`,
    },
    { status: 404 }
  );
}
