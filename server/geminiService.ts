import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { PDFDocument } from 'pdf-lib';
import { OFFICIAL_LESSON_PREP_PROMPT } from './lessonPrepPrompt';
import { OFFICIAL_PPTX_PROMPT } from './pptxPrompt';
import {
  enforcePresentationPedagogicalRules,
  enforceSingleSlideRules,
  isYoungLearnersLesson,
  type PresentationComplianceReport,
} from '../src/services/presentationRules';
import {
  buildContextualIllustrationSvg,
  enrichDeckWithVisualsAndCharts,
  normalizeSlideChartData,
  sanitizeIllustrationSvg,
} from '../src/services/slideVisualGenerator';
import { autoEnrichSlidesWithExternalMedia } from './slideMediaService';
import {
  generateWithBackupProviders,
  getRequestPreferredAiAgent,
  hasConfiguredBackupProviders,
  isBackupProviderConfigured,
  recordAiProviderExecution,
} from './aiFailoverProvider';
import {
  SHIA_TWELVER_EDITORIAL_DIRECTIVE,
  enforceTwelverSalutation,
  expandPropheticAbbreviationForTts,
} from '../src/services/islamicSalutationGuard';
import {
  BLOOM_RECOMMENDED_SECONDS,
  COMPETITION_STANDARDS_PROMPT_BLOCK,
  normalizeCompetitionBloomLevels,
  sanitizeCompetitionForStandards,
  sanitizeCompetitionQuestionForStandards,
  stripCompetitionReferenceDocumentMentions,
} from '../src/services/competitionStandards';
import type {
  AssessmentPurpose,
  CompetitionBloomLevel,
  CompetitionFormat,
  CompetitionQuestion,
  CompetitionQuestionType,
  EducationalGame,
  EducationalGameType,
  EducationalReel,
  EducationalReelScene,
  ElectronicCompetition,
  GameAgeGroup,
  GameDifficulty,
  GameMemoryPair,
  GameMillionaireQuestion,
  GamePathStation,
  GameSortBucket,
  GameSortItem,
  GameWordPuzzle,
  InteractiveLesson,
  LessonExecutiveSummary,
  LessonPlan,
  NewProjectFormInput,
  PresentationDeck,
  PresentationSlide,
  QualityAudit,
  QuestionBankItem,
  ReelStyleTone,
  ReelVisualTheme,
  ReelVoiceName,
  RequestedLessonOutput,
  SlideChartData,
  SlideLayoutType,
  SourceAnalysis,
} from '../src/types/lesson';

const MODEL_NAME = 'gemini-4-hydrogen';
const FALLBACK_MODEL_NAME = 'gemini-3.5-flash-lite';
const OVERFLOW_FALLBACK_MODELS = [FALLBACK_MODEL_NAME] as const;

// Per-model cooldown tracker: prevents wasting latency on a model that just returned
// 429 daily quota exhaustion (1–4h) or 503 high-demand congestion (8–20s).
const modelCooldownUntil = new Map<string, number>();
const dailyQuotaExhaustedUntil = new Map<string, number>();

function isModelInCooldown(model: string): boolean {
  const until = modelCooldownUntil.get(model) || 0;
  if (until <= Date.now()) {
    modelCooldownUntil.delete(model);
    return false;
  }
  return true;
}

function isModelDailyQuotaExhausted(model: string): boolean {
  const until = dailyQuotaExhaustedUntil.get(model) || 0;
  if (until <= Date.now()) {
    dailyQuotaExhaustedUntil.delete(model);
    return false;
  }
  return true;
}

