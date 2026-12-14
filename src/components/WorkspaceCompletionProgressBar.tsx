import React, { useState } from 'react';
import { CheckCircle2, ChevronDown, Circle, Layers } from 'lucide-react';
import type { AppLanguage } from '../types/lesson';
import type { LessonModuleId, ProjectReadinessSummary } from '../services/moduleReadiness';

interface WorkspaceCompletionProgressBarProps {
  readiness: ProjectReadinessSummary;
  activeTab: string;
  lang: AppLanguage;
  onSelectModule: (moduleId: LessonModuleId) => void;
}

function getCompletionVisualTone(percent: number) {
  if (percent >= 85) {
    return {
      barClass: 'bg-emerald-600 dark:bg-emerald-500',
      segmentReadyClass: 'bg-emerald-600 dark:bg-emerald-500 hover:bg-emerald-500',
      percentTextClass: 'text-emerald-700 dark:text-emerald-400',
      statusAr: percent === 100 ? 'جميع الوحدات مكتملة' : 'جاهزية عالية جدًا',
      statusEn: percent === 100 ? 'All modules complete' : 'Nearly complete',
    };
  }
  if (percent >= 55) {
    return {
      barClass: 'bg-[#0B1F3A] dark:bg-[#C6A253]',
      segmentReadyClass: 'bg-[#0B1F3A] dark:bg-[#C6A253] hover:opacity-90',
      percentTextClass: 'text-[#0B1F3A] dark:text-[#E5C87B]',
      statusAr: 'جاهز للتدريس مع وحدات قابلة للإضافة',
      statusEn: 'Class-ready with optional modules left',
    };
  }
  if (percent >= 30) {
    return {
      barClass: 'bg-amber-500 dark:bg-amber-400',
      segmentReadyClass: 'bg-amber-500 dark:bg-amber-400 hover:bg-amber-400',
      percentTextClass: 'text-amber-700 dark:text-amber-400',
      statusAr: 'قيد الاستكمال',
      statusEn: 'In progress',
    };
  }
  return {
    barClass: 'bg-rose-500 dark:bg-rose-400',
    segmentReadyClass: 'bg-rose-500 dark:bg-rose-400 hover:bg-rose-400',
    percentTextClass: 'text-rose-700 dark:text-rose-400',
    statusAr: 'يحتاج تفعيل وحدات إضافية',
    statusEn: 'Needs more modules',
  };
}

/**
 * Dynamic visual progress bar inside the Lesson Workspace header.
 * Displays live overall module completion percentage, an interactive segmented bar
 * linked to each workspace module, and an expandable module checklist.
 */
export const WorkspaceCompletionProgressBar: React.FC<WorkspaceCompletionProgressBarProps> = ({
  readiness,
  activeTab,
  lang,
  onSelectModule,
}) => {
  const isRtl = lang === 'ar';
  const [expanded, setExpanded] = useState(false);

  const clampedPercent = Math.max(0, Math.min(100, Math.round(readiness.percent)));
  const tone = getCompletionVisualTone(clampedPercent);
  const pendingCount = Math.max(0, readiness.totalCount - readiness.readyCount);

  return (
    <div
      className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5"
      aria-label={isRtl ? 'شريط اكتمال وحدات الدرس' : 'Lesson module completion progress'}
    >
      {/* Top Row: Label, Counter, Percentage & Expand Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
            <Layers className="w-3.5 h-3.5 text-[#A58032] dark:text-[#D8BA75] shrink-0" />
            <span>{isRtl ? 'اكتمال وحدات الدرس' : 'Module Completion'}</span>
          </span>
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            · {isRtl ? tone.statusAr : tone.statusEn}
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 font-mono-num tabular-nums">
            {isRtl
              ? `${readiness.readyCount} من ${readiness.totalCount} وحدات`
              : `${readiness.readyCount}/${readiness.totalCount} modules`}
          </span>
          <span
            className={`text-sm sm:text-base font-extrabold font-mono-num tabular-nums ${tone.percentTextClass}`}
          >
            {clampedPercent}%
          </span>
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-800 text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200 hover:border-[#C6A253] transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>
              {expanded
                ? isRtl
                  ? 'إخفاء التفاصيل'
                  : 'Hide Details'
                : pendingCount > 0
                ? isRtl
                  ? `عرض (${pendingCount} متبقي)`
                  : `Details (${pendingCount} left)`
                : isRtl
                ? 'التفاصيل'
                : 'Details'}
            </span>
            <ChevronDown
              className={`w-3 h-3 transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`}
            />
          </button>
        </div>
      </div>

      {/* Continuous Animated Progress Bar + Interactive Per-Module Segmented Strip */}
      <div className="space-y-1.5">
        <div
          role="progressbar"
          aria-valuenow={clampedPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={
            isRtl
              ? `اكتمال وحدات الدرس ${clampedPercent} بالمئة`
              : `Overall lesson module completion ${clampedPercent} percent`
          }
          className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
        >
          <div
            className={`h-full rounded-full transition-all duration-500 ease-out ${tone.barClass}`}
            style={{ width: `${clampedPercent}%` }}
          />
        </div>

        {/* Interactive Segmented Module Bar (1 clickable segment per lesson module) */}
        <div
          className="grid gap-1"
          style={{ gridTemplateColumns: `repeat(${Math.max(1, readiness.modules.length)}, minmax(0, 1fr))` }}
        >
          {readiness.modules.map((mod) => {
            const isCurrent = activeTab === mod.id;
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => onSelectModule(mod.id)}
                title={`${mod.title} — ${mod.readyLabel} (${mod.metric})`}
                aria-label={`${mod.title}: ${mod.readyLabel}`}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  mod.ready
                    ? tone.segmentReadyClass
                    : 'bg-slate-200 dark:bg-slate-700/80 hover:bg-slate-300 dark:hover:bg-slate-600'
                } ${
                  isCurrent
                    ? 'ring-2 ring-offset-1 ring-[#C6A253] dark:ring-offset-slate-900 scale-y-125'
                    : ''
                }`}
              />
            );
          })}
        </div>
      </div>

      {/* Expandable Interactive Module Checklist */}
      {expanded && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1.5">
          {readiness.modules.map((mod) => {
            const isCurrent = activeTab === mod.id;
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => onSelectModule(mod.id)}
                className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-start transition-colors cursor-pointer ${
                  isCurrent
                    ? 'border-[#0B1F3A] dark:border-[#D8BA75] bg-[#F7F9FC] dark:bg-slate-800'
                    : mod.ready
                    ? 'border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 hover:border-emerald-300'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 hover:border-[#C6A253]'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  {mod.ready ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <Circle className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600 shrink-0" />
                  )}
                  <span className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100 truncate">
                    {mod.title}
                  </span>
                </span>
                <span
                  className={`text-[10px] font-bold shrink-0 whitespace-nowrap ${
                    mod.ready
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {mod.readyLabel}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
