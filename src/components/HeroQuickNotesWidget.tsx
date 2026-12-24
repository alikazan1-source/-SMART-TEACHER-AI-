import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Maximize2,
  Minimize2,
  StickyNote,
  Trash2,
} from 'lucide-react';
import type { AppLanguage } from '../types/lesson';

export interface HeroQuickNotesWidgetProps {
  lang: AppLanguage;
  value: string;
  onChange: (next: string) => void;
  onStartLessonFromNotes: (notes: string) => void;
}

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export const HeroQuickNotesWidget: React.FC<HeroQuickNotesWidgetProps> = ({
  lang,
  value,
  onChange,
  onStartLessonFromNotes,
}) => {
  const isRtl = lang === 'ar';
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);

  const trimmed = value.trim();
  const words = countWords(value);
  const hasNotes = trimmed.length > 0;
  const ArrowIcon = isRtl ? ArrowLeft : ArrowRight;

  const handleCopy = async () => {
    if (!hasNotes) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="rounded-xl border border-[#E5DEC9] dark:border-slate-800 bg-[#FCFBF6] dark:bg-slate-950/60 focus-within:border-[var(--brand-accent-strong)] dark:focus-within:border-[var(--brand-accent)] transition-colors overflow-hidden"
    >
      {/* Notepad Header */}
      <div className="px-3.5 py-2 border-b border-[#EFE9D8] dark:border-slate-800/90 flex items-center justify-between gap-2 bg-[#F8F4E8]/65 dark:bg-slate-900/70">
        <label
          htmlFor="hero-quick-notes-textarea"
          className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100 cursor-pointer select-none"
        >
          <StickyNote className="w-3.5 h-3.5 text-[#9E782B] dark:text-[#D8BA75] shrink-0" />
          <span>{isRtl ? 'مفكرة أفكار الدرس السريعة' : 'Quick Lesson Notepad'}</span>
        </label>

        <div className="flex items-center gap-1">
          {hasNotes && (
            <>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 p-2 sm:p-1 inline-flex items-center justify-center rounded-lg sm:rounded-md text-slate-500 hover:text-[#0B1F3A] dark:text-slate-400 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 active:scale-95 transition-all touch-manipulation cursor-pointer"
                title={isRtl ? 'نسخ الملاحظات' : 'Copy notes'}
                aria-label={isRtl ? 'نسخ الملاحظات' : 'Copy notes'}
              >
                {copied ? (
                  <Check className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Copy className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => onChange('')}
                className="min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 p-2 sm:p-1 inline-flex items-center justify-center rounded-lg sm:rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 active:scale-95 transition-all touch-manipulation cursor-pointer"
                title={isRtl ? 'مسح المفكرة' : 'Clear notepad'}
                aria-label={isRtl ? 'مسح المفكرة' : 'Clear notepad'}
              >
                <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 p-2 sm:p-1 inline-flex items-center justify-center rounded-lg sm:rounded-md text-slate-500 hover:text-[#0B1F3A] dark:text-slate-400 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 active:scale-95 transition-all touch-manipulation cursor-pointer"
            title={
              expanded
                ? isRtl
                  ? 'تصغير المفكرة'
                  : 'Compact notepad'
                : isRtl
                ? 'توسيع المفكرة'
                : 'Expand notepad'
            }
            aria-label={
              expanded
                ? isRtl
                  ? 'تصغير المفكرة'
                  : 'Compact notepad'
                : isRtl
                ? 'توسيع المفكرة'
                : 'Expand notepad'
            }
          >
            {expanded ? <Minimize2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" /> : <Maximize2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />}
          </button>
        </div>
      </div>

      {/* Textarea */}
      <textarea
        id="hero-quick-notes-textarea"
        rows={expanded ? 5 : 2}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={
          isRtl
            ? 'دوّن أفكارك السريعة للدرس (سؤال تمهيدي، هدف مهم، قصة أو شاهد، نشاط صفي)... وستُرفق تلقائيًا عند رفع ملف الدرس.'
            : 'Jot down immediate lesson thoughts (warm-up question, key objective, activity idea)... auto-attached when you upload a file.'
        }
        className="w-full px-3.5 py-2.5 bg-transparent text-xs sm:text-[13px] leading-relaxed text-[#0B1F3A] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none resize-none"
      />

      {/* Footer Strip */}
      <div className="px-3.5 py-1.5 border-t border-[#EFE9D8]/80 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="text-slate-500 dark:text-slate-400">
          {hasNotes ? (
            <span className="font-mono-num">
              {isRtl
                ? `${words} كلمة · تُحفظ تلقائيًا وتُرفق مع الملف`
                : `${words} ${words === 1 ? 'word' : 'words'} · Saved & auto-attached`}
            </span>
          ) : isRtl ? (
            'تُحفظ تلقائيًا في متصفحك وتُرفق فورًا عند رفع PDF'
          ) : (
            'Auto-saved locally & attached on PDF upload'
          )}
        </span>

        {hasNotes && (
          <button
            type="button"
            onClick={() => onStartLessonFromNotes(trimmed)}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 min-h-[40px] sm:min-h-0 px-3 sm:px-0 py-2 sm:py-0 rounded-lg sm:rounded-none bg-[var(--brand-primary)]/10 dark:bg-[var(--brand-accent)]/15 sm:bg-transparent font-extrabold text-[var(--brand-primary)] dark:text-[var(--brand-accent)] sm:hover:underline active:scale-[0.98] transition-all whitespace-nowrap touch-manipulation cursor-pointer"
          >
            <span>{isRtl ? 'بناء درس من هذه الأفكار' : 'Build lesson from notes'}</span>
            <ArrowIcon className="w-3.5 h-3.5 sm:w-3 sm:h-3 shrink-0" />
          </button>
        )}
      </div>
    </div>
  );
};
