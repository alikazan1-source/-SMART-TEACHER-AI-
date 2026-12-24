import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  generateWithBackupProviders,
  getPreferredEcoFreeProvider,
  getRequestPreferredAiAgent,
  hasConfiguredBackupProviders,
  isBackupProviderConfigured,
  isBackupProviderInCooldown,
  isEcoFreeModeEnabled,
  recordAiProviderExecution,
} from './aiFailoverProvider';
import {
  SHIA_TWELVER_EDITORIAL_DIRECTIVE,
  enforceTwelverSalutation,
} from '../src/services/islamicSalutationGuard';

export const MODEL_NAME = 'gemini-4-hydrogen';
export const FALLBACK_MODEL_NAME = 'gemini-3.5-flash-lite';
export const OVERFLOW_FALLBACK_MODELS = [FALLBACK_MODEL_NAME] as const;

// Per-model cooldown tracker: prevents wasting latency on a model that just returned
// 429 daily quota exhaustion (1–4h) or 503 high-demand congestion (8–20s).
const modelCooldownUntil = new Map<string, number>();
const dailyQuotaExhaustedUntil = new Map<string, number>();

export function isModelInCooldown(model: string): boolean {
  const until = modelCooldownUntil.get(model) || 0;
  if (until <= Date.now()) {
    modelCooldownUntil.delete(model);
    return false;
  }
  return true;
}

export function isModelDailyQuotaExhausted(model: string): boolean {
  const until = dailyQuotaExhaustedUntil.get(model) || 0;
  if (until <= Date.now()) {
    dailyQuotaExhaustedUntil.delete(model);
    return false;
  }
  return true;
}

export function setModelCooldown(model: string, durationMs: number): void {
  const nextUntil = Date.now() + durationMs;
  const current = modelCooldownUntil.get(model) || 0;
  if (nextUntil > current) {
    modelCooldownUntil.set(model, nextUntil);
  }
}

export function isGeminiModelInCooldown(model: string): boolean {
  return isModelInCooldown(model) || isModelDailyQuotaExhausted(model);
}

export function resetGeminiModelCooldownsForTest(): void {
  modelCooldownUntil.clear();
  dailyQuotaExhaustedUntil.clear();
}

export function thinkingConfigFor(model: string, preferred: 'minimal' | 'low'): Record<string, unknown> {
  // gemini-4-hydrogen only supports LOW+ thinking (MINIMAL throws 400 INVALID_ARGUMENT).
  if (model === MODEL_NAME) {
    return { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } };
  }
  if (model === FALLBACK_MODEL_NAME) {
    return {
      thinkingConfig: {
        thinkingLevel: preferred === 'minimal' ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
      },
    };
  }
  // Overflow 3.5 models omit thinkingConfig for maximum speed & compatibility.
  return {};
}

export function getAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  const client = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  // Automatically enforce Twelver Shia salutation rules across every Gemini text/JSON request & response
  const rawGenerateContent = client.models.generateContent.bind(client.models);
  client.models.generateContent = (async (params: Parameters<typeof rawGenerateContent>[0]) => {
    const config = params?.config ? { ...params.config } : {};
    const modalities = (config as { responseModalities?: string[] }).responseModalities;
    const isMediaOnly =
      Array.isArray(modalities) &&
      (modalities.includes('AUDIO') || modalities.includes('IMAGE')) &&
      !modalities.includes('TEXT');

    if (!isMediaOnly) {
      const existingSys = config.systemInstruction;
      if (typeof existingSys === 'string') {
        if (!existingSys.includes('المذهب الشيعي الإثني عشري')) {
          config.systemInstruction = `${existingSys}\n\n${SHIA_TWELVER_EDITORIAL_DIRECTIVE}`;
        }
      } else if (!existingSys) {
        config.systemInstruction = SHIA_TWELVER_EDITORIAL_DIRECTIVE;
      }
    }

    const res = await rawGenerateContent({ ...params, config });
    if (res && typeof res === 'object' && !isMediaOnly) {
      return new Proxy(res, {
        get(target, prop, receiver) {
          if (prop === 'text') {
            const rawText = Reflect.get(target, 'text', receiver);
            return typeof rawText === 'string' ? enforceTwelverSalutation(rawText) : rawText;
          }
          const value = Reflect.get(target, prop, receiver);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
    }
    return res;
  }) as typeof client.models.generateContent;

  return client;
}

// Dedicated module-scope v1beta client for Gemini 3.8 TTS (speechMetadata & speechConfig require v1beta)
let cachedTtsClient: GoogleGenAI | null = null;
export function getTtsAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  if (!cachedTtsClient) {
    cachedTtsClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedTtsClient;
}

export function getErrorStatus(err: unknown): number {
  if (typeof err === 'object' && err !== null && 'status' in err) {
    return Number((err as { status?: unknown }).status) || 0;
  }
  return 0;
}

export function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const status = getErrorStatus(err);
  return status === 429 || msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('quota');
}

export function isTransientApiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const status = getErrorStatus(err);
  return (
    status === 429 ||
    status === 503 ||
    status === 500 ||
    status === 504 ||
    msg.includes('429') ||
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('timeout') ||
    msg.includes('ECONNRESET') ||
    msg.includes('fetch failed')
  );
}

