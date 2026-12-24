import { auth } from './firebase';
import { recordDailyAiUsage } from './aiUsageService';
import { trackAiGenerationFailure, trackError } from './errorService';
import { isNetworkLikeError, retryWithExponentialBackoff } from './retryService';
import {
  loadSavedDocumentExportTemplate,
  type DocumentExportTemplateId,
} from './documentExportTemplates';
import {
  normalizeCompetitionBloomLevels,
  sanitizeCompetitionForStandards,
  stripCompetitionReferenceDocumentMentions,
} from './competitionStandards';
import type {
  AssessmentPurpose,
  CompetitionBloomLevel,
  CompetitionFormat,
  CompetitionQuestionType,
  EducationalGame,
  EducationalGameType,
  EducationalReel,
  ElectronicCompetition,
  GameAgeGroup,
  GameDifficulty,
  InteractiveLesson,
  LessonExecutiveSummary,
  LessonPlan,
  LessonProject,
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
  SourceAnalysis,
} from '../types/lesson';

export type PreferredAiAgentId =
  | 'auto'
  | 'gemini'
  | 'gemini_lite'
  | 'groq'
  | 'nvidia'
  | 'cohere'
  | 'mistral'
  | 'openrouter'
  | 'openai';

const PREFERRED_AI_AGENT_STORAGE_KEY = 'smart_teacher_preferred_ai_agent_v1';
export const AI_AGENT_PREFERENCE_EVENT = 'smart-teacher-ai-agent-changed';

const VALID_AI_AGENT_IDS: ReadonlySet<string> = new Set<PreferredAiAgentId>([
  'auto',
  'gemini',
  'gemini_lite',
  'groq',
  'nvidia',
  'cohere',
  'mistral',
  'openrouter',
  'openai',
]);

export function getPreferredAiAgent(): PreferredAiAgentId {
  if (typeof window === 'undefined') return 'auto';
  try {
    const raw = (window.localStorage.getItem(PREFERRED_AI_AGENT_STORAGE_KEY) || '').trim().toLowerCase();
    return VALID_AI_AGENT_IDS.has(raw) ? (raw as PreferredAiAgentId) : 'auto';
  } catch {
    return 'auto';
  }
}

export function setPreferredAiAgent(agent: PreferredAiAgentId): void {
  const safe: PreferredAiAgentId = VALID_AI_AGENT_IDS.has(agent) ? agent : 'auto';
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFERRED_AI_AGENT_STORAGE_KEY, safe);
  } catch {
    // Ignore storage quota / private-mode restrictions
  }
  window.dispatchEvent(new CustomEvent<PreferredAiAgentId>(AI_AGENT_PREFERENCE_EVENT, { detail: safe }));
}

export async function getAuthHeaders(options?: {
  requireAuth?: boolean;
  forceRefresh?: boolean;
}): Promise<Record<string, string>> {
  const requireAuth = options?.requireAuth ?? false;
  const forceRefresh = options?.forceRefresh ?? false;
  const user = auth.currentUser;
  const preferredAgent = getPreferredAiAgent();
  const baseHeaders: Record<string, string> =
    preferredAgent && preferredAgent !== 'auto' ? { 'X-AI-Agent': preferredAgent } : {};

  if (!user) {
    if (requireAuth) {
      throw new Error('يرجى تسجيل الدخول بحساب معلّم أولاً لتشغيل خدمات الذكاء الاصطناعي.');
    }
    return baseHeaders;
  }

  try {
    let tokenTimer: ReturnType<typeof setTimeout> | undefined;
    const token = await Promise.race([
      user.getIdToken(forceRefresh),
      new Promise<string>((_, reject) => {
        tokenTimer = setTimeout(
          () => reject(new Error('AUTH_TOKEN_TIMEOUT')),
          10_000
        );
      }),
    ]).finally(() => {
      if (tokenTimer) clearTimeout(tokenTimer);
    });
    if (!token) {
      if (requireAuth) {
        throw new Error('تعذر استخراج رمز الجلسة. يرجى إعادة تسجيل الدخول والمحاولة مرة أخرى.');
      }
      return baseHeaders;
    }
    // Use X-Firebase-Auth instead of Authorization to avoid collisions with Google Cloud Run / IAP / AI Studio proxies
    return { ...baseHeaders, 'X-Firebase-Auth': token };
  } catch (err) {
    if (requireAuth) {
      throw new Error('تعذر تجديد جلسة الحساب للاتصال بالخادم. يرجى التحقق من الإنترنت أو إعادة تسجيل الدخول.');
    }
    console.warn('Optional auth token fetch skipped:', err);
    return baseHeaders;
  }
}

function isAbortTimeoutError(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError';
}

function isNetworkFetchError(err: unknown): boolean {
  return isNetworkLikeError(err);
}

interface ResilientRequestOptions {
  method: 'GET' | 'POST';
  requireAuth?: boolean;
  isJson?: boolean;
  buildBody?: () => BodyInit | undefined;
  networkErrorArabic: string;
  timeoutErrorArabic?: string;
  timeoutMs?: number;
  retries?: number;
  signal?: AbortSignal;
}

class RetryableResponseError extends Error {
  status: number;
  response: Response;

  constructor(response: Response) {
    super(`Transient HTTP ${response.status}`);
    this.name = 'RetryableResponseError';
    this.status = response.status;
    this.response = response;
  }
}

async function requestWithResilience(url: string, opts: ResilientRequestOptions): Promise<Response> {
  const {
    method,
    requireAuth = true,
    isJson = true,
    buildBody,
    networkErrorArabic,
    timeoutErrorArabic = 'استغرق الطلب وقتًا أطول من المعتاد. يرجى إعادة المحاولة أو تقليل حجم الصور المرفوعة.',
    timeoutMs = 120_000,
    retries = 2,
    signal: externalSignal,
  } = opts;

  if (externalSignal?.aborted) {
    throw new Error('تم إلغاء العملية بناءً على طلبك.');
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('لا يوجد اتصال نشط بالإنترنت حاليًا. يرجى التحقق من الشبكة والمحاولة مجددًا.');
  }

  let authRefreshed = false;

  const executeSingleFetch = async (forceRefreshToken: boolean): Promise<Response> => {
    const authHeaders = await getAuthHeaders({ requireAuth, forceRefresh: forceRefreshToken });
    const headers: Record<string, string> = {
      Accept: isJson ? 'application/json' : '*/*',
      ...(isJson && method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
      ...authHeaders,
    };

    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        clearTimeout(timer);
        throw new Error('تم إلغاء العملية بناءً على طلبك.');
      }
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    try {
      const res = await fetch(url, {
        method,
        headers,
        body: buildBody ? buildBody() : undefined,
        credentials: 'include',
        signal: controller.signal,
      });
      return res;
    } catch (err) {
      if (externalSignal?.aborted) {
        throw new Error('تم إلغاء العملية بناءً على طلبك.');
      }
      if (timedOut || isAbortTimeoutError(err)) {
        const timeoutErr = new Error(timeoutErrorArabic);
        timeoutErr.name = 'RequestTimeoutError';
        throw timeoutErr;
      }
      throw err;
    } finally {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }
  };

  try {
    return await retryWithExponentialBackoff<Response>(
      async () => {
        let res = await executeSingleFetch(authRefreshed);

        // If token expired mid-session, force-refresh once and replay immediately
        if (res.status === 401 && auth.currentUser && !authRefreshed) {
          authRefreshed = true;
          res = await executeSingleFetch(true);
        }

        // Auto-retry transient gateway/proxy errors with exponential backoff:
        // 408 Request Timeout, 502 Bad Gateway, and non-JSON 429/503/504 proxy responses.
        // Never blindly retry structured JSON 429/503/504 responses from our own backend.
        const isJsonResponse = (res.headers.get('content-type') || '').includes('application/json');
        const isTransientHttpStatus =
          res.status === 408 ||
          res.status === 502 ||
          (res.status === 429 && !isJsonResponse) ||
          (res.status === 504 && !isJsonResponse) ||
          (res.status === 503 && !isJsonResponse);

        if (isTransientHttpStatus) {
          throw new RetryableResponseError(res);
        }

        return res;
      },
      {
        maxAttempts: Math.max(1, retries + 1),
        baseDelayMs: 650,
        maxDelayMs: 7500,
        backoffFactor: 2,
        jitterRatio: 0.25,
        signal: externalSignal,
        shouldRetry: (err) => {
          if (err instanceof RetryableResponseError) return true;
          return isNetworkFetchError(err);
        },
      }
    );
  } catch (err) {
    if (err instanceof RetryableResponseError) {
      return err.response;
    }
    if (externalSignal?.aborted) {
      throw new Error('تم إلغاء العملية بناءً على طلبك.');
    }
    if (err instanceof Error && err.name === 'RequestTimeoutError') {
      throw err;
    }
    if (isAbortTimeoutError(err)) {
      throw new Error(timeoutErrorArabic);
    }
    if (isNetworkFetchError(err)) {
      throw new Error(networkErrorArabic);
    }
    throw err instanceof Error ? err : new Error(networkErrorArabic);
  }
}

type StructuredHttpError = Error & {
  status: number;
  structuredServerError?: boolean;
  code?: string;
};

function createHttpError(
  message: string,
  status: number,
  extra?: { structuredServerError?: boolean; code?: string }
): StructuredHttpError {
  const err = new Error(message) as StructuredHttpError;
  err.status = status;
  if (extra?.structuredServerError) err.structuredServerError = true;
  if (extra?.code) err.code = extra.code;
  return err;
}

async function parseJsonResponse<T>(res: Response, fallbackError: string): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const data = await res.json();
    if (!res.ok) {
      throw createHttpError(
        (data && typeof data.error === 'string' && data.error) || fallbackError,
        res.status,
        {
          structuredServerError: true,
          code: data && typeof data.code === 'string' ? data.code : undefined,
        }
      );
    }
    return data as T;
  }

  const text = await res.text().catch(() => '');
  if (!res.ok) {
    if (res.status === 401) {
      throw createHttpError('انتهت صلاحية جلسة الدخول. يرجى تسجيل الدخول مرة أخرى.', res.status);
    }
    if (res.status === 403) {
      throw createHttpError('لا توجد صلاحية كافية لإتمام الطلب. يرجى التحقق من تفعيل الحساب وإعادة المحاولة.', res.status);
    }
    if (res.status === 413) {
      throw createHttpError(
        'حجم الملفات المرفوعة كبير جدًا. يرجى تقليل حجم الصور أو رفع عدد أقل من الصفحات.',
        res.status
      );
    }
    if (res.status === 429) {
      throw createHttpError(
        'تم إرسال عدة طلبات متتالية. يرجى الانتظار بضع ثوانٍ ثم إعادة المحاولة.',
        res.status
      );
    }
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      throw createHttpError(
        'الخادم مشغول مؤقتًا أو استغرق الطلب وقتًا أطول من المعتاد. يرجى إعادة المحاولة بعد لحظات.',
        res.status
      );
    }
    if (res.status === 400) {
      throw createHttpError(
        'تعذر قراءة الملف المرسل من الهاتف. يرجى التأكد أن الملف صورة (JPG/PNG/HEIC) أو PDF صالح ثم إعادة المحاولة.',
        res.status
      );
    }
    throw createHttpError(`${fallbackError} (رمز الخادم: ${res.status})`, res.status);
  }

  const trimmedText = text.trim();
  const looksLikeHtml =
    contentType.toLowerCase().includes('text/html') ||
    /^<!doctype\s+html/i.test(trimmedText) ||
    /^<html[\s>]/i.test(trimmedText);
  if (looksLikeHtml) {
    throw createHttpError(
      'انتهت جلسة الاتصال بخادم التطبيق مؤقتًا. يرجى تحديث الصفحة (Refresh) ثم إعادة المحاولة.',
      503
    );
  }

  try {
    return JSON.parse(trimmedText) as T;
  } catch {
    throw createHttpError(fallbackError, res.status === 200 ? 502 : res.status);
  }
}

async function runTrackedAiCall<T>(
  operation: string,
  category: 'ai_analysis' | 'ai_generation',
  fn: () => Promise<T>,
  meta?: Record<string, string | number | boolean | undefined>
): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const status =
      typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status?: unknown }).status === 'number'
        ? (err as { status: number }).status
        : undefined;
    trackAiGenerationFailure(operation, err, { category, httpStatus: status, meta });
    throw err;
  }
}

async function runTrackedExportCall<T>(
  operation: string,
  projectId: string | undefined,
  fn: () => Promise<T>
): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const status =
      typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status?: unknown }).status === 'number'
        ? (err as { status: number }).status
        : undefined;
    trackError(err, {
      operation: `export:${operation}`,
      category: 'export',
      projectId,
      httpStatus: status,
    });
    throw err;
  }
}

