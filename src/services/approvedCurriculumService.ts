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
import { db, handleFirestoreError, OperationType } from './firebase';
import type { LessonProject } from '../types/lesson';

export interface ApprovedCurriculumRecord {
  id: string;
  sourceProjectId: string;
  approvedByUid: string;
  approvedByName: string;
  authorName: string;
  schoolName?: string;
  approvalStatus: 'approved' | 'archived';
  visibility: 'teachers';
  supervisorNotes?: string;
  title: string;
  subject: string;
  stage?: string;
  grade?: string;
  semester?: string;
  durationMinutes: number;
  language: 'ar' | 'en';
  summary?: string;
  slidesCount: number;
  questionsCount: number;
  lessonPlan?: LessonProject['lessonPlan'];
  presentation?: LessonProject['presentation'];
  interactiveLesson?: LessonProject['interactiveLesson'];
  questionBank?: LessonProject['questionBank'];
  createdAt?: unknown;
  updatedAt?: unknown;
}

const COLLECTION_NAME = 'approvedCurriculum';

function sanitizeId(raw: string): string {
  const cleaned = (raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `curr_${Date.now()}`;
}

function stripLargeBlobs<T>(value: T): T {
  if (typeof value === 'string') {
    if (
      value.length > 2000 &&
      (value.startsWith('data:image/') ||
        value.startsWith('data:audio/') ||
        value.startsWith('data:video/') ||
        value.startsWith('data:application/'))
    ) {
      return '' as unknown as T;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.filter((v) => v !== undefined).map((v) => stripLargeBlobs(v)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripLargeBlobs(v);
      }
    }
    return out as T;
  }
  return value;
}

export async function fetchApprovedCurriculumLessons(
  maxItems = 40
): Promise<ApprovedCurriculumRecord[]> {
  try {
    const q = query(
      collection(db, COLLECTION_NAME),
      where('visibility', '==', 'teachers'),
      where('approvalStatus', '==', 'approved'),
      limit(Math.max(1, Math.min(60, maxItems)))
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      ...(d.data() as ApprovedCurriculumRecord),
      id: d.id,
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, COLLECTION_NAME);
    return [];
  }
}

export async function publishApprovedCurriculumLesson(params: {
  project: LessonProject;
  supervisorUid: string;
  supervisorName: string;
  authorName: string;
  schoolName?: string;
  supervisorNotes?: string;
}): Promise<ApprovedCurriculumRecord> {
  const itemId = sanitizeId(`approved_${params.project.id}`);
  const payload: Record<string, unknown> = {
    id: itemId,
    sourceProjectId: sanitizeId(params.project.id),
    approvedByUid: sanitizeId(params.supervisorUid),
    approvedByName: (params.supervisorName || 'المشرف التربوي').trim().slice(0, 120),
    authorName: (params.authorName || 'المعلّم').trim().slice(0, 120),
    approvalStatus: 'approved',
    visibility: 'teachers',
    title: (params.project.title || 'درس معتمد').trim().slice(0, 200),
    subject: (params.project.subject || 'التربية الدينية').trim().slice(0, 120),
    durationMinutes: Math.max(10, Math.min(240, Number(params.project.durationMinutes) || 45)),
    language: params.project.language === 'en' ? 'en' : 'ar',
    slidesCount: params.project.presentation?.slides?.length ?? 0,
    questionsCount: params.project.questionBank?.length ?? 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (params.schoolName?.trim()) payload.schoolName = params.schoolName.trim().slice(0, 160);
  if (params.supervisorNotes?.trim())
    payload.supervisorNotes = params.supervisorNotes.trim().slice(0, 400);
  if (params.project.stage?.trim()) payload.stage = params.project.stage.trim().slice(0, 100);
  if (params.project.grade?.trim()) payload.grade = params.project.grade.trim().slice(0, 100);
  if (params.project.semester?.trim())
    payload.semester = params.project.semester.trim().slice(0, 80);
  if (params.project.analysis?.summary?.trim()) {
    payload.summary = params.project.analysis.summary.trim().slice(0, 800);
  }
  if (params.project.lessonPlan) payload.lessonPlan = stripLargeBlobs(params.project.lessonPlan);
  if (params.project.presentation)
    payload.presentation = stripLargeBlobs(params.project.presentation);
  if (params.project.interactiveLesson)
    payload.interactiveLesson = stripLargeBlobs(params.project.interactiveLesson);
  if (Array.isArray(params.project.questionBank) && params.project.questionBank.length > 0) {
    payload.questionBank = stripLargeBlobs(params.project.questionBank.slice(0, 30));
  }

  try {
    await setDoc(doc(db, COLLECTION_NAME, itemId), payload);
    return payload as unknown as ApprovedCurriculumRecord;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${COLLECTION_NAME}/${itemId}`);
    throw err;
  }
}

export async function removeApprovedCurriculumLesson(itemId: string): Promise<void> {
  const safeId = sanitizeId(itemId);
  try {
    await deleteDoc(doc(db, COLLECTION_NAME, safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${COLLECTION_NAME}/${safeId}`);
    throw err;
  }
}
