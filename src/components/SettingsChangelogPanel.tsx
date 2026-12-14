import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  Gamepad2,
  History,
  Layers,
  ListChecks,
  Loader2,
  Presentation,
  RotateCcw,
  Search,
  Sparkles,
  Trophy,
  User,
  Video,
} from 'lucide-react';
import type { AppLanguage, LessonProject } from '../types/lesson';
import {
  applyPartialActivityUndo,
  CrossLessonChangelogItem,
  LessonActivityActor,
  LessonActivityComponentKey,
  loadCrossLessonChangelog,
} from '../services/lessonActivityLogService';

interface SettingsChangelogPanelProps {
  projects: LessonProject[];
  lang: AppLanguage;
  onProjectPartiallyReverted?: (restoredProject: LessonProject) => Promise<void> | void;
  onOpenProject?: (project: LessonProject) => void;
}

function formatDateTime(iso: string, isRtl: boolean): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString(isRtl ? 'ar-SA' : 'en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function getComponentIcon(component: LessonActivityComponentKey) {
  switch (component) {
    case 'plan':
      return FileText;
    case 'questions':
      return ListChecks;
    case 'presentation':
      return Presentation;
    case 'interactive':
    case 'sync':
      return Layers;
    case 'competition':
      return Trophy;
    case 'game':
      return Gamepad2;
    case 'reel':
      return Video;
    case 'schedule':
      return CalendarClock;
    case 'summary':
      return Sparkles;
    default:
      return History;
  }
}

function getComponentLabel(component: LessonActivityComponentKey, isRtl: boolean): string {
  const map: Record<LessonActivityComponentKey, { ar: string; en: string }> = {
    plan: { ar: 'خطة التحضير', en: 'Lesson Plan' },
    questions: { ar: 'بنك الأسئلة', en: 'Question Bank' },
    presentation: { ar: 'العرض التقديمي', en: 'Presentation' },
    interactive: { ar: 'الدرس التفاعلي', en: 'Interactive Lesson' },
    competition: { ar: 'المسابقة الإلكترونية', en: 'Competition' },
    game: { ar: 'الألعاب التعليمية', en: 'Educational Games' },
    reel: { ar: 'فيديو الريلز', en: 'Educational Reel' },
    schedule: { ar: 'التقويم والجدولة', en: 'Schedule' },
    summary: { ar: 'الملخص التنفيذي', en: 'Executive Summary' },
    sync: { ar: 'مزامنة المخرجات', en: 'Outputs Sync' },
    metadata: { ar: 'تصنيف الدرس', en: 'Metadata' },
    restore: { ar: 'استعادة', en: 'Restore' },
  };
  return isRtl ? map[component]?.ar || 'تحديث' : map[component]?.en || 'Update';
}

