import type { AppLanguage, LessonProject, SharedSubmission } from '../types/lesson';

export type StudentTaskType = 'competition' | 'game';

export interface LessonStudentTaskSpec {
  type: StudentTaskType;
  labelAr: string;
  labelEn: string;
  available: boolean;
  totalItems: number;
  completedStudentsCount: number;
  completionPercent: number;
  avgAccuracyPct: number;
}

export interface StudentCompletionRow {
  key: string;
  studentName: string;
  completedCompetition: boolean;
  completedGame: boolean;
  completedTasksCount: number;
  totalAvailableTasks: number;
  completionPercent: number;
  status: 'complete' | 'in_progress';
  bestAccuracyPct: number;
  avgAccuracyPct: number;
  bestScore: number;
  submissionsCount: number;
  lastElapsedSeconds: number;
  lastSubmittedAtMs: number;
  missedCount: number;
}

export interface StudentTaskProgressSummary {
  targetClassSize: number;
  availableTasks: LessonStudentTaskSpec[];
  allTasks: LessonStudentTaskSpec[];
  totalSubmissions: number;
  uniqueStudentsCount: number;
  fullyCompletedStudentsCount: number;
  inProgressStudentsCount: number;
  participationPercent: number;
  overallCompletionPercent: number;
  avgAccuracyPct: number;
  students: StudentCompletionRow[];
  latestSubmissionAtMs: number;
}

export const DEFAULT_TARGET_CLASS_SIZE = 25;
export const MIN_TARGET_CLASS_SIZE = 1;
export const MAX_TARGET_CLASS_SIZE = 200;
export const CLASS_SIZE_PRESETS = [15, 20, 25, 30, 35] as const;

const STORAGE_PREFIX = 'smart_teacher_class_size_v1_';

export function clampClassSize(raw: number | string | undefined | null): number {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n) || n < MIN_TARGET_CLASS_SIZE) return DEFAULT_TARGET_CLASS_SIZE;
  return Math.min(MAX_TARGET_CLASS_SIZE, Math.max(MIN_TARGET_CLASS_SIZE, n));
}

