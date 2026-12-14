import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { repairShareableUrl, resolvePublicAppOrigin } from './publicUrlService';

export interface ColleagueInvitation {
  id: string;
  channel: 'email' | 'link';
  recipientEmail?: string;
  recipientName?: string;
  label?: string;
  inviteCode: string;
  inviteUrl: string;
  note?: string;
  createdAt: string;
}

export const AMBASSADOR_BRONZE_TARGET = 3;
export const AMBASSADOR_SILVER_TARGET = 6;
export const AMBASSADOR_GOLD_TARGET = 10;

export const INVITES_UPDATED_EVENT = 'smartteacher:invites-updated';

const STORAGE_PREFIX = 'smart_teacher_colleague_invites_v1_';

function getStorageKey(uid: string): string {
  return `${STORAGE_PREFIX}${(uid || 'demo').trim()}`;
}

export function generateTeacherReferralCode(uid: string): string {
  const clean = (uid || 'demo').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const suffix = clean.slice(0, 6).padEnd(6, 'X');
  return `ST-${suffix}`;
}

export function buildPersonalInviteUrl(
  uid: string,
  baseOrigin?: string,
  tag?: string
): string {
  const origin = resolvePublicAppOrigin(baseOrigin);
  const code = generateTeacherReferralCode(uid);
  const params = new URLSearchParams({ ref: code });
  if (tag && tag.trim()) {
    params.set('invite', tag.trim().slice(0, 32));
  }
  return `${origin}/?${params.toString()}`;
}

export function loadColleagueInvitations(uid: string): ColleagueInvitation[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(getStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is ColleagueInvitation =>
          item &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          (item.channel === 'email' || item.channel === 'link') &&
          typeof item.inviteUrl === 'string'
      )
      .map((item) => ({
        ...item,
        inviteUrl: repairShareableUrl(item.inviteUrl),
      }));
  } catch {
    return [];
  }
}

export function getColleagueInvitesCount(uid: string): number {
  return loadColleagueInvitations(uid).length;
}

function saveColleagueInvitations(uid: string, items: ColleagueInvitation[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getStorageKey(uid), JSON.stringify(items.slice(0, 100)));
  } catch {
    // Ignore storage quota errors
  }
  window.dispatchEvent(new CustomEvent(INVITES_UPDATED_EVENT, { detail: { uid, count: items.length } }));
}

function sanitizeInviteId(raw: string): string {
  const clean = (raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return clean || `inv_${Date.now()}`;
}

function canSyncInvitesCloud(uid?: string | null): uid is string {
  return Boolean(
    uid &&
      uid !== 'demo' &&
      auth.currentUser &&
      auth.currentUser.uid === uid &&
      auth.currentUser.emailVerified
  );
}

async function persistColleagueInvitationToCloud(uid: string, item: ColleagueInvitation): Promise<void> {
  if (!canSyncInvitesCloud(uid)) return;
  const safeUid = sanitizeInviteId(uid);
  const safeId = sanitizeInviteId(item.id);
  const payload: Record<string, unknown> = {
    id: safeId,
    ownerId: safeUid,
    channel: item.channel === 'email' ? 'email' : 'link',
    inviteCode: (item.inviteCode || 'ST-INV').trim().slice(0, 64),
    inviteUrl: repairShareableUrl(item.inviteUrl).slice(0, 400),
    createdAt: serverTimestamp(),
  };
  if (item.recipientEmail?.trim()) payload.recipientEmail = item.recipientEmail.trim().slice(0, 200);
  if (item.recipientName?.trim()) payload.recipientName = item.recipientName.trim().slice(0, 120);
  if (item.label?.trim()) payload.label = item.label.trim().slice(0, 80);
  if (item.note?.trim()) payload.note = item.note.trim().slice(0, 300);

  if (typeof payload.inviteUrl !== 'string' || payload.inviteUrl.length < 8) return;

  try {
    await setDoc(doc(db, 'users', safeUid, 'colleagueInvites', safeId), payload);
  } catch {
    // Keep local invite smoothly if offline or quota-limited
  }
}

async function deleteColleagueInvitationFromCloud(uid: string, invitationId: string): Promise<void> {
  if (!canSyncInvitesCloud(uid)) return;
  const safeUid = sanitizeInviteId(uid);
  const safeId = sanitizeInviteId(invitationId);
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'colleagueInvites', safeId));
  } catch {
    // Non-fatal if offline or already deleted
  }
}

