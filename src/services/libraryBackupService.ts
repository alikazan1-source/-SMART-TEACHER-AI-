import type {
  AppLanguage,
  LessonFolder,
  LessonProject,
  TeacherProfile,
} from '../types/lesson';
import {
  AppearanceSettings,
  normalizeAppearanceSettings,
} from './appearanceService';
import {
  createTeacherFolder,
  fetchTeacherFolders,
} from './folderService';
import {
  loadLessonPrintBranding,
  normalizeLessonPrintBranding,
  saveLessonPrintBranding,
  type LessonPlanBrandingConfig,
} from './lessonPlanBrandingService';
import {
  loadSavedPdfWatermarkConfig,
  savePdfWatermarkConfig,
  type PdfWatermarkConfig,
} from './pdfWatermarkService';
import {
  createProjectInCloud,
  generateProjectId,
  saveProjectsOfflineCache,
  updateProjectInCloud,
} from './projectService';

export const LIBRARY_BACKUP_FORMAT = 'smart-teacher-library-backup-v1' as const;

export interface TeacherLibraryBackupPayload {
  format: typeof LIBRARY_BACKUP_FORMAT;
  exportedAt: string;
  teacher: {
    displayName: string;
    schoolName?: string;
    specialty?: string;
  };
  projects: LessonProject[];
  folders: LessonFolder[];
  preferences?: {
    appearance?: AppearanceSettings;
    pdfWatermark?: PdfWatermarkConfig;
    printBranding?: LessonPlanBrandingConfig;
    annualPlannerState?: Record<string, string>;
  };
}

export interface ParsedBackupPreview {
  exportedAt: string;
  teacherName: string;
  projectsCount: number;
  foldersCount: number;
  hasPreferences: boolean;
  payload: TeacherLibraryBackupPayload;
}

export interface RestoreLibraryResult {
  restoredProjects: number;
  updatedProjects: number;
  skippedProjects: number;
  restoredFolders: number;
  restoredPreferences: boolean;
  mergedProjects: LessonProject[];
}

function collectAnnualPlannerLocalState(): Record<string, string> {
  const out: Record<string, string> = {};
  if (typeof window === 'undefined') return out;
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key) continue;
      if (
        key.startsWith('smart_teacher_annual_planner') ||
        key.startsWith('smart_teacher_schedule')
      ) {
        const val = window.localStorage.getItem(key);
        if (typeof val === 'string' && val.length <= 200_000) {
          out[key] = val;
        }
      }
    }
  } catch {
    // Ignore storage read restrictions
  }
  return out;
}

function extractTimeMs(raw: unknown): number {
  if (!raw) return 0;
  if (typeof raw === 'string') {
    const t = Date.parse(raw);
    return Number.isNaN(t) ? 0 : t;
  }
  if (typeof raw === 'object' && raw !== null && 'toDate' in raw && typeof (raw as { toDate: () => Date }).toDate === 'function') {
    return (raw as { toDate: () => Date }).toDate().getTime();
  }
  if (typeof raw === 'object' && raw !== null && 'seconds' in raw && typeof (raw as { seconds: number }).seconds === 'number') {
    return (raw as { seconds: number }).seconds * 1000;
  }
  return 0;
}

export async function exportTeacherLibraryBackup(params: {
  profile: TeacherProfile;
  projects: LessonProject[];
  appearance: AppearanceSettings;
  isDemoMode: boolean;
  lang?: AppLanguage;
}): Promise<{
  fileName: string;
  projectsCount: number;
  foldersCount: number;
  sizeKb: number;
}> {
  const uid = params.profile.uid || 'demo';
  let folders: LessonFolder[] = [];
  try {
    folders = await fetchTeacherFolders(uid, params.isDemoMode, params.lang || 'ar');
  } catch {
    folders = [];
  }

  const payload: TeacherLibraryBackupPayload = {
    format: LIBRARY_BACKUP_FORMAT,
    exportedAt: new Date().toISOString(),
    teacher: {
      displayName: params.profile.displayName || '',
      schoolName: params.profile.schoolName || '',
      specialty: params.profile.specialty || '',
    },
    projects: params.projects,
    folders,
    preferences: {
      appearance: params.appearance,
      pdfWatermark: loadSavedPdfWatermarkConfig(),
      printBranding: loadLessonPrintBranding(params.profile.schoolName),
      annualPlannerState: collectAnnualPlannerLocalState(),
    },
  };

  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const dateTag = new Date().toISOString().slice(0, 10);
  const fileName = `smart-teacher-backup-${dateTag}.json`;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);

  return {
    fileName,
    projectsCount: payload.projects.length,
    foldersCount: payload.folders.length,
    sizeKb: Math.max(1, Math.round(blob.size / 1024)),
  };
}

