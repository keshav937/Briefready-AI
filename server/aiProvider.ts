import crypto from 'node:crypto';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { z } from 'zod';
import { getDb, newId } from './db.ts';
import type { AiStatusSummary } from '../src/types/briefready.ts';

export const PRIMARY_GEMINI_MODEL = 'gemini-4-hydrogen';
export const DEFAULT_FALLBACK_GEMINI_MODEL = 'gemini-3.1-flash-lite';

export class AiServiceError extends Error {
  statusCode: number;
  code: string;
  provider?: string;
  model?: string;
  retryAfterSeconds?: number;
  isDailyQuota?: boolean;

  constructor(
    message: string,
    statusCode = 502,
    code = 'AI_ERROR',
    meta?: {
      provider?: string;
      model?: string;
      retryAfterSeconds?: number;
      isDailyQuota?: boolean;
    }
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.provider = meta?.provider;
    this.model = meta?.model;
    this.retryAfterSeconds = meta?.retryAfterSeconds;
    this.isDailyQuota = meta?.isDailyQuota;
  }
}

export interface AiTransportCallParams {
  provider: 'gemini' | 'openai-compatible';
  model: string;
  prompt: string;
  systemInstruction?: string;
  responseMimeType?: 'application/json' | 'text/plain';
  responseSchema?: unknown;
  signal: AbortSignal;
}

export interface AiTransport {
  call(params: AiTransportCallParams): Promise<{ text: string }>;
}

export interface AiRequestOptions<T> {
  operation: string;
  prompt: string;
  systemInstruction?: string;
  schema?: z.ZodType<T>;
  responseSchema?: unknown;
  responseMimeType?: 'application/json' | 'text/plain';
  dedupKey?: string;
  cacheKey?: string;
  bypassCache?: boolean;
  userId?: string | null;
  projectId?: string | null;
  maxRetries?: number;
  timeoutMs?: number;
  transport?: AiTransport;
  allowFallback?: boolean;
}

export interface AiCallResult<T> {
  data: T;
  providerUsed: string;
  modelUsed: string;
  fallbackUsed: boolean;
  cached: boolean;
  durationMs: number;
}

// -----------------------------------------------------------------------------
// In-flight deduplication, concurrency queue & response cache
// -----------------------------------------------------------------------------
const inFlightRequests = new Map<string, Promise<unknown>>();
const responseCache = new Map<string, { value: unknown; expiresAt: number; providerUsed: string; modelUsed: string }>();
const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 100;

let activeConcurrency = 0;
const MAX_CONCURRENCY = 3;
const waitQueue: Array<() => void> = [];

async function acquireSlot(): Promise<void> {
  if (activeConcurrency < MAX_CONCURRENCY) {
    activeConcurrency += 1;
    return;
  }
  await new Promise<void>((resolve) => {
    waitQueue.push(() => {
      activeConcurrency += 1;
      resolve();
    });
  });
}

function releaseSlot(): void {
  activeConcurrency = Math.max(0, activeConcurrency - 1);
  const next = waitQueue.shift();
  if (next) next();
}

let testTransportOverride: AiTransport | null = null;

export function setAiTransportForTests(transport: AiTransport | null): void {
  testTransportOverride = transport;
}

export function clearAiRuntimeCachesForTests(): void {
  inFlightRequests.clear();
  responseCache.clear();
  testTransportOverride = null;
}

export function hashPromptContent(parts: Array<string | undefined | null>): string {
  return crypto
    .createHash('sha256')
    .update(parts.map((p) => p ?? '').join('|'))
    .digest('hex')
    .slice(0, 24);
}

// -----------------------------------------------------------------------------
// Configuration inspection (strictly non-secret)
// -----------------------------------------------------------------------------
export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

export function getFallbackGeminiModel(): string {
  return process.env.GEMINI_FALLBACK_MODEL?.trim() || DEFAULT_FALLBACK_GEMINI_MODEL;
}

