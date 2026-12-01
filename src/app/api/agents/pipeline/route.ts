import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { runFullAgentPipeline } from '@/agents/orchestrator';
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

const pipelineRequestSchema = z.object({
  gisContext: gisContextSchema,
  detections: z.array(detectionRecordSchema).max(100).default([]),
  routes: z.array(routeItemSchema).max(20).default([]),
  inventory: resourceInventorySchema.default({
    rescueBoats: 8,
    ambulances: 6,
    reconUavs: 3,
    medicalTeams: 5,
    reliefKits: 450,
  }),
  uavFrameBase64: z.string().max(8_000_000).optional(),
  uavFrameMimeType: z
    .enum(['image/jpeg', 'image/png', 'image/webp'])
    .optional(),
  bypassCache: z.boolean().optional(),
});

/**
 * Executes the full 5-micro-agent disaster assessment and dispatch pipeline.
 */
export async function POST(req: NextRequest) {
  const ip = getClientIp(req.headers);
  const limit = agentRateLimiter.check(ip);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: 'Rate limit exceeded (max 30 pipeline requests/minute per IP).',
        retryAfterSec: limit.retryAfterSec,
      },
      {
        status: 429,
        headers: { 'Retry-After': String(limit.retryAfterSec) },
      }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const parsed = pipelineRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Validation failed.', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  if (parsed.data.uavFrameBase64) {
    const imgCheck = validateBase64ImageSize(parsed.data.uavFrameBase64);
    if (!imgCheck.ok) {
      return NextResponse.json({ error: imgCheck.error }, { status: 400 });
    }
  }

  const pipeline = await runFullAgentPipeline({
    gisContext: parsed.data.gisContext as VerifiedGISContext,
    detections: parsed.data.detections,
    routes: parsed.data.routes,
    inventory: parsed.data.inventory,
    uavFrameBase64: parsed.data.uavFrameBase64,
    uavFrameMimeType: parsed.data.uavFrameMimeType,
    bypassCache: parsed.data.bypassCache,
  });

  const pipelineRunId = `run-${crypto.randomUUID().slice(0, 8)}`;
  return NextResponse.json({
    pipelineRunId,
    totalLatencyMs: pipeline.totalLatencyMs,
    steps: [
      pipeline.vision,
      pipeline.damage,
      pipeline.spatial,
      pipeline.triage,
      pipeline.dispatch,
    ],
    finalPlan: pipeline.dispatch.output,
    pipeline,
  });
}
