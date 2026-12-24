import {
  collection,
  deleteDoc,
  doc,
  documentId,
  DocumentData,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  Query,
  QueryDocumentSnapshot,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
} from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { User } from 'firebase/auth';
import { auth, db, handleFirestoreError, OperationType, storage } from './firebase';
import { removeRecentCommunityLesson, syncRecentCommunityLesson } from './recentLessonsService';
import { trackProjectLoadFailure, trackProjectSaveFailure } from './errorService';
import { isRetryableFirestoreError, retryWithExponentialBackoff } from './retryService';
import {
  cacheTeacherLibraryOffline,
  clearOfflineTeacherCache,
  getCachedFullProjectById,
  loadTeacherLibraryOffline,
  scheduleTeacherLibraryOfflineCache,
  upsertSingleCachedProjectOffline,
} from './offlineStore';
import {
  estimateObjectUtf8Bytes,
  recordFirestoreRead,
  recordFirestoreWrite,
} from './firestoreUsageTracker';
import { createVisibilityManagedSubscription } from './visibilityListenerManager';
import { DESIGN_TEMPLATES } from '../data/templates';
import { resolveLessonExecutiveSummary } from '../utils/lessonAudioScript';
import { computeLessonCompletenessTasks } from './taskReminderService';
import type {
  DesignConfig,
  LessonProject,
  LessonScheduleMeta,
  PresentationTemplateId,
  ProjectAssetMeta,
  ProjectIndexSummary,
  ProjectRevision,
  SharedSubmission,
  TeacherProfile,
} from '../types/lesson';

const OFFLINE_CACHE_KEY = 'smart_teacher_ai_offline_projects_v1';

export function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

export function generateProjectId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `proj_${Date.now()}_${rand}`;
}

export function generateShareToken(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function clampString(val: string | undefined, max: number): string {
  return (val || '').trim().slice(0, max);
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  if (typeof val !== 'object' || val === null) return false;
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

export function sanitizeForFirestoreDeep<T>(value: T): T {
  if (typeof value === 'number' && !Number.isFinite(value)) {
    return 0 as unknown as T;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => {
        // Firestore strictly prohibits nested arrays (e.g., slide tableData.rows: string[][])
        if (Array.isArray(item)) {
          return {
            __nestedArray: true,
            items: sanitizeForFirestoreDeep(item),
          };
        }
        return sanitizeForFirestoreDeep(item);
      }) as unknown as T;
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        out[k] = sanitizeForFirestoreDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

export function restoreFromFirestoreDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => restoreFromFirestoreDeep(item)) as unknown as T;
  }
  if (isPlainObject(value)) {
    if (value.__nestedArray === true && Array.isArray(value.items)) {
      return restoreFromFirestoreDeep(value.items) as unknown as T;
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = restoreFromFirestoreDeep(v);
    }
    return out as T;
  }
  return value;
}

const MAX_FIRESTORE_DOC_BYTES = 880_000;
const utf8Encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

function estimateUtf8Bytes(value: unknown): number {
  try {
    const serialized = JSON.stringify(value, (_key, val) => {
      if (val && typeof val === 'object' && !Array.isArray(val) && !isPlainObject(val)) {
        return '__firestore_sentinel__';
      }
      return val;
    });
    if (!serialized) return 0;
    return utf8Encoder ? utf8Encoder.encode(serialized).length : serialized.length * 2;
  } catch {
    return 0;
  }
}

const HEAVY_BINARY_KEYS = new Set([
  'audioBase64',
  'imageBase64',
  'pdfBase64',
  'videoBase64',
  'audioDataUrl',
]);

function stripOversizedDataUrls<T>(value: T, maxDataUrlLen: number): T {
  if (typeof value === 'string') {
    if (
      value.length > maxDataUrlLen &&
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
    return value.map((item) => stripOversizedDataUrls(item, maxDataUrlLen)) as unknown as T;
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (typeof v === 'string' && HEAVY_BINARY_KEYS.has(k) && v.length > maxDataUrlLen) {
        out[k] = '';
      } else {
        out[k] = stripOversizedDataUrls(v, maxDataUrlLen);
      }
    }
    return out as T;
  }
  return value;
}

function trimStringField(obj: Record<string, unknown> | undefined, key: string, maxChars: number): void {
  if (!obj || typeof obj[key] !== 'string') return;
  const val = obj[key] as string;
  if (val.length > maxChars) {
    obj[key] = val.slice(0, maxChars);
  }
}

function trimLongVerboseStrings<T>(value: T, maxLen: number, targetKeys: ReadonlySet<string>): T {
  if (Array.isArray(value)) {
    return value.map((item) => trimLongVerboseStrings(item, maxLen, targetKeys)) as unknown as T;
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (typeof v === 'string' && targetKeys.has(k) && v.length > maxLen) {
        out[k] = v.slice(0, maxLen);
      } else {
        out[k] = trimLongVerboseStrings(v, maxLen, targetKeys);
      }
    }
    return out as T;
  }
  return value;
}

/**
 * Ensures any Firestore document payload stays safely below Firestore's 1 MiB (1,048,576 bytes)
 * hard limit by stripping oversized inline binary data URLs and progressively trimming
 * non-critical raw extracted text / verbose notes when needed.
 */
export function enforceFirestoreDocumentBudget<T extends Record<string, unknown>>(
  payload: T,
  maxBytes: number = MAX_FIRESTORE_DOC_BYTES
): T {
  const initialBytes = estimateUtf8Bytes(payload);
  let current = stripOversizedDataUrls(payload, 28_000);
  if (estimateUtf8Bytes(current) <= maxBytes) {
    if (initialBytes > maxBytes) {
      console.warn(
        `[FirestoreBudget] Trimmed oversized inline media (${Math.round(initialBytes / 1024)}KB -> ${Math.round(estimateUtf8Bytes(current) / 1024)}KB).`
      );
    }
    return current;
  }

  // Stage 1: trim raw extracted text and large page breakdowns
  if (isPlainObject(current.sourceFile)) {
    const sf = { ...current.sourceFile };
    trimStringField(sf, 'rawText', 20_000);
    trimStringField(sf, 'extractedText', 20_000);
    current = { ...current, sourceFile: sf };
  }
  if (isPlainObject(current.analysis)) {
    const an = { ...current.analysis };
    trimStringField(an, 'extractedText', 20_000);
    trimStringField(an, 'rawText', 20_000);
    trimStringField(an, 'fullText', 20_000);
    if (Array.isArray(an.pageBreakdown)) {
      an.pageBreakdown = an.pageBreakdown.slice(0, 24).map((p) => {
        if (!isPlainObject(p)) return p;
        const copy = { ...p };
        trimStringField(copy, 'text', 700);
        trimStringField(copy, 'summary', 500);
        trimStringField(copy, 'content', 700);
        return copy;
      });
    }
    current = { ...current, analysis: an };
  }
  if (estimateUtf8Bytes(current) <= maxBytes) return current;

  // Stage 2: further compact raw text & optional audit diagnostics
  if (isPlainObject(current.sourceFile)) {
    const sf = { ...current.sourceFile };
    trimStringField(sf, 'rawText', 8_000);
    trimStringField(sf, 'extractedText', 8_000);
    current = { ...current, sourceFile: sf };
  }
  if (isPlainObject(current.analysis)) {
    const an = { ...current.analysis };
    trimStringField(an, 'extractedText', 8_000);
    trimStringField(an, 'rawText', 8_000);
    trimStringField(an, 'fullText', 8_000);
    if (Array.isArray(an.pageBreakdown)) {
      an.pageBreakdown = an.pageBreakdown.slice(0, 12).map((p) => {
        if (!isPlainObject(p)) return p;
        const copy = { ...p };
        trimStringField(copy, 'text', 320);
        trimStringField(copy, 'summary', 260);
        trimStringField(copy, 'content', 320);
        return copy;
      });
    }
    current = { ...current, analysis: an };
  }
  if ('qualityAudit' in current && estimateUtf8Bytes(current) > maxBytes) {
    const next = { ...current };
    delete next.qualityAudit;
    current = next;
  }
  if (estimateUtf8Bytes(current) <= maxBytes) return current;

  // Stage 3: strict safety floor — strip remaining medium inline data URLs and verbose helper notes
  current = stripOversizedDataUrls(current, 4_000);
  if (isPlainObject(current.sourceFile)) {
    const sf = { ...current.sourceFile };
    trimStringField(sf, 'rawText', 2_500);
    trimStringField(sf, 'extractedText', 2_500);
    current = { ...current, sourceFile: sf };
  }
  if (isPlainObject(current.analysis)) {
    const an = { ...current.analysis };
    trimStringField(an, 'extractedText', 2_500);
    delete an.pageBreakdown;
    current = { ...current, analysis: an };
  }
  current = trimLongVerboseStrings(
    current,
    450,
    new Set(['speakerNotes', 'visualPrompt', 'imagePrompt', 'teacherNotes', 'rationale', 'narrationScript'])
  );

  // Stage 4: final safeguard — strip any remaining inline data URLs regardless of size
  if (estimateUtf8Bytes(current) > maxBytes) {
    current = stripOversizedDataUrls(current, 0);
  }
  console.warn(
    `[FirestoreBudget] Compacted large lesson document (${Math.round(initialBytes / 1024)}KB -> ${Math.round(estimateUtf8Bytes(current) / 1024)}KB) to stay under Firestore 1MB limit.`
  );

  return current;
}

function extractMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (typeof ts === 'object' && ts !== null && 'seconds' in ts && typeof (ts as { seconds: number }).seconds === 'number') {
    return (ts as { seconds: number }).seconds * 1000;
  }
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

function sortProjectsByUpdatedDesc(items: LessonProject[]): LessonProject[] {
  return [...items].sort(
    (a, b) =>
      extractMillis(b.updatedAt || b.createdAt) - extractMillis(a.updatedAt || a.createdAt)
  );
}

// Local offline cache for PWA support when network is unavailable (idle-scheduled to avoid blocking mobile frames)
export function saveProjectsOfflineCache(uid: string, projects: LessonProject[]) {
  scheduleTeacherLibraryOfflineCache(uid, projects);
}

