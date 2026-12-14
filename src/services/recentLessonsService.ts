import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, isFirestoreQuotaError, OperationType } from './firebase';
import {
  estimateObjectUtf8Bytes,
  recordFirestoreQuotaHit,
  recordFirestoreRead,
  recordFirestoreWrite,
} from './firestoreUsageTracker';
import type { LessonProject, RecentCommunityLesson } from '../types/lesson';

const MAX_RECENT_DOC_BYTES = 95_000;
const RECENT_FEED_CACHE_TTL_MS = 15 * 60 * 1000;
const RECENT_FEED_STORAGE_KEY = 'smart_teacher_recent_lessons_cache_v2';
let recentFeedMemoryCache: { fetchedAt: number; items: RecentCommunityLesson[] } | null = null;
let recentFeedInFlight: Promise<RecentCommunityLesson[]> | null = null;
const recentDetailMemoryCache = new Map<string, RecentCommunityLesson>();
const utf8Encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
const RECENT_HEAVY_BINARY_KEYS = new Set([
  'audioBase64',
  'imageBase64',
  'pdfBase64',
  'videoBase64',
  'audioDataUrl',
]);
const RECENT_VERBOSE_INTERNAL_KEYS = new Set([
  'visualPrompt',
  'imagePrompt',
  'speakerNotes',
  'narrationScript',
  'rationale',
]);

function sanitizeId(raw: string): string {
  const cleaned = (raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

function clampStr(val: string | undefined, max: number): string {
  return (val || '').trim().slice(0, max);
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  if (typeof val !== 'object' || val === null) return false;
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

function sanitizeDeep<T>(value: T): T {
  if (typeof value === 'number' && !Number.isFinite(value)) {
    return 0 as unknown as T;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => {
        if (Array.isArray(item)) {
          return {
            __nestedArray: true,
            items: sanitizeDeep(item),
          };
        }
        return sanitizeDeep(item);
      }) as unknown as T;
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        out[k] = sanitizeDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function restoreDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => restoreDeep(item)) as unknown as T;
  }
  if (isPlainObject(value)) {
    if (value.__nestedArray === true && Array.isArray(value.items)) {
      return restoreDeep(value.items) as unknown as T;
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = restoreDeep(v);
    }
    return out as T;
  }
  return value;
}

function stripOversizedDataUrls<T>(value: T, maxLen: number): T {
  if (typeof value === 'string') {
    if (
      value.length > maxLen &&
      (value.startsWith('data:image/') ||
        value.startsWith('data:application/') ||
        value.startsWith('data:audio/') ||
        value.startsWith('data:video/'))
    ) {
      return '' as unknown as T;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripOversizedDataUrls(item, maxLen)) as unknown as T;
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (typeof v === 'string' && RECENT_HEAVY_BINARY_KEYS.has(k) && v.length > maxLen) {
        out[k] = '';
      } else {
        out[k] = stripOversizedDataUrls(v, maxLen);
      }
    }
    return out as T;
  }
  return value;
}

function trimVerboseInternalFields<T>(value: T, maxLen: number): T {
  if (Array.isArray(value)) {
    return value.map((item) => trimVerboseInternalFields(item, maxLen)) as unknown as T;
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (typeof v === 'string' && RECENT_VERBOSE_INTERNAL_KEYS.has(k) && v.length > maxLen) {
        out[k] = v.slice(0, maxLen);
      } else {
        out[k] = trimVerboseInternalFields(v, maxLen);
      }
    }
    return out as T;
  }
  return value;
}

function estimateBytes(value: unknown): number {
  try {
    const str = JSON.stringify(value, (_k, v) => {
      if (v && typeof v === 'object' && !Array.isArray(v) && !isPlainObject(v)) {
        return '__sentinel__';
      }
      return v;
    });
    if (!str) return 0;
    return utf8Encoder ? utf8Encoder.encode(str).length : str.length * 2;
  } catch {
    return 0;
  }
}