export function parseLibraryBackupJson(
  rawText: string,
  isRtl: boolean
): { ok: true; preview: ParsedBackupPreview } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawText) as Partial<TeacherLibraryBackupPayload> | null;
    if (!parsed || typeof parsed !== 'object') {
      return {
        ok: false,
        error: isRtl
          ? 'الملف غير صالح ولا يحتوي على بيانات JSON صحيحة.'
          : 'Invalid file: could not parse backup JSON object.',
      };
    }

    if (parsed.format !== LIBRARY_BACKUP_FORMAT || !Array.isArray(parsed.projects)) {
      return {
        ok: false,
        error: isRtl
          ? 'صيغة الملف غير مدعومة. يرجى اختيار ملف نسخة احتياطية صُدِّر من منصة المعلّم الذكي.'
          : 'Unsupported backup format. Please select a backup JSON exported from SMART TEACHER AI.',
      };
    }

    const validProjects = parsed.projects
      .filter(
        (p): p is LessonProject =>
          Boolean(p) &&
          typeof p === 'object' &&
          typeof p.title === 'string' &&
          p.title.trim().length > 0 &&
          typeof p.subject === 'string'
      )
      .slice(0, 500);

    const validFolders = Array.isArray(parsed.folders)
      ? parsed.folders
          .filter(
            (f): f is LessonFolder =>
              Boolean(f) &&
              typeof f === 'object' &&
              typeof f.name === 'string' &&
              f.name.trim().length > 0
          )
          .slice(0, 200)
      : [];

    const payload: TeacherLibraryBackupPayload = {
      format: LIBRARY_BACKUP_FORMAT,
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
      teacher: {
        displayName: parsed.teacher?.displayName || '',
        schoolName: parsed.teacher?.schoolName || '',
        specialty: parsed.teacher?.specialty || '',
      },
      projects: validProjects,
      folders: validFolders,
      preferences: parsed.preferences,
    };

    return {
      ok: true,
      preview: {
        exportedAt: payload.exportedAt,
        teacherName: payload.teacher.displayName,
        projectsCount: validProjects.length,
        foldersCount: validFolders.length,
        hasPreferences: Boolean(
          payload.preferences?.appearance ||
            payload.preferences?.pdfWatermark ||
            payload.preferences?.printBranding
        ),
        payload,
      },
    };
  } catch {
    return {
      ok: false,
      error: isRtl
        ? 'تعذّرت قراءة الملف. تأكد أنه ملف نسخة احتياطية بصيغة JSON سليمة.'
        : 'Could not read file. Make sure it is a valid JSON backup file.',
    };
  }
}

