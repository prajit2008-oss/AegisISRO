import { GoogleGenAI, type Schema } from '@google/genai';
import type { z } from 'zod';
import { TTLCache, hashObject } from '@/lib/cache';
import type { AgentName, MicroAgentStepResult } from '@/types/aegis';

export const MICRO_AGENT_MODEL_CASCADE = [
  process.env.GEMINI_MICRO_MODEL?.trim() || 'gemini-3.5-flash-lite',
  'gemini-3.6-flash',
  'gemini-3.1-flash-lite',
] as const;

export const ORCHESTRATOR_MODEL_CASCADE = [
  process.env.GEMINI_ORCHESTRATOR_MODEL?.trim() || 'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
] as const;

const DEPRECATED_MODEL_PREFIXES = ['gemini-2.0', 'gemini-2.5', 'gemini-1.5'];
const DEFAULT_TIMEOUT_MS = 5_000;
const MAX_GEMINI_BUDGET_MS = 6_800;
const RETRY_BASE_DELAY_MS = 200;

// 5-minute deduplication cache for identical micro-agent runs
const agentDedupCache = new TTLCache<MicroAgentStepResult<unknown>>(300_000, 200);

export function clearAgentDedupCache(): void {
  agentDedupCache.clear();
}

export function getApiKeyPool(): string[] {
  return [
    process.env.GEMINI_API_KEY,
    process.env.GEMINI_API_KEY_BACKUP_1,
    process.env.GEMINI_API_KEY_BACKUP_2,
  ]
    .map((k) => k?.trim())
    .filter((k): k is string => Boolean(k));
}

export function sanitizeModelCascade(models: readonly string[]): string[] {
  const safe = models.filter(
    (m) =>
      m.length > 0 &&
      !DEPRECATED_MODEL_PREFIXES.some((prefix) => m.startsWith(prefix))
  );
  return safe.length > 0 ? Array.from(new Set(safe)) : ['gemini-3.5-flash-lite'];
}

export interface GeminiExecutionRequest<T> {
  agent: AgentName;
  tier: 'micro' | 'orchestrator';
  systemInstruction: string;
  promptText: string;
  inlineImage?: {
    base64Data: string;
    mimeType: string;
  };
  responseSchema: Schema;
  zodSchema: z.ZodType<T>;
  inputSummary: Record<string, unknown>;
  cacheKeyPayload: unknown;
  bypassCache?: boolean;
  deterministicFallback: (reason: string) => T;
}

export interface GeminiResilienceOverrides {
  apiKeys?: string[];
  timeoutMs?: number;
  retryDelayMs?: number;
  generateFn?: (params: {
    apiKey: string;
    model: string;
    systemInstruction: string;
    contents: unknown;
    responseSchema: Schema;
    signal: AbortSignal;
  }) => Promise<string>;
}

function isRetryableError(err: unknown): boolean {
  if (!err) return false;
  const msg = err instanceof Error ? err.message : String(err);
  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : NaN;

  if (status === 429 || status === 503 || status === 500 || status === 504) {
    return true;
  }
  return /429|503|rate limit|quota|resource_exhausted|overloaded|timeout|abort|econnreset|fetch failed/i.test(
    msg
  );
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  const jitter = Math.round(Math.random() * 80);
  return new Promise((resolve) => setTimeout(resolve, ms + jitter));
}

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

async function defaultGenerateWithSdk(params: {
  apiKey: string;
  model: string;
  systemInstruction: string;
  contents: unknown;
  responseSchema: Schema;
  signal: AbortSignal;
}): Promise<string> {
  const ai = new GoogleGenAI({ vertexai: false, apiKey: params.apiKey });
  const response = await ai.models.generateContent({
    model: params.model,
    contents: params.contents as Parameters<
      typeof ai.models.generateContent
    >[0]['contents'],
    config: {
      systemInstruction: params.systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: params.responseSchema,
      abortSignal: params.signal,
    },
  });
  return response.text ?? '';
}

function buildFallbackResult<T>(
  request: GeminiExecutionRequest<T>,
  reason: string,
  startedAt: number,
  cacheKey: string
): MicroAgentStepResult<T> {
  const result: MicroAgentStepResult<T> = {
    agent: request.agent,
    status: 'completed',
    engine: 'Deterministic Spatial Fallback',
    modelUsed: 'turf-deterministic-v1',
    latencyMs: Math.max(1, Date.now() - startedAt),
    fallbackReason: reason,
    cached: false,
    inputSummary: request.inputSummary,
    output: request.deterministicFallback(reason),
    timestamp: new Date().toISOString(),
  };
  agentDedupCache.set(cacheKey, result);
  return result;
}

function buildRepairContents(
  baseContents: unknown,
  promptText: string,
  notice: string
): unknown {
  return Array.isArray(baseContents)
    ? [...baseContents, notice]
    : `${promptText}${notice}`;
}

async function tryModelWithKey<T>(params: {
  request: GeminiExecutionRequest<T>;
  model: string;
  apiKey: string;
  keyIdx: number;
  baseContents: unknown;
  timeoutMs: number;
  retryDelayMs: number;
  startedAt: number;
  generateFn: NonNullable<GeminiResilienceOverrides['generateFn']>;
}): Promise<
  | { ok: true; result: MicroAgentStepResult<T> }
  | { ok: false; errorReason: string }
