import React from 'react';
import {
  Check,
  ClipboardCheck,
  FileText,
  Gamepad2,
  Layers,
  Presentation,
  Sparkles,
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

export interface LessonOutputsSelectorProps {
  value: RequestedLessonOutput[];
  onChange: (next: RequestedLessonOutput[]) => void;
  lang: AppLanguage;
  disabled?: boolean;
  stepBadge?: string;
}

const OUTPUT_ICON: Record<RequestedLessonOutput, React.ComponentType<{ className?: string }>> = {
  plan: FileText,
  presentation: Presentation,
  questions: ClipboardCheck,
  game: Gamepad2,
};

export const LessonOutputsSelector: React.FC<LessonOutputsSelectorProps> = ({
  value,
  onChange,
  lang,
  disabled = false,
  stepBadge,
}) => {
  const isRtl = lang === 'ar';
  const allSelected = isAllOutputsSelected(value);

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          {stepBadge ? (
            <span className="w-7 h-7 rounded-lg bg-[#0B1F3A] text-[#D8BA75] font-mono-num text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5">
              {stepBadge}
            </span>
          ) : (
            <div className="w-8 h-8 rounded-xl bg-[#0B1F3A] text-[#D8BA75] flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4" />
            </div>
          )}
          <div>
            <h2 className="text-base font-bold text-[#0B1F3A] dark:text-slate-100">
              {isRtl
                ? 'اختر ماذا تريد توليده من ملف الدرس'
                : 'Choose Exactly What to Generate'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isRtl
                ? 'اختر عنصرًا واحدًا فقط لسرعة فائقة، أو ادمج أكثر من عنصر، أو اختر «الحزمة الكاملة» لتوليد الجميع معًا.'
                : 'Pick a single deliverable for fastest results, combine several, or choose Full Package to generate everything at once.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange([...ALL_LESSON_OUTPUTS])}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold border transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
            allSelected
              ? 'bg-[#0B1F3A] text-white border-[#0B1F3A] shadow-xs'
              : 'bg-[#FBF8F1] dark:bg-slate-800 text-[#0B1F3A] dark:text-slate-100 border-[#C6A253]/70 hover:border-[#0B1F3A]'
          }`}
        >
          <Sparkles className={`w-3.5 h-3.5 ${allSelected ? 'text-[#D8BA75]' : 'text-[#A58032]'}`} />
          <span>{isRtl ? 'كلها (الحزمة الكاملة)' : 'All (Full Package)'}</span>
          {allSelected && <Check className="w-3.5 h-3.5 text-[#D8BA75]" />}
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {LESSON_OUTPUT_OPTIONS.map((opt) => {
          const Icon = OUTPUT_ICON[opt.id];
          const isChecked = value.includes(opt.id);
          const isExclusiveFocus = !allSelected && isChecked;
          return (
            <button
              key={opt.id}
              type="button"
              disabled={disabled}
              aria-pressed={isChecked}
              onClick={() => onChange(toggleRequestedOutput(value, opt.id))}
              className={`group text-start p-3.5 rounded-xl border transition-all space-y-2 disabled:opacity-50 ${
                isExclusiveFocus
                  ? 'border-[#0B1F3A] dark:border-[#C6A253] bg-[#F5F8FC] dark:bg-slate-800/90 ring-1 ring-[#0B1F3A]/15 dark:ring-[#C6A253]/30'
                  : isChecked
                  ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/45 dark:bg-emerald-950/20 hover:border-[#0B1F3A] dark:hover:border-[#C6A253]'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/50 hover:border-[#C6A253]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                    isChecked
                      ? 'bg-[#0B1F3A] text-[#D8BA75]'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 group-hover:text-[#0B1F3A] dark:group-hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <span
                  className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                    isChecked
                      ? 'bg-emerald-700 border-emerald-700 text-white'
                      : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                  }`}
                >
                  {isChecked && <Check className="w-3.5 h-3.5" />}
                </span>
              </div>

              <div className="space-y-1">
                <p className="text-xs sm:text-[13px] font-extrabold text-[#0B1F3A] dark:text-slate-100 leading-snug">
                  {isRtl ? opt.titleAr : opt.titleEn}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  {isRtl ? opt.descAr : opt.descEn}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500 dark:text-slate-400">
        <span>
          {allSelected
            ? isRtl
              ? 'الوضع الحالي: توليد الحزمة الكاملة (اضغط على أي بطاقة لاختيارها بمفردها فورًا).'
              : 'Mode: Full Package (click any card to select only that deliverable in one click).'
            : isRtl
            ? `المختار حاليًا: ${value.length} من ${ALL_LESSON_OUTPUTS.length} — يمكنك إضافة مخرجات أخرى في أي وقت لاحقًا من داخل المشروع.`
            : `Selected: ${value.length} of ${ALL_LESSON_OUTPUTS.length} — you can always generate additional outputs later inside the project.`}
        </span>
        {!allSelected && (
          <span className="font-bold text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
            {isRtl ? 'توليد مخصّص وسريع' : 'Fast focused generation'}
          </span>
        )}
      </div>
    </section>
  );
};