function sanitizeMetadataPayload(metadata: Partial<NewProjectFormInput>): Partial<NewProjectFormInput> {
  const duration = Number(metadata.durationMinutes);
  const slides = Number(metadata.requestedSlides);
  return {
    title: typeof metadata.title === 'string' ? metadata.title.trim().slice(0, 200) : '',
    subject: typeof metadata.subject === 'string' ? metadata.subject.trim().slice(0, 120) : '',
    stage: typeof metadata.stage === 'string' ? metadata.stage.trim().slice(0, 100) : '',
    grade: typeof metadata.grade === 'string' ? metadata.grade.trim().slice(0, 100) : '',
    semester: typeof metadata.semester === 'string' ? metadata.semester.trim().slice(0, 80) : '',
    durationMinutes: Number.isFinite(duration) ? Math.min(240, Math.max(10, Math.round(duration))) : 35,
    studentLevel: typeof metadata.studentLevel === 'string' ? metadata.studentLevel.trim().slice(0, 80) : 'متوسط',
    language: metadata.language === 'en' ? 'en' : 'ar',
    lessonType: typeof metadata.lessonType === 'string' ? metadata.lessonType.trim().slice(0, 100) : '',
    requestedSlides: Number.isFinite(slides) ? Math.min(40, Math.max(4, Math.round(slides))) : 12,
    interactivityLevel:
      typeof metadata.interactivityLevel === 'string' ? metadata.interactivityLevel.trim().slice(0, 60) : 'متوسط',
    teachingStyle:
      typeof metadata.teachingStyle === 'string' ? metadata.teachingStyle.trim().slice(0, 100) : 'التعلم النشط',
    rawTextNotes: typeof metadata.rawTextNotes === 'string' ? metadata.rawTextNotes.slice(0, 40000) : '',
  };
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('تعذر قراءة جزء الملف من جهازك. يرجى إعادة اختيار الملف.'));
    reader.readAsDataURL(blob);
  });
}

function fileToBase64(file: File): Promise<string> {
  return blobToBase64(file);
}

export interface AnalyzeProgressUpdate {
  stage?: string;
  messageAr?: string;
  messageEn?: string;
  elapsedSec?: number;
  uploadedChunks?: number;
  totalChunks?: number;
  uploadPercent?: number;
  chunked?: boolean;
}

export interface ChunkedUploadSessionState {
  uploadId: string;
  fingerprint: string;
  uploadedChunks: Set<string>;
}

const CHUNK_UPLOAD_THRESHOLD_BYTES = 512 * 1024;
const WEAK_NET_CHUNK_THRESHOLD_BYTES = 160 * 1024;
const CHUNK_SIZE_BYTES = 384 * 1024;

export function generateUploadSessionId(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return `up_${rand}`;
}

export interface UploadFileChunkPayload {
  uploadId: string;
  fileIndex: number;
  fileName: string;
  mimeType: string;
  chunkIndex: number;
  totalChunks: number;
  totalBytes: number;
  chunkBase64: string;
}

export async function apiUploadFileChunk(
  payload: UploadFileChunkPayload,
  options?: {
    signal?: AbortSignal;
    timeoutMs?: number;
    onUploadProgress?: (percent: number) => void;
  }
): Promise<{ ok: boolean; receivedChunks: number; totalChunks: number }> {
  const body = JSON.stringify(payload);
  const timeoutMs = options?.timeoutMs ?? 28_000;
  const externalSignal = options?.signal;

  if (externalSignal?.aborted) {
    throw new Error('تم إلغاء العملية بناءً على طلبك.');
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('لا يوجد اتصال نشط بالإنترنت حاليًا. يرجى التحقق من الشبكة والمحاولة مجددًا.');
  }

  // Use XMLHttpRequest when available in browser so we can emit real-time 0–100% per-chunk upload progress
  if (typeof XMLHttpRequest !== 'undefined' && options?.onUploadProgress) {
    const sendWithXhr = async (forceRefreshToken: boolean) => {
      const authHeaders = await getAuthHeaders({ requireAuth: true, forceRefresh: forceRefreshToken });
      return new Promise<{ status: number; responseText: string; contentType: string }>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', '/api/ai/upload-chunk', true);
        xhr.withCredentials = true;
        xhr.timeout = timeoutMs;
        xhr.setRequestHeader('Accept', 'application/json');
        xhr.setRequestHeader('Content-Type', 'application/json');
        Object.entries(authHeaders).forEach(([k, v]) => xhr.setRequestHeader(k, v));

        let settled = false;
        const cleanup = () => {
          externalSignal?.removeEventListener('abort', onExternalAbort);
        };
        const onExternalAbort = () => {
          if (settled) return;
          settled = true;
          try {
            xhr.abort();
          } catch {
            // ignore
          }
          cleanup();
          reject(new Error('تم إلغاء العملية بناءً على طلبك.'));
        };

        if (externalSignal) {
          if (externalSignal.aborted) {
            onExternalAbort();
            return;
          }
          externalSignal.addEventListener('abort', onExternalAbort, { once: true });
        }

        options.onUploadProgress?.(5);
        xhr.upload.onprogress = (evt) => {
          if (!evt.lengthComputable || evt.total <= 0) return;
          // Reserve 95% for wire transfer and 100% once server confirms chunk receipt
          const pct = Math.min(95, Math.max(5, Math.round((evt.loaded / evt.total) * 95)));
          options.onUploadProgress?.(pct);
        };

        xhr.onload = () => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve({
            status: xhr.status,
            responseText: xhr.responseText || '',
            contentType: xhr.getResponseHeader('content-type') || '',
          });
        };

        xhr.onerror = () => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(new Error('انقطع الاتصال مؤقتًا أثناء إرسال جزء من الملف.'));
        };

        xhr.ontimeout = () => {
          if (settled) return;
          settled = true;
          cleanup();
          const timeoutErr = new Error('استغرق إرسال جزء الملف وقتًا أطول من المعتاد بسبب بطء الشبكة.');
          timeoutErr.name = 'RequestTimeoutError';
          reject(timeoutErr);
        };

        xhr.onabort = () => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(new Error('تم إلغاء العملية بناءً على طلبك.'));
        };

        xhr.send(body);
      });
    };

    let result = await sendWithXhr(false);
    if (result.status === 401 && auth.currentUser) {
      result = await sendWithXhr(true);
    }

    let parsed: { ok?: boolean; receivedChunks?: number; totalChunks?: number; error?: string; code?: string } | null = null;
    if (result.contentType.includes('application/json') && result.responseText) {
      try {
        parsed = JSON.parse(result.responseText);
      } catch {
        parsed = null;
      }
    }

    if (result.status < 200 || result.status >= 300) {
      throw createHttpError(
        parsed?.error || 'تعذر حفظ جزء من الملف على الخادم.',
        result.status || 500,
        { structuredServerError: Boolean(parsed?.error), code: parsed?.code }
      );
    }

    options.onUploadProgress(100);
    return {
      ok: Boolean(parsed?.ok ?? true),
      receivedChunks: parsed?.receivedChunks ?? payload.chunkIndex + 1,
      totalChunks: parsed?.totalChunks ?? payload.totalChunks,
    };
  }

  const res = await requestWithResilience('/api/ai/upload-chunk', {
    method: 'POST',
    requireAuth: true,
    isJson: true,
    buildBody: () => body,
    networkErrorArabic: 'انقطع الاتصال مؤقتًا أثناء إرسال جزء من الملف.',
    timeoutErrorArabic: 'استغرق إرسال جزء الملف وقتًا أطول من المعتاد بسبب بطء الشبكة.',
    timeoutMs,
    retries: 0,
    signal: externalSignal,
  });
  return parseJsonResponse<{ ok: boolean; receivedChunks: number; totalChunks: number }>(
    res,
    'تعذر حفظ جزء من الملف على الخادم.'
  );
}

async function sleepPoll(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('تم إلغاء العملية بناءً على طلبك.'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('تم إلغاء العملية بناءً على طلبك.'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function pollAnalyzeJob(
  jobId: string,
  options?: {
    signal?: AbortSignal;
    onProgress?: (update: AnalyzeProgressUpdate) => void;
  }
): Promise<AnalyzeFilesResult> {
  const startedAt = Date.now();
  const MAX_POLL_MS = 210_000;
  let consecutiveNetErrors = 0;

  while (Date.now() - startedAt < MAX_POLL_MS) {
    if (options?.signal?.aborted) {
      throw new Error('تم إلغاء العملية بناءً على طلبك.');
    }

    try {
      const fetchOnce = async (forceRefresh: boolean) => {
        const authHeaders = await getAuthHeaders({ requireAuth: true, forceRefresh });
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 18_000);
        const onExtAbort = () => controller.abort();
        options?.signal?.addEventListener('abort', onExtAbort, { once: true });
        try {
          return await fetch(`/api/ai/analyze-jobs/${encodeURIComponent(jobId)}`, {
            method: 'GET',
            headers: {
              Accept: 'application/json',
              ...authHeaders,
            },
            credentials: 'include',
            cache: 'no-store',
            signal: controller.signal,
          });
        } finally {
          clearTimeout(timer);
          options?.signal?.removeEventListener('abort', onExtAbort);
        }
      };

      let res = await fetchOnce(false);
      if (res.status === 401 && auth.currentUser) {
        res = await fetchOnce(true);
      }

      if (res.status === 404 || res.status === 403 || res.status === 400) {
        return await parseJsonResponse<AnalyzeFilesResult>(res, 'تعذر متابعة حالة تحليل الملف.');
      }

      if (!res.ok) {
        // Transient 502/503/504 from reverse proxy: keep polling seamlessly
        consecutiveNetErrors += 1;
        if (consecutiveNetErrors >= 8) {
          return await parseJsonResponse<AnalyzeFilesResult>(res, 'تعذر استلام نتيجة التحليل من الخادم.');
        }
        await sleepPoll(1800, options?.signal);
        continue;
      }

      const payload = (await res.json()) as {
        status?: 'running' | 'done' | 'error';
        stage?: string;
        elapsedSec?: number;
        messageAr?: string;
        messageEn?: string;
        analysis?: SourceAnalysis;
        tokensUsed?: number;
        filesSummary?: { name: string; mimeType: string; sizeBytes: number }[];
        error?: string;
        errorStatus?: number;
      };

      consecutiveNetErrors = 0;

      if (payload.status === 'done' && payload.analysis) {
        return {
          analysis: payload.analysis,
          tokensUsed: payload.tokensUsed ?? 0,
          filesSummary: Array.isArray(payload.filesSummary) ? payload.filesSummary : [],
        };
      }

      if (payload.status === 'error') {
        throw createHttpError(
          payload.error || 'تعذر تحليل الملف باستخدام الذكاء الاصطناعي.',
          payload.errorStatus || 500,
          { structuredServerError: true }
        );
      }

      options?.onProgress?.({
        stage: payload.stage || 'analyzing',
        elapsedSec: payload.elapsedSec ?? Math.round((Date.now() - startedAt) / 1000),
        messageAr: payload.messageAr,
        messageEn: payload.messageEn,
      });

      await sleepPoll(1500, options?.signal);
    } catch (err) {
      if (options?.signal?.aborted) {
        throw new Error('تم إلغاء العملية بناءً على طلبك.');
      }
      if (
        typeof err === 'object' &&
        err !== null &&
        'structuredServerError' in err &&
        (err as { structuredServerError?: boolean }).structuredServerError
      ) {
        throw err;
      }
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status?: unknown }).status)
          : 0;
      if (status === 400 || status === 401 || status === 403 || status === 404) {
        throw err;
      }
      consecutiveNetErrors += 1;
      if (consecutiveNetErrors >= 8) {
        throw new Error(
          'تعذر استعادة الاتصال بالخادم لاستلام نتيجة التحليل. يرجى التحقق من الإنترنت ثم الضغط على «إعادة المحاولة».'
        );
      }
      await sleepPoll(2000, options?.signal);
    }
  }

  throw createHttpError(
    'استغرق تحليل ملف PDF وقتًا أطول من المعتاد. يرجى تجربة تقسيم الملف أو الضغط على «إعادة المحاولة».',
    504,
    { structuredServerError: true }
  );
}