export function repairMalformedJson(raw: string): string {
  // 1. Fix missing opening quote after colon before an unquoted string value ending in `"` (e.g. `"hint": عكس السر",`)
  let fixed = raw.replace(
    /:\s*(?![\s{\["\d\-]|true\b|false\b|null\b)([^,\n\r}\]]+)"(?=\s*[,}\]])/g,
    (_m, val: string) => `: "${val.replace(/\\?"/g, '\\"')}"`
  );
  // 2. Remove trailing commas before closing object/array brackets
  fixed = fixed.replace(/,\s*([}\]])/g, '$1');
  // 3. Escape unescaped literal control newlines/tabs inside JSON strings
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < fixed.length; i++) {
    const ch = fixed[i];
    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
      } else if (ch === '\\') {
        out += ch;
        escaped = true;
      } else if (ch === '"') {
        out += ch;
        inString = false;
      } else if (ch === '\n') {
        out += '\\n';
      } else if (ch === '\r') {
        out += '\\r';
      } else if (ch === '\t') {
        out += '\\t';
      } else {
        out += ch;
      }
    } else {
      if (ch === '"') inString = true;
      out += ch;
    }
  }
  return out;
}

export function parseJsonSafe<T>(rawText: string | undefined, fallback: T): T {
  const trimmed = (rawText ?? '').trim();
  if (!trimmed) return fallback;
  const cleaned = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    const candidate =
      firstBrace !== -1 && lastBrace > firstBrace
        ? cleaned.slice(firstBrace, lastBrace + 1)
        : cleaned;
    try {
      return JSON.parse(candidate) as T;
    } catch {
      try {
        return JSON.parse(repairMalformedJson(candidate)) as T;
      } catch {
        throw new Error('استجابة الذكاء الاصطناعي لم تكن بصيغة JSON صالحة. يرجى إعادة المحاولة.');
      }
    }
  }
}

export async function withRetry<T>(
  fn: () => Promise<T>,
  retries = 2,
  maxBudgetMs = 45_000
): Promise<T> {
  const startedAt = Date.now();
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const elapsed = Date.now() - startedAt;
      // Never sleep-retry 429 quota exhaustion on the same model — immediately let fallback chain switch models
      if (isQuotaError(err) || !isTransientApiError(err) || attempt === retries || elapsed >= maxBudgetMs) {
        throw err;
      }
      const jitter = Math.floor(Math.random() * 450);
      const baseDelay = isServiceUnavailableError(err) ? 1600 : 900;
      const delayMs = Math.min(5000, baseDelay * Math.pow(1.6, attempt) + jitter);
      if (elapsed + delayMs >= maxBudgetMs) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw lastError;
}

