export interface RetryOptions {
  /** Maximum total attempts including the initial try (default: 3). */
  maxAttempts?: number;
  /** Initial backoff delay in milliseconds before retry #1 (default: 450). */
  baseDelayMs?: number;
  /** Upper cap for any single backoff wait in milliseconds (default: 8000). */
  maxDelayMs?: number;
  /** Multiplier applied per retry attempt (default: 2). */
  backoffFactor?: number;
  /** Symmetric jitter ratio in [0, 0.5] to avoid thundering herds (default: 0.25). */
  jitterRatio?: number;
  /** Optional AbortSignal to cancel waiting between attempts. */
  signal?: AbortSignal;
  /** Predicate deciding whether a thrown error is transient and retryable. */
  shouldRetry?: (error: unknown, attempt: number) => boolean;
  /** Optional hook fired right before sleeping for a retry. */
  onRetry?: (attempt: number, delayMs: number, error: unknown) => void;
}

const NON_RETRYABLE_FIRESTORE_CODES = new Set([
  'permission-denied',
  'unauthenticated',
  'invalid-argument',
  'not-found',
  'already-exists',
  'failed-precondition',
  'out-of-range',
  'unimplemented',
  'data-loss',
  'resource-exhausted',
]);

const RETRYABLE_FIRESTORE_CODES = new Set([
  'unavailable',
  'deadline-exceeded',
  'aborted',
  'internal',
  'unknown',
]);

function extractErrorCode(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    return String((err as { code?: unknown }).code || '')
      .trim()
      .toLowerCase()
      .replace(/^firestore\//, '');
  }
  return '';
}

function extractErrorStatus(err: unknown): number | undefined {
  if (typeof err === 'object' && err !== null && 'status' in err) {
    const val = (err as { status?: unknown }).status;
    if (typeof val === 'number' && Number.isFinite(val)) return val;
  }
  return undefined;
}

function isAbortLikeError(err: unknown): boolean {
  if (err instanceof Error && err.name === 'AbortError') return true;
  const code = extractErrorCode(err);
  return code === 'cancelled' || code === 'canceled';
}

export function isNetworkLikeError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    err.name === 'TypeError' ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('load failed') ||
    msg.includes('network request failed') ||
    msg.includes('err_connection') ||
    msg.includes('err_network') ||
    msg.includes('err_internet') ||
    msg.includes('client is offline') ||
    msg.includes('could not reach cloud firestore')
  );
}

/**
 * Classifies transient Firestore/Storage errors that benefit from exponential backoff retry.
 * Permanent authorization, schema, or missing-index errors return false immediately.
 */
export function isRetryableFirestoreError(err: unknown): boolean {
  if (!err || isAbortLikeError(err)) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;

  const code = extractErrorCode(err);
  if (NON_RETRYABLE_FIRESTORE_CODES.has(code)) return false;
  if (RETRYABLE_FIRESTORE_CODES.has(code)) return true;

  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  if (
    msg.includes('permission-denied') ||
    msg.includes('missing or insufficient permissions') ||
    msg.includes('requires an index') ||
    msg.includes('failed-precondition') ||
    msg.includes('quota limit exceeded') ||
    msg.includes('quota exceeded') ||
    msg.includes('free daily read units') ||
    msg.includes('free daily write units') ||
    msg.includes('resource-exhausted')
  ) {
    return false;
  }

  return (
    isNetworkLikeError(err) ||
    msg.includes('unavailable') ||
    msg.includes('deadline-exceeded') ||
    msg.includes('too many requests') ||
    msg.includes('temporarily')
  );
}

/**
 * Classifies transient HTTP / Cloud Function / reverse-proxy errors suitable for retry.
 */
export function isRetryableHttpError(err: unknown): boolean {
  if (!err || isAbortLikeError(err)) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;

  const status = extractErrorStatus(err);
  if (status !== undefined) {
    return status === 408 || status === 429 || status === 502 || status === 503 || status === 504;
  }

  return isNetworkLikeError(err);
}

export function computeBackoffDelayMs(
  attempt: number,
  baseDelayMs = 450,
  maxDelayMs = 8000,
  backoffFactor = 2,
  jitterRatio = 0.25
): number {
  const exponent = Math.max(0, attempt - 1);
  const raw = Math.min(maxDelayMs, baseDelayMs * Math.pow(backoffFactor, exponent));
  const clampedJitter = Math.max(0, Math.min(0.5, jitterRatio));
  const spread = raw * clampedJitter;
  const jittered = raw - spread + Math.random() * (spread * 2);
  return Math.max(50, Math.round(jittered));
}

function sleepWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    const abortErr = new Error('Operation aborted');
    abortErr.name = 'AbortError';
    return Promise.reject(abortErr);
  }
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      const abortErr = new Error('Operation aborted');
      abortErr.name = 'AbortError';
      reject(abortErr);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Executes an async operation with exponential backoff + jitter for transient failures.
 */
export async function retryWithExponentialBackoff<T>(
  operation: (attempt: number) => Promise<T>,
  options: RetryOptions = {}
): Promise<T> {
  const {
    maxAttempts = 3,
    baseDelayMs = 450,
    maxDelayMs = 8000,
    backoffFactor = 2,
    jitterRatio = 0.25,
    signal,
    shouldRetry = () => true,
    onRetry,
  } = options;

  const safeMaxAttempts = Math.max(1, Math.min(6, Math.round(maxAttempts)));
  let lastError: unknown;

  for (let attempt = 1; attempt <= safeMaxAttempts; attempt++) {
    if (signal?.aborted) {
      const abortErr = new Error('Operation aborted');
      abortErr.name = 'AbortError';
      throw abortErr;
    }

    try {
      return await operation(attempt);
    } catch (err) {
      lastError = err;
      if (attempt >= safeMaxAttempts || signal?.aborted || !shouldRetry(err, attempt)) {
        throw err;
      }
      const delayMs = computeBackoffDelayMs(attempt, baseDelayMs, maxDelayMs, backoffFactor, jitterRatio);
      onRetry?.(attempt, delayMs, err);
      await sleepWithSignal(delayMs, signal);
    }
  }

  throw lastError;
}
