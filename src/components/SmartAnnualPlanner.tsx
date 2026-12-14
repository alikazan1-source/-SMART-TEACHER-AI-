import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CalendarRange,
  CheckCircle2,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react';
import type { AppLanguage, LessonProject, LessonScheduleMeta } from '../types/lesson';
import {
  AnnualPlannerSettings,
  extractDistinctSubjects,
  generateAnnualDistributionPlan,
  getDefaultAnnualPlannerSettings,
  loadSavedAnnualPlannerSettings,
  parseIsoDateLocal,
  saveAnnualPlannerSettings,
  toIsoDateKey,
} from '../services/annualPlannerService';

interface SmartAnnualPlannerProps {
  projects: LessonProject[];
  lang: AppLanguage;
  onApplyBatchSchedule: (
    updates: Array<{ project: LessonProject; nextSchedule: LessonScheduleMeta | undefined }>
  ) => Promise<void>;
  onOpenLessonPlan: (project: LessonProject) => void;
  onAppliedSwitchToCalendar?: () => void;
}

const WEEKDAY_LABELS_AR = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const WEEKDAY_LABELS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const SmartAnnualPlanner: React.FC<SmartAnnualPlannerProps> = ({
  projects,
  lang,
  onApplyBatchSchedule,
  onOpenLessonPlan,
  onAppliedSwitchToCalendar,
}) => {
  const isRtl = lang === 'ar';
  const [settings, setSettings] = useState<AnnualPlannerSettings>(() =>
    loadSavedAnnualPlannerSettings(projects, isRtl)
  );
  const [holidayInput, setHolidayInput] = useState('');
  const [applying, setApplying] = useState(false);
  const [notice, setNotice] = useState('');
  const [lastBatchBackup, setLastBatchBackup] = useState<
    Array<{ project: LessonProject; prevSchedule: LessonScheduleMeta | undefined }>
  >([]);
  const [expandedWeek, setExpandedWeek] = useState<number | 'all'>('all');

  // Ensure any newly uploaded subjects are added to subjectConfigs cleanly
  const detectedSubjects = useMemo(() => extractDistinctSubjects(projects), [projects]);

  useEffect(() => {
    if (detectedSubjects.length === 0) return;
    setSettings((prev) => {
      let changed = false;
      const nextConfigs = { ...prev.subjectConfigs };
      const times = ['08:00', '09:00', '10:00', '11:00', '12:00', '13:00'];
      detectedSubjects.forEach((subj, idx) => {
        if (!nextConfigs[subj]) {
          changed = true;
          nextConfigs[subj] = {
            subject: subj,
            weeklyPeriods: 2,
            defaultTime: times[idx % times.length],
            enabled: true,
          };
        }
      });
      return changed ? { ...prev, subjectConfigs: nextConfigs } : prev;
    });
  }, [detectedSubjects]);

  useEffect(() => {
    saveAnnualPlannerSettings(settings);
  }, [settings]);

  const plan = useMemo(
    () => generateAnnualDistributionPlan(projects, settings),
    [projects, settings]
  );

  const activeProjectsCount = useMemo(
    () => projects.filter((p) => p.status !== 'archived').length,
    [projects]
  );

  const subjectLessonCounts = useMemo(() => {
    const map = new Map<string, { total: number; unscheduled: number }>();
    for (const p of projects) {
      if (p.status === 'archived') continue;
      const subj = (p.subject || '').trim() || 'عام';
      const cur = map.get(subj) || { total: 0, unscheduled: 0 };
      cur.total += 1;
      if (!p.scheduledSession?.date) cur.unscheduled += 1;
      map.set(subj, cur);
    }
    return map;
  }, [projects]);

  const toggleTeachingDay = (dayIdx: number) => {
    setSettings((prev) => {
      const exists = prev.teachingDays.includes(dayIdx);
      if (exists && prev.teachingDays.length <= 1) return prev;
      const next = exists
        ? prev.teachingDays.filter((d) => d !== dayIdx)
        : [...prev.teachingDays, dayIdx].sort((a, b) => a - b);
      return { ...prev, teachingDays: next };
    });
  };

  const applySemesterPreset = (weeksCount: number, labelAr: string, labelEn: string) => {
    const start = parseIsoDateLocal(settings.startDate) || new Date();
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    end.setDate(end.getDate() + weeksCount * 7 - 1);
    setSettings((prev) => ({
      ...prev,
      semesterLabel: isRtl ? labelAr : labelEn,
      endDate: toIsoDateKey(end),
    }));
  };

  const addHolidayDate = () => {
    if (!holidayInput || !parseIsoDateLocal(holidayInput)) return;
    if (settings.holidayDates.includes(holidayInput)) {
      setHolidayInput('');
      return;
    }
    setSettings((prev) => ({
      ...prev,
      holidayDates: [...prev.holidayDates, holidayInput].sort(),
    }));
    setHolidayInput('');
  };

  const removeHolidayDate = (dateKey: string) => {
    setSettings((prev) => ({
      ...prev,
      holidayDates: prev.holidayDates.filter((d) => d !== dateKey),
    }));
  };

  const updateSubjectConfig = (
    subject: string,
    patch: Partial<{ weeklyPeriods: number; defaultTime: string; enabled: boolean }>
  ) => {
    setSettings((prev) => {
      const current = prev.subjectConfigs[subject] || {
        subject,
        weeklyPeriods: 2,
        defaultTime: '08:00',
        enabled: true,
      };
      return {
        ...prev,
        subjectConfigs: {
          ...prev.subjectConfigs,
          [subject]: {
            ...current,
            ...patch,
            weeklyPeriods: Math.max(
              1,
              Math.min(7, Math.round(patch.weeklyPeriods ?? current.weeklyPeriods))
            ),
          },
        },
      };
    });
  };

  const handleApplyDistribution = async () => {
    if (plan.slots.length === 0 || applying) return;
    setApplying(true);
    setNotice('');
    try {
      const backup = plan.slots.map((slot) => ({
        project: slot.project,
        prevSchedule: slot.project.scheduledSession
          ? { ...slot.project.scheduledSession }
          : undefined,
      }));
      const updates = plan.slots.map((slot) => ({
        project: slot.project,
        nextSchedule: slot.scheduleMeta,
      }));
      await onApplyBatchSchedule(updates);
      setLastBatchBackup(backup);
      setNotice(
        isRtl
          ? `تم توزيع وجدولة ${updates.length} درسًا تلقائيًا عبر ${plan.totalWeeksUsed} أسابيع في تقويم الفصل الدراسي.`
          : `Auto-distributed ${updates.length} lesson(s) across ${plan.totalWeeksUsed} semester week(s).`
      );
    } finally {
      setApplying(false);
    }
  };

  const handleUndoLastDistribution = async () => {
    if (lastBatchBackup.length === 0 || applying) return;
    setApplying(true);
    try {
      await onApplyBatchSchedule(
        lastBatchBackup.map((item) => ({
          project: item.project,
          nextSchedule: item.prevSchedule,
        }))
      );
      setNotice(
        isRtl
          ? `تم التراجع عن التوزيع التلقائي واستعادة المواعيد السابقة لـ ${lastBatchBackup.length} درسًا.`
          : `Reverted auto-distribution and restored previous schedules for ${lastBatchBackup.length} lesson(s).`
      );
      setLastBatchBackup([]);
    } finally {
      setApplying(false);
    }
  };

  const weekdayLabels = isRtl ? WEEKDAY_LABELS_AR : WEEKDAY_LABELS_EN;

  const formatShortDate = (iso: string) => {
    const d = parseIsoDateLocal(iso);
    if (!d) return iso;
    return d.toLocaleDateString(isRtl ? 'ar-SA' : 'en-US', {
      month: 'short',
      day: 'numeric',
    });
  };

  return (
    <section
      dir={isRtl ? 'rtl' : 'ltr'}
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden transition-colors"
    >
      {/* Header */}
      <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[var(--brand-primary)] text-[var(--brand-accent)] flex items-center justify-center shrink-0">
            <CalendarRange className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-[#0B1F3A] dark:text-white">
              {isRtl ? 'المخطط السنوي الذكي لتوزيع الدروس' : 'Smart Annual & Semester Planner'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isRtl
                ? 'حدّد عدد الحصص الأسبوعية لكل مادة، ليوزّع النظام دروسك المرفوعة تلقائيًا على أسابيع الفصل الدراسي بانتظام وتوازن.'
                : 'Set weekly periods per subject to automatically distribute uploaded lessons across the semester calendar.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSettings(getDefaultAnnualPlannerSettings(projects, isRtl))}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 hover:border-slate-400 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{isRtl ? 'إعادة الضبط' : 'Reset'}</span>
          </button>

          {lastBatchBackup.length > 0 && (
            <button
              type="button"
              disabled={applying}
              onClick={() => void handleUndoLastDistribution()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-xs font-bold text-amber-900 dark:text-amber-200 hover:bg-amber-100 whitespace-nowrap"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>{isRtl ? 'تراجع عن التوزيع الأخير' : 'Undo Last Distribution'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={applying || plan.slots.length === 0}
            onClick={() => void handleApplyDistribution()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--brand-primary)] text-white text-xs font-extrabold hover:opacity-95 disabled:opacity-50 transition-opacity whitespace-nowrap"
          >
            {applying ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
            )}
            <span>
              {applying
                ? isRtl
                  ? 'جارٍ الحفظ في التقويم...'
                  : 'Applying to Calendar...'
                : isRtl
                ? `تطبيق التوزيع على التقويم (${plan.slots.length})`
                : `Apply to Calendar (${plan.slots.length})`}
            </span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {notice && (
        <div className="px-6 py-3 bg-emerald-50 dark:bg-emerald-950/35 border-b border-emerald-200 dark:border-emerald-900 flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-900 dark:text-emerald-200">
          <div className="flex items-center gap-2 font-bold">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>{notice}</span>
          </div>
          {onAppliedSwitchToCalendar && (
            <button
              type="button"
              onClick={onAppliedSwitchToCalendar}
              className="font-extrabold text-emerald-800 dark:text-emerald-300 hover:underline whitespace-nowrap"
            >
              {isRtl ? 'عرض التوزيع في التقويم التفاعلي ←' : 'View on Interactive Calendar →'}
            </button>
          )}
        </div>
      )}

      {activeProjectsCount === 0 ? (
        <div className="p-10 text-center space-y-2">
          <p className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
            {isRtl ? 'لا توجد دروس مرفوعة للتوزيع بعد' : 'No uploaded lessons available yet'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isRtl
              ? 'ارفع درسًا واحدًا أو أكثر في مكتبتك ليتمكن المخطط السنوي الذكي من توزيعها تلقائيًا حسب الحصص الأسبوعية.'
              : 'Upload one or more lessons to automatically distribute them across your semester calendar.'}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {/* Section 1: Academic Term Range, Teaching Days & Scope */}
          <div className="p-6 space-y-5 bg-[#FAFBFD] dark:bg-slate-950/35">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                  {isRtl ? '01. إعدادات الفصل الدراسي وأيام الدوام' : '01. Term Range & Teaching Days'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {isRtl
                    ? 'اختر تاريخ البداية والنهاية وأيام التدريس الأسبوعية واستبعد أيام العطل.'
                    : 'Configure semester dates, school weekdays, and excluded holiday dates.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => applySemesterPreset(14, 'الفصل الدراسي الأول', 'Semester 1 (14w)')}
                  className="px-2.5 py-1 rounded-md text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
                >
                  {isRtl ? 'فصل دراسي (14 أسبوعًا)' : '14-Week Term'}
                </button>
                <button
                  type="button"
                  onClick={() => applySemesterPreset(16, 'الفصل الدراسي الثاني', 'Semester 2 (16w)')}
                  className="px-2.5 py-1 rounded-md text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
                >
                  {isRtl ? '16 أسبوعًا' : '16 Weeks'}
                </button>
                <button
                  type="button"
                  onClick={() => applySemesterPreset(28, 'العام الدراسي الكامل', 'Full Year (28w)')}
                  className="px-2.5 py-1 rounded-md text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700 transition-colors whitespace-nowrap"
                >
                  {isRtl ? 'عام كامل (28 أسبوعًا)' : 'Full Year (28w)'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  {isRtl ? 'تاريخ بداية الفصل' : 'Term Start Date'}
                </label>
                <input
                  type="date"
                  value={settings.startDate}
                  onChange={(e) => setSettings((prev) => ({ ...prev, startDate: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono-num tabular-nums text-[#0B1F3A] dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  {isRtl ? 'تاريخ نهاية الفصل' : 'Term End Date'}
                </label>
                <input
                  type="date"
                  value={settings.endDate}
                  onChange={(e) => setSettings((prev) => ({ ...prev, endDate: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono-num tabular-nums text-[#0B1F3A] dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  {isRtl ? 'نطاق التوزيع' : 'Distribution Scope'}
                </label>
                <div className="flex items-center p-0.5 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setSettings((prev) => ({ ...prev, scope: 'all_lessons' }))}
                    className={`flex-1 py-1.5 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap ${
                      settings.scope === 'all_lessons'
                        ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {isRtl ? 'جميع الدروس' : 'All Lessons'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettings((prev) => ({ ...prev, scope: 'unscheduled_only' }))}
                    className={`flex-1 py-1.5 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap ${
                      settings.scope === 'unscheduled_only'
                        ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {isRtl ? 'غير المجدولة فقط' : 'Unscheduled'}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  {isRtl ? 'ترتيب تسلسل الدروس' : 'Lesson Sequence Order'}
                </label>
                <div className="flex items-center p-0.5 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setSettings((prev) => ({ ...prev, orderMode: 'chronological' }))}
                    className={`flex-1 py-1.5 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap ${
                      settings.orderMode === 'chronological'
                        ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {isRtl ? 'حسب الرفع' : 'Upload Order'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettings((prev) => ({ ...prev, orderMode: 'title_order' }))}
                    className={`flex-1 py-1.5 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap ${
                      settings.orderMode === 'title_order'
                        ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {isRtl ? 'ترتيب العناوين' : 'By Title'}
                  </button>
                </div>
              </div>
            </div>

            {/* Teaching Days & Holidays Row */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-7 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    {isRtl ? 'أيام التدريس الأسبوعية' : 'Weekly Teaching Days'}
                  </span>
                  <div className="flex items-center gap-3 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setSettings((prev) => ({ ...prev, teachingDays: [0, 1, 2, 3, 4] }))}
                      className="font-bold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)] hover:underline"
                    >
                      {isRtl ? 'الأحد – الخميس' : 'Sun – Thu'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSettings((prev) => ({ ...prev, teachingDays: [1, 2, 3, 4, 5] }))}
                      className="font-bold text-slate-500 dark:text-slate-400 hover:text-[#0B1F3A] dark:hover:text-white hover:underline"
                    >
                      {isRtl ? 'الإثنين – الجمعة' : 'Mon – Fri'}
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {weekdayLabels.map((label, idx) => {
                    const active = settings.teachingDays.includes(idx);
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => toggleTeachingDay(idx)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-slate-400'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-5 space-y-2">
                <span className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  {isRtl ? 'استثناء أيام العطل والاختبارات (اختياري)' : 'Exclude Holiday / Exam Dates'}
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="date"
                    value={holidayInput}
                    onChange={(e) => setHolidayInput(e.target.value)}
                    className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono-num tabular-nums text-[#0B1F3A] dark:text-slate-100"
                  />
                  <button
                    type="button"
                    disabled={!holidayInput}
                    onClick={addHolidayDate}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[var(--brand-accent-strong)] disabled:opacity-40 whitespace-nowrap"
                  >
                    {isRtl ? '+ إضافة عطلة' : '+ Exclude'}
                  </button>
                </div>
                {settings.holidayDates.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {settings.holidayDates.map((dKey) => (
                      <button
                        key={dKey}
                        type="button"
                        onClick={() => removeHolidayDate(dKey)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-mono-num tabular-nums text-slate-700 dark:text-slate-300 hover:border-rose-400 hover:text-rose-600"
                        title={isRtl ? 'حذف يوم العطلة' : 'Remove holiday'}
                      >
                        <span>{dKey}</span>
                        <Trash2 className="w-3 h-3" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Section 2: Weekly Periods Per Subject Table */}
          <div className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                  {isRtl ? '02. عدد الحصص الأسبوعية لكل مادة' : '02. Weekly Periods per Subject'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {isRtl
                    ? 'عدّل عدد الحصص الأسبوعية ووقت الحصة المفضّل لكل مادة؛ تتحدث معاينة التوزيع فورًا.'
                    : 'Adjust weekly periods and default time for each subject — preview updates live.'}
                </p>
              </div>
              <span className="text-xs font-mono-num tabular-nums text-slate-500 dark:text-slate-400">
                {isRtl
                  ? `${detectedSubjects.length} مواد · ${activeProjectsCount} درسًا`
                  : `${detectedSubjects.length} subjects · ${activeProjectsCount} lessons`}
              </span>
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
              <table className="w-full text-xs border-collapse min-w-[680px]">
                <thead>
                  <tr className="bg-[#F7F9FC] dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                    <th className="py-2.5 px-3 text-start font-bold w-10">
                      {isRtl ? 'تضمين' : 'On'}
                    </th>
                    <th className="py-2.5 px-3 text-start font-bold">
                      {isRtl ? 'المادة الدراسية' : 'Subject'}
                    </th>
                    <th className="py-2.5 px-3 text-center font-bold">
                      {isRtl ? 'الدروس المرفوعة' : 'Lessons'}
                    </th>
                    <th className="py-2.5 px-3 text-center font-bold">
                      {isRtl ? 'الحصص الأسبوعية' : 'Periods / Week'}
                    </th>
                    <th className="py-2.5 px-3 text-center font-bold">
                      {isRtl ? 'وقت الحصة' : 'Default Time'}
                    </th>
                    <th className="py-2.5 px-3 text-start font-bold">
                      {isRtl ? 'التغطية المتوقعة' : 'Projected Span'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                  {detectedSubjects.map((subject) => {
                    const cfg = settings.subjectConfigs[subject] || {
                      subject,
                      weeklyPeriods: 2,
                      defaultTime: '08:00',
                      enabled: true,
                    };
                    const counts = subjectLessonCounts.get(subject) || { total: 0, unscheduled: 0 };
                    const targetCount =
                      settings.scope === 'unscheduled_only' ? counts.unscheduled : counts.total;
                    const summary = plan.subjectSummaries.find((s) => s.subject === subject);

                    return (
                      <tr
                        key={subject}
                        className={`transition-colors ${
                          cfg.enabled
                            ? 'bg-white dark:bg-slate-900 hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                            : 'bg-slate-50/60 dark:bg-slate-950/40 opacity-60'
                        }`}
                      >
                        <td className="py-3 px-3">
                          <input
                            type="checkbox"
                            checked={cfg.enabled}
                            onChange={(e) =>
                              updateSubjectConfig(subject, { enabled: e.target.checked })
                            }
                            aria-label={subject}
                            className="w-4 h-4 rounded accent-[var(--brand-primary)] cursor-pointer"
                          />
                        </td>
                        <td className="py-3 px-3 font-extrabold text-[#0B1F3A] dark:text-slate-100">
                          {subject}
                        </td>
                        <td className="py-3 px-3 text-center font-mono-num tabular-nums text-slate-600 dark:text-slate-300">
                          {targetCount}
                          {settings.scope === 'unscheduled_only' && counts.total > targetCount && (
                            <span className="text-slate-400 ms-1">/ {counts.total}</span>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              disabled={!cfg.enabled || cfg.weeklyPeriods <= 1}
                              onClick={() =>
                                updateSubjectConfig(subject, {
                                  weeklyPeriods: cfg.weeklyPeriods - 1,
                                })
                              }
                              aria-label={isRtl ? 'تقليل الحصص' : 'Decrease periods'}
                              className="w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:border-[var(--brand-primary)] disabled:opacity-40"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="min-w-[68px] text-center font-mono-num tabular-nums font-extrabold text-[#0B1F3A] dark:text-white">
                              {cfg.weeklyPeriods} {isRtl ? 'حصة/أسبوع' : '/ wk'}
                            </span>
                            <button
                              type="button"
                              disabled={!cfg.enabled || cfg.weeklyPeriods >= 7}
                              onClick={() =>
                                updateSubjectConfig(subject, {
                                  weeklyPeriods: cfg.weeklyPeriods + 1,
                                })
                              }
                              aria-label={isRtl ? 'زيادة الحصص' : 'Increase periods'}
                              className="w-7 h-7 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:border-[var(--brand-primary)] disabled:opacity-40"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-center">
                          <input
                            type="time"
                            disabled={!cfg.enabled}
                            value={cfg.defaultTime}
                            onChange={(e) =>
                              updateSubjectConfig(subject, { defaultTime: e.target.value })
                            }
                            className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono-num tabular-nums text-xs text-[#0B1F3A] dark:text-slate-100 disabled:opacity-40"
                          />
                        </td>
                        <td className="py-3 px-3 text-slate-600 dark:text-slate-300">
                          {!cfg.enabled ? (
                            <span className="text-slate-400">
                              {isRtl ? 'مستثناة من التوزيع' : 'Excluded'}
                            </span>
                          ) : targetCount === 0 ? (
                            <span className="text-slate-400">
                              {isRtl ? 'كل دروسها مجدولة مسبقًا' : 'All lessons already scheduled'}
                            </span>
                          ) : summary ? (
                            <div className="flex flex-wrap items-center gap-1.5 font-mono-num tabular-nums text-[11px]">
                              <span className="font-bold text-[#0B1F3A] dark:text-slate-100">
                                {isRtl
                                  ? `${summary.weeksNeeded} أسبوع`
                                  : `${summary.weeksNeeded} wk(s)`}
                              </span>
                              {summary.firstDate && summary.lastDate && (
                                <>
                                  <span className="text-slate-400" aria-hidden="true">·</span>
                                  <span>
                                    {formatShortDate(summary.firstDate)} – {formatShortDate(summary.lastDate)}
                                  </span>
                                </>
                              )}
                              {summary.overflowLessons > 0 && (
                                <>
                                  <span className="text-slate-400" aria-hidden="true">·</span>
                                  <span className="font-bold text-amber-700 dark:text-amber-400">
                                    {isRtl
                                      ? `${summary.overflowLessons} خارج نطاق الفصل`
                                      : `${summary.overflowLessons} overflow`}
                                  </span>
                                </>
                              )}
                            </div>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Section 3: Live Week-by-Week Distribution Preview */}
          <div className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                  {isRtl ? '03. معاينة التوزيع الزمني على أسابيع الفصل' : '03. Live Semester Distribution Preview'}
                </h3>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono-num tabular-nums">
                  <span>
                    {isRtl
                      ? `الدروس الجاهزة للتوزيع: ${plan.slots.length}`
                      : `Scheduled: ${plan.slots.length}`}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {isRtl
                      ? `الأسابيع المستخدمة: ${plan.totalWeeksUsed} من ${plan.totalWeeksInRange}`
                      : `Weeks used: ${plan.totalWeeksUsed} / ${plan.totalWeeksInRange}`}
                  </span>
                </div>
              </div>

              {plan.weekGroups.length > 1 && (
                <select
                  value={expandedWeek === 'all' ? 'all' : String(expandedWeek)}
                  onChange={(e) =>
                    setExpandedWeek(e.target.value === 'all' ? 'all' : Number(e.target.value))
                  }
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100"
                >
                  <option value="all">
                    {isRtl
                      ? `عرض كل الأسابيع (${plan.weekGroups.length})`
                      : `Show all weeks (${plan.weekGroups.length})`}
                  </option>
                  {plan.weekGroups.map((wg) => (
                    <option key={wg.weekNumber} value={wg.weekNumber}>
                      {isRtl
                        ? `الأسبوع ${wg.weekNumber} (${wg.slots.length} حصص)`
                        : `Week ${wg.weekNumber} (${wg.slots.length} sessions)`}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Overflow Warning with One-Click Date Extension */}
            {plan.overflowProjects.length > 0 && (
              <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950 dark:text-amber-200">
                <div className="flex items-start gap-2.5 min-w-0">
                  <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-extrabold">
                      {isRtl
                        ? `يوجد ${plan.overflowProjects.length} درسًا تتجاوز تاريخ نهاية الفصل الحالي (${settings.endDate}).`
                        : `${plan.overflowProjects.length} lesson(s) exceed the current end date (${settings.endDate}).`}
                    </p>
                    <p className="text-[11px] opacity-90 mt-0.5">
                      {isRtl
                        ? 'يمكنك زيادة عدد الحصص الأسبوعية للمادة أو تمديد تاريخ نهاية الفصل تلقائيًا لاستيعاب جميع الدروس.'
                        : 'Increase weekly periods per subject or extend the end date automatically to fit all lessons.'}
                    </p>
                  </div>
                </div>
                {plan.recommendedEndDate && (
                  <button
                    type="button"
                    onClick={() =>
                      setSettings((prev) => ({
                        ...prev,
                        endDate: plan.recommendedEndDate || prev.endDate,
                      }))
                    }
                    className="px-3.5 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:opacity-95 whitespace-nowrap shrink-0"
                  >
                    {isRtl
                      ? `تمديد تلقائي إلى ${plan.recommendedEndDate}`
                      : `Auto-extend to ${plan.recommendedEndDate}`}
                  </button>
                )}
              </div>
            )}

            {plan.weekGroups.length === 0 ? (
              <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#FAFBFD] dark:bg-slate-950/40 text-center text-xs text-slate-500 dark:text-slate-400">
                {isRtl
                  ? 'لا توجد دروس مطابقة للنطاق المحدد. جرّب اختيار «جميع الدروس» أو تفعيل مادة واحدة على الأقل.'
                  : 'No lessons match the current filter. Try selecting "All Lessons" or enabling at least one subject.'}
              </div>
            ) : (
              <div className="space-y-3 max-h-[460px] overflow-y-auto pe-1">
                {plan.weekGroups
                  .filter((wg) => expandedWeek === 'all' || wg.weekNumber === expandedWeek)
                  .map((weekGroup) => (
                    <div
                      key={weekGroup.weekNumber}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden"
                    >
                      <div className="px-4 py-2.5 bg-[#F7F9FC] dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-extrabold text-[#0B1F3A] dark:text-white">
                          {isRtl ? `الأسبوع ${weekGroup.weekNumber}` : `Week ${weekGroup.weekNumber}`}
                        </span>
                        <span className="font-mono-num tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                          {formatShortDate(weekGroup.weekStartDate)} – {formatShortDate(weekGroup.weekEndDate)}
                          {' · '}
                          {weekGroup.slots.length} {isRtl ? 'حصص' : 'sessions'}
                        </span>
                      </div>

                      <div className="divide-y divide-slate-100 dark:divide-slate-800/80 bg-white dark:bg-slate-900">
                        {weekGroup.slots.map((slot) => (
                          <div
                            key={`${slot.project.id}_${slot.date}`}
                            className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs hover:bg-slate-50/70 dark:hover:bg-slate-800/35 transition-colors"
                          >
                            <div className="flex flex-wrap items-center gap-2.5 min-w-0 flex-1">
                              <span className="font-mono-num tabular-nums font-extrabold text-[#0B1F3A] dark:text-[var(--brand-accent)] min-w-[138px]">
                                {weekdayLabels[slot.weekdayIndex]} · {slot.date}
                              </span>
                              <span className="font-mono-num tabular-nums text-[11px] text-slate-500 dark:text-slate-400 min-w-[44px]">
                                {slot.time}
                              </span>
                              <span className="font-bold text-[#0B1F3A] dark:text-slate-100 truncate max-w-[260px]">
                                {slot.project.title}
                              </span>
                              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {slot.subject}
                                {slot.project.grade ? ` · ${slot.project.grade}` : ''}
                              </span>
                              {slot.previousDate && slot.previousDate !== slot.date && (
                                <span className="text-[11px] font-mono-num tabular-nums text-amber-700 dark:text-amber-400">
                                  ({isRtl ? `سابقًا: ${slot.previousDate}` : `was: ${slot.previousDate}`})
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => onOpenLessonPlan(slot.project)}
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)] hover:underline whitespace-nowrap shrink-0"
                            >
                              <BookOpen className="w-3 h-3" />
                              <span>{isRtl ? 'فتح التحضير' : 'Open Plan'}</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