> {
  const { request, model, apiKey, keyIdx, baseContents, timeoutMs, retryDelayMs } =
    params;
  let repairAttempted = false;
  let promptOverride: unknown = baseContents;
  let errorReason = 'Unknown Gemini error';

  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const rawText = await params.generateFn({
        apiKey,
        model,
        systemInstruction: request.systemInstruction,
        contents: promptOverride,
        responseSchema: request.responseSchema,
        signal: controller.signal,
      });
      clearTimeout(timer);

      const parsedJson: unknown = JSON.parse(extractJsonText(rawText));
      const validated = request.zodSchema.safeParse(parsedJson);

      if (validated.success) {
        return {
          ok: true,
          result: {
            agent: request.agent,
            status: 'completed',
            engine: 'Live Google Gemini',
            modelUsed: model,
            latencyMs: Math.max(1, Date.now() - params.startedAt),
            cached: false,
            inputSummary: request.inputSummary,
            output: validated.data,
            timestamp: new Date().toISOString(),
          },
        };
      }

      errorReason = `Zod validation failed on ${model}: ${validated.error.issues
        .slice(0, 2)
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join('; ')}`;

      if (!repairAttempted) {
        repairAttempted = true;
        promptOverride = buildRepairContents(
          baseContents,
          request.promptText,
          `\n\nREPAIR INSTRUCTION: Previous JSON failed schema validation (${errorReason}). Return ONLY strict valid JSON matching every field and enum.`
        );
        continue;
      }
      break;
    } catch (err) {
      clearTimeout(timer);
      const msg = err instanceof Error ? err.message : String(err);
      errorReason = `${model} (key #${keyIdx + 1}): ${msg}`;

      if (err instanceof SyntaxError && !repairAttempted) {
        repairAttempted = true;
        promptOverride = buildRepairContents(
          baseContents,
          request.promptText,
          '\n\nREPAIR INSTRUCTION: Previous response was malformed JSON. Output ONLY raw valid JSON matching the schema.'
        );
        continue;
      }

      if (isRetryableError(err)) {
        await sleep(retryDelayMs);
      }
      break;
    }
  }

  return { ok: false, errorReason };
}

/**
 * Executes a Gemini structured-output call with:
 * 1) 5-minute deduplication cache
 * 2) Multi-key API pool rotation
 * 3) Active Gemini 3.x model cascade failover
 * 4) 18s AbortController timeout + 429/503 retry with jittered backoff
 * 5) One automatic JSON repair retry on malformed/Zod-invalid output
 * 6) Tier-4 deterministic Turf.js-grounded local engine fallback
 */
export async function executeWithGeminiResilience<T>(
  request: GeminiExecutionRequest<T>,
  overrides?: GeminiResilienceOverrides
): Promise<MicroAgentStepResult<T>> {
  const startedAt = Date.now();
  const cacheKey = `${request.agent}:${hashObject(request.cacheKeyPayload)}`;

  if (!request.bypassCache) {
    const cached = agentDedupCache.get(cacheKey);
    if (cached) {
      return {
        ...(cached as MicroAgentStepResult<T>),
        cached: true,
        latencyMs: Math.max(1, Date.now() - startedAt),
      };
    }
  }

  const keys = overrides?.apiKeys ?? getApiKeyPool();
  if (keys.length === 0) {
    return buildFallbackResult(
      request,
      'GEMINI_API_KEY not configured in server environment',
      startedAt,
      cacheKey
    );
  }

  const rawModels =
    request.tier === 'orchestrator'
      ? ORCHESTRATOR_MODEL_CASCADE
      : MICRO_AGENT_MODEL_CASCADE;
  const models = sanitizeModelCascade(rawModels);
  const timeoutMs = overrides?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const retryDelayMs = overrides?.retryDelayMs ?? RETRY_BASE_DELAY_MS;
  const generateFn = overrides?.generateFn ?? defaultGenerateWithSdk;

  const baseContents: unknown = request.inlineImage
    ? [
        {
          inlineData: {
            data: request.inlineImage.base64Data.replace(
              /^data:[^;]+;base64,/,
              ''
            ),
            mimeType: request.inlineImage.mimeType,
          },
        },
        request.promptText,
      ]
    : request.promptText;

  let lastErrorReason = 'Unknown Gemini execution error';
  for (const model of models) {
    for (let keyIdx = 0; keyIdx < keys.length; keyIdx++) {
      if (Date.now() - startedAt >= MAX_GEMINI_BUDGET_MS) {
        return buildFallbackResult(
          request,
          `Vercel execution budget reached (${lastErrorReason})`,
          startedAt,
          cacheKey
        );
      }
      const attempt = await tryModelWithKey({
        request,
        model,
        apiKey: keys[keyIdx]!,
        keyIdx,
        baseContents,
        timeoutMs: Math.min(
          timeoutMs,
          Math.max(1500, MAX_GEMINI_BUDGET_MS - (Date.now() - startedAt))
        ),
        retryDelayMs,
        startedAt,
        generateFn,
      });
      if (attempt.ok) {
        agentDedupCache.set(cacheKey, attempt.result);
        return attempt.result;
      }
      lastErrorReason = attempt.errorReason;
    }
  }

  return buildFallbackResult(request, lastErrorReason, startedAt, cacheKey);
}
