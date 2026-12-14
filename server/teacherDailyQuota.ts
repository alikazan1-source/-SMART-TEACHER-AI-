import type { NextFunction, Response } from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  extractFirebaseIdToken,
  getFirebaseConfig,
  isAdminUser,
  resolveAdminStatus,
  type AuthenticatedRequest,
} from './authMiddleware';
import { logAiEvent, logWarn } from './logger';

/**
 * Server-enforced fair daily AI quota per authenticated teacher (keyed strictly by verified Firebase UID).
 * Persists state across restarts via atomic local snapshot storage + write-through Firestore sync
 * under `/users/{uid}/dailyAiQuotas/{dateKey}` using the teacher's own verified Firebase ID token.
 */

export type TeacherQuotaCategory = 'lesson' | 'ai_op';

export interface TeacherDailyQuotaSnapshot {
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

interface DailyUsageBucket {
  dateKey: string;
  lessonsUsed: number;
  opsUsed: number;
  updatedAt: number;
}

const DEFAULT_TEACHER_DAILY_LESSONS = 15;
const DEFAULT_TEACHER_DAILY_OPS = 60;
const DEFAULT_ADMIN_DAILY_LESSONS = 100;
const DEFAULT_ADMIN_DAILY_OPS = 300;
const MAX_TRACKED_USERS = 10_000;

const STATE_DIR = path.resolve(os.tmpdir(), 'smart-teacher-ai-state');
const QUOTA_SNAPSHOT_FILE = path.resolve(STATE_DIR, 'daily-quotas.json');

const dailyUsageByUid = new Map<string, DailyUsageBucket>();
const hydratedUidsForDay = new Set<string>();
let diskLoaded = false;
let diskFlushTimer: ReturnType<typeof setTimeout> | null = null;

function parsePositiveIntEnv(envName: string, fallback: number, min: number, max: number): number {
  const raw = Number(process.env[envName]);
  if (!Number.isFinite(raw) || raw < min) return fallback;
  return Math.min(max, Math.floor(raw));
}

export function getUtcDateKey(now = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getNextUtcMidnightIso(now = new Date()): string {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0, 0));
  return next.toISOString();
}