function extractInviteIsoDate(raw: unknown): string {
  if (!raw) return new Date().toISOString();
  if (typeof raw === 'string') return raw;
  if (typeof raw === 'object' && raw !== null && 'toDate' in raw && typeof (raw as { toDate: () => Date }).toDate === 'function') {
    return (raw as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof raw === 'object' && raw !== null && 'seconds' in raw && typeof (raw as { seconds: number }).seconds === 'number') {
    return new Date((raw as { seconds: number }).seconds * 1000).toISOString();
  }
  return new Date().toISOString();
}

/**
 * Quota-efficient one-time cloud sync of the teacher's colleague invitations (/users/{uid}/colleagueInvites)
 * so invitations and the Smart Teacher Ambassador badge stay synchronized across devices without
 * keeping an extra real-time onSnapshot listener open or writing inside snapshot callbacks.
 */
export function subscribeColleagueInvitations(
  uid: string,
  onUpdate?: (items: ColleagueInvitation[]) => void
): () => void {
  if (!uid || uid === 'demo') return () => {};
  const safeUid = sanitizeInviteId(uid);
  let disposed = false;

  const q = query(
    collection(db, 'users', safeUid, 'colleagueInvites'),
    where('ownerId', '==', safeUid),
    limit(50)
  );

  void getDocs(q)
    .then((snapshot) => {
      if (disposed) return;
      const cloudItems: ColleagueInvitation[] = snapshot.docs
        .map((d) => {
          const data = d.data();
          return {
            id: String(data.id || d.id),
            channel: (data.channel === 'email' ? 'email' : 'link') as 'email' | 'link',
            recipientEmail: typeof data.recipientEmail === 'string' ? data.recipientEmail : undefined,
            recipientName: typeof data.recipientName === 'string' ? data.recipientName : undefined,
            label: typeof data.label === 'string' ? data.label : undefined,
            inviteCode: String(data.inviteCode || ''),
            inviteUrl: repairShareableUrl(String(data.inviteUrl || '')),
            note: typeof data.note === 'string' ? data.note : undefined,
            createdAt: extractInviteIsoDate(data.createdAt),
          };
        })
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

      if (canSyncInvitesCloud(safeUid)) {
        const localItems = loadColleagueInvitations(safeUid);
        const cloudIds = new Set(cloudItems.map((i) => i.id));
        const unsynced = localItems.filter((item) => !cloudIds.has(item.id)).slice(0, 15);
        for (const item of unsynced) {
          void persistColleagueInvitationToCloud(safeUid, item);
        }
        if (unsynced.length > 0) {
          const combined = [...unsynced, ...cloudItems].sort(
            (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
          );
          saveColleagueInvitations(safeUid, combined);
          onUpdate?.(combined);
          return;
        }
      }

      saveColleagueInvitations(safeUid, cloudItems);
      onUpdate?.(cloudItems);
    })
    .catch(() => {
      // Keep local cache intact if offline, unverified, or quota-limited
    });

  return () => {
    disposed = true;
  };
}

export function recordEmailInvitation(params: {
  uid: string;
  recipientEmail: string;
  recipientName?: string;
  note?: string;
  baseOrigin?: string;
}): { items: ColleagueInvitation[]; created: ColleagueInvitation; duplicate: boolean } {
  const normalizedEmail = params.recipientEmail.trim().toLowerCase();
  const existing = loadColleagueInvitations(params.uid);
  const found = existing.find(
    (item) => item.channel === 'email' && (item.recipientEmail || '').toLowerCase() === normalizedEmail
  );
  if (found) {
    return { items: existing, created: found, duplicate: true };
  }

  const tag = `m${Date.now().toString(36).slice(-4)}`;
  const inviteCode = `${generateTeacherReferralCode(params.uid)}-${tag.toUpperCase()}`;
  const inviteUrl = buildPersonalInviteUrl(params.uid, params.baseOrigin, tag);

  const created: ColleagueInvitation = {
    id: `inv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    channel: 'email',
    recipientEmail: normalizedEmail,
    recipientName: params.recipientName?.trim() || undefined,
    inviteCode,
    inviteUrl,
    note: params.note?.trim() || undefined,
    createdAt: new Date().toISOString(),
  };

  const next = [created, ...existing];
  saveColleagueInvitations(params.uid, next);
  void persistColleagueInvitationToCloud(params.uid, created);
  return { items: next, created, duplicate: false };
}

export function recordCustomLinkInvitation(params: {
  uid: string;
  label: string;
  baseOrigin?: string;
}): { items: ColleagueInvitation[]; created: ColleagueInvitation } {
  const existing = loadColleagueInvitations(params.uid);
  const cleanLabel = params.label.trim().slice(0, 60);
  const slug =
    cleanLabel
      .replace(/[^\w\u0600-\u06FF]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 16) || `c${Date.now().toString(36).slice(-4)}`;
  const uniqueTag = `${slug}-${Date.now().toString(36).slice(-3)}`;
  const inviteCode = `${generateTeacherReferralCode(params.uid)}-${Date.now().toString(36).slice(-3).toUpperCase()}`;
  const inviteUrl = buildPersonalInviteUrl(params.uid, params.baseOrigin, uniqueTag);

  const created: ColleagueInvitation = {
    id: `inv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    channel: 'link',
    label: cleanLabel || undefined,
    inviteCode,
    inviteUrl,
    createdAt: new Date().toISOString(),
  };

  const next = [created, ...existing];
  saveColleagueInvitations(params.uid, next);
  void persistColleagueInvitationToCloud(params.uid, created);
  return { items: next, created };
}

export function removeColleagueInvitation(uid: string, invitationId: string): ColleagueInvitation[] {
  const existing = loadColleagueInvitations(uid);
  const next = existing.filter((item) => item.id !== invitationId);
  saveColleagueInvitations(uid, next);
  void deleteColleagueInvitationFromCloud(uid, invitationId);
  return next;
}

// --- Real Colleague Referral Attribution ---
const PENDING_REFERRAL_STORAGE_KEY = 'smart_teacher_pending_referral_v1';

export interface PendingReferralPayload {
  referrerCode: string;
  inviteTag?: string;
  capturedAt: string;
}

/**
 * Captures `?ref=ST-XXXXXX&invite=...` from the landing URL and stores it safely in sessionStorage
 * so it can be redeemed once the referred teacher completes sign-in and email verification.
 */
export function captureIncomingReferralFromUrl(search?: string): PendingReferralPayload | null {
  if (typeof window === 'undefined') return null;
  try {
    const queryStr = typeof search === 'string' ? search : window.location.search;
    const params = new URLSearchParams(queryStr);
    const rawRef = (params.get('ref') || '').trim().toUpperCase();
    if (!/^ST-[A-Z0-9]{4,16}(?:-[A-Z0-9]{2,12})?$/.test(rawRef)) {
      return null;
    }
    // Normalize to base teacher code (ST-XXXXXX)
    const baseCode = rawRef.split('-').slice(0, 2).join('-');
    const rawTag = (params.get('invite') || '').trim().slice(0, 48);
    const payload: PendingReferralPayload = {
      referrerCode: baseCode,
      ...(rawTag ? { inviteTag: rawTag } : {}),
      capturedAt: new Date().toISOString(),
    };
    window.sessionStorage.setItem(PENDING_REFERRAL_STORAGE_KEY, JSON.stringify(payload));
    return payload;
  } catch {
    return null;
  }
}

export function getPendingIncomingReferral(): PendingReferralPayload | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(PENDING_REFERRAL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingReferralPayload;
    if (!parsed?.referrerCode || typeof parsed.referrerCode !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Records a one-time verified referral redemption under `/referralRedemptions/{redeemerUid}`.
 * Silently ignores self-referrals or already-redeemed accounts.
 */
export async function claimPendingReferralRedemption(
  uid: string,
  displayName?: string
): Promise<boolean> {
  if (!canSyncInvitesCloud(uid)) return false;
  const pending = getPendingIncomingReferral();
  if (!pending) return false;

  const ownCode = generateTeacherReferralCode(uid);
  if (pending.referrerCode.toUpperCase() === ownCode.toUpperCase()) {
    try {
      window.sessionStorage.removeItem(PENDING_REFERRAL_STORAGE_KEY);
    } catch {
      // ignore
    }
    return false;
  }

  const safeUid = sanitizeInviteId(uid);
  const redemptionRef = doc(db, 'referralRedemptions', safeUid);
  try {
    const existing = await getDoc(redemptionRef);
    if (existing.exists()) {
      window.sessionStorage.removeItem(PENDING_REFERRAL_STORAGE_KEY);
      return false;
    }
    const payload: Record<string, unknown> = {
      redeemerUid: safeUid,
      referrerCode: pending.referrerCode.slice(0, 64),
      createdAt: serverTimestamp(),
    };
    if (pending.inviteTag) payload.inviteTag = pending.inviteTag.slice(0, 64);
    if (displayName?.trim()) payload.redeemerDisplayName = displayName.trim().slice(0, 120);
    await setDoc(redemptionRef, payload);
    window.sessionStorage.removeItem(PENDING_REFERRAL_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * Counts verified colleagues who actually joined using this teacher's personal referral code.
 */
export async function fetchVerifiedReferralsCount(uid: string): Promise<number> {
  if (!canSyncInvitesCloud(uid)) return 0;
  try {
    const ownCode = generateTeacherReferralCode(uid);
    const q = query(
      collection(db, 'referralRedemptions'),
      where('referrerCode', '==', ownCode),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.size;
  } catch {
    return 0;
  }
}
