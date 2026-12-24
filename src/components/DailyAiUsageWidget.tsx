import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Plus,
  Settings,
} from 'lucide-react';
import {
  AI_USAGE_UPDATED_EVENT,
  computeDailyAiUsageSummary,
  formatTimeUntilMidnightReset,
  getQuotaMeterVisualState,
  mergeServerQuotaIntoSummary,
  PLAN_QUOTA_CONFIGS,
  type PlanTier,
} from '../services/aiUsageService';
import {
  apiFetchTeacherQuotaStatus,
  type TeacherQuotaStatusResponse,
} from '../services/apiClient';
import type { AppLanguage, LessonProject } from '../types/lesson';

interface DailyAiUsageWidgetProps {
  uid: string;
  planTier: PlanTier;
  totalHistoricalGenerations: number;
  projects: LessonProject[];
  lang: AppLanguage;
  isDemoMode: boolean;
  onStartNewLesson: () => void;
  onOpenSettings: () => void;
}

export const DailyAiUsageWidget: React.FC<DailyAiUsageWidgetProps> = ({
  uid,
  planTier,
  totalHistoricalGenerations,
  projects,
  lang,
  isDemoMode,
  onStartNewLesson,
  onOpenSettings,
}) => {
  const isRtl = lang === 'ar';
  const [refreshTick, setRefreshTick] = useState(0);
  const [showPlanMatrix, setShowPlanMatrix] = useState(false);
  const [serverQuotaStatus, setServerQuotaStatus] = useState<TeacherQuotaStatusResponse | null>(
    null
  );

  // Listen to live AI usage updates and refresh midnight countdown every minute
  useEffect(() => {
    const handleUsageEvent = () => setRefreshTick((t) => t + 1);
    window.addEventListener(AI_USAGE_UPDATED_EVENT, handleUsageEvent);
    const interval = window.setInterval(() => setRefreshTick((t) => t + 1), 60_000);
    return () => {
      window.removeEventListener(AI_USAGE_UPDATED_EVENT, handleUsageEvent);
      window.clearInterval(interval);
    };
  }, []);

  // Sync live server-enforced daily quota per verified Gmail account (read-only; never handles keys)
  useEffect(() => {
    if (isDemoMode || !uid) {
      setServerQuotaStatus(null);
      return;
    }
    let cancelled = false;
    apiFetchTeacherQuotaStatus()
      .then((data) => {
        if (!cancelled) setServerQuotaStatus(data);
      })
      .catch(() => {
        // Keep local summary gracefully if offline
      });
    return () => {
      cancelled = true;
    };
  }, [uid, isDemoMode, refreshTick]);

  const localSummary = useMemo(
    () => computeDailyAiUsageSummary(uid, planTier, projects),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [uid, planTier, projects, refreshTick]
  );

  const summary = useMemo(() => {
    if (isDemoMode) return localSummary;
    return mergeServerQuotaIntoSummary(localSummary, serverQuotaStatus?.quota);
  }, [localSummary, serverQuotaStatus, isDemoMode]);

  const activeProviders = useMemo(
    () => (serverQuotaStatus?.providers || []).filter((p) => p.configured),
    [serverQuotaStatus]
  );

  const resetLabel = useMemo(
    () => formatTimeUntilMidnightReset(lang),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang, refreshTick]
  );

  const lessonsDepleted = summary.lessonsRemaining <= 0;
  const opsDepleted = summary.opsRemaining <= 0;
  const anyDepleted = lessonsDepleted || opsDepleted;

  const overallVisual = getQuotaMeterVisualState(summary.overallRemainingPct, anyDepleted);
  const lessonsVisual = getQuotaMeterVisualState(summary.lessonsRemainingPct, lessonsDepleted);
  const opsVisual = getQuotaMeterVisualState(summary.opsRemainingPct, opsDepleted);

  // Circular depleting gauge SVG geometry (shrinks as teacher consumes; turns solid red ring when 0)
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const remainingRatio = Math.max(
    0,
    Math.min(1, summary.overallRemainingPct / 100)
  );
  const strokeDashoffset = anyDepleted ? 0 : circumference * (1 - remainingRatio);

  const StatusIcon =
    overallVisual.level === 'abundant' ? CheckCircle2 : AlertTriangle;

  const orderedPlans = [
    PLAN_QUOTA_CONFIGS.starter,
    PLAN_QUOTA_CONFIGS.pro,
    PLAN_QUOTA_CONFIGS.institution,
  ];

  // Clear capabilities showing what the teacher can still create today with remaining balance
  const dailyCapabilities = [
    {
      id: 'lessons',
      title: isRtl ? 'دروس متكاملة' : 'Complete Lessons',
      remainingValue: summary.lessonsRemaining,
      remainingLabel: isRtl
        ? summary.lessonsRemaining > 0
          ? `متاح ${summary.lessonsRemaining} اليوم`
          : 'نفد رصيد الدروس'
        : summary.lessonsRemaining > 0
        ? `${summary.lessonsRemaining} left today`
        : 'Lessons depleted',
      usedLabel: isRtl
        ? `مُستهلك: ${summary.breakdown.lessons}`
        : `Used: ${summary.breakdown.lessons}`,
      depleted: lessonsDepleted,
    },
    {
      id: 'decks',
      title: isRtl ? 'عروض ورسوم AI' : 'Decks & Visuals',
      remainingValue: summary.opsRemaining,
      remainingLabel: isRtl
        ? summary.opsRemaining > 0
          ? `متاح حتى ${summary.opsRemaining}`
          : 'نفد الرصيد'
        : summary.opsRemaining > 0
        ? `Up to ${summary.opsRemaining} left`
        : 'Depleted',
      usedLabel: isRtl
        ? `مُستهلك: ${summary.breakdown.presentationsAndVisuals}`
        : `Used: ${summary.breakdown.presentationsAndVisuals}`,
      depleted: opsDepleted,
    },
    {
      id: 'games',
      title: isRtl ? 'مسابقات وألعاب' : 'Quizzes & Games',
      remainingValue: summary.opsRemaining,
      remainingLabel: isRtl
        ? summary.opsRemaining > 0
          ? `متاح حتى ${summary.opsRemaining}`
          : 'نفد الرصيد'
        : summary.opsRemaining > 0
        ? `Up to ${summary.opsRemaining} left`
        : 'Depleted',
      usedLabel: isRtl
        ? `مُستهلك: ${summary.breakdown.competitionsAndGames}`
        : `Used: ${summary.breakdown.competitionsAndGames}`,
      depleted: opsDepleted,
    },
    {
      id: 'reels',
      title: isRtl ? 'ريلز وصوت وتجديد' : 'Reels, Voice & Regen',
      remainingValue: summary.opsRemaining,
      remainingLabel: isRtl
        ? summary.opsRemaining > 0
          ? `متاح حتى ${summary.opsRemaining}`
          : 'نفد الرصيد'
        : summary.opsRemaining > 0
        ? `Up to ${summary.opsRemaining} left`
        : 'Depleted',
      usedLabel: isRtl
        ? `مُستهلك: ${summary.breakdown.reelsAndAudio + summary.breakdown.regenerations}`
        : `Used: ${summary.breakdown.reelsAndAudio + summary.breakdown.regenerations}`,
      depleted: opsDepleted,
    },
  ];

  return (
    <section
      id="teacher-daily-allowance"
      aria-label={isRtl ? 'مؤشر الرصيد اليومي للمعلم' : 'Teacher Daily Remaining Allowance Meter'}
      className={`bg-white dark:bg-slate-900 border ${overallVisual.cardBorderClass} rounded-2xl p-6 transition-colors`}
    >
      {/* Header Row: Title + Unboxed Metadata + Status & Primary Action */}
      <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
        <div className="space-y-1">
          <h2 className="text-base font-extrabold text-[#0B1F3A] dark:text-white">
            {isRtl ? 'مؤشر الرصيد اليومي للمعلم' : 'Teacher Daily Remaining Allowance'}
          </h2>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-[#0B1F3A] dark:text-slate-200">
              {isRtl ? summary.plan.nameAr : summary.plan.nameEn}
            </span>
            <span aria-hidden="true">·</span>
            <span>{isRtl ? summary.plan.libraryLimitAr : summary.plan.libraryLimitEn}</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 font-mono-num tabular-nums">
              <Clock className="w-3.5 h-3.5 text-slate-400" />
              <span>{resetLabel}</span>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div
            className={`inline-flex items-center gap-1.5 text-xs font-bold ${overallVisual.textClass}`}
          >
            <StatusIcon className="w-4 h-4 shrink-0" />
            <span>{isRtl ? overallVisual.labelAr : overallVisual.labelEn}</span>
            <span className="font-mono-num tabular-nums">
              ({summary.overallRemainingPct}%)
            </span>
          </div>

          <button
            type="button"
            disabled={lessonsDepleted && !isDemoMode}
            onClick={onStartNewLesson}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--brand-primary)] text-white text-xs font-bold hover:bg-[var(--brand-primary-hover)] disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
            <span>{isRtl ? 'إعداد درس جديد' : 'Prepare New Lesson'}</span>
          </button>
        </div>
      </div>

      {/* Main Visual Depleting Meter Area */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center py-5">
        {/* Radial Depleting Gauge: Overall Remaining Balance */}
        <div className="md:col-span-4 flex items-center gap-5">
          <div className="relative w-32 h-32 shrink-0 flex items-center justify-center">
            <svg
              viewBox="0 0 128 128"
              className="w-full h-full -rotate-90"
              role="img"
              aria-label={
                isRtl
                  ? `المتبقي من الرصيد اليومي ${summary.overallRemainingPct}% (${summary.lessonsRemaining} درس متبقٍ)`
                  : `${summary.overallRemainingPct}% daily balance left (${summary.lessonsRemaining} lessons remaining)`
              }
            >
              <circle
                cx="64"
                cy="64"
                r={radius}
                fill="none"
                strokeWidth="10"
                className={
                  anyDepleted
                    ? 'stroke-red-100 dark:stroke-red-950/70'
                    : 'stroke-slate-100 dark:stroke-slate-800'
                }
              />
              <circle
                cx="64"
                cy="64"
                r={radius}
                fill="none"
                strokeWidth="10"
                strokeLinecap="round"
                stroke={overallVisual.hex}
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className="transition-[stroke-dashoffset,stroke] duration-500 ease-out"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
              <span
                className={`text-2xl font-extrabold font-mono-num tabular-nums leading-none ${
                  anyDepleted
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-[#0B1F3A] dark:text-white'
                }`}
              >
                {summary.overallRemainingPct}%
              </span>
              <span
                className={`text-[11px] font-bold mt-1 ${
                  anyDepleted
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {anyDepleted
                  ? isRtl
                    ? 'نفد الرصيد'
                    : 'Depleted'
                  : isRtl
                  ? 'رصيد متبقٍ'
                  : 'remaining'}
              </span>
            </div>
          </div>

          <div className="space-y-1.5 min-w-0">
            <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100">
              {isRtl ? 'المتاح لك اليوم الآن' : 'Available For You Today'}
            </p>
            <p
              className={`text-sm font-extrabold font-mono-num tabular-nums ${
                lessonsDepleted
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-[#0B1F3A] dark:text-white'
              }`}
            >
              {isRtl
                ? `${summary.lessonsRemaining} درس متبقٍ من ${summary.lessonsLimit}`
                : `${summary.lessonsRemaining} of ${summary.lessonsLimit} lessons left`}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              {isRtl
                ? `و ${summary.opsRemaining} عملية ذكاء اصطناعي (عروض، مسابقات، ألعاب، ريلز)`
                : `Plus ${summary.opsRemaining} AI operations (decks, quizzes, games, reels)`}
            </p>
          </div>
        </div>

        {/* Depleting Linear Meters (shrink from 100% -> 0% and shift color Green -> Amber -> Orange -> Red) */}
        <div className="md:col-span-8 space-y-5 md:border-s md:border-slate-100 dark:md:border-slate-800 md:ps-6">
          {/* Bar 1: Remaining Full Lessons Today */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-[#0B1F3A] dark:text-slate-100">
                {isRtl ? 'الرصيد المتبقي للدروس المتكاملة اليوم' : 'Remaining Complete Lessons Today'}
              </span>
              <span
                className={`font-mono-num tabular-nums font-bold ${
                  lessonsDepleted
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-slate-700 dark:text-slate-200'
                }`}
              >
                {summary.lessonsRemaining} / {summary.lessonsLimit}{' '}
                <span className={`font-semibold ${lessonsVisual.textClass}`}>
                  ({summary.lessonsRemainingPct}% {isRtl ? 'متبقٍ' : 'left'})
                </span>
              </span>
            </div>
            <div
              className={`h-3 w-full rounded-full overflow-hidden transition-colors ${lessonsVisual.trackClass}`}
              role="progressbar"
              aria-label={isRtl ? 'الرصيد المتبقي للدروس' : 'Remaining lessons balance'}
              aria-valuenow={summary.lessonsRemainingPct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className={`h-full rounded-full transition-all duration-500 ${lessonsVisual.barClass}`}
                style={{
                  width: lessonsDepleted
                    ? '100%'
                    : `${Math.max(4, summary.lessonsRemainingPct)}%`,
                }}
              />
            </div>
            <p
              className={`text-[11px] ${
                lessonsDepleted
                  ? 'text-red-700 dark:text-red-400 font-semibold'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {summary.lessonsRemaining > 0
                ? isRtl
                  ? `يمكنك إعداد ${summary.lessonsRemaining} درسًا متكاملًا إضافيًا اليوم (استهلكت ${summary.lessonsUsedToday} حتى الآن).`
                  : `You can still prepare ${summary.lessonsRemaining} complete lessons today (${summary.lessonsUsedToday} used so far).`
                : isRtl
                ? 'نفد رصيد الدروس المتكاملة لهذا اليوم — سيتجدد المؤشر تلقائيًا عند منتصف الليل.'
                : 'Your daily complete-lesson balance is depleted — it resets automatically at midnight.'}
            </p>
          </div>

          {/* Bar 2: Remaining AI Operations Today (Presentations, Quizzes, Games, Reels, Voice) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-[#0B1F3A] dark:text-slate-100">
                {isRtl
                  ? 'الرصيد المتبقي للعروض والمسابقات والألعاب والريلز'
                  : 'Remaining AI Actions (Decks, Quizzes, Games, Reels)'}
              </span>
              <span
                className={`font-mono-num tabular-nums font-bold ${
                  opsDepleted
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-slate-700 dark:text-slate-200'
                }`}
              >
                {summary.opsRemaining} / {summary.opsLimit}{' '}
                <span className={`font-semibold ${opsVisual.textClass}`}>
                  ({summary.opsRemainingPct}% {isRtl ? 'متبقٍ' : 'left'})
                </span>
              </span>
            </div>
            <div
              className={`h-2.5 w-full rounded-full overflow-hidden transition-colors ${opsVisual.trackClass}`}
              role="progressbar"
              aria-label={isRtl ? 'الرصيد المتبقي للعمليات الذكية' : 'Remaining AI operations balance'}
              aria-valuenow={summary.opsRemainingPct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className={`h-full rounded-full transition-all duration-500 ${opsVisual.barClass}`}
                style={{
                  width: opsDepleted ? '100%' : `${Math.max(4, summary.opsRemainingPct)}%`,
                }}
              />
            </div>

            {/* Clean inline color-scale key */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10px] text-slate-500 dark:text-slate-400">
              <span>
                {isRtl
                  ? 'يتناقص المؤشر تلقائيًا مع كل استهلاك ويتحوّل لونه تدريجيًا إلى الأحمر عند النفاد.'
                  : 'Meter decreases with each use and shifts color gradually to red when depleted.'}
              </span>
              <div className="flex items-center gap-2.5 shrink-0">
                <span className="inline-flex items-center gap-1">
                  <span className="w-3 h-1.5 rounded-sm bg-emerald-500 inline-block" />
                  <span>{isRtl ? 'وفير' : 'Full'}</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-3 h-1.5 rounded-sm bg-amber-500 inline-block" />
                  <span>{isRtl ? 'متوسط' : 'Mid'}</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-3 h-1.5 rounded-sm bg-orange-500 inline-block" />
                  <span>{isRtl ? 'منخفض' : 'Low'}</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-3 h-1.5 rounded-sm bg-red-600 inline-block" />
                  <span>{isRtl ? 'نفد' : 'Empty'}</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* What the Teacher Can Do Today (Remaining + Used Breakdown Strip) */}
      <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col gap-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {dailyCapabilities.map((item) => (
            <div key={item.id} className="space-y-0.5">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {item.title}
              </p>
              <p
                className={`text-base font-extrabold font-mono-num tabular-nums ${
                  item.depleted
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-[#0B1F3A] dark:text-white'
                }`}
              >
                {item.remainingLabel}
              </p>
              <p className="text-[11px] font-mono-num tabular-nums text-slate-400 dark:text-slate-500">
                {item.usedLabel}
              </p>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-500 dark:text-slate-400">
            <span>
              {isRtl ? 'إجمالي التوليدات التراكمي:' : 'All-time AI generations:'}{' '}
              <strong className="font-mono-num tabular-nums text-[#0B1F3A] dark:text-slate-200">
                {totalHistoricalGenerations}
              </strong>
            </span>
            {summary.totalTokensToday > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  {isRtl ? 'وحدات المعالجة اليوم:' : 'Tokens today:'}{' '}
                  <strong className="font-mono-num tabular-nums text-[#0B1F3A] dark:text-slate-200">
                    {summary.totalTokensToday.toLocaleString()}
                  </strong>
                </span>
              </>
            )}
            {serverQuotaStatus?.aiPlatform &&
              serverQuotaStatus.aiPlatform.activeProviderId !== 'none' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {isRtl ? 'منصة الذكاء الاصطناعي النشطة:' : 'Active AI platform:'}{' '}
                    <strong className="text-[#0B1F3A] dark:text-slate-200 font-bold">
                      {serverQuotaStatus.aiPlatform.activeProviderShortName}
                    </strong>
                  </span>
                </>
              )}
            {activeProviders.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  {isRtl ? 'التبديل التلقائي بين المزودين:' : 'Auto-failover chain:'}{' '}
                  <strong className="text-[#0B1F3A] dark:text-slate-200 font-semibold">
                    {activeProviders
                      .map((p) =>
                        p.id === 'gemini'
                          ? 'Gemini'
                          : p.id === 'groq'
                          ? 'Groq'
                          : p.id === 'nvidia'
                          ? 'NVIDIA NIM'
                          : p.id === 'cohere'
                          ? 'Cohere'
                          : p.id === 'mistral'
                          ? 'Mistral'
                          : p.id === 'openrouter'
                          ? 'OpenRouter'
                          : 'OpenAI'
                      )
                      .join(isRtl ? ' ← ' : ' → ')}
                  </strong>
                </span>
              </>
            )}
            {isDemoMode && (
              <>
                <span aria-hidden="true">·</span>
                <span>{isRtl ? 'وضع المعاينة التجريبي' : 'Demo preview mode'}</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={() => setShowPlanMatrix((prev) => !prev)}
              className="inline-flex items-center gap-1 text-xs font-bold text-[#0B1F3A] dark:text-[var(--brand-accent)] hover:opacity-80 whitespace-nowrap"
            >
              <span>{isRtl ? 'مقارنة حدود الباقات' : 'Compare Plan Limits'}</span>
              {showPlanMatrix ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white whitespace-nowrap"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>{isRtl ? 'إعدادات الباقة' : 'Plan Settings'}</span>
            </button>
          </div>
        </div>

        {/* Expandable Plan Comparison Table */}
        {showPlanMatrix && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pe-4 text-start font-bold">
                    {isRtl ? 'الباقة' : 'Plan Tier'}
                  </th>
                  <th className="py-2.5 px-3 text-start font-bold">
                    {isRtl ? 'الدروس اليومية' : 'Daily Lessons'}
                  </th>
                  <th className="py-2.5 px-3 text-start font-bold">
                    {isRtl ? 'عمليات الذكاء الاصطناعي / يوم' : 'Daily AI Operations'}
                  </th>
                  <th className="py-2.5 px-3 text-start font-bold">
                    {isRtl ? 'التعليق الصوتي AI' : 'AI Voiceover'}
                  </th>
                  <th className="py-2.5 ps-3 text-start font-bold">
                    {isRtl ? 'مكتبة الدروس' : 'Lesson Library'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {orderedPlans.map((tierItem) => {
                  const isCurrent = tierItem.tier === summary.plan.tier;
                  return (
                    <tr
                      key={tierItem.tier}
                      className={
                        isCurrent
                          ? 'bg-[var(--brand-accent-soft)]/50 dark:bg-slate-800/60 font-semibold'
                          : ''
                      }
                    >
                      <td className="py-2.5 pe-4 text-[#0B1F3A] dark:text-slate-100 whitespace-nowrap">
                        {isRtl ? tierItem.nameAr : tierItem.nameEn}
                        {isCurrent && (
                          <span className="ms-2 text-[11px] font-bold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]">
                            {isRtl ? '· باقتك الحالية' : '· Current'}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono-num tabular-nums text-[#0B1F3A] dark:text-slate-200">
                        {tierItem.dailyLessonsLimit} {isRtl ? 'درس / يوم' : '/ day'}
                      </td>
                      <td className="py-2.5 px-3 font-mono-num tabular-nums text-[#0B1F3A] dark:text-slate-200">
                        {tierItem.dailyAiOpsLimit} {isRtl ? 'عملية / يوم' : '/ day'}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                        {isRtl ? tierItem.voiceRateAr : tierItem.voiceRateEn}
                      </td>
                      <td className="py-2.5 ps-3 text-slate-600 dark:text-slate-300">
                        {isRtl ? tierItem.libraryLimitAr : tierItem.libraryLimitEn}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
};
