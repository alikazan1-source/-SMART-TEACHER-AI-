import {
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  enforceFirestoreDocumentBudget,
  restoreFromFirestoreDeep,
  sanitizeForFirestoreDeep,
  sanitizeId,
} from './projectService';
import { buildPublicShareUrl } from './publicUrlService';
import { isRetryableFirestoreError, retryWithExponentialBackoff } from './retryService';
import type {
  CollabInviteRecord,
  LastEditedByMeta,
  LessonCollaborator,
  LessonProject,
  ProjectPresenceMember,
} from '../types/lesson';

function clampText(val: string | undefined, max: number): string {
  return (val || '').trim().slice(0, max);
}

export function generateCollabToken(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function generateEditClientId(): string {
  return `ed_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function buildCollaborationInviteUrl(collabToken: string): string {
  return buildPublicShareUrl(`/?collab=${encodeURIComponent(sanitizeId(collabToken))}`);
}

/**
 * Enables real-time Firestore collaboration for a lesson project and creates/activates
 * its private cryptographic invite link.
 */
export async function enableProjectCollaboration(
  project: LessonProject,
  ownerDisplayName: string
): Promise<{ token: string; inviteUrl: string }> {
  const safeProjectId = sanitizeId(project.id);
  const safeOwnerId = sanitizeId(project.ownerId);
  const existingToken =
    project.collabToken && project.collabToken.length >= 16
      ? sanitizeId(project.collabToken)
      : '';
  const token = existingToken || generateCollabToken();
  const inviteRef = doc(db, 'collabInvites', token);
  const projectRef = doc(db, 'projects', safeProjectId);
  const safeOwnerName = clampText(ownerDisplayName, 120) || 'المعلّم';
  const safeTitle = clampText(project.title, 200) || 'درس مشترك';
  const safeSubject = clampText(project.subject, 120);

  try {
    const existingInvite = existingToken ? await getDoc(inviteRef) : null;
    if (existingInvite && existingInvite.exists()) {
      await updateDoc(inviteRef, {
        ownerName: safeOwnerName,
        lessonTitle: safeTitle,
        subject: safeSubject,
        active: true,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(inviteRef, {
        token,
        projectId: safeProjectId,
        ownerId: safeOwnerId,
        ownerName: safeOwnerName,
        lessonTitle: safeTitle,
        subject: safeSubject,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await updateDoc(projectRef, {
      collaborationEnabled: true,
      collabToken: token,
      collaboratorUids: Array.isArray(project.collaboratorUids)
        ? project.collaboratorUids.slice(0, 15)
        : [],
      collaborators: project.collaborators || {},
      updatedAt: serverTimestamp(),
    });

    return { token, inviteUrl: buildCollaborationInviteUrl(token) };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `projects/${safeProjectId}`);
  }
}

/**
 * Temporarily pauses real-time collaboration and deactivates the private invite link.
 */
export async function disableProjectCollaboration(project: LessonProject): Promise<void> {
  const safeProjectId = sanitizeId(project.id);
  try {
    if (project.collabToken && project.collabToken.length >= 16) {
      const safeToken = sanitizeId(project.collabToken);
      try {
        await updateDoc(doc(db, 'collabInvites', safeToken), {
          active: false,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-fatal if invite doc was already deleted
      }
    }
    await updateDoc(doc(db, 'projects', safeProjectId), {
      collaborationEnabled: false,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `projects/${safeProjectId}`);
  }
}

/**
 * Rotates the private collaboration invite token, invalidating the previous link immediately
 * while keeping already-joined collaborators unless removed.
 */
export async function rotateCollaborationLink(
  project: LessonProject,
  ownerDisplayName: string
): Promise<{ token: string; inviteUrl: string }> {
  const safeProjectId = sanitizeId(project.id);
  const safeOwnerId = sanitizeId(project.ownerId);
  const newToken = generateCollabToken();
  const safeOwnerName = clampText(ownerDisplayName, 120) || 'المعلّم';
  const safeTitle = clampText(project.title, 200) || 'درس مشترك';
  const safeSubject = clampText(project.subject, 120);

  try {
    if (project.collabToken && project.collabToken.length >= 16) {
      const oldToken = sanitizeId(project.collabToken);
      try {
        await deleteDoc(doc(db, 'collabInvites', oldToken));
      } catch {
        // Non-fatal if old invite already removed
      }
    }

    await setDoc(doc(db, 'collabInvites', newToken), {
      token: newToken,
      projectId: safeProjectId,
      ownerId: safeOwnerId,
      ownerName: safeOwnerName,
      lessonTitle: safeTitle,
      subject: safeSubject,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await updateDoc(doc(db, 'projects', safeProjectId), {
      collaborationEnabled: true,
      collabToken: newToken,
      updatedAt: serverTimestamp(),
    });

    return { token: newToken, inviteUrl: buildCollaborationInviteUrl(newToken) };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `projects/${safeProjectId}`);
  }
}

/**
 * Owner removes a collaborator from the lesson, immediately revoking their Firestore access.
 */
export async function removeCollaboratorFromProject(
  project: LessonProject,
  targetUid: string
): Promise<{
  collaboratorUids: string[];
  collaborators: Record<string, LessonCollaborator>;
}> {
  const safeProjectId = sanitizeId(project.id);
  const safeTargetUid = sanitizeId(targetUid);
  const nextUids = (project.collaboratorUids || []).filter((u) => u !== safeTargetUid);
  const nextMap: Record<string, LessonCollaborator> = { ...(project.collaborators || {}) };
  delete nextMap[safeTargetUid];

  try {
    await updateDoc(doc(db, 'projects', safeProjectId), {
      collaboratorUids: nextUids,
      collaborators: nextMap,
      updatedAt: serverTimestamp(),
    });
    try {
      await deleteDoc(doc(db, 'projects', safeProjectId, 'presence', safeTargetUid));
    } catch {
      // Ignore if presence doc does not exist
    }
    return { collaboratorUids: nextUids, collaborators: nextMap };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `projects/${safeProjectId}`);
  }
}

/**
 * Collaborator voluntarily leaves a shared collaborative lesson.
 */
export async function leaveCollaborativeProject(
  project: LessonProject,
  currentUid: string
): Promise<void> {
  const safeProjectId = sanitizeId(project.id);
  const safeUid = sanitizeId(currentUid);
  const nextUids = (project.collaboratorUids || []).filter((u) => u !== safeUid);

  try {
    await updateDoc(doc(db, 'projects', safeProjectId), {
      collaboratorUids: nextUids,
      [`collaborators.${safeUid}`]: deleteField(),
      updatedAt: serverTimestamp(),
    });
    try {
      await deleteDoc(doc(db, 'projects', safeProjectId, 'presence', safeUid));
    } catch {
      // Ignore if presence doc does not exist
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `projects/${safeProjectId}`);
  }
}

export interface JoinCollaborationResult {
  project: LessonProject;
  invite: CollabInviteRecord;
  status: 'joined' | 'already_joined' | 'owner';
}

/**
 * Resolves a private ?collab=<token> link, atomically writes the cryptographic claim
 * and joins the signed-in verified colleague to the lesson for real-time co-editing.
 */
export async function joinCollaborationByToken(
  token: string,
  currentUid: string,
  displayName: string
): Promise<JoinCollaborationResult> {
  const safeToken = sanitizeId(token);
  const safeUid = sanitizeId(currentUid);
  const safeName = clampText(displayName, 120) || 'زميل معلم';
  const invitePath = `collabInvites/${safeToken}`;

  let invite: CollabInviteRecord;
  try {
    const inviteSnap = await retryWithExponentialBackoff(
      () => getDoc(doc(db, 'collabInvites', safeToken)),
      { maxAttempts: 3, baseDelayMs: 400, shouldRetry: isRetryableFirestoreError }
    );
    if (!inviteSnap.exists()) {
      throw new Error('INVITE_NOT_FOUND');
    }
    invite = inviteSnap.data() as CollabInviteRecord;
    if (!invite.active) {
      throw new Error('INVITE_INACTIVE');
    }
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message === 'INVITE_NOT_FOUND' || err.message === 'INVITE_INACTIVE')
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.GET, invitePath);
  }

  const safeProjectId = sanitizeId(invite.projectId);
  const projectRef = doc(db, 'projects', safeProjectId);

  // 1. If the owner clicked their own invite link, open directly
  if (invite.ownerId === safeUid) {
    try {
      const snap = await getDoc(projectRef);
      if (!snap.exists()) throw new Error('PROJECT_NOT_FOUND');
      const project = {
        ...restoreFromFirestoreDeep(snap.data() as LessonProject),
        id: snap.id,
      };
      return { project, invite, status: 'owner' };
    } catch (err) {
      if (err instanceof Error && err.message === 'PROJECT_NOT_FOUND') throw err;
      handleFirestoreError(err, OperationType.GET, `projects/${safeProjectId}`);
    }
  }

  // 2. Check if colleague is already an active collaborator
  try {
    const existingSnap = await getDoc(projectRef);
    if (existingSnap.exists()) {
      const project = {
        ...restoreFromFirestoreDeep(existingSnap.data() as LessonProject),
        id: existingSnap.id,
      };
      return { project, invite, status: 'already_joined' };
    }
  } catch {
    // Expected permission-denied before first-time join — proceed with atomic claim + join
  }

  // 3. Atomic cryptographic claim + join in a single Firestore WriteBatch
  try {
    const batch = writeBatch(db);
    const claimRef = doc(db, 'collabInvites', safeToken, 'claims', safeUid);
    batch.set(claimRef, {
      uid: safeUid,
      projectId: safeProjectId,
      displayName: safeName,
      createdAt: serverTimestamp(),
    });
    const collabProfile: LessonCollaborator = {
      uid: safeUid,
      displayName: safeName,
      role: 'editor',
      joinedAt: new Date().toISOString(),
    };
    batch.update(projectRef, {
      collaboratorUids: arrayUnion(safeUid),
      [`collaborators.${safeUid}`]: collabProfile,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    const joinedSnap = await retryWithExponentialBackoff(
      () => getDoc(projectRef),
      { maxAttempts: 3, baseDelayMs: 400, shouldRetry: isRetryableFirestoreError }
    );
    if (!joinedSnap.exists()) {
      throw new Error('PROJECT_NOT_FOUND');
    }
    const project = {
      ...restoreFromFirestoreDeep(joinedSnap.data() as LessonProject),
      id: joinedSnap.id,
    };
    return { project, invite, status: 'joined' };
  } catch (err) {
    if (err instanceof Error && err.message === 'PROJECT_NOT_FOUND') throw err;
    handleFirestoreError(err, OperationType.UPDATE, `projects/${safeProjectId}`);
  }
}

/**
 * Persists a real-time collaborative edit to Firestore with strict role-scoped fields
 * so both the lesson owner and active collaborators satisfy Firestore security rules.
 */
export async function saveCollaborativeProjectEdit(
  project: LessonProject,
  editorUid: string,
  editorDisplayName: string,
  editId: string
): Promise<LastEditedByMeta> {
  const safeId = sanitizeId(project.id);
  const path = `projects/${safeId}`;
  const isOwner = project.ownerId === editorUid;

  const lastEditedBy: LastEditedByMeta = {
    uid: sanitizeId(editorUid),
    displayName: clampText(editorDisplayName, 120) || 'المعلّم',
    editId: clampText(editId, 80),
    at: new Date().toISOString(),
  };

  const payload: Record<string, unknown> = {
    title: clampText(project.title, 200) || 'مشروع درس',
    subject: clampText(project.subject, 120) || 'عام',
    stage: clampText(project.stage, 100),
    grade: clampText(project.grade, 100),
    semester: clampText(project.semester, 80),
    durationMinutes: Math.min(240, Math.max(10, Math.round(project.durationMinutes || 45))),
    studentLevel: clampText(project.studentLevel, 80),
    language: project.language === 'en' ? 'en' : 'ar',
    lessonType: clampText(project.lessonType, 100),
    requestedSlides: Math.min(40, Math.max(4, Math.round(project.requestedSlides || 10))),
    interactivityLevel: clampText(project.interactivityLevel, 60),
    teachingStyle: clampText(project.teachingStyle, 100),
    revisionCount: Math.min(10000, Math.max(0, Math.round((project.revisionCount || 1) + 1))),
    lastEditedBy,
    updatedAt: serverTimestamp(),
  };

  if (project.scheduledSession) {
    payload.scheduledSession = sanitizeForFirestoreDeep(project.scheduledSession);
  }
  if (project.analysis) payload.analysis = sanitizeForFirestoreDeep(project.analysis);
  if (project.lessonPlan) payload.lessonPlan = sanitizeForFirestoreDeep(project.lessonPlan);
  if (project.interactiveLesson) {
    payload.interactiveLesson = sanitizeForFirestoreDeep(project.interactiveLesson);
  }
  if (project.presentation) payload.presentation = sanitizeForFirestoreDeep(project.presentation);
  if (project.electronicCompetition) {
    payload.electronicCompetition = sanitizeForFirestoreDeep(project.electronicCompetition);
  }
  if (project.educationalGame) {
    payload.educationalGame = sanitizeForFirestoreDeep(project.educationalGame);
  }
  if (project.educationalReel) {
    payload.educationalReel = sanitizeForFirestoreDeep(project.educationalReel);
  }
  if (Array.isArray(project.questionBank)) {
    payload.questionBank = sanitizeForFirestoreDeep(project.questionBank.slice(0, 80));
  }
  if (project.designConfig) payload.designConfig = sanitizeForFirestoreDeep(project.designConfig);
  if (project.qualityAudit) payload.qualityAudit = sanitizeForFirestoreDeep(project.qualityAudit);

  // Only the owner may update owner-only metadata fields
  if (isOwner) {
    payload.status = project.status;
    if (typeof project.folderId === 'string') {
      payload.folderId = project.folderId ? sanitizeId(project.folderId) : '';
    }
    if (project.sourceFile) payload.sourceFile = sanitizeForFirestoreDeep(project.sourceFile);
  }

  try {
    const safePayload = enforceFirestoreDocumentBudget(sanitizeForFirestoreDeep(payload));
    await retryWithExponentialBackoff(
      () => updateDoc(doc(db, 'projects', safeId), safePayload),
      { maxAttempts: 3, baseDelayMs: 400, shouldRetry: isRetryableFirestoreError }
    );
    return lastEditedBy;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

/**
 * Real-time document subscription for an active collaborative lesson workspace.
 */
export function subscribeProjectRealtime(
  projectId: string,
  onData: (project: LessonProject, meta: { hasPendingWrites: boolean; fromCache: boolean }) => void,
  onError?: (err: Error) => void
): () => void {
  const safeId = sanitizeId(projectId);
  const path = `projects/${safeId}`;
  return onSnapshot(
    doc(db, 'projects', safeId),
    (snap) => {
      if (!snap.exists()) return;
      const data = restoreFromFirestoreDeep(snap.data() as LessonProject);
      onData(
        { ...data, id: snap.id },
        {
          hasPendingWrites: snap.metadata.hasPendingWrites,
          fromCache: snap.metadata.fromCache,
        }
      );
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
 * Subscribes to lessons shared with the signed-in teacher for real-time co-editing.
 */
export function subscribeCollaboratedProjects(
  uid: string,
  onData: (projects: LessonProject[]) => void,
  onError?: (err: Error) => void
): () => void {
  const safeUid = sanitizeId(uid);
  const path = 'projects';
  const q = query(
    collection(db, path),
    where('collaborationEnabled', '==', true),
    where('collaboratorUids', 'array-contains', safeUid),
    limit(30)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        ...restoreFromFirestoreDeep(d.data() as LessonProject),
        id: d.id,
      }));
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

/**
 * Writes/updates the current teacher's live presence entry inside a collaborative lesson.
 */
export async function upsertProjectPresence(
  projectId: string,
  uid: string,
  displayName: string,
  activeTab: string,
  isOwner: boolean
): Promise<void> {
  const safeProjectId = sanitizeId(projectId);
  const safeUid = sanitizeId(uid);
  const path = `projects/${safeProjectId}/presence/${safeUid}`;
  try {
    await setDoc(doc(db, 'projects', safeProjectId, 'presence', safeUid), {
      uid: safeUid,
      projectId: safeProjectId,
      displayName: clampText(displayName, 120) || 'المعلّم',
      activeTab: clampText(activeTab, 40) || 'hub',
      isOwner: Boolean(isOwner),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    // Non-fatal if user lost access or signed out during unmount
    console.warn('Presence upsert skipped:', path, err instanceof Error ? err.message : '');
  }
}

export async function removeProjectPresence(projectId: string, uid: string): Promise<void> {
  const safeProjectId = sanitizeId(projectId);
  const safeUid = sanitizeId(uid);
  try {
    await deleteDoc(doc(db, 'projects', safeProjectId, 'presence', safeUid));
  } catch {
    // Best-effort cleanup on unmount
  }
}

function extractTimestampMs(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (typeof ts === 'object' && ts !== null && 'seconds' in ts && typeof (ts as { seconds: number }).seconds === 'number') {
    return (ts as { seconds: number }).seconds * 1000;
  }
  return Date.now();
}

/**
 * Streams active online collaborators inside a project workspace (filters stale entries > 2.5 min).
 */
export function subscribeProjectPresence(
  projectId: string,
  onData: (members: ProjectPresenceMember[]) => void,
  onError?: (err: Error) => void
): () => void {
  const safeProjectId = sanitizeId(projectId);
  const path = `projects/${safeProjectId}/presence`;
  const q = query(collection(db, 'projects', safeProjectId, 'presence'), limit(20));
  return onSnapshot(
    q,
    (snapshot) => {
      const now = Date.now();
      const staleWindowMs = 150_000; // 2.5 minutes
      const members = snapshot.docs
        .map((d) => d.data() as ProjectPresenceMember)
        .filter((m) => {
          const ts = extractTimestampMs(m.updatedAt);
          return ts === 0 || now - ts <= staleWindowMs;
        });
      onData(members);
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