export function loadProjectsOfflineCache(uid: string): LessonProject[] {
  try {
    const raw = localStorage.getItem(`${OFFLINE_CACHE_KEY}_${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function loadProjectsOfflineCacheAsync(uid: string): Promise<LessonProject[]> {
  return loadTeacherLibraryOffline(uid);
}

export async function ensureTeacherProfile(
  user: User,
  initialMeta?: { displayName?: string; fileNumber?: string }
): Promise<TeacherProfile | null> {
  const path = `users/${user.uid}`;
  const cleanMetaName = clampString(initialMeta?.displayName, 120);
  const cleanMetaFile = clampString(initialMeta?.fileNumber, 60);
  try {
    const snap = await retryWithExponentialBackoff(
      () => getDoc(doc(db, 'users', user.uid)),
      { maxAttempts: 3, baseDelayMs: 400, shouldRetry: isRetryableFirestoreError }
    );
    if (snap.exists()) {
      const existing = snap.data() as TeacherProfile;
      const patch: Record<string, unknown> = {};
      if (cleanMetaName && cleanMetaName !== existing.displayName) {
        patch.displayName = cleanMetaName;
      }
      if (cleanMetaFile && cleanMetaFile !== (existing.fileNumber || '')) {
        patch.fileNumber = cleanMetaFile;
      }
      if (user.emailVerified && Object.keys(patch).length > 0) {
        try {
          await retryWithExponentialBackoff(
            () =>
              updateDoc(doc(db, 'users', user.uid), {
                ...patch,
                updatedAt: serverTimestamp(),
              }),
            { maxAttempts: 3, baseDelayMs: 400, shouldRetry: isRetryableFirestoreError }
          );
          return { ...existing, ...patch } as TeacherProfile;
        } catch {
          // Return merged view even if Firestore update is skipped
          return { ...existing, ...patch } as TeacherProfile;
        }
      }
      return {
        ...existing,
        ...(cleanMetaName ? { displayName: cleanMetaName } : {}),
        ...(cleanMetaFile ? { fileNumber: cleanMetaFile } : {}),
      };
    }

    const resolvedName = clampString(
      cleanMetaName || user.displayName || user.email?.split('@')[0] || 'المعلم',
      120
    );

    if (!user.emailVerified) {
      return {
        uid: user.uid,
        displayName: resolvedName,
        email: clampString(user.email || '', 200),
        ...(cleanMetaFile ? { fileNumber: cleanMetaFile } : {}),
        preferredLanguage: 'ar',
        defaultDuration: 35,
        role: 'teacher',
        planTier: 'starter',
        aiGenerationsCount: 0,
      };
    }

    const newProfile = {
      uid: sanitizeId(user.uid),
      displayName: resolvedName,
      email: clampString(user.email || '', 200),
      ...(cleanMetaFile ? { fileNumber: cleanMetaFile } : {}),
      schoolName: '',
      specialty: '',
      preferredLanguage: 'ar' as const,
      defaultDuration: 35,
      role: 'teacher' as const,
      planTier: 'starter' as const,
      aiGenerationsCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await retryWithExponentialBackoff(
      () => setDoc(doc(db, 'users', user.uid), newProfile),
      { maxAttempts: 3, baseDelayMs: 400, shouldRetry: isRetryableFirestoreError }
    );
    return newProfile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateTeacherProfile(
  uid: string,
  updates: Partial<
    Pick<
      TeacherProfile,
      | 'displayName'
      | 'fileNumber'
      | 'schoolName'
      | 'schoolLogoDataUrl'
      | 'specialty'
      | 'preferredLanguage'
      | 'defaultDuration'
      | 'appearance'
      | 'onboardingCompleted'
      | 'customPublicUrl'
    >
  >
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.displayName !== undefined) payload.displayName = clampString(updates.displayName, 120) || 'المعلم';
    if (updates.fileNumber !== undefined) payload.fileNumber = clampString(updates.fileNumber, 60);
    if (updates.schoolName !== undefined) payload.schoolName = clampString(updates.schoolName, 160);
    if (updates.schoolLogoDataUrl !== undefined) {
      const rawLogo = (updates.schoolLogoDataUrl || '').trim();
      const isValidLogo =
        rawLogo === '' || /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(rawLogo);
      payload.schoolLogoDataUrl = isValidLogo ? rawLogo.slice(0, 140000) : '';
    }
    if (updates.specialty !== undefined) payload.specialty = clampString(updates.specialty, 120);
    if (updates.preferredLanguage !== undefined) payload.preferredLanguage = updates.preferredLanguage;
    if (updates.defaultDuration !== undefined) {
      payload.defaultDuration = Math.min(240, Math.max(10, Math.round(updates.defaultDuration)));
    }
    if (updates.appearance !== undefined) {
      payload.appearance = sanitizeForFirestoreDeep(updates.appearance);
    }
    if (updates.onboardingCompleted !== undefined) {
      payload.onboardingCompleted = Boolean(updates.onboardingCompleted);
    }
    if (updates.customPublicUrl !== undefined) {
      payload.customPublicUrl = clampString(updates.customPublicUrl, 240);
    }
    await retryWithExponentialBackoff(
      () => updateDoc(doc(db, 'users', uid), payload),
      { maxAttempts: 3, baseDelayMs: 400, shouldRetry: isRetryableFirestoreError }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

/**
 * Real-time cross-device subscription to the authenticated teacher's private profile
 * and synced workspace preferences (language, appearance theme/font, onboarding state, custom URL).
 */
export function subscribeTeacherProfile(
  uid: string,
  onData: (profile: TeacherProfile) => void,
  onError?: (err: Error) => void
): () => void {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}`;
  return createVisibilityManagedSubscription(() =>
    onSnapshot(
      doc(db, 'users', safeUid),
      (snap) => {
        if (!snap.exists()) return;
        const data = restoreFromFirestoreDeep(snap.data() as TeacherProfile);
        onData({ ...data, uid: safeUid });
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.GET, path);
        } catch (wrapped) {
          if (onError && wrapped instanceof Error) onError(wrapped);
        }
      }
    )
  );
}

export async function incrementAiUsageCount(uid: string, currentCount: number): Promise<void> {
  const path = `users/${uid}`;
  try {
    await retryWithExponentialBackoff(
      () =>
        updateDoc(doc(db, 'users', uid), {
          aiGenerationsCount: Math.min(100000, Math.max(0, (currentCount || 0) + 1)),
          updatedAt: serverTimestamp(),
        }),
      { maxAttempts: 3, baseDelayMs: 400, shouldRetry: isRetryableFirestoreError }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export const PROJECTS_PAGE_SIZE = 15;
export type ProjectPageCursor = QueryDocumentSnapshot<DocumentData> | null;
export type ProjectPageDirection = 'desc' | 'asc';

export interface TeacherProjectsPageMeta {
  fromCache: boolean;
  hasPendingWrites: boolean;
  lastDoc: ProjectPageCursor;
  hasMore: boolean;
  direction: ProjectPageDirection;
}

export interface TeacherProjectsPageResult {
  items: LessonProject[];
  lastDoc: ProjectPageCursor;
  hasMore: boolean;
  direction: ProjectPageDirection;
}

function isMissingIndexError(err: unknown): boolean {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const msg = err instanceof Error ? err.message : String(err || '');
  return (
    code === 'failed-precondition' ||
    msg.toLowerCase().includes('requires an index') ||
    msg.toLowerCase().includes('failed-precondition')
  );
}

/**
 * Merges live first-page updates with already-loaded older pages without duplicates,
 * preserving newest-updated ordering across unlimited lessons.
 */
export function mergeProjectPages(
  freshPage: LessonProject[],
  existingProjects: LessonProject[]
): LessonProject[] {
  const byId = new Map<string, LessonProject>();
  for (const item of existingProjects) {
    if (!item.isDemoSample) byId.set(item.id, item);
  }
  for (const item of freshPage) {
    byId.set(item.id, item);
  }
  return sortProjectsByUpdatedDesc(Array.from(byId.values()));
}

let preferredProjectsPageDirection: ProjectPageDirection = 'desc';
let preferredProjectIndexDirection: ProjectPageDirection = 'desc';

const INDEX_MIGRATION_KEY_PREFIX = 'smart_teacher_project_index_migrated_v1_';

function isIndexMigrationDone(uid: string): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(`${INDEX_MIGRATION_KEY_PREFIX}${uid}`) === '1';
  } catch {
    return false;
  }
}

function markIndexMigrationDone(uid: string): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(`${INDEX_MIGRATION_KEY_PREFIX}${uid}`, '1');
    }
  } catch {
    // Ignore storage quota / private mode
  }
}

function resolveDefaultDesignConfig(
  templateId?: string,
  fontFamily?: string
): DesignConfig {
  const matched =
    DESIGN_TEMPLATES.find((t) => t.id === templateId)?.config || DESIGN_TEMPLATES[0].config;
  const validFonts: Array<DesignConfig['fontFamily']> = [
    'Cairo',
    'Tajawal',
    'Plus Jakarta Sans',
    'Arial',
  ];
  const resolvedFont = validFonts.includes(fontFamily as DesignConfig['fontFamily'])
    ? (fontFamily as DesignConfig['fontFamily'])
    : matched.fontFamily;
  return {
    ...matched,
    fontFamily: resolvedFont,
  };
}

/**
 * Builds a compact ~1–2 KB ProjectIndexEntry payload matching firebase-blueprint.json & firestore.rules.
 * Storing only metadata, readiness counts, and a brief summary cuts dashboard read units by >85%.
 */
