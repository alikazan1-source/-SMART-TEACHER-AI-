import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  CalendarDays,
  FileQuestion,
  PieChart,
  Presentation,
  TrendingUp,
  Upload,
} from 'lucide-react';
import type { AppLanguage, LessonProject } from '../types/lesson';

interface ActivityOverviewWidgetProps {
  projects: LessonProject[];
  lang: AppLanguage;
  onStartNewLesson?: () => void;
  onOpenDetailedAnalytics?: () => void;
}

type RangeMode = 'month_weeks' | 'six_months';
type SeriesFilter = 'both' | 'lessons' | 'questions';

interface BucketPoint {
  id: string;
  label: string;
  sublabel: string;
  lessons: number;
  questions: number;
  slides: number;
}

function toProjectDate(project: LessonProject): Date | null {
  const raw = project.createdAt || project.updatedAt;
  if (!raw) return null;
  if (typeof raw === 'object' && raw !== null && 'toDate' in raw && typeof (raw as { toDate: () => Date }).toDate === 'function') {
    const d = (raw as { toDate: () => Date }).toDate();
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof raw === 'object' && raw !== null && 'seconds' in raw && typeof (raw as { seconds: number }).seconds === 'number') {
    const d = new Date((raw as { seconds: number }).seconds * 1000);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof raw === 'string' || typeof raw === 'number') {
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

export const ActivityOverviewWidget: React.FC<ActivityOverviewWidgetProps> = ({
  projects,
  lang,
  onStartNewLesson,
  onOpenDetailedAnalytics,
}) => {
  const isRtl = lang === 'ar';
  const [rangeMode, setRangeMode] = useState<RangeMode>('month_weeks');
  const [seriesFilter, setSeriesFilter] = useState<SeriesFilter>('both');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const now = useMemo(() => new Date(), []);
  const currentMonthName = useMemo(
    () =>
      now.toLocaleDateString(isRtl ? 'ar-LB' : 'en-US', {
        month: 'long',
        year: 'numeric',
      }),
    [now, isRtl]
  );

  const { monthBuckets, sixMonthBuckets, thisMonthStats } = useMemo(() => {
    const year = now.getFullYear();
    const month = now.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const weekRanges = [
      { start: 1, end: 7, ar: 'الأسبوع 1', en: 'Week 1' },
      { start: 8, end: 14, ar: 'الأسبوع 2', en: 'Week 2' },
      { start: 15, end: 21, ar: 'الأسبوع 3', en: 'Week 3' },
      { start: 22, end: daysInMonth, ar: 'الأسبوع 4', en: 'Week 4' },
    ];

    const wBuckets: BucketPoint[] = weekRanges.map((r, i) => ({
      id: `w_${i}`,
      label: isRtl ? r.ar : r.en,
      sublabel: isRtl ? `${r.start}–${r.end}` : `Day ${r.start}–${r.end}`,
      lessons: 0,
      questions: 0,
      slides: 0,
    }));

    const mBuckets: BucketPoint[] = [];
    for (let offset = 5; offset >= 0; offset--) {
      const d = new Date(year, month - offset, 1);
      mBuckets.push({
        id: `${d.getFullYear()}-${d.getMonth()}`,
        label: d.toLocaleDateString(isRtl ? 'ar-LB' : 'en-US', { month: 'short' }),
        sublabel: String(d.getFullYear()),
        lessons: 0,
        questions: 0,
        slides: 0,
      });
    }

    let monthLessons = 0;
    let monthQuestions = 0;
    let monthSlides = 0;

    projects.forEach((proj) => {
      const dt = toProjectDate(proj) || now;
      const qCount = Array.isArray(proj.questionBank) ? proj.questionBank.length : 0;
      const sCount = Array.isArray(proj.presentation?.slides) ? proj.presentation.slides.length : 0;

      if (dt.getFullYear() === year && dt.getMonth() === month) {
        monthLessons += 1;
        monthQuestions += qCount;
        monthSlides += sCount;

        const day = dt.getDate();
        const wIdx = day <= 7 ? 0 : day <= 14 ? 1 : day <= 21 ? 2 : 3;
        wBuckets[wIdx].lessons += 1;
        wBuckets[wIdx].questions += qCount;
        wBuckets[wIdx].slides += sCount;
      }

      const key = `${dt.getFullYear()}-${dt.getMonth()}`;
      const foundMonth = mBuckets.find((b) => b.id === key);
      if (foundMonth) {
        foundMonth.lessons += 1;
        foundMonth.questions += qCount;
        foundMonth.slides += sCount;
      }
    });

    return {
      monthBuckets: wBuckets,
      sixMonthBuckets: mBuckets,
      thisMonthStats: {
        lessons: monthLessons,
        questions: monthQuestions,
        slides: monthSlides,
        avgQuestions: monthLessons > 0 ? Math.round(monthQuestions / monthLessons) : 0,
      },
    };
  }, [projects, now, isRtl]);

  const activeBuckets = rangeMode === 'month_weeks' ? monthBuckets : sixMonthBuckets;
  const maxLessons = Math.max(1, ...activeBuckets.map((b) => b.lessons));
  const maxQuestions = Math.max(1, ...activeBuckets.map((b) => b.questions));
  const hasAnyActivity = activeBuckets.some((b) => b.lessons > 0 || b.questions > 0);

  const activePoint = hoveredIdx !== null ? activeBuckets[hoveredIdx] : null;

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden transition-colors">
      {/* Header Row */}
      <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[var(--brand-primary)] text-[var(--brand-accent)] flex items-center justify-center shrink-0">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-[#0B1F3A] dark:text-slate-100 truncate">
              {isRtl ? 'نظرة عامة على النشاط' : 'Activity Overview'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
              <CalendarDays className="w-3.5 h-3.5 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)] shrink-0" />
              <span>
                {rangeMode === 'month_weeks'
                  ? isRtl
                    ? `تطور الاستخدام خلال الشهر الحالي (${currentMonthName})`
                    : `Platform growth during ${currentMonthName}`
                  : isRtl
                  ? 'تطور الدروس والأسئلة خلال آخر 6 أشهر'
                  : 'Lessons and questions over the last 6 months'}
              </span>
            </p>
          </div>
        </div>

        {/* Range & Series Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setRangeMode('month_weeks')}
              className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                rangeMode === 'month_weeks'
                  ? 'bg-[var(--brand-primary)] text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
              }`}
            >
              {isRtl ? 'الشهر الحالي' : 'This Month'}
            </button>
            <button
              type="button"
              onClick={() => setRangeMode('six_months')}
              className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                rangeMode === 'six_months'
                  ? 'bg-[var(--brand-primary)] text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
              }`}
            >
              {isRtl ? 'آخر 6 أشهر' : '6 Months'}
            </button>
          </div>

          <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700">
            {(
              [
                { id: 'both', ar: 'الكل', en: 'Both' },
                { id: 'lessons', ar: 'الدروس', en: 'Lessons' },
                { id: 'questions', ar: 'الأسئلة', en: 'Questions' },
              ] as { id: SeriesFilter; ar: string; en: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSeriesFilter(opt.id)}
                className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  seriesFilter === opt.id
                    ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-[#0B1F3A] dark:hover:text-slate-200'
                }`}
              >
                {isRtl ? opt.ar : opt.en}
              </button>
            ))}
          </div>
          {onOpenDetailedAnalytics && (
            <button
              type="button"
              onClick={onOpenDetailedAnalytics}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#C6A253]/70 bg-[#FAF5E8]/80 dark:bg-slate-800 text-[#0B1F3A] dark:text-[#E5C67E] text-xs font-extrabold hover:border-[#9E782B] hover:bg-[#FAF5E8] dark:hover:bg-slate-700 transition-colors whitespace-nowrap cursor-pointer"
            >
              <PieChart className="w-3.5 h-3.5 text-[#9E782B] dark:text-[#D8BA75]" />
              <span>{isRtl ? 'تحليلات تفصيلية' : 'Detailed Breakdown'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Monthly KPI Strip (Single-Elevation, Clean Dividers) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x lg:rtl:divide-x-reverse divide-slate-200 dark:divide-slate-800 border-b border-slate-200 dark:border-slate-800 bg-[#F7F9FC]/60 dark:bg-slate-950/40">
        <div className="px-5 py-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {isRtl ? 'الدروس المحضّرة هذا الشهر' : 'Lessons This Month'}
            </p>
            <p className="text-2xl font-extrabold font-mono-num text-[#0B1F3A] dark:text-white mt-0.5">
              {thisMonthStats.lessons}
            </p>
          </div>
          <BookOpen className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
        </div>

        <div className="px-5 py-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {isRtl ? 'الأسئلة المنشأة هذا الشهر' : 'Questions This Month'}
            </p>
            <p className="text-2xl font-extrabold font-mono-num text-[#0B1F3A] dark:text-white mt-0.5">
              {thisMonthStats.questions}
            </p>
          </div>
          <FileQuestion className="w-5 h-5 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)] shrink-0" />
        </div>

        <div className="px-5 py-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {isRtl ? 'شرائح العروض هذا الشهر' : 'Slides This Month'}
            </p>
            <p className="text-2xl font-extrabold font-mono-num text-[#0B1F3A] dark:text-white mt-0.5">
              {thisMonthStats.slides}
            </p>
          </div>
          <Presentation className="w-5 h-5 text-teal-600 dark:text-teal-400 shrink-0" />
        </div>

        <div className="px-5 py-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {isRtl ? 'متوسط الأسئلة لكل درس' : 'Avg. Questions / Lesson'}
            </p>
            <p className="text-2xl font-extrabold font-mono-num text-[#0B1F3A] dark:text-white mt-0.5">
              {thisMonthStats.avgQuestions}
            </p>
          </div>
          <TrendingUp className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
        </div>
      </div>

      {/* Chart Area */}
      <div className="p-6">
        {!hasAnyActivity ? (
          <div className="py-10 text-center space-y-3">
            <BarChart3 className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
                {isRtl ? 'لا يوجد نشاط مسجّل في هذه الفترة بعد' : 'No recorded activity in this period yet'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                {isRtl
                  ? 'فور تحضير أول درس أو إنشاء أسئلة خلال هذا الشهر سيظهر هنا الرسم البياني التفصيلي لتطور إنتاجك التربوي.'
                  : 'As soon as you prepare your first lesson or generate questions this month, your progress chart will appear here.'}
              </p>
            </div>
            {onStartNewLesson && (
              <button
                type="button"
                onClick={onStartNewLesson}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white text-xs font-bold transition-colors whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
                <span>{isRtl ? 'تحضير أول درس الآن' : 'Prepare First Lesson'}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {/* Legend & Live Hover Readout */}
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-4">
                {seriesFilter !== 'questions' && (
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-3 rounded-xs bg-[var(--brand-primary)] dark:bg-sky-400 inline-block" />
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      {isRtl ? 'الدروس المحضّرة' : 'Lessons Prepared'}
                    </span>
                  </div>
                )}
                {seriesFilter !== 'lessons' && (
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-3 rounded-xs bg-[var(--brand-accent-strong)] dark:bg-[var(--brand-accent)] inline-block" />
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      {isRtl ? 'الأسئلة المنشأة' : 'Questions Created'}
                    </span>
                  </div>
                )}
              </div>

              <div className="text-xs font-medium text-slate-600 dark:text-slate-300 min-h-[20px]">
                {activePoint ? (
                  <span className="inline-flex items-center gap-3 font-mono-num">
                    <strong className="font-sans text-[#0B1F3A] dark:text-white">
                      {activePoint.label} ({activePoint.sublabel}):
                    </strong>
                    <span>
                      {activePoint.lessons} {isRtl ? 'درس' : 'lessons'}
                    </span>
                    <span>·</span>
                    <span>
                      {activePoint.questions} {isRtl ? 'سؤال' : 'questions'}
                    </span>
                    <span>·</span>
                    <span>
                      {activePoint.slides} {isRtl ? 'شريحة' : 'slides'}
                    </span>
                  </span>
                ) : (
                  <span className="text-slate-400 dark:text-slate-500">
                    {isRtl ? 'مرّر المؤشر فوق أي عمود لعرض التفاصيل الدقيقة' : 'Hover any bar to inspect exact counts'}
                  </span>
                )}
              </div>
            </div>

            {/* Responsive Dual-Bar Chart */}
            <div className="relative pt-4 pb-1">
              {/* Subtle horizontal reference lines */}
              <div className="absolute inset-x-0 top-4 bottom-12 flex flex-col justify-between pointer-events-none">
                {[0, 1, 2, 3].map((line) => (
                  <div
                    key={line}
                    className="w-full border-t border-dashed border-slate-200 dark:border-slate-800"
                  />
                ))}
              </div>

              <div
                className={`relative z-10 grid gap-3 sm:gap-5 items-end h-48 ${
                  activeBuckets.length <= 4 ? 'grid-cols-4' : 'grid-cols-6'
                }`}
              >
                {activeBuckets.map((bucket, idx) => {
                  const lessonPct = bucket.lessons > 0 ? Math.max(10, Math.round((bucket.lessons / maxLessons) * 100)) : 0;
                  const questionPct = bucket.questions > 0 ? Math.max(10, Math.round((bucket.questions / maxQuestions) * 100)) : 0;
                  const isActive = hoveredIdx === idx;

                  return (
                    <div
                      key={bucket.id}
                      onMouseEnter={() => setHoveredIdx(idx)}
                      onMouseLeave={() => setHoveredIdx(null)}
                      onFocus={() => setHoveredIdx(idx)}
                      onBlur={() => setHoveredIdx(null)}
                      tabIndex={0}
                      className={`flex flex-col items-center h-full justify-end gap-2 rounded-xl px-1.5 py-1 transition-colors outline-none cursor-pointer ${
                        isActive ? 'bg-slate-100/80 dark:bg-slate-800/70' : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="w-full flex-1 flex items-end justify-center gap-1.5 sm:gap-2.5 pt-2">
                        {seriesFilter !== 'questions' && (
                          <div className="flex flex-col items-center justify-end h-full flex-1 max-w-[34px]">
                            <span className="text-[11px] font-mono-num font-bold text-[#0B1F3A] dark:text-sky-300 mb-1">
                              {bucket.lessons}
                            </span>
                            <div
                              className="w-full rounded-t-md bg-[var(--brand-primary)] dark:bg-sky-400 transition-all duration-500 min-h-[3px]"
                              style={{ height: `${lessonPct || 2}%` }}
                            />
                          </div>
                        )}
                        {seriesFilter !== 'lessons' && (
                          <div className="flex flex-col items-center justify-end h-full flex-1 max-w-[34px]">
                            <span className="text-[11px] font-mono-num font-bold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)] mb-1">
                              {bucket.questions}
                            </span>
                            <div
                              className="w-full rounded-t-md bg-[var(--brand-accent-strong)] dark:bg-[var(--brand-accent)] transition-all duration-500 min-h-[3px]"
                              style={{ height: `${questionPct || 2}%` }}
                            />
                          </div>
                        )}
                      </div>

                      <div className="text-center leading-tight pt-1">
                        <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-200 whitespace-nowrap">
                          {bucket.label}
                        </p>
                        <p className="text-[10px] font-mono-num text-slate-500 dark:text-slate-400">
                          {bucket.sublabel}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
