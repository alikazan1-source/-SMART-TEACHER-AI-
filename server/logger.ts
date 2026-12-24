/**
 * Lightweight structured JSON server logger with automatic secret/token redaction.
 * Safe for Cloud Run / container log aggregators and never prints API keys or auth tokens.
 */

export type LogLevel = 'info' | 'warn' | 'error';

const SENSITIVE_KEY_PATTERN =
  /api[-_]?key|token|secret|password|authorization|x-firebase-auth|cookie|credential/i;

const SECRET_VALUE_PATTERN =
  /\b(AIza[0-9A-Za-z\-_]{20,}|sk-[0-9A-Za-z\-_]{16,}|gsk_[0-9A-Za-z\-_]{16,}|nvapi-[0-9A-Za-z\-_]{16,}|eyJ[0-9A-Za-z\-_]+\.[0-9A-Za-z\-_]+\.[0-9A-Za-z\-_]+)\b/g;

export function redactString(input: string): string {
  return input.replace(SECRET_VALUE_PATTERN, '[REDACTED]').slice(0, 600);
}

export function redactMetadata(
  value: unknown,
  depth = 0
): Record<string, unknown> | unknown {
  if (depth > 4) return '[TRUNCATED]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return redactString(value);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactString(value.message),
    };
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => redactMetadata(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactMetadata(v, depth + 1);
      }
    }
    return out;
  }
  return String(value).slice(0, 200);
}

function emitLog(level: LogLevel, event: string, meta?: Record<string, unknown>): void {
  const payload = {
    ts: new Date().toISOString(),
    level,
    event,
    ...(meta ? (redactMetadata(meta) as Record<string, unknown>) : {}),
  };
  const line = JSON.stringify(payload);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export function logInfo(event: string, meta?: Record<string, unknown>): void {
  emitLog('info', event, meta);
}

export function logWarn(event: string, meta?: Record<string, unknown>): void {
  emitLog('warn', event, meta);
}

export function logError(event: string, meta?: Record<string, unknown>): void {
  emitLog('error', event, meta);
}

export function logAiEvent(params: {
  event: 'ai_success' | 'ai_failover' | 'ai_error' | 'ai_quota_exceeded';
  provider?: string;
  model?: string;
  taskName?: string;
  latencyMs?: number;
  uid?: string;
  reason?: string;
}): void {
  const level: LogLevel =
    params.event === 'ai_error'
      ? 'error'
      : params.event === 'ai_failover' || params.event === 'ai_quota_exceeded'
      ? 'warn'
      : 'info';
  emitLog(level, params.event, {
    provider: params.provider,
    model: params.model,
    taskName: params.taskName,
    latencyMs: params.latencyMs,
    uidHash: params.uid ? params.uid.slice(0, 8) : undefined,
    reason: params.reason ? redactString(params.reason) : undefined,
  });
}
