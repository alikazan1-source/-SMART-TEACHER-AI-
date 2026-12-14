import {
  doc,
  getDoc,
  increment,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { auth, db, isFirestoreQuotaError } from './firebase';

/**
 * Firestore Enterprise Edition (Spark Free Tier) daily limits.
 * Quotas reset daily at Midnight Pacific Time (America/Los_Angeles).
 */
export const FIRESTORE_FREE_DAILY_READ_UNITS = 50_000;
export const FIRESTORE_FREE_DAILY_WRITE_UNITS = 40_000;
export const FIRESTORE_FREE_DAILY_REALTIME_UNITS = 50_000;
export const QUOTA_WARNING_THRESHOLD_PCT = 70;
export const QUOTA_CRITICAL_THRESHOLD_PCT = 85;

// Conservative average full-project read cost vs 1-unit lightweight index doc (~180 KB -> ~44 units vs 1 unit)
const AVG_SAVED_UNITS_PER_INDEX_LOAD = 42;

const LOCAL_STORAGE_KEY = 'smart_teacher_firestore_quota_v1';
const FLUSH_MIN_INTERVAL_MS = 5 * 60 * 1000; // Flush at most once every 5 minutes
const FLUSH_MIN_UNITS_DELTA = 30;
const MAX_DELTA_PER_FLUSH = 4_500;

export type QuotaHealthStatus = 'healthy' | 'warning' | 'critical';

interface QuotaDeltaCounters {
  readUnits: number;
  writeUnits: number;
  realtimeUnits: number;
  indexLoadsCount: number;
  fullLoadsCount: number;
  quotaHitCount: number;
}

interface LocalDailyQuotaState extends QuotaDeltaCounters {
  dateKey: string;
  pending: QuotaDeltaCounters;
  lastFlushAt: number;
  lastQuotaHitAt?: string;
}

export interface PacificResetCountdown {
  hours: number;
  minutes: number;
  formattedAr: string;
  formattedEn: string;
}

export interface AdminDailyQuotaReport {
  dateKey: string;
  resetCountdown: PacificResetCountdown;
  readUnits: number;
  writeUnits: number;
  realtimeUnits: number;
  readCap: number;
  writeCap: number;
  realtimeCap: number;
  readPct: number;
  writePct: number;
  realtimePct: number;
  peakPct: number;
  status: QuotaHealthStatus;
  indexLoadsCount: number;
  fullLoadsCount: number;
  estimatedSavedReadUnits: number;
  quotaHitCount: number;
  lastQuotaHitAt?: string;
  source: 'cloud_aggregate' | 'local_session';
  fetchedAt: string;
}

const utf8Encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

function emptyDelta(): QuotaDeltaCounters {
  return {
    readUnits: 0,
    writeUnits: 0,
    realtimeUnits: 0,
    indexLoadsCount: 0,
    fullLoadsCount: 0,
    quotaHitCount: 0,
  };
}

/**
 * Returns the current date in Pacific Time (America/Los_Angeles) formatted as YYYY-MM-DD,
 * matching Firebase Firestore's midnight Pacific quota reset schedule.
 */
export function getPacificDateKey(now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback to UTC if Intl timezone data is unavailable
  }
  return now.toISOString().slice(0, 10);
}

/**
 * Computes time remaining until next Midnight Pacific Time (America/Los_Angeles).
 */
export function getPacificMidnightCountdown(now: Date = new Date()): PacificResetCountdown {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Los_Angeles',
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(now);
    const rawHour = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
    const hour = rawHour === 24 ? 0 : rawHour;
    const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
    const elapsedMinutes = Math.max(0, Math.min(24 * 60 - 1, hour * 60 + minute));
    const remaining = Math.max(1, 24 * 60 - elapsedMinutes);
    const hours = Math.floor(remaining / 60);
    const minutes = remaining % 60;
    return {
      hours,
      minutes,
      formattedAr:
        hours > 0
          ? `${hours} س و${minutes} د`
          : `${minutes} دقيقة`,
      formattedEn:
        hours > 0
          ? `${hours}h ${minutes}m`
          : `${minutes}m`,
    };
  } catch {
    return {
      hours: 12,
      minutes: 0,
      formattedAr: 'عند منتصف الليل بتوقيت المحيط الهادئ',
      formattedEn: 'Midnight Pacific',
    };
  }
}