export async function apiAnalyzeChunkedSession(
  uploadId: string,
  fileCount: number,
  metadata: Partial<NewProjectFormInput>,
  options?: {
    signal?: AbortSignal;
    onProgress?: (update: AnalyzeProgressUpdate) => void;
  }
): Promise<AnalyzeFilesResult> {
  const cleanMeta = sanitizeMetadataPayload(metadata);

  const startAsyncChunkedJob = async (): Promise<Response> => {
    const body = JSON.stringify({
      uploadId,
      fileCount,
      metadata: cleanMeta,
    });
    return await requestWithResilience('/api/ai/analyze-chunked-job', {
      method: 'POST',
      requireAuth: true,
      isJson: true,
      buildBody: () => body,
      networkErrorArabic: 'تعذر إرسال طلب بدء تحليل الملف. يرجى التحقق من الاتصال ثم إعادة المحاولة.',
      timeoutErrorArabic: 'استغرق بدء تحليل الملف وقتًا أطول من المعتاد. يرجى إعادة المحاولة.',
      timeoutMs: 35_000,
      retries: 2,
      signal: options?.signal,
    });
  };

  const executeStreamOnce = async (forceRefreshToken: boolean): Promise<Response> => {
    const authHeaders = await getAuthHeaders({ requireAuth: true, forceRefresh: forceRefreshToken });
    const controller = new AbortController();
    let timedOut = false;
    const headerTimer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 120_000);

    const onExternalAbort = () => controller.abort();
    if (options?.signal) {
      if (options.signal.aborted) {
        clearTimeout(headerTimer);
        throw new Error('تم إلغاء العملية بناءً على طلبك.');
      }
      options.signal.addEventListener('abort', onExternalAbort, { once: true });
    }

    try {
      return await fetch('/api/ai/analyze-chunked-stream', {
        method: 'POST',
        headers: {
          Accept: 'application/x-ndjson, application/json',
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({
          uploadId,
          fileCount,
          metadata: cleanMeta,
        }),
        credentials: 'include',
        signal: controller.signal,
      });
    } catch (err) {
      if (options?.signal?.aborted) {
        throw new Error('تم إلغاء العملية بناءً على طلبك.');
      }
      if (timedOut) {
        const timeoutErr = new Error('STREAM_UPLOAD_TIMEOUT');
        timeoutErr.name = 'RequestTimeoutError';
        throw timeoutErr;
      }
      throw err;
    } finally {
      clearTimeout(headerTimer);
      options?.signal?.removeEventListener('abort', onExternalAbort);
    }
  };

  return runTrackedAiCall(
    'analyze-files',
    'ai_analysis',
    async () => {
      // Primary: resilient async background job + lightweight short-polling (never drops mid-stream)
      const jobRes = await startAsyncChunkedJob();

      if (jobRes.status !== 404) {
        const started = await parseJsonResponse<{
          jobId: string;
          stage?: string;
          messageAr?: string;
          messageEn?: string;
        }>(jobRes, 'تعذر بدء تحليل الملف المرفوع.');
        options?.onProgress?.({
          stage: started.stage || 'uploaded',
          elapsedSec: 0,
          messageAr: started.messageAr || 'اكتمل تجميع أجزاء الملف، جارٍ التحليل...',
          messageEn: started.messageEn || 'Chunks assembled, analyzing...',
        });
        const data = await pollAnalyzeJob(started.jobId, options);
        recordDailyAiUsage(auth.currentUser?.uid, 'regenerate', data.tokensUsed);
        return data;
      }

      // Fallback only if server doesn't expose async job route
      let res = await executeStreamOnce(false);
      if (res.status === 401 && auth.currentUser) {
        res = await executeStreamOnce(true);
      }
      const data = await consumeAnalyzeNdjsonResponse(res, options);
      recordDailyAiUsage(auth.currentUser?.uid, 'regenerate', data.tokensUsed);
      return data;
    },
    { fileCount, chunked: true }
  );
}

type AnalyzeFilesResult = {
  analysis: SourceAnalysis;
  tokensUsed: number;
  filesSummary: { name: string; mimeType: string; sizeBytes: number }[];
};

async function consumeAnalyzeNdjsonResponse(
  res: Response,
  options?: {
    signal?: AbortSignal;
    onProgress?: (update: AnalyzeProgressUpdate) => void;
  }
): Promise<AnalyzeFilesResult> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!res.ok) {
    return await parseJsonResponse<AnalyzeFilesResult>(res, 'تعذر تحليل الملفات.');
  }

  if (contentType.includes('text/html')) {
    throw createHttpError(
      'انتهت جلسة الاتصال بخادم التطبيق مؤقتًا. يرجى تحديث الصفحة (Refresh) ثم إعادة المحاولة.',
      503
    );
  }

  if (!res.body || contentType.includes('application/json')) {
    return await parseJsonResponse<AnalyzeFilesResult>(res, 'تعذر تحليل الملفات.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  const streamState: {
    result: AnalyzeFilesResult | null;
    error: { message: string; status?: number } | null;
  } = {
    result: null,
    error: null,
  };

  const processLine = (rawLine: string) => {
    const trimmed = rawLine.trim();
    if (!trimmed) return;
    try {
      const evt = JSON.parse(trimmed) as {
        type?: string;
        stage?: string;
        elapsedSec?: number;
        messageAr?: string;
        messageEn?: string;
        analysis?: SourceAnalysis;
        tokensUsed?: number;
        filesSummary?: { name: string; mimeType: string; sizeBytes: number }[];
        error?: string;
        status?: number;
      };
      if (evt.type === 'progress') {
        options?.onProgress?.({
          stage: evt.stage,
          elapsedSec: evt.elapsedSec,
          messageAr: evt.messageAr,
          messageEn: evt.messageEn,
        });
      } else if (evt.type === 'result' && evt.analysis) {
        streamState.result = {
          analysis: evt.analysis,
          tokensUsed: evt.tokensUsed ?? 0,
          filesSummary: Array.isArray(evt.filesSummary) ? evt.filesSummary : [],
        };
      } else if (evt.type === 'error') {
        streamState.error = {
          message: evt.error || 'تعذر تحليل الملفات.',
          status: evt.status,
        };
      }
    } catch {
      // Ignore partial or non-JSON keepalive lines
    }
  };

  try {
    while (true) {
      if (options?.signal?.aborted) {
        await reader.cancel().catch(() => {});
        throw new Error('تم إلغاء العملية بناءً على طلبك.');
      }
      // 45s per-chunk inactivity watchdog (heartbeats arrive every 2.5s while server is healthy)
      let idleTimer: ReturnType<typeof setTimeout> | undefined;
      const chunk = await Promise.race([
        reader.read(),
        new Promise<never>((_, reject) => {
          idleTimer = setTimeout(() => {
            const err = new Error('STREAM_IDLE_TIMEOUT');
            err.name = 'RequestTimeoutError';
            reject(err);
          }, 45_000);
        }),
      ]).finally(() => {
        if (idleTimer) clearTimeout(idleTimer);
      });

      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        processLine(line);
      }
    }
    if (buffer.trim()) {
      processLine(buffer);
    }
  } finally {
    reader.releaseLock();
  }

  if (streamState.error) {
    throw createHttpError(streamState.error.message, streamState.error.status || 500, {
      structuredServerError: true,
    });
  }
  if (!streamState.result) {
    throw new Error('انقطع الاتصال قبل اكتمال استلام نتيجة التحليل.');
  }
  return streamState.result;
}

async function runAnalyzeStreamRequest(
  files: File[],
  cleanMeta: Partial<NewProjectFormInput>,
  options?: {
    signal?: AbortSignal;
    onProgress?: (update: AnalyzeProgressUpdate) => void;
  }
): Promise<AnalyzeFilesResult> {
  const executeStreamOnce = async (forceRefreshToken: boolean): Promise<Response> => {
    const authHeaders = await getAuthHeaders({ requireAuth: true, forceRefresh: forceRefreshToken });
    const formData = new FormData();
    files.forEach((f) => formData.append('files', f, f.name));
    formData.append('metadata', JSON.stringify(cleanMeta));

    const controller = new AbortController();
    let timedOut = false;
    // Generous 160s upload + headers ceiling (once headers arrive, stream heartbeats keep it alive)
    const uploadTimer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 160_000);

    const onExternalAbort = () => controller.abort();
    if (options?.signal) {
      if (options.signal.aborted) {
        clearTimeout(uploadTimer);
        throw new Error('تم إلغاء العملية بناءً على طلبك.');
      }
      options.signal.addEventListener('abort', onExternalAbort, { once: true });
    }

    try {
      return await fetch('/api/ai/analyze-stream', {
        method: 'POST',
        headers: {
          Accept: 'application/x-ndjson, application/json',
          ...authHeaders,
        },
        body: formData,
        credentials: 'include',
        signal: controller.signal,
      });
    } catch (err) {
      if (options?.signal?.aborted) {
        throw new Error('تم إلغاء العملية بناءً على طلبك.');
      }
      if (timedOut) {
        const timeoutErr = new Error('STREAM_UPLOAD_TIMEOUT');
        timeoutErr.name = 'RequestTimeoutError';
        throw timeoutErr;
      }
      throw err;
    } finally {
      clearTimeout(uploadTimer);
      options?.signal?.removeEventListener('abort', onExternalAbort);
    }
  };

  let res = await executeStreamOnce(false);
  if (res.status === 401 && auth.currentUser) {
    res = await executeStreamOnce(true);
  }

  return consumeAnalyzeNdjsonResponse(res, options);
}

async function runChunkedAnalyzeStreamRequest(
  files: File[],
  cleanMeta: Partial<NewProjectFormInput>,
  options?: {
    signal?: AbortSignal;
    onProgress?: (update: AnalyzeProgressUpdate) => void;
    uploadSession?: ChunkedUploadSessionState;
  }
): Promise<AnalyzeFilesResult> {
  const fingerprint = files.map((f) => `${f.name}:${f.size}:${f.lastModified}`).join('|');
  const session: ChunkedUploadSessionState =
    options?.uploadSession && options.uploadSession.fingerprint === fingerprint
      ? options.uploadSession
      : {
          uploadId: generateUploadSessionId(),
          fingerprint,
          uploadedChunks: new Set<string>(),
        };

  // Keep caller's session reference synchronized so manual Retry resumes from the exact missing chunk
  if (options?.uploadSession) {
    options.uploadSession.uploadId = session.uploadId;
    options.uploadSession.fingerprint = session.fingerprint;
    options.uploadSession.uploadedChunks = session.uploadedChunks;
  }

  const filePlans = files.map((file, fileIndex) => {
    const totalChunks = Math.max(1, Math.ceil(file.size / CHUNK_SIZE_BYTES));
    return { file, fileIndex, totalChunks };
  });
  const totalChunksAll = filePlans.reduce((sum, p) => sum + p.totalChunks, 0);

  const uploadMissingChunks = async (onlySpecific?: Set<string>) => {
    let completedCount = session.uploadedChunks.size;
    for (const plan of filePlans) {
      for (let chunkIndex = 0; chunkIndex < plan.totalChunks; chunkIndex++) {
        if (options?.signal?.aborted) {
          throw new Error('تم إلغاء العملية بناءً على طلبك.');
        }
        const chunkKey = `${plan.fileIndex}:${chunkIndex}`;
        if (onlySpecific && !onlySpecific.has(chunkKey)) continue;
        if (!onlySpecific && session.uploadedChunks.has(chunkKey)) continue;

        const start = chunkIndex * CHUNK_SIZE_BYTES;
        const end = Math.min(plan.file.size, start + CHUNK_SIZE_BYTES);
        const slice = plan.file.slice(start, end);
        const chunkBase64 = await blobToBase64(slice);

        const pctBefore = Math.min(99, Math.round((completedCount / Math.max(1, totalChunksAll)) * 100));
        options?.onProgress?.({
          stage: 'uploading_chunks',
          chunked: true,
          uploadedChunks: completedCount,
          totalChunks: totalChunksAll,
          uploadPercent: pctBefore,
          messageAr: `جارٍ رفع الملف على أجزاء (${completedCount + 1} من ${totalChunksAll}) لضمان الاستقرار...`,
          messageEn: `Uploading file chunk ${completedCount + 1} of ${totalChunksAll}...`,
        });

        const chunkPayload = JSON.stringify({
          uploadId: session.uploadId,
          fileIndex: plan.fileIndex,
          fileName: plan.file.name || `lesson_${plan.fileIndex + 1}`,
          mimeType: plan.file.type || '',
          chunkIndex,
          totalChunks: plan.totalChunks,
          totalBytes: plan.file.size,
          chunkBase64,
        });

        try {
          const chunkRes = await requestWithResilience('/api/ai/upload-chunk', {
            method: 'POST',
            requireAuth: true,
            isJson: true,
            buildBody: () => chunkPayload,
            networkErrorArabic:
              completedCount > 0
                ? `انقطع الاتصال مؤقتًا بعد رفع ${completedCount} من ${totalChunksAll} أجزاء. اضغط «إعادة المحاولة الآن» للمتابعة من حيث توقفت.`
                : 'تعذر الاتصال بالخادم لبدء رفع أجزاء الملف. تحقق من الشبكة ثم اضغط «إعادة المحاولة الآن».',
            timeoutErrorArabic:
              completedCount > 0
                ? `بطء في الشبكة بعد رفع ${completedCount} من ${totalChunksAll} أجزاء. اضغط «إعادة المحاولة الآن» لإكمال الأجزاء المتبقية.`
                : 'الشبكة بطيئة جدًا أثناء رفع جزء الملف. اضغط «إعادة المحاولة الآن» للمحاولة مجددًا.',
            timeoutMs: 32_000,
            retries: 2,
            signal: options?.signal,
          });
          await parseJsonResponse<{ ok: boolean }>(chunkRes, 'تعذر حفظ جزء من الملف على الخادم.');
        } catch (chunkErr) {
          // Propagate chunked network/server error directly so the user gets manual Resume/Retry
          if (chunkErr instanceof Error && !('structuredServerError' in chunkErr)) {
            const tagged = chunkErr as StructuredHttpError;
            tagged.structuredServerError = true;
            tagged.code = 'CHUNK_UPLOAD_INTERRUPTED';
          }
          throw chunkErr;
        }

        session.uploadedChunks.add(chunkKey);
        completedCount = session.uploadedChunks.size;
        const pctAfter = Math.min(100, Math.round((completedCount / Math.max(1, totalChunksAll)) * 100));
        options?.onProgress?.({
          stage: 'uploading_chunks',
          chunked: true,
          uploadedChunks: completedCount,
          totalChunks: totalChunksAll,
          uploadPercent: pctAfter,
          messageAr:
            completedCount >= totalChunksAll
              ? 'اكتمل رفع جميع أجزاء الملف بنجاح، جارٍ بدء التحليل...'
              : `تم رفع ${completedCount} من ${totalChunksAll} أجزاء (${pctAfter}%)...`,
          messageEn:
            completedCount >= totalChunksAll
              ? 'All file chunks uploaded, starting analysis...'
              : `Uploaded ${completedCount} of ${totalChunksAll} chunks (${pctAfter}%)...`,
        });
      }
    }
  };

  const startChunkedAnalysisJob = async (): Promise<Response> => {
    const body = JSON.stringify({
      uploadId: session.uploadId,
      fileCount: files.length,
      metadata: cleanMeta,
    });
    return await requestWithResilience('/api/ai/analyze-chunked-job', {
      method: 'POST',
      requireAuth: true,
      isJson: true,
      buildBody: () => body,
      networkErrorArabic: 'تعذر إرسال طلب بدء تحليل الملف. يرجى إعادة المحاولة.',
      timeoutErrorArabic: 'استغرق بدء تحليل الملف وقتًا أطول من المعتاد. يرجى إعادة المحاولة.',
      timeoutMs: 35_000,
      retries: 2,
      signal: options?.signal,
    });
  };

  await uploadMissingChunks();

  let res = await startChunkedAnalysisJob();

  // Auto-heal expired session (410) or partial missing chunks (409) seamlessly once
  if (res.status === 410 || res.status === 409) {
    const errPayload = (await res.json().catch(() => ({}))) as {
      code?: string;
      missingChunks?: Array<{ fileIndex: number; chunkIndex: number }>;
    };
    if (res.status === 410 || errPayload.code === 'UPLOAD_SESSION_EXPIRED') {
      session.uploadId = generateUploadSessionId();
      session.uploadedChunks.clear();
      await uploadMissingChunks();
    } else if (Array.isArray(errPayload.missingChunks) && errPayload.missingChunks.length > 0) {
      const missingKeys = new Set<string>();
      for (const m of errPayload.missingChunks) {
        const k = `${m.fileIndex}:${m.chunkIndex}`;
        session.uploadedChunks.delete(k);
        missingKeys.add(k);
      }
      await uploadMissingChunks(missingKeys);
    }
    res = await startChunkedAnalysisJob();
  }

  const started = await parseJsonResponse<{
    jobId: string;
    stage?: string;
    messageAr?: string;
    messageEn?: string;
  }>(res, 'تعذر بدء تحليل الملفات.');
  options?.onProgress?.({
    stage: started.stage || 'uploaded',
    elapsedSec: 0,
    messageAr: started.messageAr || 'اكتمل تجميع أجزاء الملف، جارٍ التحليل...',
    messageEn: started.messageEn || 'Chunks assembled, analyzing...',
  });

  const result = await pollAnalyzeJob(started.jobId, options);
  // Clear client resume cache only once analysis succeeds
  session.uploadedChunks.clear();
  return result;
}

