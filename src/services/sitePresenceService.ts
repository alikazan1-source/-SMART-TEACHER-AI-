import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { createVisibilityManagedSubscription } from './visibilityListenerManager';
import type { AppLanguage, SitePresenceRecord } from '../types/lesson';

/** Consider a teacher actively online if heartbeat was seen within the last 6 minutes. */
export const ONLINE_WINDOW_MS = 6 * 60 * 1000;
/** Gentle heartbeat interval (3 minutes) to stay well within Firestore Free-Tier quotas. */
export const PRESENCE_HEARTBEAT_MS = 3 * 60 * 1000;

function sanitizeId(raw: string): string {
  const cleaned = (raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

function clampStr(val: string | undefined, max: number): string {
  return (val || '').trim().slice(0, max);
}

export function extractTimestampMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (typeof ts === 'object' && ts !== null && 'seconds' in ts && typeof (ts as { seconds: number }).seconds === 'number') {
    return (ts as { seconds: number }).seconds * 1000;
  }
  if (typeof ts === 'number' && Number.isFinite(ts)) return ts;
  return 0;
}

export function isPresenceActiveNow(record: SitePresenceRecord, nowMs: number = Date.now()): boolean {
  const lastMs = extractTimestampMillis(record.lastSeenAt);
  if (!lastMs) return false;
  return nowMs - lastMs <= ONLINE_WINDOW_MS;
}

export function formatPresenceLastSeen(ts: unknown, lang: AppLanguage, nowMs: number = Date.now()): string {
  const lastMs = extractTimestampMillis(ts);
  if (!lastMs) return lang === 'ar' ? 'الآن' : 'Just now';
  const diffSec = Math.max(0, Math.floor((nowMs - lastMs) / 1000));
  if (diffSec < 45) return lang === 'ar' ? 'متواجد الآن' : 'Active now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return lang === 'ar'
      ? diffMin === 1
        ? 'منذ دقيقة'
        : diffMin === 2
        ? 'منذ دقيقتين'
        : `منذ ${diffMin} دقائق`
      : `${diffMin}m ago`;
  }
  const diffHr = Math.floor(diffMin / 60);
  return lang === 'ar' ? `منذ ${diffHr} ساعة` : `${diffHr}h ago`;
}

export interface UpsertSitePresenceInput {
  uid: string;
  email: string;
  displayName: string;
  role: 'teacher' | 'admin';
  schoolName?: string;
  currentSection: string;
  activeLessonTitle?: string;
  status: 'online' | 'away';
}

/**
 * Upserts the signed-in teacher/admin's live online presence record into /sitePresence/{uid}.
 * Non-fatal by design so offline/transient errors never interrupt the teacher's workflow.
 */
export async function upsertSitePresence(input: UpsertSitePresenceInput): Promise<void> {
  const uid = sanitizeId(input.uid);
  const email = clampStr(input.email, 200);
  if (!uid || email.length < 3) return;

  const payload: Record<string, unknown> = {
    uid,
    email,
    displayName: clampStr(input.displayName, 120) || email.split('@')[0] || 'معلم',
    role: input.role === 'admin' ? 'admin' : 'teacher',
    currentSection: clampStr(input.currentSection, 48) || 'dashboard',
    status: input.status === 'away' ? 'away' : 'online',
    lastSeenAt: serverTimestamp(),
  };

  const school = clampStr(input.schoolName, 160);
  if (school) payload.schoolName = school;

  const activeTitle = clampStr(input.activeLessonTitle, 160);
  if (activeTitle) payload.activeLessonTitle = activeTitle;

  try {
    await setDoc(doc(db, 'sitePresence', uid), payload);
  } catch (err) {
    // Non-fatal: presence heartbeat should never block main teaching UI
    console.warn('Site presence update skipped:', err);
  }
}

/**
 * Removes the signed-in user's presence record cleanly on sign-out.
 */
export async function clearSitePresence(uid: string): Promise<void> {
  const safeUid = sanitizeId(uid);
  if (!safeUid) return;
  try {
    await deleteDoc(doc(db, 'sitePresence', safeUid));
  } catch {
    // Non-fatal
  }
}

/**
 * Real-time subscription for verified admins to monitor all teachers/admins currently present on the platform.
 * Protected by Firestore rules: allow list: if isAdmin();
 */
export function subscribeSitePresenceAdmin(
  onData: (records: SitePresenceRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'sitePresence';
  return createVisibilityManagedSubscription(() =>
    onSnapshot(
      query(collection(db, path), limit(200)),
      (snap) => {
        const items = snap.docs
          .map((d) => ({ ...(d.data() as SitePresenceRecord), uid: d.id }))
          .sort((a, b) => extractTimestampMillis(b.lastSeenAt) - extractTimestampMillis(a.lastSeenAt));
        onData(items);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, path);
        } catch (wrapped) {
          if (onError && wrapped instanceof Error) onError(wrapped);
        }
      }
    )
  );
}
