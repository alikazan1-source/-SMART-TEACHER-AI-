import React from 'react';
import { BookOpen, FileQuestion, Presentation } from 'lucide-react';
import type { AppLanguage } from '../types/lesson';

interface DashboardHeaderStatsWidgetProps {
  lang: AppLanguage;
  totalLessons: number;
  completedPresentations: number;
  totalQuestions: number;
  variant?: 'header' | 'strip';
  onNavigate?: (target: 'library' | 'presentations' | 'questions') => void;
}

export const DashboardHeaderStatsWidget: React.FC<DashboardHeaderStatsWidgetProps> = ({
  lang,
  totalLessons,
  completedPresentations,
  totalQuestions,
  variant = 'header',
  onNavigate,
}) => {
  const isRtl = lang === 'ar';

  const items: Array<{
    id: 'library' | 'presentations' | 'questions';
    label: string;
    shortLabel: string;
    value: number;
    icon: React.ReactNode;
    accentClass: string;
    title: string;
  }> = [
    {
      id: 'library',
      label: isRtl ? 'الدروس' : 'Lessons',
      shortLabel: isRtl ? 'دروس' : 'Les.',
      value: totalLessons,
      icon: <BookOpen className="w-3.5 h-3.5 text-[var(--brand-primary)] dark:text-[var(--brand-accent)] shrink-0" />,
      accentClass: 'text-[#0B1F3A] dark:text-white',
      title: isRtl ? `إجمالي الدروس: ${totalLessons} — فتح المكتبة` : `Total lessons: ${totalLessons} — Open library`,
    },
    {
      id: 'presentations',
      label: isRtl ? 'عروض مكتملة' : 'Presentations',
      shortLabel: isRtl ? 'عروض' : 'Decks',
      value: completedPresentations,
      icon: <Presentation className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />,
      accentClass: 'text-[#0B1F3A] dark:text-white',
      title: isRtl
        ? `العروض التقديمية المكتملة: ${completedPresentations}`
        : `Completed presentations: ${completedPresentations}`,
    },
    {
      id: 'questions',
      label: isRtl ? 'بنك الأسئلة' : 'Question Bank',
      shortLabel: isRtl ? 'أسئلة' : 'Q-Bank',
      value: totalQuestions,
      icon: <FileQuestion className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />,
      accentClass: 'text-emerald-800 dark:text-emerald-300',
      title: isRtl
        ? `إجمالي الأسئلة في بنك الأسئلة: ${totalQuestions}`
        : `Total question bank items: ${totalQuestions}`,
    },
  ];

  if (variant === 'strip') {
    return (
      <div
        role="region"
        aria-label={isRtl ? 'ملخص إحصائيات لوحة التحكم' : 'Dashboard summary statistics'}
        className="xl:hidden grid grid-cols-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-x rtl:divide-x-reverse divide-slate-200 dark:divide-slate-800 overflow-hidden"
      >
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onNavigate?.(item.id)}
            title={item.title}
            className="flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 px-2 py-3 sm:py-2.5 min-h-[56px] sm:min-h-[48px] text-center hover:bg-slate-50 dark:hover:bg-slate-800/70 active:bg-slate-100 dark:active:bg-slate-800 active:scale-[0.98] transition-all touch-manipulation cursor-pointer"
          >
            <div className="inline-flex items-center gap-1.5">
              {item.icon}
              <span className={`text-sm font-extrabold font-mono-num tabular-nums ${item.accentClass}`}>
                {item.value}
              </span>
            </div>
            <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate max-w-full">
              {item.label}
            </span>
          </button>
        ))}
      </div>
    );
  }

  return (
    <div
      role="region"
      aria-label={isRtl ? 'ملخص إحصائيات لوحة التحكم' : 'Dashboard summary statistics'}
      className="hidden xl:inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700/80 bg-[#F7F9FC] dark:bg-slate-800/80 divide-x rtl:divide-x-reverse divide-slate-200 dark:divide-slate-700 overflow-hidden shrink-0"
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => onNavigate?.(item.id)}
          title={item.title}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs transition-colors duration-150 hover:bg-white dark:hover:bg-slate-700/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--brand-primary)] whitespace-nowrap shrink-0"
        >
          {item.icon}
          <span className={`font-extrabold font-mono-num tabular-nums ${item.accentClass}`}>
            {item.value}
          </span>
          <span className="hidden 2xl:inline text-[11px] font-medium text-slate-600 dark:text-slate-300">
            {item.label}
          </span>
          <span className="2xl:hidden text-[11px] font-medium text-slate-600 dark:text-slate-300">
            {item.shortLabel}
          </span>
        </button>
      ))}
    </div>
  );
};