function ensureLoadedFromDisk(todayKey: string): void {
  if (diskLoaded) return;
  diskLoaded = true;
  if (process.env.VITEST === 'true' || process.env.NODE_ENV === 'test') return;
  try {
    if (!fs.existsSync(QUOTA_SNAPSHOT_FILE)) return;
    const raw = fs.readFileSync(QUOTA_SNAPSHOT_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as {
      dateKey?: string;
      buckets?: Record<string, DailyUsageBucket>;
    };
    if (parsed?.dateKey !== todayKey || !parsed.buckets || typeof parsed.buckets !== 'object') {
      return;
    }
    for (const [uid, bucket] of Object.entries(parsed.buckets)) {
      if (
        bucket &&
        bucket.dateKey === todayKey &&
        Number.isFinite(bucket.lessonsUsed) &&
        Number.isFinite(bucket.opsUsed)
      ) {
        dailyUsageByUid.set(uid, {
          dateKey: todayKey,
          lessonsUsed: Math.max(0, Math.floor(bucket.lessonsUsed)),
          opsUsed: Math.max(0, Math.floor(bucket.opsUsed)),
          updatedAt: Number(bucket.updatedAt) || Date.now(),
        });
      }
    }
  } catch {
    // Non-fatal: start fresh if snapshot is missing or unreadable
  }
}

function scheduleDiskFlush(todayKey: string): void {
  if (process.env.VITEST === 'true' || process.env.NODE_ENV === 'test') return;
  if (diskFlushTimer) return;
  diskFlushTimer = setTimeout(() => {
    diskFlushTimer = null;
    try {
      fs.mkdirSync(STATE_DIR, { recursive: true, mode: 0o700 });
      const buckets: Record<string, DailyUsageBucket> = {};
      for (const [uid, bucket] of dailyUsageByUid.entries()) {
        if (bucket.dateKey === todayKey) {
          buckets[uid] = bucket;
        }
      }
      const tempFile = path.resolve(STATE_DIR, `daily-quotas.${process.pid}.${Date.now()}.tmp`);
      fs.writeFileSync(
        tempFile,
        JSON.stringify({ dateKey: todayKey, buckets, savedAt: new Date().toISOString() }),
        { encoding: 'utf-8', mode: 0o600 }
      );
      fs.renameSync(tempFile, QUOTA_SNAPSHOT_FILE);
    } catch {
      // Ignore ephemeral filesystem errors
    }
  }, 400);
  diskFlushTimer.unref?.();
}

function getFirestoreQuotaDocUrl(uid: string, dateKey: string): string | null {
  const cfg = getFirebaseConfig();
  if (!cfg?.projectId) return null;
  const dbId = cfg.firestoreDatabaseId || '(default)';
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    cfg.projectId
  )}/databases/${encodeURIComponent(dbId)}/documents/users/${encodeURIComponent(
    uid
  )}/dailyAiQuotas/${encodeURIComponent(dateKey)}`;
}

async function hydrateBucketFromFirestore(
  uid: string,
  dateKey: string,
  idToken: string
): Promise<void> {
  if (!idToken || process.env.VITEST === 'true' || process.env.NODE_ENV === 'test') return;
  const cacheKey = `${uid}:${dateKey}`;
  if (hydratedUidsForDay.has(cacheKey)) return;
  hydratedUidsForDay.add(cacheKey);
  if (hydratedUidsForDay.size > MAX_TRACKED_USERS) hydratedUidsForDay.clear();

  const url = getFirestoreQuotaDocUrl(uid, dateKey);
  if (!url) return;

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
      signal: AbortSignal.timeout(3_500),
    });
    if (!res.ok) return;
    const data = (await res.json()) as {
      fields?: {
        lessonsUsed?: { integerValue?: string; doubleValue?: number };
        opsUsed?: { integerValue?: string; doubleValue?: number };
      };
    };
    const remoteLessons = Number(
      data.fields?.lessonsUsed?.integerValue ?? data.fields?.lessonsUsed?.doubleValue ?? 0
    );
    const remoteOps = Number(
      data.fields?.opsUsed?.integerValue ?? data.fields?.opsUsed?.doubleValue ?? 0
    );
    if (!Number.isFinite(remoteLessons) || !Number.isFinite(remoteOps)) return;

    const local = getOrCreateBucket(uid);
    if (remoteLessons > local.lessonsUsed || remoteOps > local.opsUsed) {
      local.lessonsUsed = Math.max(local.lessonsUsed, Math.floor(remoteLessons));
      local.opsUsed = Math.max(local.opsUsed, Math.floor(remoteOps));
      local.updatedAt = Date.now();
      scheduleDiskFlush(dateKey);
    }
  } catch {
    // Best-effort hydration; never block teacher requests on Firestore latency
  }
}

function syncBucketToFirestore(
  uid: string,
  bucket: DailyUsageBucket,
  idToken: string
): void {
  if (!idToken || process.env.VITEST === 'true' || process.env.NODE_ENV === 'test') return;
  const url = getFirestoreQuotaDocUrl(uid, bucket.dateKey);
  if (!url) return;

  const body = {
    fields: {
      ownerId: { stringValue: uid },
      dateKey: { stringValue: bucket.dateKey },
      lessonsUsed: { integerValue: String(bucket.lessonsUsed) },
      opsUsed: { integerValue: String(bucket.opsUsed) },
      updatedAtIso: { stringValue: new Date(bucket.updatedAt).toISOString() },
    },
  };

  void fetch(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(4_000),
  }).catch((err) => {
    logWarn('quota_firestore_sync_skipped', { uidPrefix: uid.slice(0, 8), error: err });
  });
}

function getLimitsForUser(user?: {
  email?: string;
  emailVerified?: boolean;
  isAdmin?: boolean;
}): {
  lessonsLimit: number;
  opsLimit: number;
  isAdminTier: boolean;
} {
  const adminTier = isAdminUser(user);
  if (adminTier) {
    return {
      lessonsLimit: parsePositiveIntEnv('ADMIN_DAILY_LESSONS_LIMIT', DEFAULT_ADMIN_DAILY_LESSONS, 10, 5000),
      opsLimit: parsePositiveIntEnv('ADMIN_DAILY_AI_OPS_LIMIT', DEFAULT_ADMIN_DAILY_OPS, 20, 20000),
      isAdminTier: true,
    };
  }
  return {
    lessonsLimit: parsePositiveIntEnv('DAILY_TEACHER_LESSONS_LIMIT', DEFAULT_TEACHER_DAILY_LESSONS, 1, 500),
    opsLimit: parsePositiveIntEnv('DAILY_TEACHER_AI_OPS_LIMIT', DEFAULT_TEACHER_DAILY_OPS, 5, 5000),
    isAdminTier: false,
  };
}

function pruneStaleBuckets(todayKey: string): void {
  if (dailyUsageByUid.size <= MAX_TRACKED_USERS) return;
  for (const [uid, bucket] of dailyUsageByUid.entries()) {
    if (bucket.dateKey !== todayKey) {
      dailyUsageByUid.delete(uid);
    }
  }
  if (dailyUsageByUid.size > MAX_TRACKED_USERS) {
    const oldest = Array.from(dailyUsageByUid.entries()).sort((a, b) => a[1].updatedAt - b[1].updatedAt);
    for (const [uid] of oldest.slice(0, dailyUsageByUid.size - MAX_TRACKED_USERS)) {
      dailyUsageByUid.delete(uid);
    }
  }
}

function getOrCreateBucket(uid: string, now = new Date()): DailyUsageBucket {
  const todayKey = getUtcDateKey(now);
  ensureLoadedFromDisk(todayKey);
  pruneStaleBuckets(todayKey);
  const existing = dailyUsageByUid.get(uid);
  if (existing && existing.dateKey === todayKey) {
    return existing;
  }
  const fresh: DailyUsageBucket = {
    dateKey: todayKey,
    lessonsUsed: 0,
    opsUsed: 0,
    updatedAt: now.getTime(),
  };
  dailyUsageByUid.set(uid, fresh);
  return fresh;
}

function buildSnapshot(
  bucket: DailyUsageBucket,
  limits: { lessonsLimit: number; opsLimit: number; isAdminTier: boolean },
  now = new Date()
): TeacherDailyQuotaSnapshot {
  return {
    dateKey: bucket.dateKey,
    lessonsUsed: bucket.lessonsUsed,
    lessonsLimit: limits.lessonsLimit,
    lessonsRemaining: Math.max(0, limits.lessonsLimit - bucket.lessonsUsed),
    opsUsed: bucket.opsUsed,
    opsLimit: limits.opsLimit,
    opsRemaining: Math.max(0, limits.opsLimit - bucket.opsUsed),
    resetAtIso: getNextUtcMidnightIso(now),
    isAdminTier: limits.isAdminTier,
  };
}

export function getTeacherDailyQuotaSnapshot(
  uid: string,
  user?: { email?: string; emailVerified?: boolean; isAdmin?: boolean },
  now = new Date()
): TeacherDailyQuotaSnapshot {
  const bucket = getOrCreateBucket(uid, now);
  const limits = getLimitsForUser(user);
  return buildSnapshot(bucket, limits, now);
}

export async function getTeacherDailyQuotaSnapshotHydrated(
  req: AuthenticatedRequest,
  now = new Date()
): Promise<TeacherDailyQuotaSnapshot> {
  const uid = req.user?.uid || '';
  const todayKey = getUtcDateKey(now);
  await Promise.all([
    resolveAdminStatus(req),
    hydrateBucketFromFirestore(uid, todayKey, extractFirebaseIdToken(req)),
  ]);
  return getTeacherDailyQuotaSnapshot(uid, req.user, now);
}

export function reserveTeacherDailyQuota(
  uid: string,
  category: TeacherQuotaCategory,
  user?: { email?: string; emailVerified?: boolean; isAdmin?: boolean },
  now = new Date()
): { allowed: boolean; snapshot: TeacherDailyQuotaSnapshot } {
  const bucket = getOrCreateBucket(uid, now);
  const limits = getLimitsForUser(user);

  const wouldExceedLessons = category === 'lesson' && bucket.lessonsUsed >= limits.lessonsLimit;
  const wouldExceedOps = bucket.opsUsed >= limits.opsLimit;

  if (wouldExceedLessons || wouldExceedOps) {
    return {
      allowed: false,
      snapshot: buildSnapshot(bucket, limits, now),
    };
  }

  if (category === 'lesson') {
    bucket.lessonsUsed += 1;
  }
  bucket.opsUsed += 1;
  bucket.updatedAt = now.getTime();
  scheduleDiskFlush(bucket.dateKey);

  return {
    allowed: true,
    snapshot: buildSnapshot(bucket, limits, now),
  };
}

export function refundTeacherDailyQuota(
  uid: string,
  category: TeacherQuotaCategory,
  now = new Date()
): void {
  const todayKey = getUtcDateKey(now);
  const bucket = dailyUsageByUid.get(uid);
  if (!bucket || bucket.dateKey !== todayKey) return;
  if (category === 'lesson' && bucket.lessonsUsed > 0) {
    bucket.lessonsUsed -= 1;
  }
  if (bucket.opsUsed > 0) {
    bucket.opsUsed -= 1;
  }
  bucket.updatedAt = now.getTime();
  scheduleDiskFlush(todayKey);
}

export function getAllTrackedTeacherDailyQuotas(
  now = new Date()
): Record<string, { lessonsUsed: number; opsUsed: number; dateKey: string }> {
  const todayKey = getUtcDateKey(now);
  ensureLoadedFromDisk(todayKey);
  pruneStaleBuckets(todayKey);
  const out: Record<string, { lessonsUsed: number; opsUsed: number; dateKey: string }> = {};
  for (const [uid, bucket] of dailyUsageByUid.entries()) {
    if (bucket.dateKey === todayKey) {
      out[uid] = {
        lessonsUsed: bucket.lessonsUsed,
        opsUsed: bucket.opsUsed,
        dateKey: bucket.dateKey,
      };
    }
  }
  return out;
}

export function clearTeacherDailyQuotaForTest(): void {
  dailyUsageByUid.clear();
  hydratedUidsForDay.clear();
  diskLoaded = false;
  if (diskFlushTimer) {
    clearTimeout(diskFlushTimer);
    diskFlushTimer = null;
  }
}

/**
 * Express middleware that enforces the authenticated teacher's daily AI quota.
 * Must run AFTER `verifyFirebaseToken`.
 * Hydrates from persistent storage/Firestore on first daily request, syncs reservations,
 * and automatically refunds the reserved unit if the endpoint responds with HTTP >= 400.
 */
export function enforceTeacherDailyQuota(category: TeacherQuotaCategory) {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    const uid = req.user?.uid;
    if (!uid) {
      res.status(401).json({ error: 'يلزم تسجيل الدخول بحساب معلّم أولاً لإتمام هذه العملية.' });
      return;
    }

    const idToken = extractFirebaseIdToken(req);
    const todayKey = getUtcDateKey();
    await Promise.all([
      resolveAdminStatus(req),
      hydrateBucketFromFirestore(uid, todayKey, idToken),
    ]);

    const reservation = reserveTeacherDailyQuota(uid, category, req.user);
    if (!reservation.allowed) {
      const isLessonLimit =
        category === 'lesson' && reservation.snapshot.lessonsRemaining <= 0;
      const resetHourUtc = new Date(reservation.snapshot.resetAtIso).toLocaleTimeString('ar', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'UTC',
      });
      logAiEvent({
        event: 'ai_quota_exceeded',
        uid,
        taskName: category,
        reason: isLessonLimit ? 'lesson_limit' : 'ops_limit',
      });
      res.status(429).json({
        error: isLessonLimit
          ? `بلغت حصتك اليومية المجانية من تحضير الدروس (${reservation.snapshot.lessonsLimit} درسًا اليوم). يتجدد رصيدك تلقائيًا عند منتصف الليل بتوقيت UTC (${resetHourUtc}).`
          : `بلغت حصتك اليومية المجانية من عمليات الذكاء الاصطناعي (${reservation.snapshot.opsLimit} عملية اليوم). يتجدد رصيدك تلقائيًا عند منتصف الليل بتوقيت UTC (${resetHourUtc}).`,
        code: 'DAILY_TEACHER_QUOTA_EXCEEDED',
        quota: reservation.snapshot,
      });
      return;
    }

    const reservedBucket = getOrCreateBucket(uid);
    syncBucketToFirestore(uid, reservedBucket, idToken);

    let refunded = false;
    res.locals.refundDailyQuota = () => {
      if (refunded) return;
      refunded = true;
      refundTeacherDailyQuota(uid, category);
      const updated = getOrCreateBucket(uid);
      syncBucketToFirestore(uid, updated, idToken);
    };

    res.on('finish', () => {
      if (res.statusCode >= 400 && !refunded) {
        refunded = true;
        refundTeacherDailyQuota(uid, category);
        const updated = getOrCreateBucket(uid);
        syncBucketToFirestore(uid, updated, idToken);
      }
    });

    next();
  };
}
