import React, { useMemo, useState } from 'react';
import {
  Activity,
  BookOpen,
  CheckCircle2,
  Clock,
  FileQuestion,
  Film,
  FolderTree,
  Gamepad2,
  Layers,
  Presentation,
  RefreshCw,
  RotateCcw,
  Trash2,
  Trophy,
  Undo2,
} from 'lucide-react';
import type {
  LessonActivityComponentKey,
  LessonActivityEntry,
} from '../services/lessonActivityLogService';
import type { AppLanguage } from '../types/lesson';

interface LessonActivityLogPanelProps {
  entries: LessonActivityEntry[];
  lang: AppLanguage;
  disabled?: boolean;
  onUndoEntry: (entryId: string) => void;
  onClearLog: () => void;
}

type FilterKey = 'all' | 'plan' | 'questions' | 'presentation' | 'interactive' | 'activities';

function getComponentMeta(
  component: LessonActivityComponentKey,
  isRtl: boolean
): {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  iconBoxClass: string;
} {
  switch (component) {
    case 'plan':
      return {
        label: isRtl ? 'خطة التحضير' : 'Lesson Plan',
        icon: BookOpen,
        iconBoxClass: 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800',
      };
    case 'questions':
      return {
        label: isRtl ? 'بنك الأسئلة' : 'Question Bank',
        icon: FileQuestion,
        iconBoxClass: 'bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800',
      };
    case 'presentation':
      return {
        label: isRtl ? 'عرض PowerPoint' : 'PowerPoint Deck',
        icon: Presentation,
        iconBoxClass: 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800',
      };
    case 'interactive':
      return {
        label: isRtl ? 'الدرس التفاعلي' : 'Interactive Lesson',
        icon: Layers,
        iconBoxClass: 'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800',
      };
    case 'competition':
      return {
        label: isRtl ? 'المسابقة الإلكترونية' : 'Competition',
        icon: Trophy,
        iconBoxClass: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
      };
    case 'game':
      return {
        label: isRtl ? 'الألعاب التفاعلية' : 'Game Hub',
        icon: Gamepad2,
        iconBoxClass: 'bg-pink-50 dark:bg-pink-950/50 text-pink-700 dark:text-pink-300 border-pink-200 dark:border-pink-800',
      };
    case 'reel':
      return {
        label: isRtl ? 'فيديو ريلز' : 'Educational Reel',
        icon: Film,
        iconBoxClass: 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800',
      };
    case 'sync':
      return {
        label: isRtl ? 'مزامنة المخرجات' : 'Outputs Sync',
        icon: RefreshCw,
        iconBoxClass: 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800',
      };
    case 'restore':
      return {
        label: isRtl ? 'استعادة نسخة' : 'Version Restore',
        icon: RotateCcw,
        iconBoxClass: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700',
      };
    default:
      return {
        label: isRtl ? 'بيانات الدرس' : 'Lesson Metadata',
        icon: FolderTree,
        iconBoxClass: 'bg-slate-100 dark:bg-slate-800 text-[#0B1F3A] dark:text-slate-200 border-slate-200 dark:border-slate-700',
      };
  }
}