export async function apiAnalyzeFiles(
  files: File[],
  metadata: Partial<NewProjectFormInput>,
  options?: {
    signal?: AbortSignal;
    onProgress?: (update: AnalyzeProgressUpdate) => void;
    preferChunked?: boolean;
    uploadSession?: ChunkedUploadSessionState;
  }
): Promise<AnalyzeFilesResult> {
  const cleanMeta = sanitizeMetadataPayload(metadata);

  const runClassicMultipart = async (): Promise<AnalyzeFilesResult> => {
    const res = await requestWithResilience('/api/ai/analyze', {
      method: 'POST',
      requireAuth: true,
      isJson: false,
      buildBody: () => {
        const formData = new FormData();
        files.forEach((f) => formData.append('files', f, f.name));
        formData.append('metadata', JSON.stringify(cleanMeta));
        return formData;
      },
      networkErrorArabic:
        'تعذر الاتصال بالخادم أثناء تحليل ملف الدرس (الخطوة 1 من 2). يرجى التحقق من اتصال الإنترنت ثم إعادة المحاولة.',
      timeoutErrorArabic:
        'استغرق تحليل ملف الدرس وقتًا أطول من المعتاد. يرجى تجربة تقسيم ملف PDF إلى صفحات أقل أو إعادة المحاولة.',
      timeoutMs: 140_000,
      retries: 1,
      signal: options?.signal,
    });
    return parseJsonResponse<AnalyzeFilesResult>(res, 'تعذر تحليل الملفات.');
  };

  const runJsonFallback = async (): Promise<AnalyzeFilesResult> => {
    const encodedFiles = await Promise.all(
      files.map(async (f) => ({
        name: f.name || 'lesson_file',
        mimeType: f.type || '',
        dataBase64: await fileToBase64(f),
      }))
    );
    const jsonBody = JSON.stringify({
      metadata: cleanMeta,
      files: encodedFiles,
    });
    const res = await requestWithResilience('/api/ai/analyze-json', {
      method: 'POST',
      requireAuth: true,
      isJson: true,
      buildBody: () => jsonBody,
      networkErrorArabic:
        'تعذر الاتصال بالخادم أثناء تحليل ملف الدرس (الخطوة 1 من 2). يرجى التحقق من اتصال الإنترنت ثم إعادة المحاولة.',
      timeoutErrorArabic:
        'استغرق تحليل ملف الدرس وقتًا أطول من المعتاد. يرجى تجربة تقسيم ملف PDF إلى صفحات أقل أو إعادة المحاولة.',
      timeoutMs: 140_000,
      retries: 1,
      signal: options?.signal,
    });
    return parseJsonResponse<AnalyzeFilesResult>(res, 'تعذر تحليل الملفات.');
  };

  const getErrStatus = (err: unknown): number | undefined =>
    typeof err === 'object' &&
    err !== null &&
    'status' in err &&
    typeof (err as { status?: unknown }).status === 'number'
      ? (err as { status: number }).status
      : undefined;

  const isStructuredServerError = (err: unknown): boolean =>
    typeof err === 'object' &&
    err !== null &&
    'structuredServerError' in err &&
    Boolean((err as { structuredServerError?: boolean }).structuredServerError);

  const shouldStopFallback = (err: unknown, allow400Fallback: boolean): boolean => {
    const status = getErrStatus(err);
    if (status === 401 || status === 403 || status === 413 || status === 429) {
      return true;
    }
    // If our backend explicitly returned a structured JSON/NDJSON error (e.g., 503 AI busy, 504 AI timeout,
    // 500 server error, or interrupted chunk upload), do NOT fire 4 redundant full-file fallback uploads!
    if (isStructuredServerError(err)) {
      if (allow400Fallback && status === 400) return false;
      return true;
    }
    return false;
  };

  return runTrackedAiCall(
    'analyze-files',
    'ai_analysis',
    async () => {
      const totalBytes = files.reduce((sum, f) => sum + (f.size || 0), 0);
      const shouldUseChunked =
        files.length > 0 &&
        totalBytes > 0 &&
        (totalBytes >= CHUNK_UPLOAD_THRESHOLD_BYTES ||
          (Boolean(options?.preferChunked) && totalBytes >= WEAK_NET_CHUNK_THRESHOLD_BYTES));

      // Strategy 0: Resumable Chunked Upload + NDJSON Stream for large files or weak connections
      if (shouldUseChunked) {
        try {
          const data = await runChunkedAnalyzeStreamRequest(files, cleanMeta, options);
          recordDailyAiUsage(auth.currentUser?.uid, 'regenerate', data.tokensUsed);
          return data;
        } catch (chunkedErr) {
          if (options?.signal?.aborted) throw chunkedErr;
          // Stop immediately on structured backend errors or partial chunk interruptions so user can Resume cleanly
          if (shouldStopFallback(chunkedErr, false)) {
            throw chunkedErr;
          }
          // Fall through to standard stream only if proxy rejected the chunked route itself (e.g., 404/non-JSON 502)
        }
      }

      // Strategy 1: Resilient Async Background Job + Short Polling (eliminates long-lived HTTP stream drops)
      try {
        options?.onProgress?.({
          stage: 'uploading',
          messageAr: 'جارٍ رفع ملف الدرس بأمان إلى الخادم...',
          messageEn: 'Uploading lesson file safely to server...',
        });
        const jobRes = await requestWithResilience('/api/ai/analyze-job', {
          method: 'POST',
          requireAuth: true,
          isJson: false,
          buildBody: () => {
            const formData = new FormData();
            files.forEach((f) => formData.append('files', f, f.name));
            formData.append('metadata', JSON.stringify(cleanMeta));
            return formData;
          },
          networkErrorArabic: 'تعذر رفع الملف إلى الخادم. يرجى التحقق من اتصال الإنترنت ثم إعادة المحاولة.',
          timeoutErrorArabic: 'استغرق رفع ملف الدرس وقتًا أطول من المعتاد. يرجى إعادة المحاولة.',
          timeoutMs: 65_000,
          retries: 2,
          signal: options?.signal,
        });
        if (jobRes.status !== 404) {
          const started = await parseJsonResponse<{
            jobId: string;
            stage?: string;
            messageAr?: string;
            messageEn?: string;
          }>(jobRes, 'تعذر رفع وبدء تحليل ملف الدرس.');
          options?.onProgress?.({
            stage: started.stage || 'uploaded',
            elapsedSec: 0,
            messageAr: started.messageAr,
            messageEn: started.messageEn,
          });
          const data = await pollAnalyzeJob(started.jobId, options);
          recordDailyAiUsage(auth.currentUser?.uid, 'regenerate', data.tokensUsed);
          return data;
        }
        const data = await runAnalyzeStreamRequest(files, cleanMeta, options);
        recordDailyAiUsage(auth.currentUser?.uid, 'regenerate', data.tokensUsed);
        return data;
      } catch (streamErr) {
        if (options?.signal?.aborted) throw streamErr;
        if (shouldStopFallback(streamErr, true)) {
          throw streamErr;
        }
        const streamStatus = getErrStatus(streamErr);
        // On a 400 validation error from multipart, try JSON fallback if files > 0 (mobile WebView multipart quirk)
        const shouldSkipClassicMultipart = streamStatus === 400;

        // Strategy 2: Classic Multipart endpoint (auto-recovery only if streaming transport was dropped/buffered)
        if (!shouldSkipClassicMultipart) {
          try {
            options?.onProgress?.({
              stage: 'retrying',
              messageAr: 'جارٍ إكمال التحليل تلقائيًا عبر المسار الاحتياطي السريع...',
              messageEn: 'Completing analysis automatically via backup channel...',
            });
            const data = await runClassicMultipart();
            recordDailyAiUsage(auth.currentUser?.uid, 'regenerate', data.tokensUsed);
            return data;
          } catch (classicErr) {
            if (options?.signal?.aborted) throw classicErr;
            if (shouldStopFallback(classicErr, true)) {
              throw classicErr;
            }
            if (files.length === 0 || totalBytes <= 0 || totalBytes > 11 * 1024 * 1024) {
              throw classicErr;
            }
          }
        }

        // Strategy 3: Mobile-resilient Base64 JSON upload
        if (files.length > 0 && totalBytes > 0 && totalBytes <= 11 * 1024 * 1024) {
          options?.onProgress?.({
            stage: 'retrying',
            messageAr: 'جارٍ استخدام مسار الرفع المرن للهواتف لإتمام العملية بنجاح...',
            messageEn: 'Using resilient mobile upload channel to complete smoothly...',
          });
          const fallbackData = await runJsonFallback();
          recordDailyAiUsage(auth.currentUser?.uid, 'regenerate', fallbackData.tokensUsed);
          return fallbackData;
        }

        throw streamErr;
      }
    },
    { fileCount: files.length }
  );
}

export type GeneratedPackageResult = {
  lessonPlan?: LessonPlan;
  interactiveLesson?: InteractiveLesson;
  presentation?: PresentationDeck;
  questionBank?: QuestionBankItem[];
  electronicCompetition?: ElectronicCompetition;
  educationalGame?: EducationalGame;
  educationalReel?: EducationalReel;
  qualityAudit?: QualityAudit;
  tokensUsed: number;
};

