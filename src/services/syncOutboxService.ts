import {
  fetchFullLessonProjectById,
  updateProjectFolderInCloud,
  updateProjectInCloud,
  updateProjectScheduleInCloud,
  updateTeacherProfile,
} from './projectService';
import { loadOutboxItemsFromIdb, saveOutboxItemsToIdb } from './offlineStore';
import type { LessonProject, LessonScheduleMeta, TeacherProfile } from '../types/lesson';

const OUTBOX_KEY_PREFIX = 'smart_teacher_ai_sync_outbox_v1_';
const OUTBOX_COUNT_PREFIX = 'smart_teacher_ai_sync_outbox_count_v2_';
export const SYNC_OUTBOX_UPDATED_EVENT = 'smartteacher:outbox-updated';
export const SYNC_CONFLICT_EVENT = 'smartteacher:sync-conflict';

const MAX_OUTBOX_ENTRIES = 100;

export interface SyncConflictDetail {
  uid: string;
  projectId: string;
  projectTitle: string;
  localRevision: number;
  cloudRevision: number;
  detectedAt: string;
}

export type SyncOutboxMutation =
  | {
      id: string;
      kind: 'project_update';
      key: string;
      project: LessonProject;
      baseRevisionCount?: number;
      revisionLabel?: string;
      queuedAt: number;
    }
  | {
      id: string;
      kind: 'project_folder';
      key: string;
      projectId: string;
      folderId: string;
      queuedAt: number;
    }
  | {
      id: string;
      kind: 'project_schedule';
      key: string;
      projectId: string;
      scheduledSession: LessonScheduleMeta;
      queuedAt: number;
    }
  | {
      id: string;
      kind: 'profile_patch';
      key: string;
      patch: Partial<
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
      >;
      queuedAt: number;
    };

// In-memory hot cache mirrored asynchronously to IndexedDB (with lightweight count in localStorage)
const memoryOutboxByUid = new Map<string, SyncOutboxMutation[]>();

function getLegacyStorageKey(uid: string): string {
  return `${OUTBOX_KEY_PREFIX}${uid}`;
}

function getCountStorageKey(uid: string): string {
  return `${OUTBOX_COUNT_PREFIX}${uid}`;
}

function readLegacyLocalOutbox(uid: string): SyncOutboxMutation[] {
  if (!uid || uid === 'demo' || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(getLegacyStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SyncOutboxMutation[]) : [];
  } catch {
    return [];
  }
}

function readSyncOutboxSnapshot(uid: string): SyncOutboxMutation[] {
  if (!uid || uid === 'demo') return [];
  const inMem = memoryOutboxByUid.get(uid);
  if (inMem) return inMem;
  const legacy = readLegacyLocalOutbox(uid);
  if (legacy.length > 0) {
    memoryOutboxByUid.set(uid, legacy);
  }
  return legacy;
}

function mergeDeduplicatedMutations(
  older: SyncOutboxMutation[],
  newer: SyncOutboxMutation[]
): SyncOutboxMutation[] {
  const byKey = new Map<string, SyncOutboxMutation>();
  for (const item of older) {
    byKey.set(item.key, item);
  }
  for (const item of newer) {
    const prev = byKey.get(item.key);
    if (!prev || item.queuedAt >= prev.queuedAt) {
      byKey.set(item.key, item);
    }
  }
  return Array.from(byKey.values())
    .sort((a, b) => a.queuedAt - b.queuedAt)
    .slice(-MAX_OUTBOX_ENTRIES);
}

async function hydrateOutboxFromIndexedDb(uid: string): Promise<SyncOutboxMutation[]> {
  if (!uid || uid === 'demo') return [];
  const idbItems = (await loadOutboxItemsFromIdb<SyncOutboxMutation>(uid)) ?? [];
  const legacyItems = readLegacyLocalOutbox(uid);
  const memItems = memoryOutboxByUid.get(uid) ?? [];
  const merged = mergeDeduplicatedMutations([...idbItems, ...legacyItems], memItems);
  memoryOutboxByUid.set(uid, merged);

  // Migrate legacy localStorage entries cleanly into IndexedDB so 5MB localStorage is freed
  if (legacyItems.length > 0) {
    const saved = await saveOutboxItemsToIdb(uid, merged);
    if (saved && typeof localStorage !== 'undefined') {
      try {
        localStorage.removeItem(getLegacyStorageKey(uid));
      } catch {
        // Ignore private mode errors
      }
    }
  }
  return merged;
}