export function estimateObjectUtf8Bytes(value: unknown): number {
  if (value === null || value === undefined) return 0;
  try {
    const serialized = JSON.stringify(value);
    if (!serialized) return 0;
    return utf8Encoder ? utf8Encoder.encode(serialized).length : serialized.length * 2;
  } catch {
    return 1024;
  }
}

/**
 * Firestore Enterprise bills 1 read unit per 4 KiB (4,096 bytes) read, minimum 1 per document.
 */
export function estimateReadUnitsFromBytes(bytes: number, docCount = 1): number {
  const safeDocs = Math.max(1, Math.round(docCount));
  const safeBytes = Math.max(0, bytes);
  return Math.max(safeDocs, Math.ceil(safeBytes / 4096));
}

/**
 * Firestore Enterprise bills 1 write unit per 1 KiB (1,024 bytes) written, minimum 1 per document.
 */
export function estimateWriteUnitsFromBytes(bytes: number, docCount = 1): number {
  const safeDocs = Math.max(1, Math.round(docCount));
  const safeBytes = Math.max(0, bytes);
  return Math.max(safeDocs, Math.ceil(safeBytes / 1024));
}

export function evaluateQuotaHealthStatus(
  readUnits: number,
  writeUnits: number,
  realtimeUnits: number,
  quotaHitCount: number
): {
  readPct: number;
  writePct: number;
  realtimePct: number;
  peakPct: number;
  status: QuotaHealthStatus;
} {
  const readPct = Math.min(100, Math.round((Math.max(0, readUnits) / FIRESTORE_FREE_DAILY_READ_UNITS) * 1000) / 10);
  const writePct = Math.min(100, Math.round((Math.max(0, writeUnits) / FIRESTORE_FREE_DAILY_WRITE_UNITS) * 1000) / 10);
  const realtimePct = Math.min(100, Math.round((Math.max(0, realtimeUnits) / FIRESTORE_FREE_DAILY_REALTIME_UNITS) * 1000) / 10);
  const peakPct = Math.max(readPct, writePct, realtimePct);

  let status: QuotaHealthStatus = 'healthy';
  if (quotaHitCount > 0 || peakPct >= QUOTA_CRITICAL_THRESHOLD_PCT) {
    status = 'critical';
  } else if (peakPct >= QUOTA_WARNING_THRESHOLD_PCT) {
    status = 'warning';
  }

  return { readPct, writePct, realtimePct, peakPct, status };
}

let memoryState: LocalDailyQuotaState | null = null;
let flushInFlight = false;

function readLocalState(): LocalDailyQuotaState {
  const todayKey = getPacificDateKey();
  if (memoryState && memoryState.dateKey === todayKey) {
    return memoryState;
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<LocalDailyQuotaState>;
        if (parsed && parsed.dateKey === todayKey) {
          memoryState = {
            dateKey: todayKey,
            readUnits: Number(parsed.readUnits) || 0,
            writeUnits: Number(parsed.writeUnits) || 0,
            realtimeUnits: Number(parsed.realtimeUnits) || 0,
            indexLoadsCount: Number(parsed.indexLoadsCount) || 0,
            fullLoadsCount: Number(parsed.fullLoadsCount) || 0,
            quotaHitCount: Number(parsed.quotaHitCount) || 0,
            lastQuotaHitAt: typeof parsed.lastQuotaHitAt === 'string' ? parsed.lastQuotaHitAt : undefined,
            lastFlushAt: Number(parsed.lastFlushAt) || 0,
            pending: {
              readUnits: Number(parsed.pending?.readUnits) || 0,
              writeUnits: Number(parsed.pending?.writeUnits) || 0,
              realtimeUnits: Number(parsed.pending?.realtimeUnits) || 0,
              indexLoadsCount: Number(parsed.pending?.indexLoadsCount) || 0,
              fullLoadsCount: Number(parsed.pending?.fullLoadsCount) || 0,
              quotaHitCount: Number(parsed.pending?.quotaHitCount) || 0,
            },
          };
          return memoryState;
        }
      }
    }
  } catch {
    // Ignore restricted storage environments
  }

  memoryState = {
    dateKey: todayKey,
    ...emptyDelta(),
    pending: emptyDelta(),
    lastFlushAt: 0,
  };
  return memoryState;
}

function persistLocalState(state: LocalDailyQuotaState): void {
  memoryState = state;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignore storage quota errors
  }
}