export function getExternalFallbackConfig(): {
  configured: boolean;
  baseUrl: string;
  apiKey: string;
  model: string;
} {
  const baseUrl = process.env.AI_FALLBACK_BASE_URL?.trim() || '';
  const apiKey = process.env.AI_FALLBACK_API_KEY?.trim() || '';
  const model = process.env.AI_FALLBACK_MODEL?.trim() || '';
  const configured = Boolean(
    baseUrl &&
      apiKey &&
      model &&
      !apiKey.startsWith('MY_') &&
      !baseUrl.startsWith('MY_')
  );
  return { configured, baseUrl, apiKey, model };
}

export function getAiStatusSummary(): AiStatusSummary {
  const ext = getExternalFallbackConfig();
  let recentUsageCount = 0;
  let recentErrorCount = 0;
  let lastError: AiStatusSummary['lastError'] = null;

  try {
    const db = getDb();
    const counts = db
      .prepare(
        `SELECT COUNT(*) as total,
                SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) as errors
         FROM ai_usage_logs`
      )
      .get() as { total: number; errors: number | null } | undefined;
    recentUsageCount = counts?.total ?? 0;
    recentErrorCount = counts?.errors ?? 0;

    const errRow = db
      .prepare(
        `SELECT error_message, error_code, created_at
         FROM ai_usage_logs
         WHERE status = 'error'
         ORDER BY created_at DESC LIMIT 1`
      )
      .get() as { error_message: string | null; error_code: string | null; created_at: string } | undefined;

    if (errRow && errRow.error_message) {
      lastError = {
        message: errRow.error_message,
        code: errRow.error_code ?? 'AI_ERROR',
        createdAt: errRow.created_at,
      };
    }
  } catch {
    // Ignore if DB not initialized
  }

  return {
    primaryConfigured: isGeminiConfigured(),
    primaryModel: PRIMARY_GEMINI_MODEL,
    fallbackGeminiConfigured: isGeminiConfigured() && Boolean(getFallbackGeminiModel()),
    fallbackGeminiModel: getFallbackGeminiModel(),
    externalFallbackConfigured: ext.configured,
    externalFallbackModel: ext.configured ? ext.model : null,
    recentUsageCount,
    recentErrorCount,
    lastError,
  };
}

function logAiUsage(entry: {
  userId?: string | null;
  projectId?: string | null;
  provider: string;
  model: string;
  operation: string;
  status: 'success' | 'error' | 'cached';
  durationMs: number;
  errorCode?: string;
  errorMessage?: string;
  cached?: boolean;
}): void {
  try {
    const db = getDb();
    db.prepare(
      `INSERT INTO ai_usage_logs (id, user_id, project_id, provider, model, operation, status, duration_ms, error_code, error_message, cached, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newId('ailog'),
      entry.userId ?? null,
      entry.projectId ?? null,
      entry.provider,
      entry.model,
      entry.operation,
      entry.status,
      entry.durationMs,
      entry.errorCode ?? null,
      entry.errorMessage ? entry.errorMessage.slice(0, 1000) : null,
      entry.cached ? 1 : 0,
      new Date().toISOString()
    );
  } catch {
    // Logging should never break application flow
  }
}

// -----------------------------------------------------------------------------
// Default Real Transport (Gemini + Optional OpenAI-compatible Fallback)
// -----------------------------------------------------------------------------
export const defaultAiTransport: AiTransport = {
  async call(params: AiTransportCallParams): Promise<{ text: string }> {
    if (params.provider === 'gemini') {
      const apiKey = process.env.GEMINI_API_KEY?.trim();
      if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
        throw new AiServiceError(
          'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable AI analysis.',
          503,
          'AI_UNAVAILABLE',
          { provider: 'gemini', model: params.model }
        );
      }
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const response = await ai.models.generateContent({
        model: params.model,
        contents: params.prompt,
        config: {
          ...(params.systemInstruction ? { systemInstruction: params.systemInstruction } : {}),
          ...(params.model.includes('gemini-4') || params.model.includes('gemini-3')
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
          ...(params.responseMimeType ? { responseMimeType: params.responseMimeType } : {}),
          ...(params.responseSchema ? { responseSchema: params.responseSchema as never } : {}),
          abortSignal: params.signal,
        },
      });
      return { text: response.text ?? '' };
    }

    // OpenAI-compatible external fallback endpoint (strictly server-side)
    const ext = getExternalFallbackConfig();
    if (!ext.configured) {
      throw new AiServiceError(
        'External fallback AI provider is not configured.',
        503,
        'AI_FALLBACK_UNAVAILABLE'
      );
    }

    const endpoint = `${ext.baseUrl.replace(/\/$/, '')}/chat/completions`;
    const messages: Array<{ role: string; content: string }> = [];
    if (params.systemInstruction) {
      messages.push({ role: 'system', content: params.systemInstruction });
    }
    messages.push({ role: 'user', content: params.prompt });

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ext.apiKey}`,
      },
      body: JSON.stringify({
        model: params.model,
        messages,
        ...(params.responseMimeType === 'application/json'
          ? { response_format: { type: 'json_object' } }
          : {}),
      }),
      signal: params.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      const retryAfter = parseRetryAfterHeader(res.headers.get('retry-after'));
      throw new AiServiceError(
        `Fallback AI provider error (${res.status}): ${errText.slice(0, 300)}`,
        res.status,
        res.status === 429 ? 'AI_RATE_LIMITED' : res.status === 503 ? 'AI_TEMP_UNAVAILABLE' : 'AI_ERROR',
        { provider: 'openai-compatible', model: params.model, retryAfterSeconds: retryAfter }
      );
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return { text: data.choices?.[0]?.message?.content ?? '' };
  },
};

