import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Gauge } from 'lucide-react';
import {
  AI_USAGE_UPDATED_EVENT,
  computeDailyAiUsageSummary,
  getQuotaMeterVisualState,
  mergeServerQuotaIntoSummary,
  type PlanTier,
} from '../services/aiUsageService';
import {
  apiFetchTeacherQuotaStatus,
  type TeacherQuotaStatusResponse,
} from '../services/apiClient';
import type { AppLanguage, LessonProject } from '../types/lesson';

interface TeacherSidebarAllowanceMeterProps {
  uid: string;
  planTier: PlanTier;
  projects: LessonProject[];
  lang: AppLanguage;
  isDemoMode: boolean;
  variant?: 'sidebar' | 'banner';
  onClick?: () => void;
}

/**
 * Compact live depleting daily allowance meter placed inside the site primary banner
 * (or sidebar fallback). Shrinks and transitions Green -> Amber -> Orange -> Red
 * as the teacher consumes daily lessons and AI operations.
 */
export const TeacherSidebarAllowanceMeter: React.FC<TeacherSidebarAllowanceMeterProps> = ({
  uid,
  planTier,
  projects,
  lang,
  isDemoMode,
  variant = 'sidebar',
  onClick,
}) => {
  const isRtl = lang === 'ar';
  const [refreshTick, setRefreshTick] = useState(0);
  const [serverQuotaStatus, setServerQuotaStatus] = useState<TeacherQuotaStatusResponse | null>(
    null
  );

  useEffect(() => {
    const handleUsageEvent = () => setRefreshTick((t) => t + 1);
    window.addEventListener(AI_USAGE_UPDATED_EVENT, handleUsageEvent);
    const interval = window.setInterval(() => setRefreshTick((t) => t + 1), 60_000);
    return () => {
      window.removeEventListener(AI_USAGE_UPDATED_EVENT, handleUsageEvent);
      window.clearInterval(interval);
    };
  }, []);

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

  const summary = useMemo(() => {
    const local = computeDailyAiUsageSummary(uid, planTier, projects);
    if (isDemoMode) return local;
    return mergeServerQuotaIntoSummary(local, serverQuotaStatus?.quota);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, planTier, projects, isDemoMode, serverQuotaStatus, refreshTick]);

  const isDepleted = summary.lessonsRemaining <= 0 || summary.opsRemaining <= 0;
  const visual = getQuotaMeterVisualState(summary.overallRemainingPct, isDepleted);

  const isBanner = variant === 'banner';

  return (
    <button
      type="button"
      onClick={onClick}
      title={
        isRtl
          ? 'انقر لعرض تفاصيل رصيدك اليومي المتبقي من الدروس والعمليات'
          : 'Click to view your full daily remaining allowance'
      }
      className={`${
        isBanner
          ? 'w-auto min-w-[196px] sm:min-w-[218px] max-w-[260px] rounded-xl border px-2.5 sm:px-3 py-1.5 min-h-[42px] sm:min-h-0 text-start transition-colors space-y-1 cursor-pointer shrink-0'
          : 'mt-2 w-full rounded-lg border px-2.5 py-2 text-start transition-colors space-y-1.5 cursor-pointer'
      } ${visual.sidebarCardClass}`}
    >
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="inline-flex items-center gap-1.5 font-bold text-white truncate">
          {isDepleted || visual.level === 'critical' ? (
            <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
          ) : (
            <Gauge className={`w-3.5 h-3.5 shrink-0 ${visual.sidebarTextClass}`} />
          )}
          <span className="truncate">
            {isRtl ? 'رصيدك اليومي المتاح' : 'Daily Balance Left'}
          </span>
        </span>
        <span
          className={`font-mono-num tabular-nums font-extrabold shrink-0 ${visual.sidebarTextClass}`}
        >
          {isDepleted
            ? isRtl
              ? '0% · نفد'
              : '0% · Empty'
            : `${summary.overallRemainingPct}%`}
        </span>
      </div>

      {/* Depleting bar: shrinks as teacher consumes; turns solid red warning bar when depleted */}
      <div
        className={`${isBanner ? 'h-1.5' : 'h-2'} w-full rounded-full overflow-hidden ${
          isDepleted ? 'bg-red-600/80 ring-1 ring-red-400' : 'bg-white/15'
        }`}
        role="progressbar"
        aria-label={isRtl ? 'نسبة الرصيد اليومي المتبقي' : 'Remaining daily balance percentage'}
        aria-valuenow={summary.overallRemainingPct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        {!isDepleted && (
          <div
            className={`h-full rounded-full transition-all duration-300 ${visual.sidebarBarClass}`}
            style={{ width: `${Math.max(4, summary.overallRemainingPct)}%` }}
          />
        )}
      </div>

      {/* What the teacher can still do today */}
      <div className="flex items-center justify-between gap-1.5 text-[10px] text-slate-200/90 font-mono-num tabular-nums whitespace-nowrap">
        <span className={summary.lessonsRemaining <= 0 ? 'text-red-300 font-bold' : ''}>
          {isRtl
            ? `متبقٍ ${summary.lessonsRemaining}/${summary.lessonsLimit} درس`
            : `${summary.lessonsRemaining}/${summary.lessonsLimit} lessons`}
        </span>
        <span aria-hidden="true" className="text-white/30">
          ·
        </span>
        <span className={summary.opsRemaining <= 0 ? 'text-red-300 font-bold' : ''}>
          {isRtl
            ? `${summary.opsRemaining}/${summary.opsLimit} نشاط AI`
            : `${summary.opsRemaining}/${summary.opsLimit} AI ops`}
        </span>
      </div>
    </button>
  );
};

interface TeacherDirectoryAllowanceCellProps {
  lessonsUsed: number;
  lessonsLimit: number;
  opsUsed: number;
  opsLimit: number;
  lang: AppLanguage;
}

/**
 * Compact depleting daily balance meter rendered inside every teacher's row
 * in the Admin Teacher Directory table.
 */
export const TeacherDirectoryAllowanceCell: React.FC<TeacherDirectoryAllowanceCellProps> = ({
  lessonsUsed,
  lessonsLimit,
  opsUsed,
  opsLimit,
  lang,
}) => {
  const isRtl = lang === 'ar';
  const safeLessonsLimit = Math.max(1, lessonsLimit);
  const safeOpsLimit = Math.max(1, opsLimit);
  const lessonsRemaining = Math.max(0, safeLessonsLimit - lessonsUsed);
  const opsRemaining = Math.max(0, safeOpsLimit - opsUsed);
  const lessonsRemainingPct = Math.round((lessonsRemaining / safeLessonsLimit) * 100);
  const opsRemainingPct = Math.round((opsRemaining / safeOpsLimit) * 100);
  const isDepleted = lessonsRemaining <= 0 || opsRemaining <= 0;
  const remainingPct = isDepleted ? 0 : Math.min(lessonsRemainingPct, opsRemainingPct);
  const visual = getQuotaMeterVisualState(remainingPct, isDepleted);

  return (
    <div className="min-w-[168px] max-w-[215px] space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className={`inline-flex items-center gap-1 font-bold ${visual.textClass}`}>
          {isDepleted || visual.level === 'critical' ? (
            <AlertTriangle className="w-3 h-3 shrink-0" />
          ) : (
            <CheckCircle2 className="w-3 h-3 shrink-0" />
          )}
          <span className="truncate">{isRtl ? visual.labelAr : visual.labelEn}</span>
        </span>
        <span className={`font-mono-num tabular-nums font-extrabold shrink-0 ${visual.textClass}`}>
          {remainingPct}%
        </span>
      </div>

      <div
        className={`h-2 w-full rounded-full overflow-hidden ${visual.trackClass}`}
        role="progressbar"
        aria-valuenow={remainingPct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${visual.barClass}`}
          style={{ width: isDepleted ? '100%' : `${Math.max(4, remainingPct)}%` }}
        />
      </div>

      <p className="text-[10px] text-slate-500 dark:text-slate-400 font-mono-num tabular-nums whitespace-nowrap">
        {isRtl
          ? `متبقٍ ${lessonsRemaining}/${safeLessonsLimit} درس · ${opsRemaining}/${safeOpsLimit} عملية`
          : `${lessonsRemaining}/${safeLessonsLimit} lessons · ${opsRemaining}/${safeOpsLimit} ops`}
      </p>
    </div>
  );
};
