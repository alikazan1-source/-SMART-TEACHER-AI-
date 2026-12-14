import React from 'react';
import { SignalHigh, SignalLow, SignalMedium } from 'lucide-react';
import type { AppLanguage } from '../types/lesson';
import {
  DIFFICULTY_LEVELS_META,
  type DifficultyLevelKey,
  normalizeDifficultyLevel,
} from '../services/questionBankExporter';

export interface QuestionDifficultySelectorProps {
  value: string | undefined;
  onChange: (next: DifficultyLevelKey) => void;
  lang: AppLanguage;
  size?: 'xs' | 'sm';
  disabled?: boolean;
  stopPropagation?: boolean;
  showLabel?: boolean;
  className?: string;
}

const ACTIVE_CLASS: Record<DifficultyLevelKey, string> = {
  easy: 'bg-emerald-700 text-white shadow-2xs',
  medium: 'bg-amber-600 text-white shadow-2xs',
  hard: 'bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-[#0B1F3A] shadow-2xs',
};

const renderDifficultyIcon = (key: DifficultyLevelKey, iconClass: string) => {
  if (key === 'easy') return <SignalLow className={iconClass} />;
  if (key === 'medium') return <SignalMedium className={iconClass} />;
  return <SignalHigh className={iconClass} />;
};

/**
 * Compact segmented difficulty level selector (Easy / Medium / Hard)
 * for individual questions inside Electronic Competition editors and Question Bank modals.
 */
export const QuestionDifficultySelector: React.FC<QuestionDifficultySelectorProps> = ({
  value,
  onChange,
  lang,
  size = 'xs',
  disabled = false,
  stopPropagation = true,
  showLabel = false,
  className = '',
}) => {
  const isRtl = lang === 'ar';
  const current = normalizeDifficultyLevel(value);
  const iconClass = size === 'sm' ? 'w-3.5 h-3.5 shrink-0' : 'w-3 h-3 shrink-0';
  const btnPadding = size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-1.5 py-0.5 text-[10.5px]';

  const handleContainerClick = (e: React.MouseEvent) => {
    if (stopPropagation) e.stopPropagation();
  };

  return (
    <div
      onClick={handleContainerClick}
      onKeyDown={(e) => {
        if (stopPropagation) e.stopPropagation();
      }}
      className={`inline-flex items-center gap-1.5 shrink-0 ${className}`}
    >
      {showLabel && (
        <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap">
          {isRtl ? 'مستوى الصعوبة:' : 'Difficulty:'}
        </span>
      )}
      <div
        role="radiogroup"
        aria-label={isRtl ? 'مستوى صعوبة السؤال' : 'Question difficulty level'}
        className="inline-flex items-center gap-0.5 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-900/80"
      >
        {DIFFICULTY_LEVELS_META.map((meta) => {
          const isActive = current === meta.key;
          const label = isRtl ? meta.labelAr : meta.labelEn;
          return (
            <button
              key={meta.key}
              type="button"
              role="radio"
              aria-checked={isActive}
              disabled={disabled}
              title={
                isRtl
                  ? `تعيين مستوى الصعوبة: ${meta.labelAr}`
                  : `Set difficulty: ${meta.labelEn}`
              }
              onClick={(e) => {
                if (stopPropagation) e.stopPropagation();
                if (!disabled && meta.key !== current) {
                  onChange(meta.key);
                }
              }}
              className={`inline-flex items-center gap-1 rounded-md font-bold transition-colors whitespace-nowrap disabled:opacity-50 ${btnPadding} ${
                isActive
                  ? ACTIVE_CLASS[meta.key]
                  : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 hover:text-[#0B1F3A] dark:hover:text-white'
              }`}
            >
              {renderDifficultyIcon(meta.key, iconClass)}
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