function getPendingTotal(p: QuotaDeltaCounters): number {
  return p.readUnits + p.writeUnits + p.realtimeUnits + p.indexLoadsCount + p.fullLoadsCount + p.quotaHitCount;
}

/**
 * Flushes accumulated local usage deltas into /platformQuotaDaily/{dateKey} at most once
 * every 5 minutes (or when significant delta accumulates), never writing when quota is exceeded.
 */
export async function flushFirestoreUsageTelemetry(force = false): Promise<void> {
  if (flushInFlight) return;
  const state = readLocalState();
  if (state.quotaHitCount > 0) return; // Never spend writes once quota is exhausted
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;

  const pendingTotal = getPendingTotal(state.pending);
  if (pendingTotal <= 0) return;

  const elapsed = Date.now() - state.lastFlushAt;
  if (!force && (elapsed < FLUSH_MIN_INTERVAL_MS || pendingTotal < FLUSH_MIN_UNITS_DELTA)) {
    return;
  }

  const delta: QuotaDeltaCounters = {
    readUnits: Math.min(MAX_DELTA_PER_FLUSH, Math.max(0, Math.round(state.pending.readUnits))),
    writeUnits: Math.min(MAX_DELTA_PER_FLUSH, Math.max(0, Math.round(state.pending.writeUnits))),
    realtimeUnits: Math.min(MAX_DELTA_PER_FLUSH, Math.max(0, Math.round(state.pending.realtimeUnits))),
    indexLoadsCount: Math.min(450, Math.max(0, Math.round(state.pending.indexLoadsCount))),
    fullLoadsCount: Math.min(450, Math.max(0, Math.round(state.pending.fullLoadsCount))),
    quotaHitCount: Math.min(15, Math.max(0, Math.round(state.pending.quotaHitCount))),
  };

  if (getPendingTotal(delta) <= 0) return;

  flushInFlight = true;
  try {
    await setDoc(
      doc(db, 'platformQuotaDaily', state.dateKey),
      {
        dateKey: state.dateKey,
        readUnits: increment(delta.readUnits),
        writeUnits: increment(delta.writeUnits),
        realtimeUnits: increment(delta.realtimeUnits),
        indexLoadsCount: increment(delta.indexLoadsCount),
        fullLoadsCount: increment(delta.fullLoadsCount),
        quotaHitCount: increment(delta.quotaHitCount),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );

    const latest = readLocalState();
    if (latest.dateKey === state.dateKey) {
      latest.pending = {
        readUnits: Math.max(0, latest.pending.readUnits - delta.readUnits),
        writeUnits: Math.max(0, latest.pending.writeUnits - delta.writeUnits),
        realtimeUnits: Math.max(0, latest.pending.realtimeUnits - delta.realtimeUnits),
        indexLoadsCount: Math.max(0, latest.pending.indexLoadsCount - delta.indexLoadsCount),
        fullLoadsCount: Math.max(0, latest.pending.fullLoadsCount - delta.fullLoadsCount),
        quotaHitCount: Math.max(0, latest.pending.quotaHitCount - delta.quotaHitCount),
      };
      latest.lastFlushAt = Date.now();
      persistLocalState(latest);
    }
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      recordFirestoreQuotaHit();
    }
    // Non-fatal: telemetry must never disrupt user workflows
  } finally {
    flushInFlight = false;
  }
}

export function recordFirestoreRead(
  estimatedBytes: number,
  docCount = 1,
  meta?: { isIndexLoad?: boolean; isFullProjectLoad?: boolean; isRealtime?: boolean }
): void {
  const units = estimateReadUnitsFromBytes(estimatedBytes, docCount);
  const state = readLocalState();
  if (meta?.isRealtime) {
    state.realtimeUnits += units;
    state.pending.realtimeUnits += units;
  } else {
    state.readUnits += units;
    state.pending.readUnits += units;
  }
  if (meta?.isIndexLoad) {
    state.indexLoadsCount += Math.max(1, docCount);
    state.pending.indexLoadsCount += Math.max(1, docCount);
  }
  if (meta?.isFullProjectLoad) {
    state.fullLoadsCount += Math.max(1, docCount);
    state.pending.fullLoadsCount += Math.max(1, docCount);
  }
  persistLocalState(state);
  void flushFirestoreUsageTelemetry(false);
}