async function runGeneratePackageStreamRequest(
  payload: string,
  options?: {
    signal?: AbortSignal;
    onProgress?: (update: AnalyzeProgressUpdate) => void;
  }
): Promise<GeneratedPackageResult> {
  const executeStreamOnce = async (forceRefreshToken: boolean): Promise<Response> => {
    const authHeaders = await getAuthHeaders({ requireAuth: true, forceRefresh: forceRefreshToken });
    const controller = new AbortController();
    let timedOut = false;
    const headerTimer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 150_000);

    const onExternalAbort = () => controller.abort();
    if (options?.signal) {
      if (options.signal.aborted) {
        clearTimeout(headerTimer);
        throw new Error('تم إلغاء العملية بناءً على طلبك.');
      }
      options.signal.addEventListener('abort', onExternalAbort, { once: true });
    }

    try {
      return await fetch('/api/ai/generate-package-stream', {
        method: 'POST',
        headers: {
          Accept: 'application/x-ndjson, application/json',
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: payload,
        credentials: 'include',
        signal: controller.signal,
      });
    } catch (err) {
      if (options?.signal?.aborted) {
        throw new Error('تم إلغاء العملية بناءً على طلبك.');
      }
      if (timedOut) {
        const timeoutErr = new Error('PACKAGE_STREAM_TIMEOUT');
        timeoutErr.name = 'RequestTimeoutError';
        throw timeoutErr;
      }
      throw err;
    } finally {
      clearTimeout(headerTimer);
      options?.signal?.removeEventListener('abort', onExternalAbort);
    }
  };

  let res = await executeStreamOnce(false);
  if (res.status === 401 && auth.currentUser) {
    res = await executeStreamOnce(true);
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!res.ok) {
    return await parseJsonResponse<GeneratedPackageResult>(res, 'تعذر توليد الحزمة التعليمية.');
  }
  if (contentType.includes('text/html')) {
    throw createHttpError(
      'انتهت جلسة الاتصال بخادم التطبيق مؤقتًا. يرجى تحديث الصفحة (Refresh) ثم إعادة المحاولة.',
      503
    );
  }
  if (!res.body || contentType.includes('application/json')) {
    return await parseJsonResponse<GeneratedPackageResult>(res, 'تعذر توليد الحزمة التعليمية.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  const streamState: {
    result: GeneratedPackageResult | null;
    error: { message: string; status?: number } | null;
  } = {
    result: null,
    error: null,
  };

  const processLine = (rawLine: string) => {
    const trimmed = rawLine.trim();
    if (!trimmed) return;
    try {
      const evt = JSON.parse(trimmed) as {
        type?: string;
        stage?: string;
        elapsedSec?: number;
        messageAr?: string;
        messageEn?: string;
        package?: GeneratedPackageResult;
        error?: string;
        status?: number;
      };
      if (evt.type === 'progress') {
        options?.onProgress?.({
          stage: evt.stage,
          elapsedSec: evt.elapsedSec,
          messageAr: evt.messageAr,
          messageEn: evt.messageEn,
        });
      } else if (evt.type === 'result' && evt.package) {
        streamState.result = evt.package;
      } else if (evt.type === 'error') {
        streamState.error = {
          message: evt.error || 'تعذر توليد الحزمة التعليمية.',
          status: evt.status,
        };
      }
    } catch {
      // Ignore partial or non-JSON keepalive lines
    }
  };

  try {
    while (true) {
      if (options?.signal?.aborted) {
        await reader.cancel().catch(() => {});
        throw new Error('تم إلغاء العملية بناءً على طلبك.');
      }
      let idleTimer: ReturnType<typeof setTimeout> | undefined;
      const chunk = await Promise.race([
        reader.read(),
        new Promise<never>((_, reject) => {
          idleTimer = setTimeout(() => {
            const err = new Error('PACKAGE_STREAM_IDLE_TIMEOUT');
            err.name = 'RequestTimeoutError';
            reject(err);
          }, 45_000);
        }),
      ]).finally(() => {
        if (idleTimer) clearTimeout(idleTimer);
      });

      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        processLine(line);
      }
    }
    if (buffer.trim()) {
      processLine(buffer);
    }
  } finally {
    reader.releaseLock();
  }

  if (streamState.error) {
    throw createHttpError(streamState.error.message, streamState.error.status || 500, {
      structuredServerError: true,
    });
  }
  if (!streamState.result) {
    throw new Error('انقطع الاتصال قبل اكتمال استلام الحزمة التعليمية.');
  }
  return streamState.result;
}

export async function apiGeneratePackage(
  form: NewProjectFormInput,
  analysis: SourceAnalysis,
  options?: {
    signal?: AbortSignal;
    onProgress?: (update: AnalyzeProgressUpdate) => void;
    requestedOutputs?: RequestedLessonOutput[];
  }
): Promise<GeneratedPackageResult> {
  const sanitized = sanitizeMetadataPayload(form);
  const safeForm: NewProjectFormInput = {
    title: sanitized.title || analysis.suggestedTitle?.trim().slice(0, 200) || 'درس جديد',
    subject: sanitized.subject || analysis.suggestedSubject?.trim().slice(0, 120) || 'التربية الدينية',
    stage: sanitized.stage || '',
    grade: sanitized.grade || '',
    semester: sanitized.semester || '',
    durationMinutes: sanitized.durationMinutes || 35,
    studentLevel: sanitized.studentLevel || 'متوسط',
    language: sanitized.language || 'ar',
    lessonType: sanitized.lessonType || '',
    requestedSlides: sanitized.requestedSlides || 12,
    interactivityLevel: sanitized.interactivityLevel || 'متوسط',
    teachingStyle: sanitized.teachingStyle || 'التعلم النشط',
    rawTextNotes: sanitized.rawTextNotes || '',
  };

  const payload = JSON.stringify({
    form: safeForm,
    analysis,
    ...(options?.requestedOutputs && options.requestedOutputs.length > 0
      ? { requestedOutputs: options.requestedOutputs }
      : {}),
  });

  const getErrStatus = (err: unknown): number | undefined =>
    typeof err === 'object' &&
    err !== null &&
    'status' in err &&
    typeof (err as { status?: unknown }).status === 'number'
      ? (err as { status: number }).status
      : undefined;

  const isStructuredErr = (err: unknown): boolean =>
    typeof err === 'object' &&
    err !== null &&
    'structuredServerError' in err &&
    Boolean((err as { structuredServerError?: boolean }).structuredServerError);

  const pollPackageJob = async (jobId: string): Promise<GeneratedPackageResult> => {
    const startedAt = Date.now();
    const MAX_POLL_MS = 220_000;
    let consecutiveNetErrors = 0;

    while (Date.now() - startedAt < MAX_POLL_MS) {
      if (options?.signal?.aborted) {
        throw new Error('تم إلغاء العملية بناءً على طلبك.');
      }

      try {
        const fetchOnce = async (forceRefresh: boolean) => {
          const authHeaders = await getAuthHeaders({ requireAuth: true, forceRefresh });
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 18_000);
          const onExtAbort = () => controller.abort();
          options?.signal?.addEventListener('abort', onExtAbort, { once: true });
          try {
            return await fetch(`/api/ai/package-jobs/${encodeURIComponent(jobId)}`, {
              method: 'GET',
              headers: {
                Accept: 'application/json',
                ...authHeaders,
              },
              credentials: 'include',
              cache: 'no-store',
              signal: controller.signal,
            });
          } finally {
            clearTimeout(timer);
            options?.signal?.removeEventListener('abort', onExtAbort);
          }
        };

        let res = await fetchOnce(false);
        if (res.status === 401 && auth.currentUser) {
          res = await fetchOnce(true);
        }

        if (res.status === 404 || res.status === 403 || res.status === 400) {
          return await parseJsonResponse<GeneratedPackageResult>(res, 'تعذر متابعة توليد الحزمة التعليمية.');
        }

        if (!res.ok) {
          consecutiveNetErrors += 1;
          if (consecutiveNetErrors >= 8) {
            return await parseJsonResponse<GeneratedPackageResult>(res, 'تعذر استلام الحزمة التعليمية من الخادم.');
          }
          await sleepPoll(1800, options?.signal);
          continue;
        }

        const data = (await res.json()) as {
          status?: 'running' | 'done' | 'error';
          stage?: string;
          elapsedSec?: number;
          messageAr?: string;
          messageEn?: string;
          package?: GeneratedPackageResult;
          error?: string;
          errorStatus?: number;
        };

        consecutiveNetErrors = 0;

        if (data.status === 'done' && data.package) {
          return data.package;
        }

        if (data.status === 'error') {
          throw createHttpError(
            data.error || 'تعذر توليد الحزمة التعليمية.',
            data.errorStatus || 500,
            { structuredServerError: true }
          );
        }

        options?.onProgress?.({
          stage: data.stage || 'generating',
          elapsedSec: data.elapsedSec ?? Math.round((Date.now() - startedAt) / 1000),
          messageAr: data.messageAr,
          messageEn: data.messageEn,
        });

        await sleepPoll(1800, options?.signal);
      } catch (err) {
        if (options?.signal?.aborted) {
          throw new Error('تم إلغاء العملية بناءً على طلبك.');
        }
        if (isStructuredErr(err)) {
          throw err;
        }
        const st = getErrStatus(err);
        if (st === 400 || st === 401 || st === 403 || st === 404) {
          throw err;
        }
        consecutiveNetErrors += 1;
        if (consecutiveNetErrors >= 8) {
          throw new Error(
            'تعذر استعادة الاتصال بالخادم لاستلام الحزمة التعليمية. تم حفظ نتيجة التحليل ويمكنك الضغط على «توليد» للمتابعة.'
          );
        }
        await sleepPoll(2000, options?.signal);
      }
    }

    throw createHttpError(
      'استغرق توليد الحزمة التعليمية وقتًا أطول من المعتاد. اضغط «توليد» مرة أخرى للمتابعة دون إعادة رفع الملف.',
      504,
      { structuredServerError: true }
    );
  };

  return runTrackedAiCall(
    'generate-package',
    'ai_generation',
    async () => {
      // Strategy 0 (Primary): Resilient Async Background Job + Short Polling (immune to Cloud Run / mobile stream drops)
      try {
        const jobRes = await requestWithResilience('/api/ai/generate-package-job', {
          method: 'POST',
          requireAuth: true,
          isJson: true,
          buildBody: () => payload,
          networkErrorArabic:
            'تعذر الاتصال بالخادم لبدء بناء الحزمة التعليمية. تم حفظ نتيجة التحليل ويمكنك إعادة المحاولة فورًا.',
          timeoutErrorArabic:
            'استغرق بدء توليد الحزمة وقتًا أطول من المعتاد. يرجى إعادة المحاولة.',
          timeoutMs: 35_000,
          retries: 2,
          signal: options?.signal,
        });

        if (jobRes.status !== 404) {
          const started = await parseJsonResponse<{
            jobId: string;
            stage?: string;
            messageAr?: string;
            messageEn?: string;
          }>(jobRes, 'تعذر بدء توليد الحزمة التعليمية.');
          options?.onProgress?.({
            stage: started.stage || 'preparing',
            elapsedSec: 0,
            messageAr: started.messageAr,
            messageEn: started.messageEn,
          });
          const data = await pollPackageJob(started.jobId);
          recordDailyAiUsage(auth.currentUser?.uid, 'lesson', data.tokensUsed);
          return data;
        }
      } catch (jobErr) {
        if (options?.signal?.aborted) throw jobErr;
        const status = getErrStatus(jobErr);
        if (
          status === 400 ||
          status === 401 ||
          status === 403 ||
          status === 429 ||
          status === 503 ||
          status === 504 ||
          isStructuredErr(jobErr)
        ) {
          throw jobErr;
        }
      }

      // Strategy 1 (Fallback): Keepalive NDJSON Streaming Generation
      try {
        const data = await runGeneratePackageStreamRequest(payload, options);
        recordDailyAiUsage(auth.currentUser?.uid, 'lesson', data.tokensUsed);
        return data;
      } catch (streamErr) {
        if (options?.signal?.aborted) throw streamErr;
        const status = getErrStatus(streamErr);
        if (
          status === 400 ||
          status === 401 ||
          status === 403 ||
          status === 429 ||
          isStructuredErr(streamErr)
        ) {
          throw streamErr;
        }

        // Strategy 2: Automatic fallback to classic JSON POST if streaming was buffered/dropped
        options?.onProgress?.({
          stage: 'retrying',
          messageAr: 'جارٍ إكمال بناء الحزمة التعليمية عبر المسار الاحتياطي السريع...',
          messageEn: 'Completing lesson package via backup channel...',
        });
        const res = await requestWithResilience('/api/ai/generate-package', {
          method: 'POST',
          requireAuth: true,
          isJson: true,
          buildBody: () => payload,
          networkErrorArabic:
            'انقطع الاتصال بالخادم أثناء بناء خطة الدرس والعرض التقديمي (الخطوة 2 من 2). تم حفظ نتيجة التحليل ويمكنك الضغط على «توليد» للمتابعة مباشرة.',
          timeoutErrorArabic:
            'استغرق توليد الحزمة التعليمية وقتًا أطول من المعتاد. اضغط «توليد» مرة أخرى للمتابعة دون إعادة رفع الملف.',
          timeoutMs: 135_000,
          retries: 1,
          signal: options?.signal,
        });

        const data = await parseJsonResponse<GeneratedPackageResult>(res, 'تعذر توليد الحزمة التعليمية.');
        recordDailyAiUsage(auth.currentUser?.uid, 'lesson', data.tokensUsed);
        return data;
      }
    },
    { requestedSlides: safeForm.requestedSlides }
  );
}

