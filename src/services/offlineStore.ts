import type { LessonProject } from '../types/lesson';
import { buildStandaloneInteractiveHtml } from './htmlExporter';
import { scheduleIdleWork } from '../utils/libraryPerformance';

const DB_NAME = 'smart_teacher_ai_offline_v2';
const DB_VERSION = 2;
const STORE_PINNED = 'pinned_lessons';
const STORE_LIBRARY = 'teacher_libraries';
const STORE_OUTBOX = 'sync_outbox';
const FALLBACK_PREFIX = 'smart_teacher_ai_offline_projects_v1_';

const pendingLibraryCacheCancels = new Map<string, () => void>();

function toCompactFallbackIndexEntry(p: LessonProject): LessonProject {
  return {
    id: p.id,
    ownerId: p.ownerId,
    title: p.title,
    subject: p.subject,
    stage: p.stage,
    grade: p.grade,
    semester: p.semester,
    durationMinutes: p.durationMinutes,
    studentLevel: p.studentLevel,
    language: p.language,
    lessonType: p.lessonType,
    requestedSlides: p.requestedSlides,
    interactivityLevel: p.interactivityLevel,
    teachingStyle: p.teachingStyle,
    status: p.status,
    folderId: p.folderId,
    scheduledSession: p.scheduledSession,
    designConfig: p.designConfig,
    isShared: p.isShared,
    shareToken: p.shareToken,
    indexSummary: p.indexSummary,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    revisionCount: p.revisionCount,
    isLightweightIndex: true,
    isDemoSample: p.isDemoSample,
  };
}