export function loadSavedClassSize(projectId: string): number {
  if (!projectId || typeof localStorage === 'undefined') return DEFAULT_TARGET_CLASS_SIZE;
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${projectId}`);
    if (!raw) return DEFAULT_TARGET_CLASS_SIZE;
    return clampClassSize(raw);
  } catch {
    return DEFAULT_TARGET_CLASS_SIZE;
  }
}

export function saveClassSize(projectId: string, size: number): number {
  const safe = clampClassSize(size);
  if (projectId && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(`${STORAGE_PREFIX}${projectId}`, String(safe));
    } catch {
      // Ignore restricted storage environments
    }
  }
  return safe;
}

export function extractSubmissionMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'number' && Number.isFinite(ts)) return ts;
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
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

function normalizeStudentKey(name: string): string {
  return (name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function countGameItems(project: LessonProject): number {
  const game = project.educationalGame;
  if (!game) return 0;
  return (
    (game.memoryPairs?.length || 0) +
    (game.sortItems?.length || 0) +
    (game.pathStations?.length || 0) +
    (game.wordPuzzles?.length || 0) +
    (game.millionaireQuestions?.length || 0)
  );
}

/**
 * Computes real-time student task completion progress for a lesson workspace
 * from live Firestore `SharedSubmission` records and the teacher's target class size.
 */
export function computeStudentTaskProgress(
  project: LessonProject,
  submissions: SharedSubmission[],
  targetClassSize: number,
  _lang: AppLanguage = 'ar'
): StudentTaskProgressSummary {
  const safeClassSize = clampClassSize(targetClassSize);
  const compCount = project.electronicCompetition?.questions?.length || 0;
  const gameCount = countGameItems(project);

  const hasCompetitionSub = submissions.some((s) => s.activityType === 'competition');
  const hasGameSub = submissions.some((s) => s.activityType === 'game');

  const competitionAvailable = compCount > 0 || hasCompetitionSub;
  const gameAvailable = gameCount > 0 || hasGameSub;

  const studentMap = new Map<
    string,
    {
      displayName: string;
      completedCompetition: boolean;
      completedGame: boolean;
      accuracySum: number;
      accuracyCount: number;
      bestAccuracyPct: number;
      bestScore: number;
      submissionsCount: number;
      lastElapsedSeconds: number;
      lastSubmittedAtMs: number;
      missedCount: number;
    }
  >();

  const compStudentKeys = new Set<string>();
  const gameStudentKeys = new Set<string>();
  let compAccSum = 0;
  let compAccCount = 0;
  let gameAccSum = 0;
  let gameAccCount = 0;
  let totalAccSum = 0;
  let latestSubmissionAtMs = 0;

  for (const sub of submissions) {
    const rawName = (sub.studentName || '').trim() || 'طالب';
    const key = normalizeStudentKey(rawName) || `student_${sub.id}`;
    const acc = Math.max(0, Math.min(100, Math.round(Number(sub.accuracyPct) || 0)));
    const score = Math.max(0, Math.round(Number(sub.score) || 0));
    const elapsed = Math.max(0, Math.round(Number(sub.elapsedSeconds) || 0));
    const tsMs = extractSubmissionMillis(sub.createdAt);
    const missed = Array.isArray(sub.missedItems) ? sub.missedItems.length : 0;

    totalAccSum += acc;
    if (tsMs > latestSubmissionAtMs) latestSubmissionAtMs = tsMs;

    if (sub.activityType === 'competition') {
      compStudentKeys.add(key);
      compAccSum += acc;
      compAccCount += 1;
    } else if (sub.activityType === 'game') {
      gameStudentKeys.add(key);
      gameAccSum += acc;
      gameAccCount += 1;
    }

    const existing = studentMap.get(key);
    if (!existing) {
      studentMap.set(key, {
        displayName: rawName,
        completedCompetition: sub.activityType === 'competition',
        completedGame: sub.activityType === 'game',
        accuracySum: acc,
        accuracyCount: 1,
        bestAccuracyPct: acc,
        bestScore: score,
        submissionsCount: 1,
        lastElapsedSeconds: elapsed,
        lastSubmittedAtMs: tsMs,
        missedCount: missed,
      });
    } else {
      if (sub.activityType === 'competition') existing.completedCompetition = true;
      if (sub.activityType === 'game') existing.completedGame = true;
      existing.accuracySum += acc;
      existing.accuracyCount += 1;
      existing.bestAccuracyPct = Math.max(existing.bestAccuracyPct, acc);
      existing.bestScore = Math.max(existing.bestScore, score);
      existing.submissionsCount += 1;
      existing.missedCount += missed;
      if (tsMs >= existing.lastSubmittedAtMs) {
        existing.lastSubmittedAtMs = tsMs;
        existing.lastElapsedSeconds = elapsed;
      }
    }
  }

  const allTasks: LessonStudentTaskSpec[] = [
    {
      type: 'competition',
      labelAr: 'المسابقة الإلكترونية',
      labelEn: 'Electronic Competition',
      available: competitionAvailable,
      totalItems: compCount,
      completedStudentsCount: compStudentKeys.size,
      completionPercent: Math.min(100, Math.round((compStudentKeys.size / safeClassSize) * 100)),
      avgAccuracyPct: compAccCount > 0 ? Math.round(compAccSum / compAccCount) : 0,
    },
    {
      type: 'game',
      labelAr: 'اللعبة التعليمية',
      labelEn: 'Educational Game',
      available: gameAvailable,
      totalItems: gameCount,
      completedStudentsCount: gameStudentKeys.size,
      completionPercent: Math.min(100, Math.round((gameStudentKeys.size / safeClassSize) * 100)),
      avgAccuracyPct: gameAccCount > 0 ? Math.round(gameAccSum / gameAccCount) : 0,
    },
  ];

  const availableTasks = allTasks.filter((t) => t.available);
  const activeTasksCount = Math.max(1, availableTasks.length);

  const students: StudentCompletionRow[] = Array.from(studentMap.entries())
    .map(([key, item]) => {
      let completedTasksCount = 0;
      if (competitionAvailable && item.completedCompetition) completedTasksCount += 1;
      if (gameAvailable && item.completedGame) completedTasksCount += 1;
      // Fallback when lesson has neither configured yet but received a submission
      if (!competitionAvailable && !gameAvailable && item.submissionsCount > 0) {
        completedTasksCount = 1;
      }
      const completionPercent = Math.min(
        100,
        Math.round((completedTasksCount / activeTasksCount) * 100)
      );
      return {
        key,
        studentName: item.displayName,
        completedCompetition: item.completedCompetition,
        completedGame: item.completedGame,
        completedTasksCount,
        totalAvailableTasks: activeTasksCount,
        completionPercent,
        status: completedTasksCount >= activeTasksCount ? ('complete' as const) : ('in_progress' as const),
        bestAccuracyPct: item.bestAccuracyPct,
        avgAccuracyPct: Math.round(item.accuracySum / Math.max(1, item.accuracyCount)),
        bestScore: item.bestScore,
        submissionsCount: item.submissionsCount,
        lastElapsedSeconds: item.lastElapsedSeconds,
        lastSubmittedAtMs: item.lastSubmittedAtMs,
        missedCount: item.missedCount,
      };
    })
    .sort((a, b) => {
      if (b.lastSubmittedAtMs !== a.lastSubmittedAtMs) {
        return b.lastSubmittedAtMs - a.lastSubmittedAtMs;
      }
      return b.bestAccuracyPct - a.bestAccuracyPct;
    });

  const uniqueStudentsCount = students.length;
  const fullyCompletedStudentsCount = students.filter((s) => s.status === 'complete').length;
  const inProgressStudentsCount = Math.max(0, uniqueStudentsCount - fullyCompletedStudentsCount);

  const totalCompletedSlots = students.reduce((sum, s) => sum + s.completedTasksCount, 0);
  const totalExpectedSlots = safeClassSize * activeTasksCount;

  const participationPercent = Math.min(
    100,
    Math.round((uniqueStudentsCount / safeClassSize) * 100)
  );
  const overallCompletionPercent = Math.min(
    100,
    Math.round((totalCompletedSlots / Math.max(1, totalExpectedSlots)) * 100)
  );
  const avgAccuracyPct =
    submissions.length > 0 ? Math.round(totalAccSum / submissions.length) : 0;

  return {
    targetClassSize: safeClassSize,
    availableTasks,
    allTasks,
    totalSubmissions: submissions.length,
    uniqueStudentsCount,
    fullyCompletedStudentsCount,
    inProgressStudentsCount,
    participationPercent,
    overallCompletionPercent,
    avgAccuracyPct,
    students,
    latestSubmissionAtMs,
  };
}
