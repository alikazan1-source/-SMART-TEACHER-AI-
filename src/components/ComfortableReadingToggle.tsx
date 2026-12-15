import React from 'react';
import { BookOpen } from 'lucide-react';
import type { AppLanguage } from '../types/lesson';

export type ComfortableReadingToggleVariant = 'header' | 'workspace' | 'dark-bar' | 'sidebar';

interface ComfortableReadingToggleProps {
  enabled: boolean;
  onToggle: () => void;
  lang: AppLanguage;
  variant?: ComfortableReadingToggleVariant;
}

export const ComfortableReadingToggle: React.FC<ComfortableReadingToggleProps> = ({
  enabled,
  onToggle,
  lang,
  variant = 'workspace',
}) => {
  const isRtl = lang === 'ar';
  const label = isRtl ? 'القراءة المريحة' : 'Reading Mode';
  const tooltip = enabled
    ? isRtl
      ? 'وضع القراءة المريحة مفعّل (خط أكبر وتباعد أسطر أوسع) — انقر للإيقاف'
      : 'Comfortable Reading Mode ON (larger font & airy line spacing) — click to disable'
    : isRtl
    ? 'تفعيل وضع القراءة المريحة لتكبير خط الدروس وتوسيع تباعد الأسطر'
    : 'Enable Comfortable Reading Mode for larger lesson text and wider line spacing';

  if (variant === 'sidebar') {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        onClick={onToggle}
        title={tooltip}
        className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs font-bold transition-all duration-200 ${
          enabled
            ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
            : 'bg-white/5 border-white/10 text-slate-200 hover:bg-white/10'
        }`}
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          <BookOpen className={`w-3.5 h-3.5 shrink-0 ${enabled ? 'text-emerald-300' : 'text-[var(--brand-accent)]'}`} />
          <span className="truncate">{isRtl ? 'وضع القراءة المريحة' : 'Comfortable Reading'}</span>
        </span>
        <span
          aria-hidden="true"
          className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors duration-200 ${
            enabled ? 'bg-emerald-500' : 'bg-white/20'
          }`}
        >
          <span
            className={`inline-block h-3 w-3 rounded-full bg-white shadow-xs transition-transform duration-200 ${
              enabled
                ? isRtl
                  ? '-translate-x-3.5'
                  : 'translate-x-3.5'
                : isRtl
                ? '-translate-x-0.5'
                : 'translate-x-0.5'
            }`}
          />
        </span>
      </button>
    );
  }

  if (variant === 'dark-bar') {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        onClick={onToggle}
        title={tooltip}
        className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
          enabled
            ? 'bg-emerald-500/25 border-emerald-300/60 text-emerald-100 shadow-xs'
            : 'bg-white/[0.07] border-white/12 text-slate-100 hover:bg-white/[0.13]'
        }`}
      >
        <BookOpen className={`w-3.5 h-3.5 shrink-0 ${enabled ? 'text-emerald-300' : 'text-[#D8BA75]'}`} />
        <span>{isRtl ? 'وضع القراءة المريحة' : 'Comfortable Reading'}</span>
        <span
          aria-hidden="true"
          className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors duration-200 ${
            enabled ? 'bg-emerald-400' : 'bg-white/25'
          }`}
        >
          <span
            className={`inline-block h-3 w-3 rounded-full bg-white shadow-xs transition-transform duration-200 ${
              enabled
                ? isRtl
                  ? '-translate-x-3.5'
                  : 'translate-x-3.5'
                : isRtl
                ? '-translate-x-0.5'
                : 'translate-x-0.5'
            }`}
          />
        </span>
      </button>
    );
  }

  const isHeader = variant === 'header';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      onClick={onToggle}
      title={tooltip}
      aria-label={isRtl ? 'تبديل وضع القراءة المريحة' : 'Toggle Comfortable Reading Mode'}
      className={`inline-flex items-center gap-2 rounded-lg border text-xs font-bold transition-all duration-200 whitespace-nowrap shrink-0 ${
        isHeader ? 'px-2.5 min-h-[38px] sm:min-h-0 py-1.5' : 'px-3 py-1.5'
      } ${
        enabled
          ? 'border-emerald-500/70 bg-emerald-50 text-emerald-900 dark:border-emerald-500/60 dark:bg-emerald-950/60 dark:text-emerald-200 shadow-xs'
          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[#0B1F3A] dark:text-slate-100 hover:border-emerald-400/60 hover:bg-slate-50 dark:hover:bg-slate-700/80'
      }`}
    >
      <BookOpen
        className={`w-3.5 h-3.5 shrink-0 transition-colors ${
          enabled
            ? 'text-emerald-600 dark:text-emerald-400'
            : 'text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]'
        }`}
      />
      <span className={isHeader ? 'hidden xl:inline' : 'inline'}>{label}</span>
      <span
        aria-hidden="true"
        className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors duration-200 ${
          enabled ? 'bg-emerald-600 dark:bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
        }`}
      >
        <span
          className={`inline-block h-3 w-3 rounded-full bg-white shadow-xs transition-transform duration-200 ${
            enabled
              ? isRtl
                ? '-translate-x-3.5'
                : 'translate-x-3.5'
              : isRtl
              ? '-translate-x-0.5'
              : 'translate-x-0.5'
          }`}
        />
      </span>
    </button>
  );
};