// -----------------------------------------------------------------------------
// Error Classification & Parsing Helpers
// -----------------------------------------------------------------------------
export function parseRetryAfterHeader(value: string | null | undefined): number | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  const num = Number(trimmed);
  if (Number.isFinite(num) && num >= 0) return Math.ceil(num);
  const dateMs = Date.parse(trimmed);
  if (!Number.isNaN(dateMs)) {
    const diffSec = Math.ceil((dateMs - Date.now()) / 1000);
    return diffSec > 0 ? diffSec : 1;
  }
  return undefined;
}

export function extractCleanUpstreamMessage(rawMsg: string): string {
  const trimmed = rawMsg.trim();
  const jsonStart = trimmed.indexOf('{');
  if (jsonStart !== -1) {
    try {
      const parsed = JSON.parse(trimmed.slice(jsonStart)) as {
        error?: { message?: string; status?: string; code?: number };
        message?: string;
      };
      const inner = parsed?.error?.message ?? parsed?.message;
      if (typeof inner === 'string' && inner.trim()) {
        return inner.trim();
      }
    } catch {
      // Ignore trailing non-JSON
    }
  }
  return trimmed || 'AI processing failed.';
}

export function classifyUpstreamError(
  err: unknown,
  provider: string,
  model: string
): AiServiceError {
  if (err instanceof AiServiceError) return err;

  const rawMessage = err instanceof Error ? err.message : String(err ?? 'AI request failed');
  const cleanMessage = extractCleanUpstreamMessage(rawMessage);
  const lower = rawMessage.toLowerCase();

  // Abort / Timeout
  if (
    (err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError')) ||
    lower.includes('aborted') ||
    lower.includes('timed out') ||
    /\b504\b/.test(rawMessage)
  ) {
    return new AiServiceError(
      'The AI request timed out before completion. Your draft and previous analysis are preserved—please retry.',
      504,
      'AI_TIMEOUT',
      { provider, model }
    );
  }

  // Missing or Invalid Key / Permissions (401 / 403)
  if (
    rawMessage.includes('API_KEY_INVALID') ||
    rawMessage.includes('PERMISSION_DENIED') ||
    /\b401\b/.test(rawMessage) ||
    /\b403\b/.test(rawMessage) ||
    lower.includes('api key not valid') ||
    lower.includes('unauthorized')
  ) {
    return new AiServiceError(
      'AI API key is invalid or lacks permission. Please verify GEMINI_API_KEY in Settings > Secrets.',
      403,
      'AI_KEY_INVALID',
      { provider, model }
    );
  }

  // Unsupported or unavailable model (404 / 400 model not found)
  if (
    /\b404\b/.test(rawMessage) ||
    lower.includes('model not found') ||
    lower.includes('is not supported for generatecontent')
  ) {
    return new AiServiceError(
      `Configured AI model "${model}" is unavailable or unsupported.`,
      404,
      'AI_MODEL_UNAVAILABLE',
      { provider, model }
    );
  }

  // Extract retry delay from error message if present
  const retryMatch = rawMessage.match(/retry in\s+([\d.]+)s/i);
  const retryAfterSeconds = retryMatch ? Math.ceil(Number(retryMatch[1])) : undefined;

  const isDailyQuota =
    lower.includes('requests per day') ||
    rawMessage.includes('PerDay') ||
    rawMessage.includes('free_tier_requests') ||
    lower.includes('daily limit');

  // Rate limit / Quota exhausted (429)
  if (
    /\b429\b/.test(rawMessage) ||
    rawMessage.includes('RESOURCE_EXHAUSTED') ||
    lower.includes('quota exceeded') ||
    lower.includes('rate limit')
  ) {
    const quotaDetail = isDailyQuota
      ? `Daily AI quota exhausted on ${model} (${cleanMessage.split('\n')[0]}). Automatic retries are halted to prevent wasted requests; activate billing or configure a fallback provider in Settings > Secrets.`
      : `Gemini API rate limit exceeded (${cleanMessage.split('\n')[0]}).${retryAfterSeconds ? ` Suggested wait: ~${retryAfterSeconds}s.` : ''} Your draft and previous results are saved.`;

    return new AiServiceError(quotaDetail, 429, isDailyQuota ? 'AI_QUOTA_EXHAUSTED' : 'AI_RATE_LIMITED', {
      provider,
      model,
      retryAfterSeconds,
      isDailyQuota,
    });
  }

  // Temporary High Demand / Overload (503)
  if (
    /\b503\b/.test(rawMessage) ||
    rawMessage.includes('UNAVAILABLE') ||
    lower.includes('high demand') ||
    lower.includes('overloaded')
  ) {
    return new AiServiceError(
      `The AI model (${model}) is temporarily experiencing high demand (${cleanMessage.split('\n')[0]}). Your data is preserved—please retry shortly.`,
      503,
      'AI_TEMP_UNAVAILABLE',
      { provider, model, retryAfterSeconds }
    );
  }

  // Network error
  if (
    lower.includes('fetch failed') ||
    lower.includes('econnreset') ||
    lower.includes('enotfound') ||
    lower.includes('econnrefused') ||
    lower.includes('network')
  ) {
    return new AiServiceError(
      `Network error reaching AI provider (${cleanMessage}). Your draft is preserved—please retry.`,
      502,
      'AI_NETWORK_ERROR',
      { provider, model }
    );
  }

  // Internal upstream error (500)
  if (/\b500\b/.test(rawMessage) || rawMessage.includes('INTERNAL')) {
    return new AiServiceError(
      `AI provider encountered a temporary internal error (${cleanMessage}). Please retry.`,
      502,
      'AI_UPSTREAM_INTERNAL',
      { provider, model }
    );
  }

  return new AiServiceError(`AI request failed: ${cleanMessage}`, 502, 'AI_ERROR', { provider, model });
}

export function safeJsonParse<T>(rawText: string | undefined, schema: z.ZodType<T>): T {
  let cleaned = (rawText ?? '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();

  if (!cleaned) {
    throw new AiServiceError('AI returned an empty response.', 502, 'AI_INVALID_JSON');
  }

  // Attempt recovery if model prefixed/suffixed prose around JSON object
  if (!cleaned.startsWith('{') && !cleaned.startsWith('[')) {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      cleaned = cleaned.slice(firstBrace, lastBrace + 1);
    }
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new AiServiceError('AI returned malformed JSON that could not be parsed.', 502, 'AI_INVALID_JSON');
  }

  const validated = schema.safeParse(parsed);
  if (!validated.success) {
    const issue = validated.error.issues[0];
    const path = issue?.path?.length ? `${issue.path.join('.')}: ` : '';
    throw new AiServiceError(
      `AI response failed schema validation: ${path}${issue?.message ?? 'Invalid structure'}`,
      502,
      'AI_SCHEMA_ERROR'
    );
  }
  return validated.data;
}

// -----------------------------------------------------------------------------
// Retry Engine + Fallback Execution
// -----------------------------------------------------------------------------
function computeBackoffWithJitter(attempt: number, retryAfterSeconds?: number): number {
  if (retryAfterSeconds && retryAfterSeconds > 0 && retryAfterSeconds <= 8) {
    return retryAfterSeconds * 1000;
  }
  const base = 600 * Math.pow(2, attempt);
  const jitter = Math.floor(Math.random() * 250);
  return Math.min(base + jitter, 5000);
}

async function runWithRetryAndTimeout<T>(
  params: {
    provider: 'gemini' | 'openai-compatible';
    model: string;
    prompt: string;
    systemInstruction?: string;
    responseMimeType?: 'application/json' | 'text/plain';
    responseSchema?: unknown;
    schema?: z.ZodType<T>;
    timeoutMs: number;
    maxRetries: number;
    transport: AiTransport;
  }
): Promise<T> {
  let lastErr: AiServiceError | null = null;

  for (let attempt = 0; attempt <= params.maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), params.timeoutMs);

    try {
      const result = await params.transport.call({
        provider: params.provider,
        model: params.model,
        prompt: params.prompt,
        systemInstruction: params.systemInstruction,
        responseMimeType: params.responseMimeType,
        responseSchema: params.responseSchema,
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (params.schema) {
        return safeJsonParse(result.text, params.schema);
      }
      return (result.text ?? '').trim() as unknown as T;
    } catch (rawErr: unknown) {
      clearTimeout(timer);
      const classified = classifyUpstreamError(rawErr, params.provider, params.model);
      lastErr = classified;

      // Never retry missing/invalid keys, daily quota exhaustion, or invalid schema/model 404
      const nonRetryable =
        classified.code === 'AI_UNAVAILABLE' ||
        classified.code === 'AI_KEY_INVALID' ||
        classified.code === 'AI_MODEL_UNAVAILABLE' ||
        classified.isDailyQuota === true ||
        (classified.retryAfterSeconds !== undefined && classified.retryAfterSeconds > 15);

      if (nonRetryable || attempt >= params.maxRetries) {
        throw classified;
      }

      const delayMs = computeBackoffWithJitter(attempt, classified.retryAfterSeconds);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }

  throw lastErr ?? new AiServiceError('AI processing failed.', 502, 'AI_ERROR');
}

export async function executeAiRequest<T>(opts: AiRequestOptions<T>): Promise<AiCallResult<T>> {
  const startedAt = Date.now();
  const timeoutMs =
    opts.timeoutMs ?? (Number(process.env.AI_REQUEST_TIMEOUT_MS) || 45_000);
  const maxRetries = opts.maxRetries ?? 2;
  const transport = opts.transport ?? testTransportOverride ?? defaultAiTransport;
  const allowFallback = opts.allowFallback !== false;

  // 1. Check response cache
  if (opts.cacheKey && !opts.bypassCache) {
    const cached = responseCache.get(opts.cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      logAiUsage({
        userId: opts.userId,
        projectId: opts.projectId,
        provider: cached.providerUsed,
        model: cached.modelUsed,
        operation: opts.operation,
        status: 'cached',
        durationMs: 0,
        cached: true,
      });
      return {
        data: cached.value as T,
        providerUsed: cached.providerUsed,
        modelUsed: cached.modelUsed,
        fallbackUsed: false,
        cached: true,
        durationMs: 0,
      };
    }
  }

  // 2. Deduplicate identical in-flight requests
  if (opts.dedupKey && inFlightRequests.has(opts.dedupKey)) {
    return (await inFlightRequests.get(opts.dedupKey)!) as AiCallResult<T>;
  }

  const runPromise = (async (): Promise<AiCallResult<T>> => {
    await acquireSlot();
    try {
      // Build ordered provider/model chain
      const attempts: Array<{ provider: 'gemini' | 'openai-compatible'; model: string; isFallback: boolean }> = [];

      if (isGeminiConfigured() || opts.transport || testTransportOverride) {
        attempts.push({ provider: 'gemini', model: PRIMARY_GEMINI_MODEL, isFallback: false });
        const fallbackGemini = getFallbackGeminiModel();
        if (allowFallback && fallbackGemini && fallbackGemini !== PRIMARY_GEMINI_MODEL) {
          attempts.push({ provider: 'gemini', model: fallbackGemini, isFallback: true });
        }
      }

      const ext = getExternalFallbackConfig();
      if (allowFallback && ext.configured) {
        attempts.push({ provider: 'openai-compatible', model: ext.model, isFallback: true });
      }

      if (attempts.length === 0) {
        throw new AiServiceError(
          'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable AI analysis.',
          503,
          'AI_UNAVAILABLE'
        );
      }

      let primaryError: AiServiceError | null = null;

      for (const candidate of attempts) {
        try {
          const data = await runWithRetryAndTimeout<T>({
            provider: candidate.provider,
            model: candidate.model,
            prompt: opts.prompt,
            systemInstruction: opts.systemInstruction,
            responseMimeType: opts.responseMimeType,
            responseSchema: opts.responseSchema,
            schema: opts.schema,
            timeoutMs,
            maxRetries: candidate.isFallback ? 1 : maxRetries,
            transport,
          });

          const durationMs = Date.now() - startedAt;
          logAiUsage({
            userId: opts.userId,
            projectId: opts.projectId,
            provider: candidate.provider,
            model: candidate.model,
            operation: opts.operation,
            status: 'success',
            durationMs,
          });

          if (opts.cacheKey) {
            if (responseCache.size >= MAX_CACHE_ENTRIES) {
              const firstKey = responseCache.keys().next().value;
              if (firstKey) responseCache.delete(firstKey);
            }
            responseCache.set(opts.cacheKey, {
              value: data,
              expiresAt: Date.now() + CACHE_TTL_MS,
              providerUsed: candidate.provider,
              modelUsed: candidate.model,
            });
          }

          return {
            data,
            providerUsed: candidate.provider,
            modelUsed: candidate.model,
            fallbackUsed: candidate.isFallback,
            cached: false,
            durationMs,
          };
        } catch (err: unknown) {
          const classified = classifyUpstreamError(err, candidate.provider, candidate.model);
          if (!primaryError) primaryError = classified;

          logAiUsage({
            userId: opts.userId,
            projectId: opts.projectId,
            provider: candidate.provider,
            model: candidate.model,
            operation: opts.operation,
            status: 'error',
            durationMs: Date.now() - startedAt,
            errorCode: classified.code,
            errorMessage: classified.message,
          });

          // If key is missing or invalid, do not continue calling Gemini fallback with same broken key
          if (classified.code === 'AI_KEY_INVALID' || classified.code === 'AI_UNAVAILABLE') {
            // Only continue if next candidate is external OpenAI-compatible provider
            const hasExtRemaining = attempts.some(
              (a) => a.provider === 'openai-compatible' && a !== candidate
            );
            if (!hasExtRemaining) throw classified;
          }
        }
      }

      throw primaryError ?? new AiServiceError('All configured AI providers failed.', 503, 'AI_UNAVAILABLE');
    } finally {
      releaseSlot();
    }
  })();

  if (opts.dedupKey) {
    inFlightRequests.set(opts.dedupKey, runPromise);
  }
  try {
    return await runPromise;
  } finally {
    if (opts.dedupKey) {
      inFlightRequests.delete(opts.dedupKey);
    }
  }
}