export function buildProjectIndexPayload(
  project: LessonProject,
  isCreate: boolean
): Record<string, unknown> {
  const lang = project.language === 'en' ? 'en' : 'ar';
  const slidesCount = Math.min(
    60,
    Math.max(0, project.presentation?.slides?.length ?? project.indexSummary?.slidesCount ?? 0)
  );
  const questionsCount = Math.min(
    100,
    Math.max(0, project.questionBank?.length ?? project.indexSummary?.questionsCount ?? 0)
  );
  const stagesCount = Math.min(
    30,
    Math.max(0, project.interactiveLesson?.stages?.length ?? project.indexSummary?.stagesCount ?? 0)
  );
  const officialRows = project.lessonPlan?.officialPrepForm?.rows?.length || 0;
  const timelineBlocks = project.lessonPlan?.timeline?.length || 0;
  const planRowsCount = Math.min(
    100,
    Math.max(0, officialRows || timelineBlocks || project.indexSummary?.planRowsCount || 0)
  );
  const hasLessonPlan = Boolean(
    (project.lessonPlan && planRowsCount > 0) ||
      (project.isLightweightIndex && project.indexSummary?.hasLessonPlan)
  );
  const hasInteractive = Boolean(
    (project.interactiveLesson && stagesCount > 0) ||
      (project.isLightweightIndex && project.indexSummary?.hasInteractive)
  );
  const compCount = Math.min(
    100,
    Math.max(
      0,
      project.electronicCompetition?.questions?.length ??
        project.indexSummary?.competitionCount ??
        0
    )
  );
  const hasCompetition = Boolean(
    compCount > 0 ||
      (project.electronicCompetition?.formativeQuizzes?.length || 0) > 0 ||
      (project.isLightweightIndex && project.indexSummary?.hasCompetition)
  );
  const g = project.educationalGame;
  const hasGame = Boolean(
    (g &&
      ((g.memoryPairs?.length || 0) > 0 ||
        (g.sortItems?.length || 0) > 0 ||
        (g.pathStations?.length || 0) > 0 ||
        (g.wordPuzzles?.length || 0) > 0 ||
        (g.millionaireQuestions?.length || 0) > 0)) ||
      (project.isLightweightIndex && project.indexSummary?.hasGame)
  );
  const reelScenesCount = Math.min(
    50,
    Math.max(0, project.educationalReel?.scenes?.length ?? project.indexSummary?.reelScenesCount ?? 0)
  );
  const hasReel = Boolean(
    reelScenesCount > 0 || (project.isLightweightIndex && project.indexSummary?.hasReel)
  );

  const exec = resolveLessonExecutiveSummary(project, lang);
  const planCompletionPercent = project.isLightweightIndex
    ? Math.min(100, Math.max(0, Math.round(project.indexSummary?.planCompletionPercent ?? (hasLessonPlan ? 100 : 40))))
    : Math.min(100, Math.max(0, Math.round(computeLessonCompletenessTasks(project, lang).completionPercent)));
  const auditScore = project.qualityAudit?.sourceAlignmentScore ?? project.indexSummary?.auditScore;
  const conceptsCount = Math.min(
    200,
    Math.max(0, project.analysis?.concepts?.length ?? project.indexSummary?.conceptsCount ?? 0)
  );
  const quotesCount = Math.min(
    200,
    Math.max(0, project.analysis?.quotes?.length ?? project.indexSummary?.quotesCount ?? 0)
  );

  const highlights = (exec.summary.keyHighlights || [])
    .map((h) => clampString(h, 120))
    .filter(Boolean)
    .slice(0, 3);

  const payload: Record<string, unknown> = {
    id: sanitizeId(project.id),
    ownerId: sanitizeId(project.ownerId),
    title: clampString(project.title, 200) || 'مشروع درس جديد',
    subject: clampString(project.subject, 120) || 'عام',
    stage: clampString(project.stage, 100),
    grade: clampString(project.grade, 100),
    semester: clampString(project.semester, 80),
    durationMinutes: Math.min(240, Math.max(10, Math.round(project.durationMinutes || 45))),
    studentLevel: clampString(project.studentLevel, 80),
    language: lang,
    lessonType: clampString(project.lessonType, 100),
    requestedSlides: Math.min(40, Math.max(4, Math.round(project.requestedSlides || 10))),
    interactivityLevel: clampString(project.interactivityLevel, 60),
    teachingStyle: clampString(project.teachingStyle, 100),
    status: project.status || 'ready',
    isShared: Boolean(project.isShared),
    revisionCount: Math.min(10000, Math.max(0, Math.round(project.revisionCount || 1))),
    slidesCount,
    questionsCount,
    stagesCount,
    hasLessonPlan,
    hasInteractive,
    hasCompetition,
    hasGame,
    hasReel,
    summaryHeadline: clampString(exec.summary.headline, 160),
    summaryOverview: clampString(exec.summary.overview, 340),
    summaryHighlights: highlights,
    summaryFocus: clampString(exec.summary.teachingFocus, 160),
    summaryIsAi: Boolean(exec.isAiGenerated),
    planRowsCount,
    planCompletionPercent,
    conceptsCount,
    quotesCount,
    competitionCount: compCount,
    reelScenesCount,
    templateId: clampString(project.designConfig?.templateId || project.indexSummary?.templateId, 60),
    fontFamily: clampString(project.designConfig?.fontFamily || project.indexSummary?.fontFamily, 40),
    updatedAt: serverTimestamp(),
  };

  if (typeof auditScore === 'number' && Number.isFinite(auditScore)) {
    payload.auditScore = Math.min(100, Math.max(0, Math.round(auditScore)));
  }
  if (typeof project.folderId === 'string') {
    payload.folderId = project.folderId ? sanitizeId(project.folderId) : '';
  }
  if (project.scheduledSession) {
    payload.scheduledSession = sanitizeForFirestoreDeep(project.scheduledSession);
  }
  if (project.shareToken) {
    payload.shareToken = sanitizeId(project.shareToken);
  }
  if (typeof project.collaborationEnabled === 'boolean') {
    payload.collaborationEnabled = project.collaborationEnabled;
  }
  if (project.collabToken) {
    payload.collabToken = sanitizeId(project.collabToken);
  }
  if (isCreate) {
    payload.createdAt = serverTimestamp();
  }

  return sanitizeForFirestoreDeep(payload);
}

/**
 * Hydrates a compact Firestore ProjectIndexEntry document into a dashboard-compatible LessonProject
 * marked with isLightweightIndex: true so full lesson payloads are fetched only on open.
 */
export function indexEntryToLessonProject(
  raw: Record<string, unknown>,
  docId: string
): LessonProject {
  const data = restoreFromFirestoreDeep(raw);
  const templateId = typeof data.templateId === 'string' ? data.templateId : undefined;
  const fontFamily = typeof data.fontFamily === 'string' ? data.fontFamily : undefined;

  const indexSummary: ProjectIndexSummary = {
    slidesCount: Number(data.slidesCount) || 0,
    questionsCount: Number(data.questionsCount) || 0,
    stagesCount: Number(data.stagesCount) || 0,
    hasLessonPlan: Boolean(data.hasLessonPlan),
    hasInteractive: Boolean(data.hasInteractive),
    hasCompetition: Boolean(data.hasCompetition),
    hasGame: Boolean(data.hasGame),
    hasReel: Boolean(data.hasReel),
    summaryHeadline: typeof data.summaryHeadline === 'string' ? data.summaryHeadline : undefined,
    summaryOverview: typeof data.summaryOverview === 'string' ? data.summaryOverview : undefined,
    summaryHighlights: Array.isArray(data.summaryHighlights)
      ? data.summaryHighlights.filter((s): s is string => typeof s === 'string').slice(0, 3)
      : [],
    summaryFocus: typeof data.summaryFocus === 'string' ? data.summaryFocus : undefined,
    summaryIsAi: Boolean(data.summaryIsAi),
    planRowsCount: typeof data.planRowsCount === 'number' ? data.planRowsCount : undefined,
    planCompletionPercent:
      typeof data.planCompletionPercent === 'number' ? data.planCompletionPercent : undefined,
    auditScore: typeof data.auditScore === 'number' ? data.auditScore : undefined,
    conceptsCount: typeof data.conceptsCount === 'number' ? data.conceptsCount : undefined,
    quotesCount: typeof data.quotesCount === 'number' ? data.quotesCount : undefined,
    competitionCount: typeof data.competitionCount === 'number' ? data.competitionCount : undefined,
    reelScenesCount: typeof data.reelScenesCount === 'number' ? data.reelScenesCount : undefined,
    templateId: templateId as PresentationTemplateId | undefined,
    fontFamily: fontFamily as DesignConfig['fontFamily'] | undefined,
  };

  return {
    id: docId,
    ownerId: typeof data.ownerId === 'string' ? data.ownerId : '',
    title: typeof data.title === 'string' ? data.title : 'مشروع درس',
    subject: typeof data.subject === 'string' ? data.subject : 'عام',
    stage: typeof data.stage === 'string' ? data.stage : '',
    grade: typeof data.grade === 'string' ? data.grade : '',
    semester: typeof data.semester === 'string' ? data.semester : '',
    durationMinutes: Number(data.durationMinutes) || 45,
    studentLevel: typeof data.studentLevel === 'string' ? data.studentLevel : '',
    language: data.language === 'en' ? 'en' : 'ar',
    lessonType: typeof data.lessonType === 'string' ? data.lessonType : '',
    requestedSlides: Number(data.requestedSlides) || 10,
    interactivityLevel: typeof data.interactivityLevel === 'string' ? data.interactivityLevel : '',
    teachingStyle: typeof data.teachingStyle === 'string' ? data.teachingStyle : '',
    status: (data.status as LessonProject['status']) || 'ready',
    folderId: typeof data.folderId === 'string' ? data.folderId : undefined,
    scheduledSession: data.scheduledSession as LessonScheduleMeta | undefined,
    designConfig: resolveDefaultDesignConfig(templateId, fontFamily),
    isShared: Boolean(data.isShared),
    shareToken: typeof data.shareToken === 'string' ? data.shareToken : undefined,
    collaborationEnabled:
      typeof data.collaborationEnabled === 'boolean' ? data.collaborationEnabled : undefined,
    collabToken: typeof data.collabToken === 'string' ? data.collabToken : undefined,
    revisionCount: Number(data.revisionCount) || 1,
    isLightweightIndex: true,
    indexSummary,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  };
}

/**
 * Keeps /users/{ownerId}/projectIndex/{projectId} synchronized alongside /projects/{projectId}.
 * Best-effort: never blocks or fails the primary project write.
 */