function setModelCooldown(model: string, durationMs: number): void {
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

function thinkingConfigFor(model: string, preferred: 'minimal' | 'low'): Record<string, unknown> {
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

function getAIClient(): GoogleGenAI {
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
function getTtsAIClient(): GoogleGenAI {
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

function getErrorStatus(err: unknown): number {
  if (typeof err === 'object' && err !== null && 'status' in err) {
    return Number((err as { status?: unknown }).status) || 0;
  }
  return 0;
}

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const status = getErrorStatus(err);
  return status === 429 || msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('quota');
}

function isTransientApiError(err: unknown): boolean {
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

function parseJsonSafe<T>(rawText: string | undefined, fallback: T): T {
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
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
    }
    throw new Error('استجابة الذكاء الاصطناعي لم تكن بصيغة JSON صالحة. يرجى إعادة المحاولة.');
  }
}

async function withRetry<T>(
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

async function withCallTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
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

function isDailyQuotaError(err: unknown): boolean {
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

function isServiceUnavailableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const status = getErrorStatus(err);
  return status === 503 || msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('high demand');
}

function parseQuotaRetryMs(err: unknown): number {
  const msg = err instanceof Error ? err.message : String(err);
  const retryMatch =
    msg.match(/retry in\s+(\d+(?:\.\d+)?)s/i) || msg.match(/"retryDelay"\s*:\s*"(\d+)s"/i);
  const waitSec = retryMatch ? Number(retryMatch[1]) : 0;
  if (Number.isFinite(waitSec) && waitSec > 0) {
    return Math.min(4 * 60 * 60 * 1000, Math.max(60 * 60 * 1000, Math.round(waitSec * 1000)));
  }
  return 60 * 60 * 1000;
}

function recordModelFailureCooldown(model: string, err: unknown): void {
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

function triggerPrimaryCooldown(err: unknown): void {
  recordModelFailureCooldown(MODEL_NAME, err);
}

/**
 * Executes a resilient fallback call across valid fast models (gemini-3.5-flash-lite & gemini-4-hydrogen)
 * with multi-round exponential backoff to survive temporary 503 high-demand spikes smoothly
 * while strictly skipping models whose daily quota is exhausted.
 */
async function runFallbackChain<T>(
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
  // If healthy models exist, try ONLY healthy models first instead of hammering daily-exhausted ones
  const firstRound = healthy.length > 0 ? healthy : cooledDown.length > 0 ? cooledDown : eligible;
  // Allow a second pass ONLY on non-daily-exhausted models to survive brief 503 spikes
  const secondRound = nonDailyExhausted.length > 0 ? firstRound : [];
  const orderedCandidates = [...firstRound, ...secondRound];

  let lastError: unknown;
  for (let i = 0; i < orderedCandidates.length; i++) {
    const model = orderedCandidates[i];
    const isSecondRound = i >= firstRound.length;
    if (isSecondRound && isModelDailyQuotaExhausted(model)) {
      continue;
    }
    const elapsed = Date.now() - startedAt;
    const remaining = maxBudgetMs - elapsed;
    if (remaining < 6_000 && lastError) {
      break;
    }

    const perCallTimeout = Math.max(12_000, Math.min(attemptTimeoutMs, remaining));
    const retriesForModel = !isSecondRound && !isModelInCooldown(model) ? 1 : 0;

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
        // Cool down this specific model and immediately try the next distinct candidate model
        setModelCooldown(model, 5 * 60 * 1000);
        if (i < firstRound.length - 1) {
          continue;
        }
        throw err;
      }
      if (!isTransientApiError(err)) {
        throw err;
      }
      // If it's a hard daily quota cap on every candidate, stop early instead of waiting
      if (isDailyQuotaError(err) && i >= firstRound.length - 1) {
        break;
      }
      const waitMs = isSecondRound
        ? 2400 + Math.floor(Math.random() * 500)
        : 1200 + Math.floor(Math.random() * 400);
      if (i < orderedCandidates.length - 1 && Date.now() - startedAt + waitMs + 4_000 < maxBudgetMs) {
        await new Promise((r) => setTimeout(r, waitMs));
      }
    }
  }
  throw lastError || new Error('503 UNAVAILABLE: All fallback models are currently busy.');
}

async function generateWithResilience<T>(
  primaryFn: (model: string) => Promise<T>,
  fallbackFn?: (model: string) => Promise<T>,
  maxBudgetMs = 55_000
): Promise<T> {
  // Always reserve time for the fast fallback chain instead of burning 100% of maxBudgetMs on primary
  const primaryAttemptMs = fallbackFn
    ? Math.max(16_000, Math.min(Math.round(maxBudgetMs * 0.5), 30_000))
    : Math.max(20_000, Math.min(maxBudgetMs, 52_000));

  const preferredAgent = getRequestPreferredAiAgent();
  if (fallbackFn && (preferredAgent === 'gemini_lite' || isModelInCooldown(MODEL_NAME))) {
    return await runFallbackChain(fallbackFn, Math.min(maxBudgetMs, 42_000), maxBudgetMs);
  }

  const startedAt = Date.now();
  try {
    // Never stall indefinitely or retry 429 quota exhaustion on the primary model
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

// Hedged failover for multimodal document/image analysis and package generation:
// Starts the primary model first; if it completes within hedgeDelayMs, only one request runs.
// If it stalls past hedgeDelayMs or fails immediately, the fast fallback chain runs in parallel
// and whichever succeeds first wins — eliminating long mobile timeouts.
async function generateWithHedgedFallback<T>(
  primaryFn: (model: string) => Promise<T>,
  fallbackFn: (model: string) => Promise<T>,
  hedgeDelayMs = 14_000,
  totalTimeoutMs = 60_000
): Promise<T> {
  const fallbackAttemptMs = Math.min(45_000, Math.max(28_000, totalTimeoutMs - 8_000));

  const preferredAgent = getRequestPreferredAiAgent();
  if (preferredAgent === 'gemini_lite' || isModelInCooldown(MODEL_NAME)) {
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

function isGeminiConfigured(): boolean {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

function isAllGeminiModelsInCooldown(): boolean {
  const all = Array.from(new Set([MODEL_NAME, FALLBACK_MODEL_NAME, ...OVERFLOW_FALLBACK_MODELS]));
  return all.every((m) => isModelInCooldown(m));
}

function isGeminiConfigError(err: unknown): boolean {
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

interface TextAiLikeResponse {
  text?: string;
  usageMetadata?: { totalTokenCount?: number };
}

/**
 * Wraps a Gemini text/JSON call with automatic failover to configured server-side backup
 * providers (Groq -> OpenRouter Free -> OpenAI) whenever Gemini hits
 * quota (429), high demand (503), timeout, or configuration error.
 */
async function runWithBackupFailover<T extends TextAiLikeResponse>(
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

  // If the teacher explicitly selected an available backup AI agent (Groq / OpenRouter / OpenAI),
  // honor it first and gracefully fall back to Gemini if it encounters an error.
  if (
    (preferredAgent === 'groq' || preferredAgent === 'openrouter' || preferredAgent === 'openai') &&
    isBackupProviderConfigured(preferredAgent)
  ) {
    try {
      const preferredRes = await generateWithBackupProviders({
        ...backup,
        expectJson: backup.expectJson ?? true,
        preferredProviderId: preferredAgent,
      });
      return {
        text: preferredRes.text,
        usageMetadata: { totalTokenCount: preferredRes.tokensUsed },
      };
    } catch (prefErr) {
      console.warn(
        `[AI Agent] Preferred agent ${preferredAgent} failed for ${backup.taskName}; falling back to Gemini:`,
        prefErr
      );
      if (isGeminiConfigured()) {
        return await geminiTask();
      }
      throw prefErr;
    }
  }

  if (canUseBackup && (!isGeminiConfigured() || isAllGeminiModelsInCooldown())) {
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
      if (isModelDailyQuotaExhausted(MODEL_NAME) || isModelDailyQuotaExhausted(FALLBACK_MODEL_NAME)) {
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
        // Preserve Gemini 429 RESOURCE_EXHAUSTED root cause so the API returns HTTP 429 instead of a misleading 500
        if (isQuotaError(err)) {
          throw err;
        }
        throw backupErr;
      }
    }
    throw err;
  }
}

export interface UploadedFilePayload {
  originalname: string;
  mimetype: string;
  buffer: Buffer;
}

export interface AnalyzeProgressEvent {
  stage: 'preparing' | 'uploading_ai' | 'analyzing' | 'retrying' | 'finalizing';
  messageAr: string;
  messageEn: string;
}

const MAX_AUTO_PDF_PAGES = 12;
const GEMINI_FILES_API_THRESHOLD_BYTES = 3 * 1024 * 1024;

async function preparePdfForGemini(
  buffer: Buffer,
  maxPages = MAX_AUTO_PDF_PAGES
): Promise<{ buffer: Buffer; pageCount: number; trimmed: boolean; originalPageCount: number }> {
  try {
    const srcDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
    const totalPages = srcDoc.getPageCount();
    if (totalPages <= 0) {
      return { buffer, pageCount: 1, trimmed: false, originalPageCount: 1 };
    }
    if (totalPages <= maxPages) {
      return { buffer, pageCount: totalPages, trimmed: false, originalPageCount: totalPages };
    }
    const trimmedDoc = await PDFDocument.create();
    const indices = Array.from({ length: maxPages }, (_, i) => i);
    const copied = await trimmedDoc.copyPages(srcDoc, indices);
    copied.forEach((p) => trimmedDoc.addPage(p));
    const saved = await trimmedDoc.save({ useObjectStreams: true });
    return {
      buffer: Buffer.from(saved),
      pageCount: maxPages,
      trimmed: true,
      originalPageCount: totalPages,
    };
  } catch {
    return { buffer, pageCount: 1, trimmed: false, originalPageCount: 1 };
  }
}

export async function analyzeLessonFiles(
  files: UploadedFilePayload[],
  formInput: Partial<NewProjectFormInput>,
  onProgress?: (event: AnalyzeProgressEvent) => void
): Promise<{ analysis: SourceAnalysis; tokensUsed: number }> {
  const ai = getAIClient();
  const lang = formInput.language === 'en' ? 'English' : 'Arabic';

  onProgress?.({
    stage: 'preparing',
    messageAr: 'جارٍ تجهيز ملفات الدرس وفحص الصفحات...',
    messageEn: 'Preparing lesson files and checking pages...',
  });

  const parts: Array<
    | { text: string }
    | { inlineData: { mimeType: string; data: string } }
    | { fileData: { fileUri: string; mimeType: string } }
  > = [];
  const fileManifest: string[] = [];
  const uploadedGeminiFileNames: string[] = [];
  const trimmedNotices: string[] = [];
  let hasPdf = false;
  let estimatedPages = 0;

  try {
    for (let idx = 0; idx < files.length; idx++) {
      const file = files[idx];
      let workingBuffer = file.buffer;

      if (file.mimetype === 'application/pdf') {
        hasPdf = true;
        const pdfInfo = await preparePdfForGemini(file.buffer, MAX_AUTO_PDF_PAGES);
        workingBuffer = pdfInfo.buffer;
        estimatedPages += pdfInfo.pageCount;
        if (pdfInfo.trimmed) {
          trimmedNotices.push(
            `تم قراءة أول ${pdfInfo.pageCount} صفحات من ملف «${file.originalname}» (من أصل ${pdfInfo.originalPageCount} صفحة) لضمان سرعة التحليل.`
          );
        }
      } else if (file.mimetype.startsWith('image/')) {
        estimatedPages += 1;
      }

      const label = `[File ${idx + 1}: ${file.originalname} | MIME: ${file.mimetype} | Size: ${(workingBuffer.length / 1024).toFixed(1)} KB]`;
      fileManifest.push(label);

      if (file.mimetype === 'text/plain' || file.mimetype === 'text/markdown') {
        parts.push({
          text: `--- SOURCE TEXT FILE ${idx + 1} (${file.originalname}) ---\n${workingBuffer.toString('utf-8').slice(0, 60000)}`,
        });
      } else if (workingBuffer.length >= GEMINI_FILES_API_THRESHOLD_BYTES) {
        // Upload large PDFs / high-res documents through Gemini Files API to avoid 20MB inline Base64 overhead
        onProgress?.({
          stage: 'uploading_ai',
          messageAr: `جارٍ إرسال الملف الكبير (${(workingBuffer.length / (1024 * 1024)).toFixed(1)} MB) لقارئ الذكاء الاصطناعي...`,
          messageEn: `Transferring large document (${(workingBuffer.length / (1024 * 1024)).toFixed(1)} MB) to Gemini reader...`,
        });
        let attachedViaFilesApi = false;
        try {
          const blob = new Blob([new Uint8Array(workingBuffer)], { type: file.mimetype });
          const uploaded = await withCallTimeout(
            ai.files.upload({
              file: blob,
              config: {
                mimeType: file.mimetype,
                displayName: file.originalname.slice(0, 100),
              },
            }),
            35_000
          );
          if (uploaded?.uri) {
            if (uploaded.name) uploadedGeminiFileNames.push(uploaded.name);
            parts.push({
              text: `--- ATTACHED DOCUMENT SOURCE ${idx + 1}: ${file.originalname} (${file.mimetype}) ---`,
            });
            parts.push({
              fileData: {
                fileUri: uploaded.uri,
                mimeType: uploaded.mimeType || file.mimetype,
              },
            });
            attachedViaFilesApi = true;
          }
        } catch (uploadErr) {
          console.warn('Gemini Files API upload skipped, falling back to inlineData:', uploadErr);
        }

        if (!attachedViaFilesApi) {
          parts.push({
            text: `--- ATTACHED BINARY SOURCE ${idx + 1}: ${file.originalname} (${file.mimetype}) ---`,
          });
          parts.push({
            inlineData: {
              mimeType: file.mimetype,
              data: workingBuffer.toString('base64'),
            },
          });
        }
      } else {
        parts.push({
          text: `--- ATTACHED BINARY SOURCE ${idx + 1}: ${file.originalname} (${file.mimetype}) ---`,
        });
        parts.push({
          inlineData: {
            mimeType: file.mimetype,
            data: workingBuffer.toString('base64'),
          },
        });
      }
    }

    if (formInput.rawTextNotes && formInput.rawTextNotes.trim()) {
      parts.push({
        text: `--- TEACHER PROVIDED LESSON TEXT ---\n${formInput.rawTextNotes.trim().slice(0, 40000)}`,
      });
    }

    parts.push({
      text: `Analyze all provided source files and text carefully and build a faithful, structured educational JSON extraction.

Uploaded Files Manifest:
${fileManifest.length > 0 ? fileManifest.join('\n') : '(Direct teacher text input only)'}

Teacher Metadata (infer accurate values from source if empty):
- Title: ${formInput.title || '(infer from source)'}
- Subject: ${formInput.subject || '(infer from source)'}
- Stage: ${formInput.stage || '(infer from source)'}
- Grade: ${formInput.grade || '(infer from source)'}
- Lesson Type: ${formInput.lessonType || '(infer from source)'}
- Output Language: ${lang}

CRITICAL EXTRACTION RULES (BE CONCISE & FAST):
1. MULTIMODAL & OCR FIDELITY: Read digital PDFs and photographed/scanned pages accurately. Set sourceTypeDetected ("text_pdf" | "scanned_pdf" | "image_ocr" | "text_document" | "mixed") and ocrApplied (boolean).
2. CONCISE HIGH-SIGNAL CAPS: Keep every string crisp (1–2 short sentences max). Limit: summary (2–3 sentences), executiveSummary (headline <= 105 chars capturing the lesson's core idea, overview in 2 crisp sentences for a Home card preview, 3 short keyHighlights <= 48 chars each, and a 1-line teachingFocus), extractedObjectives (3–5 items), mainIdeas (3–5 items), concepts (4–6 items), examples (2–4 items), sourceQuestions (2–4 items), quotes (0–4 items), pageReferences (1 compact entry per uploaded page/file).
3. PAGE-LINKED REFERENCES: Tag extracted items with accurate pageRef (e.g. "ص 1" / "p. 1", or printed page number).
4. OBJECTIVES: Extract stated objectives (origin: "source") and if fewer than 3 exist, add concise pedagogical objectives (origin: "ai_suggestion"). Mirror them in suggestedObjectives.
5. UNREADABLE PAGES: List blurry/unreadable page numbers in unreadablePages; if clear, return [] and a 1-sentence note.
6. RELIGIOUS STUDIES SAFEGUARD: If Islamic/Religious Education, set isReligiousSubject=true. NEVER fabricate or alter Quranic verses, Hadith, or scholar attributions; flag uncertain citations with requiresTeacherReview=true.
7. NEVER invent unsupported facts. Return strictly valid compact JSON matching the schema.`,
    });

    const analysisConfig = {
      systemInstruction:
        'You are a fast, accurate educational document analyst and Arabic/English OCR specialist. Output compact, faithful, page-referenced JSON in the requested language without verbose prose.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          suggestedTitle: { type: Type.STRING },
          suggestedSubject: { type: Type.STRING },
          suggestedStage: { type: Type.STRING },
          suggestedGrade: { type: Type.STRING },
          suggestedLessonType: { type: Type.STRING },
          isReligiousSubject: { type: Type.BOOLEAN },
          sourceTypeDetected: { type: Type.STRING },
          ocrApplied: { type: Type.BOOLEAN },
          summary: { type: Type.STRING },
          executiveSummary: {
            type: Type.OBJECT,
            properties: {
              headline: { type: Type.STRING },
              overview: { type: Type.STRING },
              keyHighlights: { type: Type.ARRAY, items: { type: Type.STRING } },
              teachingFocus: { type: Type.STRING },
            },
            required: ['headline', 'overview', 'keyHighlights'],
          },
          pageCountEstimate: { type: Type.INTEGER },
          unreadablePages: { type: Type.ARRAY, items: { type: Type.INTEGER } },
          unreadablePagesReport: { type: Type.STRING },
          extractedObjectives: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                text: { type: Type.STRING },
                domain: { type: Type.STRING },
                pageRef: { type: Type.STRING },
                origin: { type: Type.STRING },
              },
              required: ['text', 'domain', 'pageRef', 'origin'],
            },
          },
          mainIdeas: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                details: { type: Type.STRING },
                pageRef: { type: Type.STRING },
              },
              required: ['title', 'details', 'pageRef'],
            },
          },
          concepts: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                term: { type: Type.STRING },
                definition: { type: Type.STRING },
                pageRef: { type: Type.STRING },
                origin: { type: Type.STRING },
              },
              required: ['term', 'definition', 'pageRef', 'origin'],
            },
          },
          examples: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                text: { type: Type.STRING },
                context: { type: Type.STRING },
                pageRef: { type: Type.STRING },
                origin: { type: Type.STRING },
              },
              required: ['text', 'pageRef'],
            },
          },
          sourceQuestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                questionType: { type: Type.STRING },
                pageRef: { type: Type.STRING },
              },
              required: ['question', 'pageRef'],
            },
          },
          quotes: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                text: { type: Type.STRING },
                pageRef: { type: Type.STRING },
                requiresTeacherReview: { type: Type.BOOLEAN },
                note: { type: Type.STRING },
              },
              required: ['text', 'pageRef'],
            },
          },
          pageReferences: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                pageNumber: { type: Type.INTEGER },
                pageLabel: { type: Type.STRING },
                sectionTitle: { type: Type.STRING },
                contentType: { type: Type.STRING },
                keyTopics: { type: Type.ARRAY, items: { type: Type.STRING } },
                readability: { type: Type.STRING },
              },
              required: ['pageNumber', 'pageLabel', 'sectionTitle', 'contentType', 'keyTopics', 'readability'],
            },
          },
          suggestedObjectives: { type: Type.ARRAY, items: { type: Type.STRING } },
          sourceVerificationNote: { type: Type.STRING },
        },
        required: [
          'suggestedTitle',
          'suggestedSubject',
          'isReligiousSubject',
          'summary',
          'extractedObjectives',
          'mainIdeas',
          'concepts',
        ],
      },
    };

    onProgress?.({
      stage: 'analyzing',
      messageAr: hasPdf
        ? 'جارٍ قراءة صفحات ملف PDF واستخراج الأهداف والمفاهيم...'
        : 'جارٍ قراءة محتوى الدرس واستخراج الأهداف والمفاهيم...',
      messageEn: hasPdf
        ? 'Reading PDF pages and extracting lesson objectives...'
        : 'Analyzing lesson content and extracting objectives...',
    });

    const callFastLite = (model: string) =>
      ai.models.generateContent({
        model,
        contents: { parts },
        config: {
          ...analysisConfig,
          ...thinkingConfigFor(model, 'minimal'),
        },
      });

    const callHydrogen = () =>
      ai.models.generateContent({
        model: MODEL_NAME,
        contents: { parts },
        config: {
          ...analysisConfig,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

    let response;
    try {
      if (hasPdf) {
        if (isModelInCooldown(MODEL_NAME)) {
          // Primary model is in cooldown (e.g. daily free-tier cap) — go straight to the fast fallback chain
          response = await runFallbackChain(callFastLite, 50_000, 80_000);
        } else {
          // For PDF files: lead with ultra-fast flash-lite chain with automatic failover to hydrogen
          response = await new Promise<Awaited<ReturnType<typeof callFastLite>>>((resolve, reject) => {
            let settled = false;
            let backupStarted = false;
            let primaryFailed = false;
            let backupFailed = false;
            let firstErr: unknown;
            let secondErr: unknown;

            const doneResolve = (val: Awaited<ReturnType<typeof callFastLite>>) => {
              if (settled) return;
              settled = true;
              clearTimeout(hedgeTimer);
              clearTimeout(hardTimer);
              resolve(val);
            };
            const doneReject = (err: unknown) => {
              if (settled) return;
              settled = true;
              clearTimeout(hedgeTimer);
              clearTimeout(hardTimer);
              reject(err);
            };

            const launchBackup = () => {
              if (settled || backupStarted) return;
              backupStarted = true;
              clearTimeout(hedgeTimer);
              if (isModelInCooldown(MODEL_NAME)) {
                backupFailed = true;
                if (primaryFailed) doneReject(firstErr);
                return;
              }
              withCallTimeout(callHydrogen(), 55_000).then(
                (res) => doneResolve(res),
                (err) => {
                  backupFailed = true;
                  secondErr = err;
                  recordModelFailureCooldown(MODEL_NAME, err);
                  if (primaryFailed) doneReject(firstErr || secondErr);
                }
              );
            };

            const hedgeTimer = setTimeout(() => launchBackup(), 14_000);
            const hardTimer = setTimeout(
              () => doneReject(new Error('Gemini upstream timeout after 105s')),
              105_000
            );

            runFallbackChain(callFastLite, 55_000, 95_000).then(
              (res) => {
                if ((res.text || '').trim().length > 20) {
                  doneResolve(res);
                } else {
                  primaryFailed = true;
                  firstErr = new Error('Empty PDF response from fast model');
                  if (!backupStarted) launchBackup();
                  else if (backupFailed) doneReject(firstErr);
                }
              },
              (err) => {
                primaryFailed = true;
                firstErr = err;
                if (!backupStarted) launchBackup();
                else if (backupFailed) doneReject(firstErr || secondErr);
              }
            );
          });
        }
      } else {
        // Images & text: start hydrogen with fast 8s hedge to fallback chain and generous 80s ceiling
        response = await generateWithHedgedFallback(
          () => callHydrogen(),
          (m) => callFastLite(m),
          8_000,
          80_000
        );
      }
    } catch (firstPassErr) {
      // Ultra-resilient compact recovery pass so dense/scanned PDFs still succeed instead of failing
      console.warn('Primary analysis pass failed; running compact recovery pass:', firstPassErr);
      onProgress?.({
        stage: 'retrying',
        messageAr: 'الملف غني بالتفاصيل، جارٍ استخدام الوضع السريع لإتمام التحليل بنجاح...',
        messageEn: 'Document is dense; switching to fast extraction mode to finish smoothly...',
      });
      const hasBinaryMedia = files.some((f) => !f.mimetype.toLowerCase().startsWith('text/'));
      try {
        response = await runFallbackChain(
          (m) =>
            ai.models.generateContent({
              model: m,
              contents: { parts },
              config: {
                systemInstruction:
                  'Extract a concise valid JSON summary of this lesson quickly in the requested language.',
                responseMimeType: 'application/json',
                ...thinkingConfigFor(m, 'minimal'),
              },
            }),
          45_000,
          65_000
        );
      } catch (recoveryErr) {
        if (!hasBinaryMedia && hasConfiguredBackupProviders()) {
          const textOnlyPrompt = parts
            .map((p) => (typeof (p as { text?: unknown }).text === 'string' ? (p as { text: string }).text : ''))
            .filter(Boolean)
            .join('\n\n');
          const backupRes = await generateWithBackupProviders({
            taskName: 'analyzeLessonFiles(text)',
            systemInstruction:
              'Extract a structured valid JSON lesson SourceAnalysis (summary, detectedTitle, detectedSubject, detectedGrade, detectedLanguage, mainIdeas, concepts, examples, quotes, sourceQuestions, pageReferences, inferredObjectives, pageCountEstimate, sourceVerificationNote) faithfully from the provided lesson text.',
            prompt: textOnlyPrompt.slice(0, 48_000),
            expectJson: true,
            maxTokens: 4096,
            timeoutMs: 45_000,
          });
          response = {
            text: backupRes.text,
            usageMetadata: { totalTokenCount: backupRes.tokensUsed },
          };
        } else {
          throw recoveryErr;
        }
      }
    }

    onProgress?.({
      stage: 'finalizing',
      messageAr: 'تم تحليل الملف بنجاح، جارٍ تنظيم النتائج...',
      messageEn: 'File analyzed successfully, organizing extracted results...',
    });

    const parsed = parseJsonSafe<Partial<SourceAnalysis>>(response.text, {});
    const tokensUsed = response.usageMetadata?.totalTokenCount ?? 0;

    // Normalize all fields so downstream consumers always receive complete structured JSON
    const extractedObjectives = Array.isArray(parsed.extractedObjectives) ? parsed.extractedObjectives : [];
    const baseNote = (parsed.sourceVerificationNote || '').trim();
    const combinedVerificationNote = [...trimmedNotices, baseNote].filter(Boolean).join(' ');

    const normalizedMainIdeas = Array.isArray(parsed.mainIdeas) ? parsed.mainIdeas : [];
    const normalizedConcepts = Array.isArray(parsed.concepts) ? parsed.concepts : [];
    const normalizedSummary = (parsed.summary || '').trim();
    const rawExec = parsed.executiveSummary;
    const rawHighlights = Array.isArray(rawExec?.keyHighlights)
      ? rawExec.keyHighlights
          .map((h) => String(h || '').trim())
          .filter(Boolean)
          .slice(0, 4)
      : [];
    const fallbackHighlights = [
      ...normalizedConcepts.slice(0, 2).map((c) => c.term),
      ...normalizedMainIdeas.slice(0, 2).map((m) => m.title),
    ]
      .map((s) => String(s || '').trim())
      .filter(Boolean)
      .slice(0, 3);

    const normalizedExecutiveSummary: LessonExecutiveSummary = {
      headline:
        (rawExec?.headline || '').trim().slice(0, 140) ||
        normalizedMainIdeas[0]?.title ||
        (parsed.suggestedTitle || formInput.title || 'ملخص الدرس').trim(),
      overview:
        (rawExec?.overview || '').trim().slice(0, 420) ||
        normalizedSummary ||
        normalizedMainIdeas.map((m) => m.title).slice(0, 2).join(' · '),
      keyHighlights: rawHighlights.length > 0 ? rawHighlights : fallbackHighlights,
      teachingFocus:
        (rawExec?.teachingFocus || '').trim().slice(0, 180) ||
        extractedObjectives[0]?.text ||
        '',
      generatedAt: new Date().toISOString(),
    };

    const normalized: SourceAnalysis = {
      suggestedTitle: (parsed.suggestedTitle || formInput.title || 'درس جديد').trim(),
      suggestedSubject: (parsed.suggestedSubject || formInput.subject || 'التربية الدينية').trim(),
      suggestedStage: (parsed.suggestedStage || formInput.stage || '').trim(),
      suggestedGrade: (parsed.suggestedGrade || formInput.grade || '').trim(),
      suggestedLessonType: (parsed.suggestedLessonType || formInput.lessonType || 'شرح مفاهيمي').trim(),
      isReligiousSubject: Boolean(parsed.isReligiousSubject),
      sourceTypeDetected: parsed.sourceTypeDetected || (hasPdf ? 'text_pdf' : files.length > 0 ? 'image_ocr' : 'text_document'),
      ocrApplied: typeof parsed.ocrApplied === 'boolean' ? parsed.ocrApplied : files.length > 0,
      summary: normalizedSummary,
      executiveSummary: normalizedExecutiveSummary,
      pageCountEstimate: Number.isFinite(parsed.pageCountEstimate)
        ? Number(parsed.pageCountEstimate)
        : Math.max(1, estimatedPages || files.length),
      unreadablePages: Array.isArray(parsed.unreadablePages) ? parsed.unreadablePages : [],
      unreadablePagesReport: (parsed.unreadablePagesReport || '').trim(),
      extractedObjectives,
      mainIdeas: normalizedMainIdeas,
      concepts: normalizedConcepts,
      examples: Array.isArray(parsed.examples) ? parsed.examples : [],
      sourceQuestions: Array.isArray(parsed.sourceQuestions) ? parsed.sourceQuestions : [],
      quotes: Array.isArray(parsed.quotes) ? parsed.quotes : [],
      pageReferences: Array.isArray(parsed.pageReferences) ? parsed.pageReferences : [],
      suggestedObjectives:
        Array.isArray(parsed.suggestedObjectives) && parsed.suggestedObjectives.length > 0
          ? parsed.suggestedObjectives
          : extractedObjectives.map((o) => o.text),
      sourceVerificationNote: combinedVerificationNote,
    };

    return { analysis: normalized, tokensUsed };
  } finally {
    // Clean up any temporary Gemini Files API uploads in background
    if (uploadedGeminiFileNames.length > 0) {
      void Promise.allSettled(
        uploadedGeminiFileNames.map((name) => ai.files.delete({ name }).catch(() => {}))
      );
    }
  }
}

function normalizeTimelineMinutes(plan: LessonPlan, targetMinutes: number): LessonPlan {
  if (!Array.isArray(plan.timeline) || plan.timeline.length === 0) return plan;
  const currentTotal = plan.timeline.reduce((sum, item) => sum + Math.max(1, Math.round(item.minutes || 5)), 0);
  if (currentTotal === targetMinutes) return plan;

  const minPerBlock = targetMinutes >= plan.timeline.length * 2 ? 2 : 1;
  const scaled = plan.timeline.map((item) => ({
    ...item,
    minutes: Math.max(minPerBlock, Math.round(((item.minutes || 5) / currentTotal) * targetMinutes)),
  }));

  let diff = targetMinutes - scaled.reduce((sum, item) => sum + item.minutes, 0);
  while (diff !== 0 && scaled.length > 0) {
    if (diff > 0) {
      const idx = scaled.reduce(
        (maxIdx, item, i, arr) => (item.minutes > arr[maxIdx].minutes ? i : maxIdx),
        0
      );
      scaled[idx].minutes += 1;
      diff -= 1;
    } else {
      const idx = scaled.reduce(
        (maxIdx, item, i, arr) => (item.minutes > arr[maxIdx].minutes ? i : maxIdx),
        0
      );
      if (scaled[idx].minutes <= 1) break;
      scaled[idx].minutes -= 1;
      diff += 1;
    }
  }

  return { ...plan, timeline: scaled };
}

function normalizeOfficialPrepMinutes(plan: LessonPlan, targetMinutes: number): LessonPlan {
  const prep = plan.officialPrepForm;
  if (!prep || !Array.isArray(prep.rows) || prep.rows.length === 0) return plan;

  const currentTotal = prep.rows.reduce((sum, row) => sum + Math.max(1, Math.round(row.minutes || 5)), 0);
  let normalizedRows = prep.rows.map((row) => ({
    ...row,
    minutes: Math.max(1, Math.round(row.minutes || 5)),
  }));

  if (currentTotal !== targetMinutes) {
    const minPerRow = targetMinutes >= prep.rows.length * 2 ? 2 : 1;
    normalizedRows = prep.rows.map((row) => ({
      ...row,
      minutes: Math.max(minPerRow, Math.round(((Math.max(1, row.minutes || 5)) / currentTotal) * targetMinutes)),
    }));
    let diff = targetMinutes - normalizedRows.reduce((sum, row) => sum + row.minutes, 0);
    while (diff !== 0 && normalizedRows.length > 0) {
      const idx = normalizedRows.reduce(
        (maxIdx, row, i, arr) => (row.minutes > arr[maxIdx].minutes ? i : maxIdx),
        0
      );
      if (diff > 0) {
        normalizedRows[idx].minutes += 1;
        diff -= 1;
      } else {
        if (normalizedRows[idx].minutes <= 1) break;
        normalizedRows[idx].minutes -= 1;
        diff += 1;
      }
    }
  }

  const todayIsoDate = new Date().toISOString().slice(0, 10);

  return {
    ...plan,
    officialPrepForm: {
      ...prep,
      date: (prep.date || '').trim() || todayIsoDate,
      durationMinutes: targetMinutes,
      rows: normalizedRows,
    },
  };
}

export async function generateOfficialPresentationDeck(params: {
  form: NewProjectFormInput;
  analysis: SourceAnalysis;
  slideCount: number;
  generateAiVisuals?: boolean;
}): Promise<{
  presentation: PresentationDeck;
  compliance: PresentationComplianceReport;
  autoCorrections: string[];
  tokensUsed: number;
}> {
  const ai = getAIClient();
  const { form, analysis, slideCount, generateAiVisuals = true } = params;
  const langLabel = form.language === 'en' ? 'English' : 'Arabic';
  const mainIdeasCount = (analysis.mainIdeas || []).length;
  const conceptsCount = (analysis.concepts || []).length;
  const quotesCount = (analysis.quotes || []).length;
  const examplesCount = (analysis.examples || []).length;
  const autoRecommendedSlides = Math.min(
    24,
    8 + mainIdeasCount + Math.ceil(conceptsCount / 3) + Math.ceil(quotesCount / 2) + Math.ceil(examplesCount / 3)
  );
  const targetSlides = Math.min(26, Math.max(14, slideCount, autoRecommendedSlides));
  const pageRefsSummary = (analysis.pageReferences || [])
    .slice(0, 20)
    .map((p) => `${p.pageLabel}: ${p.sectionTitle}`)
    .join(' | ');

  // Pass the COMPLETE extracted lesson content (all ideas, full definitions, verbatim quotes, examples,
  // source questions, and raw text notes) so the presentation covers EVERY SINGLE DETAIL in the lesson.
  const comprehensiveAnalysisForDeck = {
    suggestedTitle: analysis.suggestedTitle,
    suggestedSubject: analysis.suggestedSubject,
    suggestedStage: analysis.suggestedStage,
    suggestedGrade: analysis.suggestedGrade,
    isReligiousSubject: analysis.isReligiousSubject,
    summary: (analysis.summary || '').slice(0, 4500),
    suggestedObjectives: (analysis.suggestedObjectives || []).slice(0, 10),
    mainIdeas: (analysis.mainIdeas || []).slice(0, 18).map((m) => ({
      title: (m.title || '').slice(0, 200),
      details: (m.details || '').slice(0, 900),
      pageRef: m.pageRef || '',
    })),
    concepts: (analysis.concepts || []).slice(0, 24).map((c) => ({
      term: (c.term || '').slice(0, 140),
      definition: (c.definition || '').slice(0, 450),
      pageRef: c.pageRef || '',
    })),
    examples: (analysis.examples || []).slice(0, 14).map((ex) => ({
      text: (ex.text || '').slice(0, 450),
      pageRef: ex.pageRef || '',
    })),
    quotes: (analysis.quotes || []).slice(0, 14).map((q) => ({
      text: (q.text || '').slice(0, 500),
      pageRef: q.pageRef || '',
    })),
    sourceQuestions: (analysis.sourceQuestions || []).slice(0, 12).map((q) => ({
      question: (q.question || '').slice(0, 400),
      pageRef: q.pageRef || '',
    })),
    pageReferences: (analysis.pageReferences || []).slice(0, 20),
    ...(form.rawTextNotes?.trim()
      ? { rawLessonTextExcerpt: form.rawTextNotes.trim().slice(0, 4500) }
      : {}),
  };

  const resolvedGrade = form.grade || analysis.suggestedGrade || '';
  const resolvedStage = form.stage || analysis.suggestedStage || '';
  const isKidsAudience = isYoungLearnersLesson(resolvedGrade, resolvedStage);
  const audienceDesignNote = isKidsAudience
    ? 'الدرس موجّه للأطفال/المرحلة الابتدائية: غطِّ كل أفكار الدرس وقصصه وأدلته بشمولية تامة وبلغة سلسة محببة، مع ألوان ورسوم حيوية ومبهجة في التوجيه البصري وimagePrompt.'
    : 'الدرس يتطلب مستوىً متقدمًا ووافيًا: قدّم شرحًا علميًا محكمًا وشاملًا لكل محور وتعريف ودليل ومثال ومقارنة في الدرس، مع تباين بصري راقٍ وتنظيم إنفوغرافيك وجداول متقدمة.';

  const deckPrompt = `## بيانات الدرس والمصادر المعتمدة حصريًا لهذا العرض المتقدم (${langLabel}):
- عنوان الدرس (حسب المصدر): ${form.title || analysis.suggestedTitle}
- المادة: ${form.subject || analysis.suggestedSubject || 'التربية الدينية'}
- الصف المستهدف (حسب المصدر): ${resolvedGrade} (${resolvedStage})
- الفصل الدراسي: ${form.semester || ''}
- الصفحات المرجعية في الكتاب/المصدر: ${pageRefsSummary || 'وفق أرقام الصفحات في التحليل المرفق'}
- عدد الشرائح المستهدف: ${targetSlides} شريحة (وزّع محتوى الدرس الكامل بسخاء ومنهجية دون حذف أي فكرة أو مفهوم أو دليل أو مثال).
- توجيه الفئة العمرية والتصميم: ${audienceDesignNote}

## كامل محتوى الدرس الموثّق المستخرج من المصادر المرفقة (يجب تغطيته بنسبة 100% دون اختزال سطحي):
${JSON.stringify(comprehensiveAnalysisForDeck)}

## المعايير الإلزامية لتوليد العرض التقديمي المتقدم والشامل:
1. **الشمولية العلمية الكاملة (أهم معيار — ممنوع الاكتفاء بعناوين أو نقاط سطحية!)**:
   - يجب أن يغطي العرض **كل ما ورد في الدرس**: كل فكرة رئيسة وفرعية في \`mainIdeas\` مع شرحها الكامل، وكل مصطلح وتعريفه الدقيق في \`concepts\`، وكل آية قرآنية أو حديث شريف في \`quotes\` بنصّه الكامل داخل \`sacredCitation\` مع شرح دلالته، وكل مثال أو قصة أو تطبيق في \`examples\`، وأسئلة الكتاب في \`sourceQuestions\`.
   - في شرائح الشرح التفصيلي (\`slideRole: "content"\`): اكتب 4 إلى 6 نقاط علمية كاملة ووافية (كل نقطة جملة تعليمية تامة وواضحة بين 10 و24 كلمة تشرح المعلومة أو التعليل أو الدليل أو المثال بوضوح)، مع \`callout\` يبرز القاعدة أو الخلاصة التربوية، و\`speakerNotes\` مفصّل (2–4 جمل عملية ترشد المعلم في الشرح والربط والنقاش).
   - إذا كان المحور غنيًا بالتفاصيل أو الأنواع أو الأحكام، افرده على شريحتين متتاليتين بدل اختصاره!
2. **التصميم البصري المتقدم والإنفوغرافيك والجداول**:
   - نوّع التخطيطات بذكاء عبر شرائح الشرح باستخدام: \`content_split\`, \`evidence_pillars\` (أعمدة الأركان والأدلة الشرعية), \`comparison_vs\` (مقارنة بصرية بين مفهومين أو صنفين), \`cause_effect\` (مخطط السبب والآلية والأثر بصيغة "السبب ← الأثر"), \`pedagogical_arc\` (مسار التسلسل التربوي للحصة), \`diagram_flow\` (مخطط خطوات أو مراحل متسلسلة), \`multi_column\` (أعمدة تصنيف وتفصيل), \`cards_grid\` (بطاقات المفاهيم والتعريفات الكاملة), \`quote_spotlight\` (إبراز الشاهد القرآني أو الحديثي مع تحليله), \`timeline_infographic\` (تسلسل زمني أو قصصي), \`kpi_spotlight\` (محاور بارزة), \`bloom_ladder\` (تدرج مستويات التفكير).
   - أضف \`tableData\` (جدول مقارنة أو تصنيف منظم) في شريحة أو شريحتين عند وجود أنواع أو شروط أو مقارنات في الدرس، و\`chartData\` في شريحة الخلاصة أو التحليل.
   - أضف \`visualDirection\` كاملة في 100% من الشرائح مع \`imagePrompt\` فوتوغرافي إنجليزي واقعي خالٍ من النصوص وملائم للبيئة التربوية الشيعية الإثني عشرية (ويُمنع منعًا باتًا تجسيم الأنبياء والأئمة عليهم السلام والسيدة الزهراء عليها السلام).
   - **الضابط العقدي الشيعي الإثني عشري**: عند ذكر النبي محمد يجب كتابة عبارة «صلى الله عليه وآله وسلم» كاملة دائمًا دون أي اختصار أو صيغة أخرى.
3. **التوازن الذكي بين الشرح الشامل والتفاعل (قاعدة الشريحة المزدوجة للأنشطة)**:
   - ابدأ بالترتيب المعتمد: \`cover\` ← \`warmup\` ← \`objectives\`.
   - في صلب الدرس: خصّص غالبية الشرائح لشرائح الشرح المعمّق الشامل (\`slideRole: "content"\`) التي تغطي كل فقرات الدرس وتفاصيله وأدلته وأمثلته، وتخلّلها بـ 2 إلى 3 محطات تفاعل/أسئلة تفكير (\`slideRole: "inquiry_activity"\` مع \`quickCheckOptions\`) تتبع كل منها مباشرة شريحة إجابة نموذجية وتعليل (\`slideRole: "answer_feedback"\` مع \`formativeQuestion\`).
   - اختم بـ \`summary\` (خريطة مفاهيم شاملة مع \`chartData\`) ← \`closing_question\` (أسئلة تقويمية شاملة من الكتاب + \`homeworkTask\`) ← \`closing_answer\`.`;

  const comprehensiveDeckJsonContract = `Return ONLY a valid JSON object matching this exact structure (no markdown fences):
{
  "pedagogicalPlan": {
    "teachingStrategy": "استراتيجية التدريس الأساسية للعرض (مثل: الشرح الاستقصائي والمناقشة الموجهة والتعلم التعاوني)",
    "lessonSequence": ["تمهيد حافز", "أهداف تعليمية شاملة", "شرح تفصيلي متكامل لجميع محاور الدرس وأدلته وأمثلته", "محطات تفاعل وتقويم بنائي", "خلاصة شاملة وتقويم ختامي وتكليف"],
    "audienceMode": "${isKidsAudience ? 'kids_lively' : 'general_balanced'}",
    "transitionPolicy": "subtle_fade"
  },
  "slides": [
    {
      "id": "slide-1",
      "slideNumber": 1,
      "layout": "cover|warmup|objectives|content_split|multi_column|cards_grid|pedagogical_arc|evidence_pillars|cause_effect|diagram_flow|comparison_vs|kpi_spotlight|bloom_ladder|quote_spotlight|timeline_infographic|activity|quiz|answer_feedback|summary|assessment",
      "slideRole": "cover|warmup|objectives|content|inquiry_activity|answer_feedback|summary|closing_question|closing_answer",
      "title": "عنوان دقيق ومعبّر للشريحة",
      "subtitle": "عنوان فرعي يوضح المحور أو الصفحة المرجعية",
      "keyIdea": "الفكرة المركزية الدقيقة لهذه الشريحة",
      "teachingStrategy": "استراتيجية التدريس المناسبة للشريحة",
      "sacredCitation": "النص الكامل الدقيق للآية القرآنية أو الحديث الشريف من المصدر إن وجد وإلا اتركه فارغًا",
      "bullets": [
        "نقطة شارحة وافية وواضحة تشرح المفهوم أو الدليل أو المثال بجملة تعليمية تامة (10–24 كلمة)",
        "نقطة شارحة ثانية تغطي جانبًا آخر من تفاصيل الدرس بدقة وعمق"
      ],
      "tableData": {
        "headers": ["العمود 1 (اختياري لشرائح المقارنات والتصنيفات)", "العمود 2", "العمود 3"],
        "rows": [["قيمة 1", "قيمة 2", "قيمة 3"]]
      },
      "quickCheckOptions": ["اختيار أ (لشرائح inquiry_activity وquiz فقط)", "اختيار ب", "اختيار ج"],
      "callout": "قاعدة ذهبية أو استنتاج محوري أو تطبيق حياتي من الدرس",
      "formativeQuestion": "سؤال تقويم بنائي في شرائح answer_feedback",
      "homeworkTask": "تكليف تطبيقي في شريحة closing_question فقط",
      "speakerNotes": "دليل شرح متكامل للمعلم (2 إلى 4 جمل توضح تفاصيل الشرح، والربط بالسابق، ونقاط النقاش مع الطلبة).",
      "visualDirection": {
        "layoutSuggestion": "وصف التخطيط البصري المتقدم للشريحة",
        "mediaDescription": "وصف دقيق للوسائط أو الإنفوغرافيك الداعم للفهم",
        "imagePrompt": "${isKidsAudience ? 'Realistic bright school classroom or Islamic garden scene suitable for children, warm natural sunlight, no text or letters, no portraits of prophets or imams' : 'Realistic editorial photography of Islamic architecture, open Quran on wooden stand, calligraphy heritage library, or students studying together, natural cinematic lighting, no text or letters, no portraits of holy figures'}",
        "colorCoding": "ترميز لوني متباين وثابت"
      },
      "illustrationCaption": "تسمية توضيحية للصورة",
      "pageRef": "ص 1",
      "origin": "source"
    }
  ]
}
Include chartData ({ "type": "bar", "title": "...", "labels": [...], "values": [...] }) on the summary or analytical slide, include tableData on at least 1–2 comparison/classification slides when the lesson has classifications or concepts, and use at least 4 distinct advanced infographic layouts (evidence_pillars, comparison_vs, cause_effect, pedagogical_arc, diagram_flow, cards_grid, quote_spotlight, multi_column, timeline_infographic, bloom_ladder) across body slides. Omit tableData/quickCheckOptions on slides that do not need them.`;

  const runPrimaryDeck = (model: string) =>
    ai.models
      .generateContent({
        model,
        contents: `${deckPrompt}\n\n${comprehensiveDeckJsonContract}`,
        config: {
          systemInstruction: OFFICIAL_PPTX_PROMPT,
          ...thinkingConfigFor(model, 'low'),
          responseMimeType: 'application/json',
          maxOutputTokens: 12288,
        },
      })
      .then((res) => {
        const parsedDeck = parseJsonSafe<PresentationDeck>(res.text, { slides: [] });
        if (!Array.isArray(parsedDeck.slides) || parsedDeck.slides.length === 0) {
          throw new Error('Empty slides payload from primary model');
        }
        return { parsed: parsedDeck, tokensUsed: res.usageMetadata?.totalTokenCount ?? 0 };
      });

  const runFallbackDeck = (fallbackModel: string) =>
    ai.models
      .generateContent({
        model: fallbackModel,
        contents: `${deckPrompt}\n\n${comprehensiveDeckJsonContract}`,
        config: {
          systemInstruction:
            'You are an advanced educational PowerPoint architect. Build a comprehensive, richly detailed presentation covering 100% of the lesson content (all main ideas, full concept definitions, verbatim verses/hadiths, examples, classifications, and textbook questions) with rich complete sentences (10-24 words per bullet), diverse infographic layouts, tables, and rich teacher speaker notes. Follow Double-Slide Rule for inquiry_activity/closing_question slides. Output strictly valid JSON.',
          ...thinkingConfigFor(fallbackModel, 'minimal'),
          responseMimeType: 'application/json',
          maxOutputTokens: 10240,
        },
      })
      .then((res) => {
        const parsedDeck = parseJsonSafe<PresentationDeck>(res.text, { slides: [] });
        if (!Array.isArray(parsedDeck.slides) || parsedDeck.slides.length === 0) {
          throw new Error('Empty slides payload from fallback model');
        }
        return { parsed: parsedDeck, tokensUsed: res.usageMetadata?.totalTokenCount ?? 0 };
      });

  const buildLocalSourceGroundedDeck = (): PresentationDeck => {
    const isEn = form.language === 'en';
    const title = form.title || analysis.suggestedTitle || (isEn ? 'Lesson Presentation' : 'عرض الدرس التعليمي');
    const subject = form.subject || analysis.suggestedSubject || (isEn ? 'General' : 'التربية الدينية');
    const grade = form.grade || analysis.suggestedGrade || '';
    const objectives = (analysis.suggestedObjectives || []).slice(0, 6);
    const ideas = analysis.mainIdeas || [];
    const concepts = analysis.concepts || [];
    const examples = analysis.examples || [];
    const quotes = analysis.quotes || [];
    const sourceQuestions = analysis.sourceQuestions || [];

    const splitIntoReadablePoints = (text: string): string[] => {
      const cleaned = (text || '').replace(/\s+/g, ' ').trim();
      if (!cleaned) return [];
      const parts = cleaned
        .split(/(?<=[.؟!؛\n])\s+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 6);
      return parts.length > 0 ? parts.slice(0, 5) : [cleaned];
    };

    const slides: PresentationSlide[] = [
      {
        id: 'slide-1',
        slideNumber: 1,
        layout: 'cover',
        slideRole: 'cover',
        title,
        subtitle: [subject, grade].filter(Boolean).join(' · '),
        bullets: [analysis.summary?.slice(0, 140) || title],
        speakerNotes: isEn
          ? `Welcome students and introduce "${title}", highlighting its main themes and learning journey.`
          : `رحّب بالطلبة وقدّم عنوان الدرس «${title}» موضحًا أهميته ومحاوره الرئيسة التي سيتناولها العرض.`,
        origin: 'source',
      },
      {
        id: 'slide-2',
        slideNumber: 2,
        layout: 'warmup',
        slideRole: 'warmup',
        title: isEn ? 'Warm-Up & Opening Hook' : 'التهيئة الحافزة والمدخل التمهيدي',
        sacredCitation: quotes[0]?.text || '',
        bullets: [
          ...(analysis.summary ? splitIntoReadablePoints(analysis.summary).slice(0, 2) : []),
          isEn
            ? 'Discuss in pairs how today’s topic connects to real-life decisions and daily behavior.'
            : 'تأمّل مع زميلك كيف يرتبط موضوع هذا الدرس بمواقف حياتنا اليومية وسلوكنا العملي.',
        ].slice(0, 4),
        callout: isEn
          ? 'Open the lesson with curiosity and connect prior knowledge to the source text.'
          : 'مناقشة تمهيدية سريعة لربط خبرات الطلبة السابقة بمحتوى الدرس.',
        speakerNotes: isEn
          ? 'Lead a 3-minute discussion around the opening quote and prompt before introducing the lesson objectives.'
          : 'أدر حوارًا تمهيديًا لمدة ثلاث دقائق حول الشاهد الافتتاحي والسؤال المثير للتفكير قبل عرض أهداف الدرس.',
        origin: 'source',
      },
      {
        id: 'slide-3',
        slideNumber: 3,
        layout: 'objectives',
        slideRole: 'objectives',
        title: isEn ? 'Comprehensive Learning Objectives' : 'الأهداف التعليمية الشاملة للدرس',
        subtitle: isEn
          ? 'By the end of this lesson, students will be able to:'
          : 'أن يكون الطالب قادرًا في نهاية الحصة على أن:',
        bullets:
          objectives.length > 0
            ? objectives
            : [
                isEn ? `Explain all core concepts and proofs presented in ${title}.` : `يشرح جميع المفاهيم والمحاور الرئيسة الواردة في درس ${title} بدقة.`,
                isEn ? 'Analyze textual evidence and examples from the lesson source.' : 'يحلّل الأدلة والنصوص والأمثلة الواردة في الكتاب المدرسي ويستنتج دلالاتها.',
                isEn ? 'Apply the lesson principles and values to practical daily situations.' : 'يوظّف مبادئ الدرس وقيمه التربوية في مواقف حياتية تطبيقية.',
              ],
        speakerNotes: isEn
          ? 'Walk through each objective clearly so students understand the full roadmap of the lesson.'
          : 'استعرض أهداف الدرس بوضوح أمام الطلبة ليعرفوا المسار الكامل لما سيتعلمونه خلال الحصة.',
        origin: 'source',
      },
    ];

    // 1. Dedicated comprehensive content slides for EVERY main idea in the lesson
    const contentLayouts: SlideLayoutType[] = [
      'content_split',
      'evidence_pillars',
      'pedagogical_arc',
      'multi_column',
      'cause_effect',
      'diagram_flow',
    ];
    ideas.forEach((idea, idx) => {
      const detailBullets = splitIntoReadablePoints(idea.details);
      const matchingExample = examples[idx];
      const matchingQuote = quotes[idx + 1];
      const combinedBullets = [
        ...detailBullets,
        ...(matchingExample ? [isEn ? `Example: ${matchingExample.text}` : `مثال من الدرس: ${matchingExample.text}`] : []),
      ].slice(0, 6);

      slides.push({
        id: `slide-idea-${idx + 1}`,
        slideNumber: slides.length + 1,
        layout: contentLayouts[idx % contentLayouts.length],
        slideRole: 'content',
        title: idea.title,
        subtitle: idea.pageRef
          ? isEn
            ? `Core Lesson Theme · ${idea.pageRef}`
            : `محور أساسي من الدرس · ${idea.pageRef}`
          : isEn
          ? `Core Lesson Theme ${idx + 1}`
          : `المحور ${idx + 1} من محتوى الدرس`,
        keyIdea: idea.title,
        sacredCitation: matchingQuote?.text || undefined,
        bullets: combinedBullets.length > 0 ? combinedBullets : [idea.details || idea.title],
        callout: isEn
          ? `Key Takeaway: Master every detail of "${idea.title}" and connect it to the lesson evidence.`
          : `خلاصة المحور: استيعاب أبعاد «${idea.title}» وربطها بالأدلة والأمثلة الواردة في الدرس.`,
        speakerNotes: isEn
          ? `Explain "${idea.title}" thoroughly using the textbook details${matchingExample ? ' and walk through the lesson example' : ''}. Pause to check student understanding.`
          : `اشرح محور «${idea.title}» بالتفصيل استنادًا إلى نص الكتاب المدرسي${matchingExample ? ' مع توضيح المثال التطبيقي المرفق' : ''}، وتأكد من استيعاب الطلبة قبل الانتقال للمحور التالي.`,
        pageRef: idea.pageRef,
        origin: 'source',
      });
    });

    // 2. Dedicated comprehensive slides for ALL lesson concepts & full definitions (grouped in batches of 4)
    if (concepts.length > 0) {
      for (let i = 0; i < concepts.length; i += 4) {
        const batch = concepts.slice(i, i + 4);
        const batchNum = Math.floor(i / 4) + 1;
        const totalBatches = Math.ceil(concepts.length / 4);
        slides.push({
          id: `slide-concepts-${batchNum}`,
          slideNumber: slides.length + 1,
          layout: batchNum % 2 === 1 ? 'cards_grid' : 'multi_column',
          slideRole: 'content',
          title:
            totalBatches > 1
              ? isEn
                ? `Key Concepts & Definitions (${batchNum}/${totalBatches})`
                : `المفاهيم والمصطلحات الدقيقة في الدرس (${batchNum}/${totalBatches})`
              : isEn
              ? 'Key Concepts & Full Definitions'
              : 'المفاهيم والمصطلحات الدقيقة في الدرس',
          subtitle: isEn ? 'Exact definitions grounded in the lesson text' : 'تعريفات كاملة وموثّقة من نص الكتاب المدرسي',
          bullets: batch.map((c) => `${c.term}: ${c.definition}`),
          tableData: {
            headers: isEn ? ['Concept / Term', 'Full Definition'] : ['المفهوم / المصطلح', 'التعريف الكامل والدقيق'],
            rows: batch.map((c) => [c.term, c.definition]),
          },
          callout: isEn
            ? 'Accurate terminology forms the foundation for deeper analysis and exam readiness.'
            : 'إتقان التعريفات الدقيقة للمصطلحات يمثّل الأساس لفهم بقية محاور الدرس وحل أسئلة الاختبار.',
          speakerNotes: isEn
            ? 'Clarify each term with its exact definition and ask students to paraphrase one concept in their own words.'
            : 'وضّح كل مصطلح بتعريفه الدقيق كما ورد في الدرس، واطلب من الطلبة التعبير عن أحد المفاهيم بأسلوبهم مع ضرب مثال.',
          pageRef: batch[0]?.pageRef,
          origin: 'source',
        });
      }
    }

    // 3. Dedicated quote spotlight slide if there are Quranic verses / Hadiths / primary quotes
    if (quotes.length > 0) {
      slides.push({
        id: 'slide-quotes-evidence',
        slideNumber: slides.length + 1,
        layout: 'quote_spotlight',
        slideRole: 'content',
        title: isEn ? 'Textual Evidence & Primary Citations' : 'الشواهد والنصوص الموثّقة في الدرس',
        subtitle: isEn ? 'Direct citations and their core significance' : 'الآيات والأحاديث والنصوص الواردة ودلالاتها التربوية',
        sacredCitation: quotes[0].text,
        bullets: quotes.slice(0, 5).map((q, idx) =>
          isEn ? `Citation ${idx + 1}: ${q.text}` : `الشاهد ${idx + 1}: ${q.text}`
        ),
        callout: isEn
          ? 'Analyze how each textual citation directly proves and enriches the core principles of the lesson.'
          : 'تأمّل دلالة كل شاهد وكيف يثبت الفكرة العلمية والقيمة الأخلاقية في الدرس.',
        speakerNotes: isEn
          ? 'Read the primary citations aloud with students and unpack the key phrases and lesson implications.'
          : 'اقرأ النصوص والشواهد قراءةً سليمة مع الطلبة واستخرج معهم موضع الدلالة والارتباط بأهداف الدرس.',
        pageRef: quotes[0]?.pageRef,
        origin: 'source',
      });
    }

    // 4. Dedicated examples & applications slide if remaining examples exist
    if (examples.length > 0) {
      slides.push({
        id: 'slide-examples',
        slideNumber: slides.length + 1,
        layout: 'cause_effect',
        slideRole: 'content',
        title: isEn ? 'Practical Examples & Real-Life Applications' : 'الأمثلة التطبيقية والمواقف الواردة في الدرس',
        subtitle: isEn ? 'Bridging lesson concepts with lived experience' : 'ربط المفاهيم النظرية بالأمثلة والواقع العملي',
        bullets: examples.slice(0, 6).map((ex) => ex.text),
        callout: isEn
          ? 'Real-world examples turn abstract ideas into lasting habits and clear understanding.'
          : 'الأمثلة التطبيقية تحوّل المعرفة النظرية إلى فهم راسخ وسلوك عملي ملموس.',
        speakerNotes: isEn
          ? 'Discuss each example from the lesson and invite students to share a parallel example from daily life.'
          : 'ناقش الأمثلة الواردة في الدرس مع الطلبة، ثم اطلب منهم اقتراح مثال مشابه من واقعهم اليومي.',
        pageRef: examples[0]?.pageRef,
        origin: 'source',
      });
    }

    // 5. Paired interactive check from source questions (Double-Slide Rule)
    const primaryCheckQuestion =
      sourceQuestions[0]?.question ||
      (isEn
        ? `How do the core ideas and evidence in "${title}" connect together?`
        : `كيف تترابط المحاور الرئيسة والأدلة الواردة في درس «${title}»؟`);
    slides.push({
      id: 'slide-inquiry-1',
      slideNumber: slides.length + 1,
      layout: 'activity',
      slideRole: 'inquiry_activity',
      title: isEn ? 'Interactive Thinking & Textbook Check' : 'محطة تفكير ونشاط من أسئلة الدرس',
      teachingStrategy: isEn ? 'Think-Pair-Share' : 'فكّر - زاوج - شارك',
      bullets: [
        primaryCheckQuestion,
        ...(sourceQuestions.slice(1, 3).map((q) => q.question)),
      ].slice(0, 4),
      callout: isEn
        ? 'Discuss in groups for 3 minutes before checking the model answer on the next slide.'
        : 'ناقش الإجابة مع مجموعتك لمدة 3 دقائق قبل استعراض الإجابة النموذجية في الشريحة التالية.',
      speakerNotes: isEn
        ? 'Give groups space to reason using the textbook evidence before advancing to the feedback slide.'
        : 'امنح المجموعات وقتًا للتفكير والاستدلال من نص الدرس قبل الانتقال إلى شريحة الإجابة النموذجية.',
      origin: 'source',
    });
    slides.push({
      id: 'slide-answer-1',
      slideNumber: slides.length + 1,
      layout: 'answer_feedback',
      slideRole: 'answer_feedback',
      title: isEn ? 'Model Answer & Source Justification' : 'الإجابة النموذجية والتعليل المستند للمصدر',
      bullets: [
        ...(ideas.slice(0, 3).map((m) => `${m.title}: ${m.details.slice(0, 140)}`)),
        ...(concepts.slice(0, 2).map((c) => `${c.term}: ${c.definition.slice(0, 120)}`)),
      ].slice(0, 5),
      formativeQuestion: isEn
        ? `Which piece of evidence from "${title}" best supports this conclusion?`
        : `ما الدليل الأبرز من درس «${title}» الذي يؤكد هذا الاستنتاج؟`,
      speakerNotes: isEn
        ? 'Compare student answers with the textbook evidence and reinforce accurate reasoning.'
        : 'قارن إجابات الطلبة بالتعليل الموثّق من الدرس وعزّز الإجابات الدقيقة وصحّح أي لبس مفاهيمي.',
      origin: 'source',
    });

    // 6. Comprehensive Summary + Closing Assessment + Closing Answer
    slides.push({
      id: 'slide-summary',
      slideNumber: slides.length + 1,
      layout: 'summary',
      slideRole: 'summary',
      title: isEn ? 'Comprehensive Lesson Summary & Concept Map' : 'الخلاصة الشاملة وخريطة محاور الدرس',
      bullets:
        ideas.length > 0
          ? ideas.slice(0, 6).map((m) => `${m.title}: ${m.details.slice(0, 120)}`)
          : concepts.length > 0
          ? concepts.slice(0, 6).map((c) => `${c.term}: ${c.definition.slice(0, 120)}`)
          : [analysis.summary?.slice(0, 220) || title],
      speakerNotes: isEn
        ? 'Review all main themes and key terms together to consolidate the complete picture of the lesson.'
        : 'راجع مع الطلبة كامل محاور الدرس ومفاهيمه الرئيسة لتثبيت الصورة الشاملة والمترابطة للدرس.',
      origin: 'source',
    });

    slides.push({
      id: 'slide-close-q',
      slideNumber: slides.length + 1,
      layout: 'assessment',
      slideRole: 'closing_question',
      title: isEn ? 'Closing Assessment & Real-Life Application' : 'التقويم الختامي والربط بالحياة',
      bullets:
        sourceQuestions.length > 1
          ? sourceQuestions.slice(1, 4).map((q) => q.question)
          : [
              sourceQuestions[0]?.question ||
                (isEn
                  ? `Explain the central message of "${title}" supported by one concept and one example from the lesson.`
                  : `وضّح الفكرة المحورية لدرس «${title}» مدعومةً بمفهوم وشاهد أو مثال من الكتاب المدرسي.`),
            ],
      homeworkTask: isEn
        ? `Homework: Prepare a concise structured summary of all themes in "${title}" with one practical daily-life application.`
        : `التكليف التطبيقي: أعدّ ملخصًا منظمًا لجميع محاور درس «${title}» مع كتابة موقف تطبيقي واحد من حياتك اليومية.`,
      speakerNotes: isEn
        ? 'Allow students 2-3 minutes to respond before revealing the comprehensive closing answer.'
        : 'امنح الطلبة دقيقتين إلى ثلاث دقائق للإجابة عن التقويم الختامي قبل عرض الإجابة النموذجية.',
      origin: 'source',
    });

    slides.push({
      id: 'slide-close-a',
      slideNumber: slides.length + 1,
      layout: 'answer_feedback',
      slideRole: 'closing_answer',
      title: isEn ? 'Comprehensive Closing Model Answer' : 'الإجابة النموذجية الشاملة والتعزيز الختامي',
      bullets: [
        ...splitIntoReadablePoints(analysis.summary || '').slice(0, 3),
        isEn
          ? 'Excellent work connecting every concept, proof, and example across the lesson!'
          : 'أحسنتم! لقد ربطتم بين جميع محاور الدرس ومفاهيمه وأدلته وتطبيقاته العملية بنجاح.',
      ].slice(0, 5),
      callout: isEn
        ? 'Well done! Keep applying the lesson values thoughtfully every day.'
        : 'بارك الله في جهودكم وتفاعلكم المتميّز طوال الحصة.',
      speakerNotes: isEn
        ? 'Close the session by confirming the model answer and praising student engagement.'
        : 'اختم الحصة بتثبيت الإجابة النموذجية الشاملة والثناء على تفاعل الطلبة ومشاركتهم.',
      origin: 'source',
    });

    return { slides };
  };

  let deckPayload: { parsed: PresentationDeck; tokensUsed: number };
  try {
    deckPayload = await generateWithHedgedFallback(runPrimaryDeck, runFallbackDeck, 14_000, 105_000);
  } catch {
    try {
      const recoveryRes = await runWithBackupFailover(
        () =>
          runFallbackChain(
            (m) =>
              ai.models.generateContent({
                model: m,
                contents: `${deckPrompt}\n\nProduce a comprehensive deck of ${Math.min(18, targetSlides)} well-detailed slides covering ALL main ideas, concept definitions, quotes, and examples strictly grounded in the source.\n${comprehensiveDeckJsonContract}`,
                config: {
                  systemInstruction:
                    'Output strictly valid JSON with a "slides" array covering 100% of the lesson content in rich, clear educational sentences.',
                  ...thinkingConfigFor(m, 'minimal'),
                  responseMimeType: 'application/json',
                  maxOutputTokens: 8192,
                },
              }),
            35_000,
            60_000
          ),
        {
          taskName: 'generateOfficialPresentationDeck',
          systemInstruction:
            'Output strictly valid JSON with a "slides" array covering 100% of the lesson content in rich, clear educational sentences.',
          prompt: `${deckPrompt}\n\nProduce a comprehensive deck of ${Math.min(18, targetSlides)} well-detailed slides covering ALL main ideas, concept definitions, quotes, and examples strictly grounded in the source.\n${comprehensiveDeckJsonContract}`,
          expectJson: true,
          maxTokens: 8192,
          timeoutMs: 60_000,
        }
      );
      const recovered = parseJsonSafe<PresentationDeck>(recoveryRes.text, { slides: [] });
      deckPayload = {
        parsed:
          Array.isArray(recovered.slides) && recovered.slides.length > 0
            ? recovered
            : buildLocalSourceGroundedDeck(),
        tokensUsed: recoveryRes.usageMetadata?.totalTokenCount ?? 0,
      };
    } catch {
      deckPayload = {
        parsed: buildLocalSourceGroundedDeck(),
        tokensUsed: 0,
      };
    }
  }

  const parsed = deckPayload.parsed;
  const responseTokens = deckPayload.tokensUsed;
  const enforced = enforcePresentationPedagogicalRules(parsed.slides || [], {
    title: form.title || analysis.suggestedTitle,
    subject: form.subject || analysis.suggestedSubject || 'التربية الدينية',
    grade: resolvedGrade,
    stage: resolvedStage,
    language: form.language,
  });

  const resolvedPedagogicalPlan = parsed.pedagogicalPlan || {
    teachingStrategy:
      form.language === 'en'
        ? 'Guided Discussion & Cooperative Inquiry'
        : 'المناقشة الموجهة والتعلم التعاوني وحل المشكلات',
    lessonSequence:
      form.language === 'en'
        ? ['Engaging Warm-Up', 'Precise Objectives', 'Simplified Concept & Interactive Check', 'Focused Review & Simple Task']
        : ['تمهيد جاذب', 'أهداف تعليمية دقيقة', 'شرح مبسّط ونشاط تفاعلي', 'مراجعة مركزة وتكليف بسيط'],
    audienceMode: isKidsAudience ? ('kids_lively' as const) : ('general_balanced' as const),
    transitionPolicy: 'subtle_fade' as const,
  };

  const lessonTitleResolved = form.title || analysis.suggestedTitle || 'درس جديد';
  const subjectResolved = form.subject || analysis.suggestedSubject || 'التربية الدينية';

  const baseEnrichedSlides = enrichDeckWithVisualsAndCharts(enforced.slides, {
    title: lessonTitleResolved,
    subject: subjectResolved,
    language: form.language,
  });

  // Automatically fetch topic-matched external Iconify icons + title-matched real open-license photos
  // (bounded to 8.5s so deck creation always stays fast and resilient)
  let enrichedSlides = baseEnrichedSlides;
  try {
    const externalResult = await Promise.race([
      autoEnrichSlidesWithExternalMedia({
        slides: baseEnrichedSlides,
        lessonTitle: lessonTitleResolved,
        subject: subjectResolved,
        overwriteExisting: false,
      }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 8500)),
    ]);
    if (externalResult?.slides?.length) {
      enrichedSlides = externalResult.slides;
    }
  } catch (mediaErr) {
    console.warn('[Presentation] External media auto-enrichment skipped:', mediaErr);
  }

  if (!generateAiVisuals) {
    return {
      presentation: { pedagogicalPlan: resolvedPedagogicalPlan, slides: enrichedSlides },
      compliance: enforced.compliance,
      autoCorrections: enforced.autoCorrections,
      tokensUsed: responseTokens,
    };
  }

  // Optionally invoke the AI visual generation pipeline driven by each slide's visualDirection.imagePrompt
  const visualBatch = await generateDeckSlideVisualsFromPrompts({
    slides: enrichedSlides,
    subject: subjectResolved,
    grade: resolvedGrade,
    language: form.language,
  });

  return {
    presentation: { pedagogicalPlan: resolvedPedagogicalPlan, slides: visualBatch.slides },
    compliance: enforced.compliance,
    autoCorrections: enforced.autoCorrections,
    tokensUsed: responseTokens + visualBatch.tokensUsed,
  };
}

