import {
  collection,
  deleteDoc,
  doc,
  getDocs,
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
import type { AppLanguage, LessonFolder, LessonFolderColor } from '../types/lesson';

const LOCAL_FOLDERS_KEY = 'smart_teacher_ai_lesson_folders_v1';

export const FOLDER_COLOR_OPTIONS: Array<{
  id: LessonFolderColor;
  labelAr: string;
  labelEn: string;
  swatchHex: string;
  badgeClass: string;
}> = [
  {
    id: 'navy',
    labelAr: 'كحلي أكاديمي',
    labelEn: 'Academic Navy',
    swatchHex: '#0B1F3A',
    badgeClass: 'bg-[#0B1F3A] text-white',
  },
  {
    id: 'gold',
    labelAr: 'ذهبي تراثي',
    labelEn: 'Heritage Gold',
    swatchHex: '#A58032',
    badgeClass: 'bg-[#A58032] text-white',
  },
  {
    id: 'emerald',
    labelAr: 'أخضر زمردي',
    labelEn: 'Emerald',
    swatchHex: '#15803D',
    badgeClass: 'bg-emerald-700 text-white',
  },
  {
    id: 'indigo',
    labelAr: 'نيلي تعليمي',
    labelEn: 'Indigo',
    swatchHex: '#4338CA',
    badgeClass: 'bg-indigo-700 text-white',
  },
  {
    id: 'teal',
    labelAr: 'فيروزي هادئ',
    labelEn: 'Teal',
    swatchHex: '#0F766E',
    badgeClass: 'bg-teal-700 text-white',
  },
  {
    id: 'rose',
    labelAr: 'عنابي للمراجعة',
    labelEn: 'Crimson Review',
    swatchHex: '#BE123C',
    badgeClass: 'bg-rose-700 text-white',
  },
];

export const SMART_FOLDER_PRESETS: Array<{
  nameAr: string;
  nameEn: string;
  color: LessonFolderColor;
  descAr: string;
  descEn: string;
}> = [
  {
    nameAr: 'دروس الشهر الأول',
    nameEn: 'Month 1 Lessons',
    color: 'navy',
    descAr: 'دروس الوحدات الأولى المقررة خلال الشهر الأول.',
    descEn: 'Core units scheduled for the first academic month.',
  },
  {
    nameAr: 'دروس للمراجعة',
    nameEn: 'Lessons for Review',
    color: 'rose',
    descAr: 'دروس تحتاج مراجعة قبل الاختبارات أو استكمال التحضير.',
    descEn: 'Lessons queued for exam review or preparation polish.',
  },
  {
    nameAr: 'دروس جاهزة للعرض',
    nameEn: 'Classroom Ready',
    color: 'emerald',
    descAr: 'دروس مكتملة التحضير والعرض التقديمي والنشاط التفاعلي.',
    descEn: 'Completed lessons ready to teach right away.',
  },
  {
    nameAr: 'دروس الاختبارات والتقويم',
    nameEn: 'Assessment & Exams',
    color: 'gold',
    descAr: 'الدروس الداخلة في الاختبارات الشهرية أو الفصلية.',
    descEn: 'Lessons included in monthly or midterm assessments.',
  },
];

export function getFolderColorMeta(color: LessonFolderColor | string) {
  return FOLDER_COLOR_OPTIONS.find((c) => c.id === color) || FOLDER_COLOR_OPTIONS[0];
}

function loadLocalFolders(uid: string): LessonFolder[] {
  try {
    const raw = localStorage.getItem(`${LOCAL_FOLDERS_KEY}_${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LessonFolder[]) : [];
  } catch {
    return [];
  }
}

function saveLocalFolders(uid: string, folders: LessonFolder[]) {
  try {
    localStorage.setItem(`${LOCAL_FOLDERS_KEY}_${uid}`, JSON.stringify(folders.slice(0, 200)));
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchTeacherFolders(
  uid: string,
  isDemoMode: boolean,
  lang: AppLanguage
): Promise<LessonFolder[]> {
  const local = loadLocalFolders(uid);
  if (isDemoMode || !uid || uid === 'demo') {
    if (local.length > 0) return local;
    const starter: LessonFolder[] = [
      {
        id: 'folder_month_1',
        ownerId: 'demo',
        name: lang === 'ar' ? 'دروس الشهر الأول' : 'Month 1 Lessons',
        color: 'navy',
        description: lang === 'ar' ? 'دروس الشهر الدراسي الأول' : 'First month curriculum lessons',
      },
      {
        id: 'folder_review',
        ownerId: 'demo',
        name: lang === 'ar' ? 'دروس للمراجعة' : 'Lessons for Review',
        color: 'rose',
        description: lang === 'ar' ? 'دروس مخصصة للمراجعة والتدقيق' : 'Lessons queued for review',
      },
    ];
    saveLocalFolders(uid || 'demo', starter);
    return starter;
  }

  const path = `users/${uid}/lessonFolders`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(200)
    );
    const snap = await retryWithExponentialBackoff(
      () => getDocs(q),
      { maxAttempts: 3, baseDelayMs: 400, shouldRetry: isRetryableFirestoreError }
    );
    const remote: LessonFolder[] = snap.docs.map((d) => ({
      ...(d.data() as LessonFolder),
      id: d.id,
    }));
    saveLocalFolders(uid, remote);
    return remote;
  } catch (err) {
    if (local.length > 0) return local;
    try {
      handleFirestoreError(err, OperationType.LIST, path);
    } catch {
      return [];
    }
  }
}

/**
 * Real-time cross-device subscription to the teacher's private smart lesson folders.
 * Keeps dashboard folders synchronized automatically whenever the teacher signs in on any device,
 * and pauses automatically when the browser tab is hidden to conserve Firestore real-time quota.
 */
export function subscribeTeacherFolders(
  uid: string,
  onData: (folders: LessonFolder[]) => void,
  onError?: (err: Error) => void
): () => void {
  const safeUid = sanitizeId(uid);
  const path = `users/${safeUid}/lessonFolders`;
  const q = query(
    collection(db, path),
    where('ownerId', '==', safeUid),
    limit(200)
  );
  return createVisibilityManagedSubscription(() =>
    onSnapshot(
      q,
      (snapshot) => {
        const remote: LessonFolder[] = snapshot.docs.map((d) => ({
          ...(d.data() as LessonFolder),
          id: d.id,
        }));
        saveLocalFolders(safeUid, remote);
        onData(remote);
      },
      (error) => {
        const local = loadLocalFolders(safeUid);
        if (local.length > 0) onData(local);
        try {
          handleFirestoreError(error, OperationType.LIST, path);
        } catch (wrapped) {
          if (onError && wrapped instanceof Error) onError(wrapped);
        }
      }
    )
  );
}

export async function createTeacherFolder(
  uid: string,
  input: { name: string; color: LessonFolderColor; description?: string },
  isDemoMode: boolean
): Promise<LessonFolder> {
  const folderId = sanitizeId(`fld_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  const cleanName = input.name.trim().slice(0, 80);
  const cleanDesc = (input.description || '').trim().slice(0, 200);
  const cleanColor: LessonFolderColor = FOLDER_COLOR_OPTIONS.some((c) => c.id === input.color)
    ? input.color
    : 'navy';

  const newFolder: LessonFolder = {
    id: folderId,
    ownerId: uid || 'demo',
    name: cleanName,
    color: cleanColor,
    ...(cleanDesc ? { description: cleanDesc } : {}),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  if (isDemoMode || !uid || uid === 'demo') {
    const existing = loadLocalFolders(uid || 'demo');
    saveLocalFolders(uid || 'demo', [newFolder, ...existing]);
    return newFolder;
  }

  const path = `users/${uid}/lessonFolders/${folderId}`;
  try {
    await retryWithExponentialBackoff(
      () =>
        setDoc(doc(db, 'users', uid, 'lessonFolders', folderId), {
          id: folderId,
          ownerId: uid,
          name: cleanName,
          color: cleanColor,
          ...(cleanDesc ? { description: cleanDesc } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      { maxAttempts: 3, baseDelayMs: 400, shouldRetry: isRetryableFirestoreError }
    );
    const existing = loadLocalFolders(uid);
    saveLocalFolders(uid, [newFolder, ...existing.filter((f) => f.id !== folderId)]);
    return newFolder;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateTeacherFolder(
  uid: string,
  folderId: string,
  patch: { name: string; color: LessonFolderColor; description?: string },
  isDemoMode: boolean
): Promise<void> {
  const cleanId = sanitizeId(folderId);
  const cleanName = patch.name.trim().slice(0, 80);
  const cleanDesc = (patch.description || '').trim().slice(0, 200);
  const cleanColor: LessonFolderColor = FOLDER_COLOR_OPTIONS.some((c) => c.id === patch.color)
    ? patch.color
    : 'navy';

  const existing = loadLocalFolders(uid || 'demo');
  saveLocalFolders(
    uid || 'demo',
    existing.map((f) =>
      f.id === cleanId
        ? { ...f, name: cleanName, color: cleanColor, description: cleanDesc, updatedAt: new Date().toISOString() }
        : f
    )
  );

  if (isDemoMode || !uid || uid === 'demo') return;

  const path = `users/${uid}/lessonFolders/${cleanId}`;
  try {
    await retryWithExponentialBackoff(
      () =>
        updateDoc(doc(db, 'users', uid, 'lessonFolders', cleanId), {
          name: cleanName,
          color: cleanColor,
          description: cleanDesc,
          updatedAt: serverTimestamp(),
        }),
      { maxAttempts: 3, baseDelayMs: 400, shouldRetry: isRetryableFirestoreError }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteTeacherFolder(
  uid: string,
  folderId: string,
  isDemoMode: boolean
): Promise<void> {
  const cleanId = sanitizeId(folderId);
  const existing = loadLocalFolders(uid || 'demo');
  saveLocalFolders(
    uid || 'demo',
    existing.filter((f) => f.id !== cleanId)
  );

  if (isDemoMode || !uid || uid === 'demo') return;

  const path = `users/${uid}/lessonFolders/${cleanId}`;
  try {
    await retryWithExponentialBackoff(
      () => deleteDoc(doc(db, 'users', uid, 'lessonFolders', cleanId)),
      { maxAttempts: 3, baseDelayMs: 400, shouldRetry: isRetryableFirestoreError }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