export async function syncProjectIndexEntry(
  project: LessonProject,
  options?: { isCreate?: boolean }
): Promise<void> {
  if (!project.ownerId || project.ownerId === 'demo' || project.isDemoSample) return;
  const safeUid = sanitizeId(project.ownerId);
  const safeId = sanitizeId(project.id);
  const refDoc = doc(db, 'users', safeUid, 'projectIndex', safeId);

  const shouldRetryIndexErr = (err: unknown): boolean => {
    if (isRetryableFirestoreError(err)) return true;
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    // On create, firestore.rules checks exists(/projects/{projectId}) which can transiently race
    return Boolean(options?.isCreate && code === 'permission-denied');
  };

  try {
    if (options?.isCreate) {
      const createPayload = buildProjectIndexPayload({ ...project, id: safeId, ownerId: safeUid }, true);
      await retryWithExponentialBackoff(
        () => setDoc(refDoc, createPayload),
        { maxAttempts: 3, baseDelayMs: 450, maxDelayMs: 2500, shouldRetry: shouldRetryIndexErr }
      );
      recordFirestoreWrite(estimateObjectUtf8Bytes(createPayload), 1);
      return;
    }

    const updatePayload = buildProjectIndexPayload({ ...project, id: safeId, ownerId: safeUid }, false);
    delete updatePayload.id;
    delete updatePayload.ownerId;
    delete updatePayload.createdAt;
    try {
      await retryWithExponentialBackoff(
        () => updateDoc(refDoc, updatePayload),
        { maxAttempts: 2, baseDelayMs: 400, maxDelayMs: 1800, shouldRetry: isRetryableFirestoreError }
      );
      recordFirestoreWrite(estimateObjectUtf8Bytes(updatePayload), 1);
    } catch (updateErr) {
      const code =
        typeof updateErr === 'object' && updateErr !== null && 'code' in updateErr
          ? String((updateErr as { code?: unknown }).code || '')
          : '';
      if (code === 'not-found') {
        const createPayload = buildProjectIndexPayload(
          { ...project, id: safeId, ownerId: safeUid },
          true
        );
        await retryWithExponentialBackoff(
          () => setDoc(refDoc, createPayload),
          { maxAttempts: 3, baseDelayMs: 450, maxDelayMs: 2500, shouldRetry: isRetryableFirestoreError }
        );
        recordFirestoreWrite(estimateObjectUtf8Bytes(createPayload), 1);
      } else {
        throw updateErr;
      }
    }
  } catch (err) {
    // Non-fatal: index sync is a performance optimization and must never break project saving
    console.warn('[projectIndex] sync warning:', err);
  }
}

async function patchProjectIndexFields(
  ownerId: string | undefined,
  projectId: string,
  patch: Record<string, unknown>
): Promise<void> {
  const resolvedUid = ownerId || auth.currentUser?.uid;
  if (!resolvedUid || resolvedUid === 'demo') return;
  const safeUid = sanitizeId(resolvedUid);
  const safeId = sanitizeId(projectId);
  try {
    const cleanPatch = { ...sanitizeForFirestoreDeep(patch), updatedAt: serverTimestamp() };
    await updateDoc(doc(db, 'users', safeUid, 'projectIndex', safeId), cleanPatch);
    recordFirestoreWrite(estimateObjectUtf8Bytes(cleanPatch), 1);
  } catch {
    // Ignore if index doc not created yet
  }
}

async function deleteProjectIndexEntry(ownerId: string | undefined, projectId: string): Promise<void> {
  const resolvedUid = ownerId || auth.currentUser?.uid;
  if (!resolvedUid || resolvedUid === 'demo') return;
  try {
    await deleteDoc(doc(db, 'users', sanitizeId(resolvedUid), 'projectIndex', sanitizeId(projectId)));
    recordFirestoreWrite(128, 1);
  } catch {
    // Ignore if index doc did not exist
  }
}

/**
 * Hydrates the full LessonProject document on demand when a teacher opens a lesson.
 * Checks IndexedDB first so previously opened lessons with matching revision/timestamp open in 0 Firestore reads!
 */
export async function fetchFullLessonProjectById(
  projectId: string,
  uid?: string,
  indexHint?: LessonProject
): Promise<LessonProject | null> {
  const safeId = sanitizeId(projectId);
  const resolvedUid = uid || indexHint?.ownerId || auth.currentUser?.uid || '';

  if (resolvedUid && resolvedUid !== 'demo') {
    const cached = await getCachedFullProjectById(
      resolvedUid,
      safeId,
      indexHint?.revisionCount,
      extractMillis(indexHint?.updatedAt)
    );
    if (cached) {
      return {
        ...cached,
        ...(indexHint
          ? {
              status: indexHint.status,
              folderId: indexHint.folderId,
              scheduledSession: indexHint.scheduledSession ?? cached.scheduledSession,
              isShared: indexHint.isShared,
              shareToken: indexHint.shareToken ?? cached.shareToken,
            }
          : {}),
        isLightweightIndex: false,
      };
    }
  }

  const path = `projects/${safeId}`;
  try {
    const snap = await retryWithExponentialBackoff(
      () => getDoc(doc(db, 'projects', safeId)),
      { maxAttempts: 3, baseDelayMs: 400, shouldRetry: isRetryableFirestoreError }
    );
    if (!snap.exists()) return null;
    const rawData = snap.data();
    recordFirestoreRead(estimateObjectUtf8Bytes(rawData), 1, { isFullProjectLoad: true });
    const fullProject: LessonProject = {
      ...restoreFromFirestoreDeep(rawData as LessonProject),
      id: snap.id,
      isLightweightIndex: false,
    };
    if (fullProject.ownerId && fullProject.ownerId !== 'demo') {
      void upsertSingleCachedProjectOffline(fullProject.ownerId, fullProject);
    }
    return fullProject;
  } catch (err) {
    trackProjectLoadFailure('hydrate-full-project', err, { projectId: safeId });
    handleFirestoreError(err, OperationType.GET, path);
  }
}

/**
 * One-time automatic migration for existing teachers whose lessons live in /projects
 * before /users/{uid}/projectIndex was introduced. Gated per UID in localStorage.
 */
async function backfillLegacyProjectIndexOnce(uid: string): Promise<LessonProject[] | null> {
  if (isIndexMigrationDone(uid)) return null;

  const totalCount = await fetchTeacherProjectsTotalCount(uid);
  if (totalCount === 0) {
    markIndexMigrationDone(uid);
    return [];
  }

  // One-time bounded fetch of up to 45 legacy lessons to seed the lightweight index
  const legacySync = await syncTeacherProjectsPaged(uid, Math.min(45, totalCount || 30), 'desc', {
    silent: true,
  });

  if (legacySync.items.length === 0) {
    markIndexMigrationDone(uid);
    return [];
  }

  // Write compact index docs in parallel batches of 6 (only when user email is verified)
  if (auth.currentUser?.emailVerified) {
    const chunkSize = 6;
    for (let i = 0; i < legacySync.items.length; i += chunkSize) {
      const slice = legacySync.items.slice(i, i + chunkSize);
      await Promise.all(
        slice.map((proj) => syncProjectIndexEntry(proj, { isCreate: false }))
      );
    }
  }

  markIndexMigrationDone(uid);
  return legacySync.items;
}

/**
 * Merges incoming lightweight index rows with any full projects already in memory or IndexedDB
 * so already-opened lessons remain instantly hydrated without losing fresh metadata updates.
 */
export function mergeIndexWithHydratedProjects(
  incomingIndex: LessonProject[],
  existingProjects: LessonProject[],
  protectedProjectIds?: ReadonlySet<string>
): LessonProject[] {
  const existingById = new Map<string, LessonProject>();
  for (const item of existingProjects) {
    if (!item.isDemoSample) existingById.set(item.id, item);
  }

  const incomingIds = new Set<string>();
  const merged = incomingIndex.map((idxItem) => {
    incomingIds.add(idxItem.id);
    const existing = existingById.get(idxItem.id);
    if (!existing || existing.isLightweightIndex) return idxItem;
    const incomingRev = Number(idxItem.revisionCount || 0);
    const existingRev = Number(existing.revisionCount || 0);
    const incomingMs = extractMillis(idxItem.updatedAt);
    const existingMs = extractMillis(existing.updatedAt);
    if (
      incomingRev <= existingRev &&
      (incomingMs === 0 || existingMs === 0 || incomingMs <= existingMs + 1500)
    ) {
      return {
        ...existing,
        title: idxItem.title,
        subject: idxItem.subject,
        stage: idxItem.stage,
        grade: idxItem.grade,
        semester: idxItem.semester,
        status: idxItem.status,
        folderId: idxItem.folderId,
        scheduledSession: idxItem.scheduledSession ?? existing.scheduledSession,
        isShared: idxItem.isShared,
        shareToken: idxItem.shareToken ?? existing.shareToken,
        indexSummary: idxItem.indexSummary ?? existing.indexSummary,
        isLightweightIndex: false,
      };
    }
    return idxItem;
  });

  if (protectedProjectIds && protectedProjectIds.size > 0) {
    for (const id of protectedProjectIds) {
      if (!incomingIds.has(id)) {
        const protectedExisting = existingById.get(id);
        if (protectedExisting) {
          merged.push(protectedExisting);
        }
      }
    }
  }

  return sortProjectsByUpdatedDesc(merged);
}

/**
 * Real-time subscription to the teacher's LIGHTWEIGHT lesson index (/users/{uid}/projectIndex).
 * Each doc is ~1–2 KB (1 read unit) instead of ~150–400 KB (40–100 read units), cutting dashboard
 * Firestore read consumption by >85%.
 */