function enforceBudget(payload: Record<string, unknown>): Record<string, unknown> {
  // Always strip heavy inline base64 blobs from showcase snapshots so the community feed stays fast and low-quota
  let current = trimVerboseInternalFields(stripOversizedDataUrls(payload, 2_000), 280);
  if (estimateBytes(current) <= MAX_RECENT_DOC_BYTES) return current;

  current = stripOversizedDataUrls(current, 0);
  if (estimateBytes(current) <= MAX_RECENT_DOC_BYTES) return current;

  // Drop heaviest secondary optional modules first if still above the lean showcase cap
  const trimmed = { ...current };
  for (const key of ['educationalReel', 'educationalGame', 'electronicCompetition']) {
    if (key in trimmed && estimateBytes(trimmed) > MAX_RECENT_DOC_BYTES) {
      delete trimmed[key];
    }
  }
  return trimmed;
}

function extractMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (typeof ts === 'object' && ts !== null && 'seconds' in ts && typeof (ts as { seconds: number }).seconds === 'number') {
    return (ts as { seconds: number }).seconds * 1000;
  }
  return 0;
}

function isMissingIndexError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return (
    msg.includes('failed-precondition') ||
    msg.includes('requires an index') ||
    msg.includes('The query requires an index')
  );
}

/**
 * Publishes or updates a sanitized, strictly non-PII community showcase snapshot of a teacher's lesson
 * into /recentLessons/{projectId} so colleagues can discover and preview the latest 3 teacher lessons.
 * Never includes teacher email, file number, or private source files.
 */