function persistOutbox(uid: string, items: SyncOutboxMutation[]): void {
  if (!uid || uid === 'demo') return;
  const capped = items.slice(-MAX_OUTBOX_ENTRIES);
  memoryOutboxByUid.set(uid, capped);

  if (typeof localStorage !== 'undefined') {
    try {
      if (capped.length === 0) {
        localStorage.removeItem(getCountStorageKey(uid));
        localStorage.removeItem(getLegacyStorageKey(uid));
      } else {
        localStorage.setItem(getCountStorageKey(uid), String(capped.length));
      }
    } catch {
      // Ignore mobile private-mode quota restrictions
    }
  }

  void saveOutboxItemsToIdb(uid, capped).then((savedToIdb) => {
    if (!savedToIdb && typeof localStorage !== 'undefined') {
      try {
        if (capped.length === 0) {
          localStorage.removeItem(getLegacyStorageKey(uid));
        } else {
          // Fallback to localStorage only when IndexedDB is unavailable
          localStorage.setItem(getLegacyStorageKey(uid), JSON.stringify(capped.slice(-20)));
        }
      } catch {
        // Ignore storage quota limits
      }
    }
  });

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(SYNC_OUTBOX_UPDATED_EVENT, { detail: { uid, count: capped.length } })
    );
  }
}

function cloneSafe<T>(val: T): T {
  return JSON.parse(JSON.stringify(val)) as T;
}

/**
 * Pure optimistic concurrency conflict detector comparing an offline edit's base revision
 * against the latest cloud document revision.
 */
export function detectRevisionConflict(params: {
  localBaseRevision?: number;
  cloudRevision?: number;
  collaborationEnabled?: boolean;
}): boolean {
  const baseRev = Number(params.localBaseRevision ?? 0);
  const cloudRev = Number(params.cloudRevision ?? 0);
  if (baseRev <= 0 || cloudRev <= 0) return false;
  return cloudRev > baseRev;
}

export function getPendingOutboxCount(uid: string): number {
  if (!uid || uid === 'demo') return 0;
  const inMem = memoryOutboxByUid.get(uid);
  if (inMem) return inMem.length;
  if (typeof localStorage !== 'undefined') {
    const rawCount = Number(localStorage.getItem(getCountStorageKey(uid)));
    if (Number.isFinite(rawCount) && rawCount > 0) return Math.floor(rawCount);
  }
  return readLegacyLocalOutbox(uid).length;
}

export function queueProjectUpdateForSync(
  uid: string,
  project: LessonProject,
  revisionLabel?: string
): void {
  if (!uid || uid === 'demo' || project.isDemoSample) return;
  const current = readSyncOutboxSnapshot(uid);
  const key = `project_update:${project.id}`;
  const prevEntry = current.find(
    (item): item is Extract<SyncOutboxMutation, { kind: 'project_update' }> =>
      item.kind === 'project_update' && item.key === key
  );
  const baseRevisionCount =
    prevEntry?.baseRevisionCount ??
    (typeof project.revisionCount === 'number' ? project.revisionCount : undefined);

  const entry: SyncOutboxMutation = {
    id: `mut_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    kind: 'project_update',
    key,
    project: cloneSafe(project),
    baseRevisionCount,
    revisionLabel,
    queuedAt: Date.now(),
  };
  persistOutbox(uid, [...current.filter((item) => item.key !== key), entry]);
}

export function queueProjectFolderForSync(uid: string, projectId: string, folderId: string): void {
  if (!uid || uid === 'demo' || !projectId) return;
  const current = readSyncOutboxSnapshot(uid);
  const key = `project_folder:${projectId}`;
  const entry: SyncOutboxMutation = {
    id: `mut_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    kind: 'project_folder',
    key,
    projectId,
    folderId,
    queuedAt: Date.now(),
  };
  persistOutbox(uid, [...current.filter((item) => item.key !== key), entry]);
}

