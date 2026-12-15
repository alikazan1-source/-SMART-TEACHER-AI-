import React from 'react';
import {
  Bot,
  Check,
  Clapperboard,
  ClipboardList,
  Gamepad2,
  HelpCircle,
  Layers,
  Network,
  Presentation,
  Sparkles,
  SquareStack,
  Trophy,
} from 'lucide-react';
import {
  ALL_LESSON_OUTPUTS,
  type AppLanguage,
  type RequestedLessonOutput,
} from '../types/lesson';
import {
  isAllOutputsSelected,
  LESSON_OUTPUT_OPTIONS,
  toggleRequestedOutput,
} from '../utils/lessonOutputsHelper';

interface LessonOutputsSelectorProps {
  value: RequestedLessonOutput[];
  onChange: (next: RequestedLessonOutput[]) => void;
  lang: AppLanguage;
  compact?: boolean;
  disabled?: boolean;
  stepBadge?: string;
}

const OUTPUT_ICON: Record<RequestedLessonOutput, React.ComponentType<{ className?: string }>> = {
  plan: ClipboardList,
  assistant: Bot,
  interactive: Sparkles,
  presentation: Presentation,
  flashcards: SquareStack,
  mindmap: Network,
  competition: Trophy,
  game: Gamepad2,
  reel: Clapperboard,
  questions: HelpCircle,
};

const ACCENT_ACTIVE_CLASSES: Record<string, string> = {
  emerald:
    'border-emerald-500 bg-emerald-50/90 dark:bg-emerald-950/35 text-emerald-900 dark:text-emerald-100 ring-1 ring-emerald-400/50',
  teal:
    'border-teal-500 bg-teal-50/90 dark:bg-teal-950/35 text-teal-900 dark:text-teal-100 ring-1 ring-teal-400/50',
  sky:
    'border-sky-500 bg-sky-50/90 dark:bg-sky-950/35 text-sky-900 dark:text-sky-100 ring-1 ring-sky-400/50',
  indigo:
    'border-indigo-500 bg-indigo-50/90 dark:bg-indigo-950/35 text-indigo-900 dark:text-indigo-100 ring-1 ring-indigo-400/50',
  cyan:
    'border-cyan-500 bg-cyan-50/90 dark:bg-cyan-950/35 text-cyan-900 dark:text-cyan-100 ring-1 ring-cyan-400/50',
  blue:
    'border-blue-500 bg-blue-50/90 dark:bg-blue-950/35 text-blue-900 dark:text-blue-100 ring-1 ring-blue-400/50',
  amber:
    'border-amber-500 bg-amber-50/90 dark:bg-amber-950/35 text-amber-900 dark:text-amber-100 ring-1 ring-amber-400/50',
  violet:
    'border-violet-500 bg-violet-50/90 dark:bg-violet-950/35 text-violet-900 dark:text-violet-100 ring-1 ring-violet-400/50',
  rose:
    'border-rose-500 bg-rose-50/90 dark:bg-rose-950/35 text-rose-900 dark:text-rose-100 ring-1 ring-rose-400/50',
  orange:
    'border-orange-500 bg-orange-50/90 dark:bg-orange-950/35 text-orange-900 dark:text-orange-100 ring-1 ring-orange-400/50',
};

const ICON_ACTIVE_CLASSES: Record<string, string> = {
  emerald: 'bg-emerald-600 text-white',
  teal: 'bg-teal-600 text-white',
  sky: 'bg-sky-600 text-white',
  indigo: 'bg-indigo-600 text-white',
  cyan: 'bg-cyan-600 text-white',
  blue: 'bg-blue-600 text-white',
  amber: 'bg-amber-600 text-white',
  violet: 'bg-violet-600 text-white',
  rose: 'bg-rose-600 text-white',
  orange: 'bg-orange-600 text-white',
};

