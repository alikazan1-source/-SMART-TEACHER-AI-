import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  ChevronDown,
  Circle,
  Clock,
  Gamepad2,
  QrCode,
  RefreshCw,
  Search,
  Trophy,
  Users,
} from 'lucide-react';
import type { AppLanguage, LessonProject, SharedSubmission } from '../types/lesson';
import {
  CLASS_SIZE_PRESETS,
  clampClassSize,
  computeStudentTaskProgress,
  loadSavedClassSize,
  MAX_TARGET_CLASS_SIZE,
  MIN_TARGET_CLASS_SIZE,
  saveClassSize,
  type StudentTaskType,
} from '../utils/studentTaskProgressHelper';

type RosterFilter = 'all' | 'complete' | 'in_progress' | 'competition' | 'game';

interface WorkspaceStudentProgressWidgetProps {
  project: LessonProject;
  submissions: SharedSubmission[];
  lang: AppLanguage;
  isLiveConnected: boolean;
  loading: boolean;
  isDemoMode: boolean;
  isOnline: boolean;
  isCollaborator?: boolean;
  onOpenStudentQr: () => void;
  onOpenResultsHub: () => void;
  onOpenTaskStudio: (taskType: StudentTaskType) => void;
  onRefresh: () => void;
}

function getProgressTone(percent: number) {
  if (percent >= 75) {
    return {
      barClass: 'bg-emerald-600 dark:bg-emerald-500',
      textClass: 'text-emerald-700 dark:text-emerald-400',
      labelAr: percent >= 100 ? 'اكتمل إنجاز الصف' : 'تفاعل صفي ممتاز',
      labelEn: percent >= 100 ? 'Class target reached' : 'Strong class momentum',
    };
  }
  if (percent >= 40) {
    return {
      barClass: 'bg-[#0B1F3A] dark:bg-[#C6A253]',
      textClass: 'text-[#0B1F3A] dark:text-[#E5C87B]',
      labelAr: 'الإنجاز قيد التقدّم',
      labelEn: 'Progress underway',
    };
  }
  if (percent > 0) {
    return {
      barClass: 'bg-amber-500 dark:bg-amber-400',
      textClass: 'text-amber-700 dark:text-amber-400',
      labelAr: 'بدأت استجابات الطلاب',
      labelEn: 'Responses coming in',
    };
  }
  return {
    barClass: 'bg-slate-300 dark:bg-slate-700',
    textClass: 'text-slate-600 dark:text-slate-400',
    labelAr: 'بانتظار استجابات الطلاب',
    labelEn: 'Waiting for student responses',
  };
}

function formatDurationCompact(sec: number, isRtl: boolean): string {
  const safe = Math.max(0, Math.round(sec));
  if (safe < 60) return isRtl ? `${safe} ث` : `${safe}s`;
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return isRtl ? `${m}د ${s}ث` : `${m}m ${s}s`;
}

function formatRelativeTime(tsMs: number, isRtl: boolean): string {
  if (!tsMs) return '';
  const diffSec = Math.max(0, Math.round((Date.now() - tsMs) / 1000));
  if (diffSec < 60) return isRtl ? 'الآن' : 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return isRtl ? `منذ ${diffMin} د` : `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return isRtl ? `منذ ${diffHr} س` : `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return isRtl ? `منذ ${diffDays} ي` : `${diffDays}d ago`;
}

/**
 * Interactive real-time student task completion widget embedded inside the Lesson Workspace header.
 * Subscribes live to student competition & game submissions and lets the teacher set target class size,
 * inspect per-task completion bars, and filter the real-time student roster.
 */