export function queueProjectScheduleForSync(
  uid: string,
  projectId: string,
  scheduledSession: LessonScheduleMeta
): void {
  if (!uid || uid === 'demo' || !projectId) return;
  const current = readSyncOutboxSnapshot(uid);
  const key = `project_schedule:${projectId}`;
  const entry: SyncOutboxMutation = {
    id: `mut_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    kind: 'project_schedule',
    key,
    projectId,
    scheduledSession: cloneSafe(scheduledSession),
    queuedAt: Date.now(),
  };
  persistOutbox(uid, [...current.filter((item) => item.key !== key), entry]);
}

export function queueProfilePatchForSync(
  uid: string,
  patch: Extract<SyncOutboxMutation, { kind: 'profile_patch' }>['patch']
): void {
  if (!uid || uid === 'demo') return;
  const current = readSyncOutboxSnapshot(uid);
  const key = 'profile_patch:self';
  const existing = current.find(
    (item): item is Extract<SyncOutboxMutation, { kind: 'profile_patch' }> =>
      item.kind === 'profile_patch' && item.key === key
  );
  const mergedPatch = { ...(existing?.patch || {}), ...cloneSafe(patch) };
  const entry: SyncOutboxMutation = {
    id: `mut_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    kind: 'profile_patch',
    key,
    patch: mergedPatch,
    queuedAt: Date.now(),
  };
  persistOutbox(uid, [...current.filter((item) => item.key !== key), entry]);
}

const activeFlushes = new Map<
  string,
  Promise<{ flushed: number; remaining: number; conflicts: number }>
>();

/**
 * Automatically flushes queued offline/mobile mutations from IndexedDB to Firestore in order.
 * Detects collaborative revision conflicts before overwriting newer cloud revisions.
 */
export async function flushSyncOutbox(
  uid: string
): Promise<{ flushed: number; remaining: number; conflicts: number }> {
  if (!uid || uid === 'demo') return { flushed: 0, remaining: 0, conflicts: 0 };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { flushed: 0, remaining: getPendingOutboxCount(uid), conflicts: 0 };
  }

  const inFlight = activeFlushes.get(uid);
  if (inFlight) return inFlight;

  const task = (async () => {
    const queue = await hydrateOutboxFromIndexedDb(uid);
    if (queue.length === 0) return { flushed: 0, remaining: 0, conflicts: 0 };

    const remaining: SyncOutboxMutation[] = [];
    let flushed = 0;
    let conflicts = 0;

    for (const item of queue) {
      try {
        if (item.kind === 'project_update') {
          // Check for optimistic concurrency conflict on shared/collaborative projects
          if (item.project.collaborationEnabled && typeof item.baseRevisionCount === 'number') {
            const latestCloud = await fetchFullLessonProjectById(item.project.id).catch(() => null);
            if (
              latestCloud &&
              detectRevisionConflict({
                localBaseRevision: item.baseRevisionCount,
                cloudRevision: latestCloud.revisionCount,
                collaborationEnabled: true,
              })
            ) {
              conflicts += 1;
              if (typeof window !== 'undefined') {
                const detail: SyncConflictDetail = {
                  uid,
                  projectId: item.project.id,
                  projectTitle: item.project.title,
                  localRevision: item.baseRevisionCount,
                  cloudRevision: Number(latestCloud.revisionCount || 0),
                  detectedAt: new Date().toISOString(),
                };
                window.dispatchEvent(new CustomEvent<SyncConflictDetail>(SYNC_CONFLICT_EVENT, { detail }));
              }
              // Keep queued until user resolves or reloads latest cloud revision
              remaining.push(item);
              continue;
            }
          }
          await updateProjectInCloud(item.project, item.revisionLabel);
        } else if (item.kind === 'project_folder') {
          await updateProjectFolderInCloud(item.projectId, item.folderId);
        } else if (item.kind === 'project_schedule') {
          await updateProjectScheduleInCloud(item.projectId, item.scheduledSession);
        } else if (item.kind === 'profile_patch') {
          await updateTeacherProfile(uid, item.patch);
        }
        flushed += 1;
      } catch (err) {
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        const isPermanent =
          msg.includes('permission-denied') ||
          msg.includes('missing or insufficient permissions') ||
          msg.includes('not-found');
        if (!isPermanent) {
          remaining.push(item);
        }
      }
    }

    const latest = readSyncOutboxSnapshot(uid);
    const processedIds = new Set(queue.map((q) => q.id));
    const newlyAdded = latest.filter((q) => !processedIds.has(q.id));
    const finalQueue = mergeDeduplicatedMutations(remaining, newlyAdded);
    persistOutbox(uid, finalQueue);

    return { flushed, remaining: finalQueue.length, conflicts };
  })().finally(() => {
    activeFlushes.delete(uid);
  });

  activeFlushes.set(uid, task);
  return task;
}
