import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  type QueryConstraint,
  type QueryDocumentSnapshot,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import { estimateObjectUtf8Bytes, recordFirestoreRead } from './firestoreUsageTracker';
import { restoreFromFirestoreDeep, sanitizeId } from './projectService';
import { isRetryableFirestoreError, retryWithExponentialBackoff } from './retryService';
import type {
  AdminRecord,
  LessonProject,
  PlatformSettings,
  TeacherDirectoryEntry,
  TeacherProfile,
} from '../types/lesson';

export const PRIMARY_ADMIN_EMAIL = 'ali.kazan1@gmail.com';

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  platformName: 'المعلّم الذكي – SMART TEACHER AI',
  restrictLoginToRegisteredTeachers: false,
  allowPublicSharing: true,
  defaultDurationMinutes: 35,
  maxSlidesLimit: 20,
  maintenanceNotice: '',
  updatedByUid: '',
};

function clampStr(value: string | undefined, max: number): string {
  return (value || '').trim().slice(0, max);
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

export async function checkIsAdmin(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  const safeUid = sanitizeId(user.uid);
  const adminRef = doc(db, 'admins', safeUid);
  if ((user.email || '').trim().toLowerCase() === PRIMARY_ADMIN_EMAIL) {
    // Ensure Firestore /admins/{uid} record exists so server-side admin verification works seamlessly
    void getDoc(adminRef)
      .then((snap) => {
        if (!snap.exists()) {
          return setDoc(adminRef, {
            uid: safeUid,
            email: (user.email || PRIMARY_ADMIN_EMAIL).trim().slice(0, 200),
            displayName: (user.displayName || 'مدير المنصة').trim().slice(0, 120),
            grantedByUid: safeUid,
            createdAt: serverTimestamp(),
          });
        }
        return undefined;
      })
      .catch(() => {
        // Non-fatal if offline
      });
    return true;
  }
  try {
    const snap = await retryWithExponentialBackoff(
      () => getDoc(adminRef),
      { maxAttempts: 3, baseDelayMs: 400, shouldRetry: isRetryableFirestoreError }
    );
    return snap.exists();
  } catch {
    return false;
  }
}

export async function fetchOwnTeacherDirectoryEntry(email: string): Promise<TeacherDirectoryEntry | null> {
  const emailLower = email.trim().toLowerCase();
  if (!emailLower) return null;
  const path = 'teacherDirectory';
  try {
    const q = query(collection(db, path), where('emailLower', '==', emailLower));
    const snap = await retryWithExponentialBackoff(
      () => getDocs(q),
      { maxAttempts: 3, baseDelayMs: 400, shouldRetry: isRetryableFirestoreError }
    );
    if (snap.empty) return null;
    const d = snap.docs[0];
    return { ...(d.data() as Omit<TeacherDirectoryEntry, 'id'>), id: d.id };
  } catch (err) {
    // Non-fatal fallback if user is unverified or offline
    console.warn('Teacher directory lookup skipped:', err);
    return null;
  }
}

export async function fetchPlatformSettings(): Promise<PlatformSettings> {
  try {
    const snap = await retryWithExponentialBackoff(
      () => getDoc(doc(db, 'platformSettings', 'general')),
      { maxAttempts: 3, baseDelayMs: 400, shouldRetry: isRetryableFirestoreError }
    );
    if (!snap.exists()) return DEFAULT_PLATFORM_SETTINGS;
    return {
      ...DEFAULT_PLATFORM_SETTINGS,
      ...(snap.data() as Partial<PlatformSettings>),
    };
  } catch {
    return DEFAULT_PLATFORM_SETTINGS;
  }
}

/**
 * Real-time subscription to global platform settings (announcements, policies, sharing rules,
 * platform name, slide/duration defaults) so admin updates reflect immediately for all teachers
 * with zero manual refresh.
 */
export function subscribePlatformSettings(
  onData: (settings: PlatformSettings, meta: { fromCache: boolean; hasPendingWrites: boolean }) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'platformSettings/general';
  return onSnapshot(
    doc(db, 'platformSettings', 'general'),
    (snap) => {
      const resolved: PlatformSettings = snap.exists()
        ? {
            ...DEFAULT_PLATFORM_SETTINGS,
            ...(snap.data() as Partial<PlatformSettings>),
          }
        : DEFAULT_PLATFORM_SETTINGS;
      onData(resolved, {
        fromCache: snap.metadata.fromCache,
        hasPendingWrites: snap.metadata.hasPendingWrites,
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

/**
 * Real-time subscription to the signed-in teacher's own official directory record
 * so admin edits to teacher status (active/suspended), plan tier, file number, name,
 * or school take effect immediately without refreshing.
 */
export function subscribeOwnTeacherDirectoryEntry(
  email: string,
  onData: (entry: TeacherDirectoryEntry | null, meta: { fromCache: boolean }) => void,
  onError?: (err: Error) => void
): () => void {
  const emailLower = email.trim().toLowerCase();
  if (!emailLower) {
    onData(null, { fromCache: false });
    return () => {};
  }
  const path = 'teacherDirectory';
  const q = query(collection(db, path), where('emailLower', '==', emailLower), limit(1));
  return onSnapshot(
    q,
    (snap) => {
      if (snap.empty) {
        onData(null, { fromCache: snap.metadata.fromCache });
        return;
      }
      const d = snap.docs[0];
      onData(
        { ...(d.data() as Omit<TeacherDirectoryEntry, 'id'>), id: d.id },
        { fromCache: snap.metadata.fromCache }
      );
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

/**
 * Real-time subscription to whether the signed-in verified user currently holds admin privileges
 * so granting or revoking co-admin access takes effect immediately without refresh.
 */
export function subscribeOwnAdminStatus(
  uid: string,
  email: string | null | undefined,
  emailVerified: boolean,
  onData: (isAdmin: boolean) => void
): () => void {
  if (!uid || !emailVerified) {
    onData(false);
    return () => {};
  }
  if ((email || '').trim().toLowerCase() === PRIMARY_ADMIN_EMAIL) {
    onData(true);
    return () => {};
  }
  const safeUid = sanitizeId(uid);
  return onSnapshot(
    doc(db, 'admins', safeUid),
    (snap) => {
      onData(snap.exists());
    },
    () => {
      // Non-fatal fallback
    }
  );
}

export async function savePlatformSettings(
  adminUid: string,
  settings: Omit<PlatformSettings, 'updatedByUid' | 'updatedAt'>
): Promise<void> {
  const path = 'platformSettings/general';
  try {
    const payload: Record<string, unknown> = {
      platformName: clampStr(settings.platformName, 120) || DEFAULT_PLATFORM_SETTINGS.platformName,
      restrictLoginToRegisteredTeachers: Boolean(settings.restrictLoginToRegisteredTeachers),
      allowPublicSharing: Boolean(settings.allowPublicSharing),
      defaultDurationMinutes: Math.min(240, Math.max(10, Math.round(settings.defaultDurationMinutes || 45))),
      maxSlidesLimit: Math.min(40, Math.max(6, Math.round(settings.maxSlidesLimit || 20))),
      updatedByUid: sanitizeId(adminUid),
      updatedAt: serverTimestamp(),
    };
    const notice = clampStr(settings.maintenanceNotice, 400);
    if (notice) {
      payload.maintenanceNotice = notice;
    } else {
      payload.maintenanceNotice = '';
    }
    await retryWithExponentialBackoff(
      () => setDoc(doc(db, 'platformSettings', 'general'), payload),
      { maxAttempts: 3, baseDelayMs: 400, shouldRetry: isRetryableFirestoreError }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function subscribeTeacherDirectory(
  onData: (entries: TeacherDirectoryEntry[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'teacherDirectory';
  return onSnapshot(
    query(collection(db, path), limit(200)),
    (snap) => {
      const items = snap.docs
        .map((d) => ({ ...(d.data() as Omit<TeacherDirectoryEntry, 'id'>), id: d.id }))
        .sort((a, b) => extractMillis(b.updatedAt || b.createdAt) - extractMillis(a.updatedAt || a.createdAt));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export function subscribeAllTeacherProfiles(
  onData: (profiles: TeacherProfile[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'users';
  return onSnapshot(
    query(collection(db, path), limit(200)),
    (snap) => {
      const items = snap.docs
        .map((d) => ({ ...(d.data() as TeacherProfile), uid: d.id }))
        .sort((a, b) => extractMillis(b.updatedAt || b.createdAt) - extractMillis(a.updatedAt || a.createdAt));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export interface AdminProjectsPageResult {
  items: LessonProject[];
  lastDoc: QueryDocumentSnapshot | null;
  hasMore: boolean;
}

/**
 * Quota-efficient exact count of all projects across the platform using Firestore aggregation
 * (1 read unit per 1,000 docs instead of streaming full project bodies).
 */
export async function fetchAdminTotalProjectsCount(): Promise<number> {
  const path = 'projects';
  try {
    const snap = await retryWithExponentialBackoff(
      () => getCountFromServer(collection(db, path)),
      { maxAttempts: 2, baseDelayMs: 400, shouldRetry: isRetryableFirestoreError }
    );
    return snap.data().count;
  } catch (err) {
    console.warn('Admin total projects count fallback:', err);
    return 0;
  }
}

/**
 * Paginated, quota-friendly admin loader for platform projects (default 25 per page).
 * Uses deterministic orderBy(updatedAt, desc) + documentId() pagination with graceful fallback.
 */
export async function fetchProjectsPageAdmin(options?: {
  pageSize?: number;
  cursor?: QueryDocumentSnapshot | null;
  ownerId?: string | null;
}): Promise<AdminProjectsPageResult> {
  const path = 'projects';
  const pageSize = Math.min(50, Math.max(5, options?.pageSize ?? 25));
  const ownerId = options?.ownerId ? sanitizeId(options.ownerId) : null;

  const buildConstraints = (useUpdatedAtSort: boolean): QueryConstraint[] => {
    const constraints: QueryConstraint[] = [];
    if (ownerId) {
      constraints.push(where('ownerId', '==', ownerId));
    }
    if (useUpdatedAtSort) {
      constraints.push(orderBy('updatedAt', 'desc'), orderBy(documentId(), 'desc'));
    } else {
      constraints.push(orderBy(documentId(), 'desc'));
    }
    if (options?.cursor) {
      constraints.push(startAfter(options.cursor));
    }
    constraints.push(limit(pageSize + 1));
    return constraints;
  };

  try {
    let snap;
    try {
      const q = query(collection(db, path), ...buildConstraints(true));
      snap = await retryWithExponentialBackoff(() => getDocs(q), {
        maxAttempts: 2,
        baseDelayMs: 350,
        shouldRetry: isRetryableFirestoreError,
      });
    } catch (indexErr) {
      const msg = indexErr instanceof Error ? indexErr.message.toLowerCase() : '';
      if (msg.includes('index') || msg.includes('failed-precondition')) {
        const fallbackQ = query(collection(db, path), ...buildConstraints(false));
        snap = await retryWithExponentialBackoff(() => getDocs(fallbackQ), {
          maxAttempts: 2,
          baseDelayMs: 350,
          shouldRetry: isRetryableFirestoreError,
        });
      } else {
        throw indexErr;
      }
    }

    const hasMore = snap.docs.length > pageSize;
    const slice = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
    let totalBytes = 0;
    const items = slice
      .map((d) => {
        const raw = d.data();
        totalBytes += estimateObjectUtf8Bytes(raw);
        return { ...restoreFromFirestoreDeep(raw as LessonProject), id: d.id };
      })
      .sort((a, b) => extractMillis(b.updatedAt || b.createdAt) - extractMillis(a.updatedAt || a.createdAt));
    if (snap.docs.length > 0) {
      recordFirestoreRead(totalBytes, snap.docs.length);
    }

    return {
      items,
      lastDoc: slice.length > 0 ? slice[slice.length - 1] : null,
      hasMore,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export function subscribeAllProjectsAdmin(
  onData: (projects: LessonProject[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'projects';
  return onSnapshot(
    query(collection(db, path), limit(100)),
    (snap) => {
      const items = snap.docs
        .map((d) => ({ ...restoreFromFirestoreDeep(d.data() as LessonProject), id: d.id }))
        .sort((a, b) => extractMillis(b.updatedAt || b.createdAt) - extractMillis(a.updatedAt || a.createdAt));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export function subscribeAdminsList(
  onData: (admins: AdminRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'admins';
  return onSnapshot(
    query(collection(db, path), limit(50)),
    (snap) => {
      const items = snap.docs.map((d) => ({ ...(d.data() as AdminRecord), uid: d.id }));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export interface TeacherDirectoryInput {
  fullName: string;
  email: string;
  fileNumber: string;
  department?: string;
  schoolName?: string;
  status: 'active' | 'suspended';
  planTier: 'starter' | 'pro' | 'institution';
  linkedUid?: string;
  notes?: string;
}

export async function createTeacherDirectoryEntry(
  adminUid: string,
  input: TeacherDirectoryInput
): Promise<string> {
  const id = `tdir_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `teacherDirectory/${id}`;
  const cleanEmail = clampStr(input.email, 200);
  const emailLower = cleanEmail.toLowerCase();
  const payload: Record<string, unknown> = {
    id,
    fullName: clampStr(input.fullName, 120),
    email: cleanEmail,
    emailLower,
    fileNumber: clampStr(input.fileNumber, 60),
    status: input.status === 'suspended' ? 'suspended' : 'active',
    planTier: ['starter', 'pro', 'institution'].includes(input.planTier) ? input.planTier : 'starter',
    createdByUid: sanitizeId(adminUid),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.department?.trim()) payload.department = clampStr(input.department, 120);
  if (input.schoolName?.trim()) payload.schoolName = clampStr(input.schoolName, 160);
  if (input.linkedUid?.trim()) payload.linkedUid = sanitizeId(input.linkedUid);
  if (input.notes?.trim()) payload.notes = clampStr(input.notes, 400);

  try {
    await setDoc(doc(db, 'teacherDirectory', id), payload);
    if (input.linkedUid?.trim()) {
      await adminSyncUserFromDirectory(input.linkedUid, {
        fileNumber: payload.fileNumber as string,
        accountStatus: payload.status as 'active' | 'suspended',
        planTier: payload.planTier as 'starter' | 'pro' | 'institution',
        schoolName: input.schoolName,
        specialty: input.department,
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateTeacherDirectoryEntry(
  recordId: string,
  input: TeacherDirectoryInput
): Promise<void> {
  const safeId = sanitizeId(recordId);
  const path = `teacherDirectory/${safeId}`;
  const cleanEmail = clampStr(input.email, 200);
  const emailLower = cleanEmail.toLowerCase();
  const payload: Record<string, unknown> = {
    fullName: clampStr(input.fullName, 120),
    email: cleanEmail,
    emailLower,
    fileNumber: clampStr(input.fileNumber, 60),
    department: clampStr(input.department, 120),
    schoolName: clampStr(input.schoolName, 160),
    status: input.status === 'suspended' ? 'suspended' : 'active',
    planTier: ['starter', 'pro', 'institution'].includes(input.planTier) ? input.planTier : 'starter',
    notes: clampStr(input.notes, 400),
    updatedAt: serverTimestamp(),
  };
  if (input.linkedUid?.trim()) {
    payload.linkedUid = sanitizeId(input.linkedUid);
  }

  try {
    await updateDoc(doc(db, 'teacherDirectory', safeId), payload);
    if (input.linkedUid?.trim()) {
      await adminSyncUserFromDirectory(input.linkedUid, {
        fileNumber: payload.fileNumber as string,
        accountStatus: payload.status as 'active' | 'suspended',
        planTier: payload.planTier as 'starter' | 'pro' | 'institution',
        schoolName: input.schoolName,
        specialty: input.department,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteTeacherDirectoryEntry(recordId: string): Promise<void> {
  const safeId = sanitizeId(recordId);
  const path = `teacherDirectory/${safeId}`;
  try {
    await deleteDoc(doc(db, 'teacherDirectory', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function adminSyncUserFromDirectory(
  userId: string,
  updates: {
    fileNumber?: string;
    accountStatus?: 'active' | 'suspended';
    planTier?: 'starter' | 'pro' | 'institution';
    schoolName?: string;
    specialty?: string;
  }
): Promise<void> {
  const safeUid = sanitizeId(userId);
  const path = `users/${safeUid}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.fileNumber !== undefined) payload.fileNumber = clampStr(updates.fileNumber, 60);
    if (updates.accountStatus !== undefined) payload.accountStatus = updates.accountStatus;
    if (updates.planTier !== undefined) payload.planTier = updates.planTier;
    if (updates.schoolName !== undefined && updates.schoolName.trim()) {
      payload.schoolName = clampStr(updates.schoolName, 160);
    }
    if (updates.specialty !== undefined && updates.specialty.trim()) {
      payload.specialty = clampStr(updates.specialty, 120);
    }
    await updateDoc(doc(db, 'users', safeUid), payload);
  } catch (err) {
    // Non-fatal if teacher hasn't created their /users doc yet
    console.warn(`User profile sync skipped for ${path}:`, err);
  }
}

export async function grantAdminRole(
  grantedByUid: string,
  target: { uid: string; email: string; displayName: string }
): Promise<void> {
  const safeTargetUid = sanitizeId(target.uid);
  const path = `admins/${safeTargetUid}`;
  try {
    await setDoc(doc(db, 'admins', safeTargetUid), {
      uid: safeTargetUid,
      email: clampStr(target.email, 200),
      displayName: clampStr(target.displayName, 120) || 'مدير مساعد',
      grantedByUid: sanitizeId(grantedByUid),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function revokeAdminRole(targetUid: string): Promise<void> {
  const safeTargetUid = sanitizeId(targetUid);
  const path = `admins/${safeTargetUid}`;
  try {
    await deleteDoc(doc(db, 'admins', safeTargetUid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
