import React from 'react';
import { SignalLow, SignalMedium, SignalHigh, SlidersHorizontal } from 'lucide-react';
import type { AppLanguage } from '../types/lesson';
import {
  DIFFICULTY_LEVELS_META,
  type DifficultyLevelKey,
} from '../services/questionBankExporter';

export interface DifficultyFilterBarProps {
  value: 'all' | DifficultyLevelKey;
  onChange: (next: 'all' | DifficultyLevelKey) => void;
  counts: Record<DifficultyLevelKey, number>;
  lang: AppLanguage;
  compact?: boolean;
  showLabel?: boolean;
}

const LEVEL_ICONS: Record<DifficultyLevelKey, React.ReactNode> = {
  easy: <SignalLow className="w-3.5 h-3.5 shrink-0" />,
  medium: <SignalMedium className="w-3.5 h-3.5 shrink-0" />,
  hard: <SignalHigh className="w-3.5 h-3.5 shrink-0" />,
};

export const DifficultyFilterBar: React.FC<DifficultyFilterBarProps> = ({
  value,
  onChange,
  counts,
  lang,
  compact = false,
  showLabel = true,
}) => {
  const isRtl = lang === 'ar';
  const totalCount = counts.easy + counts.medium + counts.hard;
  const activeMeta = value === 'all' ? null : DIFFICULTY_LEVELS_META.find((m) => m.key === value);

  const getActiveClasses = (key: 'all' | DifficultyLevelKey): string => {
    if (key === 'all') {
      return 'bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-slate-100 shadow-xs';
    }
    if (key === 'easy') {
      return 'bg-emerald-700 text-white shadow-xs';
    }
    if (key === 'medium') {
      return 'bg-amber-600 text-white shadow-xs';
    }
    return 'bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-[#0B1F3A] shadow-xs';
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {showLabel && (
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 shrink-0">
          <SlidersHorizontal className="w-3.5 h-3.5 text-[#A58032]" />
          <span>{isRtl ? 'مستوى الصعوبة:' : 'Difficulty:'}</span>
        </span>
      )}

      <div
        role="group"
        aria-label={isRtl ? 'تصفية حسب مستوى الصعوبة' : 'Filter by difficulty level'}
        className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800"
      >
        <button
          type="button"
          aria-pressed={value === 'all'}
          onClick={() => onChange('all')}
          className={`inline-flex items-center gap-1.5 ${
            compact ? 'px-2.5 py-1' : 'px-3 py-1.5'
          } rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
            value === 'all'
              ? getActiveClasses('all')
              : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
          }`}
        >
          <span>{isRtl ? 'الكل' : 'All'}</span>
          <span className="font-mono-num tabular-nums opacity-75">({totalCount})</span>
        </button>

        {DIFFICULTY_LEVELS_META.map((lvl) => {
          const isActive = value === lvl.key;
          const count = counts[lvl.key];
          return (
            <button
              key={lvl.key}
              type="button"
              aria-pressed={isActive}
              title={isRtl ? lvl.abilityHintAr : lvl.abilityHintEn}
              onClick={() => onChange(isActive ? 'all' : lvl.key)}
              className={`inline-flex items-center gap-1.5 ${
                compact ? 'px-2.5 py-1' : 'px-3 py-1.5'
              } rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                isActive
                  ? getActiveClasses(lvl.key)
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
              }`}
            >
              {LEVEL_ICONS[lvl.key]}
              <span>{isRtl ? lvl.labelAr : lvl.labelEn}</span>
              <span className="font-mono-num tabular-nums opacity-80">({count})</span>
            </button>
          );
        })}
      </div>

      {activeMeta && !compact && (
        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
          {isRtl ? activeMeta.abilityHintAr : activeMeta.abilityHintEn}
        </span>
      )}
    </div>
  );
};
