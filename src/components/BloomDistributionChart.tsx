import React, { useMemo } from 'react';
import { BarChart3, RotateCcw } from 'lucide-react';
import type { AppLanguage, QuestionBankItem } from '../types/lesson';
import {
  BloomLevelKey,
  computeBloomDistribution,
} from '../services/questionBankExporter';

interface BloomDistributionChartProps {
  questions: Pick<QuestionBankItem, 'bloomLevel'>[];
  lang: AppLanguage;
  selectedLevel?: 'all' | BloomLevelKey;
  onSelectLevel?: (level: 'all' | BloomLevelKey) => void;
  compact?: boolean;
}

/**
 * Visual summary component for the Question Bank displaying an interactive
 * horizontal bar chart of question distribution across all 6 Bloom's Taxonomy levels.
 */
export const BloomDistributionChart: React.FC<BloomDistributionChartProps> = ({
  questions,
  lang,
  selectedLevel = 'all',
  onSelectLevel,
  compact = false,
}) => {
  const isRtl = lang === 'ar';

  const distribution = useMemo(
    () => computeBloomDistribution(questions),
    [questions]
  );

  const total = questions.length;
  const maxCount = useMemo(
    () => Math.max(1, ...distribution.map((d) => d.count)),
    [distribution]
  );

  const dominant = useMemo(() => {
    if (total === 0) return null;
    return distribution.reduce(
      (best, cur) => (cur.count > best.count ? cur : best),
      distribution[0]
    );
  }, [distribution, total]);

  const activeLevelsCount = useMemo(
    () => distribution.filter((d) => d.count > 0).length,
    [distribution]
  );

  return (
    <section
      aria-label={
        isRtl
          ? 'التوزيع البصري للأسئلة حسب مستويات تصنيف بلوم'
          : "Visual summary of questions across Bloom's Taxonomy levels"
      }
      className={`bg-white border border-slate-200 rounded-xl ${
        compact ? 'p-4 space-y-3.5' : 'p-6 space-y-4'
      }`}
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3.5">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#0B1F3A] text-[#D8BA75] flex items-center justify-center shrink-0">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100">
              {isRtl
                ? 'توزيع الأسئلة حسب مستويات تصنيف بلوم'
                : "Question Distribution by Bloom's Taxonomy"}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {onSelectLevel
                ? isRtl
                  ? 'انقر على أي شريط لتصفية الأسئلة مباشرةً حسب المستوى المعرفي.'
                  : 'Click any bar to filter questions by cognitive level.'
                : isRtl
                ? 'نظرة سريعة على التوازن المعرفي لأسئلة بنك الاختبارات.'
                : 'Cognitive balance overview across your saved questions.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div className="flex items-baseline gap-1.5">
            <span className="text-slate-500 dark:text-slate-400">{isRtl ? 'الإجمالي:' : 'Total:'}</span>
            <span className="font-mono-num font-extrabold text-[#0B1F3A] dark:text-slate-100 text-sm">
              {total}
            </span>
          </div>
          <div className="hidden sm:flex items-baseline gap-1.5">
            <span className="text-slate-500 dark:text-slate-400">
              {isRtl ? 'المستويات المغطاة:' : 'Levels Covered:'}
            </span>
            <span className="font-mono-num font-bold text-[#0B1F3A] dark:text-slate-100">
              {activeLevelsCount}/6
            </span>
          </div>
          {dominant && dominant.count > 0 && (
            <div className="hidden md:flex items-baseline gap-1.5">
              <span className="text-slate-500 dark:text-slate-400">{isRtl ? 'الأكثر حضورًا:' : 'Top Level:'}</span>
              <span className="font-bold text-[#A58032]">
                {isRtl ? dominant.labelAr : dominant.labelEn}
              </span>
            </div>
          )}
          {onSelectLevel && selectedLevel !== 'all' && (
            <button
              type="button"
              onClick={() => onSelectLevel('all')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950 text-[11px] font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[#C6A253] transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3 text-[#A58032]" />
              <span>{isRtl ? 'عرض الكل' : 'Reset'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Horizontal Bar Chart */}
      <div className="space-y-2.5" role="list">
        {distribution.map((item) => {
          const isSelected = selectedLevel === item.key;
          const isDimmed = selectedLevel !== 'all' && !isSelected;
          // Relative bar width scaled cleanly against maxCount (minimum visible sliver when count > 0)
          const widthPct =
            item.count === 0 ? 0 : Math.max(4, Math.round((item.count / maxCount) * 100));

          const rowContent = (
            <div className="grid grid-cols-12 items-center gap-3 w-full">
              {/* Cognitive Level Label */}
              <div className="col-span-4 sm:col-span-3 flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                  style={{ backgroundColor: item.barColor }}
                  aria-hidden="true"
                />
                <span
                  className={`text-xs truncate ${
                    isSelected
                      ? 'font-extrabold text-[#0B1F3A] dark:text-slate-100'
                      : 'font-semibold text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {isRtl ? item.labelAr : item.labelEn}
                </span>
              </div>

              {/* Horizontal Track + Bar */}
              <div className="col-span-5 sm:col-span-7">
                <div className="h-6 w-full bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 rounded-md overflow-hidden relative flex items-center">
                  <div
                    className="h-full rounded-xs transition-all duration-300 ease-out"
                    style={{
                      width: `${widthPct}%`,
                      backgroundColor: item.barColor,
                      opacity: isDimmed ? 0.35 : 1,
                    }}
                  />
                </div>
              </div>

              {/* Tabular Count & Share */}
              <div className="col-span-3 sm:col-span-2 flex items-center justify-end gap-1.5 font-mono-num text-xs whitespace-nowrap">
                <span
                  className={`font-extrabold ${
                    item.count > 0 ? 'text-[#0B1F3A] dark:text-slate-100' : 'text-slate-400'
                  }`}
                >
                  {item.count}
                </span>
                <span className="text-[11px] text-slate-400 w-9 text-end">
                  ({item.percentage}%)
                </span>
              </div>
            </div>
          );

          if (onSelectLevel) {
            return (
              <button
                key={item.key}
                type="button"
                role="listitem"
                onClick={() => onSelectLevel(isSelected ? 'all' : item.key)}
                className={`w-full text-start px-2.5 py-1.5 rounded-lg border transition-colors ${
                  isSelected
                    ? 'border-[#C6A253] bg-[#FFFDF8]'
                    : 'border-transparent hover:bg-[#F7F9FC]'
                }`}
              >
                {rowContent}
              </button>
            );
          }

          return (
            <div key={item.key} role="listitem" className="px-2 py-1">
              {rowContent}
            </div>
          );
        })}
      </div>
    </section>
  );
};