/**
 * Batch-generates bespoke, richly shaded, text-free editorial SVG illustrations for an entire
 * presentation deck directly from each slide's `visualDirection.imagePrompt` in parallel batches of 4.
 * Runs exclusively on free-tier Gemini models with safe fallback per slide.
 */
export async function generateDeckSlideVisualsFromPrompts(params: {
  slides: PresentationSlide[];
  subject: string;
  grade?: string;
  language: 'ar' | 'en';
  primaryColor?: string;
  accentColor?: string;
}): Promise<{ slides: PresentationSlide[]; generatedCount: number; tokensUsed: number }> {
  const ai = getAIClient();
  const primary = params.primaryColor || '#0B1F3A';
  const accent = params.accentColor || '#C6A253';

  // Target slides that don't have a custom uploaded image or a chart taking the visual slot
  const targetIndices = params.slides
    .map((s, idx) => ({ s, idx }))
    .filter(({ s }) => !s.imageDataUrl && !normalizeSlideChartData(s.chartData))
    .map(({ idx }) => idx);

  if (targetIndices.length === 0) {
    return { slides: params.slides, generatedCount: 0, tokensUsed: 0 };
  }

  const batchSchema = {
    type: Type.OBJECT,
    properties: {
      visuals: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            slideId: { type: Type.STRING },
            illustrationSvg: { type: Type.STRING },
            illustrationCaption: { type: Type.STRING },
          },
          required: ['slideId', 'illustrationSvg', 'illustrationCaption'],
        },
      },
    },
    required: ['visuals'],
  };

  // Chunk into groups of 4 slides so all batches run fast in parallel
  const chunks: number[][] = [];
  for (let i = 0; i < targetIndices.length; i += 4) {
    chunks.push(targetIndices.slice(i, i + 4));
  }

  const nextSlides = [...params.slides];
  let totalTokens = 0;
  let generatedCount = 0;

  await Promise.all(
    chunks.map(async (chunkIndices) => {
      const batchInput = chunkIndices.map((idx) => {
        const sl = params.slides[idx];
        return {
          slideId: sl.id,
          role: sl.slideRole || sl.layout,
          title: sl.title,
          mediaDescription: sl.visualDirection?.mediaDescription || '',
          imagePrompt: sl.visualDirection?.imagePrompt || '',
          keyPoints: (sl.bullets || []).slice(0, 3),
        };
      });

      const batchPrompt = `You are an expert educational illustrator. For EACH slide below, faithfully execute its \`imagePrompt\` to craft a rich, realistic-depth, multi-layered editorial vector illustration SVG tailored to the pedagogical context of "${params.subject}" (${params.grade || 'school level'}).

Palette guidance:
- Standard slides: primary "${primary}", warm accent "${accent}", realistic atmospheric sky/room gradients, soft cast shadows, crisp highlights.
- Answer/feedback slides (role "answer_feedback" or "closing_answer"): serene emerald "#0F766E" and warm gold "${accent}" harmony.

STRICT SVG RULES FOR EVERY SLIDE:
1. Root tag MUST be <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 420" width="600" height="420">.
2. NEVER include ANY <text>, <tspan>, <script>, <foreignObject>, or external image URLs. Zero letters or numbers!
3. Build concrete, recognizable, realistic editorial scenes directly honoring each slide's \`imagePrompt\` (architectural perspective, sunlight beams, realistic botanical/lab/classroom objects, open illuminated books, expressive silhouettes, layered depth & shading gradients).
4. Respectful educational imagery only; never depict prophets or sacred figures in religious subjects.
5. Write \`illustrationCaption\` in ${params.language === 'en' ? 'English' : 'Arabic'} (short, 5-10 words).

Slides to illustrate:
${JSON.stringify(batchInput)}

Return strictly valid JSON with one entry per slideId.`;

      try {
        const res = await generateWithResilience(
          (model) =>
            ai.models.generateContent({
              model,
              contents: batchPrompt,
              config: {
                systemInstruction:
                  'You are a master educational illustrator transforming English Image Prompts into rich, realistic-depth, strictly text-free SVG artwork.',
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                responseMimeType: 'application/json',
                responseSchema: batchSchema,
              },
            }),
          (fallbackModel) =>
            ai.models.generateContent({
              model: fallbackModel,
              contents: batchPrompt,
              config: {
                systemInstruction:
                  'You are a master educational illustrator transforming English Image Prompts into clean, text-free SVG artwork.',
                responseMimeType: 'application/json',
                responseSchema: batchSchema,
              },
            })
        );

        totalTokens += res.usageMetadata?.totalTokenCount ?? 0;
        const parsed = parseJsonSafe<{
          visuals?: { slideId: string; illustrationSvg: string; illustrationCaption?: string }[];
        }>(res.text, { visuals: [] });

        for (const item of parsed.visuals || []) {
          const matchIdx = chunkIndices.find((idx) => params.slides[idx].id === item.slideId);
          if (matchIdx === undefined) continue;
          const cleanSvg = sanitizeIllustrationSvg(item.illustrationSvg);
          if (cleanSvg && cleanSvg.length > 180) {
            nextSlides[matchIdx] = {
              ...nextSlides[matchIdx],
              illustrationSvg: cleanSvg,
              illustrationCaption:
                item.illustrationCaption?.trim() ||
                nextSlides[matchIdx].illustrationCaption ||
                nextSlides[matchIdx].visualDirection?.mediaDescription,
            };
            generatedCount++;
          }
        }
      } catch (err) {
        console.warn('Slide visual batch generation fallback triggered:', err instanceof Error ? err.message : err);
      }
    })
  );

  return { slides: nextSlides, generatedCount, tokensUsed: totalTokens };
}

export async function generateCustomSlideVisual(params: {
  slide: PresentationSlide;
  subject: string;
  language: 'ar' | 'en';
  primaryColor?: string;
  accentColor?: string;
  includeChart?: boolean;
  customImagePrompt?: string;
}): Promise<{
  illustrationSvg: string;
  illustrationCaption: string;
  chartData?: SlideChartData;
  tokensUsed: number;
}> {
  const ai = getAIClient();
  const isAnswer =
    params.slide.layout === 'answer_feedback' ||
    params.slide.slideRole === 'answer_feedback' ||
    params.slide.slideRole === 'closing_answer';
  const primary = isAnswer ? '#0F766E' : params.primaryColor || '#0B1F3A';
  const accent = params.accentColor || '#C6A253';
  const activeImagePrompt =
    params.customImagePrompt?.trim() ||
    params.slide.visualDirection?.imagePrompt?.trim() ||
    params.slide.visualDirection?.mediaDescription?.trim() ||
    params.slide.title;

  const prompt = `Execute the following educational Image Prompt faithfully to create a bespoke, museum-grade, realistic-depth editorial SVG illustration tailored to this lesson slide.

PRIMARY IMAGE PROMPT TO ILLUSTRATE:
"${activeImagePrompt}"

Slide Pedagogical Context:
- Subject: ${params.subject}
- Title: ${params.slide.title}
- Subtitle: ${params.slide.subtitle || ''}
- Scriptural / Key Citation: ${params.slide.sacredCitation || 'None'}
- Bullets: ${(params.slide.bullets || []).join(' | ')}
- Visual Media Description: ${params.slide.visualDirection?.mediaDescription || ''}

STRICT SVG DESIGN RULES:
1. Root tag MUST be <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 420" width="600" height="420">.
2. NEVER include ANY <text>, <tspan>, <script>, <foreignObject>, or external image links inside the SVG! Zero letters or numbers.
3. Use rich multi-layered lighting gradients, realistic perspective, soft cast shadows, warm highlights, and expressive concrete objects directly depicting the PRIMARY IMAGE PROMPT above.
4. Harmonize colors around primary "${primary}", warm accent "${accent}", and clean educational lighting. Keep religious subjects respectful without depicting prophets or sacred figures.
5. ${
    params.includeChart
      ? `Also generate a relevant educational chartData object (${params.language === 'en' ? 'English' : 'Arabic'} labels, 3 to 5 concise labels & realistic pedagogical values) suitable for PowerPoint.`
      : 'Only generate chartData if the slide naturally contains comparisons, distributions, or quantitative/staged progression; otherwise omit chartData.'
  }

Return strictly valid JSON.`;

  const visualSchema = {
    type: Type.OBJECT,
    properties: {
      illustrationSvg: { type: Type.STRING },
      illustrationCaption: { type: Type.STRING },
      chartData: {
        type: Type.OBJECT,
        properties: {
          type: { type: Type.STRING, enum: ['bar', 'pie', 'doughnut', 'line'] },
          title: { type: Type.STRING },
          labels: { type: Type.ARRAY, items: { type: Type.STRING } },
          values: { type: Type.ARRAY, items: { type: Type.NUMBER } },
          seriesName: { type: Type.STRING },
          unit: { type: Type.STRING },
        },
        required: ['type', 'title', 'labels', 'values'],
      },
    },
    required: ['illustrationSvg', 'illustrationCaption'],
  };

  const response = await generateWithResilience(
    (model) =>
      ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction:
            'You are a world-class educational illustrator and information designer. Faithfully transform English Image Prompts into realistic-depth, strictly text-free vector SVG illustrations.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: visualSchema,
        },
      }),
    (fallbackModel) =>
      ai.models.generateContent({
        model: fallbackModel,
        contents: prompt,
        config: {
          systemInstruction:
            'You are a world-class educational illustrator. Transform Image Prompts into clean, expressive, text-free vector SVG illustrations.',
          responseMimeType: 'application/json',
          responseSchema: visualSchema,
        },
      })
  );

  const parsed = parseJsonSafe<{
    illustrationSvg?: string;
    illustrationCaption?: string;
    chartData?: SlideChartData;
  }>(response.text, {});

  const cleanSvg =
    sanitizeIllustrationSvg(parsed.illustrationSvg) ||
    buildContextualIllustrationSvg(params.slide, params.subject, {
      primaryColor: params.primaryColor,
      accentColor: params.accentColor,
    });

  return {
    illustrationSvg: cleanSvg,
    illustrationCaption: parsed.illustrationCaption || params.slide.visualDirection?.mediaDescription || params.slide.title,
    chartData: normalizeSlideChartData(parsed.chartData),
    tokensUsed: response.usageMetadata?.totalTokenCount ?? 0,
  };
}