export async function restoreTeacherLibraryBackup(params: {
  payload: TeacherLibraryBackupPayload;
  uid: string;
  isDemoMode: boolean;
  emailVerified: boolean;
  existingProjects: LessonProject[];
  mode: 'missing_only' | 'merge_update';
  includePreferences: boolean;
  lang?: AppLanguage;
  onAppearanceRestored?: (next: AppearanceSettings) => void;
}): Promise<RestoreLibraryResult> {
  const { payload, uid, isDemoMode, emailVerified, existingProjects, mode, includePreferences } =
    params;

  const canWriteCloud = !isDemoMode && emailVerified && Boolean(uid) && uid !== 'demo';

  // 1. Restore missing folders and map old folder IDs to current IDs
  const folderIdMap = new Map<string, string>();
  let restoredFolders = 0;

  let currentFolders: LessonFolder[] = [];
  try {
    currentFolders = await fetchTeacherFolders(uid, isDemoMode, params.lang || 'ar');
  } catch {
    currentFolders = [];
  }

  for (const folder of payload.folders) {
    const existingByName = currentFolders.find(
      (f) => f.name.trim().toLowerCase() === folder.name.trim().toLowerCase()
    );
    if (existingByName) {
      folderIdMap.set(folder.id, existingByName.id);
      continue;
    }
    try {
      const created = await createTeacherFolder(
        uid,
        {
          name: folder.name,
          color: folder.color || 'navy',
          description: folder.description,
        },
        isDemoMode || !canWriteCloud
      );
      folderIdMap.set(folder.id, created.id);
      currentFolders.push(created);
      restoredFolders += 1;
    } catch {
      // Continue restoring remaining folders
    }
  }

  // 2. Restore / merge projects
  const existingById = new Map(existingProjects.map((p) => [p.id, p]));
  const mergedMap = new Map(existingProjects.map((p) => [p.id, p]));

  let restoredProjects = 0;
  let updatedProjects = 0;
  let skippedProjects = 0;

  for (const rawProj of payload.projects) {
    const mappedFolderId =
      rawProj.folderId && folderIdMap.has(rawProj.folderId)
        ? folderIdMap.get(rawProj.folderId)
        : rawProj.folderId;

    const existing = existingById.get(rawProj.id);

    if (existing && mode === 'missing_only') {
      skippedProjects += 1;
      continue;
    }

    const nowIso = new Date().toISOString();
    const isSameOwner = !rawProj.ownerId || rawProj.ownerId === uid || existing?.ownerId === uid;
    const targetId = existing && isSameOwner ? existing.id : isSameOwner && rawProj.id ? rawProj.id : generateProjectId();

    const sanitizedProject: LessonProject = {
      ...rawProj,
      id: targetId,
      ownerId: uid || 'demo',
      folderId: mappedFolderId,
      shareToken: undefined,
      collaborationEnabled: false,
      collaboratorUids: [],
      updatedAt: nowIso,
    };

    if (canWriteCloud) {
      try {
        if (existing && targetId === existing.id) {
          await updateProjectInCloud(sanitizedProject, 'Backup restore');
          updatedProjects += 1;
        } else {
          await createProjectInCloud(sanitizedProject);
          restoredProjects += 1;
        }
      } catch {
        // Still keep in local cache so teacher never loses restored data
        if (existing && targetId === existing.id) {
          updatedProjects += 1;
        } else {
          restoredProjects += 1;
        }
      }
    } else if (existing && targetId === existing.id) {
      updatedProjects += 1;
    } else {
      restoredProjects += 1;
    }

    mergedMap.set(sanitizedProject.id, sanitizedProject);
  }

  const mergedProjects = Array.from(mergedMap.values()).sort(
    (a, b) => extractTimeMs(b.updatedAt) - extractTimeMs(a.updatedAt)
  );

  saveProjectsOfflineCache(uid || 'demo', mergedProjects);

  // 3. Restore preferences if requested
  let restoredPreferences = false;
  if (includePreferences && payload.preferences) {
    if (payload.preferences.appearance && params.onAppearanceRestored) {
      params.onAppearanceRestored(normalizeAppearanceSettings(payload.preferences.appearance));
      restoredPreferences = true;
    }
    if (payload.preferences.pdfWatermark) {
      savePdfWatermarkConfig(payload.preferences.pdfWatermark);
      restoredPreferences = true;
    }
    if (payload.preferences.printBranding) {
      saveLessonPrintBranding(normalizeLessonPrintBranding(payload.preferences.printBranding));
      restoredPreferences = true;
    }
    if (payload.preferences.annualPlannerState && typeof window !== 'undefined') {
      try {
        for (const [k, v] of Object.entries(payload.preferences.annualPlannerState)) {
          if (
            (k.startsWith('smart_teacher_annual_planner') ||
              k.startsWith('smart_teacher_schedule')) &&
            typeof v === 'string' &&
            v.length <= 200_000
          ) {
            window.localStorage.setItem(k, v);
            restoredPreferences = true;
          }
        }
      } catch {
        // Ignore storage quota issues
      }
    }
  }

  return {
    restoredProjects,
    updatedProjects,
    skippedProjects,
    restoredFolders,
    restoredPreferences,
    mergedProjects,
  };
}
