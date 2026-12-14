import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellRing,
  BookOpen,
  Calendar as CalendarIcon,
  CalendarClock,
  CalendarRange,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  GripVertical,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { AppLanguage, LessonProject, LessonScheduleMeta } from '../types/lesson';
import {
  ACADEMIC_CALENDAR_MILESTONES,
  computeLessonCompletenessTasks,
  evaluateScheduleProximity,
} from '../services/taskReminderService';
import { SmartAnnualPlanner } from './SmartAnnualPlanner';

interface TeacherInteractiveCalendarProps {
  projects: LessonProject[];
  lang: AppLanguage;
  onScheduleLesson: (
    project: LessonProject,
    nextSchedule: LessonScheduleMeta | undefined
  ) => Promise<void>;
  onBatchScheduleLessons?: (
    updates: Array<{ project: LessonProject; nextSchedule: LessonScheduleMeta | undefined }>
  ) => Promise<void>;
  onOpenLessonPlan: (project: LessonProject) => void;
  initialTool?: 'calendar' | 'planner';
}

function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(d: Date, days: number): Date {
  const copy = new Date(d);
  copy.setDate(copy.getDate() + days);
  return copy;
}

function startOfWeekSunday(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  copy.setDate(copy.getDate() - copy.getDay());
  return copy;
}