export const SettingsChangelogPanel: React.FC<SettingsChangelogPanelProps> = ({
  projects,
  lang,
  onProjectPartiallyReverted,
  onOpenProject,
}) => {
  const isRtl = lang === 'ar';
  const [actorFilter, setActorFilter] = useState<'all' | LessonActivityActor>('all');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [revisionTick, setRevisionTick] = useState(0);
  const [expandedEntryId, setExpandedEntryId] = useState<string | null>(null);
  const [selectedSectionKeys, setSelectedSectionKeys] = useState<Record<string, string[]>>({});
  const [revertingId, setRevertingId] = useState<string | null>(null);
  const [visibleLimit, setVisibleLimit] = useState(12);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const projectMap = useMemo(() => {
    const map = new Map<string, LessonProject>();
    projects.forEach((p) => map.set(p.id, p));
    return map;
  }, [projects]);

  const allEntries = useMemo<CrossLessonChangelogItem[]>(() => {
    void revisionTick;
    return loadCrossLessonChangelog(projects);
  }, [projects, revisionTick]);

  const metrics = useMemo(() => {
    let teacherCount = 0;
    let aiCount = 0;
    let rollbackCount = 0;
    for (const item of allEntries) {
      if (item.resolvedActor === 'ai') aiCount += 1;
      else teacherCount += 1;
      if (item.undone || (item.partiallyRevertedKeys && item.partiallyRevertedKeys.length > 0)) {
        rollbackCount += 1;
      }
    }
    return {
      total: allEntries.length,
      teacherCount,
      aiCount,
      rollbackCount,
    };
  }, [allEntries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allEntries.filter((item) => {
      if (actorFilter !== 'all' && item.resolvedActor !== actorFilter) return false;
      if (selectedProjectId !== 'all' && item.projectId !== selectedProjectId) return false;
      if (!q) return true;
      const haystack = [
        item.resolvedProjectTitle,
        item.resolvedProjectSubject,
        item.actionLabelAr,
        item.actionLabelEn,
        item.detailsAr || '',
        item.detailsEn || '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [allEntries, actorFilter, selectedProjectId, searchQuery]);

  const visibleEntries = filteredEntries.slice(0, visibleLimit);

  const toggleExpandEntry = (entry: CrossLessonChangelogItem) => {
    if (expandedEntryId === entry.id) {
      setExpandedEntryId(null);
      return;
    }
    setExpandedEntryId(entry.id);
    // Pre-select all not-yet-reverted sections when opening partial rollback drawer
    const availableKeys = entry.restorableSections
      .filter((s) => !s.alreadyReverted)
      .map((s) => s.key);
    setSelectedSectionKeys((prev) => ({
      ...prev,
      [entry.id]: availableKeys,
    }));
  };

  const toggleSectionSelection = (entryId: string, sectionKey: string) => {
    setSelectedSectionKeys((prev) => {
      const current = new Set(prev[entryId] || []);
      if (current.has(sectionKey)) current.delete(sectionKey);
      else current.add(sectionKey);
      return { ...prev, [entryId]: Array.from(current) };
    });
  };

  const handleExecutePartialRollback = async (entry: CrossLessonChangelogItem) => {
    const project = projectMap.get(entry.projectId);
    if (!project) return;
    const chosenKeys = selectedSectionKeys[entry.id] || [];
    if (chosenKeys.length === 0) return;

    setRevertingId(entry.id);
    setFeedback(null);
    try {
      const result = applyPartialActivityUndo(project, entry.id, chosenKeys);
      if (!result) {
        setFeedback({
          type: 'error',
          text: isRtl
            ? 'تعذّر تطبيق التراجع الجزئي لهذا السجل.'
            : 'Could not apply partial rollback for this entry.',
        });
        return;
      }

      if (onProjectPartiallyReverted) {
        await onProjectPartiallyReverted(result.restoredProject);
      }

      setRevisionTick((t) => t + 1);
      if (result.fullyReverted) {
        setExpandedEntryId(null);
      } else {
        // Uncheck reverted keys cleanly
        setSelectedSectionKeys((prev) => ({
          ...prev,
          [entry.id]: (prev[entry.id] || []).filter((k) => !chosenKeys.includes(k)),
        }));
      }

      const labels = isRtl
        ? result.revertedLabelsAr.join('، ')
        : result.revertedLabelsEn.join(', ');
      setFeedback({
        type: 'success',
        text: isRtl
          ? `تم التراجع الجزئي بنجاح في «${entry.resolvedProjectTitle}» عن: ${labels}.`
          : `Partially reverted in "${entry.resolvedProjectTitle}": ${labels}.`,
      });
    } catch {
      setFeedback({
        type: 'error',
        text: isRtl
          ? 'حدث خطأ أثناء حفظ حالة التراجع الجزئي.'
          : 'Failed to save partial rollback changes.',
      });
    } finally {
      setRevertingId(null);
    }
  };

  return (
    <section
      dir={isRtl ? 'rtl' : 'ltr'}
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden"
    >
      {/* Header */}
      <div className="px-6 py-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#0B1F3A] dark:bg-slate-800 text-[var(--brand-accent)] flex items-center justify-center shrink-0">
            <History className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-[#0B1F3A] dark:text-slate-100">
              {isRtl ? 'سجل التعديلات والتراجع الجزئي (Changelog)' : 'Lesson Changelog & Partial Rollback'}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
              {isRtl
                ? 'ملخص شامل للتغييرات الكبرى التي أجراها المعلم أو الذكاء الاصطناعي عبر جميع الدروس، مع إمكانية اختيار أقسام محددة للتراجع الجزئي دون فقدان بقية التعديلات.'
                : 'Unified audit trail of major teacher and AI changes across all lessons, with selective partial rollback per section.'}
            </p>
          </div>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x rtl:sm:divide-x-reverse divide-slate-200 dark:divide-slate-800 border-b border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-950/60">
        <div className="px-5 py-3.5">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {isRtl ? 'إجمالي السجلات' : 'Total Changes'}
          </p>
          <p className="text-xl font-extrabold font-mono-num tabular-nums text-[#0B1F3A] dark:text-white mt-0.5">
            {metrics.total}
          </p>
        </div>
        <div className="px-5 py-3.5">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {isRtl ? 'تعديلات المعلم' : 'Teacher Edits'}
          </p>
          <p className="text-xl font-extrabold font-mono-num tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
            {metrics.teacherCount}
          </p>
        </div>
        <div className="px-5 py-3.5">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {isRtl ? 'توليدات وتعديلات AI' : 'AI Actions'}
          </p>
          <p className="text-xl font-extrabold font-mono-num tabular-nums text-indigo-700 dark:text-indigo-400 mt-0.5">
            {metrics.aiCount}
          </p>
        </div>
        <div className="px-5 py-3.5">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {isRtl ? 'عمليات التراجع' : 'Rollbacks'}
          </p>
          <p className="text-xl font-extrabold font-mono-num tabular-nums text-amber-700 dark:text-amber-400 mt-0.5">
            {metrics.rollbackCount}
          </p>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        {/* Actor Segmented Control */}
        <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800">
          {(
            [
              { id: 'all', labelAr: 'الكل', labelEn: 'All' },
              { id: 'teacher', labelAr: 'المعلم', labelEn: 'Teacher' },
              { id: 'ai', labelAr: 'الذكاء الاصطناعي', labelEn: 'AI' },
            ] as const
          ).map((tab) => {
            const active = actorFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActorFilter(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {isRtl ? tab.labelAr : tab.labelEn}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-initial justify-end">
          <select
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            aria-label={isRtl ? 'تصفية حسب الدرس' : 'Filter by lesson'}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold text-slate-700 dark:text-slate-200 max-w-[210px]"
          >
            <option value="all">{isRtl ? 'جميع الدروس' : 'All lessons'}</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>

          <div className="relative min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isRtl ? 'بحث في التعديلات...' : 'Search changes...'}
              className="w-full ps-8 pe-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400"
            />
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`mx-6 mt-4 px-4 py-2.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Changelog Timeline List */}
      <div className="p-6">
        {visibleEntries.length === 0 ? (
          <div className="py-10 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
            <History className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
            <p className="text-sm font-bold text-[#0B1F3A] dark:text-slate-200">
              {isRtl ? 'لا توجد تعديلات مطابقة للتصفية الحالية' : 'No matching changelog entries'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
              {isRtl
                ? 'سيُوثَّق هنا تلقائيًا كل تعديل يجريه المعلم أو الذكاء الاصطناعي على خطط التحضير، الشرائح، الأسئلة، أو جدولة المخطط السنوي.'
                : 'Every major teacher or AI modification across plans, slides, questions, and schedule appears here automatically.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {visibleEntries.map((entry) => {
              const Icon = getComponentIcon(entry.component);
              const isAi = entry.resolvedActor === 'ai';
              const isExpanded = expandedEntryId === entry.id;
              const pendingSections = entry.restorableSections.filter((s) => !s.alreadyReverted);
              const canPartiallyRollback =
                !entry.synthetic && !entry.undone && pendingSections.length > 0;
              const partiallyCount = entry.partiallyRevertedKeys?.length || 0;
              const chosenForEntry = selectedSectionKeys[entry.id] || [];
              const linkedProject = projectMap.get(entry.projectId);

              return (
                <div
                  key={`${entry.projectId}_${entry.id}`}
                  className={`p-4 transition-colors ${
                    entry.undone
                      ? 'bg-slate-50/80 dark:bg-slate-950/50'
                      : 'bg-white dark:bg-slate-900'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div
                        className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${
                          isAi
                            ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-200 dark:border-indigo-800/80 text-indigo-700 dark:text-indigo-300'
                            : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/80 text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                              isAi
                                ? 'text-indigo-700 dark:text-indigo-300'
                                : 'text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            {isAi ? (
                              <Sparkles className="w-3 h-3" />
                            ) : (
                              <User className="w-3 h-3" />
                            )}
                            <span>
                              {isAi
                                ? isRtl
                                  ? 'الذكاء الاصطناعي'
                                  : 'AI'
                                : isRtl
                                ? 'المعلم'
                                : 'Teacher'}
                            </span>
                          </span>
                          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100 truncate">
                            {entry.resolvedProjectTitle}
                          </span>
                          {entry.resolvedProjectSubject && (
                            <>
                              <span
                                className="text-slate-300 dark:text-slate-700"
                                aria-hidden="true"
                              >
                                ·
                              </span>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                {entry.resolvedProjectSubject}
                              </span>
                            </>
                          )}
                          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            {getComponentLabel(entry.component, isRtl)}
                          </span>
                        </div>

                        <p
                          className={`text-sm font-bold ${
                            entry.undone
                              ? 'line-through text-slate-400 dark:text-slate-500'
                              : 'text-[#0B1F3A] dark:text-white'
                          }`}
                        >
                          {isRtl ? entry.actionLabelAr : entry.actionLabelEn}
                        </p>

                        {(entry.detailsAr || entry.detailsEn) && (
                          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                            {isRtl ? entry.detailsAr : entry.detailsEn}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono-num tabular-nums">
                          <span>{formatDateTime(entry.createdAt, isRtl)}</span>
                          {entry.undone && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-sans font-bold text-amber-700 dark:text-amber-400">
                                {isRtl ? 'تم التراجع الكامل' : 'Fully reverted'}
                              </span>
                            </>
                          )}
                          {!entry.undone && partiallyCount > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-sans font-bold text-amber-700 dark:text-amber-400">
                                {isRtl
                                  ? `تم التراجع الجزئي عن ${partiallyCount} قسم`
                                  : `${partiallyCount} section(s) reverted`}
                              </span>
                            </>
                          )}
                          {entry.synthetic && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-sans text-slate-400 dark:text-slate-500">
                                {isRtl ? 'نقطة إنشاء أولية' : 'Initial creation milestone'}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Row Actions */}
                    <div className="flex items-center gap-2 shrink-0">
                      {linkedProject && onOpenProject && (
                        <button
                          type="button"
                          onClick={() => onOpenProject(linkedProject)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[var(--brand-accent-strong)] whitespace-nowrap"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>{isRtl ? 'فتح الدرس' : 'Open'}</span>
                        </button>
                      )}

                      {canPartiallyRollback && (
                        <button
                          type="button"
                          onClick={() => toggleExpandEntry(entry)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors whitespace-nowrap ${
                            isExpanded
                              ? 'bg-[#0B1F3A] text-white border-[#0B1F3A] dark:bg-[var(--brand-primary)] dark:border-[var(--brand-primary)]'
                              : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-[#0B1F3A] dark:text-slate-100 hover:border-[var(--brand-accent-strong)]'
                          }`}
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>{isRtl ? 'تراجع جزئي' : 'Partial Rollback'}</span>
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Expanded Partial Rollback Picker */}
                  {isExpanded && canPartiallyRollback && (
                    <div className="mt-4 pt-3.5 border-t border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-950/60 -mx-4 px-4 pb-3 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
                          {isRtl
                            ? 'اختر الأقسام التي تريد إرجاعها لحالتها السابقة (ستبقى بقية تعديلات الدرس كما هي):'
                            : 'Select specific sections to restore (all other lesson edits remain intact):'}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            const allPendingKeys = pendingSections.map((s) => s.key);
                            const allSelected =
                              allPendingKeys.length > 0 &&
                              allPendingKeys.every((k) => chosenForEntry.includes(k));
                            setSelectedSectionKeys((prev) => ({
                              ...prev,
                              [entry.id]: allSelected ? [] : allPendingKeys,
                            }));
                          }}
                          className="text-[11px] font-bold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)] hover:underline"
                        >
                          {pendingSections.every((s) => chosenForEntry.includes(s.key))
                            ? isRtl
                              ? 'إلغاء تحديد الكل'
                              : 'Deselect all'
                            : isRtl
                            ? 'تحديد الكل'
                            : 'Select all'}
                        </button>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {entry.restorableSections.map((section) => {
                          const checked = chosenForEntry.includes(section.key);
                          return (
                            <label
                              key={section.key}
                              className={`flex items-start gap-2.5 p-3 rounded-lg border transition-colors ${
                                section.alreadyReverted
                                  ? 'bg-slate-100/70 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 opacity-60 cursor-not-allowed'
                                  : checked
                                  ? 'bg-white dark:bg-slate-900 border-[var(--brand-primary)] dark:border-[var(--brand-accent)] cursor-pointer'
                                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer'
                              }`}
                            >
                              <input
                                type="checkbox"
                                disabled={section.alreadyReverted}
                                checked={checked}
                                onChange={() => toggleSectionSelection(entry.id, section.key)}
                                className="mt-0.5 rounded border-slate-300 dark:border-slate-600 accent-[var(--brand-primary)]"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100">
                                    {isRtl ? section.labelAr : section.labelEn}
                                  </span>
                                  {section.alreadyReverted && (
                                    <span className="text-[10px] font-bold text-amber-700 dark:text-amber-400">
                                      {isRtl ? 'تم التراجع' : 'Reverted'}
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                  {isRtl ? section.previewAr : section.previewEn}
                                </p>
                              </div>
                            </label>
                          );
                        })}
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setExpandedEntryId(null)}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-600 dark:text-slate-300"
                        >
                          {isRtl ? 'إلغاء' : 'Cancel'}
                        </button>
                        <button
                          type="button"
                          disabled={chosenForEntry.length === 0 || revertingId === entry.id}
                          onClick={() => void handleExecutePartialRollback(entry)}
                          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white text-xs font-bold disabled:opacity-45 whitespace-nowrap"
                        >
                          {revertingId === entry.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <RotateCcw className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
                          )}
                          <span>
                            {isRtl
                              ? `تنفيذ التراجع الجزئي (${chosenForEntry.length})`
                              : `Apply Partial Rollback (${chosenForEntry.length})`}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {filteredEntries.length > visibleLimit && (
          <div className="mt-4 text-center">
            <button
              type="button"
              onClick={() => setVisibleLimit((prev) => prev + 15)}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-200 hover:border-[var(--brand-accent-strong)]"
            >
              {isRtl
                ? `عرض المزيد (${filteredEntries.length - visibleLimit} سجل متبقٍ)`
                : `Show more (${filteredEntries.length - visibleLimit} remaining)`}
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