export async function syncRecentCommunityLesson(
  project: LessonProject,
  author: { displayName: string; schoolName?: string }
): Promise<void> {
  if (!project?.id || !project?.ownerId || project.isDemoSample) return;
  const projectId = sanitizeId(project.id);
  const ownerId = sanitizeId(project.ownerId);

  // Archived or empty drafts should not appear in the community showcase
  if (project.status === 'archived') {
    await removeRecentCommunityLesson(projectId);
    return;
  }

  const slidesCount = Math.min(60, Math.max(0, project.presentation?.slides?.length || 0));
  const questionsCount = Math.min(100, Math.max(0, project.questionBank?.length || 0));
  const hasContent = Boolean(project.lessonPlan || slidesCount > 0 || project.interactiveLesson || questionsCount > 0);
  if (!hasContent) return;

  const lightCardPayload: Record<string, unknown> = {
    id: projectId,
    projectId,
    ownerId,
    authorName: clampStr(author.displayName, 120) || 'معلم مشارك',
    visibility: 'teachers',
    title: clampStr(project.title, 200) || 'درس تعليمي',
    subject: clampStr(project.subject, 120) || 'عام',
    durationMinutes: Math.min(240, Math.max(10, Math.round(project.durationMinutes || 45))),
    language: project.language === 'en' ? 'en' : 'ar',
    slidesCount,
    questionsCount,
    hasInteractive: Boolean(project.interactiveLesson),
    hasCompetition: Boolean(project.electronicCompetition && (project.electronicCompetition.questions?.length || 0) > 0),
    hasGame: Boolean(project.educationalGame),
    updatedAt: serverTimestamp(),
  };

  const school = clampStr(author.schoolName, 160);
  if (school) lightCardPayload.schoolName = school;
  const stage = clampStr(project.stage, 100);
  if (stage) lightCardPayload.stage = stage;
  const grade = clampStr(project.grade, 100);
  if (grade) lightCardPayload.grade = grade;
  const semester = clampStr(project.semester, 80);
  if (semester) lightCardPayload.semester = semester;

  const fullDetailBase: Record<string, unknown> = { ...lightCardPayload };
  if (project.lessonPlan) fullDetailBase.lessonPlan = sanitizeDeep(project.lessonPlan);
  if (project.interactiveLesson) fullDetailBase.interactiveLesson = sanitizeDeep(project.interactiveLesson);
  if (project.presentation) fullDetailBase.presentation = sanitizeDeep(project.presentation);
  if (project.electronicCompetition) fullDetailBase.electronicCompetition = sanitizeDeep(project.electronicCompetition);
  if (project.educationalGame) fullDetailBase.educationalGame = sanitizeDeep(project.educationalGame);
  if (project.educationalReel) fullDetailBase.educationalReel = sanitizeDeep(project.educationalReel);
  if (Array.isArray(project.questionBank)) fullDetailBase.questionBank = sanitizeDeep(project.questionBank.slice(0, 80));
  if (project.designConfig) fullDetailBase.designConfig = sanitizeDeep(project.designConfig);

  const safeDetailPayload = enforceBudget(fullDetailBase);
  const cardRef = doc(db, 'recentLessons', projectId);
  const detailRef = doc(db, 'recentLessonDetails', projectId);

  try {
    const existingCard = await getDoc(cardRef);
    recordFirestoreRead(existingCard.exists() ? estimateObjectUtf8Bytes(existingCard.data()) : 128, 1);
    if (existingCard.exists()) {
      const cardUpdate = { ...lightCardPayload };
      delete cardUpdate.id;
      delete cardUpdate.projectId;
      delete cardUpdate.ownerId;
      delete cardUpdate.visibility;
      delete cardUpdate.createdAt;
      await updateDoc(cardRef, cardUpdate);
      recordFirestoreWrite(estimateObjectUtf8Bytes(cardUpdate), 1);
    } else {
      const cardCreate = { ...lightCardPayload, createdAt: serverTimestamp() };
      await setDoc(cardRef, cardCreate);
      recordFirestoreWrite(estimateObjectUtf8Bytes(cardCreate), 1);
    }

    // Write full sanitized showcase snapshot into on-demand /recentLessonDetails/{projectId}
    try {
      const existingDetail = await getDoc(detailRef);
      recordFirestoreRead(existingDetail.exists() ? estimateObjectUtf8Bytes(existingDetail.data()) : 128, 1);
      if (existingDetail.exists()) {
        const detailUpdate = { ...safeDetailPayload };
        delete detailUpdate.id;
        delete detailUpdate.projectId;
        delete detailUpdate.ownerId;
        delete detailUpdate.visibility;
        delete detailUpdate.createdAt;
        await updateDoc(detailRef, detailUpdate);
        recordFirestoreWrite(estimateObjectUtf8Bytes(detailUpdate), 1);
      } else {
        const detailCreate = { ...safeDetailPayload, createdAt: serverTimestamp() };
        await setDoc(detailRef, detailCreate);
        recordFirestoreWrite(estimateObjectUtf8Bytes(detailCreate), 1);
      }
    } catch (detailErr) {
      console.warn('Recent lesson detail sync skipped:', detailErr);
    }
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      recordFirestoreQuotaHit();
    }
    // Non-fatal: never block teacher's main lesson save
    console.warn('Recent community lesson sync skipped:', err);
  }
}

export async function removeRecentCommunityLesson(projectId: string): Promise<void> {
  const safeId = sanitizeId(projectId);
  if (!safeId) return;
  recentDetailMemoryCache.delete(safeId);
  try {
    await deleteDoc(doc(db, 'recentLessons', safeId));
  } catch {
    // Non-fatal if doc did not exist
  }
  try {
    await deleteDoc(doc(db, 'recentLessonDetails', safeId));
  } catch {
    // Non-fatal if detail doc did not exist
  }
}

/**
 * Loads the full community lesson preview payload ONLY on demand when a teacher clicks Preview/Clone.
 * Falls back transparently to legacy inline fields if the card already carries them.
 */
