import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Headphones,
  Loader2,
  Sparkles,
  Target,
} from 'lucide-react';
import type { AppLanguage, LessonProject } from '../types/lesson';
import { resolveLessonExecutiveSummary } from '../utils/lessonAudioScript';

interface LessonExecutiveSummaryBlockProps {
  project: LessonProject;
  lang: AppLanguage;
  generating?: boolean;
  canGenerateAi?: boolean;
  onGenerateAiSummary?: (project: LessonProject) => void | Promise<void>;
  onOpenAudioBriefing?: (project: LessonProject) => void;
}

export const LessonExecutiveSummaryBlock: React.FC<LessonExecutiveSummaryBlockProps> = React.memo(({
  project,
  lang,
  generating = false,
  canGenerateAi = true,
  onGenerateAiSummary,
  onOpenAudioBriefing,
}) => {
  const isRtl = lang === 'ar';
  const [expanded, setExpanded] = useState(false);

  const { summary, isAiGenerated } = useMemo(
    () => resolveLessonExecutiveSummary(project, lang),
    [project, lang]
  );

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="mt-2.5 rounded-xl border border-slate-200/85 dark:border-slate-800 bg-[#FAFBFD] dark:bg-slate-950/60 px-3.5 py-2.5 space-y-2 transition-colors"
    >
      {/* Top Row: Label + Headline + Compact Actions */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 text-[10px] font-extrabold ${
                isAiGenerated
                  ? 'text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Sparkles className="w-3 h-3 shrink-0" />
              <span>
                {isAiGenerated
                  ? isRtl
                    ? 'ملخص تنفيذي ذكي'
                    : 'Smart Executive Summary'
                  : isRtl
                  ? 'لمحة سريعة عن الدرس'
                  : 'Quick Lesson Brief'}
              </span>
            </span>
            {summary.headline && summary.headline !== project.title && (
              <>
                <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                  ·
                </span>
                <span className="text-[11px] font-bold text-[#0B1F3A] dark:text-slate-100 line-clamp-1">
                  {summary.headline}
                </span>
              </>
            )}
          </div>

          {summary.overview && (
            <p
              className={`text-xs text-slate-600 dark:text-slate-300 leading-relaxed ${
                expanded ? '' : 'line-clamp-2'
              }`}
            >
              {summary.overview}
            </p>
          )}
        </div>

        {/* Inline quick controls: Audio Listen + Generate/Refresh AI Summary + Expand */}
        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenAudioBriefing && (
            <button
              type="button"
              onClick={() => onOpenAudioBriefing(project)}
              title={isRtl ? 'استماع للتحضير أو الملخص صوتيًا (TTS)' : 'Listen to Prep / Summary Audio (TTS)'}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/70 dark:bg-indigo-950/30 text-indigo-800 dark:text-indigo-300 hover:bg-indigo-100/80 dark:hover:bg-indigo-900/50 text-[11px] font-bold transition-colors whitespace-nowrap"
            >
              <Headphones className="w-3 h-3" />
              <span>{isRtl ? 'استماع' : 'Listen'}</span>
            </button>
          )}

          {canGenerateAi && onGenerateAiSummary && !isAiGenerated && (
            <button
              type="button"
              disabled={generating}
              onClick={() => void onGenerateAiSummary(project)}
              title={isRtl ? 'توليد ملخص تنفيذي ذكي بالذكاء الاصطناعي' : 'Generate AI Executive Summary'}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 hover:bg-amber-100/80 dark:hover:bg-amber-900/50 text-[11px] font-bold transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              {generating ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Sparkles className="w-3 h-3" />
              )}
              <span>
                {generating
                  ? isRtl
                    ? 'جارٍ التوليد...'
                    : 'Generating...'
                  : isRtl
                  ? 'ملخص ذكي'
                  : 'AI Summary'}
              </span>
            </button>
          )}

          {(summary.teachingFocus || summary.overview.length > 120) && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              aria-label={expanded ? (isRtl ? 'طي الملخص' : 'Collapse') : isRtl ? 'عرض التفاصيل' : 'Expand'}
              className="p-1 rounded-md text-slate-400 hover:text-[#0B1F3A] dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
            >
              {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
      </div>

      {/* Key Highlights strip (compact inline points, zero bulky pill clutter) */}
      {summary.keyHighlights.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 border-t border-slate-200/70 dark:border-slate-800/80 text-[11px] text-slate-600 dark:text-slate-300">
          {summary.keyHighlights.slice(0, 3).map((item, idx) => (
            <span key={idx} className="inline-flex items-center gap-1 min-w-0 max-w-full">
              <span
                className="w-1.5 h-1.5 rounded-full bg-[var(--brand-accent-strong)] dark:bg-[var(--brand-accent)] shrink-0"
                aria-hidden="true"
              />
              <span className="truncate font-semibold">{item}</span>
            </span>
          ))}
        </div>
      )}

      {/* Expanded Classroom Delivery Focus */}
      {expanded && summary.teachingFocus && (
        <div className="pt-1.5 border-t border-slate-200/70 dark:border-slate-800/80 flex items-start gap-1.5 text-[11px] text-slate-700 dark:text-slate-300">
          <Target className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <span className="font-extrabold text-[#0B1F3A] dark:text-white">
              {isRtl ? 'تركيز المعلم: ' : 'Teaching Focus: '}
            </span>
            {summary.teachingFocus}
          </p>
        </div>
      )}
    </div>
  );
});

LessonExecutiveSummaryBlock.displayName = 'LessonExecutiveSummaryBlock';