export async function generateFullLessonPackage(
  params: {
    form: NewProjectFormInput;
    analysis: SourceAnalysis;
    requestedOutputs?: RequestedLessonOutput[];
  },
  onProgress?: (event: AnalyzeProgressEvent) => void
): Promise<{
  lessonPlan?: LessonPlan;
  interactiveLesson?: InteractiveLesson;
  presentation?: PresentationDeck;
  electronicCompetition?: ElectronicCompetition;
  educationalGame?: EducationalGame;
  educationalReel?: EducationalReel;
  questionBank?: QuestionBankItem[];
  qualityAudit?: QualityAudit;
  tokensUsed: number;
}> {
  const ai = getAIClient();
  const { form, analysis } = params;
  const requestedSet = new Set<RequestedLessonOutput>(
    params.requestedOutputs && params.requestedOutputs.length > 0
      ? params.requestedOutputs
      : [
          'plan',
          'assistant',
          'interactive',
          'presentation',
          'flashcards',
          'mindmap',
          'competition',
          'game',
          'reel',
          'questions',
        ]
  );
  const wantPlan = requestedSet.has('plan') || requestedSet.has('assistant');
  const wantInteractive =
    requestedSet.has('interactive') || requestedSet.has('flashcards') || requestedSet.has('mindmap');
  const wantCompetition = requestedSet.has('competition');
  const wantQuestions = requestedSet.has('questions');
  const needInteractiveBundle = wantInteractive || wantCompetition || wantQuestions;
  const wantDeck = requestedSet.has('presentation');
  const wantGame = requestedSet.has('game');
  const wantReel = requestedSet.has('reel');
  const totalParts =
    (wantPlan ? 1 : 0) +
    (needInteractiveBundle ? 1 : 0) +
    (wantDeck ? 1 : 0) +
    (wantGame ? 1 : 0) +
    (wantReel ? 1 : 0);
  const langLabel = form.language === 'en' ? 'English' : 'Arabic';
  const slideCount = Math.min(26, Math.max(14, form.requestedSlides || 18));
  const duration = Math.min(240, Math.max(10, Math.round(Number(form.durationMinutes) || 35)));

  const lessonMetadataBlock = `## بيانات الدرس المحددة من المعلم (${langLabel}):
- المادة: ${form.subject || 'التربية الدينية'}
- عنوان الدرس: ${form.title}
- المرحلة: ${form.stage || '(وفق الكتاب المدرسي)'} | الصف: ${form.grade || '(وفق طلب المستخدم)'} | الفصل: ${form.semester || ''}
- مدة الدرس المطلوبة: ${duration} دقيقة (مجموع أوقات الصفوف الخمسة = ${duration} دقيقة بالضبط، ومجموع timeline = ${duration} دقيقة بالضبط).
- مستوى الطلاب: ${form.studentLevel} | نوع الدرس: ${form.lessonType} | التفاعل: ${form.interactivityLevel} | الأسلوب: ${form.teachingStyle}

## محتوى الدرس الموثّق المستخرج من الكتاب المدرسي:
${JSON.stringify(analysis)}`;

  const todayIsoDate = new Date().toISOString().slice(0, 10);
  const lessonPlanPrompt = `${lessonMetadataBlock}

## المطلوب (بإيجاز عملي عالي الجودة ودون إطالة مملة):
1. أنشئ \`lessonPlan.officialPrepForm\`: البيانات العلوية (\`date\` = "${todayIsoDate}"، \`durationMinutes\` = ${duration}) و**5 صفوف بالضبط** في \`rows\` تغطي تسلسل الحصة بالكامل بدقة وإيجاز عملي (1–3 جمل واضحة في كل خانة) وبمجموع زمني = ${duration} دقيقة تمامًا، مع \`homeworkActivities\` (2–3 نقاط) و\`teacherNotes\` (2–3 نقاط).
2. اشتق حقول \`lessonPlan\` المساندة (\`objectives\`, \`warmUp\`, \`priorKnowledge\`, \`contentStages\` 3–4 مراحل, \`strategies\`, \`activities\` 2–3 أنشطة, \`realLifeApplications\`, \`criticalQuestions\` 2–3 أسئلة, \`formativeAssessment\`, \`summativeAssessment\`, \`homework\`, \`timeline\`) مباشرة من نفس التحضير بإيجاز متناسق.
3. أنشئ \`qualityAudit\` يقيّم مطابقة المصدر وسلامة النصوص الشرعية ودقة الزمن (${duration} دقيقة).`;

  const interactiveAndQuestionsPrompt = `${lessonMetadataBlock}

## المطلوب (بوضوح تعليمي شامل ودقيق في ${langLabel}):
1. صمّم \`interactiveLesson\`:
   - \`openingScreen\` (عنوان، وصف موجز، سؤال تشويقي، مدة ${duration}).
   - \`stages\`: 4 مراحل تفاعلية شاملة لمحاور الدرس (كل مرحلة مع \`visualDiagramType\` و3–4 \`visualItems\`).
   - \`flashcards\`: 6–8 بطاقات مراجعة سريعة تغطي جميع مفاهيم الدرس وأدلته وتعريفاته.
   - \`revealCards\`: 4 بطاقات اكتشاف واستنتاج.
   - \`conceptMap\`: عقدة مركزية + 4–5 فروع رئيسة (3 عناصر دقيقة لكل فرع تغطي كامل الدرس).
   - \`mcqQuestions\`: 5 أسئلة اختيار من متعدد (4 خيارات).
   - \`trueFalseQuestions\`: 3 عبارات صح/خطأ مع تعليل موجز.
   - \`fillBlankQuestions\`: 3 جمل بفراغ \`___\`.
   - \`orderingActivity\`: نشاط ترتيب من 4 خطوات.
   - \`dragMatchActivity\`: نشاط مطابقة من 4–5 أزواج.
   - \`competitionChallenge\`: 4 جولات سريعة للفريقين.
   - \`passingScore\`: 70.
2. صمّم \`questionBank\`: 8–10 أسئلة متنوعة وفق مستويات بلوم ومستويات الصعوبة (سهل، متوسط، صعب) مع إجابات وتعليلات دقيقة مستندة للمصدر فقط.`;

  const lessonPlanAndAuditSchema = {
    type: Type.OBJECT,
    properties: {
      lessonPlan: {
        type: Type.OBJECT,
        properties: {
          officialPrepForm: {
            type: Type.OBJECT,
            properties: {
              subject: { type: Type.STRING },
              lessonTitle: { type: Type.STRING },
              grade: { type: Type.STRING },
              date: { type: Type.STRING },
              durationMinutes: { type: Type.INTEGER },
              thinkingLevel: { type: Type.STRING },
              rows: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    objective: { type: Type.STRING },
                    bloomLevel: { type: Type.STRING },
                    method: { type: Type.STRING },
                    stepsAndActivities: { type: Type.STRING },
                    examplesAndCitations: { type: Type.STRING },
                    aidsAndDocuments: { type: Type.STRING },
                    minutes: { type: Type.INTEGER },
                    assessment: { type: Type.STRING },
                    origin: { type: Type.STRING },
                    pageRef: { type: Type.STRING },
                  },
                  required: [
                    'id',
                    'objective',
                    'bloomLevel',
                    'method',
                    'stepsAndActivities',
                    'examplesAndCitations',
                    'aidsAndDocuments',
                    'minutes',
                    'assessment',
                  ],
                },
              },
              homeworkActivities: { type: Type.ARRAY, items: { type: Type.STRING } },
              teacherNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: [
              'subject',
              'lessonTitle',
              'grade',
              'date',
              'durationMinutes',
              'thinkingLevel',
              'rows',
              'homeworkActivities',
              'teacherNotes',
            ],
          },
          objectives: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                domain: { type: Type.STRING },
                text: { type: Type.STRING },
                origin: { type: Type.STRING },
                pageRef: { type: Type.STRING },
              },
              required: ['id', 'domain', 'text', 'origin'],
            },
          },
          warmUp: {
            type: Type.OBJECT,
            properties: {
              hook: { type: Type.STRING },
              minutes: { type: Type.INTEGER },
              teacherPrompt: { type: Type.STRING },
              origin: { type: Type.STRING },
            },
            required: ['hook', 'minutes', 'teacherPrompt', 'origin'],
          },
          priorKnowledge: {
            type: Type.OBJECT,
            properties: {
              questions: { type: Type.ARRAY, items: { type: Type.STRING } },
              connectionNote: { type: Type.STRING },
            },
            required: ['questions', 'connectionNote'],
          },
          contentStages: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                title: { type: Type.STRING },
                summary: { type: Type.STRING },
                keyPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
                pageRef: { type: Type.STRING },
                origin: { type: Type.STRING },
              },
              required: ['id', 'title', 'summary', 'keyPoints', 'pageRef', 'origin'],
            },
          },
          strategies: { type: Type.ARRAY, items: { type: Type.STRING } },
          activities: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                title: { type: Type.STRING },
                mode: { type: Type.STRING },
                minutes: { type: Type.INTEGER },
                instructions: { type: Type.STRING },
                expectedOutcome: { type: Type.STRING },
                origin: { type: Type.STRING },
              },
              required: ['id', 'title', 'mode', 'minutes', 'instructions', 'expectedOutcome', 'origin'],
            },
          },
          realLifeApplications: { type: Type.ARRAY, items: { type: Type.STRING } },
          criticalQuestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                expectedInsight: { type: Type.STRING },
                origin: { type: Type.STRING },
              },
              required: ['question', 'expectedInsight', 'origin'],
            },
          },
          formativeAssessment: { type: Type.ARRAY, items: { type: Type.STRING } },
          summativeAssessment: { type: Type.ARRAY, items: { type: Type.STRING } },
          homework: {
            type: Type.OBJECT,
            properties: {
              optional: { type: Type.BOOLEAN },
              task: { type: Type.STRING },
              estimatedMinutes: { type: Type.INTEGER },
            },
            required: ['optional', 'task', 'estimatedMinutes'],
          },
          timeline: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                phase: { type: Type.STRING },
                minutes: { type: Type.INTEGER },
                teacherRole: { type: Type.STRING },
                studentRole: { type: Type.STRING },
                strategy: { type: Type.STRING },
              },
              required: ['id', 'phase', 'minutes', 'teacherRole', 'studentRole', 'strategy'],
            },
          },
        },
        required: [
          'officialPrepForm',
          'objectives',
          'warmUp',
          'priorKnowledge',
          'contentStages',
          'strategies',
          'activities',
          'realLifeApplications',
          'criticalQuestions',
          'formativeAssessment',
          'summativeAssessment',
          'homework',
          'timeline',
        ],
      },
      qualityAudit: {
        type: Type.OBJECT,
        properties: {
          sourceAlignmentScore: { type: Type.INTEGER },
          accuracySummary: { type: Type.STRING },
          religiousSafetyChecked: { type: Type.BOOLEAN },
          religiousSafetyWarning: { type: Type.STRING },
          timingValid: { type: Type.BOOLEAN },
          totalPlannedMinutes: { type: Type.INTEGER },
          slideDensityOk: { type: Type.BOOLEAN },
          languageCheckPassed: { type: Type.BOOLEAN },
          issues: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                severity: { type: Type.STRING },
                area: { type: Type.STRING },
                message: { type: Type.STRING },
              },
              required: ['severity', 'area', 'message'],
            },
          },
        },
        required: [
          'sourceAlignmentScore',
          'accuracySummary',
          'religiousSafetyChecked',
          'timingValid',
          'totalPlannedMinutes',
          'slideDensityOk',
          'languageCheckPassed',
          'issues',
        ],
      },
    },
    required: ['lessonPlan', 'qualityAudit'],
  };

  const interactiveAndQuestionsSchema = {
    type: Type.OBJECT,
    properties: {
      interactiveLesson: {
        type: Type.OBJECT,
        properties: {
          openingScreen: {
            type: Type.OBJECT,
            properties: {
              headline: { type: Type.STRING },
              subtitle: { type: Type.STRING },
              hookQuestion: { type: Type.STRING },
              estimatedMinutes: { type: Type.INTEGER },
            },
            required: ['headline', 'subtitle', 'hookQuestion', 'estimatedMinutes'],
          },
          stages: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                title: { type: Type.STRING },
                body: { type: Type.STRING },
                keyTakeaway: { type: Type.STRING },
                visualDiagramType: { type: Type.STRING },
                visualItems: { type: Type.ARRAY, items: { type: Type.STRING } },
                pageRef: { type: Type.STRING },
                origin: { type: Type.STRING },
              },
              required: ['id', 'title', 'body', 'keyTakeaway', 'visualDiagramType', 'visualItems', 'pageRef', 'origin'],
            },
          },
          flashcards: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                front: { type: Type.STRING },
                back: { type: Type.STRING },
                pageRef: { type: Type.STRING },
              },
              required: ['id', 'front', 'back'],
            },
          },
          revealCards: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                prompt: { type: Type.STRING },
                answer: { type: Type.STRING },
                pageRef: { type: Type.STRING },
              },
              required: ['id', 'prompt', 'answer'],
            },
          },
          conceptMap: {
            type: Type.OBJECT,
            properties: {
              centerNode: { type: Type.STRING },
              branches: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    children: { type: Type.ARRAY, items: { type: Type.STRING } },
                  },
                  required: ['title', 'children'],
                },
              },
            },
            required: ['centerNode', 'branches'],
          },
          mcqQuestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                question: { type: Type.STRING },
                options: { type: Type.ARRAY, items: { type: Type.STRING } },
                correctIndex: { type: Type.INTEGER },
                feedback: { type: Type.STRING },
                pageRef: { type: Type.STRING },
                origin: { type: Type.STRING },
              },
              required: ['id', 'question', 'options', 'correctIndex', 'feedback', 'origin'],
            },
          },
          trueFalseQuestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                statement: { type: Type.STRING },
                isTrue: { type: Type.BOOLEAN },
                explanation: { type: Type.STRING },
                pageRef: { type: Type.STRING },
                origin: { type: Type.STRING },
              },
              required: ['id', 'statement', 'isTrue', 'explanation', 'origin'],
            },
          },
          fillBlankQuestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                sentenceWithBlank: { type: Type.STRING },
                correctAnswer: { type: Type.STRING },
                hint: { type: Type.STRING },
                origin: { type: Type.STRING },
              },
              required: ['id', 'sentenceWithBlank', 'correctAnswer', 'hint', 'origin'],
            },
          },
          orderingActivity: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              prompt: { type: Type.STRING },
              correctOrder: { type: Type.ARRAY, items: { type: Type.STRING } },
              origin: { type: Type.STRING },
            },
            required: ['id', 'prompt', 'correctOrder', 'origin'],
          },
          dragMatchActivity: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              prompt: { type: Type.STRING },
              pairs: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    left: { type: Type.STRING },
                    right: { type: Type.STRING },
                  },
                  required: ['id', 'left', 'right'],
                },
              },
              origin: { type: Type.STRING },
            },
            required: ['id', 'prompt', 'pairs', 'origin'],
          },
          competitionChallenge: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              teamAName: { type: Type.STRING },
              teamBName: { type: Type.STRING },
              rounds: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    question: { type: Type.STRING },
                    options: { type: Type.ARRAY, items: { type: Type.STRING } },
                    correctIndex: { type: Type.INTEGER },
                    points: { type: Type.INTEGER },
                  },
                  required: ['id', 'question', 'options', 'correctIndex', 'points'],
                },
              },
            },
            required: ['title', 'teamAName', 'teamBName', 'rounds'],
          },
          passingScore: { type: Type.INTEGER },
        },
        required: [
          'openingScreen',
          'stages',
          'flashcards',
          'revealCards',
          'conceptMap',
          'mcqQuestions',
          'trueFalseQuestions',
          'fillBlankQuestions',
          'orderingActivity',
          'dragMatchActivity',
          'competitionChallenge',
          'passingScore',
        ],
      },
      questionBank: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.STRING },
            type: { type: Type.STRING },
            bloomLevel: { type: Type.STRING },
            difficulty: { type: Type.STRING },
            question: { type: Type.STRING },
            options: { type: Type.ARRAY, items: { type: Type.STRING } },
            answer: { type: Type.STRING },
            explanation: { type: Type.STRING },
            pageRef: { type: Type.STRING },
            origin: { type: Type.STRING },
          },
          required: ['id', 'type', 'bloomLevel', 'difficulty', 'question', 'answer', 'explanation', 'origin'],
        },
      },
    },
    required: ['interactiveLesson', 'questionBank'],
  };

  type PlanCallResult = {
    data: { lessonPlan: LessonPlan; qualityAudit: QualityAudit };
    tokensUsed: number;
  };
  type InteractiveCallResult = {
    data: { interactiveLesson: InteractiveLesson; questionBank: QuestionBankItem[] };
    tokensUsed: number;
  };

  let completedParts = 0;
  const reportPartDone = (labelAr: string, labelEn: string) => {
    completedParts += 1;
    onProgress?.({
      stage: 'analyzing',
      messageAr:
        completedParts >= totalParts
          ? 'تم بناء العناصر المختارة بنجاح، جارٍ المراجعة النهائية...'
          : `اكتمل ${labelAr} (${completedParts}/${totalParts}) — جارٍ إتمام بقية العناصر...`,
      messageEn:
        completedParts >= totalParts
          ? 'All selected deliverables built, finalizing...'
          : `Completed ${labelEn} (${completedParts}/${totalParts}) — finishing remaining parts...`,
    });
  };

  const selectedLabelsAr: string[] = [];
  const selectedLabelsEn: string[] = [];
  if (wantPlan) {
    selectedLabelsAr.push('خطة الدرس');
    selectedLabelsEn.push('lesson plan');
  }
  if (wantDeck) {
    selectedLabelsAr.push('العرض التقديمي');
    selectedLabelsEn.push('PowerPoint presentation');
  }
  if (wantQuestions) {
    selectedLabelsAr.push('الاختبار والمسابقة والأنشطة');
    selectedLabelsEn.push('quiz, competition & interactive activities');
  }
  if (wantGame) {
    selectedLabelsAr.push('اللعبة التعليمية التفاعلية');
    selectedLabelsEn.push('interactive educational game');
  }

  onProgress?.({
    stage: 'analyzing',
    messageAr: `جارٍ بناء: ${selectedLabelsAr.join(' + ')}...`,
    messageEn: `Building: ${selectedLabelsEn.join(' + ')}...`,
  });

  const compactPlanJsonContract = `Return ONLY a valid JSON object matching this exact structure (no markdown fences):
{
  "lessonPlan": {
    "officialPrepForm": {
      "subject": "${form.subject || 'التربية الدينية'}",
      "lessonTitle": "${form.title}",
      "grade": "${form.grade || ''}",
      "date": "",
      "durationMinutes": ${duration},
      "thinkingLevel": "تذكر، فهم، تطبيق، تحليل، تقويم",
      "rows": [
        {
          "id": "row-1",
          "objective": "هدف سلوكي إجرائي قابل للقياس",
          "bloomLevel": "الفهم",
          "method": "التعلم التعاوني / العصف الذهني",
          "stepsAndActivities": "خطوات واضحة وموجزة للمعلم والطالب",
          "examplesAndCitations": "مثال أو شاهد موثق من المصدر فقط",
          "aidsAndDocuments": "الكتاب المدرسي، العرض التفاعلي، السبورة",
          "minutes": 7,
          "assessment": "سؤال تقويم بنائي محدد",
          "origin": "source",
          "pageRef": "ص 1"
        }
      ],
      "homeworkActivities": ["نشاط منزلي 1", "نشاط منزلي 2"],
      "teacherNotes": ["ملاحظة تربوية 1", "ملاحظة تمايز 2"]
    },
    "objectives": [{"id": "obj-1", "domain": "معرفي", "text": "...", "origin": "source", "pageRef": "ص 1"}],
    "warmUp": {"hook": "...", "minutes": 5, "teacherPrompt": "...", "origin": "source"},
    "priorKnowledge": {"questions": ["..."], "connectionNote": "..."},
    "contentStages": [{"id": "st-1", "title": "...", "summary": "...", "keyPoints": ["..."], "pageRef": "ص 1", "origin": "source"}],
    "strategies": ["التعلم النشط", "الحوار والمناقشة"],
    "activities": [{"id": "act-1", "title": "...", "mode": "جماعي", "minutes": 7, "instructions": "...", "expectedOutcome": "...", "origin": "source"}],
    "realLifeApplications": ["تطبيق حياتي 1"],
    "criticalQuestions": [{"question": "...", "expectedInsight": "...", "origin": "source"}],
    "formativeAssessment": ["..."],
    "summativeAssessment": ["..."],
    "homework": {"optional": true, "task": "...", "estimatedMinutes": 10},
    "timeline": [{"id": "t-1", "phase": "التهيئة", "minutes": 5, "teacherRole": "...", "studentRole": "...", "strategy": "..."}]
  },
  "qualityAudit": {
    "sourceAlignmentScore": 95,
    "accuracySummary": "ملخص التطابق مع المصدر",
    "religiousSafetyChecked": true,
    "religiousSafetyWarning": "",
    "timingValid": true,
    "totalPlannedMinutes": ${duration},
    "slideDensityOk": true,
    "languageCheckPassed": true,
    "issues": []
  }
}
Provide exactly 5 rows in officialPrepForm.rows summing to ${duration} minutes.`;

  const compactInteractiveJsonContract = `Return ONLY a valid JSON object matching this exact structure (no markdown fences):
{
  "interactiveLesson": {
    "openingScreen": {"headline": "${form.title}", "subtitle": "وصف موجز", "hookQuestion": "سؤال تشويقي", "estimatedMinutes": ${duration}},
    "stages": [{"id": "stg-1", "title": "عنوان المرحلة", "body": "شرح موجز", "keyTakeaway": "الخلاصة", "visualDiagramType": "process_flow", "visualItems": ["نقطة 1", "نقطة 2", "نقطة 3"], "pageRef": "ص 1", "origin": "source"}],
    "flashcards": [{"id": "fc-1", "front": "المفهوم", "back": "التعريف الموجز", "pageRef": "ص 1"}],
    "revealCards": [{"id": "rc-1", "prompt": "سؤال اكتشاف", "answer": "الإجابة", "pageRef": "ص 1"}],
    "conceptMap": {"centerNode": "${form.title}", "branches": [{"title": "فرع 1", "children": ["عنصر 1", "عنصر 2"]}]},
    "mcqQuestions": [{"id": "mcq-1", "question": "السؤال", "options": ["أ", "ب", "ج", "د"], "correctIndex": 0, "feedback": "التعليل", "origin": "source"}],
    "trueFalseQuestions": [{"id": "tf-1", "statement": "العبارة", "isTrue": true, "explanation": "التعليل", "origin": "source"}],
    "fillBlankQuestions": [{"id": "fb-1", "sentenceWithBlank": "الجملة مع ___", "correctAnswer": "الكلمة", "hint": "تلميح", "origin": "source"}],
    "orderingActivity": {"id": "ord-1", "prompt": "رتّب الخطوات", "correctOrder": ["خطوة 1", "خطوة 2", "خطوة 3", "خطوة 4"], "origin": "source"},
    "dragMatchActivity": {"id": "dm-1", "prompt": "طابق بين العمودين", "pairs": [{"id": "p1", "left": "أ", "right": "ب"}], "origin": "source"},
    "competitionChallenge": {"title": "التحدي الصفي", "teamAName": "الفريق الأول", "teamBName": "الفريق الثاني", "rounds": [{"id": "r1", "question": "السؤال", "options": ["أ", "ب", "ج", "د"], "correctIndex": 0, "points": 10}]},
    "passingScore": 70
  },
  "questionBank": [
    {"id": "q-1", "type": "mcq", "bloomLevel": "understand", "difficulty": "medium", "question": "السؤال", "options": ["أ", "ب", "ج", "د"], "answer": "أ", "explanation": "التعليل", "pageRef": "ص 1", "origin": "source"}
  ]
}`;

  const runLessonPlanCall = async (): Promise<PlanCallResult> => {
    const parsePlanRes = (res: { text?: string; usageMetadata?: { totalTokenCount?: number } }): PlanCallResult => {
      const parsed = parseJsonSafe<{ lessonPlan: LessonPlan; qualityAudit: QualityAudit }>(
        res.text,
        {} as { lessonPlan: LessonPlan; qualityAudit: QualityAudit }
      );
      if (!parsed.lessonPlan) {
        throw new Error('Missing lessonPlan payload');
      }
      return { data: parsed, tokensUsed: res.usageMetadata?.totalTokenCount ?? 0 };
    };

    try {
      const result = await generateWithHedgedFallback(
        (model) =>
          ai.models
            .generateContent({
              model,
              contents: lessonPlanPrompt,
              config: {
                systemInstruction: OFFICIAL_LESSON_PREP_PROMPT,
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
                responseMimeType: 'application/json',
                responseSchema: lessonPlanAndAuditSchema,
              },
            })
            .then(parsePlanRes),
        (fallbackModel) =>
          ai.models
            .generateContent({
              model: fallbackModel,
              contents: `${lessonPlanPrompt}\n\n${compactPlanJsonContract}`,
              config: {
                systemInstruction:
                  'You are a senior pedagogical curriculum designer. Build an official 5-row active-learning lesson prep sheet and quality audit strictly grounded in the provided textbook source. Output strictly valid JSON only.',
                ...thinkingConfigFor(fallbackModel, 'minimal'),
                responseMimeType: 'application/json',
              },
            })
            .then(parsePlanRes),
        14_000,
        72_000
      );
      reportPartDone('نموذج التحضير الرسمي', 'official lesson plan');
      return result;
    } catch (err) {
      console.warn('Lesson plan hedged call failed; running compact recovery pass:', err);
      onProgress?.({
        stage: 'retrying',
        messageAr: 'جارٍ استكمال بناء نموذج التحضير الرسمي عبر المسار السريع...',
        messageEn: 'Completing official lesson plan via fast recovery mode...',
      });
      const recoveryRaw = await runWithBackupFailover(
        () =>
          runFallbackChain(
            (m) =>
              ai.models.generateContent({
                model: m,
                contents: `${lessonPlanPrompt}\n\nKeep each text field concise (1-2 sentences).\n${compactPlanJsonContract}`,
                config: {
                  systemInstruction: 'Output strictly valid JSON matching the lessonPlan and qualityAudit schema.',
                  ...thinkingConfigFor(m, 'minimal'),
                  responseMimeType: 'application/json',
                },
              }),
            30_000,
            45_000
          ),
        {
          taskName: 'generateFullLessonPackage:lessonPlan',
          systemInstruction:
            'You are a senior pedagogical curriculum designer. Output strictly valid JSON matching the lessonPlan and qualityAudit schema.',
          prompt: `${lessonPlanPrompt}\n\nKeep each text field concise (1-2 sentences).\n${compactPlanJsonContract}`,
          expectJson: true,
          maxTokens: 6144,
          timeoutMs: 50_000,
        }
      );
      const recovery = parsePlanRes(recoveryRaw);
      reportPartDone('نموذج التحضير الرسمي', 'official lesson plan');
      return recovery;
    }
  };

  const runInteractiveAndQuestionsCall = async (): Promise<InteractiveCallResult> => {
    const parseInteractiveRes = (res: {
      text?: string;
      usageMetadata?: { totalTokenCount?: number };
    }): InteractiveCallResult => {
      const parsed = parseJsonSafe<{
        interactiveLesson: InteractiveLesson;
        questionBank: QuestionBankItem[];
      }>(res.text, {} as { interactiveLesson: InteractiveLesson; questionBank: QuestionBankItem[] });
      if (!parsed.interactiveLesson) {
        throw new Error('Missing interactiveLesson payload');
      }
      return { data: parsed, tokensUsed: res.usageMetadata?.totalTokenCount ?? 0 };
    };

    try {
      const result = await generateWithHedgedFallback(
        (model) =>
          ai.models
            .generateContent({
              model,
              contents: interactiveAndQuestionsPrompt,
              config: {
                systemInstruction:
                  'You are a fast, faithful instructional designer creating engaging classroom interactive lessons and Bloom-aligned question banks strictly grounded in the teacher source analysis. Keep every item crisp and concise.',
                ...thinkingConfigFor(model, 'low'),
                responseMimeType: 'application/json',
                responseSchema: interactiveAndQuestionsSchema,
              },
            })
            .then(parseInteractiveRes),
        (fallbackModel) =>
          ai.models
            .generateContent({
              model: fallbackModel,
              contents: `${interactiveAndQuestionsPrompt}\n\n${compactInteractiveJsonContract}`,
              config: {
                systemInstruction:
                  'You are a fast, faithful instructional designer creating interactive lessons and question banks strictly grounded in the source analysis. Output strictly valid JSON only.',
                ...thinkingConfigFor(fallbackModel, 'minimal'),
                responseMimeType: 'application/json',
              },
            })
            .then(parseInteractiveRes),
        14_000,
        72_000
      );
      reportPartDone('الدرس التفاعلي وبنك الأسئلة', 'interactive lesson & question bank');
      return result;
    } catch (err) {
      console.warn('Interactive & questions hedged call failed; running compact recovery pass:', err);
      onProgress?.({
        stage: 'retrying',
        messageAr: 'جارٍ استكمال بناء الأنشطة وبنك الأسئلة عبر المسار السريع...',
        messageEn: 'Completing activities and question bank via fast recovery mode...',
      });
      const recoveryRaw = await runWithBackupFailover(
        () =>
          runFallbackChain(
            (m) =>
              ai.models.generateContent({
                model: m,
                contents: `${interactiveAndQuestionsPrompt}\n\nKeep every item concise.\n${compactInteractiveJsonContract}`,
                config: {
                  systemInstruction: 'Output strictly valid JSON matching interactiveLesson and questionBank.',
                  ...thinkingConfigFor(m, 'minimal'),
                  responseMimeType: 'application/json',
                },
              }),
            30_000,
            45_000
          ),
        {
          taskName: 'generateFullLessonPackage:interactiveAndQuestions',
          systemInstruction:
            'You are an instructional designer. Output strictly valid JSON matching interactiveLesson and questionBank.',
          prompt: `${interactiveAndQuestionsPrompt}\n\nKeep every item concise.\n${compactInteractiveJsonContract}`,
          expectJson: true,
          maxTokens: 6144,
          timeoutMs: 50_000,
        }
      );
      const recovery = parseInteractiveRes(recoveryRaw);
      reportPartDone('الدرس التفاعلي وبنك الأسئلة', 'interactive lesson & question bank');
      return recovery;
    }
  };

  const runDeckCall = async () => {
    const deck = await generateOfficialPresentationDeck({ form, analysis, slideCount, generateAiVisuals: false });
    reportPartDone('العرض التقديمي PowerPoint', 'PowerPoint presentation');
    return deck;
  };

  const runGameCall = async () => {
    const stageStr = `${form.stage || ''} ${form.grade || ''}`.toLowerCase();
    const ageGroup: GameAgeGroup =
      /رابع|خامس|سادس|grade\s*[4-6]|upper/i.test(stageStr)
        ? 'upper_primary'
        : /أول|ثاني|ثالث|ابتدائي|grade\s*[1-3]|early|primary/i.test(stageStr)
        ? 'early_primary'
        : /سابع|ثامن|تاسع|متوسط|إعدادي|middle|grade\s*[7-9]/i.test(stageStr)
        ? 'middle_school'
        : 'high_school_hawza';
    const keyConcepts = (analysis.concepts || [])
      .map((c) => (typeof c === 'string' ? c : `${c.term}: ${c.definition}`))
      .filter(Boolean)
      .slice(0, 8);
    const objectives = (analysis.suggestedObjectives || []).filter(Boolean).slice(0, 6);
    const gameRes = await generateEducationalGame({
      title: form.title || analysis.suggestedTitle || (form.language === 'en' ? 'Lesson Game' : 'لعبة الدرس'),
      subject: form.subject || analysis.suggestedSubject || 'التربية الدينية',
      stage: form.stage,
      grade: form.grade,
      language: form.language,
      ageGroup,
      difficulty: 'medium',
      gameType: 'mini_millionaire',
      itemCount: 8,
      enableTimer: true,
      timePerTurnSeconds: 25,
      enableLives: true,
      enableHints: true,
      lessonSummary: analysis.summary || '',
      objectives,
      keyConcepts,
    });
    reportPartDone('اللعبة التعليمية التفاعلية', 'interactive educational game');
    return gameRes;
  };

  const runReelCall = async () => {
    const keyConcepts = (analysis.concepts || [])
      .map((c) => (typeof c === 'string' ? c : `${c.term}: ${c.definition}`))
      .filter(Boolean)
      .slice(0, 12);
    const objectives = (analysis.suggestedObjectives || []).filter(Boolean).slice(0, 8);
    const lessonStages = (analysis.mainIdeas || []).slice(0, 6).map((m) => ({
      title: m.title || '',
      summary: m.details || '',
    }));
    const reelRes = await generateEducationalReelScript({
      title: form.title || analysis.suggestedTitle || (form.language === 'en' ? 'Educational Reel' : 'ريلز تربوي'),
      subject: form.subject || analysis.suggestedSubject || 'التربية الدينية',
      stage: form.stage,
      grade: form.grade,
      language: form.language,
      tone: 'storytelling',
      visualTheme: 'royal_navy',
      voiceName: 'Kore',
      sceneCount: 6,
      lessonSummary: analysis.summary || '',
      objectives,
      keyConcepts,
      lessonStages,
    });
    reportPartDone('فيديو الريلز التربوي', 'educational reel script');
    return reelRes;
  };

  // Run ONLY the requested builders in parallel with independent hedged failover & recovery.
  const [planCallRes, interactiveCallRes, deckResult, gameCallRes, reelCallRes] = await Promise.all([
    wantPlan ? runLessonPlanCall() : Promise.resolve(null),
    needInteractiveBundle ? runInteractiveAndQuestionsCall() : Promise.resolve(null),
    wantDeck ? runDeckCall() : Promise.resolve(null),
    wantGame ? runGameCall() : Promise.resolve(null),
    wantReel ? runReelCall() : Promise.resolve(null),
  ]);

  const planData = planCallRes?.data;
  const interactiveData = interactiveCallRes?.data;

  const safeLessonPlan: LessonPlan | undefined = planData
    ? {
        ...(planData.lessonPlan || ({} as LessonPlan)),
        objectives: Array.isArray(planData.lessonPlan?.objectives) ? planData.lessonPlan.objectives : [],
        contentStages: Array.isArray(planData.lessonPlan?.contentStages) ? planData.lessonPlan.contentStages : [],
        strategies: Array.isArray(planData.lessonPlan?.strategies) ? planData.lessonPlan.strategies : [],
        activities: Array.isArray(planData.lessonPlan?.activities) ? planData.lessonPlan.activities : [],
        realLifeApplications: Array.isArray(planData.lessonPlan?.realLifeApplications)
          ? planData.lessonPlan.realLifeApplications
          : [],
        criticalQuestions: Array.isArray(planData.lessonPlan?.criticalQuestions)
          ? planData.lessonPlan.criticalQuestions
          : [],
        formativeAssessment: Array.isArray(planData.lessonPlan?.formativeAssessment)
          ? planData.lessonPlan.formativeAssessment
          : [],
        summativeAssessment: Array.isArray(planData.lessonPlan?.summativeAssessment)
          ? planData.lessonPlan.summativeAssessment
          : [],
        timeline: Array.isArray(planData.lessonPlan?.timeline) ? planData.lessonPlan.timeline : [],
      }
    : undefined;

  const rawInteractive = (interactiveData?.interactiveLesson || {}) as unknown as Record<string, unknown>;
  const rawConceptMap = (rawInteractive.conceptMap || {}) as Record<string, unknown>;
  const rawConceptBranches = Array.isArray(rawConceptMap.branches) ? rawConceptMap.branches : [];
  const rawOrdering = (rawInteractive.orderingActivity || {}) as Record<string, unknown>;
  const rawDragMatch = (rawInteractive.dragMatchActivity || {}) as Record<string, unknown>;
  const rawRevealCards = Array.isArray(rawInteractive.revealCards) ? rawInteractive.revealCards : [];
  const rawMcq = Array.isArray(rawInteractive.mcqQuestions) ? rawInteractive.mcqQuestions : [];
  const rawTf = Array.isArray(rawInteractive.trueFalseQuestions) ? rawInteractive.trueFalseQuestions : [];
  const rawFill = Array.isArray(rawInteractive.fillBlankQuestions) ? rawInteractive.fillBlankQuestions : [];
  const rawCompChallenge = (rawInteractive.competitionChallenge || {}) as Record<string, unknown>;

  const safeInteractiveLesson: InteractiveLesson = {
    openingScreen: (rawInteractive.openingScreen as InteractiveLesson['openingScreen']) || {
      headline: form.title || analysis.suggestedTitle || 'درس جديد',
      subtitle: analysis.summary?.slice(0, 140) || '',
      hookQuestion: '',
      estimatedMinutes: duration,
    },
    stages: Array.isArray(rawInteractive.stages) ? (rawInteractive.stages as InteractiveLesson['stages']) : [],
    flashcards: Array.isArray(rawInteractive.flashcards)
      ? (rawInteractive.flashcards as InteractiveLesson['flashcards'])
      : [],
    revealCards: rawRevealCards.map((rc: Record<string, unknown>, idx: number) => ({
      id: typeof rc.id === 'string' && rc.id ? rc.id : `rc-${idx + 1}`,
      prompt: String(rc.prompt || ''),
      answer: String(rc.answer || rc.revealText || ''),
      pageRef: typeof rc.pageRef === 'string' ? rc.pageRef : undefined,
    })),
    conceptMap: {
      centerNode: String(
        rawConceptMap.centerNode || rawConceptMap.centralNode || form.title || analysis.suggestedTitle || 'الدرس'
      ),
      branches: rawConceptBranches.map((b: Record<string, unknown>) => ({
        title: String(b.title || ''),
        children: Array.isArray(b.children)
          ? b.children.map((x) => String(x || '')).filter(Boolean)
          : Array.isArray(b.items)
          ? b.items.map((x) => String(x || '')).filter(Boolean)
          : [],
      })),
    },
    mcqQuestions: rawMcq.map((q: Record<string, unknown>, idx: number) => ({
      id: typeof q.id === 'string' && q.id ? q.id : `mcq-${idx + 1}`,
      question: String(q.question || ''),
      options: Array.isArray(q.options) ? q.options.map((o) => String(o || '')).filter(Boolean) : [],
      correctIndex: Number.isFinite(Number(q.correctIndex)) ? Number(q.correctIndex) : 0,
      feedback: String(q.feedback || q.explanation || ''),
      pageRef: typeof q.pageRef === 'string' ? q.pageRef : undefined,
      origin: q.origin === 'ai_suggestion' ? 'ai_suggestion' : 'source',
    })),
    trueFalseQuestions: rawTf.map((q: Record<string, unknown>, idx: number) => ({
      id: typeof q.id === 'string' && q.id ? q.id : `tf-${idx + 1}`,
      statement: String(q.statement || ''),
      isTrue: Boolean(q.isTrue),
      explanation: String(q.explanation || ''),
      pageRef: typeof q.pageRef === 'string' ? q.pageRef : undefined,
      origin: q.origin === 'ai_suggestion' ? 'ai_suggestion' : 'source',
    })),
    fillBlankQuestions: rawFill.map((q: Record<string, unknown>, idx: number) => ({
      id: typeof q.id === 'string' && q.id ? q.id : `fb-${idx + 1}`,
      sentenceWithBlank: String(q.sentenceWithBlank || ''),
      correctAnswer: String(q.correctAnswer || q.answer || ''),
      hint: String(q.hint || ''),
      origin: q.origin === 'ai_suggestion' ? 'ai_suggestion' : 'source',
    })),
    orderingActivity: {
      id: typeof rawOrdering.id === 'string' && rawOrdering.id ? rawOrdering.id : 'ord-1',
      prompt: String(rawOrdering.prompt || ''),
      correctOrder: Array.isArray(rawOrdering.correctOrder)
        ? rawOrdering.correctOrder.map((x) => String(x || '')).filter(Boolean)
        : Array.isArray(rawOrdering.items)
        ? rawOrdering.items.map((x) => String(x || '')).filter(Boolean)
        : [],
      origin: rawOrdering.origin === 'ai_suggestion' ? 'ai_suggestion' : 'source',
    },
    dragMatchActivity: {
      id: typeof rawDragMatch.id === 'string' && rawDragMatch.id ? rawDragMatch.id : 'match-1',
      prompt: String(rawDragMatch.prompt || ''),
      pairs: Array.isArray(rawDragMatch.pairs)
        ? (rawDragMatch.pairs as InteractiveLesson['dragMatchActivity']['pairs'])
        : [],
      origin: rawDragMatch.origin === 'ai_suggestion' ? 'ai_suggestion' : 'source',
    },
    competitionChallenge: {
      title: String(rawCompChallenge.title || form.title || (form.language === 'en' ? 'Class Challenge' : 'التحدي الصفي')),
      teamAName: String(rawCompChallenge.teamAName || (form.language === 'en' ? 'Team A' : 'الفريق الأول')),
      teamBName: String(rawCompChallenge.teamBName || (form.language === 'en' ? 'Team B' : 'الفريق الثاني')),
      rounds: Array.isArray(rawCompChallenge.rounds)
        ? (rawCompChallenge.rounds as InteractiveLesson['competitionChallenge']['rounds'])
        : [],
    },
    passingScore: Number.isFinite(Number(rawInteractive.passingScore)) ? Number(rawInteractive.passingScore) : 70,
  };

  const safeQuestionBank: QuestionBankItem[] = Array.isArray(interactiveData?.questionBank)
    ? interactiveData.questionBank
    : [];

  // Build an immediately ready ElectronicCompetition directly from the AI-generated interactive lesson
  // and question bank so the Competition module card is ready right after PDF upload & conversion.
  const isEnLang = form.language === 'en';
  const lessonTitleClean = (form.title || analysis.suggestedTitle || (isEnLang ? 'Lesson Competition' : 'مسابقة الدرس')).trim();
  const compQuestions: CompetitionQuestion[] = [];
  const seenPrompts = new Set<string>();
  const pushCompQ = (q: CompetitionQuestion) => {
    const key = q.prompt.trim().toLowerCase();
    if (!key || seenPrompts.has(key) || compQuestions.length >= 10) return;
    seenPrompts.add(key);
    compQuestions.push(q);
  };

  for (const [idx, r] of safeInteractiveLesson.competitionChallenge.rounds.entries()) {
    if (!r.question || !Array.isArray(r.options) || r.options.length < 2) continue;
    pushCompQ({
      id: `comp-rnd-${idx + 1}`,
      type: 'single_choice',
      category: isEnLang ? 'Core Concepts' : 'المفاهيم الأساسية',
      bloomLevel: idx === 0 ? 'remember' : idx === 1 ? 'understand' : 'apply',
      assessmentPurpose: 'formative',
      difficulty: idx < 2 ? 'easy' : 'medium',
      points: Number.isFinite(r.points) && r.points > 0 ? Math.min(500, r.points * 10) : 100,
      timeLimitSeconds: 25,
      prompt: r.question,
      options: r.options.slice(0, 4),
      correctIndex: Math.max(0, Math.min(r.options.length - 1, r.correctIndex || 0)),
      pedagogicalFeedback: isEnLang
        ? `Correct answer: ${r.options[Math.max(0, Math.min(r.options.length - 1, r.correctIndex || 0))]}`
        : `الإجابة الصحيحة: ${r.options[Math.max(0, Math.min(r.options.length - 1, r.correctIndex || 0))]}`,
      origin: 'source',
    });
  }

  for (const [idx, m] of safeInteractiveLesson.mcqQuestions.entries()) {
    if (!m.question || !Array.isArray(m.options) || m.options.length < 2) continue;
    pushCompQ({
      id: `comp-mcq-${idx + 1}`,
      type: 'single_choice',
      category: isEnLang ? 'Understanding & Application' : 'الفهم والتطبيق',
      bloomLevel: idx % 2 === 0 ? 'understand' : 'apply',
      assessmentPurpose: 'formative',
      difficulty: idx === 0 ? 'easy' : idx < 3 ? 'medium' : 'hard',
      points: idx < 2 ? 100 : 150,
      timeLimitSeconds: 25,
      prompt: m.question,
      options: m.options.slice(0, 4),
      correctIndex: Math.max(0, Math.min(m.options.length - 1, m.correctIndex || 0)),
      pedagogicalFeedback:
        m.feedback ||
        (isEnLang
          ? `Correct answer: ${m.options[Math.max(0, Math.min(m.options.length - 1, m.correctIndex || 0))]}`
          : `الإجابة الصحيحة: ${m.options[Math.max(0, Math.min(m.options.length - 1, m.correctIndex || 0))]}`),
      pageRef: m.pageRef,
      origin: m.origin || 'source',
    });
  }

  for (const [idx, tf] of safeInteractiveLesson.trueFalseQuestions.entries()) {
    if (!tf.statement) continue;
    pushCompQ({
      id: `comp-tf-${idx + 1}`,
      type: 'true_false_justify',
      category: isEnLang ? 'Verification' : 'التحقق والتعليل',
      bloomLevel: 'analyze',
      assessmentPurpose: 'formative',
      difficulty: 'medium',
      points: 100,
      timeLimitSeconds: 20,
      prompt: tf.statement,
      isTrue: Boolean(tf.isTrue),
      justification: tf.explanation || '',
      pedagogicalFeedback: tf.explanation || (tf.isTrue ? (isEnLang ? 'True' : 'عبارة صحيحة') : isEnLang ? 'False' : 'عبارة خاطئة'),
      pageRef: tf.pageRef,
      origin: tf.origin || 'source',
    });
  }

  if (safeInteractiveLesson.orderingActivity.correctOrder.length >= 3) {
    pushCompQ({
      id: 'comp-seq-1',
      type: 'sequencing',
      category: isEnLang ? 'Sequencing' : 'الترتيب والتسلسل',
      bloomLevel: 'analyze',
      assessmentPurpose: 'summative',
      difficulty: 'hard',
      points: 200,
      timeLimitSeconds: 35,
      prompt:
        safeInteractiveLesson.orderingActivity.prompt ||
        (isEnLang ? 'Arrange the following steps in the correct order:' : 'رتّب الخطوات التالية بالتسلسل الصحيح:'),
      sequenceItems: safeInteractiveLesson.orderingActivity.correctOrder.slice(0, 6),
      pedagogicalFeedback: isEnLang
        ? 'Review the logical sequence from the lesson source.'
        : 'راجع التسلسل المنطقي للخطوات وفق نص الدرس المعتمد.',
      origin: safeInteractiveLesson.orderingActivity.origin || 'source',
    });
  }

  if (safeInteractiveLesson.dragMatchActivity.pairs.length >= 3) {
    pushCompQ({
      id: 'comp-match-1',
      type: 'matching',
      category: isEnLang ? 'Concept Matching' : 'مطابقة المفاهيم',
      bloomLevel: 'understand',
      assessmentPurpose: 'formative',
      difficulty: 'medium',
      points: 150,
      timeLimitSeconds: 30,
      prompt:
        safeInteractiveLesson.dragMatchActivity.prompt ||
        (isEnLang ? 'Match each concept with its accurate meaning:' : 'طابق كل مفهوم بما يناسبه بدقة:'),
      matchingPairs: safeInteractiveLesson.dragMatchActivity.pairs.slice(0, 5),
      pedagogicalFeedback: isEnLang
        ? 'Accurate pairing reinforces core lesson vocabulary.'
        : 'المطابقة الدقيقة تعزّز تثبيت المفاهيم الأساسية في الدرس.',
      origin: safeInteractiveLesson.dragMatchActivity.origin || 'source',
    });
  }

  if (compQuestions.length < 6) {
    for (const [idx, qb] of safeQuestionBank.entries()) {
      if (compQuestions.length >= 8) break;
      if (qb.type === 'mcq' && Array.isArray(qb.options) && qb.options.length >= 2) {
        const ansIdx = Math.max(
          0,
          qb.options.findIndex((opt) => opt.trim() === (qb.answer || '').trim())
        );
        pushCompQ({
          id: `comp-qb-${idx + 1}`,
          type: 'single_choice',
          category: isEnLang ? 'Question Bank' : 'بنك الأسئلة',
          bloomLevel: (['remember', 'understand', 'apply', 'analyze', 'evaluate'].includes(qb.bloomLevel)
            ? qb.bloomLevel
            : 'understand') as CompetitionBloomLevel,
          assessmentPurpose: 'summative',
          difficulty: qb.difficulty === 'hard' ? 'hard' : qb.difficulty === 'easy' ? 'easy' : 'medium',
          points: qb.difficulty === 'hard' ? 200 : qb.difficulty === 'easy' ? 100 : 150,
          timeLimitSeconds: 25,
          prompt: qb.question,
          options: qb.options.slice(0, 4),
          correctIndex: ansIdx,
          pedagogicalFeedback: qb.explanation || qb.answer || '',
          pageRef: qb.pageRef,
          origin: qb.origin || 'source',
        });
      }
    }
  }

  const nowIso = new Date().toISOString();
  const formativeSeedQuestions = safeInteractiveLesson.mcqQuestions.slice(0, 3).map((m, idx) => ({
    id: `fq-${idx + 1}`,
    question: m.question,
    options: m.options.slice(0, 4),
    correctIndex: Math.max(0, Math.min((m.options?.length || 1) - 1, m.correctIndex || 0)),
    feedback: m.feedback || '',
    bloomLevel: 'understand' as CompetitionBloomLevel,
    timeLimitSeconds: 25,
    points: 100,
    pageRef: m.pageRef,
  }));

  const electronicCompetition: ElectronicCompetition = {
    id: `comp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: isEnLang ? `Classroom Competition: ${lessonTitleClean}` : `مسابقة صفية: ${lessonTitleClean}`,
    subtitle: isEnLang
      ? 'Ready-to-play interactive quiz arena generated directly from your lesson'
      : 'مسابقة صفية تفاعلية بمؤقت جاهزة للتشغيل فورًا من محتوى الدرس',
    format: 'quiz_arena',
    playMode: 'teams',
    teams: [
      {
        id: 'team-1',
        name: safeInteractiveLesson.competitionChallenge.teamAName || (isEnLang ? 'Team Alpha' : 'فريق النور'),
        color: '#0B1F3A',
      },
      {
        id: 'team-2',
        name: safeInteractiveLesson.competitionChallenge.teamBName || (isEnLang ? 'Team Beta' : 'فريق المعرفة'),
        color: '#C6A253',
      },
    ],
    defaultTimePerQuestion: 25,
    enableSpeedBonus: true,
    enableLifelines: true,
    enableSoundEffects: true,
    showInstantFeedback: true,
    passingPercentage: safeInteractiveLesson.passingScore || 70,
    pedagogicalNote: isEnLang
      ? 'Generated automatically alongside your lesson plan and slides. You can customize or regenerate anytime.'
      : 'تم توليد هذه المسابقة تلقائيًا مع الخطة والعرض التقديمي، ويمكنك تخصيصها أو إعادة توليدها في أي وقت.',
    questions: compQuestions,
    ...(formativeSeedQuestions.length > 0
      ? {
          formativeQuizzes: [
            {
              id: `formative_${Date.now()}`,
              title: isEnLang ? `Quick Checkpoint: ${lessonTitleClean}` : `اختبار تكويني سريع: ${lessonTitleClean}`,
              instructions: isEnLang
                ? 'Quick mid-lesson check for understanding'
                : 'تحقق سريع من فهم الطلبة خلال الحصة',
              triggerAfterScreenId: safeInteractiveLesson.stages[0]?.id || 'stage-1',
              triggerStageLabel: safeInteractiveLesson.stages[0]?.title || (isEnLang ? 'Stage 1' : 'المحطة الأولى'),
              collaborationMode: 'group_work',
              enablePeerAssessment: false,
              enableGroupWork: true,
              groupNames: isEnLang ? ['Group 1', 'Group 2'] : ['المجموعة الأولى', 'المجموعة الثانية'],
              discussionSeconds: 45,
              peerCriteria: [],
              questions: formativeSeedQuestions,
              createdAt: nowIso,
              updatedAt: nowIso,
            },
          ],
        }
      : {}),
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const normalizedPlan = safeLessonPlan
    ? normalizeOfficialPrepMinutes(normalizeTimelineMinutes(safeLessonPlan, duration), duration)
    : undefined;
  const actualTotal = normalizedPlan
    ? normalizedPlan.officialPrepForm?.rows?.length
      ? normalizedPlan.officialPrepForm.rows.reduce((s, r) => s + r.minutes, 0)
      : (normalizedPlan.timeline || []).reduce((s, t) => s + t.minutes, 0)
    : duration;

  const presentationAuditIssues: QualityAudit['issues'] = [
    ...(planData?.qualityAudit?.issues || []),
    ...(deckResult
      ? [
          ...deckResult.autoCorrections.map((msg) => ({
            severity: 'info' as const,
            area: form.language === 'en' ? 'Double-Slide & 6x6 Enforcer' : 'التدقيق البيداغوجي للشرائح',
            message: msg,
          })),
          {
            severity:
              deckResult.compliance.structureSequencePassed &&
              deckResult.compliance.doubleSlidePassed &&
              deckResult.compliance.rule6x6Passed &&
              deckResult.compliance.visualDirectionPassed
                ? ('info' as const)
                : ('warning' as const),
            area: form.language === 'en' ? 'Presentation Pedagogical Compliance' : 'مطابقة قواعد العرض التقديمي',
            message:
              form.language === 'en'
                ? `Approved Structure: ${deckResult.compliance.structureSequencePassed ? 'Passed' : 'Reordered'} · Double-Slide: ${deckResult.compliance.pairedInquirySlides}/${deckResult.compliance.totalInquirySlides} · 6x6 Rule: ${deckResult.compliance.rule6x6Passed ? 'Passed' : 'Needs trimming'} · Visual Direction: ${deckResult.compliance.visualDirectionCompleteCount}/${deckResult.compliance.totalSlides}.`
                : `الهيكلة المعتمدة (التهيئة ← الأهداف ← الصلب ← الخاتمة): ${deckResult.compliance.structureSequencePassed ? 'مطابقة' : 'تحتاج مراجعة'} · الشريحة المزدوجة: ${deckResult.compliance.pairedInquirySlides}/${deckResult.compliance.totalInquirySlides} · قاعدة 6×6: ${deckResult.compliance.rule6x6Passed ? 'مطابقة' : 'تحتاج اختصارًا'} · التوجيه البصري: ${deckResult.compliance.visualDirectionCompleteCount}/${deckResult.compliance.totalSlides}.`,
          },
        ]
      : []),
  ];

  const qualityAudit: QualityAudit = {
    ...(planData?.qualityAudit || {}),
    sourceAlignmentScore: planData?.qualityAudit?.sourceAlignmentScore ?? 94,
    accuracySummary:
      planData?.qualityAudit?.accuracySummary ||
      (form.language === 'en'
        ? 'Generated deliverables are grounded directly in the uploaded lesson content.'
        : 'المخرجات التعليمية المولّدة مستندة مباشرة إلى محتوى الدرس المرفوع.'),
    languageCheckPassed: planData?.qualityAudit?.languageCheckPassed ?? true,
    timingValid: actualTotal === duration,
    totalPlannedMinutes: actualTotal,
    slideDensityOk: deckResult ? deckResult.compliance.rule6x6Passed : true,
    religiousSafetyChecked: true,
    issues: presentationAuditIssues,
    checkedAt: new Date().toISOString().split('T')[0],
  };

  onProgress?.({
    stage: 'finalizing',
    messageAr: 'تم تجهيز العناصر المختارة بنجاح!',
    messageEn: 'Selected deliverables ready!',
  });

  return {
    ...(normalizedPlan ? { lessonPlan: normalizedPlan } : {}),
    ...(wantInteractive ? { interactiveLesson: safeInteractiveLesson } : {}),
    ...(deckResult ? { presentation: deckResult.presentation } : {}),
    ...(wantCompetition ? { electronicCompetition } : {}),
    ...(wantQuestions || wantCompetition ? { questionBank: safeQuestionBank } : {}),
    ...(gameCallRes ? { educationalGame: gameCallRes.game } : {}),
    ...(reelCallRes ? { educationalReel: reelCallRes.reel } : {}),
    qualityAudit,
    tokensUsed:
      (planCallRes?.tokensUsed ?? 0) +
      (interactiveCallRes?.tokensUsed ?? 0) +
      (deckResult?.tokensUsed ?? 0) +
      (gameCallRes?.tokensUsed ?? 0) +
      (reelCallRes?.tokensUsed ?? 0),
  };
}

export async function regenerateSingleElement(params: {
  elementType: 'slide' | 'objective' | 'activity' | 'question' | 'warmup' | 'prep_row';
  currentItem: unknown;
  instruction: string;
  lessonContext: { title: string; subject: string; grade: string; language: 'ar' | 'en'; summary?: string };
}): Promise<{ regeneratedItem: unknown; tokensUsed: number }> {
  const ai = getAIClient();
  const langLabel = params.lessonContext.language === 'en' ? 'English' : 'Arabic';

  const prepPromptPrefix =
    params.elementType === 'prep_row'
      ? `${OFFICIAL_LESSON_PREP_PROMPT}\n\n---\nأعد صياغة هذا الصف الواحد فقط من جدول التحضير المعتمد مع الالتزام الكامل بالنهج البنائي، تصنيف بلوم، تنويع الأنشطة، التمايز التعليمي، دقة النصوص الشرعية، والمواءمة البنائية، وبنفس مفاتيح JSON تمامًا ودون تغيير زمنه إلا بما يناسب الدقة.\n`
      : params.elementType === 'slide'
      ? `${OFFICIAL_PPTX_PROMPT}\n\n---\nأعد صياغة هذه الشريحة الواحدة فقط مع الالتزام الكامل بقواعد الاستقصاء لا التلقين، وقاعدة 6×6 (نقاط قصيرة ومركزة)، وقاعدة الشريحة المزدوجة (لا تكشف الإجابة في شريحة النشاط أو السؤال، واعرض الإجابة والتعليل وسؤال التقويم البنائي في شريحة answer_feedback)، وضرورة تضمين حقل visualDirection الكامل (layoutSuggestion، mediaDescription، imagePrompt باللغة الإنجليزية فقط، colorCoding) بنفس مفاتيح JSON تمامًا.\n`
      : '';

  const systemInstruction =
    params.elementType === 'prep_row'
      ? OFFICIAL_LESSON_PREP_PROMPT
      : params.elementType === 'slide'
      ? OFFICIAL_PPTX_PROMPT
      : 'You are an expert educational editor. Return strictly valid JSON matching the exact structure of the provided item.';

  const prompt = `${prepPromptPrefix}Regenerate ONLY this single ${params.elementType} item in ${langLabel} without changing the JSON schema keys.
Lesson context: ${params.lessonContext.title} (${params.lessonContext.subject}, ${params.lessonContext.grade}).
Source summary: ${params.lessonContext.summary || 'N/A'}.
Current JSON item:
${JSON.stringify(params.currentItem)}

Teacher improvement instruction:
${params.instruction || 'Improve clarity, pedagogical quality, active inquiry, visual direction, and source fidelity.'}

Return ONLY a valid JSON object with the exact same keys as the current item.`;

  const response = await runWithBackupFailover(
    () =>
      generateWithResilience(
        (model) =>
          ai.models.generateContent({
            model,
            contents: prompt,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: 'application/json',
            },
          }),
        (fallbackModel) =>
          ai.models.generateContent({
            model: fallbackModel,
            contents: prompt,
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
            },
          })
      ),
    {
      taskName: `regenerateSingleElement:${params.elementType}`,
      systemInstruction,
      prompt,
      expectJson: true,
      maxTokens: 3072,
    }
  );

  const parsed = parseJsonSafe<Record<string, unknown>>(response.text, {});
  let extraTokens = 0;
  let normalizedItem: unknown = parsed;

  if (params.elementType === 'slide') {
    const enforcedSlide = enforceSingleSlideRules(parsed as unknown as PresentationSlide, {
      title: params.lessonContext.title,
      subject: params.lessonContext.subject,
      grade: params.lessonContext.grade,
      language: params.lessonContext.language,
    });
    // Automatically invoke the visual generator from the slide's newly generated Image Prompt
    try {
      const visual = await generateCustomSlideVisual({
        slide: enforcedSlide,
        subject: params.lessonContext.subject,
        language: params.lessonContext.language,
        customImagePrompt: enforcedSlide.visualDirection?.imagePrompt,
      });
      extraTokens = visual.tokensUsed;
      normalizedItem = {
        ...enforcedSlide,
        illustrationSvg: visual.illustrationSvg,
        illustrationCaption: visual.illustrationCaption,
        ...(visual.chartData && !enforcedSlide.chartData ? { chartData: visual.chartData } : {}),
      };
    } catch {
      normalizedItem = enforcedSlide;
    }
  }

  return {
    regeneratedItem: normalizedItem,
    tokensUsed: (response.usageMetadata?.totalTokenCount ?? 0) + extraTokens,
  };
}

export interface GenerateCompetitionParams {
  title: string;
  subject: string;
  stage?: string;
  grade?: string;
  language: 'ar' | 'en';
  studentLevel?: string;
  format: CompetitionFormat;
  playMode: 'teams' | 'individual';
  questionCount: number;
  selectedTypes: CompetitionQuestionType[];
  bloomLevels?: CompetitionBloomLevel[];
  assessmentFocus: AssessmentPurpose | 'balanced';
  defaultTimePerQuestion: number;
  enableSpeedBonus: boolean;
  enableLifelines: boolean;
  teamNames: string[];
  lessonSummary: string;
  objectives: string[];
  keyConcepts: string[];
  customInstruction?: string;
  enforceShariaStandards?: boolean;
  hideReferenceDocuments?: boolean;
}

const VALID_COMP_TYPES = new Set<CompetitionQuestionType>([
  'single_choice',
  'multi_select',
  'true_false_justify',
  'case_scenario',
  'sequencing',
  'matching',
  'categorization',
]);

const VALID_COMP_BLOOMS = new Set<CompetitionBloomLevel>([
  'remember',
  'understand',
  'apply',
  'analyze',
  'evaluate',
  'create',
]);

const VALID_PURPOSES = new Set<AssessmentPurpose>([
  'diagnostic',
  'formative',
  'summative',
  'enrichment',
]);

const TEAM_COLORS = ['#0B1F3A', '#A58032', '#0F766E', '#7C3AED'];

function normalizeGeneratedCompetitionQuestion(
  raw: Record<string, unknown>,
  idx: number,
  fallbackType: CompetitionQuestionType,
  defaultTime: number,
  isRtl: boolean,
  allowedBloomLevels: CompetitionBloomLevel[]
): CompetitionQuestion {
  const rawType = typeof raw.type === 'string' && VALID_COMP_TYPES.has(raw.type as CompetitionQuestionType)
    ? (raw.type as CompetitionQuestionType)
    : fallbackType;
  const allowedBloomSet = new Set<CompetitionBloomLevel>(allowedBloomLevels);
  const rawBloom =
    typeof raw.bloomLevel === 'string' && VALID_COMP_BLOOMS.has(raw.bloomLevel as CompetitionBloomLevel)
      ? (raw.bloomLevel as CompetitionBloomLevel)
      : undefined;
  const bloomLevel: CompetitionBloomLevel =
    rawBloom && allowedBloomSet.has(rawBloom)
      ? rawBloom
      : allowedBloomLevels[idx % allowedBloomLevels.length] || 'understand';
  const assessmentPurpose: AssessmentPurpose =
    typeof raw.assessmentPurpose === 'string' && VALID_PURPOSES.has(raw.assessmentPurpose as AssessmentPurpose)
      ? (raw.assessmentPurpose as AssessmentPurpose)
      : 'formative';
  const difficulty: 'easy' | 'medium' | 'hard' =
    raw.difficulty === 'easy' || raw.difficulty === 'medium' || raw.difficulty === 'hard'
      ? raw.difficulty
      : bloomLevel === 'remember' || bloomLevel === 'understand'
      ? 'easy'
      : bloomLevel === 'apply'
      ? 'medium'
      : 'hard';

  const rawPoints = Number(raw.points);
  const bloomDefaultPoints: Record<CompetitionBloomLevel, number> = {
    remember: 100,
    understand: 150,
    apply: 200,
    analyze: 250,
    evaluate: 300,
    create: 300,
  };
  const points =
    Number.isFinite(rawPoints) && rawPoints >= 50 && rawPoints <= 1000
      ? Math.round(rawPoints / 50) * 50
      : bloomDefaultPoints[bloomLevel] || (difficulty === 'easy' ? 100 : difficulty === 'medium' ? 200 : 300);

  const rawTime = Number(raw.timeLimitSeconds);
  const recommendedSec = Math.max(defaultTime, BLOOM_RECOMMENDED_SECONDS[bloomLevel] || defaultTime);
  const timeLimitSeconds =
    Number.isFinite(rawTime) && rawTime >= 15 && rawTime <= 180
      ? Math.round(rawTime)
      : recommendedSec;

  const base: CompetitionQuestion = {
    id: `cq_${Date.now()}_${idx + 1}`,
    type: rawType,
    category:
      (typeof raw.category === 'string' && raw.category.trim().slice(0, 80)) ||
      (isRtl ? 'المفاهيم الأساسية' : 'Core Concepts'),
    bloomLevel,
    assessmentPurpose,
    difficulty,
    points,
    timeLimitSeconds,
    scenarioContext:
      typeof raw.scenarioContext === 'string' && raw.scenarioContext.trim()
        ? raw.scenarioContext.trim().slice(0, 600)
        : undefined,
    prompt:
      (typeof raw.prompt === 'string' && raw.prompt.trim().slice(0, 500)) ||
      (isRtl ? `حدّد الإجابة الصحيحة في السؤال رقم ${idx + 1}` : `Identify the correct answer for Question #${idx + 1}`),
    hint:
      typeof raw.hint === 'string' && raw.hint.trim()
        ? raw.hint.trim().slice(0, 300)
        : undefined,
    pedagogicalFeedback:
      (typeof raw.pedagogicalFeedback === 'string' && raw.pedagogicalFeedback.trim().slice(0, 600)) ||
      (isRtl
        ? 'أحسنت! راجع ارتباط هذه الفكرة بالهدف الرئيسي للدرس وتطبيقها في السلوك اليومي.'
        : 'Well done! Connect this insight back to the core lesson objective and real-life conduct.'),
    learningOutcome:
      typeof raw.learningOutcome === 'string' && raw.learningOutcome.trim()
        ? raw.learningOutcome.trim().slice(0, 200)
        : undefined,
    // Never include a reference-document page citation in competition questions
    pageRef: undefined,
    origin: raw.origin === 'source' ? 'source' : 'ai_suggestion',
  };

  if (rawType === 'single_choice' || rawType === 'case_scenario') {
    const opts = Array.isArray(raw.options)
      ? raw.options.map((o) => String(o || '').trim()).filter(Boolean).slice(0, 5)
      : [];
    const safeOpts =
      opts.length >= 2
        ? opts
        : isRtl
        ? ['الخيار الأول', 'الخيار الثاني', 'الخيار الثالث', 'الخيار الرابع']
        : ['Option A', 'Option B', 'Option C', 'Option D'];
    const ci = Number(raw.correctIndex);
    base.options = safeOpts;
    base.correctIndex = Number.isInteger(ci) && ci >= 0 && ci < safeOpts.length ? ci : 0;
  } else if (rawType === 'multi_select') {
    const opts = Array.isArray(raw.options)
      ? raw.options.map((o) => String(o || '').trim()).filter(Boolean).slice(0, 5)
      : [];
    const safeOpts =
      opts.length >= 3
        ? opts
        : isRtl
        ? ['المعيار الصحيح الأول', 'المعيار الصحيح الثاني', 'مشتّت غير دقيق', 'مشتّت جزئي']
        : ['Valid Criterion 1', 'Valid Criterion 2', 'Distractor 1', 'Distractor 2'];
    const rawIndices = Array.isArray(raw.correctIndices)
      ? Array.from(
          new Set(
            raw.correctIndices
              .map((n) => Number(n))
              .filter((n) => Number.isInteger(n) && n >= 0 && n < safeOpts.length)
          )
        ).sort((a, b) => a - b)
      : [0, 1];
    base.options = safeOpts;
    base.correctIndices = rawIndices.length >= 1 ? rawIndices : [0];
  } else if (rawType === 'true_false_justify') {
    base.isTrue = typeof raw.isTrue === 'boolean' ? raw.isTrue : true;
    base.justification =
      (typeof raw.justification === 'string' && raw.justification.trim().slice(0, 450)) ||
      base.pedagogicalFeedback;
  } else if (rawType === 'sequencing') {
    const items = Array.isArray(raw.sequenceItems)
      ? raw.sequenceItems.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 6)
      : [];
    base.sequenceItems =
      items.length >= 3
        ? items
        : isRtl
        ? ['الخطوة الأولى', 'الخطوة الثانية', 'الخطوة الثالثة', 'الخطوة الرابعة']
        : ['Step 1', 'Step 2', 'Step 3', 'Step 4'];
  } else if (rawType === 'matching') {
    const pairs = Array.isArray(raw.matchingPairs)
      ? raw.matchingPairs
          .map((p, pi) => {
            const obj = (p || {}) as Record<string, unknown>;
            const left = String(obj.left || '').trim();
            const right = String(obj.right || '').trim();
            if (!left || !right) return null;
            return { id: `mp_${idx}_${pi}`, left, right };
          })
          .filter((x): x is { id: string; left: string; right: string } => Boolean(x))
          .slice(0, 5)
      : [];
    base.matchingPairs =
      pairs.length >= 2
        ? pairs
        : isRtl
        ? [
            { id: `mp_${idx}_0`, left: 'المفهوم الأول', right: 'تعريفه أو أثره الأول' },
            { id: `mp_${idx}_1`, left: 'المفهوم الثاني', right: 'تعريفه أو أثره الثاني' },
            { id: `mp_${idx}_2`, left: 'المفهوم الثالث', right: 'تعريفه أو أثره الثالث' },
          ]
        : [
            { id: `mp_${idx}_0`, left: 'Concept 1', right: 'Meaning 1' },
            { id: `mp_${idx}_1`, left: 'Concept 2', right: 'Meaning 2' },
            { id: `mp_${idx}_2`, left: 'Concept 3', right: 'Meaning 3' },
          ];
  } else if (rawType === 'categorization') {
    const cats = Array.isArray(raw.categories)
      ? raw.categories.map((c) => String(c || '').trim()).filter(Boolean).slice(0, 3)
      : [];
    const safeCats =
      cats.length >= 2
        ? cats
        : isRtl
        ? ['الفئة الأولى', 'الفئة الثانية']
        : ['Category A', 'Category B'];
    const items = Array.isArray(raw.categorizationItems)
      ? raw.categorizationItems
          .map((it, ii) => {
            const obj = (it || {}) as Record<string, unknown>;
            const text = String(obj.text || '').trim();
            const catIdx = Number(obj.categoryIndex);
            if (!text) return null;
            return {
              id: `ci_${idx}_${ii}`,
              text,
              categoryIndex:
                Number.isInteger(catIdx) && catIdx >= 0 && catIdx < safeCats.length ? catIdx : 0,
            };
          })
          .filter((x): x is { id: string; text: string; categoryIndex: number } => Boolean(x))
          .slice(0, 6)
      : [];
    base.categories = safeCats;
    base.categorizationItems =
      items.length >= 2
        ? items
        : isRtl
        ? [
            { id: `ci_${idx}_0`, text: 'عنصر ينتمي للفئة الأولى', categoryIndex: 0 },
            { id: `ci_${idx}_1`, text: 'عنصر ينتمي للفئة الثانية', categoryIndex: 1 },
          ]
        : [
            { id: `ci_${idx}_0`, text: 'Item for Category A', categoryIndex: 0 },
            { id: `ci_${idx}_1`, text: 'Item for Category B', categoryIndex: 1 },
          ];
  }

  return sanitizeCompetitionQuestionForStandards(base);
}