export async function fetchCommunityLessonDetail(
  card: RecentCommunityLesson
): Promise<RecentCommunityLesson> {
  const safeId = sanitizeId(card.projectId || card.id);
  const cached = recentDetailMemoryCache.get(safeId);
  if (cached) return cached;

  // Legacy card already carries inline content -> zero extra Firestore reads!
  if (card.lessonPlan || card.presentation || card.interactiveLesson || (card.questionBank && card.questionBank.length > 0)) {
    recentDetailMemoryCache.set(safeId, card);
    return card;
  }

  try {
    const snap = await getDoc(doc(db, 'recentLessonDetails', safeId));
    if (snap.exists()) {
      const raw = snap.data();
      recordFirestoreRead(estimateObjectUtf8Bytes(raw), 1);
      const hydrated = {
        ...card,
        ...restoreDeep(raw as RecentCommunityLesson),
        id: safeId,
      };
      recentDetailMemoryCache.set(safeId, hydrated);
      return hydrated;
    }
  } catch (err) {
    if (isFirestoreQuotaError(err)) {
      recordFirestoreQuotaHit();
    }
    console.warn('Could not load recentLessonDetails on demand:', err);
  }
  return card;
}

function readCachedRecentFeed(): RecentCommunityLesson[] | null {
  const now = Date.now();
  if (recentFeedMemoryCache && now - recentFeedMemoryCache.fetchedAt < RECENT_FEED_CACHE_TTL_MS) {
    return recentFeedMemoryCache.items;
  }
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(RECENT_FEED_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { fetchedAt?: number; items?: RecentCommunityLesson[] };
    if (
      typeof parsed?.fetchedAt === 'number' &&
      Array.isArray(parsed.items) &&
      now - parsed.fetchedAt < RECENT_FEED_CACHE_TTL_MS
    ) {
      recentFeedMemoryCache = { fetchedAt: parsed.fetchedAt, items: parsed.items };
      return parsed.items;
    }
  } catch {
    // Ignore storage read issues
  }
  return null;
}

function writeCachedRecentFeed(items: RecentCommunityLesson[]): void {
  const entry = { fetchedAt: Date.now(), items };
  recentFeedMemoryCache = entry;
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(RECENT_FEED_STORAGE_KEY, JSON.stringify(entry));
  } catch {
    // Ignore sessionStorage quota issues
  }
}

/**
 * Quota-efficient one-time fetch returning the latest N (default 3) lessons produced across teachers.
 * Uses a 5-minute in-memory + sessionStorage cache and deduplicates concurrent callers so dashboard
 * re-renders never burn repeated Firestore read units.
 */
