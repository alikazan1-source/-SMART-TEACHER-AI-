import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import type {
  IslamicReferenceItem,
  IslamicReferenceTopic,
  IslamicReferenceType,
} from '../data/islamicReferencesLibrary';

const CUSTOM_LOCAL_KEY_PREFIX = 'smart_teacher_custom_refs_v1_';
const FAV_LOCAL_KEY_PREFIX = 'smart_teacher_fav_refs_v1_';

export interface CustomReferenceInput {
  type: IslamicReferenceType;
  topic: IslamicReferenceTopic;
  titleAr: string;
  titleEn?: string;
  attribution?: string;
  text: string;
  source: string;
  tags?: string[];
}

export interface TeacherReferenceBundle {
  customReferences: IslamicReferenceItem[];
  favoriteIds: string[];
}

function readLocalCustom(uidKey: string): IslamicReferenceItem[] {
  try {
    const raw = localStorage.getItem(`${CUSTOM_LOCAL_KEY_PREFIX}${uidKey}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as IslamicReferenceItem[]) : [];
  } catch {
    return [];
  }
}

function writeLocalCustom(uidKey: string, items: IslamicReferenceItem[]): void {
  try {
    localStorage.setItem(`${CUSTOM_LOCAL_KEY_PREFIX}${uidKey}`, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

function readLocalFavorites(uidKey: string): string[] {
  try {
    const raw = localStorage.getItem(`${FAV_LOCAL_KEY_PREFIX}${uidKey}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeLocalFavorites(uidKey: string, ids: string[]): void {
  try {
    localStorage.setItem(`${FAV_LOCAL_KEY_PREFIX}${uidKey}`, JSON.stringify(ids));
  } catch {
    // Ignore storage quota errors
  }
}

function canUseCloudForUser(uid?: string | null): uid is string {
  return Boolean(
    uid &&
      uid !== 'demo' &&
      auth.currentUser &&
      auth.currentUser.uid === uid &&
      auth.currentUser.emailVerified
  );
}

/**
 * Loads the teacher's private custom Islamic references and favorite reference IDs.
 * Uses Firestore subcollections when authenticated and falls back seamlessly to localStorage offline/demo.
 */
export async function loadTeacherReferenceData(uid?: string | null): Promise<TeacherReferenceBundle> {
  const uidKey = uid || 'demo';
  const localCustom = readLocalCustom(uidKey);
  const localFavs = readLocalFavorites(uidKey);

  if (!canUseCloudForUser(uid)) {
    return { customReferences: localCustom, favoriteIds: localFavs };
  }

  try {
    const customCol = collection(db, 'users', uid, 'customReferences');
    const favCol = collection(db, 'users', uid, 'referenceFavorites');

    const [customSnap, favSnap] = await Promise.all([
      getDocs(query(customCol, where('ownerId', '==', uid), limit(150))),
      getDocs(query(favCol, where('ownerId', '==', uid), limit(200))),
    ]);

    const cloudCustom: IslamicReferenceItem[] = customSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        type: (data.type as IslamicReferenceType) || 'hadith',
        topic: (data.topic as IslamicReferenceTopic) || 'ethics',
        titleAr: String(data.titleAr || ''),
        titleEn: String(data.titleEn || data.titleAr || ''),
        attribution: data.attribution ? String(data.attribution) : undefined,
        text: String(data.text || ''),
        source: String(data.source || ''),
        tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
        isCustom: true,
      };
    });

    const cloudFavs = favSnap.docs.map((d) => String(d.data().refId || d.id));

    writeLocalCustom(uidKey, cloudCustom);
    writeLocalFavorites(uidKey, cloudFavs);
    return { customReferences: cloudCustom, favoriteIds: cloudFavs };
  } catch {
    // Keep offline/cached experience smooth if network is temporarily unavailable
    return { customReferences: localCustom, favoriteIds: localFavs };
  }
}

/**
 * Creates a new personal Quranic verse, Hadith, or scholarly saying saved privately to the teacher's account.
 */
export async function saveCustomReference(
  uid: string | null | undefined,
  input: CustomReferenceInput
): Promise<IslamicReferenceItem> {
  const uidKey = uid || 'demo';
  const refId = `cref_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const cleanTitleAr = input.titleAr.trim().slice(0, 160);
  const cleanTitleEn = (input.titleEn || cleanTitleAr).trim().slice(0, 160);
  const cleanAttribution = (input.attribution || '').trim().slice(0, 160);
  const cleanText = input.text.trim().slice(0, 1500);
  const cleanSource = input.source.trim().slice(0, 200);
  const cleanTags = (input.tags || [])
    .map((t) => t.trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 10);

  const item: IslamicReferenceItem = {
    id: refId,
    type: input.type,
    topic: input.topic,
    titleAr: cleanTitleAr,
    titleEn: cleanTitleEn,
    ...(cleanAttribution ? { attribution: cleanAttribution } : {}),
    text: cleanText,
    source: cleanSource,
    tags: cleanTags,
    isCustom: true,
  };

  if (canUseCloudForUser(uid)) {
    const path = `users/${uid}/customReferences/${refId}`;
    try {
      const payload: Record<string, unknown> = {
        id: refId,
        ownerId: uid,
        type: item.type,
        topic: item.topic,
        titleAr: item.titleAr,
        titleEn: item.titleEn,
        text: item.text,
        source: item.source,
        tags: item.tags,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (cleanAttribution) {
        payload.attribution = cleanAttribution;
      }
      await setDoc(doc(db, 'users', uid, 'customReferences', refId), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }

  const nextLocal = [item, ...readLocalCustom(uidKey)];
  writeLocalCustom(uidKey, nextLocal);
  return item;
}

/**
 * Deletes a teacher's personal custom Islamic reference.
 */
export async function deleteCustomReference(
  uid: string | null | undefined,
  refId: string
): Promise<void> {
  const uidKey = uid || 'demo';

  if (canUseCloudForUser(uid)) {
    const path = `users/${uid}/customReferences/${refId}`;
    try {
      await deleteDoc(doc(db, 'users', uid, 'customReferences', refId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }

  const nextLocal = readLocalCustom(uidKey).filter((item) => item.id !== refId);
  writeLocalCustom(uidKey, nextLocal);
}

/**
 * Toggles a built-in or personal Islamic reference in the teacher's private Favorites list.
 */
export async function toggleFavoriteReference(
  uid: string | null | undefined,
  refId: string,
  makeFavorite: boolean
): Promise<void> {
  const uidKey = uid || 'demo';
  const safeRefId = refId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);

  if (canUseCloudForUser(uid)) {
    const path = `users/${uid}/referenceFavorites/${safeRefId}`;
    try {
      if (makeFavorite) {
        await setDoc(doc(db, 'users', uid, 'referenceFavorites', safeRefId), {
          refId: safeRefId,
          ownerId: uid,
          createdAt: serverTimestamp(),
        });
      } else {
        await deleteDoc(doc(db, 'users', uid, 'referenceFavorites', safeRefId));
      }
    } catch (err) {
      handleFirestoreError(
        err,
        makeFavorite ? OperationType.CREATE : OperationType.DELETE,
        path
      );
    }
  }

  const current = new Set(readLocalFavorites(uidKey));
  if (makeFavorite) current.add(safeRefId);
  else current.delete(safeRefId);
  writeLocalFavorites(uidKey, Array.from(current));
}