export interface OfflinePinnedLesson {
  key: string; // `${uid}::${projectId}`
  uid: string;
  projectId: string;
  title: string;
  subject: string;
  grade: string;
  pinnedAt: string;
  sizeBytes: number;
  project: LessonProject;
  standaloneHtml: string;
}

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_PINNED)) {
          db.createObjectStore(STORE_PINNED, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORE_LIBRARY)) {
          db.createObjectStore(STORE_LIBRARY, { keyPath: 'uid' });
        }
        if (!db.objectStoreNames.contains(STORE_OUTBOX)) {
          db.createObjectStore(STORE_OUTBOX, { keyPath: 'uid' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function stripNonCloneable(project: LessonProject): LessonProject {
  return JSON.parse(JSON.stringify(project)) as LessonProject;
}

function hasHydratedLessonPayload(p: LessonProject | undefined): boolean {
  if (!p || p.isLightweightIndex) return false;
  return Boolean(
    p.lessonPlan ||
      (p.presentation?.slides?.length || 0) > 0 ||
      p.interactiveLesson ||
      p.analysis ||
      (p.questionBank?.length || 0) > 0
  );
}

function extractTsMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'object' && ts !== null && 'seconds' in ts && typeof (ts as { seconds: number }).seconds === 'number') {
    return (ts as { seconds: number }).seconds * 1000;
  }
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

function mergeIncomingWithExistingFull(
  incoming: LessonProject[],
  existing: LessonProject[]
): LessonProject[] {
  if (!existing.length) return incoming;
  const existingFullById = new Map<string, LessonProject>();
  for (const item of existing) {
    if (hasHydratedLessonPayload(item)) {
      existingFullById.set(item.id, item);
    }
  }
  if (existingFullById.size === 0) return incoming;

  return incoming.map((item) => {
    if (!item.isLightweightIndex) return item;
    const cachedFull = existingFullById.get(item.id);
    if (!cachedFull) return item;
    const incomingRev = Number(item.revisionCount || 0);
    const cachedRev = Number(cachedFull.revisionCount || 0);
    const incomingMs = extractTsMillis(item.updatedAt);
    const cachedMs = extractTsMillis(cachedFull.updatedAt);
    // Keep hydrated payload if the index entry isn't strictly newer; still sync quick metadata fields
    if (incomingRev <= cachedRev && (incomingMs === 0 || cachedMs === 0 || incomingMs <= cachedMs + 1500)) {
      return {
        ...cachedFull,
        title: item.title,
        subject: item.subject,
        stage: item.stage,
        grade: item.grade,
        semester: item.semester,
        status: item.status,
        folderId: item.folderId,
        scheduledSession: item.scheduledSession,
        isShared: item.isShared,
        shareToken: item.shareToken,
        indexSummary: item.indexSummary ?? cachedFull.indexSummary,
        isLightweightIndex: false,
      };
    }
    return item;
  });
}

export async function cacheTeacherLibraryOffline(uid: string, projects: LessonProject[]): Promise<void> {
  const existing = await loadTeacherLibraryOffline(uid).catch(() => []);
  const merged = mergeIncomingWithExistingFull(projects, existing);
  const safeProjects = merged.map(stripNonCloneable);
  try {
    // Store strictly lightweight index entries in localStorage fallback (~1KB each instead of full lesson payloads)
    const compactFallback = safeProjects.slice(0, 30).map(toCompactFallbackIndexEntry);
    localStorage.setItem(`${FALLBACK_PREFIX}${uid}`, JSON.stringify(compactFallback));
  } catch {
    // Ignore localStorage quota limits when IndexedDB handles full library
  }
  const db = await openOfflineDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_LIBRARY, 'readwrite');
      tx.objectStore(STORE_LIBRARY).put({
        uid,
        updatedAt: new Date().toISOString(),
        projects: safeProjects,
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Coalesces rapid library updates and runs IndexedDB + localStorage cache writes
 * during browser idle time so low-end phones never drop frames while scrolling or filtering.
 */
export function scheduleTeacherLibraryOfflineCache(uid: string, projects: LessonProject[]): void {
  const prevCancel = pendingLibraryCacheCancels.get(uid);
  if (prevCancel) prevCancel();
  const snapshot = projects.slice();
  const cancel = scheduleIdleWork(() => {
    pendingLibraryCacheCancels.delete(uid);
    void cacheTeacherLibraryOffline(uid, snapshot);
  }, 1500);
  pendingLibraryCacheCancels.set(uid, cancel);
}

export async function upsertSingleCachedProjectOffline(
  uid: string,
  fullProject: LessonProject
): Promise<void> {
  const existing = await loadTeacherLibraryOffline(uid).catch(() => []);
  const cleanFull = stripNonCloneable({ ...fullProject, isLightweightIndex: false });
  const next = [cleanFull, ...existing.filter((p) => p.id !== cleanFull.id)];
  const db = await openOfflineDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_LIBRARY, 'readwrite');
      tx.objectStore(STORE_LIBRARY).put({
        uid,
        updatedAt: new Date().toISOString(),
        projects: next,
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getCachedFullProjectById(
  uid: string,
  projectId: string,
  expectedRevision?: number,
  expectedUpdatedMs?: number
): Promise<LessonProject | null> {
  const existing = await loadTeacherLibraryOffline(uid).catch(() => []);
  const match = existing.find((p) => p.id === projectId);
  if (!match || !hasHydratedLessonPayload(match)) return null;

  if (typeof expectedRevision === 'number' && expectedRevision > Number(match.revisionCount || 0)) {
    return null;
  }
  if (typeof expectedUpdatedMs === 'number' && expectedUpdatedMs > 0) {
    const cachedMs = extractTsMillis(match.updatedAt);
    if (cachedMs > 0 && expectedUpdatedMs > cachedMs + 1500) {
      return null;
    }
  }
  return { ...match, isLightweightIndex: false };
}

export async function loadTeacherLibraryOffline(uid: string): Promise<LessonProject[]> {
  const db = await openOfflineDb();
  if (db) {
    const idbProjects = await new Promise<LessonProject[] | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_LIBRARY, 'readonly');
        const req = tx.objectStore(STORE_LIBRARY).get(uid);
        req.onsuccess = () => {
          const rec = req.result as { projects?: LessonProject[] } | undefined;
          resolve(Array.isArray(rec?.projects) ? rec.projects : null);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (idbProjects && idbProjects.length > 0) return idbProjects;
  }

  try {
    const raw = localStorage.getItem(`${FALLBACK_PREFIX}${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function pinLessonForOffline(uid: string, project: LessonProject): Promise<OfflinePinnedLesson> {
  const safeProject = stripNonCloneable(project);
  const standaloneHtml = buildStandaloneInteractiveHtml(safeProject);
  const sizeBytes = new Blob([JSON.stringify(safeProject), standaloneHtml]).size;
  const record: OfflinePinnedLesson = {
    key: `${uid}::${project.id}`,
    uid,
    projectId: project.id,
    title: project.title,
    subject: project.subject,
    grade: project.grade || '',
    pinnedAt: new Date().toISOString(),
    sizeBytes,
    project: safeProject,
    standaloneHtml,
  };

  const db = await openOfflineDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_PINNED, 'readwrite');
        tx.objectStore(STORE_PINNED).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  return record;
}

export async function unpinLessonForOffline(uid: string, projectId: string): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_PINNED, 'readwrite');
      tx.objectStore(STORE_PINNED).delete(`${uid}::${projectId}`);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function listOfflinePinnedLessons(uid: string): Promise<OfflinePinnedLesson[]> {
  const db = await openOfflineDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_PINNED, 'readonly');
      const req = tx.objectStore(STORE_PINNED).getAll();
      req.onsuccess = () => {
        const all = (req.result as OfflinePinnedLesson[]) || [];
        resolve(
          all
            .filter((item) => item.uid === uid)
            .sort((a, b) => b.pinnedAt.localeCompare(a.pinnedAt))
        );
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function isLessonPinnedOffline(uid: string, projectId: string): Promise<boolean> {
  const db = await openOfflineDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_PINNED, 'readonly');
      const req = tx.objectStore(STORE_PINNED).get(`${uid}::${projectId}`);
      req.onsuccess = () => resolve(Boolean(req.result));
      req.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function clearOfflineTeacherCache(uid: string): Promise<void> {
  try {
    localStorage.removeItem(`${FALLBACK_PREFIX}${uid}`);
  } catch {
    // ignore
  }
  const db = await openOfflineDb();
  if (!db) return;
  const pinned = await listOfflinePinnedLessons(uid);
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction([STORE_LIBRARY, STORE_PINNED, STORE_OUTBOX], 'readwrite');
      tx.objectStore(STORE_LIBRARY).delete(uid);
      tx.objectStore(STORE_OUTBOX).delete(uid);
      const pinStore = tx.objectStore(STORE_PINNED);
      pinned.forEach((p) => pinStore.delete(p.key));
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function saveOutboxItemsToIdb<T>(uid: string, items: T[]): Promise<boolean> {
  const db = await openOfflineDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_OUTBOX, 'readwrite');
      const store = tx.objectStore(STORE_OUTBOX);
      if (items.length === 0) {
        store.delete(uid);
      } else {
        store.put({ uid, updatedAt: new Date().toISOString(), items });
      }
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function loadOutboxItemsFromIdb<T>(uid: string): Promise<T[] | null> {
  const db = await openOfflineDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_OUTBOX, 'readonly');
      const req = tx.objectStore(STORE_OUTBOX).get(uid);
      req.onsuccess = () => {
        const rec = req.result as { items?: T[] } | undefined;
        resolve(Array.isArray(rec?.items) ? rec.items : []);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}