export async function fetchLatestCommunityLessons(
  limitCount: number = 3,
  options?: { forceRefresh?: boolean }
): Promise<RecentCommunityLesson[]> {
  const path = 'recentLessons';
  const safeLimit = Math.max(1, Math.min(12, Math.round(limitCount)));

  if (!options?.forceRefresh) {
    const cached = readCachedRecentFeed();
    if (cached) {
      return cached.slice(0, safeLimit);
    }
    if (recentFeedInFlight) {
      const pending = await recentFeedInFlight;
      return pending.slice(0, safeLimit);
    }
  }

  const runFetch = async (): Promise<RecentCommunityLesson[]> => {
    const orderedQuery = query(
      collection(db, path),
      where('visibility', '==', 'teachers'),
      orderBy('updatedAt', 'desc'),
      limit(safeLimit)
    );

    try {
      const snap = await getDocs(orderedQuery);
      let totalBytes = 0;
      const items = snap.docs
        .map((d) => {
          const raw = d.data();
          totalBytes += estimateObjectUtf8Bytes(raw);
          return { ...restoreDeep(raw as RecentCommunityLesson), id: d.id };
        })
        .sort((a, b) => extractMillis(b.updatedAt || b.createdAt) - extractMillis(a.updatedAt || a.createdAt))
        .slice(0, safeLimit);
      recordFirestoreRead(totalBytes, Math.max(1, snap.docs.length));
      writeCachedRecentFeed(items);
      return items;
    } catch (error) {
      if (isMissingIndexError(error)) {
        try {
          const fallbackQuery = query(
            collection(db, path),
            where('visibility', '==', 'teachers'),
            limit(Math.max(6, safeLimit * 2))
          );
          const snap = await getDocs(fallbackQuery);
          let totalBytes = 0;
          const items = snap.docs
            .map((d) => {
              const raw = d.data();
              totalBytes += estimateObjectUtf8Bytes(raw);
              return { ...restoreDeep(raw as RecentCommunityLesson), id: d.id };
            })
            .sort((a, b) => extractMillis(b.updatedAt || b.createdAt) - extractMillis(a.updatedAt || a.createdAt))
            .slice(0, safeLimit);
          recordFirestoreRead(totalBytes, Math.max(1, snap.docs.length));
          writeCachedRecentFeed(items);
          return items;
        } catch (fallbackErr) {
          if (isFirestoreQuotaError(fallbackErr)) {
            recordFirestoreQuotaHit();
            console.warn('Firestore daily read quota reached while loading recentLessons.');
            return recentFeedMemoryCache?.items || [];
          }
          handleFirestoreError(fallbackErr, OperationType.LIST, path);
        }
      }

      if (isFirestoreQuotaError(error)) {
        recordFirestoreQuotaHit();
        console.warn('Firestore daily read quota reached while loading recentLessons.');
        return recentFeedMemoryCache?.items || [];
      }

      handleFirestoreError(error, OperationType.LIST, path);
    }
  };

  recentFeedInFlight = runFetch();
  try {
    const result = await recentFeedInFlight;
    return result.slice(0, safeLimit);
  } finally {
    recentFeedInFlight = null;
  }
}

/**
 * Quota-friendly wrapper preserved for backward compatibility: fetches the latest N lessons once
 * (backed by the 5-minute cache) instead of keeping an unbounded real-time listener open.
 */
export function subscribeLatestCommunityLessons(
  limitCount: number = 3,
  onData: (lessons: RecentCommunityLesson[]) => void,
  onError?: (err: Error) => void
): () => void {
  let disposed = false;
  void fetchLatestCommunityLessons(limitCount)
    .then((items) => {
      if (!disposed) onData(items);
    })
    .catch((err) => {
      if (!disposed && onError && err instanceof Error) onError(err);
    });
  return () => {
    disposed = true;
  };
}

/**
 * Converts a RecentCommunityLesson showcase snapshot into a read-only LessonProject shape
 * suitable for the interactive preview modal.
 */
export function communityLessonToPreviewProject(item: RecentCommunityLesson): LessonProject {
  return {
    id: item.projectId || item.id,
    ownerId: item.ownerId,
    title: item.title,
    subject: item.subject,
    stage: item.stage || '',
    grade: item.grade || '',
    semester: item.semester || '',
    durationMinutes: item.durationMinutes || 45,
    studentLevel: 'متوسط',
    language: item.language || 'ar',
    lessonType: 'درس صفي',
    requestedSlides: item.slidesCount || 10,
    interactivityLevel: 'تفاعلي',
    teachingStyle: 'نشط',
    status: 'ready',
    lessonPlan: item.lessonPlan,
    interactiveLesson: item.interactiveLesson,
    presentation: item.presentation,
    electronicCompetition: item.electronicCompetition,
    educationalGame: item.educationalGame,
    educationalReel: item.educationalReel,
    questionBank: item.questionBank,
    designConfig: item.designConfig || {
      templateId: 'royal_navy',
      primaryColor: '#0B1F3A',
      accentColor: '#C6A253',
      backgroundColor: '#FFFFFF',
      textColor: '#0B1F3A',
      fontFamily: 'Cairo',
      fontSize: 'standard',
      slideDensity: 'balanced',
      imageStyle: 'editorial',
      motionLevel: 'subtle',
      visualTone: 'academic',
    },
    isShared: false,
    revisionCount: 1,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}