export function subscribeTeacherProjectIndex(
  uid: string,
  onData: (projects: LessonProject[], meta: TeacherProjectsPageMeta) => void,
  onError?: (err: Error) => void,
  pageSize: number = PROJECTS_PAGE_SIZE
): () => void {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}/projectIndex`;
  const safePageSize = Math.max(10, Math.min(100, Math.round(pageSize)));

  return createVisibilityManagedSubscription(() => {
    let activeUnsub: (() => void) | null = null;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;

    const attachListener = (direction: ProjectPageDirection) => {
      if (disposed) return;
      const q = query(
        collection(db, 'users', safeUid, 'projectIndex'),
        where('ownerId', '==', safeUid),
        orderBy(documentId(), direction),
        limit(safePageSize)
      );
      const currentUnsub = onSnapshot(
        q,
        (snapshot) => {
          if (disposed) return;
          let totalBytes = 0;
          const items = sortProjectsByUpdatedDesc(
            snapshot.docs.map((d) => {
              const raw = d.data();
              totalBytes += estimateObjectUtf8Bytes(raw);
              return indexEntryToLessonProject(raw, d.id);
            })
          );
          if (!snapshot.metadata.fromCache && snapshot.docs.length > 0) {
            recordFirestoreRead(totalBytes, snapshot.docs.length, {
              isIndexLoad: true,
              isRealtime: true,
            });
          }
          const lastDoc: ProjectPageCursor =
            snapshot.docs.length > 0 ? snapshot.docs[snapshot.docs.length - 1] : null;
          const hasMore = snapshot.docs.length >= safePageSize;
          onData(items, {
            fromCache: snapshot.metadata.fromCache,
            hasPendingWrites: snapshot.metadata.hasPendingWrites,
            lastDoc,
            hasMore,
            direction,
          });
        },
        (error) => {
          if (disposed) return;
          if (direction === 'desc' && isMissingIndexError(error)) {
            preferredProjectIndexDirection = 'asc';
            if (fallbackTimer) clearTimeout(fallbackTimer);
            fallbackTimer = setTimeout(() => {
              fallbackTimer = null;
              if (disposed) return;
              try {
                currentUnsub();
              } catch {
                // Ignore teardown error
              }
              if (activeUnsub === currentUnsub) activeUnsub = null;
              attachListener('asc');
            }, 0);
            return;
          }
          try {
            handleFirestoreError(error, OperationType.LIST, path);
          } catch (wrapped) {
            trackProjectLoadFailure('load-index-stream', wrapped, {
              notifyUser: !onError,
            });
            if (onError && wrapped instanceof Error) onError(wrapped);
          }
        }
      );
      activeUnsub = currentUnsub;
    };

    attachListener(preferredProjectIndexDirection);

    return () => {
      disposed = true;
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      if (activeUnsub) {
        const unsub = activeUnsub;
        activeUnsub = null;
        unsub();
      }
    };
  });
}

/**
 * Loads the next page of lightweight lesson index entries via one-time getDocs.
 */
export async function fetchMoreTeacherProjectIndex(
  uid: string,
  cursor: ProjectPageCursor,
  pageSize: number = PROJECTS_PAGE_SIZE,
  direction: ProjectPageDirection = 'desc'
): Promise<TeacherProjectsPageResult> {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}/projectIndex`;
  const safePageSize = Math.max(10, Math.min(100, Math.round(pageSize)));

  const runPageQuery = async (dir: ProjectPageDirection, activeCursor: ProjectPageCursor) => {
    const q: Query<DocumentData> = activeCursor
      ? query(
          collection(db, 'users', safeUid, 'projectIndex'),
          where('ownerId', '==', safeUid),
          orderBy(documentId(), dir),
          startAfter(activeCursor),
          limit(safePageSize)
        )
      : query(
          collection(db, 'users', safeUid, 'projectIndex'),
          where('ownerId', '==', safeUid),
          orderBy(documentId(), dir),
          limit(safePageSize)
        );
    const snap = await retryWithExponentialBackoff(
      () => getDocs(q),
      { maxAttempts: 3, baseDelayMs: 450, shouldRetry: isRetryableFirestoreError }
    );
    let totalBytes = 0;
    const items = snap.docs.map((d) => {
      const raw = d.data();
      totalBytes += estimateObjectUtf8Bytes(raw);
      return indexEntryToLessonProject(raw, d.id);
    });
    if (snap.docs.length > 0) {
      recordFirestoreRead(totalBytes, snap.docs.length, { isIndexLoad: true });
    }
    const lastDoc: ProjectPageCursor =
      snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : activeCursor;
    const hasMore = snap.docs.length >= safePageSize;
    return { items, lastDoc, hasMore, direction: dir };
  };

  try {
    return await runPageQuery(direction, cursor);
  } catch (err) {
    if (direction === 'desc' && isMissingIndexError(err)) {
      try {
        return await runPageQuery('asc', null);
      } catch (fallbackErr) {
        trackProjectLoadFailure('load-more-project-index', fallbackErr);
        handleFirestoreError(fallbackErr, OperationType.LIST, path);
      }
    }
    trackProjectLoadFailure('load-more-project-index', err);
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

/**
 * Bootstraps and refreshes the dashboard library using ONLY the lightweight index collection
 * (/users/{uid}/projectIndex). For existing teachers on first rollout, automatically runs a
 * one-time legacy backfill so every existing lesson is indexed cleanly.
 */
export async function syncTeacherProjectIndexPaged(
  uid: string,
  targetCount: number = PROJECTS_PAGE_SIZE,
  preferredDirection: ProjectPageDirection = 'desc',
  options?: { silent?: boolean }
): Promise<{
  items: LessonProject[];
  lastDoc: ProjectPageCursor;
  hasMore: boolean;
  totalCount: number | null;
  direction: ProjectPageDirection;
}> {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}/projectIndex`;
  const desired = Math.max(PROJECTS_PAGE_SIZE, Math.round(targetCount || PROJECTS_PAGE_SIZE));
  const batchSize = 50;

  const runSync = async (dir: ProjectPageDirection) => {
    const collected: LessonProject[] = [];
    let cursor: ProjectPageCursor = null;
    let hasMore = false;

    while (collected.length < desired) {
      const remaining = desired - collected.length;
      const take = Math.min(batchSize, remaining);
      const q: Query<DocumentData> = cursor
        ? query(
            collection(db, 'users', safeUid, 'projectIndex'),
            where('ownerId', '==', safeUid),
            orderBy(documentId(), dir),
            startAfter(cursor),
            limit(take)
          )
        : query(
            collection(db, 'users', safeUid, 'projectIndex'),
            where('ownerId', '==', safeUid),
            orderBy(documentId(), dir),
            limit(take)
          );
      const snap = await retryWithExponentialBackoff(
        () => getDocs(q),
        { maxAttempts: 3, baseDelayMs: 450, shouldRetry: isRetryableFirestoreError }
      );
      let batchBytes = 0;
      for (const d of snap.docs) {
        const raw = d.data();
        batchBytes += estimateObjectUtf8Bytes(raw);
        collected.push(indexEntryToLessonProject(raw, d.id));
      }
      if (snap.docs.length > 0) {
        recordFirestoreRead(batchBytes, snap.docs.length, { isIndexLoad: true });
        cursor = snap.docs[snap.docs.length - 1];
      }
      if (snap.docs.length < take) {
        hasMore = false;
        break;
      }
      hasMore = true;
    }

    // One-time migration for legacy teachers whose lessons were created before projectIndex existed
    if (collected.length === 0 && !isIndexMigrationDone(safeUid)) {
      const migrated = await backfillLegacyProjectIndexOnce(safeUid);
      if (migrated && migrated.length > 0) {
        const totalCount = await fetchTeacherProjectsTotalCount(safeUid);
        return {
          items: migrated.slice(0, desired),
          lastDoc: null,
          hasMore: totalCount !== null ? totalCount > migrated.length : false,
          totalCount,
          direction: dir,
        };
      }
    }

    // Merge with locally cached full projects in IndexedDB so previously opened lessons stay hydrated
    const localCached = await loadTeacherLibraryOffline(safeUid).catch(() => []);
    const merged = mergeIndexWithHydratedProjects(collected, localCached);
    await cacheTeacherLibraryOffline(safeUid, merged);
    const totalCount = await fetchTeacherProjectsTotalCount(safeUid);
    if (totalCount !== null && merged.length >= totalCount) {
      hasMore = false;
    }
    return { items: merged, lastDoc: cursor, hasMore, totalCount, direction: dir };
  };

  try {
    return await runSync(preferredDirection);
  } catch (err) {
    if (preferredDirection === 'desc' && isMissingIndexError(err)) {
      try {
        return await runSync('asc');
      } catch (fallbackErr) {
        if (!options?.silent) {
          trackProjectLoadFailure('sync-cloud-project-index', fallbackErr);
        }
        handleFirestoreError(fallbackErr, OperationType.LIST, path);
      }
    }
    if (!options?.silent) {
      trackProjectLoadFailure('sync-cloud-project-index', err);
    }
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

/**
 * Real-time cross-device subscription to the latest page of the teacher's private Firestore workspace.
 * Uses deterministic orderBy(documentId(), direction) + limit(pageSize) with deferred automatic fallback
 * to ascending documentId() if a descending composite index is unavailable, avoiding synchronous
 * unsubscribe/resubscribe re-entrancy inside Firestore's watch-stream callback.
 */
export function subscribeTeacherProjects(
  uid: string,
  onData: (projects: LessonProject[], meta: TeacherProjectsPageMeta) => void,
  onError?: (err: Error) => void,
  pageSize: number = PROJECTS_PAGE_SIZE
): () => void {
  const path = 'projects';
  const safePageSize = Math.max(10, Math.min(100, Math.round(pageSize)));

  return createVisibilityManagedSubscription(() => {
    let activeUnsub: (() => void) | null = null;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;

    const attachListener = (direction: ProjectPageDirection) => {
      if (disposed) return;
      const q = query(
        collection(db, path),
        where('ownerId', '==', uid),
        orderBy(documentId(), direction),
        limit(safePageSize)
      );
      const currentUnsub = onSnapshot(
        q,
        (snapshot) => {
          if (disposed) return;
          const items = sortProjectsByUpdatedDesc(
            snapshot.docs.map((d) => ({ ...restoreFromFirestoreDeep(d.data() as LessonProject), id: d.id }))
          );
          const lastDoc: ProjectPageCursor =
            snapshot.docs.length > 0 ? snapshot.docs[snapshot.docs.length - 1] : null;
          const hasMore = snapshot.docs.length >= safePageSize;
          onData(items, {
            fromCache: snapshot.metadata.fromCache,
            hasPendingWrites: snapshot.metadata.hasPendingWrites,
            lastDoc,
            hasMore,
            direction,
          });
        },
        (error) => {
          if (disposed) return;
          if (direction === 'desc' && isMissingIndexError(error)) {
            preferredProjectsPageDirection = 'asc';
            // Defer teardown + re-subscribe to the next macrotask so we never mutate
            // Firestore WatchChangeAggregator targets synchronously inside an error callback.
            if (fallbackTimer) clearTimeout(fallbackTimer);
            fallbackTimer = setTimeout(() => {
              fallbackTimer = null;
              if (disposed) return;
              try {
                currentUnsub();
              } catch {
                // Ignore teardown error on already-failed target
              }
              if (activeUnsub === currentUnsub) {
                activeUnsub = null;
              }
              attachListener('asc');
            }, 0);
            return;
          }
          try {
            handleFirestoreError(error, OperationType.LIST, path);
          } catch (wrapped) {
            trackProjectLoadFailure('load-library-stream', wrapped, {
              notifyUser: !onError,
            });
            if (onError && wrapped instanceof Error) onError(wrapped);
          }
        }
      );
      activeUnsub = currentUnsub;
    };

    attachListener(preferredProjectsPageDirection);

    return () => {
      disposed = true;
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      if (activeUnsub) {
        const unsub = activeUnsub;
        activeUnsub = null;
        unsub();
      }
    };
  });
}

/**
 * Loads the next page of teacher projects via one-time getDocs (no extra real-time listener),
 * enabling unlimited lessons while staying strictly within Firebase Free-Tier quotas.
 */
export async function fetchMoreTeacherProjects(
  uid: string,
  cursor: ProjectPageCursor,
  pageSize: number = PROJECTS_PAGE_SIZE,
  direction: ProjectPageDirection = 'desc'
): Promise<TeacherProjectsPageResult> {
  const path = 'projects';
  const safePageSize = Math.max(10, Math.min(100, Math.round(pageSize)));
  const runPageQuery = async (dir: ProjectPageDirection, activeCursor: ProjectPageCursor) => {
    const q: Query<DocumentData> = activeCursor
      ? query(
          collection(db, path),
          where('ownerId', '==', uid),
          orderBy(documentId(), dir),
          startAfter(activeCursor),
          limit(safePageSize)
        )
      : query(
          collection(db, path),
          where('ownerId', '==', uid),
          orderBy(documentId(), dir),
          limit(safePageSize)
        );
    const snap = await retryWithExponentialBackoff(
      () => getDocs(q),
      { maxAttempts: 3, baseDelayMs: 450, shouldRetry: isRetryableFirestoreError }
    );
    const items = snap.docs.map((d) => ({
      ...restoreFromFirestoreDeep(d.data() as LessonProject),
      id: d.id,
    }));
    const lastDoc: ProjectPageCursor = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : activeCursor;
    const hasMore = snap.docs.length >= safePageSize;
    return { items, lastDoc, hasMore, direction: dir };
  };

  try {
    return await runPageQuery(direction, cursor);
  } catch (err) {
    if (direction === 'desc' && isMissingIndexError(err)) {
      try {
        return await runPageQuery('asc', null);
      } catch (fallbackErr) {
        trackProjectLoadFailure('load-more-projects', fallbackErr);
        handleFirestoreError(fallbackErr, OperationType.LIST, path);
      }
    }
    trackProjectLoadFailure('load-more-projects', err);
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

/**
 * Fetches exact total count of teacher's lessons using server-side aggregation
 * (costs only 1 read unit per 1,000 index entries on Firestore Free Tier).
 */
export async function fetchTeacherProjectsTotalCount(uid: string): Promise<number | null> {
  try {
    const q = query(collection(db, 'projects'), where('ownerId', '==', uid));
    const snap = await retryWithExponentialBackoff(
      () => getCountFromServer(q),
      { maxAttempts: 3, baseDelayMs: 450, shouldRetry: isRetryableFirestoreError }
    );
    return snap.data().count;
  } catch {
    return null;
  }
}

/**
 * Refreshes the teacher's loaded projects window from Firestore using deterministic pagination
 * with no 100-lesson ceiling, while keeping reads bounded to the requested window.
 */
export async function syncTeacherProjectsPaged(
  uid: string,
  targetCount: number = PROJECTS_PAGE_SIZE,
  preferredDirection: ProjectPageDirection = 'desc',
  options?: { silent?: boolean }
): Promise<{
  items: LessonProject[];
  lastDoc: ProjectPageCursor;
  hasMore: boolean;
  totalCount: number | null;
  direction: ProjectPageDirection;
}> {
  const path = 'projects';
  const desired = Math.max(PROJECTS_PAGE_SIZE, Math.round(targetCount || PROJECTS_PAGE_SIZE));
  const batchSize = 50;

  const runSync = async (dir: ProjectPageDirection) => {
    const collected: LessonProject[] = [];
    let cursor: ProjectPageCursor = null;
    let hasMore = false;

    while (collected.length < desired) {
      const remaining = desired - collected.length;
      const take = Math.min(batchSize, remaining);
      const q: Query<DocumentData> = cursor
        ? query(
            collection(db, path),
            where('ownerId', '==', uid),
            orderBy(documentId(), dir),
            startAfter(cursor),
            limit(take)
          )
        : query(
            collection(db, path),
            where('ownerId', '==', uid),
            orderBy(documentId(), dir),
            limit(take)
          );
      const snap = await retryWithExponentialBackoff(
        () => getDocs(q),
        { maxAttempts: 3, baseDelayMs: 450, shouldRetry: isRetryableFirestoreError }
      );
      const docs = snap.docs;
      for (const d of docs) {
        collected.push({ ...restoreFromFirestoreDeep(d.data() as LessonProject), id: d.id });
      }
      if (docs.length > 0) {
        cursor = docs[docs.length - 1];
      }
      if (docs.length < take) {
        hasMore = false;
        break;
      }
      hasMore = true;
    }

    const sorted = sortProjectsByUpdatedDesc(collected);
    await cacheTeacherLibraryOffline(uid, sorted);
    const totalCount = await fetchTeacherProjectsTotalCount(uid);
    if (totalCount !== null && sorted.length >= totalCount) {
      hasMore = false;
    }
    return { items: sorted, lastDoc: cursor, hasMore, totalCount, direction: dir };
  };

  try {
    return await runSync(preferredDirection);
  } catch (err) {
    if (preferredDirection === 'desc' && isMissingIndexError(err)) {
      try {
        return await runSync('asc');
      } catch (fallbackErr) {
        if (!options?.silent) {
          trackProjectLoadFailure('sync-cloud-projects', fallbackErr);
        }
        handleFirestoreError(fallbackErr, OperationType.LIST, path);
      }
    }
    if (!options?.silent) {
      trackProjectLoadFailure('sync-cloud-projects', err);
    }
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

/**
 * Explicitly pulls the freshest projects directly from the Firestore server across devices
 * without any 100-lesson ceiling.
 */
export async function forceCloudSyncProjects(
  uid: string,
  targetCount: number = PROJECTS_PAGE_SIZE
): Promise<LessonProject[]> {
  const result = await syncTeacherProjectsPaged(uid, targetCount);
  return result.items;
}

function buildSanitizedProjectPayload(project: LessonProject, isCreate: boolean): Record<string, unknown> {
  const base: Record<string, unknown> = {
    id: sanitizeId(project.id),
    ownerId: sanitizeId(project.ownerId),
    title: clampString(project.title, 200) || 'مشروع درس جديد',
    subject: clampString(project.subject, 120) || 'عام',
    stage: clampString(project.stage, 100),
    grade: clampString(project.grade, 100),
    semester: clampString(project.semester, 80),
    durationMinutes: Math.min(240, Math.max(10, Math.round(project.durationMinutes || 45))),
    studentLevel: clampString(project.studentLevel, 80),
    language: project.language === 'en' ? 'en' : 'ar',
    lessonType: clampString(project.lessonType, 100),
    requestedSlides: Math.min(40, Math.max(4, Math.round(project.requestedSlides || 10))),
    interactivityLevel: clampString(project.interactivityLevel, 60),
    teachingStyle: clampString(project.teachingStyle, 100),
    status: project.status,
    isShared: Boolean(project.isShared),
    revisionCount: Math.min(10000, Math.max(0, Math.round(project.revisionCount || 1))),
    updatedAt: serverTimestamp(),
  };

  if (typeof project.folderId === 'string') {
    base.folderId = project.folderId ? sanitizeId(project.folderId) : '';
  }
  if (project.scheduledSession) {
    base.scheduledSession = sanitizeForFirestoreDeep(project.scheduledSession);
  }
  if (project.sourceFile) base.sourceFile = sanitizeForFirestoreDeep(project.sourceFile);
  if (project.analysis) base.analysis = sanitizeForFirestoreDeep(project.analysis);
  if (project.lessonPlan) base.lessonPlan = sanitizeForFirestoreDeep(project.lessonPlan);
  if (project.interactiveLesson) base.interactiveLesson = sanitizeForFirestoreDeep(project.interactiveLesson);
  if (project.presentation) base.presentation = sanitizeForFirestoreDeep(project.presentation);
  if (project.electronicCompetition) base.electronicCompetition = sanitizeForFirestoreDeep(project.electronicCompetition);
  if (project.educationalGame) base.educationalGame = sanitizeForFirestoreDeep(project.educationalGame);
  if (project.educationalReel) base.educationalReel = sanitizeForFirestoreDeep(project.educationalReel);
  if (Array.isArray(project.questionBank)) base.questionBank = sanitizeForFirestoreDeep(project.questionBank.slice(0, 80));
  if (project.designConfig) base.designConfig = sanitizeForFirestoreDeep(project.designConfig);
  if (project.qualityAudit) base.qualityAudit = sanitizeForFirestoreDeep(project.qualityAudit);
  if (project.shareToken) base.shareToken = sanitizeId(project.shareToken);

  if (isCreate) {
    base.createdAt = serverTimestamp();
  }
  return enforceFirestoreDocumentBudget(sanitizeForFirestoreDeep(base));
}

export async function createProjectInCloud(project: LessonProject): Promise<void> {
  const id = sanitizeId(project.id);
  const path = `projects/${id}`;
  try {
    const payload = buildSanitizedProjectPayload({ ...project, id }, true);
    await retryWithExponentialBackoff(
      () => setDoc(doc(db, 'projects', id), payload),
      { maxAttempts: 3, baseDelayMs: 450, maxDelayMs: 3000, shouldRetry: isRetryableFirestoreError }
    );
    recordFirestoreWrite(estimateObjectUtf8Bytes(payload), 1);
    await syncProjectIndexEntry({ ...project, id }, { isCreate: true });
    if (project.ownerId && project.ownerId !== 'demo') {
      void upsertSingleCachedProjectOffline(project.ownerId, { ...project, id, isLightweightIndex: false });
    }
    void syncRecentCommunityLesson(
      { ...project, id },
      { displayName: auth.currentUser?.displayName || 'معلم مشارك' }
    );
  } catch (err) {
    trackProjectSaveFailure('create-project', err, { projectId: id });
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateProjectInCloud(project: LessonProject, revisionLabel?: string): Promise<void> {
  if (project.isLightweightIndex) {
    console.warn(
      '[SmartTeacher] Blocked updateProjectInCloud on lightweight index stub to protect full lesson content:',
      project.id
    );
    return;
  }
  const id = sanitizeId(project.id);
  const path = `projects/${id}`;
  try {
    if (revisionLabel) {
      await saveProjectRevision(project, revisionLabel);
    }
    const nextRevisionCount = (project.revisionCount || 1) + (revisionLabel ? 1 : 0);
    const payload = buildSanitizedProjectPayload(
      { ...project, id, revisionCount: nextRevisionCount },
      false
    );
    delete payload.id;
    delete payload.ownerId;
    delete payload.createdAt;
    await retryWithExponentialBackoff(
      () => updateDoc(doc(db, 'projects', id), payload),
      { maxAttempts: 3, baseDelayMs: 450, shouldRetry: isRetryableFirestoreError }
    );
    recordFirestoreWrite(estimateObjectUtf8Bytes(payload), 1);
    void syncProjectIndexEntry({ ...project, id, revisionCount: nextRevisionCount }, { isCreate: false });
    if (project.ownerId && project.ownerId !== 'demo') {
      void upsertSingleCachedProjectOffline(project.ownerId, {
        ...project,
        id,
        revisionCount: nextRevisionCount,
        isLightweightIndex: false,
      });
    }
    void syncRecentCommunityLesson(
      { ...project, id },
      { displayName: auth.currentUser?.displayName || 'معلم مشارك' }
    );

    // Keep active shared lesson snapshot synchronized so students via QR/link see latest games, competitions & edits
    if (project.isShared && project.shareToken) {
      const safeToken = sanitizeId(project.shareToken);
      try {
        const sharedSyncPayload = enforceFirestoreDocumentBudget({
          title: clampString(project.title, 200) || 'مشروع درس',
          subject: clampString(project.subject, 120) || 'عام',
          grade: clampString(project.grade, 100),
          language: project.language === 'en' ? 'en' : 'ar',
          lessonPlan: sanitizeForFirestoreDeep(project.lessonPlan || {}),
          interactiveLesson: sanitizeForFirestoreDeep(project.interactiveLesson || {}),
          presentation: sanitizeForFirestoreDeep(project.presentation || {}),
          ...(project.electronicCompetition
            ? { electronicCompetition: sanitizeForFirestoreDeep(project.electronicCompetition) }
            : {}),
          ...(project.educationalGame
            ? { educationalGame: sanitizeForFirestoreDeep(project.educationalGame) }
            : {}),
          ...(project.educationalReel
            ? { educationalReel: sanitizeForFirestoreDeep(project.educationalReel) }
            : {}),
          designConfig: sanitizeForFirestoreDeep(project.designConfig || {}),
          updatedAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'sharedProjects', safeToken), sharedSyncPayload);
        recordFirestoreWrite(estimateObjectUtf8Bytes(sharedSyncPayload), 1);
      } catch {
        // Non-fatal: shared link doc may have been revoked on another device
      }
    }
  } catch (err) {
    trackProjectSaveFailure('update-project', err, { projectId: id });
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function setProjectArchiveStatus(
  projectId: string,
  archived: boolean,
  ownerId?: string
): Promise<void> {
  const id = sanitizeId(projectId);
  const path = `projects/${id}`;
  try {
    const nextStatus = archived ? 'archived' : 'ready';
    await updateDoc(doc(db, 'projects', id), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
    recordFirestoreWrite(128, 1);
    void patchProjectIndexFields(ownerId, id, { status: nextStatus });
    if (archived) {
      void removeRecentCommunityLesson(id);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateProjectFolderInCloud(
  projectId: string,
  folderId: string,
  ownerId?: string
): Promise<void> {
  const id = sanitizeId(projectId);
  const path = `projects/${id}`;
  try {
    const safeFolder = folderId ? sanitizeId(folderId) : '';
    await updateDoc(doc(db, 'projects', id), {
      folderId: safeFolder,
      updatedAt: serverTimestamp(),
    });
    recordFirestoreWrite(128, 1);
    void patchProjectIndexFields(ownerId, id, { folderId: safeFolder });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateProjectScheduleInCloud(
  projectId: string,
  scheduledSession: LessonScheduleMeta,
  ownerId?: string
): Promise<void> {
  const id = sanitizeId(projectId);
  const path = `projects/${id}`;
  try {
    const safeSession = sanitizeForFirestoreDeep(scheduledSession);
    await updateDoc(doc(db, 'projects', id), {
      scheduledSession: safeSession,
      updatedAt: serverTimestamp(),
    });
    recordFirestoreWrite(256, 1);
    void patchProjectIndexFields(ownerId, id, { scheduledSession: safeSession });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function saveProjectRevision(project: LessonProject, label: string): Promise<void> {
  const revId = `rev_${Date.now()}`;
  const path = `projects/${project.id}/revisions/${revId}`;
  try {
    const revisionPayload = enforceFirestoreDocumentBudget({
      projectId: sanitizeId(project.id),
      ownerId: sanitizeId(project.ownerId),
      label: clampString(label, 160) || 'نسخة محفوظة',
      snapshot: sanitizeForFirestoreDeep({
        lessonPlan: project.lessonPlan || null,
        presentation: project.presentation || null,
        interactiveLesson: project.interactiveLesson || null,
        electronicCompetition: project.electronicCompetition || null,
        educationalGame: project.educationalGame || null,
        educationalReel: project.educationalReel || null,
        designConfig: project.designConfig || null,
      }),
      createdAt: serverTimestamp(),
    });
    await setDoc(doc(db, 'projects', project.id, 'revisions', revId), revisionPayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchProjectRevisions(projectId: string, uid: string): Promise<ProjectRevision[]> {
  const path = `projects/${projectId}/revisions`;
  try {
    const q = query(
      collection(db, 'projects', projectId, 'revisions'),
      where('ownerId', '==', uid),
      limit(25)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ ...restoreFromFirestoreDeep(d.data() as Omit<ProjectRevision, 'id'>), id: d.id }))
      .sort((a, b) => extractMillis(b.createdAt) - extractMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function deleteProjectFromCloud(project: LessonProject): Promise<void> {
  const path = `projects/${project.id}`;
  try {
    if (project.isShared && project.shareToken) {
      try {
        await deleteDoc(doc(db, 'sharedProjects', project.shareToken));
      } catch {
        // Ignore if already deleted
      }
    }
    if (project.collabToken && project.collabToken.length >= 16) {
      try {
        await deleteDoc(doc(db, 'collabInvites', sanitizeId(project.collabToken)));
      } catch {
        // Ignore if already deleted
      }
    }
    void removeRecentCommunityLesson(project.id);
    // Clean up indexed assets in Firebase Storage + Firestore subcollection
    try {
      const assets = await fetchProjectAssets(project.id, project.ownerId);
      for (const a of assets) {
        await deleteProjectAsset(project.ownerId, project.id, a.id, a.storagePath);
      }
    } catch {
      // Proceed even if storage bucket is inactive
    }
    await deleteDoc(doc(db, 'projects', project.id));
    recordFirestoreWrite(128, 1);
    void deleteProjectIndexEntry(project.ownerId, project.id);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function toggleProjectShareLink(
  project: LessonProject,
  teacherDisplayName: string,
  enable: boolean
): Promise<string | null> {
  const token = project.shareToken || generateShareToken();
  const sharePath = `sharedProjects/${token}`;
  const projectPath = `projects/${project.id}`;
  try {
    if (enable) {
      const sharedDocPayload = enforceFirestoreDocumentBudget({
        shareToken: token,
        projectId: sanitizeId(project.id),
        ownerId: sanitizeId(project.ownerId),
        teacherDisplayName: clampString(teacherDisplayName, 120),
        title: clampString(project.title, 200),
        subject: clampString(project.subject, 120),
        grade: clampString(project.grade, 100),
        language: project.language,
        lessonPlan: sanitizeForFirestoreDeep(project.lessonPlan || {}),
        interactiveLesson: sanitizeForFirestoreDeep(project.interactiveLesson || {}),
        presentation: sanitizeForFirestoreDeep(project.presentation || {}),
        ...(project.electronicCompetition
          ? { electronicCompetition: sanitizeForFirestoreDeep(project.electronicCompetition) }
          : {}),
        ...(project.educationalGame
          ? { educationalGame: sanitizeForFirestoreDeep(project.educationalGame) }
          : {}),
        ...(project.educationalReel
          ? { educationalReel: sanitizeForFirestoreDeep(project.educationalReel) }
          : {}),
        designConfig: sanitizeForFirestoreDeep(project.designConfig || {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'sharedProjects', token), sharedDocPayload);
      await updateDoc(doc(db, 'projects', project.id), {
        isShared: true,
        shareToken: token,
        updatedAt: serverTimestamp(),
      });
      recordFirestoreWrite(estimateObjectUtf8Bytes(sharedDocPayload) + 128, 2);
      void patchProjectIndexFields(project.ownerId, project.id, {
        isShared: true,
        shareToken: token,
      });
      return token;
    } else {
      try {
        await deleteDoc(doc(db, 'sharedProjects', token));
      } catch {
        // Ignore if not present
      }
      await updateDoc(doc(db, 'projects', project.id), {
        isShared: false,
        updatedAt: serverTimestamp(),
      });
      recordFirestoreWrite(256, 2);
      void patchProjectIndexFields(project.ownerId, project.id, { isShared: false });
      return null;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, enable ? sharePath : projectPath);
  }
}

export async function fetchSharedProjectByToken(shareToken: string): Promise<LessonProject | null> {
  const safeToken = sanitizeId(shareToken);
  const path = `sharedProjects/${safeToken}`;
  try {
    const snap = await retryWithExponentialBackoff(
      () => getDoc(doc(db, 'sharedProjects', safeToken)),
      { maxAttempts: 3, baseDelayMs: 450, shouldRetry: isRetryableFirestoreError }
    );
    if (!snap.exists()) return null;
    const data = restoreFromFirestoreDeep(snap.data());
    return {
      id: data.projectId,
      ownerId: data.ownerId,
      title: data.title,
      subject: data.subject,
      stage: '',
      grade: data.grade || '',
      semester: '',
      durationMinutes: data.interactiveLesson?.openingScreen?.estimatedMinutes || 45,
      studentLevel: '',
      language: data.language || 'ar',
      lessonType: '',
      requestedSlides: data.presentation?.slides?.length || 8,
      interactivityLevel: '',
      teachingStyle: '',
      status: 'ready',
      lessonPlan: data.lessonPlan,
      interactiveLesson: data.interactiveLesson,
      presentation: data.presentation,
      electronicCompetition: data.electronicCompetition,
      educationalGame: data.educationalGame,
      educationalReel: data.educationalReel,
      designConfig: data.designConfig,
      isShared: true,
      shareToken: data.shareToken,
      revisionCount: 1,
    };
  } catch (err) {
    trackProjectLoadFailure('load-shared-project', err, { notifyUser: false });
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function submitSharedActivityResult(params: {
  shareToken: string;
  projectId: string;
  studentName: string;
  activityType: 'game' | 'competition';
  activityTitle: string;
  score: number;
  accuracyPct: number;
  totalItems: number;
  elapsedSeconds: number;
  missedItems?: string[];
}): Promise<void> {
  const safeToken = sanitizeId(params.shareToken);
  const submissionId = `sub_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `sharedProjects/${safeToken}/submissions/${submissionId}`;
  const cleanMissed = Array.isArray(params.missedItems)
    ? Array.from(
        new Set(
          params.missedItems
            .map((item) => clampString(String(item || ''), 140))
            .filter(Boolean)
        )
      ).slice(0, 25)
    : [];

  const payload: Record<string, unknown> = {
    shareToken: safeToken,
    projectId: sanitizeId(params.projectId),
    studentName: clampString(params.studentName, 80) || 'طالب',
    activityType: params.activityType,
    activityTitle: clampString(params.activityTitle, 160),
    score: Math.min(2000000, Math.max(0, Math.round(params.score || 0))),
    accuracyPct: Math.min(100, Math.max(0, Math.round(params.accuracyPct || 0))),
    totalItems: Math.min(100, Math.max(0, Math.round(params.totalItems || 0))),
    elapsedSeconds: Math.min(14400, Math.max(0, Math.round(params.elapsedSeconds || 0))),
    createdAt: serverTimestamp(),
  };
  if (cleanMissed.length > 0) {
    payload.missedItems = cleanMissed;
  }

  try {
    await setDoc(doc(db, 'sharedProjects', safeToken, 'submissions', submissionId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchSharedActivityResults(shareToken: string): Promise<SharedSubmission[]> {
  const safeToken = sanitizeId(shareToken);
  const path = `sharedProjects/${safeToken}/submissions`;
  try {
    const snap = await getDocs(
      query(collection(db, 'sharedProjects', safeToken, 'submissions'), limit(150))
    );
    const items = snap.docs
      .map((d) => ({ ...(d.data() as Omit<SharedSubmission, 'id'>), id: d.id }))
      .sort((a, b) => extractMillis(b.createdAt) - extractMillis(a.createdAt));
    recordFirestoreRead(estimateObjectUtf8Bytes(items), Math.max(1, snap.docs.length));
    return items;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

/**
 * Real-time visibility-aware Firestore subscription to student task submissions
 * under `sharedProjects/{shareToken}/submissions`. Automatically pauses when the
 * browser tab is hidden to conserve Firestore Enterprise real-time update units.
 */
export function subscribeSharedActivityResults(
  shareToken: string,
  onData: (submissions: SharedSubmission[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const safeToken = sanitizeId(shareToken);
  const path = `sharedProjects/${safeToken}/submissions`;
  const q = query(collection(db, 'sharedProjects', safeToken, 'submissions'), limit(150));

  return createVisibilityManagedSubscription(() =>
    onSnapshot(
      q,
      (snap) => {
        const items = snap.docs
          .map((d) => ({ ...(d.data() as Omit<SharedSubmission, 'id'>), id: d.id }))
          .sort((a, b) => extractMillis(b.createdAt) - extractMillis(a.createdAt));
        recordFirestoreRead(estimateObjectUtf8Bytes(items), Math.max(1, snap.docs.length), {
          isRealtime: true,
        });
        onData(items);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, path);
        } catch (wrappedErr) {
          onError?.(wrappedErr);
        }
      }
    )
  );
}

export async function deleteSharedActivityResult(shareToken: string, submissionId: string): Promise<void> {
  const safeToken = sanitizeId(shareToken);
  const safeSubId = sanitizeId(submissionId);
  const path = `sharedProjects/${safeToken}/submissions/${safeSubId}`;
  try {
    await deleteDoc(doc(db, 'sharedProjects', safeToken, 'submissions', safeSubId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

function sanitizeStorageFileName(raw: string, fallbackExt: string): string {
  const cleaned = (raw || `file${fallbackExt}`).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100);
  return cleaned || `file_${Date.now()}${fallbackExt}`;
}

export function resolveClientMimeType(fileName: string, reportedType?: string): string {
  const lower = (fileName || '').toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.docx')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.jfif')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.heic')) return 'image/heic';
  if (lower.endsWith('.heif')) return 'image/heif';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  if (lower.endsWith('.avif')) return 'image/avif';
  if (lower.endsWith('.md')) return 'text/markdown';
  if (lower.endsWith('.txt')) return 'text/plain';
  return reportedType || 'application/octet-stream';
}

export async function registerProjectAssetInFirestore(
  uid: string,
  projectId: string,
  meta: {
    kind: 'source' | 'pptx' | 'html';
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    storagePath: string;
    downloadUrl: string;
  }
): Promise<void> {
  const safeUid = sanitizeId(uid);
  const safeProjectId = sanitizeId(projectId);
  const assetId = `asset_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  await setDoc(doc(db, 'projects', safeProjectId, 'assets', assetId), {
    projectId: safeProjectId,
    ownerId: safeUid,
    kind: meta.kind,
    fileName: clampString(meta.fileName, 180) || 'source_file',
    mimeType: clampString(meta.mimeType, 120),
    sizeBytes: Math.min(20971520, Math.max(1, meta.sizeBytes)),
    storagePath: meta.storagePath,
    downloadUrl: clampString(meta.downloadUrl, 1000),
    createdAt: serverTimestamp(),
  });
}

export async function uploadSourceToFirebaseStorage(
  uid: string,
  projectId: string,
  file: File
): Promise<{
  storagePath: string;
  downloadUrl: string;
  mimeType: string;
  fileName: string;
  sizeBytes: number;
} | null> {
  try {
    const safeUid = sanitizeId(uid);
    const safeProjectId = sanitizeId(projectId);
    const mimeType = resolveClientMimeType(file.name, file.type);
    const safeName = sanitizeStorageFileName(file.name, '.pdf');
    const storagePath = `teachers/${safeUid}/projects/${safeProjectId}/sources/${Date.now()}_${safeName}`;
    const storageRef = ref(storage, storagePath);
    await uploadBytes(storageRef, file, { contentType: mimeType });
    const downloadUrl = await getDownloadURL(storageRef);

    return {
      storagePath,
      downloadUrl,
      mimeType,
      fileName: clampString(file.name, 180) || safeName,
      sizeBytes: file.size,
    };
  } catch (err) {
    console.warn('Firebase Storage upload skipped (bucket may need activation in console):', err);
    return null;
  }
}

export async function archiveExportToFirebaseStorage(
  uid: string,
  projectId: string,
  kind: 'pptx' | 'html',
  blob: Blob,
  displayFileName: string
): Promise<ProjectAssetMeta> {
  const safeUid = sanitizeId(uid);
  const safeProjectId = sanitizeId(projectId);
  const ext = kind === 'pptx' ? '.pptx' : '.html';
  const mimeType =
    kind === 'pptx'
      ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
      : 'text/html';
  const safeFile = sanitizeStorageFileName(displayFileName, ext);
  const storagePath = `teachers/${safeUid}/projects/${safeProjectId}/exports/${Date.now()}_${safeFile}`;

  const storageRef = ref(storage, storagePath);
  await uploadBytes(storageRef, blob, { contentType: mimeType });
  const downloadUrl = await getDownloadURL(storageRef);

  const assetId = `asset_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const assetPath = `projects/${safeProjectId}/assets/${assetId}`;
  const record = {
    projectId: safeProjectId,
    ownerId: safeUid,
    kind,
    fileName: clampString(displayFileName, 180) || safeFile,
    mimeType,
    sizeBytes: Math.min(20971520, Math.max(1, blob.size)),
    storagePath,
    downloadUrl: clampString(downloadUrl, 1000),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'projects', safeProjectId, 'assets', assetId), record);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, assetPath);
  }

  return {
    id: assetId,
    projectId: safeProjectId,
    ownerId: safeUid,
    kind,
    fileName: record.fileName,
    mimeType: record.mimeType,
    sizeBytes: record.sizeBytes,
    storagePath,
    downloadUrl: record.downloadUrl,
  };
}

export async function fetchProjectAssets(projectId: string, uid: string): Promise<ProjectAssetMeta[]> {
  const safeProjectId = sanitizeId(projectId);
  const path = `projects/${safeProjectId}/assets`;
  try {
    const q = query(
      collection(db, 'projects', safeProjectId, 'assets'),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ ...(d.data() as Omit<ProjectAssetMeta, 'id'>), id: d.id }))
      .sort((a, b) => extractMillis(b.createdAt) - extractMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function deleteProjectAsset(
  uid: string,
  projectId: string,
  assetId: string,
  storagePath: string
): Promise<void> {
  const safeUid = sanitizeId(uid);
  const safeProjectId = sanitizeId(projectId);
  const expectedPrefix = `teachers/${safeUid}/projects/${safeProjectId}/`;
  if (!storagePath.startsWith(expectedPrefix)) {
    throw new Error('مسار الملف خارج مساحة المعلم المصرح بها.');
  }

  try {
    await deleteObject(ref(storage, storagePath));
  } catch {
    // Object might already have been deleted in bucket
  }

  const docPath = `projects/${safeProjectId}/assets/${sanitizeId(assetId)}`;
  try {
    await deleteDoc(doc(db, 'projects', safeProjectId, 'assets', sanitizeId(assetId)));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, docPath);
  }
}

export async function deleteAllTeacherData(uid: string): Promise<void> {
  const projPath = 'projects';
  try {
    const q = query(collection(db, projPath), where('ownerId', '==', uid));
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const p = { ...(d.data() as LessonProject), id: d.id };
      await deleteProjectFromCloud(p);
    }
    await deleteDoc(doc(db, 'users', uid));
    await clearOfflineTeacherCache(uid);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}`);
  }
}
