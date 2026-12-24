import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { sanitizeId } from './projectService';
import { isRetryableFirestoreError, retryWithExponentialBackoff } from './retryService';
import { createVisibilityManagedSubscription } from './visibilityListenerManager';
import type {
  AppLanguage,
  GroupMessageRecord,
  GroupMessageTopic,
  TeacherMessageCategory,
  TeacherMessageDeliveryMode,
  TeacherMessageRecord,
} from '../types/lesson';

const MESSAGES_COLLECTION = 'teacherMessages';
const GROUP_MESSAGES_COLLECTION = 'groupMessages';
const READ_STORAGE_PREFIX = 'smart_teacher_read_msgs_v1_';
const READ_GROUP_STORAGE_PREFIX = 'smart_teacher_read_group_msgs_v1_';
export const MESSAGES_READ_UPDATED_EVENT = 'smart-teacher-messages-read-updated';

// Strip ASCII control characters (preserving tabs/newlines when multiline) and Unicode Bidi-override spoofing characters
const UNSAFE_INLINE_CONTROL_RE = /[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g;
const UNSAFE_MULTILINE_CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g;

/**
 * Sanitizes messaging text by stripping invisible control characters and Unicode
 * directional override characters (which can spoof message titles or sender names),
 * trimming surrounding whitespace, and clamping to the maximum length allowed by Firestore rules.
 */
export function sanitizeMessagingText(
  value: string | undefined,
  max: number,
  multiline = false
): string {
  const re = multiline ? UNSAFE_MULTILINE_CONTROL_RE : UNSAFE_INLINE_CONTROL_RE;
  return (value || '').replace(re, '').trim().slice(0, max);
}

function clampStr(value: string | undefined, max: number, multiline = false): string {
  return sanitizeMessagingText(value, max, multiline);
}

// Lightweight per-sender cooldown to prevent accidental double-posting or rapid spam bursts
const GROUP_MESSAGE_COOLDOWN_MS = 2500;
const lastGroupPostTimestampByUid = new Map<string, number>();

export function resetGroupMessageCooldownForTest(): void {
  lastGroupPostTimestampByUid.clear();
}

function extractMillis(ts: unknown): number {
  if (!ts) return 0;
  if (
    typeof ts === 'object' &&
    ts !== null &&
    'toMillis' in ts &&
    typeof (ts as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (
    typeof ts === 'object' &&
    ts !== null &&
    'seconds' in ts &&
    typeof (ts as { seconds: number }).seconds === 'number'
  ) {
    return (ts as { seconds: number }).seconds * 1000;
  }
  return 0;
}

export interface SaveTeacherMessageInput {
  senderUid: string;
  senderName: string;
  category: TeacherMessageCategory;
  audienceType: 'all' | 'selected';
  recipientUids: string[];
  recipientCount: number;
  subject: string;
  body: string;
  showInApp: boolean;
  emailDeliveryMode: TeacherMessageDeliveryMode;
  emailSentCount: number;
  emailFailedCount: number;
}

export async function saveTeacherMessageRecord(
  input: SaveTeacherMessageInput
): Promise<TeacherMessageRecord> {
  const id = `tmsg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const safeId = sanitizeId(id);
  const path = `${MESSAGES_COLLECTION}/${safeId}`;

  const cleanRecipientUids =
    input.audienceType === 'all'
      ? []
      : Array.from(
          new Set(
            input.recipientUids
              .map((u) => sanitizeId(u))
              .filter((u) => u && u !== 'item')
          )
        ).slice(0, 50);

  const cleanSubject = clampStr(input.subject, 180, false);
  const cleanBody = clampStr(input.body, 4000, true);
  if (!cleanSubject || !cleanBody) {
    throw new Error('يرجى كتابة عنوان الرسالة ونصها بشكل صالح قبل الإرسال.');
  }
  if (input.audienceType === 'selected' && cleanRecipientUids.length === 0) {
    throw new Error('يرجى تحديد معلم واحد على الأقل لديه حساب فعّال قبل إرسال الرسالة الخاصة.');
  }

  const payload = {
    id: safeId,
    senderUid: sanitizeId(input.senderUid),
    senderName: clampStr(input.senderName, 120, false) || 'إدارة المنصة',
    category: input.category,
    audienceType: input.audienceType,
    recipientUids: cleanRecipientUids,
    recipientCount: Math.max(1, Math.min(5000, Math.round(input.recipientCount || 1))),
    subject: cleanSubject,
    body: cleanBody,
    showInApp: Boolean(input.showInApp),
    emailDeliveryMode: input.emailDeliveryMode,
    emailSentCount: Math.max(0, Math.min(5000, Math.round(input.emailSentCount || 0))),
    emailFailedCount: Math.max(0, Math.min(5000, Math.round(input.emailFailedCount || 0))),
    createdAt: serverTimestamp(),
  };

  try {
    await retryWithExponentialBackoff(() => setDoc(doc(db, MESSAGES_COLLECTION, safeId), payload), {
      maxAttempts: 3,
      baseDelayMs: 400,
      shouldRetry: isRetryableFirestoreError,
    });
    return {
      ...payload,
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
    throw err;
  }
}

export async function deleteTeacherMessageRecord(messageId: string): Promise<void> {
  const safeId = sanitizeId(messageId);
  const path = `${MESSAGES_COLLECTION}/${safeId}`;
  try {
    await retryWithExponentialBackoff(() => deleteDoc(doc(db, MESSAGES_COLLECTION, safeId)), {
      maxAttempts: 3,
      baseDelayMs: 400,
      shouldRetry: isRetryableFirestoreError,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeAdminTeacherMessages(
  onData: (messages: TeacherMessageRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = MESSAGES_COLLECTION;
  return createVisibilityManagedSubscription(() =>
    onSnapshot(
      query(collection(db, path), limit(40)),
      (snap) => {
        const items = snap.docs
          .map((d) => ({ ...(d.data() as Omit<TeacherMessageRecord, 'id'>), id: d.id }))
          .sort((a, b) => extractMillis(b.createdAt) - extractMillis(a.createdAt));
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

interface SharedInboxHub {
  listeners: Set<{
    onData: (messages: TeacherMessageRecord[]) => void;
    onError?: (err: Error) => void;
  }>;
  lastItems: TeacherMessageRecord[] | null;
  unsubAll: () => void;
  unsubDirect: () => void;
}

const sharedInboxHubs = new Map<string, SharedInboxHub>();

/**
 * Subscribes a signed-in teacher to admin broadcasts (`audienceType === 'all'`) and
 * private messages targeted directly to their UID (`recipientUids array-contains uid`).
 * Multiplexes all UI consumers onto ONE shared Firestore listener pair per UID to prevent
 * duplicate reads across header, banner, notifier, and inbox components.
 */
export function subscribeTeacherInboxMessages(
  uid: string,
  onData: (messages: TeacherMessageRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const safeUid = sanitizeId(uid);
  if (!safeUid || safeUid === 'demo') {
    onData([]);
    return () => {};
  }

  let hub = sharedInboxHubs.get(safeUid);
  if (!hub) {
    const allMap = new Map<string, TeacherMessageRecord>();
    const directMap = new Map<string, TeacherMessageRecord>();
    const listeners = new Set<{
      onData: (messages: TeacherMessageRecord[]) => void;
      onError?: (err: Error) => void;
    }>();

    const emit = () => {
      const merged = new Map<string, TeacherMessageRecord>();
      allMap.forEach((v, k) => merged.set(k, v));
      directMap.forEach((v, k) => merged.set(k, v));
      const sorted = Array.from(merged.values()).sort(
        (a, b) => extractMillis(b.createdAt) - extractMillis(a.createdAt)
      );
      if (hub) hub.lastItems = sorted;
      listeners.forEach((l) => l.onData(sorted));
    };

    const emitError = (error: Error) => {
      listeners.forEach((l) => {
        if (l.onError) l.onError(error);
      });
    };

    const qAll = query(
      collection(db, MESSAGES_COLLECTION),
      where('showInApp', '==', true),
      where('audienceType', '==', 'all'),
      limit(15)
    );

    const qDirect = query(
      collection(db, MESSAGES_COLLECTION),
      where('showInApp', '==', true),
      where('recipientUids', 'array-contains', safeUid),
      limit(15)
    );

    const unsubAll = createVisibilityManagedSubscription(() =>
      onSnapshot(
        qAll,
        (snap) => {
          allMap.clear();
          snap.docs.forEach((d) => {
            allMap.set(d.id, { ...(d.data() as Omit<TeacherMessageRecord, 'id'>), id: d.id });
          });
          emit();
        },
        (error) => emitError(error)
      )
    );

    const unsubDirect = createVisibilityManagedSubscription(() =>
      onSnapshot(
        qDirect,
        (snap) => {
          directMap.clear();
          snap.docs.forEach((d) => {
            directMap.set(d.id, { ...(d.data() as Omit<TeacherMessageRecord, 'id'>), id: d.id });
          });
          emit();
        },
        (error) => emitError(error)
      )
    );

    hub = { listeners, lastItems: null, unsubAll, unsubDirect };
    sharedInboxHubs.set(safeUid, hub);
  }

  const entry = { onData, onError };
  hub.listeners.add(entry);
  if (hub.lastItems !== null) {
    onData(hub.lastItems);
  }

  return () => {
    const activeHub = sharedInboxHubs.get(safeUid);
    if (!activeHub) return;
    activeHub.listeners.delete(entry);
    if (activeHub.listeners.size === 0) {
      sharedInboxHubs.delete(safeUid);
      try {
        activeHub.unsubAll();
      } catch {
        // ignore
      }
      try {
        activeHub.unsubDirect();
      } catch {
        // ignore
      }
    }
  };
}

export function loadReadTeacherMessageIds(uid: string): Set<string> {
  if (typeof window === 'undefined' || !uid) return new Set();
  try {
    const raw = window.localStorage.getItem(`${READ_STORAGE_PREFIX}${uid}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((v): v is string => typeof v === 'string'));
  } catch {
    return new Set();
  }
}

export function saveReadTeacherMessageIds(uid: string, ids: Set<string>): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.setItem(
      `${READ_STORAGE_PREFIX}${uid}`,
      JSON.stringify(Array.from(ids).slice(-200))
    );
    window.dispatchEvent(new CustomEvent(MESSAGES_READ_UPDATED_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadReadGroupMessageIds(uid: string): Set<string> {
  if (typeof window === 'undefined' || !uid) return new Set();
  try {
    const raw = window.localStorage.getItem(`${READ_GROUP_STORAGE_PREFIX}${uid}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((v): v is string => typeof v === 'string'));
  } catch {
    return new Set();
  }
}

export function saveReadGroupMessageIds(uid: string, ids: Set<string>): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.setItem(
      `${READ_GROUP_STORAGE_PREFIX}${uid}`,
      JSON.stringify(Array.from(ids).slice(-250))
    );
    window.dispatchEvent(new CustomEvent(MESSAGES_READ_UPDATED_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

export interface CreateGroupMessageInput {
  senderUid: string;
  senderName: string;
  senderSchool?: string;
  senderRole: 'teacher' | 'admin';
  topic: GroupMessageTopic;
  subject: string;
  body: string;
  pinned?: boolean;
}

export async function createGroupMessage(
  input: CreateGroupMessageInput
): Promise<GroupMessageRecord> {
  const safeSenderUid = sanitizeId(input.senderUid);
  if (!safeSenderUid || safeSenderUid === 'item' || safeSenderUid === 'demo') {
    throw new Error('يلزم تسجيل الدخول بحساب معلم موثّق قبل إرسال الرسائل الجماعية.');
  }

  const cleanSubject = clampStr(input.subject, 180, false);
  const cleanBody = clampStr(input.body, 3000, true);
  if (!cleanSubject || !cleanBody) {
    throw new Error('يرجى كتابة عنوان الرسالة الجماعية ونصها بشكل صالح قبل الإرسال.');
  }

  const nowMs = Date.now();
  if (input.senderRole !== 'admin') {
    const lastSent = lastGroupPostTimestampByUid.get(safeSenderUid) || 0;
    if (nowMs - lastSent < GROUP_MESSAGE_COOLDOWN_MS) {
      throw new Error('يرجى الانتظار لحظات قليلة قبل إرسال رسالة جماعية أخرى.');
    }
    lastGroupPostTimestampByUid.set(safeSenderUid, nowMs);
  }

  const id = `gmsg_${nowMs}_${Math.random().toString(36).slice(2, 8)}`;
  const safeId = sanitizeId(id);
  const path = `${GROUP_MESSAGES_COLLECTION}/${safeId}`;
  const cleanSchool = clampStr(input.senderSchool, 160, false);

  const payload: Record<string, unknown> = {
    id: safeId,
    senderUid: safeSenderUid,
    senderName: clampStr(input.senderName, 120, false) || 'معلم مشارك',
    senderRole: input.senderRole === 'admin' ? 'admin' : 'teacher',
    visibility: 'teachers',
    topic: input.topic,
    subject: cleanSubject,
    body: cleanBody,
    pinned: input.senderRole === 'admin' ? Boolean(input.pinned) : false,
    createdAt: serverTimestamp(),
  };

  if (cleanSchool) {
    payload.senderSchool = cleanSchool;
  }

  try {
    await retryWithExponentialBackoff(
      () => setDoc(doc(db, GROUP_MESSAGES_COLLECTION, safeId), payload),
      {
        maxAttempts: 3,
        baseDelayMs: 400,
        shouldRetry: isRetryableFirestoreError,
      }
    );
    return {
      id: safeId,
      senderUid: String(payload.senderUid),
      senderName: String(payload.senderName),
      senderSchool: cleanSchool || undefined,
      senderRole: payload.senderRole as 'teacher' | 'admin',
      visibility: 'teachers',
      topic: input.topic,
      subject: String(payload.subject),
      body: String(payload.body),
      pinned: Boolean(payload.pinned),
      createdAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
    throw err;
  }
}

export async function toggleGroupMessagePin(
  messageId: string,
  pinned: boolean
): Promise<void> {
  const safeId = sanitizeId(messageId);
  const path = `${GROUP_MESSAGES_COLLECTION}/${safeId}`;
  try {
    await retryWithExponentialBackoff(
      () => updateDoc(doc(db, GROUP_MESSAGES_COLLECTION, safeId), { pinned: Boolean(pinned) }),
      {
        maxAttempts: 3,
        baseDelayMs: 400,
        shouldRetry: isRetryableFirestoreError,
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
    throw err;
  }
}

export async function deleteGroupMessage(messageId: string): Promise<void> {
  const safeId = sanitizeId(messageId);
  const path = `${GROUP_MESSAGES_COLLECTION}/${safeId}`;
  try {
    await retryWithExponentialBackoff(
      () => deleteDoc(doc(db, GROUP_MESSAGES_COLLECTION, safeId)),
      {
        maxAttempts: 3,
        baseDelayMs: 400,
        shouldRetry: isRetryableFirestoreError,
      }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
    throw err;
  }
}

interface SharedGroupHub {
  listeners: Set<{
    onData: (messages: GroupMessageRecord[]) => void;
    onError?: (err: Error) => void;
  }>;
  lastItems: GroupMessageRecord[] | null;
  unsub: () => void;
}

let sharedGroupHub: SharedGroupHub | null = null;

/**
 * Subscribes signed-in teachers to in-app group messages (`visibility === 'teachers'`).
 * Multiplexed across all mounted UI widgets onto ONE shared Firestore listener (bounded to 25 recent messages).
 */
export function subscribeGroupMessages(
  onData: (messages: GroupMessageRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  if (!sharedGroupHub) {
    const listeners = new Set<{
      onData: (messages: GroupMessageRecord[]) => void;
      onError?: (err: Error) => void;
    }>();
    const q = query(
      collection(db, GROUP_MESSAGES_COLLECTION),
      where('visibility', '==', 'teachers'),
      limit(25)
    );
    const unsub = createVisibilityManagedSubscription(() =>
      onSnapshot(
        q,
        (snap) => {
          const items = snap.docs
            .map((d) => ({ ...(d.data() as Omit<GroupMessageRecord, 'id'>), id: d.id }))
            .sort((a, b) => {
              if (Boolean(a.pinned) !== Boolean(b.pinned)) {
                return a.pinned ? -1 : 1;
              }
              return extractMillis(b.createdAt) - extractMillis(a.createdAt);
            });
          if (sharedGroupHub) sharedGroupHub.lastItems = items;
          listeners.forEach((l) => l.onData(items));
        },
        (error) => {
          listeners.forEach((l) => {
            if (l.onError) l.onError(error);
          });
        }
      )
    );
    sharedGroupHub = { listeners, lastItems: null, unsub };
  }

  const entry = { onData, onError };
  sharedGroupHub.listeners.add(entry);
  if (sharedGroupHub.lastItems !== null) {
    onData(sharedGroupHub.lastItems);
  }

  return () => {
    if (!sharedGroupHub) return;
    sharedGroupHub.listeners.delete(entry);
    if (sharedGroupHub.listeners.size === 0) {
      const fn = sharedGroupHub.unsub;
      sharedGroupHub = null;
      try {
        fn();
      } catch {
        // ignore
      }
    }
  };
}

export interface TeacherMessageTemplate {
  id: string;
  category: TeacherMessageCategory;
  titleAr: string;
  titleEn: string;
  subjectAr: string;
  subjectEn: string;
  bodyAr: string;
  bodyEn: string;
}

export const TEACHER_MESSAGE_TEMPLATES: TeacherMessageTemplate[] = [
  {
    id: 'platform_updates',
    category: 'app_update',
    titleAr: 'نشرة مستجدات وتحديثات المنصة',
    titleEn: 'Latest Platform Updates',
    subjectAr: 'مستجدات وتحديثات جديدة في منصة المعلّم الذكي',
    subjectEn: 'New Updates & Features in SMART TEACHER AI',
    bodyAr: [
      'يسعدنا إبلاغكم بإطلاق مجموعة من الميزات الجديدة في منصة المعلّم الذكي لتيسير تحضير الحصص وتنظيم الفصل الدراسي:',
      '• المخطط السنوي الذكي: توزيع الدروس تلقائياً على تقويم الفصل الدراسي حسب عدد الحصص الأسبوعية لكل مادة.',
      '• الملاحظات الصوتية الذكية: تسجيل ملاحظاتك حول الحصة بالصوت وتحويلها تلقائياً إلى قسم «ملاحظات المعلم».',
      '• الطباعة الاحترافية والعمل الجماعي: طباعة خطط التحضير والاختبارات بتنسيق جاهز، والتعاون المباشر مع الزملاء على الدرس نفسه.',
      '• سجل التعديلات (Changelog): مراجعة التغييرات الكبرى مع إمكانية التراجع الجزئي في أي وقت من الإعدادات.',
      'ندعوكم لتجربة هذه الأدوات ومشاركتنا ملاحظاتكم القيمة.',
    ].join('\n'),
    bodyEn: [
      'We are excited to share our latest updates in SMART TEACHER AI to streamline your lesson preparation:',
      '• Smart Annual Planner: Auto-distribute uploaded lessons across the semester calendar by weekly periods per subject.',
      '• Voice-to-Text Teacher Notes: Dictate lesson notes directly into your lesson plan.',
      '• Professional Print & Live Co-Editing: Print classroom-ready plans and collaborate with colleagues in real time.',
      '• Lesson Changelog & Partial Rollback: Review major edits and revert specific sections anytime in Settings.',
      'We invite you to try these tools and share your feedback.',
    ].join('\n'),
  },
  {
    id: 'private_followup',
    category: 'private_message',
    titleAr: 'رسالة خاصة / متابعة للمعلم',
    titleEn: 'Private Follow-up Message',
    subjectAr: 'رسالة خاصة من إدارة منصة المعلّم الذكي',
    subjectEn: 'Private Message from SMART TEACHER AI Administration',
    bodyAr: [
      'نشكركم على جهودكم المميزة ومشاركتكم الفاعلة في منصة المعلّم الذكي.',
      'نودّ التواصل معكم بخصوص: [اكتب مضمون رسالتك الخاصة هنا].',
      'نحن في خدمتكم دائماً لأي استفسار أو دعم فني تحتاجونه.',
    ].join('\n'),
    bodyEn: [
      'Thank you for your active contribution and dedication on SMART TEACHER AI.',
      'We are reaching out regarding: [Write your private message details here].',
      'Please reply anytime if you need assistance or support.',
    ].join('\n'),
  },
  {
    id: 'term_announcement',
    category: 'announcement',
    titleAr: 'تعميم وتذكير بالفصل الدراسي',
    titleEn: 'Semester Planning Reminder',
    subjectAr: 'توجيه مهم حول جدولة الدروس للفصل الدراسي الحالي',
    subjectEn: 'Important Reminder: Semester Lesson Scheduling',
    bodyAr: [
      'الزملاء المعلمون الكرام،',
      'نذكّركم بإمكانية رفع ملفات الدروس وتنظيمها ضمن المجلدات والمخطط السنوي الذكي قبل بدء الأسبوع الدراسي الجديد لضمان جاهزية الخطط والاختبارات.',
      'مع خالص التمنيات بفصل دراسي موفق ومثمر.',
    ].join('\n'),
    bodyEn: [
      'Dear Educators,',
      'Please remember to organize your upcoming lessons into folders and schedule them via the Smart Annual Planner ahead of the new teaching week.',
      'Wishing you a productive and rewarding term.',
    ].join('\n'),
  },
];

export function formatTeacherMessageTimestamp(ts: unknown, lang: AppLanguage): string {
  const ms = extractMillis(ts);
  if (!ms) {
    if (typeof ts === 'string') {
      const parsed = Date.parse(ts);
      if (!Number.isNaN(parsed)) {
        return new Date(parsed).toLocaleString(lang === 'ar' ? 'ar-SA' : 'en-US', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });
      }
    }
    return lang === 'ar' ? 'الآن' : 'Just now';
  }
  return new Date(ms).toLocaleString(lang === 'ar' ? 'ar-SA' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