export const LessonOutputsSelector: React.FC<LessonOutputsSelectorProps> = ({
  value,
  onChange,
  lang,
  compact = false,
  disabled = false,
  stepBadge,
}) => {
  const isRtl = lang === 'ar';
  const allSelected = isAllOutputsSelected(value);

  return (
    <div
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/90 p-4 space-y-3"
      dir={isRtl ? 'rtl' : 'ltr'}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          {stepBadge ? (
            <span className="w-7 h-7 rounded-lg bg-[#0B1F3A] text-[#D8BA75] font-mono-num text-xs font-extrabold flex items-center justify-center shrink-0">
              {stepBadge}
            </span>
          ) : (
            <div className="w-8 h-8 rounded-xl bg-navy/10 dark:bg-gold/15 text-navy dark:text-gold flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4" />
            </div>
          )}
          <div>
            <h4 className="text-sm font-black text-slate-900 dark:text-white">
              {isRtl ? 'ماذا تريد أن تُنتج المنصة من هذا الدرس؟' : 'What should the platform generate?'}
            </h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isRtl
                ? 'اختر مخرجاً واحداً بدقة (من بين 10 أدوات) أو عدة مخرجات معاً أو الحزمة الكاملة'
                : 'Pick one exact deliverable (out of 10 tools), combine several, or generate the full suite'}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange([...ALL_LESSON_OUTPUTS])}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold border transition-all disabled:opacity-50 ${
            allSelected
              ? 'bg-navy text-white border-navy shadow-sm dark:bg-gold dark:text-navy dark:border-gold'
              : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-navy/40'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          {isRtl ? 'كلها (الحزمة الكاملة — 10 مخرجات)' : 'All (Full Suite — 10 Tools)'}
          {allSelected && <Check className="w-3.5 h-3.5" />}
        </button>
      </div>

      <div
        className={`grid gap-2.5 ${
          compact
            ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-5'
            : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-5'
        }`}
      >
        {LESSON_OUTPUT_OPTIONS.map((opt) => {
          const Icon = OUTPUT_ICON[opt.id];
          const isChecked = value.includes(opt.id);
          const activeCardCls = ACCENT_ACTIVE_CLASSES[opt.accent] || ACCENT_ACTIVE_CLASSES.emerald;
          const activeIconCls = ICON_ACTIVE_CLASSES[opt.accent] || ICON_ACTIVE_CLASSES.emerald;

          return (
            <button
              key={opt.id}
              type="button"
              disabled={disabled}
              onClick={() => onChange(toggleRequestedOutput(value, opt.id))}
              aria-pressed={isChecked}
              className={`group text-start rounded-xl border p-3 transition-all flex flex-col justify-between gap-2 disabled:opacity-50 ${
                isChecked
                  ? activeCardCls
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-white dark:hover:bg-slate-900'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                    isChecked
                      ? activeIconCls
                      : 'bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <span
                  className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-all ${
                    isChecked
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-transparent'
                      : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                  }`}
                >
                  {isChecked && <Check className="w-3.5 h-3.5" />}
                </span>
              </div>

              <div className="space-y-1">
                <div className="text-xs font-black leading-snug">
                  {isRtl ? opt.labelAr : opt.labelEn}
                </div>
                {!compact && (
                  <p className="text-[11px] leading-relaxed opacity-80 line-clamp-2">
                    {isRtl ? opt.descriptionAr : opt.descriptionEn}
                  </p>
                )}
              </div>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500 dark:text-slate-400">
        <span>
          {allSelected
            ? isRtl
              ? 'سيتم إعداد جميع المخرجات الـ 10 معاً (ويمكنك النقر على أي بطاقة لاختيارها وحدها فوراً).'
              : 'All 10 deliverables will be generated together (click any single card to focus on it immediately).'
            : isRtl
            ? `المختار حالياً: ${value.length} من ${ALL_LESSON_OUTPUTS.length} — وسيُفتح التبويب المختار تلقائياً فور الجاهزية.`
            : `Selected: ${value.length} of ${ALL_LESSON_OUTPUTS.length} — your selected workspace tab opens automatically when ready.`}
        </span>
        {!allSelected && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange([...ALL_LESSON_OUTPUTS])}
            className="text-navy dark:text-gold font-bold hover:underline"
          >
            {isRtl ? 'تحديد الكل' : 'Select All'}
          </button>
        )}
      </div>
    </div>
  );
};
