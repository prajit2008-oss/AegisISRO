import { NextResponse } from 'next/server';
import {
  getApiKeyPool,
  MICRO_AGENT_MODEL_CASCADE,
  ORCHESTRATOR_MODEL_CASCADE,
  sanitizeModelCascade,
} from '@/lib/geminiClient';

export const maxDuration = 60;
export const dynamic = 'force-dynamic';

export async function GET() {
  const keys = getApiKeyPool();
  const microModels = sanitizeModelCascade(MICRO_AGENT_MODEL_CASCADE);
  const orchestratorModels = sanitizeModelCascade(ORCHESTRATOR_MODEL_CASCADE);

  return NextResponse.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    runtime: 'nextjs-vercel',
    geminiConfigured: keys.length > 0,
    backupKeysCount: Math.max(0, keys.length - 1),
    activeModels: {
      micro: microModels[0] ?? 'gemini-3.5-flash-lite',
      orchestrator: orchestratorModels[0] ?? 'gemini-3.8-flash',
    },
  });
}