export async function apiGeneratePresentation(
  form: NewProjectFormInput,
  analysis: SourceAnalysis
): Promise<{
  presentation: PresentationDeck;
  autoCorrections: string[];
  tokensUsed: number;
}> {
  const payload = JSON.stringify({ form: sanitizeMetadataPayload(form), analysis });
  return runTrackedAiCall('generate-presentation', 'ai_generation', async () => {
    const res = await requestWithResilience('/api/ai/generate-presentation', {
      method: 'POST',
      requireAuth: true,
      isJson: true,
      buildBody: () => payload,
      networkErrorArabic: 'تعذر الاتصال بالخادم أثناء إعادة توليد العرض التقديمي. يرجى إعادة المحاولة.',
      timeoutMs: 120_000,
      retries: 1,
    });

    const data = await parseJsonResponse<{
      presentation: PresentationDeck;
      autoCorrections: string[];
      tokensUsed: number;
    }>(res, 'تعذر توليد العرض التقديمي وفق القواعد المعتمدة.');
    recordDailyAiUsage(auth.currentUser?.uid, 'presentation', data.tokensUsed);
    return data;
  });
}

export async function apiGenerateSlideVisual(params: {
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
  const payload = JSON.stringify(params);
  return runTrackedAiCall('generate-slide-visual', 'ai_generation', async () => {
    const res = await requestWithResilience('/api/ai/generate-slide-visual', {
      method: 'POST',
      requireAuth: true,
      isJson: true,
      buildBody: () => payload,
      networkErrorArabic: 'تعذر الاتصال بالخادم أثناء توليد الرسم التوضيحي للشريحة.',
      timeoutMs: 90_000,
      retries: 1,
    });
    const data = await parseJsonResponse<{
      illustrationSvg: string;
      illustrationCaption: string;
      chartData?: SlideChartData;
      tokensUsed: number;
    }>(res, 'تعذر توليد الرسم التوضيحي لهذه الشريحة.');
    recordDailyAiUsage(auth.currentUser?.uid, 'presentation', data.tokensUsed);
    return data;
  });
}

export async function apiGenerateDeckVisuals(params: {
  slides: PresentationSlide[];
  subject: string;
  grade?: string;
  language: 'ar' | 'en';
  primaryColor?: string;
  accentColor?: string;
}): Promise<{
  slides: PresentationSlide[];
  generatedCount: number;
  tokensUsed: number;
}> {
  const payload = JSON.stringify(params);
  return runTrackedAiCall(
    'generate-deck-visuals',
    'ai_generation',
    async () => {
      const res = await requestWithResilience('/api/ai/generate-deck-visuals', {
        method: 'POST',
        requireAuth: true,
        isJson: true,
        buildBody: () => payload,
        networkErrorArabic: 'تعذر الاتصال بالخادم أثناء توليد الرسوم التوضيحية لجميع الشرائح.',
        timeoutMs: 120_000,
        retries: 1,
      });
      const data = await parseJsonResponse<{
        slides: PresentationSlide[];
        generatedCount: number;
        tokensUsed: number;
      }>(res, 'تعذر توليد الرسوم التوضيحية لجميع الشرائح.');
      recordDailyAiUsage(auth.currentUser?.uid, 'presentation', data.tokensUsed);
      return data;
    },
    { slideCount: params.slides.length }
  );
}

export async function apiRegenerateItem<T>(params: {
  elementType: 'slide' | 'objective' | 'activity' | 'question' | 'warmup' | 'prep_row';
  currentItem: T;
  instruction: string;
  lessonContext: { title: string; subject: string; grade: string; language: 'ar' | 'en'; summary?: string };
}): Promise<{ regeneratedItem: T; tokensUsed: number }> {
  const payload = JSON.stringify(params);
  return runTrackedAiCall(
    `regenerate-${params.elementType}`,
    'ai_generation',
    async () => {
      const res = await requestWithResilience('/api/ai/regenerate-item', {
        method: 'POST',
        requireAuth: true,
        isJson: true,
        buildBody: () => payload,
        networkErrorArabic: 'تعذر الاتصال بالخادم أثناء إعادة توليد العنصر.',
        timeoutMs: 90_000,
        retries: 1,
      });

      const data = await parseJsonResponse<{ regeneratedItem: T; tokensUsed: number }>(
        res,
        'تعذر إعادة توليد العنصر.'
      );
      recordDailyAiUsage(auth.currentUser?.uid, 'regenerate', data.tokensUsed);
      return data;
    },
    { elementType: params.elementType }
  );
}

export interface ApiGenerateCompetitionParams {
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

export function prepareCompetitionGenerationPayload(
  params: ApiGenerateCompetitionParams
): ApiGenerateCompetitionParams & {
  bloomLevels: CompetitionBloomLevel[];
  enforceShariaStandards: boolean;
  hideReferenceDocuments: boolean;
} {
  const bloomLevels = normalizeCompetitionBloomLevels(params.bloomLevels);
  const enforceShariaStandards = params.enforceShariaStandards !== false;
  const hideReferenceDocuments = params.hideReferenceDocuments !== false;

  const cleanText = (value: string): string =>
    hideReferenceDocuments ? stripCompetitionReferenceDocumentMentions(value) : value.trim();

  const cleanedInstruction = params.customInstruction
    ? cleanText(params.customInstruction)
    : undefined;

  return {
    ...params,
    title: cleanText(params.title) || params.title.trim(),
    subject: cleanText(params.subject) || params.subject.trim(),
    bloomLevels,
    enforceShariaStandards,
    hideReferenceDocuments,
    lessonSummary: cleanText(params.lessonSummary),
    objectives: (params.objectives || []).map((o) => cleanText(o)).filter(Boolean),
    keyConcepts: (params.keyConcepts || []).map((c) => cleanText(c)).filter(Boolean),
    customInstruction: cleanedInstruction || undefined,
  };
}

export async function apiGenerateCompetition(
  params: ApiGenerateCompetitionParams
): Promise<{ competition: ElectronicCompetition; tokensUsed: number }> {
  const preparedParams = prepareCompetitionGenerationPayload(params);
  const payload = JSON.stringify(preparedParams);
  return runTrackedAiCall(
    'generate-competition',
    'ai_generation',
    async () => {
      const res = await requestWithResilience('/api/ai/generate-competition', {
        method: 'POST',
        requireAuth: true,
        isJson: true,
        buildBody: () => payload,
        networkErrorArabic: 'تعذر الاتصال بالخادم أثناء توليد المسابقة الإلكترونية. يرجى إعادة المحاولة.',
        timeoutErrorArabic: 'استغرق توليد المسابقة الإلكترونية وقتًا أطول من المعتاد. يرجى إعادة المحاولة.',
        timeoutMs: 120_000,
        retries: 1,
      });

      const data = await parseJsonResponse<{ competition: ElectronicCompetition; tokensUsed: number }>(
        res,
        'تعذر توليد المسابقة الإلكترونية للدرس.'
      );
      recordDailyAiUsage(auth.currentUser?.uid, 'competition_game', data.tokensUsed);
      return {
        ...data,
        competition: sanitizeCompetitionForStandards(data.competition),
      };
    },
    {
      questionCount: preparedParams.questionCount,
      bloomLevels: preparedParams.bloomLevels.length,
    }
  );
}

export async function apiGenerateEducationalGame(params: {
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
}): Promise<{ game: EducationalGame; tokensUsed: number }> {
  const payload = JSON.stringify(params);
  return runTrackedAiCall(
    'generate-game',
    'ai_generation',
    async () => {
      const res = await requestWithResilience('/api/ai/generate-game', {
        method: 'POST',
        requireAuth: true,
        isJson: true,
        buildBody: () => payload,
        networkErrorArabic: 'تعذر الاتصال بالخادم أثناء توليد اللعبة التفاعلية. يرجى إعادة المحاولة.',
        timeoutErrorArabic: 'استغرق توليد اللعبة التفاعلية وقتًا أطول من المعتاد. يرجى إعادة المحاولة.',
        timeoutMs: 120_000,
        retries: 1,
      });

      const data = await parseJsonResponse<{ game: EducationalGame; tokensUsed: number }>(
        res,
        'تعذر توليد اللعبة التفاعلية للدرس.'
      );
      recordDailyAiUsage(auth.currentUser?.uid, 'competition_game', data.tokensUsed);
      return data;
    },
    { gameType: params.gameType }
  );
}

export async function apiGenerateEducationalReel(params: {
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
  const payload = JSON.stringify(params);
  return runTrackedAiCall('generate-reel', 'ai_generation', async () => {
    const res = await requestWithResilience('/api/ai/generate-reel', {
      method: 'POST',
      requireAuth: true,
      isJson: true,
      buildBody: () => payload,
      networkErrorArabic: 'تعذر الاتصال بالخادم أثناء توليد سيناريو فيديو الريلز التربوي.',
      timeoutErrorArabic: 'استغرق توليد سيناريو فيديو الريلز وقتًا أطول من المعتاد. يرجى إعادة المحاولة.',
      timeoutMs: 90_000,
      retries: 1,
    });

    const data = await parseJsonResponse<{ reel: EducationalReel; tokensUsed: number }>(
      res,
      'تعذر توليد سيناريو فيديو الريلز التربوي.'
    );
    recordDailyAiUsage(auth.currentUser?.uid, 'reel_audio', data.tokensUsed);
    return data;
  });
}

export async function apiGenerateReelSceneAudio(params: {
  text: string;
  voiceName: ReelVoiceName;
  tone: ReelStyleTone;
  language: 'ar' | 'en';
}): Promise<{ audioBase64: string; mimeType: string }> {
  const payload = JSON.stringify(params);
  return runTrackedAiCall('generate-reel-audio', 'ai_generation', async () => {
    const res = await requestWithResilience('/api/ai/generate-reel-audio', {
      method: 'POST',
      requireAuth: true,
      isJson: true,
      buildBody: () => payload,
      networkErrorArabic: 'تعذر الاتصال بالخادم أثناء توليد التعليق الصوتي.',
      timeoutErrorArabic: 'استغرق توليد التعليق الصوتي وقتًا أطول من المعتاد.',
      timeoutMs: 75_000,
      retries: 0,
    });

    const data = await parseJsonResponse<{ audioBase64: string; mimeType: string }>(
      res,
      'تعذر توليد التعليق الصوتي للمشهد.'
    );
    recordDailyAiUsage(auth.currentUser?.uid, 'reel_audio', 0);
    return data;
  });
}

export async function apiGenerateLessonAudio(params: {
  text: string;
  mode: 'prep_plan' | 'lesson_summary';
  voiceName: ReelVoiceName;
  language: 'ar' | 'en';
}): Promise<{ audioBase64: string; mimeType: string; chunkCount: number }> {
  const payload = JSON.stringify(params);
  return runTrackedAiCall('generate-lesson-audio', 'ai_generation', async () => {
    const res = await requestWithResilience('/api/ai/generate-lesson-audio', {
      method: 'POST',
      requireAuth: true,
      isJson: true,
      buildBody: () => payload,
      networkErrorArabic: 'تعذر الاتصال بالخادم أثناء تحويل التحضير إلى ملف صوتي.',
      timeoutErrorArabic: 'استغرق توليد الملف الصوتي وقتًا أطول من المعتاد. جرّب تقصير النص أو اختر ملخص الدرس.',
      timeoutMs: 120_000,
      retries: 0,
    });

    const data = await parseJsonResponse<{ audioBase64: string; mimeType: string; chunkCount: number }>(
      res,
      'تعذر تحويل التحضير إلى ملف صوتي حاليًا.'
    );
    recordDailyAiUsage(auth.currentUser?.uid, 'reel_audio', 0);
    return data;
  });
}

export async function apiGenerateExecutiveSummary(params: {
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
  const payload = JSON.stringify(params);
  return runTrackedAiCall('generate-executive-summary', 'ai_generation', async () => {
    const res = await requestWithResilience('/api/ai/generate-executive-summary', {
      method: 'POST',
      requireAuth: true,
      isJson: true,
      buildBody: () => payload,
      networkErrorArabic: 'تعذر الاتصال بالخادم أثناء توليد الملخص التنفيذي للدرس.',
      timeoutErrorArabic: 'استغرق توليد الملخص التنفيذي وقتًا أطول من المعتاد.',
      timeoutMs: 45_000,
      retries: 0,
    });

    const data = await parseJsonResponse<{ executiveSummary: LessonExecutiveSummary; tokensUsed: number }>(
      res,
      'تعذر توليد الملخص التنفيذي للدرس.'
    );
    recordDailyAiUsage(auth.currentUser?.uid, 'regenerate', data.tokensUsed);
    return data;
  });
}

export interface EngagementBoostResult {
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
}

export async function apiAnalyzeEngagement(params: {
  title: string;
  subject: string;
  grade?: string;
  durationMinutes: number;
  language: 'ar' | 'en';
  currentScore: number;
  summary?: string;
  activitiesSummary: string[];
  weakDimensions: string[];
}): Promise<EngagementBoostResult> {
  const payload = JSON.stringify(params);
  return runTrackedAiCall('analyze-engagement', 'ai_generation', async () => {
    const res = await requestWithResilience('/api/ai/analyze-engagement', {
      method: 'POST',
      requireAuth: true,
      isJson: true,
      buildBody: () => payload,
      networkErrorArabic: 'تعذر الاتصال بالخادم أثناء تحليل حماس الطلاب.',
      timeoutErrorArabic: 'استغرق توليد توصيات رفع الحماس وقتًا أطول من المعتاد.',
      timeoutMs: 45_000,
      retries: 0,
    });

    const data = await parseJsonResponse<EngagementBoostResult>(
      res,
      'تعذر توليد توصيات رفع حماس الطلاب.'
    );
    recordDailyAiUsage(auth.currentUser?.uid, 'regenerate', data.tokensUsed);
    return data;
  });
}

export type RoleplayPersonaId = 'disruptive' | 'gifted' | 'shy' | 'skeptical' | 'mixed_class';
export type RoleplayDifficulty = 'gentle' | 'realistic' | 'challenging';

export interface ClassroomRoleplayTurnResponse {
  studentName: string;
  studentReply: string;
  studentEmotion: string;
  cooperationScore: number;
  coachFeedback: string;
  tacticalTip: string;
  suggestedAlternative: string;
  tokensUsed: number;
}

export async function apiClassroomRoleplayTurn(params: {
  lessonTitle: string;
  subject: string;
  grade?: string;
  lessonSummary?: string;
  scenarioScript: string;
  persona: RoleplayPersonaId;
  difficulty: RoleplayDifficulty;
  language: 'ar' | 'en';
  history: { role: 'teacher' | 'student'; text: string }[];
  teacherMessage?: string;
  isOpening?: boolean;
}): Promise<ClassroomRoleplayTurnResponse> {
  const payload = JSON.stringify(params);
  return runTrackedAiCall('classroom-roleplay', 'ai_generation', async () => {
    const res = await requestWithResilience('/api/ai/classroom-roleplay', {
      method: 'POST',
      requireAuth: true,
      isJson: true,
      buildBody: () => payload,
      networkErrorArabic: 'تعذر الاتصال بالخادم أثناء المحاكاة الصفية.',
      timeoutErrorArabic: 'استغرق رد المحاكي الصفي وقتًا أطول من المعتاد.',
      timeoutMs: 45_000,
      retries: 0,
    });

    const data = await parseJsonResponse<ClassroomRoleplayTurnResponse>(
      res,
      'تعذر إتمام جولة المحاكاة الصفية.'
    );
    recordDailyAiUsage(auth.currentUser?.uid, 'regenerate', data.tokensUsed);
    return data;
  });
}

export async function apiBuildPptxBlob(project: LessonProject): Promise<Blob> {
  return runTrackedExportCall('pptx', project.id, async () => {
    const isBuiltInDemo = project.id === 'demo_photosynthesis_sample' && project.ownerId === 'demo';
    const payload = JSON.stringify({ project });
    const res = await requestWithResilience('/api/export/pptx', {
      method: 'POST',
      requireAuth: !isBuiltInDemo,
      isJson: true,
      buildBody: () => payload,
      networkErrorArabic: 'تعذر الاتصال بالخادم أثناء إنشاء ملف PowerPoint.',
      timeoutMs: 60_000,
      retries: 1,
    });

    if (!res.ok) {
      let errMsg = 'تعذر إنشاء ملف PowerPoint.';
      try {
        const json = await res.json();
        if (json.error) errMsg = json.error;
      } catch {
        // ignore
      }
      throw createHttpError(errMsg, res.status);
    }

    return res.blob();
  });
}

export async function apiDownloadPptx(project: LessonProject): Promise<void> {
  const blob = await apiBuildPptxBlob(project);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = (project.title || 'SmartTeacherAI').replace(/[^\w\u0600-\u06FF-]+/g, '_').slice(0, 60);
  a.href = url;
  a.download = `${safeName}.pptx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function apiBuildDocxBlob(
  project: LessonProject,
  branding?: { teacherName?: string; schoolName?: string; templateId?: DocumentExportTemplateId }
): Promise<Blob> {
  return runTrackedExportCall('docx', project.id, async () => {
    const { buildLessonPlanDocxBlobDirect } = await import('./lessonPlanDocxExporter');
    return buildLessonPlanDocxBlobDirect(project, {
      teacherName: branding?.teacherName,
      schoolName: branding?.schoolName,
      templateId: branding?.templateId ?? loadSavedDocumentExportTemplate(),
    });
  });
}

export async function apiDownloadDocx(
  project: LessonProject,
  branding?: { teacherName?: string; schoolName?: string; templateId?: DocumentExportTemplateId }
): Promise<void> {
  await runTrackedExportCall('docx', project.id, async () => {
    const { exportLessonPlanDocxDirect } = await import('./lessonPlanDocxExporter');
    await exportLessonPlanDocxDirect(project, {
      teacherName: branding?.teacherName,
      schoolName: branding?.schoolName,
      templateId: branding?.templateId ?? loadSavedDocumentExportTemplate(),
    });
  });
}

export async function apiBuildStudentWorksheetDocxBlob(
  project: LessonProject,
  options?: {
    includeWarmup?: boolean;
    includeActivity?: boolean;
    includeAssessment?: boolean;
    includeHomework?: boolean;
    templateId?: DocumentExportTemplateId;
    teacherName?: string;
    schoolName?: string;
  }
): Promise<Blob> {
  return runTrackedExportCall('student-worksheet-docx', project.id, async () => {
    const isBuiltInDemo = project.id === 'demo_photosynthesis_sample' && project.ownerId === 'demo';
    const effectiveOptions = {
      ...options,
      templateId: options?.templateId ?? loadSavedDocumentExportTemplate(),
    };
    const payload = JSON.stringify({ project, options: effectiveOptions });
    const res = await requestWithResilience('/api/export/student-worksheet-docx', {
      method: 'POST',
      requireAuth: !isBuiltInDemo,
      isJson: true,
      buildBody: () => payload,
      networkErrorArabic: 'تعذر الاتصال بالخادم أثناء إنشاء بطاقة نشاط الطلبة.',
      timeoutMs: 60_000,
      retries: 1,
    });

    if (!res.ok) {
      let errMsg = 'تعذر إنشاء بطاقة نشاط الطلبة (.docx).';
      try {
        const json = await res.json();
        if (json.error) errMsg = json.error;
      } catch {
        // ignore
      }
      throw createHttpError(errMsg, res.status);
    }

    return res.blob();
  });
}

export async function apiDownloadStudentWorksheetDocx(
  project: LessonProject,
  options?: {
    includeWarmup?: boolean;
    includeActivity?: boolean;
    includeAssessment?: boolean;
    includeHomework?: boolean;
    templateId?: DocumentExportTemplateId;
    teacherName?: string;
    schoolName?: string;
  }
): Promise<void> {
  const blob = await apiBuildStudentWorksheetDocxBlob(project, options);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = (project.title || 'Student_Worksheet').replace(/[^\w\u0600-\u06FF-]+/g, '_').slice(0, 60);
  a.href = url;
  a.download = `${safeName}_بطاقة_نشاط_الطلبة.docx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function apiVerifyWorkspace(): Promise<{
  ok: boolean;
  uid: string;
  email: string;
  emailVerified: boolean;
  storagePrefix: string;
}> {
  const res = await requestWithResilience('/api/cloud/verify-workspace', {
    method: 'GET',
    requireAuth: true,
    isJson: true,
    networkErrorArabic: 'تعذر التحقق من جلسة المعلم عبر الخادم.',
    timeoutMs: 30_000,
    retries: 1,
  });
  return parseJsonResponse(res, 'تعذر التحقق من جلسة المعلم.');
}

export async function apiAdminCreateTeacher(payload: {
  fullName: string;
  email: string;
  fileNumber?: string;
  filePrefix?: string;
  department?: string;
  schoolName?: string;
  planTier?: 'starter' | 'pro' | 'institution';
  status?: 'active' | 'suspended';
  notes?: string;
}): Promise<{
  ok: boolean;
  teacher: {
    id: string;
    fullName: string;
    email: string;
    emailLower: string;
    fileNumber: string;
    department: string;
    schoolName: string;
    status: 'active' | 'suspended';
    planTier: 'starter' | 'pro' | 'institution';
    linkedUid?: string;
    notes: string;
    createdByUid: string;
  };
}> {
  const body = JSON.stringify(payload);
  const res = await requestWithResilience('/api/admin/teachers', {
    method: 'POST',
    requireAuth: true,
    isJson: true,
    buildBody: () => body,
    networkErrorArabic: 'تعذر الاتصال بالخادم أثناء تسجيل المعلم.',
    timeoutMs: 30_000,
    retries: 1,
  });
  return parseJsonResponse(res, 'تعذر تسجيل المعلم عبر واجهة البرمجة.');
}

export interface LessonAssistantPayload {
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
}

export interface LessonAssistantResponse {
  reply: string;
  citations: string[];
  suggestedFollowUps: string[];
  tokensUsed: number;
}

export async function apiAskLessonAssistant(
  payload: LessonAssistantPayload
): Promise<LessonAssistantResponse> {
  const body = JSON.stringify(payload);
  const res = await requestWithResilience('/api/ai/lesson-assistant', {
    method: 'POST',
    requireAuth: true,
    isJson: true,
    buildBody: () => body,
    networkErrorArabic: 'تعذر الاتصال بخادم مساعد الحصة الذكي. يرجى التحقق من الإنترنت.',
    timeoutErrorArabic: 'استغرق مساعد الحصة وقتًا أطول من المعتاد. يرجى إعادة المحاولة.',
    timeoutMs: 45_000,
    retries: 1,
  });
  return parseJsonResponse<LessonAssistantResponse>(
    res,
    'تعذر الحصول على إجابة من مساعد الحصة الذكي.'
  );
}

export interface ExternalIconAsset {
  id: string;
  name: string;
  collection: string;
  svg: string;
  isMulticolor: boolean;
}

export interface ExternalPhotoAsset {
  id: string;
  url: string;
  thumbnailUrl: string;
  title: string;
  attribution: string;
  source: 'openverse' | 'wikimedia';
  license: string;
  width?: number;
  height?: number;
}

export async function apiSearchExternalIcons(payload: {
  query: string;
  subject?: string;
  limit?: number;
}): Promise<{ queryUsed: string; icons: ExternalIconAsset[] }> {
  const body = JSON.stringify(payload);
  const res = await requestWithResilience('/api/media/search-icons', {
    method: 'POST',
    requireAuth: true,
    isJson: true,
    buildBody: () => body,
    networkErrorArabic: 'تعذر البحث في مكتبة الأيقونات الخارجية. يرجى التحقق من الإنترنت.',
    timeoutErrorArabic: 'استغرق جلب الأيقونات الخارجية وقتًا أطول من المعتاد.',
    timeoutMs: 20_000,
    retries: 1,
  });
  return parseJsonResponse<{ queryUsed: string; icons: ExternalIconAsset[] }>(
    res,
    'تعذر جلب الأيقونات الخارجية.'
  );
}

export async function apiSearchExternalImages(payload: {
  query: string;
  subject?: string;
  fallbackTopic?: string;
  limit?: number;
}): Promise<{ queryUsed: string; photos: ExternalPhotoAsset[] }> {
  const body = JSON.stringify(payload);
  const res = await requestWithResilience('/api/media/search-images', {
    method: 'POST',
    requireAuth: true,
    isJson: true,
    buildBody: () => body,
    networkErrorArabic: 'تعذر البحث عن الصور الخارجية المناسبة. يرجى التحقق من الإنترنت.',
    timeoutErrorArabic: 'استغرق البحث عن الصور الخارجية وقتًا أطول من المعتاد.',
    timeoutMs: 22_000,
    retries: 1,
  });
  return parseJsonResponse<{ queryUsed: string; photos: ExternalPhotoAsset[] }>(
    res,
    'تعذر جلب الصور الخارجية.'
  );
}

export interface SuggestedSlidePhotoGroup {
  conceptTitleAr: string;
  reasonAr: string;
  englishQuery: string;
  photos: ExternalPhotoAsset[];
}

export async function apiSuggestSlidePhotos(payload: {
  slideTitle: string;
  slideSubtitle?: string;
  bullets?: string[];
  sacredCitation?: string;
  lessonTitle?: string;
  subject?: string;
  grade?: string;
  excludeQueries?: string[];
  language?: 'ar' | 'en';
}): Promise<{ groups: SuggestedSlidePhotoGroup[]; usedAi: boolean }> {
  const body = JSON.stringify(payload);
  const res = await requestWithResilience('/api/media/suggest-slide-photos', {
    method: 'POST',
    requireAuth: true,
    isJson: true,
    buildBody: () => body,
    networkErrorArabic: 'تعذر اقتراح صور واقعية مناسبة للشريحة. يرجى التحقق من الإنترنت.',
    timeoutErrorArabic: 'استغرق اقتراح الصور الواقعية وقتًا أطول من المعتاد.',
    timeoutMs: 28_000,
    retries: 1,
  });
  return parseJsonResponse<{ groups: SuggestedSlidePhotoGroup[]; usedAi: boolean }>(
    res,
    'تعذر اقتراح صور واقعية للشريحة.'
  );
}

export async function apiAutoEnrichDeckMedia(payload: {
  lessonTitle: string;
  subject?: string;
  overwriteExisting?: boolean;
  slides: PresentationSlide[];
}): Promise<{
  slides: PresentationSlide[];
  matchedIconsCount: number;
  matchedPhotosCount: number;
}> {
  const body = JSON.stringify(payload);
  const res = await requestWithResilience('/api/media/auto-enrich-deck', {
    method: 'POST',
    requireAuth: true,
    isJson: true,
    buildBody: () => body,
    networkErrorArabic: 'تعذر الاتصال بالخادم لتحديث صور وأيقونات العرض التقديمي.',
    timeoutErrorArabic: 'استغرق تحديث الوسائط الخارجية للعرض وقتًا أطول من المعتاد.',
    timeoutMs: 35_000,
    retries: 1,
  });
  return parseJsonResponse<{
    slides: PresentationSlide[];
    matchedIconsCount: number;
    matchedPhotosCount: number;
  }>(res, 'تعذر تحديث صور وأيقونات العرض من المصادر الخارجية.');
}

export interface EnrichedFlashcardPhotoItem {
  cardId: string;
  imageUrl: string;
  imageAttribution: string;
  captionAr?: string;
}

export async function apiAutoEnrichFlashcards(payload: {
  lessonTitle: string;
  subject?: string;
  skipCardIds?: string[];
  existingUrls?: string[];
  cards: Array<{ id: string; term: string; definition: string; category?: string }>;
}): Promise<{
  results: EnrichedFlashcardPhotoItem[];
  matchedCount: number;
}> {
  const body = JSON.stringify(payload);
  const res = await requestWithResilience('/api/media/enrich-cards', {
    method: 'POST',
    requireAuth: true,
    isJson: true,
    buildBody: () => body,
    networkErrorArabic: 'تعذر الاتصال بالخادم لتوليد صور واقعية للبطاقات.',
    timeoutErrorArabic: 'استغرق توليد الصور الواقعية للبطاقات وقتًا أطول من المعتاد.',
    timeoutMs: 32_000,
    retries: 1,
  });
  return parseJsonResponse<{
    results: EnrichedFlashcardPhotoItem[];
    matchedCount: number;
  }>(res, 'تعذر مطابقة صور واقعية للبطاقات التعليمية.');
}

export interface ServerTeacherQuotaSnapshot {
  dateKey: string;
  lessonsUsed: number;
  lessonsLimit: number;
  lessonsRemaining: number;
  opsUsed: number;
  opsLimit: number;
  opsRemaining: number;
  resetAtIso: string;
  isAdminTier: boolean;
}

export interface ServerAiProviderStatus {
  id: 'gemini' | 'groq' | 'nvidia' | 'cohere' | 'mistral' | 'openrouter' | 'openai';
  shortName?: string;
  labelAr: string;
  labelEn: string;
  tier: 'primary' | 'free_backup' | 'optional_backup';
  configured: boolean;
  inCooldown: boolean;
  priority: number;
}

export interface ServerLastAiExecution {
  providerId: 'gemini' | 'groq' | 'nvidia' | 'cohere' | 'mistral' | 'openrouter' | 'openai';
  providerShortName: string;
  providerLabelAr: string;
  providerLabelEn: string;
  model: string;
  taskName: string;
  usedAtIso: string;
}

export interface ServerAiAgentOption {
  id: PreferredAiAgentId;
  providerId: 'auto' | 'gemini' | 'groq' | 'nvidia' | 'cohere' | 'mistral' | 'openrouter' | 'openai';
  shortName: string;
  labelAr: string;
  labelEn: string;
  descriptionAr: string;
  descriptionEn: string;
  modelHint: string;
  available: boolean;
  inCooldown: boolean;
}

export interface ServerAiPlatformSnapshot {
  activeProviderId:
    | 'gemini'
    | 'groq'
    | 'nvidia'
    | 'cohere'
    | 'mistral'
    | 'openrouter'
    | 'openai'
    | 'none';
  activeProviderShortName: string;
  activeProviderLabelAr: string;
  activeProviderLabelEn: string;
  activeTier: 'primary' | 'free_backup' | 'optional_backup' | 'none';
  isFailoverActive: boolean;
  configuredCount: number;
  lastExecution: ServerLastAiExecution | null;
  providers: ServerAiProviderStatus[];
  agents?: ServerAiAgentOption[];
}

export interface TeacherQuotaStatusResponse {
  quota: ServerTeacherQuotaSnapshot;
  providers: ServerAiProviderStatus[];
  aiPlatform?: ServerAiPlatformSnapshot;
}

export async function apiFetchTeacherQuotaStatus(): Promise<TeacherQuotaStatusResponse> {
  const res = await requestWithResilience('/api/ai/quota-status', {
    method: 'GET',
    requireAuth: true,
    networkErrorArabic: 'تعذر جلب حالة الحصة اليومية من الخادم.',
    timeoutMs: 12_000,
    retries: 0,
  });
  return parseJsonResponse<TeacherQuotaStatusResponse>(
    res,
    'تعذر قراءة الحصة اليومية من الخادم.'
  );
}

export interface AdminTeachersDailyQuotasResponse {
  dateKey: string;
  usageByUid: Record<string, { lessonsUsed: number; opsUsed: number; dateKey: string }>;
}

export async function apiFetchAdminTeachersDailyQuotas(): Promise<AdminTeachersDailyQuotasResponse> {
  const res = await requestWithResilience('/api/admin/teachers/quotas', {
    method: 'GET',
    requireAuth: true,
    networkErrorArabic: 'تعذر جلب مؤشرات استهلاك المعلمين اليومي.',
    timeoutMs: 12_000,
    retries: 0,
  });
  return parseJsonResponse<AdminTeachersDailyQuotasResponse>(
    res,
    'تعذر قراءة مؤشرات استهلاك المعلمين اليومي.'
  );
}

// ---------------------------------------------------------------------------
// New AI Teacher Suite API Clients
// ---------------------------------------------------------------------------
export interface WorksheetGradeItemClient {
  questionLabel: string;
  studentAnswerSummary: string;
  status: 'correct' | 'partial' | 'incorrect' | 'blank';
  earnedMarks: number;
  maxMarks: number;
  feedback: string;
}

export interface WorksheetGradingResponse {
  grading: {
    studentNameDetected: string;
    overallScore: number;
    maxScore: number;
    percentage: number;
    performanceBand: 'excellent' | 'good' | 'developing' | 'needs_support';
    summaryFeedback: string;
    strengths: string[];
    areasToImprove: string[];
    remedialRecommendation: string;
    whatsappFeedbackDraft: string;
    items: WorksheetGradeItemClient[];
  };
  provider: string;
  model: string;
}

export async function apiGradeStudentWorksheet(payload: {
  lessonTitle: string;
  subject: string;
  grade?: string;
  language: 'ar' | 'en';
  studentName?: string;
  rubricNotes?: string;
  referenceQuestions: Array<{ question: string; modelAnswer: string; marks?: number }>;
  images: Array<{ mimeType: string; base64: string }>;
}): Promise<WorksheetGradingResponse> {
  const res = await requestWithResilience('/api/ai/grade-worksheet', {
    method: 'POST',
    requireAuth: true,
    isJson: true,
    buildBody: () => JSON.stringify(payload),
    networkErrorArabic: 'تعذّر الاتصال بالخادم لتصحيح ورقة العمل المصوّرة.',
    timeoutErrorArabic: 'استغرق تصحيح الورقة وقتاً أطول من المعتاد. يرجى المحاولة مرة أخرى.',
    timeoutMs: 95_000,
    retries: 0,
  });
  return parseJsonResponse<WorksheetGradingResponse>(
    res,
    'تعذّر تصحيح ورقة العمل المصوّرة حالياً.'
  );
}

export interface DifferentiatedTrackClient {
  tier: 'support' | 'standard' | 'enrichment';
  title: string;
  targetAudience: string;
  simplifiedExplanation: string;
  adaptedObjectives: string[];
  classroomActivity: string;
  scaffoldTips: string[];
  practiceQuestions: Array<{
    question: string;
    hint: string;
    expectedAnswer: string;
  }>;
  accessibilityNote: string;
}

export interface DifferentiationResponse {
  differentiation: {
    lessonTitle: string;
    accessibilityHighlights: string[];
    tracks: DifferentiatedTrackClient[];
  };
  provider: string;
  model: string;
}

export async function apiDifferentiateLesson(payload: {
  title: string;
  subject: string;
  grade?: string;
  language: 'ar' | 'en';
  summary: string;
  objectives: string[];
  keyConcepts: string[];
}): Promise<DifferentiationResponse> {
  const res = await requestWithResilience('/api/ai/differentiate-lesson', {
    method: 'POST',
    requireAuth: true,
    isJson: true,
    buildBody: () => JSON.stringify(payload),
    networkErrorArabic: 'تعذّر الاتصال بالخادم لتوليد مسارات التمايز التربوي.',
    timeoutErrorArabic: 'استغرق توليد مسارات التمايز وقتاً أطول من المعتاد.',
    timeoutMs: 85_000,
    retries: 1,
  });
  return parseJsonResponse<DifferentiationResponse>(
    res,
    'تعذّر توليد مسارات التمايز التربوي حالياً.'
  );
}

export interface ParentSummaryCardClient {
  headline: string;
  greeting: string;
  whatWeLearned: string[];
  homeValueActivity: {
    title: string;
    description: string;
    durationMinutes: number;
  };
  familyDiscussionPrompt: string;
  homeworkReminder: string;
  encouragementClosing: string;
  whatsappMessage: string;
}

export interface ParentSummaryResponse {
  card: ParentSummaryCardClient;
  provider: string;
  model: string;
}

export async function apiGenerateParentSummaryCard(payload: {
  title: string;
  subject: string;
  grade?: string;
  teacherName?: string;
  schoolName?: string;
  language: 'ar' | 'en';
  summary: string;
  objectives: string[];
  homework?: string;
}): Promise<ParentSummaryResponse> {
  const res = await requestWithResilience('/api/ai/parent-summary', {
    method: 'POST',
    requireAuth: true,
    isJson: true,
    buildBody: () => JSON.stringify(payload),
    networkErrorArabic: 'تعذّر الاتصال بالخادم لتوليد بطاقة وليّ الأمر.',
    timeoutErrorArabic: 'استغرق توليد بطاقة وليّ الأمر وقتاً أطول من المعتاد.',
    timeoutMs: 65_000,
    retries: 1,
  });
  return parseJsonResponse<ParentSummaryResponse>(
    res,
    'تعذّر توليد بطاقة ملخّص وليّ الأمر حالياً.'
  );
}

export interface VoiceLessonBlueprintClient {
  suggestedTitle: string;
  suggestedSubject: string;
  suggestedGrade: string;
  durationMinutes: number;
  summary: string;
  objectives: string[];
  keyConcepts: string[];
  warmupIdea: string;
  teachingSteps: Array<{ stepTitle: string; minutes: number; description: string }>;
  quickFormativeQuestions: Array<{ question: string; expectedAnswer: string }>;
  structuredSourceText: string;
}

export interface VoiceToLessonResponse {
  blueprint: VoiceLessonBlueprintClient;
  provider: string;
  model: string;
}

export async function apiGenerateVoiceLessonBlueprint(payload: {
  transcript: string;
  language: 'ar' | 'en';
  preferredSubject?: string;
  preferredGrade?: string;
}): Promise<VoiceToLessonResponse> {
  const res = await requestWithResilience('/api/ai/voice-to-lesson', {
    method: 'POST',
    requireAuth: true,
    isJson: true,
    buildBody: () => JSON.stringify(payload),
    networkErrorArabic: 'تعذّر الاتصال بالخادم لتحويل الإملاء الصوتي إلى خطة درس.',
    timeoutErrorArabic: 'استغرق تحويل الإملاء الصوتي وقتاً أطول من المعتاد.',
    timeoutMs: 70_000,
    retries: 1,
  });
  return parseJsonResponse<VoiceToLessonResponse>(
    res,
    'تعذّر تحويل الإملاء الصوتي إلى مسودة درس حالياً.'
  );
}