export function recordFirestoreWrite(estimatedBytes: number, docCount = 1): void {
  const units = estimateWriteUnitsFromBytes(estimatedBytes, docCount);
  const state = readLocalState();
  state.writeUnits += units;
  state.pending.writeUnits += units;
  persistLocalState(state);
  void flushFirestoreUsageTelemetry(false);
}

export function recordFirestoreQuotaHit(): void {
  const state = readLocalState();
  state.quotaHitCount += 1;
  state.pending.quotaHitCount += 1;
  state.lastQuotaHitAt = new Date().toISOString();
  persistLocalState(state);
}

export function getLocalQuotaSnapshot(): AdminDailyQuotaReport {
  const state = readLocalState();
  const evalResult = evaluateQuotaHealthStatus(
    state.readUnits,
    state.writeUnits,
    state.realtimeUnits,
    state.quotaHitCount
  );
  return {
    dateKey: state.dateKey,
    resetCountdown: getPacificMidnightCountdown(),
    readUnits: state.readUnits,
    writeUnits: state.writeUnits,
    realtimeUnits: state.realtimeUnits,
    readCap: FIRESTORE_FREE_DAILY_READ_UNITS,
    writeCap: FIRESTORE_FREE_DAILY_WRITE_UNITS,
    realtimeCap: FIRESTORE_FREE_DAILY_REALTIME_UNITS,
    ...evalResult,
    indexLoadsCount: state.indexLoadsCount,
    fullLoadsCount: state.fullLoadsCount,
    estimatedSavedReadUnits: state.indexLoadsCount * AVG_SAVED_UNITS_PER_INDEX_LOAD,
    quotaHitCount: state.quotaHitCount,
    lastQuotaHitAt: state.lastQuotaHitAt,
    source: 'local_session',
    fetchedAt: new Date().toISOString(),
  };
}

/**
 * Admin-only lightweight reader: fetches 1 single ~200-byte document from /platformQuotaDaily/{todayPacific}
 * and merges any not-yet-flushed local session counters for an immediate, accurate picture.
 */
export async function fetchAdminDailyQuotaReport(): Promise<AdminDailyQuotaReport> {
  const localState = readLocalState();
  const dateKey = localState.dateKey;

  try {
    const snap = await getDoc(doc(db, 'platformQuotaDaily', dateKey));
    if (snap.exists()) {
      const data = snap.data() as Partial<QuotaDeltaCounters>;
      const readUnits = Math.max(localState.readUnits, (Number(data.readUnits) || 0) + localState.pending.readUnits);
      const writeUnits = Math.max(localState.writeUnits, (Number(data.writeUnits) || 0) + localState.pending.writeUnits);
      const realtimeUnits = Math.max(
        localState.realtimeUnits,
        (Number(data.realtimeUnits) || 0) + localState.pending.realtimeUnits
      );
      const indexLoadsCount = Math.max(
        localState.indexLoadsCount,
        (Number(data.indexLoadsCount) || 0) + localState.pending.indexLoadsCount
      );
      const fullLoadsCount = Math.max(
        localState.fullLoadsCount,
        (Number(data.fullLoadsCount) || 0) + localState.pending.fullLoadsCount
      );
      const quotaHitCount = Math.max(
        localState.quotaHitCount,
        (Number(data.quotaHitCount) || 0) + localState.pending.quotaHitCount
      );
      const evalResult = evaluateQuotaHealthStatus(readUnits, writeUnits, realtimeUnits, quotaHitCount);
      return {
        dateKey,
        resetCountdown: getPacificMidnightCountdown(),
        readUnits,
        writeUnits,
        realtimeUnits,
        readCap: FIRESTORE_FREE_DAILY_READ_UNITS,
        writeCap: FIRESTORE_FREE_DAILY_WRITE_UNITS,
        realtimeCap: FIRESTORE_FREE_DAILY_REALTIME_UNITS,
        ...evalResult,
        indexLoadsCount,
        fullLoadsCount,
        estimatedSavedReadUnits: indexLoadsCount * AVG_SAVED_UNITS_PER_INDEX_LOAD,
        quotaHitCount,
        lastQuotaHitAt: localState.lastQuotaHitAt,
        source: 'cloud_aggregate',
        fetchedAt: new Date().toISOString(),
      };
    }
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      recordFirestoreQuotaHit();
    }
  }

  return getLocalQuotaSnapshot();
}