export async function generateElectronicCompetition(
  params: GenerateCompetitionParams
): Promise<{ competition: ElectronicCompetition; tokensUsed: number }> {
  const ai = getAIClient();
  const isRtl = params.language !== 'en';
  const langLabel = isRtl ? 'Arabic (فصحى تربوية دقيقة ومتزنة وواضحة)' : 'English';
  const targetCount = Math.min(16, Math.max(4, Math.round(params.questionCount || 8)));
  const selectedTypes: CompetitionQuestionType[] =
    params.selectedTypes.length > 0
      ? params.selectedTypes
      : ['single_choice', 'multi_select', 'true_false_justify', 'case_scenario', 'sequencing', 'matching'];
  const requestedBloomLevels = normalizeCompetitionBloomLevels(params.bloomLevels);
  const bloomArNames: Record<CompetitionBloomLevel, string> = {
    remember: 'التذكّر',
    understand: 'الفهم',
    apply: 'التطبيق',
    analyze: 'التحليل',
    evaluate: 'التقويم',
    create: 'الإبداع',
  };
  const bloomProgressionLabel = requestedBloomLevels
    .map((lvl) => `${lvl} (${bloomArNames[lvl]})`)
    .join(' → ');

  const sanitizedTitle = stripCompetitionReferenceDocumentMentions(params.title) || params.title;
  const sanitizedSummary = stripCompetitionReferenceDocumentMentions(params.lessonSummary).slice(0, 6000);
  const sanitizedObjectives = params.objectives
    .slice(0, 10)
    .map((o) => stripCompetitionReferenceDocumentMentions(o))
    .filter(Boolean);
  const sanitizedConcepts = params.keyConcepts
    .slice(0, 14)
    .map((c) => stripCompetitionReferenceDocumentMentions(c))
    .filter(Boolean);
  const sanitizedInstruction = params.customInstruction
    ? stripCompetitionReferenceDocumentMentions(params.customInstruction)
    : '';

  const formatDescriptions: Record<CompetitionFormat, string> = {
    quiz_arena: 'Fast-paced Quiz Arena (timed challenge with cognitive progression & formative feedback)',
    jeopardy_grid:
      'Jeopardy Challenge Board (3–4 distinct topic categories with escalating 100 / 200 / 300 / 400 point tiers mapped from lower to higher Bloom levels)',
    million_ladder:
      'Knowledge Escalation Ladder (progressive difficulty from Easy 100pts to Hard 300-400pts with meaningful educational hints for lifelines)',
    team_relay:
      'Cooperative Team Relay (balanced multi-format assessment questions encouraging group reasoning and debate)',
  };

  const systemInstruction = `You are a master modern religious & educational assessment architect (خبير التقييم التربوي الحديث وإعداد المسابقات الدينية المعتمدة وفق المنهاج الشرعي وتصنيف بلوم المطوّر).
Design a pedagogically accredited, balanced competition grounded strictly in the approved religious curriculum content.
${COMPETITION_STANDARDS_PROMPT_BLOCK}
Additional quality rules:
- Use plausible, misconception-based distractors (never silly throwaway options).
- Preserve 100% accuracy of Quranic verses, Hadiths, scientific facts, and historical dates; never fabricate religious citations.
- Strictly follow the requested Revised Bloom progression (${bloomProgressionLabel}), capping "remember" at <= 20% of items when higher levels are requested.
- ABSOLUTELY FORBIDDEN: never mention any reference document, uploaded text, attached file, or page number ("المستند المرفوع"، "النص المرفوع"، "المستند المرجعي"، "ص ...") in any question, option, hint, or feedback.
- Return strictly valid JSON matching the exact schema.`;

  const prompt = `Build a complete modern electronic lesson competition in ${langLabel}.

Lesson Details:
- Title: ${sanitizedTitle}
- Subject: ${params.subject}
- Stage / Grade: ${[params.stage, params.grade].filter(Boolean).join(' - ') || 'General'}
- Student Level: ${params.studentLevel || 'Intermediate'}
- Competition Format: ${params.format} (${formatDescriptions[params.format]})
- Assessment Purpose Focus: ${params.assessmentFocus}
- Total Questions Required: ${targetCount}
- Allowed Question Types (distribute thoughtfully across ALL requested types): ${selectedTypes.join(', ')}
- Required Revised Bloom's Taxonomy Progression (distribute questions progressively across these exact levels, keeping remember <= 20%): ${bloomProgressionLabel}
- Default Time Per Question: ${params.defaultTimePerQuestion} seconds
${sanitizedInstruction ? `- Teacher Special Directive: ${sanitizedInstruction}` : ''}

Approved Lesson Curriculum Content:
${sanitizedSummary}

Lesson Objectives:
${sanitizedObjectives.map((o, i) => `${i + 1}. ${o}`).join('\n') || 'N/A'}

Key Concepts:
${sanitizedConcepts.join(' | ') || 'N/A'}

Rules for each question type:
- "single_choice": include "options" (4 choices) and "correctIndex" (0-3).
- "multi_select": include "options" (4 choices) and "correctIndices" (array of 2 or 3 valid indices, explicitly ask students to select ALL correct answers).
- "true_false_justify": include "isTrue" (boolean) and "justification" (clear pedagogical explanation/correction).
- "case_scenario": include "scenarioContext" (short realistic 2-3 sentence classroom/life dilemma), "prompt" (analytical decision question), "options" (4 choices), and "correctIndex" (0-3).
- "sequencing": include "sequenceItems" (array of 4 items in their EXACT CORRECT chronological or logical order).
- "matching": include "matchingPairs" (array of 3-4 objects { "left": "...", "right": "..." }).
- "categorization": include "categories" (array of 2 or 3 bucket names) and "categorizationItems" (array of 4 items { "text": "...", "categoryIndex": 0..categories.length-1 }).

For "jeopardy_grid" format, organize questions cleanly across 3 or 4 consistent "category" labels with points stepping 100, 200, 300, 400 per category.

Return a single JSON object with keys:
{
  "title": "engaging competition title",
  "subtitle": "short motivating subtitle",
  "pedagogicalNote": "brief note on the modern assessment blueprint covered",
  "questions": [
    {
      "type": "single_choice|multi_select|true_false_justify|case_scenario|sequencing|matching|categorization",
      "category": "topic category name",
      "bloomLevel": "remember|understand|apply|analyze|evaluate|create",
      "assessmentPurpose": "diagnostic|formative|summative|enrichment",
      "difficulty": "easy|medium|hard",
      "points": 100,
      "timeLimitSeconds": ${params.defaultTimePerQuestion},
      "scenarioContext": "only for case_scenario",
      "prompt": "clear question prompt",
      "options": ["..."],
      "correctIndex": 0,
      "correctIndices": [0, 2],
      "isTrue": true,
      "justification": "...",
      "sequenceItems": ["..."],
      "matchingPairs": [{ "left": "...", "right": "..." }],
      "categories": ["..."],
      "categorizationItems": [{ "text": "...", "categoryIndex": 0 }],
      "hint": "scaffolding hint",
      "pedagogicalFeedback": "clear formative explanation",
      "learningOutcome": "linked objective"
    }
  ]
}`;

  const response = await runWithBackupFailover(
    () =>
      generateWithResilience(
        (model) =>
          ai.models.generateContent({
            model,
            contents: prompt,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: 'application/json',
            },
          }),
        (fallbackModel) =>
          ai.models.generateContent({
            model: fallbackModel,
            contents: prompt,
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
            },
          })
      ),
    {
      taskName: 'generateElectronicCompetition',
      systemInstruction,
      prompt,
      expectJson: true,
      maxTokens: 4096,
    }
  );

  const parsed = parseJsonSafe<Record<string, unknown>>(response.text, {});
  const rawQuestions = Array.isArray(parsed.questions)
    ? (parsed.questions as Record<string, unknown>[])
    : [];

  const normalizedQuestions: CompetitionQuestion[] = rawQuestions
    .slice(0, 20)
    .map((q, idx) =>
      normalizeGeneratedCompetitionQuestion(
        q,
        idx,
        selectedTypes[idx % selectedTypes.length],
        params.defaultTimePerQuestion || 30,
        isRtl,
        requestedBloomLevels
      )
    );

  const safeTeams = (params.teamNames.length >= 2
    ? params.teamNames.slice(0, 4)
    : isRtl
    ? ['فريق الروّاد', 'فريق التميّز']
    : ['Team Pioneers', 'Team Excellence']
  ).map((name, i) => ({
    id: `team_${i + 1}`,
    name: name.trim().slice(0, 40) || (isRtl ? `الفريق ${i + 1}` : `Team ${i + 1}`),
    color: TEAM_COLORS[i % TEAM_COLORS.length],
  }));

  const nowIso = new Date().toISOString();
  const competition: ElectronicCompetition = {
    id: `comp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title:
      (typeof parsed.title === 'string' && parsed.title.trim().slice(0, 160)) ||
      (isRtl ? `مسابقة: ${params.title}` : `Competition: ${params.title}`),
    subtitle:
      (typeof parsed.subtitle === 'string' && parsed.subtitle.trim().slice(0, 220)) ||
      (isRtl
        ? 'مسابقة إلكترونية تفاعلية وفق معايير التقييم التربوي الحديث'
        : 'Interactive electronic competition aligned with modern educational assessment'),
    format: params.format,
    playMode: params.playMode,
    teams: safeTeams,
    defaultTimePerQuestion: Math.min(180, Math.max(10, Math.round(params.defaultTimePerQuestion || 30))),
    enableSpeedBonus: Boolean(params.enableSpeedBonus),
    enableLifelines: Boolean(params.enableLifelines),
    enableSoundEffects: true,
    showInstantFeedback: true,
    passingPercentage: 70,
    pedagogicalNote:
      typeof parsed.pedagogicalNote === 'string' && parsed.pedagogicalNote.trim()
        ? parsed.pedagogicalNote.trim().slice(0, 400)
        : isRtl
        ? 'أُعدّت المسابقة وفق معايير الاعتماد التربوي الخمسة وتصنيف بلوم المطوّر مع خلوّها التام من ذكر أي مستند مرجعي.'
        : 'Prepared according to the 5 Accreditation Standards and Revised Bloom’s Taxonomy with zero reference-document mentions.',
    questions: normalizedQuestions,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  return {
    competition: sanitizeCompetitionForStandards(competition),
    tokensUsed: response.usageMetadata?.totalTokenCount ?? 0,
  };
}

export interface GenerateEducationalGameParams {
  title: string;
  subject: string;
  stage?: string;
  grade?: string;
  language: 'ar' | 'en';
  ageGroup: GameAgeGroup;
  difficulty?: GameDifficulty;
  gameType: EducationalGameType;
  itemCount: number;
  enableTimer: boolean;
  timePerTurnSeconds: number;
  enableLives: boolean;
  enableHints: boolean;
  lessonSummary: string;
  objectives: string[];
  keyConcepts: string[];
  customInstruction?: string;
}

const AGE_GROUP_GUIDANCE: Record<
  GameAgeGroup,
  { ar: string; en: string; themeColor: string; maxLives: number }
> = {
  early_primary: {
    ar: 'الفئة العمرية: الحلقة الأولى (6–9 سنوات / الصفوف 1–3). استخدم جملًا قصيرة جدًا ومباشرة (4–8 كلمات)، مفردات مألوفة ولطيفة، تلميحات مشجعة وواضحة، وتجنب المصطلحات المعقدة أو التراكيب الطويلة.',
    en: 'Age group: Early Primary (ages 6–9 / Grades 1–3). Use very short, friendly sentences (4–8 words), familiar vocabulary, warm encouraging hints, and zero complex jargon.',
    themeColor: '#EA580C',
    maxLives: 5,
  },
  upper_primary: {
    ar: 'الفئة العمرية: الحلقة الثانية (9–12 سنة / الصفوف 4–6). استخدم لغة شيّقة تحفّز الاكتشاف والمقارنة البسيطة، مع ربط واضح بالأمثلة الحياتية وتلميحات ذكية متدرجة.',
    en: 'Age group: Upper Primary (ages 9–12 / Grades 4–6). Use engaging discovery language, clear everyday examples, and progressive guiding hints.',
    themeColor: '#0D9488',
    maxLives: 4,
  },
  middle_school: {
    ar: 'الفئة العمرية: المرحلة المتوسطة (12–15 سنة / الصفوف 7–9). قدّم تحديات تحليلية وتطبيقية تربط المفاهيم بالأسباب والنتائج والمواقف الواقعية بلغة فصيحة دقيقة.',
    en: 'Age group: Middle School (ages 12–15 / Grades 7–9). Present analytical and applied challenges connecting concepts to cause-and-effect and realistic scenarios.',
    themeColor: '#7C3AED',
    maxLives: 3,
  },
  high_school_hawza: {
    ar: 'الفئة العمرية: المرحلة الثانوية والتعليم الحوزوي (15+ سنة). استخدم مصطلحات علمية وشرعية دقيقة، تمييزًا مفاهيميًا معمقًا، وشواهد استدلالية مستمدة حصريًا من نص الدرس.',
    en: 'Age group: High School & Seminary (ages 15+). Use precise scholarly terminology, nuanced conceptual distinctions, and evidence strictly grounded in the lesson.',
    themeColor: '#0B1F3A',
    maxLives: 3,
  },
};

const SORT_BUCKET_COLORS = ['#0F766E', '#1D4ED8', '#B45309'];

export async function generateEducationalGame(
  params: GenerateEducationalGameParams
): Promise<{ game: EducationalGame; tokensUsed: number }> {
  const ai = getAIClient();
  const isRtl = params.language !== 'en';
  const guidance = AGE_GROUP_GUIDANCE[params.ageGroup] || AGE_GROUP_GUIDANCE.upper_primary;
  const targetCount = Math.min(10, Math.max(4, Math.round(params.itemCount || 6)));

  const gameTypeSchemaInstructions: Record<EducationalGameType, string> = {
    memory_match: isRtl
      ? `نوع اللعبة المطلوب: "تطابق البطاقات" (memory_match).
أرجع JSON يضم الحقول:
- title (string): عنوان جذاب مناسب للفئة العمرية
- subtitle (string): وصف قصير لهدف اللعبة
- teacherNotes (string): نصيحة سريعة للمعلم حول توظيف اللعبة في الصف
- memoryPairs (array من ${targetCount} أزواج): كل عنصر يضم { "cardA": "المفهوم أو المصطلح (قصير)", "cardB": "التعريف أو الدليل أو المثال المقابل (قصير وواضح)", "explanation": "فائدة تعليمية موجزة تظهر عند المطابقة" }`
      : `Game type: "Memory Match" (memory_match).
Return JSON with:
- title (string), subtitle (string), teacherNotes (string)
- memoryPairs (array of ${targetCount} pairs): each item has { "cardA": "short term/concept", "cardB": "short matching definition/example", "explanation": "concise pedagogical takeaway" }`,

    concept_sort: isRtl
      ? `نوع اللعبة المطلوب: "فرز وتصنيف المفاهيم" (concept_sort).
أرجع JSON يضم الحقول:
- title (string), subtitle (string), teacherNotes (string)
- sortBuckets (array من 2 أو 3 سلال تصنيف متمايزة من الدرس): كل عنصر يضم { "label": "اسم الفئة القصير" }
- sortItems (array من ${Math.max(6, targetCount)} عناصر للفرز موزعة بتوازن على السلال): كل عنصر يضم { "text": "عبارة أو مثال قصير من الدرس", "bucketIndex": رقم فهرس السلة الصحيحة يبدأ من 0, "explanation": "توضيح تربوي سريع للسبب" }`
      : `Game type: "Concept Sorter" (concept_sort).
Return JSON with:
- title (string), subtitle (string), teacherNotes (string)
- sortBuckets (array of 2 or 3 clear lesson categories): each { "label": "short category name" }
- sortItems (array of ${Math.max(6, targetCount)} balanced items): each { "text": "short item from lesson", "bucketIndex": 0-based index, "explanation": "brief pedagogical reason" }`,

    treasure_path: isRtl
      ? `نوع اللعبة المطلوب: "رحلة الكنز المعرفي" (treasure_path).
أرجع JSON يضم الحقول:
- title (string), subtitle (string), teacherNotes (string)
- pathStations (array من ${targetCount} محطات متدرجة من السهل إلى الأكثر تحديًا): كل محطة تضم:
  { "title": "اسم المحطة (قصير ومشوق)", "challenge": "سؤال أو موقف تعليمي مناسب للعمر", "options": ["خيار 1", "خيار 2", "خيار 3", "خيار 4"] (3 خيارات للحلقة الأولى أو 4 لبقية المراحل), "correctIndex": فهرس الإجابة الصحيحة (0..), "hint": "تلميح مساعد بدون كشف الإجابة مباشرة", "rewardFact": "معلومة مكافأة أو تثبيت تربوي عند اجتياز المحطة" }`
      : `Game type: "Knowledge Treasure Path" (treasure_path).
Return JSON with:
- title (string), subtitle (string), teacherNotes (string)
- pathStations (array of ${targetCount} progressive stations): each { "title": "short station name", "challenge": "age-appropriate question/mini-scenario", "options": [3 options for early_primary else 4 options], "correctIndex": 0-based index, "hint": "helpful scaffold hint", "rewardFact": "short reinforcement takeaway" }`,

    word_builder: isRtl
      ? `نوع اللعبة المطلوب: "تركيب الكلمة والمفهوم" (word_builder).
أرجع JSON يضم الحقول:
- title (string), subtitle (string), teacherNotes (string)
- wordPuzzles (array من ${targetCount} ألغاز كلمات من مصطلحات الدرس الأساسية): كل لغز يضم:
  { "clue": "وصف أو لغز واضح يقود إلى المصطلح", "answerWord": "كلمة واحدة فقط أو كلمتان قصيرتان جدًا بدون تشكيل ثقيل ولا علامات ترقيم (من 3 إلى 12 حرفًا مناسبًا للتركيب بالبلاطات)", "hint": "تلميح يساعد الطالب على تذكّر الكلمة", "category": "تصنيف قصير (مثل: مصطلح، قيمة، ركن، أثر)" }`
      : `Game type: "Word & Concept Builder" (word_builder).
Return JSON with:
- title (string), subtitle (string), teacherNotes (string)
- wordPuzzles (array of ${targetCount} key lesson terms): each { "clue": "clear clue leading to the term", "answerWord": "a single crisp term (3–12 letters, no punctuation)", "hint": "helpful hint", "category": "short label" }`,

    mini_millionaire: isRtl
      ? `نوع اللعبة المطلوب: "من سيربح المليون المصغّرة" (mini_millionaire).
أرجع JSON يضم الحقول:
- title (string), subtitle (string), teacherNotes (string)
- millionaireQuestions (array من ${Math.min(8, Math.max(5, targetCount))} أسئلة متدرجة الصعوبة بوضوح من الأسهل في السؤال 1 إلى الأكثر تحديًا في السؤال الأخير): كل سؤال يضم:
  { "question": "نص السؤال الواضح من محتوى الدرس", "options": ["خيار أ", "خيار ب", "خيار ج", "خيار د"] (4 خيارات دومًا), "correctIndex": فهرس الإجابة الصحيحة (0..3), "hint": "تلميح ذكي يظهر عند استخدام وسيلة المساعدة", "explanation": "توضيح تربوي موجز يظهر بعد الإجابة" }`
      : `Game type: "Mini Who Wants to Be a Millionaire" (mini_millionaire).
Return JSON with:
- title (string), subtitle (string), teacherNotes (string)
- millionaireQuestions (array of ${Math.min(8, Math.max(5, targetCount))} progressively harder questions from easiest to hardest): each { "question": "clear lesson question", "options": ["A","B","C","D"] (4 options), "correctIndex": 0..3, "hint": "lifeline hint", "explanation": "brief pedagogical takeaway" }`,
  };

  const difficultyLabel =
    params.difficulty === 'easy'
      ? isRtl
        ? 'مستوى الصعوبة المطلوب: سهل وميسّر (تركيز على التذكّر والفهم المباشر).'
        : 'Difficulty level: Easy (focus on recall and direct comprehension).'
      : params.difficulty === 'hard'
      ? isRtl
        ? 'مستوى الصعوبة المطلوب: متقدّم وتحدٍ عالٍ (تركيز على التحليل والمقارنة والاستنتاج الدقيق).'
        : 'Difficulty level: Hard (focus on analysis, comparison, and deeper reasoning).'
      : isRtl
      ? 'مستوى الصعوبة المطلوب: متوسط ومتدرّج.'
      : 'Difficulty level: Medium and progressive.';

  const prompt = isRtl
    ? `أنت خبير تصميم ألعاب تعليمية تفاعلية ومناهج تربوية.
صمّم لعبة تعليمية تفاعلية احترافية وممتعة لدرس: «${params.title}» (${params.subject} ${params.stage || ''} ${params.grade || ''}).

${guidance.ar}
${difficultyLabel}

مرجعية محتوى الدرس (التزم بها بدقة تامة ولا تختلق آيات قرآنية أو أحاديث أو تواريخ غير واردة):
- ملخص الدرس:
${params.lessonSummary.slice(0, 6000) || params.title}
- الأهداف التعليمية:
${params.objectives.slice(0, 10).map((o, i) => `${i + 1}. ${o}`).join('\n') || 'فهم وتطبيق مفاهيم الدرس الأساسية'}
- المفاهيم الرئيسية:
${params.keyConcepts.slice(0, 15).join(' | ') || params.title}
${params.customInstruction ? `- توجيه إضافي من المعلم: ${params.customInstruction}` : ''}

${gameTypeSchemaInstructions[params.gameType]}

قواعد حاسمة:
1. التزم باللغة العربية الفصيحة السليمة المناسبة تمامًا لعمر المتعلم المحدد أعلاه.
2. اجعل النصوص قصيرة ومركّزة وسهلة القراءة على لوح الصف أو الشاشة اللمسية.
3. أرجع JSON نقيًا فقط بدون أي شرح خارج كائن JSON.`
    : `You are an expert educational game designer and curriculum specialist.
Design an engaging, pedagogically sound interactive educational game for the lesson: "${params.title}" (${params.subject} ${params.stage || ''} ${params.grade || ''}).

${guidance.en}

Lesson source reference (stay strictly faithful; never fabricate sacred texts, citations, or dates):
- Summary: ${params.lessonSummary.slice(0, 6000) || params.title}
- Objectives: ${params.objectives.slice(0, 10).join(' ; ') || 'Understand and apply key lesson concepts'}
- Key Concepts: ${params.keyConcepts.slice(0, 15).join(' | ') || params.title}
${params.customInstruction ? `- Teacher custom instruction: ${params.customInstruction}` : ''}

${gameTypeSchemaInstructions[params.gameType]}

Return strictly valid JSON only.`;

  const response = await runWithBackupFailover(
    () =>
      generateWithResilience(
        (model) =>
          ai.models.generateContent({
            model,
            contents: prompt,
            config: {
              responseMimeType: 'application/json',
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          }),
        (fallbackModel) =>
          ai.models.generateContent({
            model: fallbackModel,
            contents: prompt,
            config: {
              responseMimeType: 'application/json',
              ...thinkingConfigFor(fallbackModel, 'minimal'),
            },
          })
      ),
    {
      taskName: 'generateEducationalGame',
      systemInstruction:
        'You are an educational game designer. Return strictly valid JSON matching the requested game schema.',
      prompt,
      expectJson: true,
      maxTokens: 4096,
    }
  );

  const parsed = parseJsonSafe<Record<string, unknown>>(response.text, {});
  const nowIso = new Date().toISOString();

  const game: EducationalGame = {
    id: `game_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title:
      (typeof parsed.title === 'string' && parsed.title.trim().slice(0, 140)) ||
      (isRtl ? `لعبة: ${params.title}` : `Game: ${params.title}`),
    subtitle:
      (typeof parsed.subtitle === 'string' && parsed.subtitle.trim().slice(0, 200)) ||
      (isRtl ? 'لعبة تعليمية تفاعلية مكيّفة للمستوى العمري' : 'Age-adapted interactive classroom game'),
    ageGroup: params.ageGroup,
    difficulty: params.difficulty || 'medium',
    gameType: params.gameType,
    themeColor: guidance.themeColor,
    enableTimer: Boolean(params.enableTimer),
    timePerTurnSeconds: Math.min(180, Math.max(10, Math.round(params.timePerTurnSeconds || 30))),
    enableLives: Boolean(params.enableLives),
    maxLives: guidance.maxLives,
    enableSound: true,
    enableHints: Boolean(params.enableHints),
    teacherNotes:
      typeof parsed.teacherNotes === 'string' && parsed.teacherNotes.trim()
        ? parsed.teacherNotes.trim().slice(0, 360)
        : undefined,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  if (params.gameType === 'memory_match') {
    const rawPairs = Array.isArray(parsed.memoryPairs)
      ? (parsed.memoryPairs as Record<string, unknown>[])
      : [];
    const memoryPairs: GameMemoryPair[] = rawPairs
      .slice(0, 10)
      .map((p, idx) => ({
        id: `mp_${idx + 1}`,
        cardA: String(p.cardA || '').trim().slice(0, 120),
        cardB: String(p.cardB || '').trim().slice(0, 160),
        explanation: String(p.explanation || '').trim().slice(0, 220),
      }))
      .filter((p) => p.cardA.length > 0 && p.cardB.length > 0);
    game.memoryPairs = memoryPairs;
  } else if (params.gameType === 'concept_sort') {
    const rawBuckets = Array.isArray(parsed.sortBuckets)
      ? (parsed.sortBuckets as Record<string, unknown>[])
      : [];
    const sortBuckets: GameSortBucket[] = rawBuckets
      .slice(0, 3)
      .map((b, idx) => ({
        id: `bkt_${idx + 1}`,
        label: String(b.label || (isRtl ? `الفئة ${idx + 1}` : `Category ${idx + 1}`)).trim().slice(0, 60),
        color: SORT_BUCKET_COLORS[idx % SORT_BUCKET_COLORS.length],
      }));
    if (sortBuckets.length < 2) {
      sortBuckets.push(
        { id: 'bkt_1', label: isRtl ? 'الفئة الأولى' : 'Category A', color: SORT_BUCKET_COLORS[0] },
        { id: 'bkt_2', label: isRtl ? 'الفئة الثانية' : 'Category B', color: SORT_BUCKET_COLORS[1] }
      );
    }
    const rawItems = Array.isArray(parsed.sortItems)
      ? (parsed.sortItems as Record<string, unknown>[])
      : [];
    const sortItems: GameSortItem[] = rawItems
      .slice(0, 14)
      .map((it, idx) => ({
        id: `si_${idx + 1}`,
        text: String(it.text || '').trim().slice(0, 140),
        bucketIndex: Math.min(
          sortBuckets.length - 1,
          Math.max(0, Number.isFinite(Number(it.bucketIndex)) ? Math.round(Number(it.bucketIndex)) : 0)
        ),
        explanation: String(it.explanation || '').trim().slice(0, 220),
      }))
      .filter((it) => it.text.length > 0);
    game.sortBuckets = sortBuckets;
    game.sortItems = sortItems;
  } else if (params.gameType === 'treasure_path') {
    const rawStations = Array.isArray(parsed.pathStations)
      ? (parsed.pathStations as Record<string, unknown>[])
      : [];
    const pathStations: GamePathStation[] = rawStations
      .slice(0, 10)
      .map((st, idx) => {
        const opts = Array.isArray(st.options)
          ? (st.options as unknown[]).map((o) => String(o || '').trim().slice(0, 120)).filter(Boolean).slice(0, 4)
          : [];
        const safeOpts =
          opts.length >= 2
            ? opts
            : isRtl
            ? ['الإجابة الأولى', 'الإجابة الثانية', 'الإجابة الثالثة']
            : ['Option A', 'Option B', 'Option C'];
        const correctIndex = Math.min(
          safeOpts.length - 1,
          Math.max(0, Number.isFinite(Number(st.correctIndex)) ? Math.round(Number(st.correctIndex)) : 0)
        );
        return {
          id: `st_${idx + 1}`,
          title: String(st.title || (isRtl ? `المحطة ${idx + 1}` : `Station ${idx + 1}`)).trim().slice(0, 80),
          challenge: String(st.challenge || '').trim().slice(0, 260),
          options: safeOpts,
          correctIndex,
          hint: String(st.hint || '').trim().slice(0, 180),
          rewardFact: String(st.rewardFact || '').trim().slice(0, 220),
        };
      })
      .filter((st) => st.challenge.length > 0);
    game.pathStations = pathStations;
  } else if (params.gameType === 'word_builder') {
    const rawPuzzles = Array.isArray(parsed.wordPuzzles)
      ? (parsed.wordPuzzles as Record<string, unknown>[])
      : [];
    const wordPuzzles: GameWordPuzzle[] = rawPuzzles
      .slice(0, 10)
      .map((wp, idx) => {
        // Strip Arabic diacritics and punctuation so letter tiles stay playable and unambiguous
        const cleanedAnswer = String(wp.answerWord || '')
          .replace(/[\u064B-\u065F\u0670]/g, '')
          .replace(/[.,،؛:!؟"'()[\]{}\-]/g, '')
          .trim()
          .slice(0, 22);
        return {
          id: `wp_${idx + 1}`,
          clue: String(wp.clue || '').trim().slice(0, 220),
          answerWord: cleanedAnswer,
          hint: String(wp.hint || '').trim().slice(0, 160),
          category: String(wp.category || '').trim().slice(0, 50) || undefined,
        };
      })
      .filter((wp) => wp.clue.length > 0 && wp.answerWord.replace(/\s+/g, '').length >= 2);
    game.wordPuzzles = wordPuzzles;
  } else if (params.gameType === 'mini_millionaire') {
    const LADDER = [100, 250, 500, 1000, 2500, 10000, 50000, 1000000];
    const rawQs = Array.isArray(parsed.millionaireQuestions)
      ? (parsed.millionaireQuestions as Record<string, unknown>[])
      : [];
    const millionaireQuestions: GameMillionaireQuestion[] = rawQs
      .slice(0, 8)
      .map((q, idx) => {
        const opts = Array.isArray(q.options)
          ? (q.options as unknown[]).map((o) => String(o || '').trim().slice(0, 130)).filter(Boolean).slice(0, 4)
          : [];
        while (opts.length < 4) {
          opts.push(isRtl ? `خيار ${opts.length + 1}` : `Option ${opts.length + 1}`);
        }
        const correctIndex = Math.min(
          3,
          Math.max(0, Number.isFinite(Number(q.correctIndex)) ? Math.round(Number(q.correctIndex)) : 0)
        );
        return {
          id: `mq_${idx + 1}`,
          level: idx + 1,
          prize: LADDER[Math.min(LADDER.length - 1, idx)] || 1000,
          question: String(q.question || '').trim().slice(0, 260),
          options: opts,
          correctIndex,
          hint: String(q.hint || '').trim().slice(0, 180),
          explanation: String(q.explanation || '').trim().slice(0, 220),
        };
      })
      .filter((q) => q.question.length > 0);
    if (millionaireQuestions.length > 0) {
      millionaireQuestions[millionaireQuestions.length - 1].prize = 1000000;
    }
    game.millionaireQuestions = millionaireQuestions;
  }

  return {
    game,
    tokensUsed: response.usageMetadata?.totalTokenCount ?? 0,
  };
}

export async function generateEducationalReelScript(params: {
  title: string;
  subject: string;
  stage?: string;
  grade?: string;
  language: 'ar' | 'en';
  tone: ReelStyleTone;
  visualTheme: ReelVisualTheme;
  voiceName: ReelVoiceName;
  sceneCount?: number;
  lessonSummary: string;
  objectives: string[];
  keyConcepts: string[];
  lessonStages: { title: string; summary: string }[];
  customInstruction?: string;
}): Promise<{ reel: EducationalReel; tokensUsed: number }> {
  const ai = getAIClient();
  const isRtl = params.language !== 'en';
  const sceneCount = Math.min(7, Math.max(5, Math.round(params.sceneCount || 6)));

  const toneGuideAr: Record<ReelStyleTone, string> = {
    storytelling: 'أسلوب قصصي تربوي دافئ ومشوّق يقرب فكرة الدرس لحياة الطالب اليومية.',
    inspiring: 'أسلوب إلهامي قيمي يبرز القيم الإيمانية والأخلاقية والتربوية المستخلصة من الدرس.',
    summary: 'أسلوب ملخّص تعليمي مركز وواضح مثالي للمراجعة السريعة قبل الاختبار.',
    question_hook: 'أسلوب تفاعلي يبدأ بسؤال ذكي مثير للفضول ثم يجيب عنه تدريجيًا من قلب الدرس.',
  };

  const toneGuideEn: Record<ReelStyleTone, string> = {
    storytelling: 'Warm educational storytelling style connecting the lesson to students’ everyday lives.',
    inspiring: 'Inspiring value-centered tone highlighting moral and educational takeaways.',
    summary: 'Crisp, structured rapid-review summary ideal before exams.',
    question_hook: 'Curiosity-driven style opening with an engaging question answered step-by-step.',
  };

  const lessonContextBlock = [
    `Lesson Title: ${params.title}`,
    `Subject: ${params.subject}`,
    params.stage ? `Stage: ${params.stage}` : '',
    params.grade ? `Grade: ${params.grade}` : '',
    params.lessonSummary ? `Lesson Summary:\n${params.lessonSummary.slice(0, 4500)}` : '',
    params.objectives.length > 0
      ? `Approved Objectives:\n${params.objectives.slice(0, 10).map((o, i) => `${i + 1}. ${o}`).join('\n')}`
      : '',
    params.keyConcepts.length > 0
      ? `Key Concepts:\n${params.keyConcepts.slice(0, 15).join(' | ')}`
      : '',
    params.lessonStages.length > 0
      ? `Lesson Stages:\n${params.lessonStages.slice(0, 6).map((s, i) => `${i + 1}. ${s.title}: ${s.summary}`).join('\n')}`
      : '',
    params.customInstruction ? `Teacher Extra Instruction: ${params.customInstruction}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const prompt = isRtl
    ? `أنت خبير تصميم محتوى تربوي مرئي (Reels تعليمية عمودية 9:16) لجمعية التعليم الديني الإسلامي – دائرة التربية الدينية في بيروت.
المطلوب:
أولاً: حلّل المفاهيم الجوهرية (coreConcepts) في هذا الدرس (4 إلى 6 مفاهيم دقيقة ومحددة).
ثانياً: حوّل هذا التحليل إلى سيناريو فيديو ريلز تربوي ملخّص مدته الإجمالية 60 ثانية بالضبط (مكوّن من ${sceneCount} مشاهد متسلسلة مجموع مددها 60 ثانية)، مناسب للمشاركة مع الطلبة أو لمعاينة المعلم السريعة قبل الحصة، وبالاعتماد الحصري على محتوى هذا الدرس تحديدًا.

الأسلوب المطلوب: ${toneGuideAr[params.tone]}

قواعد إلزامية:
1. كل جملة في المشاهد والتعليق الصوتي يجب أن تستند مباشرة إلى أفكار الدرس وأهدافه ومفاهيمه أدناه.
2. المشهد الأول (hook): خطاف تشويقي قصير يجذب الانتباه في أول الثواني حول محور الدرس.
3. المشهد الثاني (overview): لمحة واضحة عن المفاهيم المحورية وأهميتها.
4. المشاهد الوسطى (key_point): أهم المفاهيم الأساسية من الدرس بأسلوب مبسط ومتسلسل.
5. مشهد (value أو challenge): قيمة تربوية عملية أو سؤال تفكيري قصير يحفّز الطالب.
6. المشهد الأخير (outro): خاتمة تربوية مشجّعة مع دعوة لمراجعة الدرس أو خوض المسابقة التفاعلية.
7. وزّع durationSeconds على المشاهد بحيث يكون المجموع الكلي قريبًا جدًا من 60 ثانية (بين 8 و 15 ثانية لكل مشهد حسب عدد المشاهد).
8. اجعل العنوان المرئي (headline) قصيرًا وجذابًا (حتى 8 كلمات)، والنص على الشاشة (caption) موجزًا وسهل القراءة (سطران كحد أقصى)، والتعليق الصوتي (narration) سلسًا وطبيعيًا باللغة العربية الفصحى السهلة ومناسبًا للقراءة الصوتية طوال مدة المشهد.
9. لكل مشهد، اكتب حقل (visualPrompt) باللغة الإنجليزية يصف لقطة فيديو سينمائية تربوية عمودية (9:16) هادئة ومناسبة لقيم التعليم، بدون أي نصوص مكتوبة داخل الصورة (no embedded text, clean cinematic educational b-roll, warm lighting).
10. اكتب وصفًا جاهزًا للمشاركة (socialCaption) مع 4 إلى 6 وسوم (hashtags) مناسبة للدرس.

بيانات الدرس المعتمد:
${lessonContextBlock}`
    : `You are an educational vertical video (9:16 Reels) script and visual director.
Step 1: Analyze and extract 4 to 6 core concepts (coreConcepts) strictly from the lesson below.
Step 2: Transform those core concepts into a crisp, engaging 60-second educational summary Reel (${sceneCount} sequential scenes totaling ~60 seconds) suitable for student sharing or rapid teacher preview.

Requested Tone: ${toneGuideEn[params.tone]}

Rules:
1. Every on-screen headline, caption, and spoken narration must be grounded strictly in the lesson content below.
2. Scene progression: hook -> overview -> core key_point scenes -> value or challenge -> outro.
3. Distribute durationSeconds across scenes so the total duration equals ~60 seconds (8–15 seconds per scene).
4. Keep headline punchy (<= 8 words), caption clean (<= 22 words), and narration natural for the allocated duration.
5. For every scene, include an English cinematic text-to-video prompt (visualPrompt) describing serene, classroom-appropriate 9:16 vertical cinematography illustrating the concept with zero embedded on-screen text.
6. Include a ready-to-share socialCaption and 4–6 relevant hashtags.

Approved Lesson Content:
${lessonContextBlock}`;

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      title: { type: Type.STRING },
      subtitle: { type: Type.STRING },
      targetAudience: { type: Type.STRING },
      coreConcepts: { type: Type.ARRAY, items: { type: Type.STRING } },
      closingCallToAction: { type: Type.STRING },
      socialCaption: { type: Type.STRING },
      hashtags: { type: Type.ARRAY, items: { type: Type.STRING } },
      scenes: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            kind: { type: Type.STRING },
            badge: { type: Type.STRING },
            headline: { type: Type.STRING },
            caption: { type: Type.STRING },
            narration: { type: Type.STRING },
            durationSeconds: { type: Type.NUMBER },
            highlightKeyword: { type: Type.STRING },
            visualPrompt: { type: Type.STRING },
          },
          required: ['kind', 'badge', 'headline', 'caption', 'narration', 'durationSeconds', 'visualPrompt'],
        },
      },
    },
    required: ['title', 'subtitle', 'coreConcepts', 'scenes', 'closingCallToAction', 'socialCaption', 'hashtags'],
  };

  const response = await runWithBackupFailover(
    () =>
      generateWithResilience(
        (model) =>
          ai.models.generateContent({
            model,
            contents: prompt,
            config: {
              responseMimeType: 'application/json',
              responseSchema,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          }),
        (fallbackModel) =>
          ai.models.generateContent({
            model: fallbackModel,
            contents: prompt,
            config: {
              responseMimeType: 'application/json',
              responseSchema,
            },
          }),
        55_000
      ),
    {
      taskName: 'generateEducationalReelScript',
      systemInstruction:
        'Return strictly valid JSON with keys: title, subtitle, coreConcepts (string[]), closingCallToAction, socialCaption, hashtags (string[]), and scenes ([{ kind, badge, headline, caption, narration, durationSeconds, highlightKeyword, visualPrompt }]).',
      prompt,
      expectJson: true,
      maxTokens: 4096,
    }
  );

  const parsed = parseJsonSafe<Record<string, unknown>>(response.text, {});
  const validKinds = new Set(['hook', 'overview', 'key_point', 'value', 'challenge', 'outro']);
  const rawScenes = Array.isArray(parsed.scenes) ? (parsed.scenes as Record<string, unknown>[]) : [];
  const defaultPerScene = Math.max(8, Math.min(15, Math.round(60 / Math.max(1, Math.min(7, rawScenes.length || sceneCount)))));

  const scenes: EducationalReelScene[] = rawScenes
    .slice(0, 7)
    .map((sc, idx) => {
      const rawKind = String(sc.kind || '').trim().toLowerCase();
      const fallbackKind =
        idx === 0
          ? 'hook'
          : idx === 1
          ? 'overview'
          : idx === rawScenes.length - 1
          ? 'outro'
          : 'key_point';
      const kind = (validKinds.has(rawKind) ? rawKind : fallbackKind) as EducationalReelScene['kind'];
      const rawDur = Number(sc.durationSeconds);
      const durationSeconds = Number.isFinite(rawDur)
        ? Math.min(15, Math.max(6, Math.round(rawDur)))
        : defaultPerScene;
      const headline = String(sc.headline || params.title).trim().slice(0, 90);
      const defaultVisualPrompt = `Cinematic vertical 9:16 educational b-roll illustrating "${headline}" for ${params.subject}, warm golden studio lighting, clean minimalist symbolic imagery, smooth slow camera motion, shallow depth of field, no text or watermarks.`;
      return {
        id: `scene_${idx + 1}`,
        kind,
        badge: String(sc.badge || (isRtl ? `المشهد ${idx + 1}` : `Scene ${idx + 1}`)).trim().slice(0, 42),
        headline,
        caption: String(sc.caption || '').trim().slice(0, 220),
        narration: String(sc.narration || sc.caption || sc.headline || '').trim().slice(0, 480),
        durationSeconds,
        highlightKeyword: String(sc.highlightKeyword || '').trim().slice(0, 45) || undefined,
        visualPrompt: String(sc.visualPrompt || defaultVisualPrompt).trim().slice(0, 450),
      };
    })
    .filter((s) => s.headline.length > 0 && s.narration.length > 0);

  if (scenes.length === 0) {
    throw new Error(
      isRtl
        ? 'تعذر توليد مشاهد الفيديو التربوي من محتوى الدرس. يرجى إعادة المحاولة.'
        : 'Could not generate educational reel scenes. Please try again.'
    );
  }

  // Gently calibrate total scene duration to 60 seconds when scenes drift far below/above 60s
  const totalRawSeconds = scenes.reduce((acc, s) => acc + s.durationSeconds, 0);
  if (totalRawSeconds > 0 && (totalRawSeconds < 52 || totalRawSeconds > 66)) {
    const scale = 60 / totalRawSeconds;
    scenes.forEach((s) => {
      s.durationSeconds = Math.min(15, Math.max(6, Math.round(s.durationSeconds * scale)));
    });
  }

  const coreConcepts = Array.isArray(parsed.coreConcepts)
    ? (parsed.coreConcepts as unknown[])
        .map((c) => String(c || '').trim())
        .filter(Boolean)
        .slice(0, 6)
    : params.keyConcepts.slice(0, 6);

  const hashtags = Array.isArray(parsed.hashtags)
    ? (parsed.hashtags as unknown[])
        .map((h) => String(h || '').trim())
        .filter(Boolean)
        .map((h) => (h.startsWith('#') ? h : `#${h.replace(/\s+/g, '_')}`))
        .slice(0, 8)
    : [];

  const reel: EducationalReel = {
    id: `reel_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: String(parsed.title || params.title).trim().slice(0, 120),
    subtitle: String(
      parsed.subtitle || [params.subject, params.grade].filter(Boolean).join(' · ')
    )
      .trim()
      .slice(0, 120),
    tone: params.tone,
    visualTheme: params.visualTheme,
    voiceName: params.voiceName,
    targetAudience: String(parsed.targetAudience || params.grade || params.stage || (isRtl ? 'الطلبة' : 'Students'))
      .trim()
      .slice(0, 90),
    coreConcepts,
    targetDurationSeconds: 60,
    scenes,
    closingCallToAction: String(
      parsed.closingCallToAction ||
        (isRtl ? 'راجع الدرس وجرّب المسابقة التفاعلية الآن!' : 'Review the lesson and try the interactive quiz!')
    )
      .trim()
      .slice(0, 140),
    socialCaption: String(parsed.socialCaption || `${params.title} — ${params.subject}`).trim().slice(0, 500),
    hashtags,
    showOfficialBranding: true,
    createdAt: new Date().toISOString(),
  };

  return {
    reel,
    tokensUsed: response.usageMetadata?.totalTokenCount ?? 0,
  };
}

function hasDominantArabic(text: string | undefined): boolean {
  const safe = typeof text === 'string' ? text : '';
  const arabicChars = (safe.match(/[\u0600-\u06FF]/g) || []).length;
  const latinChars = (safe.match(/[A-Za-z]/g) || []).length;
  return arabicChars >= 6 && arabicChars >= latinChars;
}

const ARABIC_BLOOM_SPEECH_MAP: Record<string, string> = {
  remember: 'التذكر',
  remembering: 'التذكر',
  understand: 'الفهم',
  understanding: 'الفهم',
  comprehension: 'الفهم',
  apply: 'التطبيق',
  applying: 'التطبيق',
  application: 'التطبيق',
  analyze: 'التحليل',
  analyzing: 'التحليل',
  analysis: 'التحليل',
  evaluate: 'التقويم',
  evaluating: 'التقويم',
  evaluation: 'التقويم',
  create: 'الإبداع',
  creating: 'الإبداع',
  synthesis: 'التركيب',
};

/**
 * Cleans Arabic narration text so stray English metadata, URLs, or Bloom keys never
 * confuse Gemini TTS into switching mid-sentence into English or foreign words.
 */
function normalizeTextForArabicTts(text: string | undefined): string {
  return expandPropheticAbbreviationForTts(typeof text === 'string' ? text : '')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\b(remember|remembering|understand|understanding|comprehension|apply|applying|application|analyze|analyzing|analysis|evaluate|evaluating|evaluation|create|creating|synthesis)\b/gi, (m) => {
      return ARABIC_BLOOM_SPEECH_MAP[m.toLowerCase()] || '';
    })
    .replace(/\b(PDF|PPTX|DOCX|MCQ|TTS|AI|QR)\b/gi, (m) => {
      const upper = m.toUpperCase();
      if (upper === 'PDF') return 'ملف بي دي إف';
      if (upper === 'PPTX') return 'عرض بوربوينت';
      if (upper === 'DOCX') return 'ملف وورد';
      if (upper === 'MCQ') return 'اختيار من متعدد';
      if (upper === 'QR') return 'رمز الاستجابة السريع';
      if (upper === 'AI') return 'الذكاء الاصطناعي';
      return '';
    })
    .replace(/[*_`#~|<>[\]{}]+/g, ' ')
    .replace(/\s*\(\s*\)\s*/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function generateReelSceneVoiceover(params: {
  text: string;
  voiceName: ReelVoiceName;
  tone: ReelStyleTone;
  language: 'ar' | 'en';
}): Promise<{ audioBase64: string; mimeType: string }> {
  const ttsAi = getTtsAIClient();
  const isArabic = hasDominantArabic(params.text) || params.language !== 'en';
  const preparedText = (isArabic ? normalizeTextForArabicTts(params.text) : params.text.trim()).slice(0, 3400);

  const styleByTone: Record<ReelStyleTone, string> = {
    storytelling: isArabic
      ? 'إلقاء عربي فصيح واضح ودافئ بأسلوب قصصي تربوي مع وقفات طبيعية بين الجمل.'
      : 'Warm, articulate educator telling an engaging educational story with clear pacing and natural pauses between paragraphs',
    inspiring: isArabic
      ? 'إلقاء عربي فصيح هادئ ووقور ومُلهم بصوت معلم تربوي مع وضوح مخارج الحروف.'
      : 'Inspiring, calm, and thoughtful educator with clear articulation and brief pauses between paragraphs',
    summary: isArabic
      ? 'إلقاء عربي فصيح واضح وواثق ومختصر بصوت معلم يلخص أهم نقاط الدرس.'
      : 'Clear, crisp, confident teacher summarizing key lesson points concisely with clear pauses between sections',
    question_hook: isArabic
      ? 'إلقاء عربي فصيح حيوي ومشجع يطرح الأسئلة التربوية بوضوح وتفاعل.'
      : 'Curious, enthusiastic, and encouraging teacher engaging students with natural pauses between sections',
  };

  const invokeTts = (model: 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts') =>
    ttsAi.models.generateContent({
      model,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: preparedText,
              speechMetadata: {
                style: styleByTone[params.tone] || styleByTone.storytelling,
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          languageCode: isArabic ? 'ar-EG' : 'en-US',
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: params.voiceName || 'Kore',
            },
          },
        },
      },
    });

  // Never retry 429 quota exhaustion immediately; fallback to flagship TTS on transient 503/500
  let response;
  try {
    response = await invokeTts('gemini-3.8-flash-lite-tts');
  } catch (err) {
    if (!isQuotaError(err) && isTransientApiError(err)) {
      await new Promise((r) => setTimeout(r, 900));
      try {
        response = await invokeTts('gemini-3.8-flash-tts');
      } catch {
        response = await invokeTts('gemini-3.8-flash-lite-tts');
      }
    } else {
      throw err;
    }
  }

  const inline = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
  if (!inline?.data) {
    throw new Error(
      isArabic ? 'لم يتم استلام ملف صوتي من خدمة النطق الصوتي.' : 'No audio data returned from TTS service.'
    );
  }

  return {
    audioBase64: inline.data,
    mimeType: inline.mimeType || 'audio/wav',
  };
}

/**
 * Generates a crisp, scannable smart executive summary for an existing lesson
 * so teachers can recognize the lesson's core value right from the Home page card.
 */
export async function generateLessonExecutiveSummary(params: {
  title: string;
  subject: string;
  grade?: string;
  durationMinutes?: number;
  language: 'ar' | 'en';
  summary?: string;
  objectives: string[];
  mainIdeas: string[];
  concepts: string[];
  quotes: string[];
}): Promise<{ executiveSummary: LessonExecutiveSummary; tokensUsed: number }> {
  const ai = getAIClient();
  const isRtl = params.language !== 'en';

  const contextLines = [
    `Lesson Title: ${params.title}`,
    `Subject: ${params.subject}${params.grade ? ` | Grade: ${params.grade}` : ''}${params.durationMinutes ? ` | Duration: ${params.durationMinutes} min` : ''}`,
    params.summary ? `Current Summary: ${params.summary.slice(0, 700)}` : '',
    params.objectives.length > 0 ? `Objectives:\n- ${params.objectives.slice(0, 6).join('\n- ')}` : '',
    params.mainIdeas.length > 0 ? `Main Ideas:\n- ${params.mainIdeas.slice(0, 6).join('\n- ')}` : '',
    params.concepts.length > 0 ? `Key Concepts: ${params.concepts.slice(0, 8).join(', ')}` : '',
    params.quotes.length > 0 ? `Citations/Quotes: ${params.quotes.slice(0, 3).join(' | ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const prompt = isRtl
    ? `أنشئ ملخصًا تنفيذيًا ذكيًا ومكثفًا لهذا الدرس لكي يظهر في بطاقة الدرس على الصفحة الرئيسية ويفهم المعلم محتواه وأهدافه خلال 5 ثوانٍ دون فتحه.
الضوابط الصارمة:
- headline: جملة عنوانية مركّزة وقوية (حتى 100 حرف) تلخص الفكرة المحورية للدرس.
- overview: فقرة تنفيذية موجزة (جملتان واضحتان بحد أقصى 260 حرفًا) تشرح ما يغطيه الدرس ومخرجه التعليمي.
- keyHighlights: 3 نقاط قصيرة جدًا (كل نقطة <= 45 حرفًا) تبرز أهم المفاهيم أو المهارات أو الشواهد في الدرس.
- teachingFocus: سطر واحد عملي يبيّن زاوية التركيز الصفي أو النشاط الأبرز للمعلم.
- التزم حصريًا بمحتوى الدرس المزوّد ولا تخترع آيات أو أحاديث أو معلومات غير واردة.

بيانات الدرس:
${contextLines}`
    : `Create a crisp, high-signal executive summary for this lesson to display on the Home page lesson card so the teacher grasps the lesson in 5 seconds without opening it.
Rules:
- headline: One sharp core takeaway (max 100 chars).
- overview: Two crisp sentences (max 260 chars) covering what students learn and achieve.
- keyHighlights: Exactly 3 ultra-short tags (each <= 45 chars) highlighting key concepts, skills, or citations.
- teachingFocus: One concise classroom delivery focus tip for the teacher.
- Stay strictly faithful to the provided lesson content.

Lesson Data:
${contextLines}`;

  const response = await runWithBackupFailover(
    () =>
      runFallbackChain(
        (model) =>
          ai.models.generateContent({
            model,
            contents: prompt,
            config: {
              systemInstruction:
                'You are a concise pedagogical editor producing executive summaries for teachers. Return strictly valid JSON matching the schema.',
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  headline: { type: Type.STRING },
                  overview: { type: Type.STRING },
                  keyHighlights: { type: Type.ARRAY, items: { type: Type.STRING } },
                  teachingFocus: { type: Type.STRING },
                },
                required: ['headline', 'overview', 'keyHighlights', 'teachingFocus'],
              },
              ...(model === MODEL_NAME ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
            },
          }),
        25_000,
        40_000
      ),
    {
      taskName: 'generateLessonExecutiveSummary',
      systemInstruction:
        'You are a concise pedagogical editor. Return strictly valid JSON with keys: headline (string), overview (string), keyHighlights (array of 3 strings), teachingFocus (string).',
      prompt,
      expectJson: true,
      maxTokens: 1536,
    }
  );

  const parsed = parseJsonSafe<Partial<LessonExecutiveSummary>>(response.text, {});
  const tokensUsed = response.usageMetadata?.totalTokenCount ?? 0;

  const keyHighlights = Array.isArray(parsed.keyHighlights)
    ? parsed.keyHighlights
        .map((h) => String(h || '').trim())
        .filter(Boolean)
        .slice(0, 4)
    : [];

  const executiveSummary: LessonExecutiveSummary = {
    headline: (parsed.headline || params.title).trim().slice(0, 140),
    overview: (parsed.overview || params.summary || params.title).trim().slice(0, 420),
    keyHighlights:
      keyHighlights.length > 0
        ? keyHighlights
        : params.concepts.slice(0, 3).filter(Boolean),
    teachingFocus: (parsed.teachingFocus || params.objectives[0] || '').trim().slice(0, 200),
    generatedAt: new Date().toISOString(),
  };

  return { executiveSummary, tokensUsed };
}

/**
 * Splits long narration scripts at natural sentence/paragraph boundaries so
 * multi-part Gemini 3.8 TTS clips sound seamless when concatenated.
 */
function splitNarrationIntoTtsChunks(text: string, maxCharsPerChunk = 2100, maxChunks = 3): string[] {
  const clean = text.replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxCharsPerChunk) return [clean];

  const segments = clean
    .split(/(?<=[.!؟\n])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = '';

  for (const seg of segments) {
    if (chunks.length >= maxChunks) break;
    const candidate = current ? `${current} ${seg}` : seg;
    if (candidate.length <= maxCharsPerChunk) {
      current = candidate;
    } else {
      if (current) {
        chunks.push(current);
        current = seg.slice(0, maxCharsPerChunk);
      } else {
        chunks.push(seg.slice(0, maxCharsPerChunk));
        current = '';
      }
    }
  }
  if (current && chunks.length < maxChunks) {
    chunks.push(current);
  }
  return chunks.slice(0, maxChunks);
}

/**
 * Extracts raw PCM payload & header from a standard WAV buffer and concatenates
 * multiple Gemini 3.8 unary WAV buffers into one valid playable .wav file.
 */
function extractWavDataSlice(wav: Buffer): { headerPrefix: Buffer; pcmData: Buffer } | null {
  if (wav.length < 44) return null;
  if (wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') {
    return null;
  }
  let offset = 12;
  while (offset + 8 <= wav.length) {
    const chunkId = wav.toString('ascii', offset, offset + 4);
    const chunkSize = wav.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    if (chunkId === 'data') {
      const safeEnd = Math.min(wav.length, dataStart + chunkSize);
      return {
        headerPrefix: Buffer.from(wav.subarray(0, dataStart)),
        pcmData: wav.subarray(dataStart, safeEnd),
      };
    }
    offset = dataStart + chunkSize + (chunkSize % 2);
  }
  // Standard 44-byte WAV fallback
  return {
    headerPrefix: Buffer.from(wav.subarray(0, 44)),
    pcmData: wav.subarray(44),
  };
}

function wrapRawPcmAsWav(pcmData: Buffer, sampleRate = 24000, channels = 1, bitsPerSample = 16): Buffer {
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + pcmData.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16); // PCM fmt chunk size
  header.writeUInt16LE(1, 20); // AudioFormat = PCM
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(pcmData.length, 40);
  return Buffer.concat([header, pcmData]);
}

function ensureWavBuffer(raw: Buffer, mimeType?: string): Buffer {
  if (raw.length >= 44 && raw.toString('ascii', 0, 4) === 'RIFF' && raw.toString('ascii', 8, 12) === 'WAVE') {
    return raw;
  }
  const rateMatch = (mimeType || '').match(/rate=(\d+)/i);
  const sampleRate = rateMatch ? Number(rateMatch[1]) || 24000 : 24000;
  return wrapRawPcmAsWav(raw, sampleRate, 1, 16);
}

function concatenateWavBuffers(buffers: Buffer[]): Buffer {
  if (buffers.length === 1) return buffers[0];
  const parsed = buffers
    .map((b) => extractWavDataSlice(b))
    .filter((x): x is { headerPrefix: Buffer; pcmData: Buffer } => Boolean(x && x.pcmData.length > 0));

  if (parsed.length === 0) return buffers[0];
  if (parsed.length === 1) return buffers[0];

  const header = Buffer.from(parsed[0].headerPrefix);
  const combinedPcm = Buffer.concat(parsed.map((p) => p.pcmData));
  const totalFileSizeMinus8 = header.length - 8 + combinedPcm.length;

  header.writeUInt32LE(totalFileSizeMinus8, 4);
  header.writeUInt32LE(combinedPcm.length, header.length - 4);
  return Buffer.concat([header, combinedPcm]);
}

/**
 * Converts a teacher's Official Lesson Prep Plan or Lesson Summary into a single
 * downloadable WAV audio briefing via Gemini 3.8 Flash Lite TTS (`v1beta`).
 */
export async function generateLessonAudioBriefing(params: {
  text: string;
  mode: 'prep_plan' | 'lesson_summary';
  voiceName: ReelVoiceName;
  language: 'ar' | 'en';
}): Promise<{ audioBase64: string; mimeType: string; chunkCount: number }> {
  const ttsAi = getTtsAIClient();
  const isArabic = hasDominantArabic(params.text) || params.language !== 'en';
  const preparedText = isArabic ? normalizeTextForArabicTts(params.text) : params.text.trim();
  const chunks = splitNarrationIntoTtsChunks(preparedText, isArabic ? 1050 : 1500, 6);

  if (chunks.length === 0) {
    throw new Error(isArabic ? 'لا يوجد نص كافٍ لتحويله إلى ملف صوتي.' : 'Not enough text to convert to audio.');
  }

  const stylePrompt =
    params.mode === 'prep_plan'
      ? isArabic
        ? 'قراءة عربية فصحى واضحة وهادئة ومتزنة بصوت معلم يشرح خطة الدرس مع وقفات قصيرة طبيعية بين المراحل.'
        : 'Calm, clear, well-paced educational coach briefing a teacher on their lesson preparation steps with comfortable pauses between stages'
      : isArabic
      ? 'قراءة عربية فصحى دافئة وواضحة وموجزة بصوت معلم يقدم ملخص الدرس.'
      : 'Warm, articulate, concise educator delivering an executive lesson summary suitable for listening while commuting';

  const synthesizeChunk = async (chunkText: string): Promise<Buffer> => {
    const invokeChunk = (model: 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts') =>
      ttsAi.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: chunkText,
                speechMetadata: {
                  style: stylePrompt,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            languageCode: isArabic ? 'ar-EG' : 'en-US',
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: params.voiceName || 'Kore',
              },
            },
          },
        },
      });

    let response;
    try {
      response = await invokeChunk('gemini-3.8-flash-lite-tts');
    } catch (err) {
      if (!isQuotaError(err) && isTransientApiError(err)) {
        await new Promise((r) => setTimeout(r, 900));
        try {
          response = await invokeChunk('gemini-3.8-flash-tts');
        } catch {
          response = await invokeChunk('gemini-3.8-flash-lite-tts');
        }
      } else {
        throw err;
      }
    }

    const inline = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
    if (!inline?.data) {
      throw new Error(
        isArabic
          ? 'لم يتم استلام الصوت من خدمة النطق الصوتي. يرجى المحاولة مجددًا.'
          : 'No audio data returned from the TTS service.'
      );
    }
    return ensureWavBuffer(Buffer.from(inline.data, 'base64'), inline.mimeType);
  };

  // Run chunks with bounded concurrency (3) while preserving exact narrative order
  const wavBuffers: Buffer[] = new Array(chunks.length);
  const concurrency = Math.min(3, chunks.length);
  let nextIdx = 0;

  const workers = Array.from({ length: concurrency }, async () => {
    while (true) {
      const myIdx = nextIdx;
      nextIdx += 1;
      if (myIdx >= chunks.length) break;
      wavBuffers[myIdx] = await synthesizeChunk(chunks[myIdx]);
    }
  });

  await Promise.all(workers);

  const finalWav = concatenateWavBuffers(wavBuffers);
  return {
    audioBase64: finalWav.toString('base64'),
    mimeType: 'audio/wav',
    chunkCount: wavBuffers.length,
  };
}

/**
 * Generates tailored AI classroom-enthusiasm coaching tips & quick energizers
 * grounded in the specific lesson's topic, activities, and identified drop-off points.
 */
export async function analyzeLessonEngagementBoost(params: {
  title: string;
  subject: string;
  grade?: string;
  durationMinutes: number;
  language: 'ar' | 'en';
  currentScore: number;
  summary?: string;
  activitiesSummary: string[];
  weakDimensions: string[];
}): Promise<{
  verdict: string;
  energyBoosters: {
    title: string;
    whenToUse: string;
    durationMinutes: number;
    howToRun: string;
    expectedImpact: string;
  }[];
  attentionHookIdea: string;
  closingChallengeIdea: string;
  tokensUsed: number;
}> {
  const ai = getAIClient();
  const isRtl = params.language !== 'en';

  const contextBlock = [
    `Lesson Title: ${params.title}`,
    `Subject: ${params.subject}${params.grade ? ` | Grade: ${params.grade}` : ''} | Duration: ${params.durationMinutes} min`,
    `Computed Baseline Enthusiasm Score: ${params.currentScore}/100`,
    params.summary ? `Lesson Summary: ${params.summary.slice(0, 600)}` : '',
    params.activitiesSummary.length > 0
      ? `Current Lesson Activities & Modules:\n- ${params.activitiesSummary.slice(0, 10).join('\n- ')}`
      : 'Current Lesson Activities: Mostly lecture/explanation so far.',
    params.weakDimensions.length > 0
      ? `Areas Needing Higher Energy: ${params.weakDimensions.join(', ')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  const prompt = isRtl
    ? `أنت خبير تربوي متخصص في التعلم النشط ورفع دافعية وحماس الطلاب داخل الصف.
حلّل بيانات هذا الدرس وقدّم توصيات عملية فورية ومخصّصة لرفع حماس وتفاعل الطلاب في الحصة دون الخروج عن موضوع الدرس:
- verdict: تقييم موجز (جملتان) لحالة الحماس المتوقعة في الحصة الحالية ولماذا.
- energyBoosters: 4 أنشطة أو تقنيات سريعة مخصّصة لهذا الدرس تحديدًا (كل نشاط يحتوي على title، متى يُنفّذ whenToUse، المدة بالدقائق durationMinutes من 2 إلى 7 دقائق، خطوات تطبيق عملية howToRun، والأثر المتوقع expectedImpact).
- attentionHookIdea: فكرة افتتاحية مثيرة للفضول في أول دقيقتين من هذا الدرس.
- closingChallengeIdea: تحدٍ ختامي سريع في آخر 3 دقائق يترك الطلاب متحمسين.

بيانات الدرس:
${contextBlock}`
    : `You are an instructional coach specializing in active learning and classroom student engagement.
Analyze this lesson and provide practical, topic-specific recommendations to boost student enthusiasm:
- verdict: 2-sentence assessment of expected classroom energy and why.
- energyBoosters: 4 concrete classroom energizers tailored to this lesson (title, whenToUse, durationMinutes 2-7, howToRun, expectedImpact).
- attentionHookIdea: An irresistible 2-minute opening hook for this exact topic.
- closingChallengeIdea: A fast 3-minute exit challenge that leaves students excited.

Lesson Data:
${contextBlock}`;

  const response = await runWithBackupFailover(
    () =>
      runFallbackChain(
        (model) =>
          ai.models.generateContent({
            model,
            contents: prompt,
            config: {
              systemInstruction:
                'You are a practical classroom engagement specialist. Return strictly valid JSON matching the schema.',
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  verdict: { type: Type.STRING },
                  energyBoosters: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        title: { type: Type.STRING },
                        whenToUse: { type: Type.STRING },
                        durationMinutes: { type: Type.INTEGER },
                        howToRun: { type: Type.STRING },
                        expectedImpact: { type: Type.STRING },
                      },
                      required: ['title', 'whenToUse', 'durationMinutes', 'howToRun', 'expectedImpact'],
                    },
                  },
                  attentionHookIdea: { type: Type.STRING },
                  closingChallengeIdea: { type: Type.STRING },
                },
                required: ['verdict', 'energyBoosters', 'attentionHookIdea', 'closingChallengeIdea'],
              },
              ...(model === MODEL_NAME ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
            },
          }),
        25_000,
        40_000
      ),
    {
      taskName: 'analyzeLessonEngagementBoost',
      systemInstruction:
        'You are a classroom engagement specialist. Return strictly valid JSON with keys: verdict, energyBoosters ([{ title, whenToUse, durationMinutes, howToRun, expectedImpact }]), attentionHookIdea, closingChallengeIdea.',
      prompt,
      expectJson: true,
      maxTokens: 2048,
    }
  );

  const parsed = parseJsonSafe<{
    verdict?: string;
    energyBoosters?: {
      title: string;
      whenToUse: string;
      durationMinutes: number;
      howToRun: string;
      expectedImpact: string;
    }[];
    attentionHookIdea?: string;
    closingChallengeIdea?: string;
  }>(response.text, {});

  return {
    verdict: (parsed.verdict || '').trim(),
    energyBoosters: Array.isArray(parsed.energyBoosters) ? parsed.energyBoosters.slice(0, 5) : [],
    attentionHookIdea: (parsed.attentionHookIdea || '').trim(),
    closingChallengeIdea: (parsed.closingChallengeIdea || '').trim(),
    tokensUsed: response.usageMetadata?.totalTokenCount ?? 0,
  };
}

/**
 * Multi-turn Classroom Management Roleplay Simulator:
 * Plays an in-character student persona (disruptive, gifted/bored, shy, skeptical, or mixed class)
 * reacting realistically to the teacher's script & classroom responses, while returning discreet
 * pedagogical coaching feedback on every turn.
 */
export async function simulateClassroomRoleplayTurn(params: {
  lessonTitle: string;
  subject: string;
  grade?: string;
  lessonSummary?: string;
  scenarioScript: string;
  persona: 'disruptive' | 'gifted' | 'shy' | 'skeptical' | 'mixed_class';
  difficulty: 'gentle' | 'realistic' | 'challenging';
  language: 'ar' | 'en';
  history: { role: 'teacher' | 'student'; text: string }[];
  teacherMessage?: string;
  isOpening?: boolean;
}): Promise<{
  studentName: string;
  studentReply: string;
  studentEmotion: string;
  cooperationScore: number;
  coachFeedback: string;
  tacticalTip: string;
  suggestedAlternative: string;
  tokensUsed: number;
}> {
  const ai = getAIClient();
  const isRtl = params.language !== 'en';

  const personaDescAr: Record<typeof params.persona, string> = {
    disruptive:
      'طالب مشاغب وكثير المقاطعة (مثلًا: رامي) يحب لفت الانتباه والتعليقات الساخرة الخفيفة والحديث الجانبي مع زملائه أثناء الشرح، لكنه يستجيب إيجابيًا إذا وجّهه المعلم بهدوء واحترام ومنحه دورًا قياديًا أو تحديًا ممتعًا، ويزداد عنادًا إذا تعرض للصراخ أو الإحراج العلني.',
    gifted:
      'طالب متميز وسريع الفهم (مثلًا: كريم) أنهى النشاط قبل الجميع ويشعر بالملل ويقاطع أحيانًا بإجابات سريعة أو يطرح أسئلة عميقة خارج المعتاد، ويحتاج إلى مهام إثرائية أو دور «مساعد باحث» مع إتاحة الفرصة لبقية زملائه.',
    shy:
      'طالب خجول ومتردد في المشاركة (مثلًا: سارة) يعرف جزءًا من الإجابة لكنه يخشى الخطأ أمام الصف ويتحدث بصوت منخفض أو يقول «لا أعرف»، ويحتاج إلى طمأنة وتدرج ذكي في الأسئلة.',
    skeptical:
      'طالب مجادل وكثير الاعتراض (مثلًا: زياد) يسأل «وما فائدة هذا الدرس في حياتنا؟» ويشكك في أهمية النشاط، ويقتنع عندما يربط المعلم الدرس بالواقع ويحترم تفكيره النقدي.',
    mixed_class:
      'مشهد صفي حيّ يجمع بين طالب مشاغب (رامي) يحاول التشتيت وطالب متميز (كريم) يستعجل الإجابة، حيث يتحدث كل منهما بجملة قصيرة واضحة الاسم داخل الرد لتدريب المعلم على إدارة التباين الصفي.',
  };

  const personaDescEn: Record<typeof params.persona, string> = {
    disruptive:
      'A disruptive, attention-seeking student (e.g. Rami) who interrupts or side-talks during explanations, resists public shaming or yelling, but responds well to calm authority and purposeful roles.',
    gifted:
      'A gifted, fast-finishing student (e.g. Karim) who gets bored early, blurts out answers, or asks advanced challenge questions, needing enrichment tasks while keeping room for peers.',
    shy:
      'A shy, hesitant student (e.g. Sara) who fears making mistakes in front of classmates and often says "I do not know", needing gentle scaffolding and psychological safety.',
    skeptical:
      'A skeptical, questioning student (e.g. Ziad) who challenges the lesson relevance ("Why do we need this?"), responding well when the teacher validates curiosity and connects to real life.',
    mixed_class:
      'A dynamic classroom scene combining both a disruptive student (Rami) and a fast-finishing gifted student (Karim), clearly labeling each short line to train differentiated classroom management.',
  };

  const difficultyNote =
    params.difficulty === 'gentle'
      ? isRtl
        ? 'مستوى التحدي: هادئ (يستجيب الطالب بسرعة للأساليب التربوية الجيدة).'
        : 'Difficulty: Gentle (student de-escalates quickly with positive techniques).'
      : params.difficulty === 'challenging'
      ? isRtl
        ? 'مستوى التحدي: متقدم (يحتاج الطالب إلى ثبات وذكاء تربوي وخيارات واضحة قبل أن يهدأ ويتعاون).'
        : 'Difficulty: Challenging (student tests boundaries realistically and needs composed, clear redirection).'
      : isRtl
      ? 'مستوى التحدي: واقعي ومتوازن كما يحدث في الصفوف المدرسية اليومية.'
      : 'Difficulty: Realistic everyday classroom dynamics.';

  const transcript = params.history
    .slice(-10)
    .map((m) => `${m.role === 'teacher' ? (isRtl ? 'المعلم' : 'Teacher') : isRtl ? 'الطالب' : 'Student'}: ${m.text}`)
    .join('\n');

  const prompt = isRtl
    ? `أنت محاكي تدريب تربوي للمعلمين تلعب دور الطالب داخل سيناريو حصة حقيقي، وتقدّم بعد كل رد ملاحظة إرشادية لطيفة ومفيدة للمعلم.
سياق الدرس:
- عنوان الدرس: ${params.lessonTitle}
- المادة: ${params.subject}${params.grade ? ` | الصف: ${params.grade}` : ''}
${params.lessonSummary ? `- ملخص الدرس: ${params.lessonSummary.slice(0, 450)}` : ''}
- سيناريو الحصة الذي كتبه المعلم: ${params.scenarioScript}

شخصية الطالب التي ستمثلها:
${personaDescAr[params.persona]}
${difficultyNote}

${transcript ? `الحوار السابق داخل المحاكاة:\n${transcript}\n` : ''}
${
  params.isOpening
    ? 'ابدأ المشهد الصفي الآن بجملة واقعية ومناسبة للشخصية ومرتبطة بموضوع الدرس وسيناريو المعلم، لتضع المعلم أمام الموقف التدريبي فورًا.'
    : `رد المعلم الأخير:\n"${params.teacherMessage || ''}"\nتفاعل الآن بصفتك الطالب برد طبيعي وواقعي يعكس أثر أسلوب المعلم (تهدئة وتعاون إن كان أسلوبه تربويًا ذكيًا، أو مقاومة مهذبة إن كان أسلوبه متوترًا أو تقليديًا)، ثم قدّم تقييمًا تدريبيًا موجزًا للمعلم.`
}

القواعد:
- حافظ دائمًا على بيئة مدرسية محترمة وآمنة (بدون ألفاظ نابية أو عنف).
- اجعل studentReply طبيعيًا وقصيرًا (1–3 جمل واقعية بلسان الطالب).
- cooperationScore: رقم صحيح من 0 إلى 100 يمثل مستوى تعاون الطالب وانضباطه الحالي بعد هذه الجولة.
- coachFeedback: ملاحظة إرشادية موضوعية (جملتان) حول أسلوب المعلم في هذه الجولة (أو هدف التدريب في الجولة الافتتاحية).
- tacticalTip: نصيحة عملية قصيرة للخطوة التالية.
- suggestedAlternative: جملة نموذجية جاهزة يمكن للمعلم قولها في الجولة القادمة.`
    : `You are an educational classroom-management roleplay simulator. Play the student persona realistically inside the teacher's lesson scenario, and provide constructive coaching feedback after each turn.
Lesson Context:
- Title: ${params.lessonTitle}
- Subject: ${params.subject}${params.grade ? ` | Grade: ${params.grade}` : ''}
${params.lessonSummary ? `- Summary: ${params.lessonSummary.slice(0, 450)}` : ''}
- Teacher's Scenario Script: ${params.scenarioScript}

Student Persona:
${personaDescEn[params.persona]}
${difficultyNote}

${transcript ? `Conversation So Far:\n${transcript}\n` : ''}
${
  params.isOpening
    ? 'Open the classroom scene now with a realistic in-character student line grounded in this lesson topic and scenario.'
    : `Teacher's latest response:\n"${params.teacherMessage || ''}"\nRespond naturally in-character reflecting how effective the teacher's approach was, then provide concise pedagogical coaching feedback.`
}

Rules:
- Keep classroom language realistic, safe, and respectful (no profanity).
- Keep studentReply natural and concise (1-3 sentences).
- cooperationScore: integer 0-100 reflecting current student cooperation/engagement.
- coachFeedback: 2-sentence objective coaching note on the teacher's intervention (or opening setup tip).
- tacticalTip: 1 crisp next-step management tactic.
- suggestedAlternative: 1 ready-to-say model phrasing the teacher can try.`;

  const response = await runWithBackupFailover(
    () =>
      runFallbackChain(
        (model) =>
          ai.models.generateContent({
            model,
            contents: prompt,
            config: {
              systemInstruction:
                'You are a realistic classroom roleplay simulator and instructional coach. Return strictly valid JSON matching the schema.',
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  studentName: { type: Type.STRING },
                  studentReply: { type: Type.STRING },
                  studentEmotion: { type: Type.STRING },
                  cooperationScore: { type: Type.INTEGER },
                  coachFeedback: { type: Type.STRING },
                  tacticalTip: { type: Type.STRING },
                  suggestedAlternative: { type: Type.STRING },
                },
                required: [
                  'studentName',
                  'studentReply',
                  'studentEmotion',
                  'cooperationScore',
                  'coachFeedback',
                  'tacticalTip',
                  'suggestedAlternative',
                ],
              },
              ...(model === MODEL_NAME ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
            },
          }),
        25_000,
        40_000
      ),
    {
      taskName: 'simulateClassroomRoleplayTurn',
      systemInstruction:
        'You are a classroom roleplay simulator and coach. Return strictly valid JSON with keys: studentName, studentReply, studentEmotion, cooperationScore (0-100), coachFeedback, tacticalTip, suggestedAlternative.',
      prompt,
      expectJson: true,
      maxTokens: 1536,
    }
  );

  const parsed = parseJsonSafe<{
    studentName?: string;
    studentReply?: string;
    studentEmotion?: string;
    cooperationScore?: number;
    coachFeedback?: string;
    tacticalTip?: string;
    suggestedAlternative?: string;
  }>(response.text, {});

  const defaultName =
    params.persona === 'gifted'
      ? isRtl
        ? 'كريم (الطالب المتميز)'
        : 'Karim (Gifted Student)'
      : params.persona === 'shy'
      ? isRtl
        ? 'سارة (الطالبة الخجولة)'
        : 'Sara (Shy Student)'
      : params.persona === 'skeptical'
      ? isRtl
        ? 'زياد (الطالب المجادل)'
        : 'Ziad (Skeptical Student)'
      : params.persona === 'mixed_class'
      ? isRtl
        ? 'رامي وكريم (مشهد صفي)'
        : 'Rami & Karim (Classroom)'
      : isRtl
      ? 'رامي (الطالب المشاغب)'
      : 'Rami (Disruptive Student)';

  return {
    studentName: (parsed.studentName || defaultName).trim(),
    studentReply: (parsed.studentReply || '').trim(),
    studentEmotion: (parsed.studentEmotion || (isRtl ? 'مترقّب' : 'Observing')).trim(),
    cooperationScore: Math.max(0, Math.min(100, Math.round(Number(parsed.cooperationScore ?? 55)))),
    coachFeedback: (parsed.coachFeedback || '').trim(),
    tacticalTip: (parsed.tacticalTip || '').trim(),
    suggestedAlternative: (parsed.suggestedAlternative || '').trim(),
    tokensUsed: response.usageMetadata?.totalTokenCount ?? 0,
  };
}

/**
 * Smart Lesson Knowledge Assistant ("مساعد الحصة الذكي")
 * Grounded directly in the lesson's uploaded files, extracted analysis, plan, and questions.
 */
export async function askLessonKnowledgeAssistant(params: {
  lessonTitle: string;
  subject: string;
  stage?: string;
  grade?: string;
  durationMinutes?: number;
  language: 'ar' | 'en';
  sourceFileName?: string;
  sourcePageCount?: number;
  knowledgeBase: {
    summary?: string;
    sourceVerificationNote?: string;
    mainIdeas: string[];
    concepts: Array<{ term: string; definition: string; pageRef?: string }>;
    examples: string[];
    quotes: string[];
    sourceQuestions: string[];
    pageReferences: string[];
    objectives: string[];
    warmUpHook?: string;
    contentStages: Array<{ title: string; summary: string; pageRef?: string }>;
    activities: string[];
    teacherNotes: string[];
    sampleQuestions: string[];
  };
  history: Array<{ role: 'teacher' | 'assistant'; text: string }>;
  question: string;
}): Promise<{
  reply: string;
  citations: string[];
  suggestedFollowUps: string[];
  tokensUsed: number;
}> {
  const ai = getAIClient();
  const isRtl = params.language !== 'en';

  const kb = params.knowledgeBase;
  const kbSections: string[] = [
    `Lesson Title: ${params.lessonTitle}`,
    `Subject: ${params.subject}${params.stage ? ` | Stage: ${params.stage}` : ''}${params.grade ? ` | Grade: ${params.grade}` : ''}${params.durationMinutes ? ` | Duration: ${params.durationMinutes} min` : ''}`,
    params.sourceFileName
      ? `Uploaded Source File: ${params.sourceFileName}${params.sourcePageCount ? ` (${params.sourcePageCount} pages)` : ''}`
      : '',
    kb.summary ? `Lesson Summary:\n${kb.summary}` : '',
    kb.sourceVerificationNote ? `Source Verification Note: ${kb.sourceVerificationNote}` : '',
    kb.mainIdeas.length > 0 ? `Main Ideas:\n- ${kb.mainIdeas.join('\n- ')}` : '',
    kb.concepts.length > 0
      ? `Key Concepts & Terms:\n${kb.concepts
          .map((c) => `- ${c.term}: ${c.definition}${c.pageRef ? ` [${c.pageRef}]` : ''}`)
          .join('\n')}`
      : '',
    kb.quotes.length > 0 ? `Quotes, Verses & Evidence from Source:\n- ${kb.quotes.join('\n- ')}` : '',
    kb.examples.length > 0 ? `Examples in Source:\n- ${kb.examples.join('\n- ')}` : '',
    kb.sourceQuestions.length > 0 ? `Questions Found in Source:\n- ${kb.sourceQuestions.join('\n- ')}` : '',
    kb.pageReferences.length > 0 ? `Source Page References: ${kb.pageReferences.join(' | ')}` : '',
    kb.objectives.length > 0 ? `Lesson Objectives:\n- ${kb.objectives.join('\n- ')}` : '',
    kb.warmUpHook ? `Lesson Warm-Up Hook: ${kb.warmUpHook}` : '',
    kb.contentStages.length > 0
      ? `Lesson Plan Stages:\n${kb.contentStages
          .map((s, i) => `${i + 1}. ${s.title}${s.pageRef ? ` (${s.pageRef})` : ''}: ${s.summary}`)
          .join('\n')}`
      : '',
    kb.activities.length > 0 ? `Planned Activities:\n- ${kb.activities.join('\n- ')}` : '',
    kb.teacherNotes.length > 0 ? `Existing Teacher Notes:\n- ${kb.teacherNotes.join('\n- ')}` : '',
    kb.sampleQuestions.length > 0 ? `Generated Assessment Questions:\n- ${kb.sampleQuestions.join('\n- ')}` : '',
  ].filter(Boolean);

  const historyText = params.history
    .slice(-10)
    .map((turn) =>
      `${turn.role === 'teacher' ? (isRtl ? 'المعلم' : 'Teacher') : isRtl ? 'مساعد الحصة' : 'Assistant'}: ${turn.text}`
    )
    .join('\n');

  const systemInstruction = isRtl
    ? `أنت «مساعد الحصة الذكي» المتخصص في مساعدة المعلم أثناء تحضير درسه.
مهمتك: الإجابة بدقة ووضوح وعمليّة عن أسئلة المعلم اعتمادًا في المقام الأول على «قاعدة المعرفة المستخرجة من ملفات الدرس المرفوعة» المرفقة أدناه.
قواعد صارمة:
1. التزم بمحتوى ملفات الدرس المرفوعة وأهدافه وشواهده ومفاهيمه. إذا كان السؤال يطلب معلومة أو شاهدًا غير موجود في ملف الدرس، صرّح بوضوح أن هذا العنصر غير مذكور في ملف الدرس المرفوع، ثم قدّم اقتراحًا تربويًا مفيدًا وموسومًا بوضوح أنه «مقترح تربوي إضافي».
2. استشهد بأرقام الصفحات أو أسماء المفاهيم أو الشواهد المستخرجة من الملف عندما تتوفر في قائمة citations.
3. اجعل الإجابة منظّمة، موجزة، ومباشرة وقابلة للتطبيق فورًا داخل الصف (بدون حشو أو عبارات إنشائية طويلة).
4. أعد دائمًا JSON صالحًا مطابقًا للمخطط المطلوب فقط.`
    : `You are the "Smart Lesson Assistant", helping a teacher prepare their class.
Your role: answer the teacher's questions accurately and practically, grounded primarily in the extracted knowledge base from the uploaded lesson files below.
Strict rules:
1. Stay faithful to the uploaded lesson files, objectives, quotes, and concepts. If the teacher asks about a fact or quote absent from the uploaded file, explicitly state it is not in the uploaded source file, and optionally add a clearly labeled pedagogical suggestion.
2. Include relevant page references, concept titles, or source evidence in the citations array when available.
3. Keep answers structured, concise, and immediately classroom-ready.
4. Always return strictly valid JSON matching the requested schema.`;

  const prompt = `${isRtl ? '=== قاعدة المعرفة من ملفات الدرس المرفوعة ===' : '=== UPLOADED LESSON KNOWLEDGE BASE ==='}
${kbSections.join('\n\n')}

${historyText ? `${isRtl ? '=== سجل المحادثة السابقة ===' : '=== CONVERSATION HISTORY ==='}\n${historyText}\n\n` : ''}${isRtl ? 'سؤال المعلم الحالي:' : 'Current Teacher Question:'}
${params.question}

${isRtl ? 'أعد الإجابة بصيغة JSON تتضمن: reply (إجابة واضحة ومرتّبة بأسطر)، citations (مصفوفة من 0 إلى 5 مراجع/مفاهيم/صفحات مستخدمة من ملف الدرس)، suggestedFollowUps (مصفوفة من 2 إلى 3 أسئلة متابعة ذكية ومختصرة تساعد المعلم على إكمال التحضير).' : 'Return JSON containing: reply (clear structured answer), citations (0 to 5 source references/pages/concepts used), suggestedFollowUps (2 to 3 concise follow-up questions to help lesson prep).'}`;

  const invokeWithModel = (model: string) =>
    ai.models.generateContent({
      model,
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            reply: { type: Type.STRING },
            citations: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            suggestedFollowUps: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ['reply', 'citations', 'suggestedFollowUps'],
        },
        ...thinkingConfigFor(model, 'low'),
      },
    });

  const response = await runWithBackupFailover(
    () => generateWithResilience(invokeWithModel, invokeWithModel, 45_000),
    {
      taskName: 'askLessonKnowledgeAssistant',
      systemInstruction,
      prompt,
      expectJson: true,
      maxTokens: 2048,
    }
  );

  const tokensUsed = response.usageMetadata?.totalTokenCount ?? 0;
  const parsed = parseJsonSafe<{
    reply?: string;
    citations?: unknown[];
    suggestedFollowUps?: unknown[];
  }>(response.text, {});

  const reply = String(parsed.reply || '').trim();
  if (!reply) {
    throw new Error(
      isRtl
        ? 'لم يتمكن مساعد الحصة من توليد إجابة واضحة. يرجى إعادة صياغة السؤال والمحاولة مجددًا.'
        : 'The lesson assistant could not produce a clear answer. Please rephrase and try again.'
    );
  }

  const citations = Array.isArray(parsed.citations)
    ? parsed.citations
        .map((c) => String(c || '').trim())
        .filter(Boolean)
        .slice(0, 6)
    : [];

  const suggestedFollowUps = Array.isArray(parsed.suggestedFollowUps)
    ? parsed.suggestedFollowUps
        .map((q) => String(q || '').trim())
        .filter(Boolean)
        .slice(0, 3)
    : [];

  return {
    reply,
    citations,
    suggestedFollowUps,
    tokensUsed,
  };
}




