import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellRing,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  Clock,
  Info,
  X,
} from 'lucide-react';
import type { AppLanguage, LessonProject, LessonScheduleMeta } from '../types/lesson';
import {
  ACADEMIC_CALENDAR_MILESTONES,
  computeLessonCompletenessTasks,
  evaluateScheduleProximity,
  LessonTaskAlert,
} from '../services/taskReminderService';

interface LessonTaskReminderBarProps {
  project: LessonProject;
  allProjects?: LessonProject[];
  lang: AppLanguage;
  onUpdateSchedule: (nextSchedule: LessonScheduleMeta | undefined) => void;
  onJumpToSection?: (target: NonNullable<LessonTaskAlert['actionTarget']>) => void;
  onNotify?: (message: string) => void;
}

function toLocalDateInputValue(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const LessonTaskReminderBar: React.FC<LessonTaskReminderBarProps> = ({
  project,
  allProjects,
  lang,
  onUpdateSchedule,
  onJumpToSection,
  onNotify,
}) => {
  const isRtl = lang === 'ar';
  const [now, setNow] = useState<Date>(() => new Date());
  const [expanded, setExpanded] = useState(true);
  const [schedulerOpen, setSchedulerOpen] = useState(false);
  const [dismissedIds, setDismissedIds] = useState<Record<string, boolean>>({});
  const [browserAlertSent, setBrowserAlertSent] = useState(false);

  // Schedule form draft
  const [draftDate, setDraftDate] = useState(project.scheduledSession?.date || '');
  const [draftTime, setDraftTime] = useState(project.scheduledSession?.time || '08:00');
  const [draftClassName, setDraftClassName] = useState(
    project.scheduledSession?.className || project.grade || ''
  );
  const [draftMilestone, setDraftMilestone] = useState(
    project.scheduledSession?.calendarMilestone || ACADEMIC_CALENDAR_MILESTONES[0].id
  );
  const [draftLeadMinutes, setDraftLeadMinutes] = useState<number>(
    project.scheduledSession?.reminderMinutesBefore || 60
  );

  // Refresh countdown clock every 60 seconds
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    setDraftDate(project.scheduledSession?.date || '');
    setDraftTime(project.scheduledSession?.time || '08:00');
    setDraftClassName(project.scheduledSession?.className || project.grade || '');
    setDraftMilestone(
      project.scheduledSession?.calendarMilestone || ACADEMIC_CALENDAR_MILESTONES[0].id
    );
    setDraftLeadMinutes(project.scheduledSession?.reminderMinutesBefore || 60);
    setDismissedIds({});
  }, [project.id, project.scheduledSession, project.grade]);

  const { alerts, completionPercent, scheduleInfo } = useMemo(
    () => computeLessonCompletenessTasks(project, lang, now),
    [project, lang, now]
  );

  // Also check if another scheduled lesson in the teacher's educational calendar is approaching within 48h
  const otherUpcomingSessions = useMemo(() => {
    if (!allProjects || allProjects.length === 0) return [];
    return allProjects
      .filter((p) => p.id !== project.id && p.scheduledSession?.date)
      .map((p) => ({
        project: p,
        info: evaluateScheduleProximity(p.scheduledSession, lang, now),
      }))
      .filter(
        ({ info }) =>
          info.status === 'imminent' || info.status === 'today' || info.status === 'tomorrow'
      )
      .sort((a, b) => (a.info.minutesUntil ?? 99999) - (b.info.minutesUntil ?? 99999))
      .slice(0, 2);
  }, [allProjects, project.id, lang, now]);

  const visibleAlerts = useMemo(
    () => alerts.filter((a) => !dismissedIds[a.id]),
    [alerts, dismissedIds]
  );

  const urgentCount = visibleAlerts.filter((a) => a.severity === 'urgent').length;

  const handleEnableBrowserReminder = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      onNotify?.(
        isRtl
          ? 'هذا المتصفح لا يدعم تنبيهات سطح المكتب؛ ستظهر جميع التذكيرات مباشرة داخل المنصة.'
          : 'Browser notifications are unavailable here; all alerts remain active in-app.'
      );
      return;
    }
    try {
      const perm =
        Notification.permission === 'granted'
          ? 'granted'
          : await Notification.requestPermission();
      if (perm === 'granted') {
        const summaryBody =
          visibleAlerts.length > 0
            ? visibleAlerts[0].title
            : isRtl
            ? `خطة درس «${project.title}» مكتملة وجاهزة للتنفيذ.`
            : `Lesson plan “${project.title}” is complete and ready.`;
        new Notification(
          isRtl ? 'منبه المهام – المعلّم الذكي' : 'Task Reminder – Smart Teacher AI',
          { body: summaryBody }
        );
        setBrowserAlertSent(true);
        onNotify?.(
          isRtl
            ? 'تم تفعيل تذكيرات المتصفح وإرسال تنبيه تجريبي فوري.'
            : 'Browser reminders enabled.'
        );
      } else {
        onNotify?.(
          isRtl
            ? 'تم رفض إذن إشعارات المتصفح؛ يمكنك الاعتماد على منبه المهام داخل المنصة.'
            : 'Browser notification permission declined; in-app reminders remain active.'
        );
      }
    } catch {
      onNotify?.(
        isRtl
          ? 'تذكيرات منبه المهام نشطة داخل الواجهة.'
          : 'In-app task reminders are active.'
      );
    }
  };

  const handleSaveSchedule = () => {
    if (!draftDate) {
      onUpdateSchedule(undefined);
      setSchedulerOpen(false);
      onNotify?.(isRtl ? 'تم مسح موعد الحصة من التقويم.' : 'Cleared scheduled session.');
      return;
    }
    const nextSchedule: LessonScheduleMeta = {
      date: draftDate,
      time: draftTime || '08:00',
      className: draftClassName.trim().slice(0, 80) || undefined,
      calendarMilestone: draftMilestone,
      reminderMinutesBefore: draftLeadMinutes,
    };
    onUpdateSchedule(nextSchedule);
    setSchedulerOpen(false);
    onNotify?.(
      isRtl
        ? 'تم حفظ موعد الحصة وربطه بمنبه المهام والتقويم التربوي.'
        : 'Class session scheduled and linked to Task Reminder.'
    );
  };

  const applyQuickSchedulePreset = (preset: 'in_one_hour' | 'tomorrow_morning') => {
    const target = new Date();
    if (preset === 'in_one_hour') {
      target.setHours(target.getHours() + 1, 0, 0, 0);
    } else {
      target.setDate(target.getDate() + 1);
      target.setHours(8, 0, 0, 0);
    }
    setDraftDate(toLocalDateInputValue(target));
    setDraftTime(
      `${String(target.getHours()).padStart(2, '0')}:${String(target.getMinutes()).padStart(2, '0')}`
    );
  };

  const activeMilestoneMeta = ACADEMIC_CALENDAR_MILESTONES.find(
    (m) => m.id === project.scheduledSession?.calendarMilestone
  );

  return (
    <section
      dir={isRtl ? 'rtl' : 'ltr'}
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden no-print transition-colors"
    >
      {/* Clean Single-Row Summary Header */}
      <div className="px-5 py-3.5 bg-[#F7F9FC] dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
              urgentCount > 0
                ? 'bg-rose-600 text-white'
                : visibleAlerts.length > 0
                ? 'bg-amber-600 text-white'
                : 'bg-emerald-700 text-white'
            }`}
          >
            {visibleAlerts.length > 0 ? (
              <BellRing className="w-4.5 h-4.5" />
            ) : (
              <CheckCircle2 className="w-4.5 h-4.5" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <h3 className="font-extrabold text-[#0B1F3A] dark:text-white">
                {isRtl ? 'منبه المهام والتقويم التربوي' : 'Task Reminder & Calendar'}
              </h3>
              <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                ·
              </span>
              <span className="font-mono-num tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                {isRtl ? `اكتمال الخطة ${completionPercent}%` : `${completionPercent}% complete`}
              </span>
              <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                ·
              </span>
              <span
                className={`font-semibold ${
                  urgentCount > 0
                    ? 'text-rose-700 dark:text-rose-400'
                    : visibleAlerts.length > 0
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {visibleAlerts.length > 0
                  ? isRtl
                    ? `${visibleAlerts.length} تذكيرات نشطة`
                    : `${visibleAlerts.length} active reminder(s)`
                  : isRtl
                  ? 'خطة الدرس مكتملة وجاهزة'
                  : 'All preparation tasks complete'}
              </span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-1.5">
              <Clock className="w-3 h-3 text-[#A58032] shrink-0" />
              <span>{scheduleInfo.humanLabel}</span>
              {scheduleInfo.formattedDateTime && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num tabular-nums">{scheduleInfo.formattedDateTime}</span>
                </>
              )}
              {activeMilestoneMeta && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-[#A58032]">
                    {isRtl ? activeMilestoneMeta.labelAr : activeMilestoneMeta.labelEn}
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSchedulerOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[#C6A253] whitespace-nowrap shrink-0"
          >
            <CalendarClock className="w-3.5 h-3.5 text-[#A58032]" />
            <span>
              {scheduleInfo.hasSchedule
                ? isRtl
                  ? 'تعديل موعد الحصة'
                  : 'Edit Schedule'
                : isRtl
                ? 'تحديد موعد الحصة'
                : 'Schedule Class'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void handleEnableBrowserReminder()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#0B1F3A] whitespace-nowrap shrink-0"
          >
            <Bell className="w-3.5 h-3.5 text-[#A58032]" />
            <span>
              {browserAlertSent
                ? isRtl
                  ? 'التنبيه مفعّل'
                  : 'Alert Active'
                : isRtl
                ? 'إرسال تذكير'
                : 'Send Alert'}
            </span>
          </button>

          {(visibleAlerts.length > 0 || otherUpcomingSessions.length > 0) && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 hover:text-[#0B1F3A] dark:hover:text-white"
              aria-label={expanded ? 'Collapse reminders' : 'Expand reminders'}
            >
              <ChevronDown
                className={`w-4 h-4 transition-transform ${expanded ? 'rotate-180' : ''}`}
              />
            </button>
          )}
        </div>
      </div>

      {/* Inline Educational Calendar Scheduler Panel */}
      {schedulerOpen && (
        <div className="px-5 py-4 bg-[#FFFDF8] dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-white">
              {isRtl
                ? 'ربط الدرس بموعد حصة في التقويم التربوي'
                : 'Schedule Lesson on Educational Calendar'}
            </p>
            <div className="flex items-center gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => applyQuickSchedulePreset('in_one_hour')}
                className="font-bold text-[#A58032] hover:underline whitespace-nowrap"
              >
                {isRtl ? 'اليوم بعد ساعة' : 'In 1 hour'}
              </button>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <button
                type="button"
                onClick={() => applyQuickSchedulePreset('tomorrow_morning')}
                className="font-bold text-[#A58032] hover:underline whitespace-nowrap"
              >
                {isRtl ? 'غدًا 8:00 ص' : 'Tomorrow 8:00 AM'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                {isRtl ? 'تاريخ الحصة' : 'Class Date'}
              </label>
              <input
                type="date"
                value={draftDate}
                onChange={(e) => setDraftDate(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono-num text-[#0B1F3A] dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                {isRtl ? 'وقت الحصة' : 'Class Time'}
              </label>
              <input
                type="time"
                value={draftTime}
                onChange={(e) => setDraftTime(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono-num text-[#0B1F3A] dark:text-slate-100"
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
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-[#0B1F3A] dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                {isRtl ? 'محطة التقويم التربوي' : 'Academic Milestone'}
              </label>
              <select
                value={draftMilestone}
                onChange={(e) => setDraftMilestone(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100"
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
                {isRtl ? 'التذكير قبل الموعد' : 'Remind Before'}
              </label>
              <select
                value={draftLeadMinutes}
                onChange={(e) => setDraftLeadMinutes(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100"
              >
                <option value={15}>{isRtl ? 'قبل 15 دقيقة' : '15 minutes before'}</option>
                <option value={30}>{isRtl ? 'قبل 30 دقيقة' : '30 minutes before'}</option>
                <option value={60}>{isRtl ? 'قبل ساعة واحدة' : '1 hour before'}</option>
                <option value={1440}>{isRtl ? 'قبل يوم واحد' : '1 day before'}</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            {scheduleInfo.hasSchedule && (
              <button
                type="button"
                onClick={() => {
                  setDraftDate('');
                  onUpdateSchedule(undefined);
                  setSchedulerOpen(false);
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 whitespace-nowrap"
              >
                {isRtl ? 'إلغاء الموعد' : 'Clear'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setSchedulerOpen(false)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {isRtl ? 'إغلاق' : 'Cancel'}
            </button>
            <button
              type="button"
              onClick={handleSaveSchedule}
              className="px-4 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132C4E] whitespace-nowrap"
            >
              {isRtl ? 'حفظ في التقويم التربوي' : 'Save Schedule'}
            </button>
          </div>
        </div>
      )}

      {/* Actionable Reminders List */}
      {expanded && (visibleAlerts.length > 0 || otherUpcomingSessions.length > 0) && (
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {visibleAlerts.map((alert) => {
            const isUrgent = alert.severity === 'urgent';
            const isWarning = alert.severity === 'warning';
            return (
              <div
                key={alert.id}
                className={`px-5 py-3 flex flex-wrap items-center justify-between gap-3 ${
                  isUrgent
                    ? 'bg-rose-50/45 dark:bg-rose-950/15'
                    : isWarning
                    ? 'bg-amber-50/40 dark:bg-amber-950/15'
                    : 'bg-white dark:bg-slate-900'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  {isUrgent ? (
                    <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                  ) : isWarning ? (
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  ) : (
                    <Info className="w-4 h-4 text-[#0B1F3A] dark:text-[#E5C97B] shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
                      <span
                        className={`me-1.5 ${
                          isUrgent
                            ? 'text-rose-700 dark:text-rose-400'
                            : isWarning
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-[#A58032]'
                        }`}
                      >
                        [{isUrgent
                          ? isRtl
                            ? 'عاجل'
                            : 'Urgent'
                          : isWarning
                          ? isRtl
                            ? 'غير مكتمل'
                            : 'Incomplete'
                          : isRtl
                          ? 'تذكير'
                          : 'Reminder'}]
                      </span>
                      {alert.title}
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                      {alert.detail}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {alert.actionTarget && alert.actionLabel && (
                    <button
                      type="button"
                      onClick={() => {
                        if (alert.actionTarget === 'schedule') {
                          setSchedulerOpen(true);
                        } else {
                          onJumpToSection?.(alert.actionTarget!);
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[#C6A253] whitespace-nowrap"
                    >
                      {alert.actionLabel}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setDismissedIds((prev) => ({ ...prev, [alert.id]: true }))
                    }
                    className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    title={isRtl ? 'تجاهل التذكير مؤقتًا' : 'Dismiss'}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}

          {/* Cross-Lesson Approaching Sessions from Educational Calendar */}
          {otherUpcomingSessions.map(({ project: otherProj, info }) => (
            <div
              key={`cal_${otherProj.id}`}
              className="px-5 py-2.5 bg-[#FDF9EF]/70 dark:bg-slate-900/80 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300 min-w-0">
                <CalendarClock className="w-3.5 h-3.5 text-[#A58032] shrink-0" />
                <span className="font-bold text-[#0B1F3A] dark:text-white truncate">
                  {isRtl
                    ? `حصة قريبة أخرى في جدولك: «${otherProj.title}»`
                    : `Another upcoming class: “${otherProj.title}”`}
                </span>
                <span className="text-slate-400" aria-hidden="true">
                  ·
                </span>
                <span className="font-semibold text-[#A58032] whitespace-nowrap">
                  {info.humanLabel}
                </span>
              </div>
              <span className="text-[11px] font-mono-num tabular-nums text-slate-500 dark:text-slate-400">
                {info.formattedDateTime}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