export async function withCallTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Gemini upstream timeout after ${Math.round(timeoutMs / 1000)}s`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function isDailyQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  if (
    msg.includes('PerDay') ||
    msg.includes('per day') ||
    msg.includes('free_tier_requests') ||
    msg.includes('86400s')
  ) {
    return true;
  }
  const retryMatch =
    msg.match(/retry in\s+(\d+(?:\.\d+)?)s/i) || msg.match(/"retryDelay"\s*:\s*"(\d+)s"/i);
  const waitSec = retryMatch ? Number(retryMatch[1]) : 0;
  return Number.isFinite(waitSec) && waitSec > 180;
}

export function isServiceUnavailableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const status = getErrorStatus(err);
  return status === 503 || msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('high demand');
}

export function parseQuotaRetryMs(err: unknown): number {
  const msg = err instanceof Error ? err.message : String(err);
  const retryMatch =
    msg.match(/retry in\s+(\d+(?:\.\d+)?)s/i) || msg.match(/"retryDelay"\s*:\s*"(\d+)s"/i);
  const waitSec = retryMatch ? Number(retryMatch[1]) : 0;
  if (Number.isFinite(waitSec) && waitSec > 0) {
    return Math.min(4 * 60 * 60 * 1000, Math.max(60 * 60 * 1000, Math.round(waitSec * 1000)));
  }
  return 60 * 60 * 1000;
}

export function recordModelFailureCooldown(model: string, err: unknown): void {
  if (isQuotaError(err)) {
    if (isDailyQuotaError(err)) {
      const durationMs = parseQuotaRetryMs(err);
      setModelCooldown(model, durationMs);
      const nextUntil = Date.now() + durationMs;
      const current = dailyQuotaExhaustedUntil.get(model) || 0;
      if (nextUntil > current) {
        dailyQuotaExhaustedUntil.set(model, nextUntil);
      }
    } else {
      setModelCooldown(model, 60 * 1000);
    }
  } else if (isServiceUnavailableError(err)) {
    // Brief cooldown during high-demand spikes so concurrent sub-tasks route to another model immediately
    setModelCooldown(model, 8 * 1000);
  }
}

export function recordGeminiModelFailure(model: string, err: unknown): void {
  recordModelFailureCooldown(model, err);
}

export function triggerPrimaryCooldown(err: unknown): void {
  recordModelFailureCooldown(MODEL_NAME, err);
}

/**
 * Executes a resilient fallback call across valid fast models (gemini-3.5-flash-lite & gemini-4-hydrogen)
 * with multi-round exponential backoff to survive temporary 503 high-demand spikes smoothly
 * while strictly skipping models whose daily quota is exhausted.
 */
export async function runFallbackChain<T>(
  fallbackFn: (model: string) => Promise<T>,
  attemptTimeoutMs: number,
  maxBudgetMs: number
): Promise<T> {
  const startedAt = Date.now();
  const preferredAgent = getRequestPreferredAiAgent();
  const allCandidates: string[] = Array.from(
    new Set(
      preferredAgent === 'gemini'
        ? [MODEL_NAME, FALLBACK_MODEL_NAME, ...OVERFLOW_FALLBACK_MODELS]
        : [FALLBACK_MODEL_NAME, MODEL_NAME]
    )
  );
  const nonDailyExhausted = allCandidates.filter((m) => !isModelDailyQuotaExhausted(m));
  const eligible = nonDailyExhausted.length > 0 ? nonDailyExhausted : allCandidates;
  const healthy = eligible.filter((m) => !isModelInCooldown(m));
  const cooledDown = eligible.filter((m) => isModelInCooldown(m));
  const firstRound = healthy.length > 0 ? healthy : cooledDown.length > 0 ? cooledDown : eligible;
  const totalRounds = nonDailyExhausted.length > 0 ? 4 : 1;
  const orderedCandidates: Array<{ model: string; round: number }> = [];
  for (let round = 0; round < totalRounds; round++) {
    for (const model of firstRound) {
      orderedCandidates.push({ model, round });
    }
  }

  let lastError: unknown;
  for (let i = 0; i < orderedCandidates.length; i++) {
    const { model, round } = orderedCandidates[i];
    if (round > 0 && isModelDailyQuotaExhausted(model)) {
      continue;
    }
    const elapsed = Date.now() - startedAt;
    const remaining = maxBudgetMs - elapsed;
    if (remaining < 8_000 && lastError) {
      break;
    }

    const perCallTimeout = Math.max(12_000, Math.min(attemptTimeoutMs, remaining));
    const retriesForModel = round === 0 && !isModelInCooldown(model) ? 1 : 0;

    try {
      const res = await withRetry(
        () => withCallTimeout(fallbackFn(model), perCallTimeout),
        retriesForModel,
        Math.min(remaining, perCallTimeout + 8_000)
      );
      recordAiProviderExecution({
        providerId: 'gemini',
        model,
        taskName: 'gemini_fallback',
      });
      return res;
    } catch (err) {
      lastError = err;
      recordModelFailureCooldown(model, err);
      if (isGeminiConfigError(err)) {
        throw err;
      }
      const errStatus = getErrorStatus(err);
      const errMsg = err instanceof Error ? err.message : String(err || '');
      const isModelSpecificError =
        errStatus === 404 ||
        errStatus === 400 ||
        errMsg.includes('NOT_FOUND') ||
        errMsg.includes('is not found') ||
        errMsg.includes('INVALID_ARGUMENT');
      if (isModelSpecificError) {
        setModelCooldown(model, 5 * 60 * 1000);
        if (i < firstRound.length - 1) {
          continue;
        }
        throw err;
      }
      if (!isTransientApiError(err)) {
        throw err;
      }
      if (isDailyQuotaError(err) && firstRound.every((m) => isModelDailyQuotaExhausted(m))) {
        break;
      }
      const baseWait = isServiceUnavailableError(err)
        ? 1800 * Math.pow(1.65, Math.min(round, 3))
        : 1200 * Math.pow(1.5, Math.min(round, 3));
      const waitMs = Math.min(6500, Math.round(baseWait + Math.random() * 550));
      if (i < orderedCandidates.length - 1 && Date.now() - startedAt + waitMs + 6_000 < maxBudgetMs) {
        await new Promise((r) => setTimeout(r, waitMs));
      } else if (Date.now() - startedAt + 6_000 >= maxBudgetMs) {
        break;
      }
    }
  }
  throw lastError || new Error('503 UNAVAILABLE: All fallback models are currently busy.');
}

export async function generateWithResilience<T>(
  primaryFn: (model: string) => Promise<T>,
  fallbackFn?: (model: string) => Promise<T>,
  maxBudgetMs = 55_000
): Promise<T> {
  const primaryAttemptMs = fallbackFn
    ? Math.max(16_000, Math.min(Math.round(maxBudgetMs * 0.5), 30_000))
    : Math.max(20_000, Math.min(maxBudgetMs, 52_000));

  const preferredAgent = getRequestPreferredAiAgent();
  const ecoPreferLite = preferredAgent === 'auto' && isEcoFreeModeEnabled();
  if (fallbackFn && (preferredAgent === 'gemini_lite' || ecoPreferLite || isModelInCooldown(MODEL_NAME))) {
    return await runFallbackChain(fallbackFn, Math.min(maxBudgetMs, 42_000), maxBudgetMs);
  }

  const startedAt = Date.now();
  try {
    const res = await withCallTimeout(primaryFn(MODEL_NAME), primaryAttemptMs);
    recordAiProviderExecution({
      providerId: 'gemini',
      model: MODEL_NAME,
      taskName: 'gemini_primary',
    });
    return res;
  } catch (err) {
    recordModelFailureCooldown(MODEL_NAME, err);
    const remainingMs = Math.max(25_000, maxBudgetMs - (Date.now() - startedAt));
    if (fallbackFn && (isQuotaError(err) || isTransientApiError(err))) {
      return await runFallbackChain(fallbackFn, Math.min(remainingMs, 40_000), remainingMs);
    }
    throw err;
  }
}

export async function generateWithHedgedFallback<T>(
  primaryFn: (model: string) => Promise<T>,
  fallbackFn: (model: string) => Promise<T>,
  hedgeDelayMs = 14_000,
  totalTimeoutMs = 60_000
): Promise<T> {
  const fallbackAttemptMs = Math.min(45_000, Math.max(28_000, totalTimeoutMs - 8_000));

  const preferredAgent = getRequestPreferredAiAgent();
  const ecoPreferLite = preferredAgent === 'auto' && isEcoFreeModeEnabled();
  if (preferredAgent === 'gemini_lite' || ecoPreferLite || isModelInCooldown(MODEL_NAME)) {
    return await runFallbackChain(fallbackFn, fallbackAttemptMs, totalTimeoutMs);
  }

  return await new Promise<T>((resolve, reject) => {
    let settled = false;
    let fallbackStarted = false;
    let primaryFailed = false;
    let fallbackFailed = false;
    let primaryErr: unknown;
    let fallbackErr: unknown;

    const finishResolve = (val: T) => {
      if (settled) return;
      settled = true;
      clearTimeout(hedgeTimer);
      clearTimeout(hardTimer);
      resolve(val);
    };

    const finishReject = (err: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(hedgeTimer);
      clearTimeout(hardTimer);
      reject(err);
    };

    const startFallback = () => {
      if (settled || fallbackStarted) return;
      fallbackStarted = true;
      clearTimeout(hedgeTimer);
      runFallbackChain(fallbackFn, fallbackAttemptMs, Math.max(32_000, totalTimeoutMs - 4_000)).then(
        (res) => finishResolve(res),
        (err) => {
          fallbackFailed = true;
          fallbackErr = err;
          if (primaryFailed) {
            finishReject(fallbackErr || primaryErr);
          }
        }
      );
    };

    const hedgeTimer = setTimeout(() => {
      startFallback();
    }, hedgeDelayMs);

    const hardTimer = setTimeout(() => {
      finishReject(new Error(`Gemini upstream timeout after ${Math.round(totalTimeoutMs / 1000)}s`));
    }, totalTimeoutMs);

    withCallTimeout(primaryFn(MODEL_NAME), totalTimeoutMs - 2_000).then(
      (res) => {
        recordAiProviderExecution({
          providerId: 'gemini',
          model: MODEL_NAME,
          taskName: 'gemini_primary',
        });
        finishResolve(res);
      },
      (err) => {
        primaryFailed = true;
        primaryErr = err;
        recordModelFailureCooldown(MODEL_NAME, err);
        if (!fallbackStarted) {
          startFallback();
        } else if (fallbackFailed) {
          finishReject(fallbackErr || primaryErr);
        }
      }
    );
  });
}

export function isGeminiConfigured(): boolean {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

export function isAllGeminiModelsInCooldown(): boolean {
  const all = Array.from(new Set([MODEL_NAME, FALLBACK_MODEL_NAME, ...OVERFLOW_FALLBACK_MODELS]));
  return all.every((m) => isModelInCooldown(m));
}

export function isAllGeminiModelsDailyQuotaExhausted(): boolean {
  const all = Array.from(new Set([MODEL_NAME, FALLBACK_MODEL_NAME, ...OVERFLOW_FALLBACK_MODELS]));
  return all.every((m) => isModelDailyQuotaExhausted(m));
}

export function isGeminiConfigError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return (
    msg.includes('GEMINI_API_KEY') ||
    msg.includes('API_KEY_INVALID') ||
    msg.includes('PERMISSION_DENIED')
  );
}

export function getGeminiRuntimeStatus(): { configured: boolean; inCooldown: boolean } {
  return {
    configured: isGeminiConfigured(),
    inCooldown: isAllGeminiModelsInCooldown(),
  };
}

export interface TextAiLikeResponse {
  text?: string;
  usageMetadata?: { totalTokenCount?: number };
}

/**
 * Wraps a Gemini text/JSON call with automatic failover to configured server-side backup
 * providers (Groq -> NVIDIA NIM -> Cohere -> Mistral -> OpenRouter Free -> OpenAI) whenever Gemini hits
 * quota (429), high demand (503), timeout, or configuration error.
 */
export async function runWithBackupFailover<T extends TextAiLikeResponse>(
  geminiTask: () => Promise<T>,
  backup: {
    taskName: string;
    systemInstruction?: string;
    prompt: string;
    expectJson?: boolean;
    maxTokens?: number;
    timeoutMs?: number;
  }
): Promise<TextAiLikeResponse> {
  const canUseBackup = hasConfiguredBackupProviders();
  const preferredAgent = getRequestPreferredAiAgent();

  if (
    (preferredAgent === 'groq' ||
      preferredAgent === 'nvidia' ||
      preferredAgent === 'cohere' ||
      preferredAgent === 'mistral' ||
      preferredAgent === 'openrouter' ||
      preferredAgent === 'openai') &&
    isBackupProviderConfigured(preferredAgent)
  ) {
    const canFallbackToGemini = isGeminiConfigured();
    if (isBackupProviderInCooldown(preferredAgent) && canFallbackToGemini && !isAllGeminiModelsInCooldown()) {
      return await geminiTask();
    }
    try {
      const preferredRes = await generateWithBackupProviders({
        ...backup,
        expectJson: backup.expectJson ?? true,
        preferredProviderId: preferredAgent,
        suppressFinalErrorLog: canFallbackToGemini,
      });
      return {
        text: preferredRes.text,
        usageMetadata: { totalTokenCount: preferredRes.tokensUsed },
      };
    } catch (prefErr) {
      console.warn(
        `[AI Agent] Preferred agent ${preferredAgent} failed for ${backup.taskName}; falling back to Gemini:`,
        prefErr instanceof Error ? prefErr.message : String(prefErr)
      );
      if (canFallbackToGemini) {
        return await geminiTask();
      }
      throw prefErr;
    }
  }

  const ecoFreeProvider =
    preferredAgent === 'auto' && isEcoFreeModeEnabled() ? getPreferredEcoFreeProvider() : null;
  if (ecoFreeProvider) {
    const canFallbackToGemini = isGeminiConfigured();
    try {
      const ecoRes = await generateWithBackupProviders({
        ...backup,
        expectJson: backup.expectJson ?? true,
        preferredProviderId: ecoFreeProvider,
        suppressFinalErrorLog: canFallbackToGemini,
      });
      return {
        text: ecoRes.text,
        usageMetadata: { totalTokenCount: ecoRes.tokensUsed },
      };
    } catch {
      if (canFallbackToGemini) {
        return await geminiTask();
      }
    }
  }

  if (canUseBackup && (!isGeminiConfigured() || isAllGeminiModelsDailyQuotaExhausted())) {
    try {
      const fallbackRes = await generateWithBackupProviders({
        ...backup,
        expectJson: backup.expectJson ?? true,
      });
      return {
        text: fallbackRes.text,
        usageMetadata: { totalTokenCount: fallbackRes.tokensUsed },
      };
    } catch (backupErr) {
      if (isAllGeminiModelsDailyQuotaExhausted()) {
        throw new Error(
          `429 RESOURCE_EXHAUSTED free_tier_requests PerDay: Gemini daily quota exhausted and backup failover unavailable (${backupErr instanceof Error ? backupErr.message : String(backupErr)})`
        );
      }
      throw backupErr;
    }
  }

  try {
    return await geminiTask();
  } catch (err) {
    if (
      canUseBackup &&
      (isQuotaError(err) || isTransientApiError(err) || isGeminiConfigError(err))
    ) {
      console.warn(
        `[AI Failover] Gemini exhausted/unavailable for ${backup.taskName}; routing to backup providers...`
      );
      try {
        const fallbackRes = await generateWithBackupProviders({
          ...backup,
          expectJson: backup.expectJson ?? true,
        });
        return {
          text: fallbackRes.text,
          usageMetadata: { totalTokenCount: fallbackRes.tokensUsed },
        };
      } catch (backupErr) {
        if (isQuotaError(err)) {
          throw err;
        }
        throw backupErr;
      }
    }
    throw err;
  }
}