function formatEntryTime(iso: string, isRtl: boolean): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString(isRtl ? 'ar-SA' : 'en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const LessonActivityLogPanel: React.FC<LessonActivityLogPanelProps> = ({
  entries,
  lang,
  disabled = false,
  onUndoEntry,
  onClearLog,
}) => {
  const isRtl = lang === 'ar';
  const [filter, setFilter] = useState<FilterKey>('all');

  const latestActiveEntry = useMemo(
    () => entries.find((e) => !e.undone) || null,
    [entries]
  );

  const filteredEntries = useMemo(() => {
    if (filter === 'all') return entries;
    if (filter === 'activities') {
      return entries.filter(
        (e) => e.component === 'competition' || e.component === 'game' || e.component === 'reel'
      );
    }
    if (filter === 'questions') {
      return entries.filter((e) => e.component === 'questions' || e.component === 'interactive');
    }
    return entries.filter((e) => e.component === filter);
  }, [entries, filter]);

  const filterOptions: { id: FilterKey; label: string }[] = [
    { id: 'all', label: isRtl ? `الكل (${entries.length})` : `All (${entries.length})` },
    { id: 'plan', label: isRtl ? 'خطة الدرس' : 'Plan' },
    { id: 'questions', label: isRtl ? 'الأسئلة والتفاعلي' : 'Questions & Interactive' },
    { id: 'presentation', label: isRtl ? 'العرض والتصميم' : 'PowerPoint' },
    { id: 'activities', label: isRtl ? 'المسابقة والألعاب' : 'Games & Quiz' },
  ];

  const activeEditsCount = entries.filter((e) => !e.undone).length;
  const revertedCount = entries.filter((e) => e.undone).length;

  return (
    <section className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5 transition-colors">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[var(--brand-primary)] text-[var(--brand-accent)] flex items-center justify-center shrink-0">
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-[#0B1F3A] dark:text-white">
              {isRtl ? 'سجل نشاط الدرس والتراجع عن التعديلات' : 'Lesson Activity Log & Undo History'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              {isRtl
                ? 'يتتبّع تلقائيًا كل تعديل يقوم به المعلم على الخطة أو الأسئلة أو الشرائح أو الأنشطة مع إمكانية التراجع الفوري.'
                : 'Automatically tracks every teacher edit across the lesson plan, questions, slides, and activities with 1-click undo.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {latestActiveEntry && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onUndoEntry(latestActiveEntry.id)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--brand-primary)] text-white text-xs font-extrabold hover:opacity-95 disabled:opacity-50 transition-opacity whitespace-nowrap"
            >
              <Undo2 className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
              <span>{isRtl ? 'تراجع عن آخر تعديل' : 'Undo Last Edit'}</span>
            </button>
          )}
          {entries.length > 0 && (
            <button
              type="button"
              disabled={disabled}
              onClick={onClearLog}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{isRtl ? 'مسح السجل' : 'Clear Log'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Compact Stats + Filter Tabs */}
      {entries.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-[#F7F9FC] dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            {filterOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                  filter === opt.id
                    ? 'bg-[var(--brand-primary)] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400 font-mono-num tabular-nums">
            <span>
              {isRtl ? `تعديلات فعالة: ${activeEditsCount}` : `Active edits: ${activeEditsCount}`}
            </span>
            {revertedCount > 0 && (
              <span>
                {isRtl ? `تم التراجع: ${revertedCount}` : `Reverted: ${revertedCount}`}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Timeline List */}
      {entries.length === 0 ? (
        <div className="p-6 rounded-xl bg-[#F7F9FC] dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-center space-y-1.5">
          <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-200">
            {isRtl ? 'لا توجد تعديلات مسجّلة في هذا الدرس بعد' : 'No edits recorded for this lesson yet'}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {isRtl
              ? 'بمجرد تعديل خطة التحضير أو إضافة سؤال أو تحديث الشرائح أو الأنشطة سيظهر التعديل هنا مع زر للتراجع الفوري.'
              : 'As soon as you edit the lesson plan, add a question, or modify slides, each change will appear here with instant undo.'}
          </p>
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className="p-5 rounded-xl bg-[#F7F9FC] dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-center">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isRtl ? 'لا توجد تعديلات مطابقة لهذا التصنيف.' : 'No edits match this filter.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5 max-h-[420px] overflow-y-auto pe-1">
          {filteredEntries.map((entry, index) => {
            const meta = getComponentMeta(entry.component, isRtl);
            const Icon = meta.icon;
            const isUndone = Boolean(entry.undone);
            const isLatestActive = latestActiveEntry?.id === entry.id;

            return (
              <div
                key={entry.id}
                className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 transition-colors ${
                  isUndone
                    ? 'bg-slate-50/70 dark:bg-slate-950/40 border-slate-200/70 dark:border-slate-800/70 opacity-75'
                    : isLatestActive
                    ? 'bg-[#FFFDF8] dark:bg-slate-800/70 border-[#C6A253]/60'
                    : 'bg-[#F7F9FC] dark:bg-slate-800/40 border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <div
                    className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${meta.iconBoxClass}`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-extrabold text-[#0B1F3A] dark:text-slate-100">
                        {isRtl ? entry.actionLabelAr : entry.actionLabelEn}
                      </span>
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        · {meta.label}
                      </span>
                      {index === 0 && !isUndone && (
                        <span className="text-[11px] font-bold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]">
                          · {isRtl ? 'الأحدث' : 'Latest'}
                        </span>
                      )}
                    </div>

                    {(entry.detailsAr || entry.detailsEn) && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                        {isRtl ? entry.detailsAr : entry.detailsEn}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 font-mono-num tabular-nums pt-0.5">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>{formatEntryTime(entry.createdAt, isRtl)}</span>
                      </span>
                      {isUndone && entry.undoneAt && (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-sans font-semibold">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{isRtl ? 'تم التراجع عنه' : 'Reverted'}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {isUndone ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>{isRtl ? 'تم التراجع' : 'Undone'}</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onUndoEntry(entry.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[var(--brand-accent-strong)] hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                    >
                      <Undo2 className="w-3.5 h-3.5 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
                      <span>{isRtl ? 'تراجع' : 'Undo'}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