export const WorkspaceStudentProgressWidget: React.FC<WorkspaceStudentProgressWidgetProps> = ({
  project,
  submissions,
  lang,
  isLiveConnected,
  loading,
  isDemoMode,
  isOnline,
  isCollaborator = false,
  onOpenStudentQr,
  onOpenResultsHub,
  onOpenTaskStudio,
  onRefresh,
}) => {
  const isRtl = lang === 'ar';
  const [expanded, setExpanded] = useState(false);
  const [rosterFilter, setRosterFilter] = useState<RosterFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [targetClassSize, setTargetClassSize] = useState<number>(() =>
    loadSavedClassSize(project.id)
  );
  const [customSizeDraft, setCustomSizeDraft] = useState<string>(() =>
    String(loadSavedClassSize(project.id))
  );
  const [recentlyArrivedKeys, setRecentlyArrivedKeys] = useState<Set<string>>(new Set());
  const prevSubmissionIdsRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef(false);

  // Sync saved class size when switching projects
  useEffect(() => {
    const saved = loadSavedClassSize(project.id);
    setTargetClassSize(saved);
    setCustomSizeDraft(String(saved));
    prevSubmissionIdsRef.current = new Set();
    initializedRef.current = false;
    setRecentlyArrivedKeys(new Set());
  }, [project.id]);

  // Highlight newly arriving real-time submissions briefly for visual feedback
  useEffect(() => {
    const currentIds = new Set(submissions.map((s) => s.id));
    if (!initializedRef.current) {
      prevSubmissionIdsRef.current = currentIds;
      initializedRef.current = true;
      return;
    }

    const newlyAddedNames = new Set<string>();
    for (const sub of submissions) {
      if (!prevSubmissionIdsRef.current.has(sub.id)) {
        const key = (sub.studentName || '').trim().toLowerCase().replace(/\s+/g, ' ');
        if (key) newlyAddedNames.add(key);
      }
    }
    prevSubmissionIdsRef.current = currentIds;

    if (newlyAddedNames.size > 0) {
      setRecentlyArrivedKeys(newlyAddedNames);
      const timer = window.setTimeout(() => {
        setRecentlyArrivedKeys(new Set());
      }, 4500);
      return () => window.clearTimeout(timer);
    }
  }, [submissions]);

  const progress = useMemo(
    () => computeStudentTaskProgress(project, submissions, targetClassSize, lang),
    [project, submissions, targetClassSize, lang]
  );

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return progress.students.filter((s) => {
      if (rosterFilter === 'complete' && s.status !== 'complete') return false;
      if (rosterFilter === 'in_progress' && s.status !== 'in_progress') return false;
      if (rosterFilter === 'competition' && !s.completedCompetition) return false;
      if (rosterFilter === 'game' && !s.completedGame) return false;
      if (q && !s.studentName.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [progress.students, rosterFilter, searchQuery]);

  const isShared = Boolean(project.isShared && project.shareToken);
  const tone = getProgressTone(progress.overallCompletionPercent);

  const handleUpdateClassSize = (nextSize: number) => {
    const saved = saveClassSize(project.id, nextSize);
    setTargetClassSize(saved);
    setCustomSizeDraft(String(saved));
  };

  return (
    <div
      className="pt-3.5 border-t border-slate-100 dark:border-slate-800 space-y-2.5"
      aria-label={isRtl ? 'مؤشر إنجاز الطلاب المباشر' : 'Real-time student task completion progress'}
    >
      {/* Compact Always-Visible Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
            <Users className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span>{isRtl ? 'إنجاز الطلاب المباشر' : 'Live Student Completion'}</span>
          </span>

          {isShared && isLiveConnected && !isDemoMode && isOnline ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
              <span className="relative flex h-2 w-2" aria-hidden="true">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-600 dark:bg-emerald-400" />
              </span>
              <span>{isRtl ? 'مباشر' : 'Live'}</span>
            </span>
          ) : (
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              ·{' '}
              {!isShared
                ? isRtl
                  ? 'المشاركة غير مفعّلة بعد'
                  : 'Sharing not enabled yet'
                : isDemoMode
                ? isRtl
                  ? 'الوضع التجريبي'
                  : 'Demo mode'
                : !isOnline
                ? isRtl
                  ? 'دون اتصال'
                  : 'Offline'
                : isCollaborator
                ? isRtl
                  ? 'متاح لمالك الدرس'
                  : 'Owner tracking view'
                : isRtl
                ? tone.labelAr
                : tone.labelEn}
            </span>
          )}

          {isShared && progress.uniqueStudentsCount > 0 && (
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 font-mono-num tabular-nums">
              · {isRtl ? `الدقّة ${progress.avgAccuracyPct}%` : `${progress.avgAccuracyPct}% avg`}
            </span>
          )}
        </div>

        {/* Right-side Live Counters & Controls */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 font-mono-num tabular-nums">
            {isRtl
              ? `${progress.uniqueStudentsCount} / ${progress.targetClassSize} طالبًا`
              : `${progress.uniqueStudentsCount}/${progress.targetClassSize} students`}
          </span>

          <span
            className={`text-sm sm:text-base font-extrabold font-mono-num tabular-nums ${tone.textClass}`}
          >
            {progress.overallCompletionPercent}%
          </span>

          {!isShared && !isDemoMode && (
            <button
              type="button"
              onClick={onOpenStudentQr}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-[11px] font-bold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <QrCode className="w-3 h-3 shrink-0" />
              <span>{isRtl ? 'تفعيل QR للطلاب' : 'Share QR'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-800 text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200 hover:border-[#C6A253] transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>
              {expanded
                ? isRtl
                  ? 'إخفاء المتابعة'
                  : 'Hide Tracker'
                : isRtl
                ? 'متابعة الطلاب'
                : 'Track Tasks'}
            </span>
            <ChevronDown
              className={`w-3 h-3 transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`}
            />
          </button>
        </div>
      </div>

      {/* Continuous Animated Overall Progress Bar + Per-Task Interactive Segments */}
      <div className="space-y-1.5">
        <div
          role="progressbar"
          aria-valuenow={progress.overallCompletionPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={
            isRtl
              ? `نسبة إنجاز مهام الطلاب ${progress.overallCompletionPercent} بالمئة`
              : `Real-time student task completion ${progress.overallCompletionPercent} percent`
          }
          className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
        >
          <div
            className={`h-full rounded-full transition-all duration-500 ease-out ${tone.barClass}`}
            style={{ width: `${progress.overallCompletionPercent}%` }}
          />
        </div>

        {/* Clickable Task Sub-Bars (Competition & Educational Game) */}
        {progress.availableTasks.length > 0 && (
          <div
            className="grid gap-1.5"
            style={{
              gridTemplateColumns: `repeat(${progress.availableTasks.length}, minmax(0, 1fr))`,
            }}
          >
            {progress.availableTasks.map((task) => {
              const isSelectedFilter = expanded && rosterFilter === task.type;
              return (
                <button
                  key={task.type}
                  type="button"
                  onClick={() => {
                    setExpanded(true);
                    setRosterFilter((prev) => (prev === task.type ? 'all' : task.type));
                  }}
                  title={
                    isRtl
                      ? `${task.labelAr}: ${task.completedStudentsCount} من ${progress.targetClassSize} (${task.completionPercent}%)`
                      : `${task.labelEn}: ${task.completedStudentsCount}/${progress.targetClassSize} (${task.completionPercent}%)`
                  }
                  className={`group flex items-center gap-2 px-2 py-1 rounded-md border text-start transition-colors cursor-pointer ${
                    isSelectedFilter
                      ? 'border-[#0B1F3A] dark:border-[#C6A253] bg-[#F7F9FC] dark:bg-slate-800'
                      : 'border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900/50 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  {task.type === 'competition' ? (
                    <Trophy className="w-3 h-3 text-[#A58032] dark:text-[#E5C87B] shrink-0" />
                  ) : (
                    <Gamepad2 className="w-3 h-3 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  )}
                  <span className="text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200 truncate">
                    {isRtl ? task.labelAr : task.labelEn}
                  </span>
                  <div className="flex-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden min-w-[36px]">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        task.type === 'competition'
                          ? 'bg-[#C6A253]'
                          : 'bg-emerald-600 dark:bg-emerald-500'
                      }`}
                      style={{ width: `${task.completionPercent}%` }}
                    />
                  </div>
                  <span className="text-[11px] font-extrabold font-mono-num tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                    {task.completedStudentsCount}/{progress.targetClassSize}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Expandable Interactive Live Tracker Drawer */}
      {expanded && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-950/70 p-3.5 space-y-3.5">
          {/* Top Summary + Target Class Size Control */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200/80 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
              <div>
                <span className="text-slate-500 dark:text-slate-400">
                  {isRtl ? 'أتمّوا جميع المهام: ' : 'All tasks done: '}
                </span>
                <strong className="font-mono-num tabular-nums text-emerald-700 dark:text-emerald-400">
                  {progress.fullyCompletedStudentsCount}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">
                  {isRtl ? 'قيد الإنجاز: ' : 'In progress: '}
                </span>
                <strong className="font-mono-num tabular-nums text-amber-700 dark:text-amber-400">
                  {progress.inProgressStudentsCount}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">
                  {isRtl ? 'إجمالي التسليمات: ' : 'Submissions: '}
                </span>
                <strong className="font-mono-num tabular-nums text-[#0B1F3A] dark:text-slate-100">
                  {progress.totalSubmissions}
                </strong>
              </div>
            </div>

            {/* Interactive Class Size Selector */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                {isRtl ? 'عدد طلاب الصف:' : 'Class size:'}
              </span>
              <div className="flex items-center gap-1">
                {CLASS_SIZE_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handleUpdateClassSize(preset)}
                    className={`px-2 py-1 rounded-md text-[11px] font-bold font-mono-num tabular-nums border transition-colors cursor-pointer ${
                      targetClassSize === preset
                        ? 'bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-[#0B1F3A] border-[#0B1F3A] dark:border-[#C6A253]'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#C6A253]'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
                <input
                  type="number"
                  min={MIN_TARGET_CLASS_SIZE}
                  max={MAX_TARGET_CLASS_SIZE}
                  value={customSizeDraft}
                  aria-label={isRtl ? 'تحديد عدد طلاب الصف' : 'Set target class size'}
                  onChange={(e) => setCustomSizeDraft(e.target.value)}
                  onBlur={() => handleUpdateClassSize(clampClassSize(customSizeDraft))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleUpdateClassSize(clampClassSize(customSizeDraft));
                    }
                  }}
                  className="w-14 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold font-mono-num tabular-nums text-center text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#C6A253]"
                />
              </div>
            </div>
          </div>

          {/* Filter Tabs + Search + Quick Studio Jumps */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  {
                    id: 'all',
                    labelAr: `الكل (${progress.uniqueStudentsCount})`,
                    labelEn: `All (${progress.uniqueStudentsCount})`,
                  },
                  {
                    id: 'complete',
                    labelAr: `مكتمل (${progress.fullyCompletedStudentsCount})`,
                    labelEn: `Complete (${progress.fullyCompletedStudentsCount})`,
                  },
                  {
                    id: 'in_progress',
                    labelAr: `جزئي (${progress.inProgressStudentsCount})`,
                    labelEn: `Partial (${progress.inProgressStudentsCount})`,
                  },
                  ...(progress.allTasks[0]?.available
                    ? [
                        {
                          id: 'competition' as const,
                          labelAr: `المسابقة (${progress.allTasks[0].completedStudentsCount})`,
                          labelEn: `Competition (${progress.allTasks[0].completedStudentsCount})`,
                        },
                      ]
                    : []),
                  ...(progress.allTasks[1]?.available
                    ? [
                        {
                          id: 'game' as const,
                          labelAr: `اللعبة (${progress.allTasks[1].completedStudentsCount})`,
                          labelEn: `Game (${progress.allTasks[1].completedStudentsCount})`,
                        },
                      ]
                    : []),
                ] as { id: RosterFilter; labelAr: string; labelEn: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRosterFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap font-mono-num ${
                    rosterFilter === tab.id
                      ? 'bg-[#0B1F3A] dark:bg-slate-100 text-white dark:text-[#0B1F3A]'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-[#C6A253]'
                  }`}
                >
                  {isRtl ? tab.labelAr : tab.labelEn}
                </button>
              ))}
            </div>

            {progress.students.length > 4 && (
              <div className="relative min-w-[160px] flex-1 sm:flex-initial">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={isRtl ? 'ابحث باسم الطالب...' : 'Filter student name...'}
                  className="w-full ps-8 pe-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-[#0B1F3A] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#C6A253]"
                />
              </div>
            )}
          </div>

          {/* Live Student Roster List or Actionable Empty State */}
          {!isShared ? (
            <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
                  {isRtl
                    ? 'فعّل رابط المشاركة ورمز QR لبدء التتبع المباشر للطلاب'
                    : 'Enable the Student Share Link & QR to start live task tracking'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isRtl
                    ? 'بمجرد أن ينجز أي طالب المسابقة الإلكترونية أو اللعبة التعليمية، ستظهر نتيجته ونسبة التقدّم هنا لحظيًا.'
                    : 'As soon as students finish the competition or educational game, their completion and accuracy stream here in real time.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenStudentQr}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#14532D] hover:bg-emerald-800 text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>{isRtl ? 'عرض رمز QR للطلاب' : 'Open Student QR'}</span>
              </button>
            </div>
          ) : filteredStudents.length === 0 ? (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 text-center space-y-1.5">
              <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-200">
                {progress.students.length === 0
                  ? isRtl
                    ? 'بانتظار أول تسليم من الطلاب عبر رابط الدرس المشترك...'
                    : 'Waiting for the first student submission via the shared lesson link...'
                  : isRtl
                  ? 'لا يوجد طلاب مطابقون للفلتر المحدّد حاليًا.'
                  : 'No students match the selected filter.'}
              </p>
              {progress.availableTasks.length === 0 && (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onOpenTaskStudio('competition')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200 hover:border-[#C6A253]"
                  >
                    <Trophy className="w-3 h-3 text-[#A58032]" />
                    <span>{isRtl ? 'إعداد المسابقة الإلكترونية' : 'Set Up Competition'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenTaskStudio('game')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200 hover:border-[#C6A253]"
                  >
                    <Gamepad2 className="w-3 h-3 text-emerald-600" />
                    <span>{isRtl ? 'إعداد اللعبة التعليمية' : 'Set Up Educational Game'}</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              {filteredStudents.map((student) => {
                const isNew = recentlyArrivedKeys.has(student.key);
                const accColor =
                  student.bestAccuracyPct >= 80
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : student.bestAccuracyPct >= 55
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-rose-700 dark:text-rose-400';

                return (
                  <div
                    key={student.key}
                    className={`px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs transition-colors ${
                      isNew
                        ? 'bg-emerald-50/90 dark:bg-emerald-950/40'
                        : 'hover:bg-[#F7F9FC] dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      {student.status === 'complete' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      ) : (
                        <Circle className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 shrink-0" />
                      )}
                      <span className="font-bold text-[#0B1F3A] dark:text-slate-100 truncate">
                        {student.studentName}
                      </span>
                      {student.lastSubmittedAtMs > 0 && (
                        <span className="text-[10px] text-slate-400 dark:text-slate-500 whitespace-nowrap">
                          {formatRelativeTime(student.lastSubmittedAtMs, isRtl)}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3 shrink-0 font-mono-num tabular-nums">
                      {/* Per-Task Completion Indicators */}
                      <div className="flex items-center gap-1.5 text-[11px]">
                        {progress.allTasks[0]?.available && (
                          <span
                            className={`inline-flex items-center gap-0.5 font-semibold ${
                              student.completedCompetition
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-300 dark:text-slate-600'
                            }`}
                            title={isRtl ? 'المسابقة الإلكترونية' : 'Electronic Competition'}
                          >
                            <Trophy className="w-3 h-3" />
                            <span>{student.completedCompetition ? '✓' : '—'}</span>
                          </span>
                        )}
                        {progress.allTasks[1]?.available && (
                          <span
                            className={`inline-flex items-center gap-0.5 font-semibold ${
                              student.completedGame
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-300 dark:text-slate-600'
                            }`}
                            title={isRtl ? 'اللعبة التعليمية' : 'Educational Game'}
                          >
                            <Gamepad2 className="w-3 h-3" />
                            <span>{student.completedGame ? '✓' : '—'}</span>
                          </span>
                        )}
                      </div>

                      <span className={`font-extrabold ${accColor}`}>
                        {student.bestAccuracyPct}%
                      </span>

                      <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:inline-flex items-center gap-0.5">
                        <Clock className="w-3 h-3" />
                        {formatDurationCompact(student.lastElapsedSeconds, isRtl)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Footer Quick Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onOpenStudentQr}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200 hover:border-[#C6A253] transition-colors cursor-pointer whitespace-nowrap"
              >
                <QrCode className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                <span>{isRtl ? 'رمز QR ورابط الطلاب' : 'Student QR & Link'}</span>
              </button>

              <button
                type="button"
                onClick={onOpenResultsHub}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200 hover:border-[#C6A253] transition-colors cursor-pointer whitespace-nowrap"
              >
                <BarChart3 className="w-3.5 h-3.5 text-[#A58032] dark:text-[#E5C87B]" />
                <span>{isRtl ? 'التحليلات والتقارير الكاملة' : 'Full Results & Analytics'}</span>
              </button>
            </div>

            {isShared && !isDemoMode && isOnline && !isCollaborator && (
              <button
                type="button"
                disabled={loading}
                onClick={onRefresh}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                <span>{isRtl ? 'تحديث' : 'Refresh'}</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
