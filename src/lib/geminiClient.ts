import { GoogleGenAI, type Schema } from '@google/genai';
import type { z } from 'zod';

export const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.6-flash'] as const;

const PER_CALL_TIMEOUT_MS = 5_000;
const TOTAL_BUDGET_MS = 7_500;

export function getGeminiApiKeys(): string[] {
  return [
    process.env.GEMINI_API_KEY,
    process.env.GEMINI_API_KEY_BACKUP_1,
    process.env.GEMINI_API_KEY_BACKUP_2,
  ]
    .map((k) => k?.trim())
    .filter((k): k is string => Boolean(k));
}

function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

export interface GeminiPartInlineImage {
  mimeType: string;
  base64Data: string;
}

export interface RunGeminiOptions<T> {
  systemInstruction: string;
  promptText: string;
  images?: GeminiPartInlineImage[];
  responseSchema: Schema;
  zodSchema: z.ZodType<T>;
  fallback: () => T;
  // Optional dependency injection for clean unit testing
  overrideKeys?: string[];
  overrideGenerate?: (params: {
    apiKey: string;
    model: string;
    systemInstruction: string;
    contents: unknown;
    responseSchema: Schema;
    signal: AbortSignal;
  }) => Promise<string>;
}

export interface GeminiCallOutcome<T> {
  data: T;
  engineUsed: string;
  fallbackReason?: string;
}

async function sdkGenerate(params: {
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

/**
 * Shared Vercel-safe Gemini execution helper (`gemini-3.5-flash-lite` primary ->
 * `gemini-3.6-flash` fallback) with strict Zod output parsing and local fallback.
 */
export async function runGeminiStructured<T>(
  options: RunGeminiOptions<T>
): Promise<GeminiCallOutcome<T>> {
  const keys = options.overrideKeys ?? getGeminiApiKeys();
  if (keys.length === 0) {
    return {
      data: options.fallback(),
      engineUsed: 'Deterministic Spatial Fallback',
      fallbackReason: 'GEMINI_API_KEY not configured',
    };
  }

  const startedAt = Date.now();
  const generateFn = options.overrideGenerate ?? sdkGenerate;

  const contents: unknown =
    options.images && options.images.length > 0
      ? [
          ...options.images.map((img) => ({
            inlineData: {
              mimeType: img.mimeType,
              data: img.base64Data.replace(/^data:[^;]+;base64,/, ''),
            },
          })),
          options.promptText,
        ]
      : options.promptText;

  let lastReason = 'All Gemini attempts failed';

  for (const model of GEMINI_MODELS) {
    for (let k = 0; k < keys.length; k++) {
      const elapsed = Date.now() - startedAt;
      if (elapsed >= TOTAL_BUDGET_MS) {
        return {
          data: options.fallback(),
          engineUsed: 'Deterministic Spatial Fallback',
          fallbackReason: `Vercel budget reached (${lastReason})`,
        };
      }

      const controller = new AbortController();
      const budgetLeft = Math.max(1200, TOTAL_BUDGET_MS - elapsed);
      const timer = setTimeout(
        () => controller.abort(),
        Math.min(PER_CALL_TIMEOUT_MS, budgetLeft)
      );

      try {
        const rawText = await generateFn({
          apiKey: keys[k]!,
          model,
          systemInstruction: options.systemInstruction,
          contents,
          responseSchema: options.responseSchema,
          signal: controller.signal,
        });
        clearTimeout(timer);

        const parsed: unknown = JSON.parse(stripMarkdownFences(rawText));
        const validated = options.zodSchema.safeParse(parsed);
        if (validated.success) {
          return {
            data: validated.data,
            engineUsed: `Gemini (${model})`,
          };
        }
        lastReason = `Schema mismatch on ${model}`;
      } catch (err) {
        clearTimeout(timer);
        lastReason = err instanceof Error ? err.message : String(err);
      }
    }
  }

  return {
    data: options.fallback(),
    engineUsed: 'Deterministic Spatial Fallback',
    fallbackReason: lastReason,
  };
}