const WEEKDAYS_AR = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const TeacherInteractiveCalendar: React.FC<TeacherInteractiveCalendarProps> = ({
  projects,
  lang,
  onScheduleLesson,
  onBatchScheduleLessons,
  onOpenLessonPlan,
  initialTool = 'calendar',
}) => {
  const isRtl = lang === 'ar';
  const [activeTool, setActiveTool] = useState<'calendar' | 'planner'>(initialTool);
  const [now, setNow] = useState<Date>(() => new Date());
  const [viewMode, setViewMode] = useState<'month' | 'week'>('month');
  const [cursorDate, setCursorDate] = useState<Date>(() => new Date());
  const [shelfFilter, setShelfFilter] = useState<'unscheduled' | 'all'>('all');
  const [shelfSearch, setShelfSearch] = useState('');

  // Drag-and-drop state
  const [draggingProjectId, setDraggingProjectId] = useState<string | null>(null);
  const [dragOverDate, setDragOverDate] = useState<string | null>(null);

  // Selected lesson quick-editor state
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [draftDate, setDraftDate] = useState('');
  const [draftTime, setDraftTime] = useState('08:00');
  const [draftClassName, setDraftClassName] = useState('');
  const [draftMilestone, setDraftMilestone] = useState(ACADEMIC_CALENDAR_MILESTONES[0].id);
  const [draftLeadMinutes, setDraftLeadMinutes] = useState(60);

  const [calendarNotice, setCalendarNotice] = useState('');
  const [browserAlertsEnabled, setBrowserAlertsEnabled] = useState(
    () => typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted'
  );

  // Refresh countdown clock every 60s for live Task Reminder proximity
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60000);
    return () => window.clearInterval(id);
  }, []);

  const todayKey = toDateKey(now);

  // Map YYYY-MM-DD -> scheduled LessonProjects sorted by time
  const lessonsByDate = useMemo(() => {
    const map = new Map<string, LessonProject[]>();
    projects.forEach((p) => {
      const dateStr = p.scheduledSession?.date;
      if (!dateStr) return;
      const list = map.get(dateStr) || [];
      list.push(p);
      map.set(dateStr, list);
    });
    map.forEach((list) => {
      list.sort((a, b) =>
        (a.scheduledSession?.time || '08:00').localeCompare(b.scheduledSession?.time || '08:00')
      );
    });
    return map;
  }, [projects]);

  // Task Reminder approaching class alerts synced with all scheduled lesson plans
  const approachingReminders = useMemo(() => {
    return projects
      .filter((p) => Boolean(p.scheduledSession?.date))
      .map((p) => {
        const { completionPercent, alerts, scheduleInfo } = computeLessonCompletenessTasks(
          p,
          lang,
          now
        );
        const incompleteCount = alerts.filter((a) => a.category !== 'schedule').length;
        return {
          project: p,
          completionPercent,
          incompleteCount,
          scheduleInfo,
        };
      })
      .filter(
        (item) =>
          item.scheduleInfo.status === 'imminent' ||
          item.scheduleInfo.status === 'today' ||
          item.scheduleInfo.status === 'tomorrow' ||
          item.scheduleInfo.status === 'overdue'
      )
      .sort(
        (a, b) =>
          (a.scheduleInfo.minutesUntil ?? 999999) - (b.scheduleInfo.minutesUntil ?? 999999)
      );
  }, [projects, lang, now]);

  // Draggable shelf lessons
  const shelfProjects = useMemo(() => {
    const q = shelfSearch.trim().toLowerCase();
    return projects.filter((p) => {
      if (shelfFilter === 'unscheduled' && p.scheduledSession?.date) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        (p.subject || '').toLowerCase().includes(q) ||
        (p.grade || '').toLowerCase().includes(q)
      );
    });
  }, [projects, shelfFilter, shelfSearch]);

  const unscheduledCount = useMemo(
    () => projects.filter((p) => !p.scheduledSession?.date).length,
    [projects]
  );

  // Calendar visible days
  const calendarCells = useMemo(() => {
    if (viewMode === 'week') {
      const start = startOfWeekSunday(cursorDate);
      return Array.from({ length: 7 }, (_, i) => {
        const date = addDays(start, i);
        return { date, dateKey: toDateKey(date), inCurrentMonth: true };
      });
    }
    const year = cursorDate.getFullYear();
    const month = cursorDate.getMonth();
    const firstOfMonth = new Date(year, month, 1);
    const gridStart = startOfWeekSunday(firstOfMonth);
    return Array.from({ length: 35 }, (_, i) => {
      const date = addDays(gridStart, i);
      return {
        date,
        dateKey: toDateKey(date),
        inCurrentMonth: date.getMonth() === month,
      };
    });
  }, [cursorDate, viewMode]);

  const monthHeading = useMemo(() => {
    if (viewMode === 'week') {
      const first = calendarCells[0]?.date;
      const last = calendarCells[calendarCells.length - 1]?.date;
      if (first && last) {
        const fmt = (d: Date) =>
          d.toLocaleDateString(isRtl ? 'ar-SA' : 'en-US', { month: 'short', day: 'numeric' });
        return `${fmt(first)} – ${fmt(last)} ${last.getFullYear()}`;
      }
    }
    return cursorDate.toLocaleDateString(isRtl ? 'ar-SA' : 'en-US', {
      month: 'long',
      year: 'numeric',
    });
  }, [cursorDate, viewMode, calendarCells, isRtl]);

  const editingProject = useMemo(
    () => projects.find((p) => p.id === editingProjectId) || null,
    [projects, editingProjectId]
  );

  const openEditorForProject = (proj: LessonProject, overrideDate?: string) => {
    setEditingProjectId(proj.id);
    setDraftDate(overrideDate || proj.scheduledSession?.date || todayKey);
    setDraftTime(proj.scheduledSession?.time || '08:00');
    setDraftClassName(proj.scheduledSession?.className || proj.grade || '');
    setDraftMilestone(
      proj.scheduledSession?.calendarMilestone || ACADEMIC_CALENDAR_MILESTONES[0].id
    );
    setDraftLeadMinutes(proj.scheduledSession?.reminderMinutesBefore || 60);
  };

  const handleDropOnDate = async (dateKey: string, e: React.DragEvent) => {
    e.preventDefault();
    setDragOverDate(null);
    const droppedId = e.dataTransfer.getData('text/plain') || draggingProjectId;
    setDraggingProjectId(null);
    if (!droppedId) return;

    const proj = projects.find((p) => p.id === droppedId);
    if (!proj) return;

    const nextSchedule: LessonScheduleMeta = {
      date: dateKey,
      time: proj.scheduledSession?.time || '08:00',
      className: proj.scheduledSession?.className || proj.grade || undefined,
      calendarMilestone:
        proj.scheduledSession?.calendarMilestone || ACADEMIC_CALENDAR_MILESTONES[0].id,
      reminderMinutesBefore: proj.scheduledSession?.reminderMinutesBefore || 60,
    };

    await onScheduleLesson(proj, nextSchedule);
    openEditorForProject({ ...proj, scheduledSession: nextSchedule }, dateKey);

    const proximity = evaluateScheduleProximity(nextSchedule, lang, new Date());
    setCalendarNotice(
      isRtl
        ? `تمت جدولة درس «${proj.title}» بتاريخ ${dateKey} (${proximity.humanLabel}) وربطه بمنبه المهام.`
        : `Scheduled “${proj.title}” on ${dateKey} (${proximity.humanLabel}) and synced with Task Reminder.`
    );
  };

  const handleSaveEditor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProject) return;
    if (!draftDate) {
      await onScheduleLesson(editingProject, undefined);
      setEditingProjectId(null);
      setCalendarNotice(
        isRtl ? 'تمت إزالة الدرس من التقويم التفاعلي.' : 'Removed lesson from calendar.'
      );
      return;
    }
    const nextSchedule: LessonScheduleMeta = {
      date: draftDate,
      time: draftTime || '08:00',
      className: draftClassName.trim().slice(0, 80) || undefined,
      calendarMilestone: draftMilestone,
      reminderMinutesBefore: draftLeadMinutes,
    };
    await onScheduleLesson(editingProject, nextSchedule);
    setEditingProjectId(null);
    setCalendarNotice(
      isRtl
        ? `تم تحديث موعد حصة «${editingProject.title}» ومزامنتها مع منبه المهام.`
        : `Updated schedule for “${editingProject.title}” and synced Task Reminder.`
    );
  };

  const handleRemoveFromCalendar = async () => {
    if (!editingProject) return;
    await onScheduleLesson(editingProject, undefined);
    setEditingProjectId(null);
    setCalendarNotice(
      isRtl ? 'تم إلغاء جدولة الحصة بنجاح.' : 'Lesson unscheduled successfully.'
    );
  };

  const handleEnableBrowserAlerts = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setCalendarNotice(
        isRtl
          ? 'تذكيرات منبه المهام نشطة داخل المنصة تلقائيًا.'
          : 'In-app Task Reminder alerts are active.'
      );
      return;
    }
    try {
      const perm =
        Notification.permission === 'granted'
          ? 'granted'
          : await Notification.requestPermission();
      if (perm === 'granted') {
        setBrowserAlertsEnabled(true);
        const first = approachingReminders[0];
        new Notification(
          isRtl ? 'منبه المهام – تقويم المعلم' : 'Task Reminder – Teacher Calendar',
          {
            body: first
              ? isRtl
                ? `حصة قريبة: ${first.project.title} (${first.scheduleInfo.humanLabel})`
                : `Upcoming class: ${first.project.title} (${first.scheduleInfo.humanLabel})`
              : isRtl
              ? 'تم تفعيل تنبيهات الحصص المجدولة في تقويم المعلم.'
              : 'Teacher calendar class reminders are now active.',
          }
        );
        setCalendarNotice(
          isRtl
            ? 'تم تفعيل تنبيهات المتصفح للحصص المجدولة بنجاح.'
            : 'Browser alerts enabled for scheduled classes.'
        );
      }
    } catch {
      setCalendarNotice(
        isRtl ? 'تذكيرات منبه المهام نشطة داخل التطبيق.' : 'In-app reminders remain active.'
      );
    }
  };

  const navigatePeriod = (dir: -1 | 1) => {
    setCursorDate((prev) => {
      if (viewMode === 'week') return addDays(prev, dir * 7);
      return new Date(prev.getFullYear(), prev.getMonth() + dir, 1);
    });
  };

  const weekdays = isRtl ? WEEKDAYS_AR : WEEKDAYS_EN;

  const handleApplyBatch = async (
    updates: Array<{ project: LessonProject; nextSchedule: LessonScheduleMeta | undefined }>
  ) => {
    if (onBatchScheduleLessons) {
      await onBatchScheduleLessons(updates);
      return;
    }
    for (const item of updates) {
      await onScheduleLesson(item.project, item.nextSchedule);
    }
  };

  return (
    <section
      dir={isRtl ? 'rtl' : 'ltr'}
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden transition-colors"
    >
      {/* Top Section Header */}
      <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[var(--brand-primary)] text-[var(--brand-accent)] flex items-center justify-center shrink-0">
            {activeTool === 'planner' ? (
              <CalendarRange className="w-5 h-5" />
            ) : (
              <CalendarIcon className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-[#0B1F3A] dark:text-white">
              {activeTool === 'planner'
                ? isRtl
                  ? 'المخطط السنوي الذكي'
                  : 'Smart Annual Planner'
                : isRtl
                ? 'تقويم المعلم التفاعلي'
                : 'Interactive Teacher Calendar'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {activeTool === 'planner'
                ? isRtl
                  ? 'وزّع دروسك المرفوعة تلقائيًا على تقويم الفصل الدراسي حسب عدد الحصص الأسبوعية لكل مادة.'
                  : 'Auto-distribute uploaded lessons across the semester calendar by weekly periods per subject.'
                : isRtl
                ? 'اسحب أي درس وأسقطه على التاريخ المطلوب لجدولته وتلقّي تنبيهات فورية عبر «منبه المهام».'
                : 'Drag and drop any lesson onto a calendar date to sync with Task Reminder alerts.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Primary Mode Switcher: Interactive Calendar vs Smart Annual Planner */}
          <div className="flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg border border-slate-200/80 dark:border-slate-700/80">
            <button
              type="button"
              onClick={() => setActiveTool('calendar')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                activeTool === 'calendar'
                  ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <CalendarIcon className="w-3.5 h-3.5" />
              <span>{isRtl ? 'التقويم التفاعلي' : 'Calendar'}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTool('planner')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                activeTool === 'planner'
                  ? 'bg-[#0B1F3A] dark:bg-[var(--brand-primary)] text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <CalendarRange className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
              <span>{isRtl ? 'المخطط السنوي الذكي' : 'Smart Annual Planner'}</span>
            </button>
          </div>

          {activeTool === 'calendar' && (
            <>
              <div className="flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setViewMode('month')}
                  className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                    viewMode === 'month'
                      ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {isRtl ? 'شهري' : 'Month'}
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('week')}
                  className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                    viewMode === 'week'
                      ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {isRtl ? 'أسبوعي' : 'Week'}
                </button>
              </div>

              <button
                type="button"
                onClick={() => void handleEnableBrowserAlerts()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[var(--brand-accent-strong)] whitespace-nowrap shrink-0"
              >
                <Bell className="w-3.5 h-3.5 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
                <span>
                  {browserAlertsEnabled
                    ? isRtl
                      ? 'التنبيهات مفعّلة'
                      : 'Alerts On'
                    : isRtl
                    ? 'تفعيل التنبيهات'
                    : 'Enable Alerts'}
                </span>
              </button>
            </>
          )}
        </div>
      </div>

      {activeTool === 'planner' ? (
        <div className="p-5 sm:p-6 bg-[#F8FAFC] dark:bg-slate-950/40">
          <SmartAnnualPlanner
            projects={projects}
            lang={lang}
            onApplyBatchSchedule={handleApplyBatch}
            onOpenLessonPlan={onOpenLessonPlan}
            onAppliedSwitchToCalendar={() => setActiveTool('calendar')}
          />
        </div>
      ) : (
        <>
          {/* Synced Task Reminder Approaching-Class Alert Bar */}
          {approachingReminders.length > 0 && (
        <div className="px-6 py-3 bg-[#FFFDF8] dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 space-y-2">
          <div className="flex items-center gap-2 text-xs font-extrabold text-[#0B1F3A] dark:text-white">
            <BellRing className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <span>
              {isRtl
                ? `منبه المهام — ${approachingReminders.length} حصص قريبة أو مجدولة اليوم/غدًا`
                : `Task Reminder — ${approachingReminders.length} approaching class session(s)`}
            </span>
          </div>
          <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
            {approachingReminders.slice(0, 3).map(({ project, completionPercent, incompleteCount, scheduleInfo }) => {
              const isUrgent =
                scheduleInfo.status === 'imminent' ||
                scheduleInfo.status === 'today' ||
                scheduleInfo.status === 'overdue';
              return (
                <div
                  key={`rem_${project.id}`}
                  className="py-2 first:pt-0.5 last:pb-0 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    {isUrgent ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                    ) : (
                      <CalendarClock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                    )}
                    <span className="font-bold text-[#0B1F3A] dark:text-slate-100 truncate max-w-[240px]">
                      {project.title}
                    </span>
                    <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                    <span
                      className={`font-bold whitespace-nowrap ${
                        isUrgent
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {scheduleInfo.humanLabel}
                    </span>
                    <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                    <span className="font-mono-num tabular-nums text-slate-500 dark:text-slate-400">
                      {scheduleInfo.formattedDateTime}
                    </span>
                    <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                    <span
                      className={`font-mono-num tabular-nums font-semibold ${
                        completionPercent === 100
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {completionPercent === 100
                        ? isRtl
                          ? 'الخطة مكتملة 100%'
                          : 'Plan 100% ready'
                        : isRtl
                        ? `اكتمال ${completionPercent}% (${incompleteCount} مهام ناقصة)`
                        : `${completionPercent}% ready (${incompleteCount} pending)`}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditorForProject(project)}
                      className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-[var(--brand-accent-strong)] whitespace-nowrap"
                    >
                      {isRtl ? 'تعديل الموعد' : 'Reschedule'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenLessonPlan(project)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[var(--brand-primary)] text-white text-[11px] font-bold hover:bg-[var(--brand-primary-hover)] whitespace-nowrap"
                    >
                      <BookOpen className="w-3 h-3 text-[var(--brand-accent)]" />
                      <span>{isRtl ? 'فتح التحضير' : 'Open Prep'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Feedback Notice */}
      {calendarNotice && (
        <div className="px-6 py-2.5 bg-emerald-50 dark:bg-emerald-950/35 border-b border-emerald-200 dark:border-emerald-900 flex items-center justify-between gap-2 text-xs text-emerald-800 dark:text-emerald-200">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span className="font-semibold truncate">{calendarNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setCalendarNotice('')}
            className="p-0.5 text-emerald-700 dark:text-emerald-300 hover:opacity-75 shrink-0"
            aria-label={isRtl ? 'إغلاق' : 'Dismiss'}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Inline Quick Session Editor (on drop or click) */}
      {editingProject && (
        <form
          onSubmit={handleSaveEditor}
          className="px-6 py-4 bg-[#F7F9FC] dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Clock className="w-4 h-4 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)] shrink-0" />
              <h3 className="text-xs font-extrabold text-[#0B1F3A] dark:text-white truncate">
                {isRtl
                  ? `تفاصيل جدولة الدرس: ${editingProject.title}`
                  : `Schedule Details: ${editingProject.title}`}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setEditingProjectId(null)}
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              aria-label={isRtl ? 'إغلاق' : 'Close'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                {isRtl ? 'التاريخ' : 'Date'}
              </label>
              <input
                type="date"
                value={draftDate}
                onChange={(e) => setDraftDate(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono-num text-[#0B1F3A] dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                {isRtl ? 'وقت الحصة' : 'Time'}
              </label>
              <input
                type="time"
                value={draftTime}
                onChange={(e) => setDraftTime(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono-num text-[#0B1F3A] dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                {isRtl ? 'الصف / الشعبة' : 'Class / Section'}
              </label>
              <input
                type="text"
                value={draftClassName}
                onChange={(e) => setDraftClassName(e.target.value)}
                placeholder={isRtl ? 'مثال: السابع - أ' : 'e.g., Grade 7 - A'}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-[#0B1F3A] dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                {isRtl ? 'محطة التقويم التربوي' : 'Academic Milestone'}
              </label>
              <select
                value={draftMilestone}
                onChange={(e) => setDraftMilestone(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100"
              >
                {ACADEMIC_CALENDAR_MILESTONES.map((ms) => (
                  <option key={ms.id} value={ms.id}>
                    {isRtl ? ms.labelAr : ms.labelEn}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                {isRtl ? 'التنبيه عبر منبه المهام' : 'Reminder Lead'}
              </label>
              <select
                value={draftLeadMinutes}
                onChange={(e) => setDraftLeadMinutes(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100"
              >
                <option value={15}>{isRtl ? 'قبل 15 دقيقة' : '15 min before'}</option>
                <option value={30}>{isRtl ? 'قبل 30 دقيقة' : '30 min before'}</option>
                <option value={60}>{isRtl ? 'قبل ساعة واحدة' : '1 hour before'}</option>
                <option value={1440}>{isRtl ? 'قبل يوم واحد' : '1 day before'}</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenLessonPlan(editingProject)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[var(--brand-accent-strong)] whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5 text-[var(--brand-accent-strong)]" />
                <span>{isRtl ? 'فتح ورقة التحضير' : 'Open Prep Sheet'}</span>
              </button>
              {editingProject.scheduledSession?.date && (
                <button
                  type="button"
                  onClick={() => void handleRemoveFromCalendar()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'إزالة من التقويم' : 'Unschedule'}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditingProjectId(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap"
              >
                {isRtl ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-[var(--brand-primary)] text-white text-xs font-bold hover:bg-[var(--brand-primary-hover)] whitespace-nowrap"
              >
                {isRtl ? 'حفظ الموعد' : 'Save Schedule'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Main Split Body: Draggable Lessons Shelf + Calendar Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x rtl:lg:divide-x-reverse divide-slate-200 dark:divide-slate-800">
        {/* Draggable Lessons Shelf */}
        <div className="lg:col-span-4 p-4 space-y-3 bg-[#FAFBFD] dark:bg-slate-950/40">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
              {isRtl ? 'خطط الدروس (اسحب للتقويم)' : 'Lesson Plans (Drag to Calendar)'}
            </h3>
            <span className="text-[11px] font-mono-num tabular-nums text-slate-500 dark:text-slate-400">
              {shelfProjects.length} / {projects.length}
            </span>
          </div>

          <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setShelfFilter('all')}
              className={`flex-1 py-1.5 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap ${
                shelfFilter === 'all'
                  ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {isRtl ? `كل الدروس (${projects.length})` : `All (${projects.length})`}
            </button>
            <button
              type="button"
              onClick={() => setShelfFilter('unscheduled')}
              className={`flex-1 py-1.5 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap ${
                shelfFilter === 'unscheduled'
                  ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {isRtl ? `غير مجدولة (${unscheduledCount})` : `Unscheduled (${unscheduledCount})`}
            </button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
            <input
              type="text"
              value={shelfSearch}
              onChange={(e) => setShelfSearch(e.target.value)}
              placeholder={isRtl ? 'ابحث عن درس لجدولته...' : 'Search lesson to schedule...'}
              className="w-full ps-8 pe-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[var(--brand-primary)]"
            />
          </div>

          <div className="space-y-2 max-h-[420px] overflow-y-auto pe-1">
            {shelfProjects.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                {isRtl
                  ? 'لا توجد دروس مطابقة في هذه القائمة.'
                  : 'No matching lessons in this list.'}
              </div>
            ) : (
              shelfProjects.map((proj) => {
                const isScheduled = Boolean(proj.scheduledSession?.date);
                const isDragging = draggingProjectId === proj.id;
                return (
                  <div
                    key={proj.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/plain', proj.id);
                      e.dataTransfer.effectAllowed = 'move';
                      setDraggingProjectId(proj.id);
                    }}
                    onDragEnd={() => {
                      setDraggingProjectId(null);
                      setDragOverDate(null);
                    }}
                    className={`group p-3 rounded-xl border bg-white dark:bg-slate-900 cursor-grab active:cursor-grabbing transition-[transform,border-color,opacity] duration-150 ${
                      isDragging
                        ? 'opacity-50 border-[var(--brand-accent-strong)] scale-[0.98]'
                        : 'border-slate-200 dark:border-slate-800 hover:border-[var(--brand-accent-strong)]'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <GripVertical className="w-4 h-4 text-slate-400 group-hover:text-[var(--brand-accent-strong)] shrink-0 mt-0.5" />
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100 truncate">
                          {proj.title}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="truncate">{proj.subject}</span>
                          {proj.grade && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">{proj.grade}</span>
                            </>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-2 pt-1">
                          {isScheduled ? (
                            <span className="text-[11px] font-mono-num tabular-nums font-semibold text-indigo-700 dark:text-indigo-300">
                              {proj.scheduledSession?.date} · {proj.scheduledSession?.time || '08:00'}
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-400">
                              {isRtl ? 'اسحب لتاريخ محدد' : 'Drag onto a date'}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditorForProject(proj)}
                            className="text-[11px] font-bold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)] hover:underline whitespace-nowrap"
                          >
                            {isScheduled
                              ? isRtl
                                ? 'تعديل'
                                : 'Edit'
                              : isRtl
                              ? 'جدولة'
                              : 'Schedule'}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Interactive Month / Week Calendar Grid */}
        <div className="lg:col-span-8 p-4 space-y-3">
          {/* Calendar Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => navigatePeriod(-1)}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-[var(--brand-accent-strong)]"
                aria-label={isRtl ? 'الفترة السابقة' : 'Previous'}
              >
                {isRtl ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
              </button>
              <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white min-w-[140px] text-center">
                {monthHeading}
              </h3>
              <button
                type="button"
                onClick={() => navigatePeriod(1)}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-[var(--brand-accent-strong)]"
                aria-label={isRtl ? 'الفترة التالية' : 'Next'}
              >
                {isRtl ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setCursorDate(new Date())}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[var(--brand-accent-strong)] whitespace-nowrap"
            >
              {isRtl ? 'اليوم' : 'Today'}
            </button>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-1.5 text-center">
            {weekdays.map((dayName) => (
              <div
                key={dayName}
                className="py-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400"
              >
                {dayName}
              </div>
            ))}
          </div>

          {/* Calendar Day Cells (Drop Targets) */}
          <div className="grid grid-cols-7 gap-1.5">
            {calendarCells.map(({ date, dateKey, inCurrentMonth }) => {
              const dayLessons = lessonsByDate.get(dateKey) || [];
              const isToday = dateKey === todayKey;
              const isDropActive = dragOverDate === dateKey;

              return (
                <div
                  key={dateKey}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverDate !== dateKey) setDragOverDate(dateKey);
                  }}
                  onDragLeave={() => {
                    if (dragOverDate === dateKey) setDragOverDate(null);
                  }}
                  onDrop={(e) => void handleDropOnDate(dateKey, e)}
                  className={`rounded-xl border p-1.5 flex flex-col gap-1 transition-[border-color,background-color,transform] duration-150 ${
                    viewMode === 'week' ? 'min-h-[175px]' : 'min-h-[86px]'
                  } ${
                    isDropActive
                      ? 'border-2 border-dashed border-[var(--brand-accent-strong)] bg-[var(--brand-accent-soft)] scale-[1.01]'
                      : isToday
                      ? 'border-[var(--brand-primary)] dark:border-[var(--brand-accent)] bg-[#F7F9FC] dark:bg-slate-800/70'
                      : inCurrentMonth
                      ? 'border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900'
                      : 'border-slate-100 dark:border-slate-800/50 bg-slate-50/70 dark:bg-slate-950/40 opacity-60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 px-0.5">
                    <span
                      className={`text-[11px] font-mono-num tabular-nums font-extrabold ${
                        isToday
                          ? 'text-[var(--brand-primary)] dark:text-[var(--brand-accent)]'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {date.getDate()}
                    </span>
                    {dayLessons.length > 0 && (
                      <span className="text-[10px] font-mono-num tabular-nums text-slate-400">
                        {dayLessons.length}
                      </span>
                    )}
                  </div>

                  {/* Scheduled Lesson Cards inside Day Cell (also draggable between dates) */}
                  <div className="space-y-1 flex-1 overflow-y-auto">
                    {dayLessons.map((lesson) => {
                      const info = evaluateScheduleProximity(lesson.scheduledSession, lang, now);
                      const isUrgent = info.status === 'imminent' || info.status === 'today';
                      return (
                        <button
                          key={lesson.id}
                          type="button"
                          draggable
                          onDragStart={(e) => {
                            e.stopPropagation();
                            e.dataTransfer.setData('text/plain', lesson.id);
                            e.dataTransfer.effectAllowed = 'move';
                            setDraggingProjectId(lesson.id);
                          }}
                          onDragEnd={() => {
                            setDraggingProjectId(null);
                            setDragOverDate(null);
                          }}
                          onClick={() => openEditorForProject(lesson)}
                          title={`${lesson.title} (${lesson.scheduledSession?.time || '08:00'})`}
                          className={`w-full text-start px-1.5 py-1 rounded-md text-[10px] font-bold leading-tight transition-colors cursor-grab active:cursor-grabbing ${
                            isUrgent
                              ? 'bg-rose-600 text-white hover:bg-rose-700'
                              : 'bg-[var(--brand-primary)] text-white hover:bg-[var(--brand-primary-hover)]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-mono-num tabular-nums opacity-85 shrink-0">
                              {lesson.scheduledSession?.time || '08:00'}
                            </span>
                            {isUrgent && <BellRing className="w-2.5 h-2.5 shrink-0" />}
                          </div>
                          <p className="truncate mt-0.5">{lesson.title}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
        </>
      )}
    </section>
  );
};
