import React, { useDeferredValue, useMemo, useState, useTransition } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronDown,
  ClipboardList,
  Film,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  Gamepad2,
  Layers,
  LayoutGrid,
  LayoutList,
  Loader2,
  Network,
  PieChart,
  Plus,
  Presentation,
  Search,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import type { AppLanguage, LessonProject, RequestedLessonOutput } from '../types/lesson';
import type { WorkspaceTab } from './ProjectWorkspace';
import {
  categorizeExecutedProjects,
  type ExecutedCategoryGroup,
  type ExecutedCategoryId,
} from '../utils/lessonOutputsHelper';
import {
  getAdaptiveCategoryItemLimit,
  getProjectSearchHaystack,
  isLowEndOrMobileDevice,
} from '../utils/libraryPerformance';

export interface ExecutedProjectsHubProps {
  projects: LessonProject[];
  collaboratedProjects?: LessonProject[];
  totalLessonsCount?: number;
  hasMoreProjects?: boolean;
  loadingMoreProjects?: boolean;
  onLoadMoreProjects?: () => void;
  lang: AppLanguage;
  activeProjectId?: string;
  onPrefetchProject?: (project: LessonProject) => void;
  onOpenProject: (project: LessonProject, tab?: WorkspaceTab) => void;
  onCreateProjectWithOutputs: (outputs?: RequestedLessonOutput[]) => void;
  onOpenAnalytics?: () => void;
  onExportExcel?: (projects: LessonProject[], filterLabel?: string) => void;
  exportingExcel?: boolean;
  allLessonsSection?: React.ReactNode;
}

const CATEGORY_ICON: Record<ExecutedCategoryId, React.ComponentType<{ className?: string }>> = {
  plan: FileText,
  presentation: Presentation,
  competition: Trophy,
  questions: ClipboardList,
  game: Gamepad2,
  interactive: Layers,
  mindmap: Network,
  reel: Film,
};

const CATEGORY_ACCENT: Record<ExecutedCategoryId, string> = {
  plan: 'bg-[#0B1F3A] text-[#D8BA75]',
  presentation: 'bg-amber-600 text-white',
  competition: 'bg-emerald-700 text-white',
  questions: 'bg-indigo-700 text-white',
  game: 'bg-violet-700 text-white',
  interactive: 'bg-sky-700 text-white',
  mindmap: 'bg-teal-700 text-white',
  reel: 'bg-rose-700 text-white',
};

const CATEGORY_OPEN_CTA: Record<ExecutedCategoryId, { ar: string; en: string }> = {
  plan: { ar: 'فتح الخطة', en: 'Open Plan' },
  presentation: { ar: 'فتح العرض', en: 'Open Deck' },
  competition: { ar: 'فتح المسابقة', en: 'Open Competition' },
  questions: { ar: 'فتح الأسئلة', en: 'Open Questions' },
  game: { ar: 'تشغيل اللعبة', en: 'Play Game' },
  interactive: { ar: 'فتح الدرس التفاعلي', en: 'Open Interactive' },
  mindmap: { ar: 'فتح الخريطة', en: 'Open Mind Map' },
  reel: { ar: 'فتح الريلز', en: 'Open Reel' },
};

function formatShortDate(value: unknown, isRtl: boolean): string {
  if (!value) return '';
  try {
    let date: Date | null = null;
    if (value instanceof Date) {
      date = value;
    } else if (typeof value === 'string' || typeof value === 'number') {
      date = new Date(value);
    } else if (
      typeof value === 'object' &&
      value !== null &&
      'toDate' in value &&
      typeof (value as { toDate?: unknown }).toDate === 'function'
    ) {
      date = (value as { toDate: () => Date }).toDate();
    } else if (
      typeof value === 'object' &&
      value !== null &&
      'seconds' in value &&
      typeof (value as { seconds?: unknown }).seconds === 'number'
    ) {
      date = new Date((value as { seconds: number }).seconds * 1000);
    }
    if (!date || Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString(isRtl ? 'ar-LB' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '';
  }
}

export const ExecutedProjectsHub: React.FC<ExecutedProjectsHubProps> = ({
  projects,
  collaboratedProjects = [],
  totalLessonsCount,
  hasMoreProjects = false,
  loadingMoreProjects = false,
  onLoadMoreProjects,
  lang,
  activeProjectId,
  onPrefetchProject,
  onOpenProject,
  onCreateProjectWithOutputs,
  onOpenAnalytics,
  onExportExcel,
  exportingExcel = false,
  allLessonsSection,
}) => {
  const isRtl = lang === 'ar';
  const defaultCategoryLimit = useMemo(() => getAdaptiveCategoryItemLimit(), []);
  const [viewMode, setViewMode] = useState<'all' | 'lessons' | 'categories'>(() =>
    allLessonsSection && isLowEndOrMobileDevice() ? 'lessons' : 'all'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [, startViewTransition] = useTransition();
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<'all' | ExecutedCategoryId>('all');
  const [hideEmptyCategories, setHideEmptyCategories] = useState(false);
  const [categoryLimits, setCategoryLimits] = useState<Partial<Record<ExecutedCategoryId, number>>>({});

  const combinedProjects = useMemo(() => {
    const map = new Map<string, LessonProject>();
    for (const p of projects) {
      map.set(p.id, p);
    }
    for (const c of collaboratedProjects) {
      if (!map.has(c.id)) {
        map.set(c.id, c);
      }
    }
    return Array.from(map.values());
  }, [projects, collaboratedProjects]);

  const activeProjects = useMemo(
    () => combinedProjects.filter((p) => p.status !== 'archived'),
    [combinedProjects]
  );

  const availableSubjects = useMemo(() => {
    const set = new Set<string>();
    activeProjects.forEach((p) => {
      const s = (p.subject || '').trim();
      if (s) set.add(s);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, isRtl ? 'ar' : 'en'));
  }, [activeProjects, isRtl]);

  const filteredProjects = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    return activeProjects.filter((p) => {
      if (subjectFilter !== 'all' && (p.subject || '').trim() !== subjectFilter) {
        return false;
      }
      if (!q) return true;
      return getProjectSearchHaystack(p).includes(q);
    });
  }, [activeProjects, deferredSearchQuery, subjectFilter]);

  const allCategories = useMemo(
    () => categorizeExecutedProjects(filteredProjects, lang),
    [filteredProjects, lang]
  );

  const totalDeliverablesCount = useMemo(
    () => allCategories.reduce((sum, g) => sum + g.items.length, 0),
    [allCategories]
  );

  const populatedCategoriesCount = useMemo(
    () => allCategories.filter((g) => g.items.length > 0).length,
    [allCategories]
  );

  const visibleCategories = useMemo<ExecutedCategoryGroup[]>(() => {
    return allCategories.filter((g) => {
      if (selectedCategory !== 'all' && g.id !== selectedCategory) return false;
      if (hideEmptyCategories && g.items.length === 0) return false;
      return true;
    });
  }, [allCategories, selectedCategory, hideEmptyCategories]);

  const ArrowIcon = isRtl ? ArrowLeft : ArrowRight;

  return (
    <div className="space-y-6 pb-10">
      {/* Page Header */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-[#0B1F3A] text-[#D8BA75] flex items-center justify-center shrink-0 shadow-xs">
              <FolderKanban className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-extrabold text-[#0B1F3A] dark:text-slate-100 leading-tight">
                {isRtl ? 'المشاريع والدروس المنفذة' : 'Executed Projects & Lessons'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-2xl leading-relaxed">
                {isRtl
                  ? 'كل دروسك ومشاريعك المنفذة في مكان واحد: القائمة الكاملة بالمجلدات وأدوات الإدارة، والتصنيف التلقائي تحت عناوين واضحة (خطط الدروس، العروض التقديمية، المسابقات، الاختبارات، الألعاب، الدروس التفاعلية، الخرائط، والريلز).'
                  : 'All your executed lessons and completed deliverables in one place — full lesson library with folders and management tools plus automatic categorization by type.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onExportExcel && (
              <button
                type="button"
                disabled={filteredProjects.length === 0 || exportingExcel}
                onClick={() => {
                  const activeFilters: string[] = [];
                  if (subjectFilter !== 'all') activeFilters.push(subjectFilter);
                  if (searchQuery.trim()) activeFilters.push(`"${searchQuery.trim()}"`);
                  const label =
                    activeFilters.length > 0
                      ? isRtl
                        ? `قائمة مفلترة: ${activeFilters.join(' • ')}`
                        : `Filtered list: ${activeFilters.join(' • ')}`
                      : undefined;
                  onExportExcel(filteredProjects, label);
                }}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-emerald-300 dark:border-emerald-700/80 bg-[#EDF7F0] dark:bg-emerald-950/40 text-[#14532D] dark:text-emerald-300 text-xs sm:text-sm font-extrabold hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {exportingExcel ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileSpreadsheet className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                )}
                <span>
                  {exportingExcel
                    ? isRtl
                      ? 'جارٍ التصدير...'
                      : 'Exporting...'
                    : isRtl
                    ? `تصدير Excel (${filteredProjects.length})`
                    : `Export Excel (${filteredProjects.length})`}
                </span>
              </button>
            )}
            {onOpenAnalytics && (
              <button
                type="button"
                onClick={onOpenAnalytics}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-[#C6A253]/70 bg-[#FAF5E8]/80 dark:bg-slate-800 text-[#0B1F3A] dark:text-[#E5C67E] text-xs sm:text-sm font-extrabold hover:border-[#9E782B] hover:bg-[#FAF5E8] dark:hover:bg-slate-700 transition-colors whitespace-nowrap cursor-pointer"
              >
                <PieChart className="w-4 h-4 text-[#9E782B] dark:text-[#D8BA75]" />
                <span>{isRtl ? 'التحليلات التفصيلية' : 'Detailed Analytics'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onCreateProjectWithOutputs(undefined)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-xs sm:text-sm font-extrabold hover:bg-[#132E52] transition-colors whitespace-nowrap shadow-xs shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#D8BA75]" />
              <span>{isRtl ? 'مشروع جديد من PDF أو صور' : 'New Project (PDF / Images)'}</span>
            </button>
          </div>
        </div>

        {/* Summary Metrics Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950/60 p-3.5">
            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
              {isRtl ? 'إجمالي الدروس المنفذة' : 'Total Executed Lessons'}
            </p>
            <p className="text-2xl font-extrabold font-mono-num text-[#0B1F3A] dark:text-slate-100 mt-1">
              {searchQuery.trim() || subjectFilter !== 'all'
                ? filteredProjects.length
                : Math.max(totalLessonsCount ?? 0, activeProjects.length)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950/60 p-3.5">
            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
              {isRtl ? 'إجمالي المخرجات الجاهزة' : 'Ready Deliverables'}
            </p>
            <p className="text-2xl font-extrabold font-mono-num text-emerald-700 dark:text-emerald-400 mt-1">
              {totalDeliverablesCount}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950/60 p-3.5">
            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
              {isRtl ? 'التصنيفات الفعّالة' : 'Active Categories'}
            </p>
            <p className="text-2xl font-extrabold font-mono-num text-[#A58032] dark:text-[#D8BA75] mt-1">
              {populatedCategoriesCount} / {allCategories.length}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950/60 p-3.5">
            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
              {isRtl ? 'المواد الدراسية' : 'Subjects Covered'}
            </p>
            <p className="text-2xl font-extrabold font-mono-num text-[#0B1F3A] dark:text-slate-100 mt-1">
              {availableSubjects.length}
            </p>
          </div>
        </div>

        {/* View Mode Switcher (All / Full Lessons List / Categorized Sections) */}
        {allLessonsSection && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => startViewTransition(() => setViewMode('all'))}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold transition-colors cursor-pointer ${
                viewMode === 'all'
                  ? 'bg-[#0B1F3A] text-white shadow-xs'
                  : 'bg-[#F7F9FC] dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-[#C6A253]'
              }`}
            >
              <FolderKanban className="w-3.5 h-3.5 text-[#D8BA75]" />
              <span>{isRtl ? 'عرض الكل (القائمة + التصنيفات)' : 'All (List + Categories)'}</span>
            </button>
            <button
              type="button"
              onClick={() => startViewTransition(() => setViewMode('lessons'))}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold transition-colors cursor-pointer ${
                viewMode === 'lessons'
                  ? 'bg-[#0B1F3A] text-white shadow-xs'
                  : 'bg-[#F7F9FC] dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-[#C6A253]'
              }`}
            >
              <LayoutList className="w-3.5 h-3.5 text-[#D8BA75]" />
              <span>{isRtl ? 'كل الدروس المنفذة والمجلدات' : 'All Executed Lessons & Folders'}</span>
            </button>
            <button
              type="button"
              onClick={() => startViewTransition(() => setViewMode('categories'))}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold transition-colors cursor-pointer ${
                viewMode === 'categories'
                  ? 'bg-[#0B1F3A] text-white shadow-xs'
                  : 'bg-[#F7F9FC] dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-[#C6A253]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5 text-[#D8BA75]" />
              <span>{isRtl ? 'مصنّفة حسب العناوين (8 أقسام)' : 'By Category (8 Sections)'}</span>
            </button>
          </div>
        )}

        {/* Search, Subject Filter & Category Switcher */}
        {viewMode !== 'lessons' && (
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  isRtl
                    ? 'ابحث بعنوان الدرس أو الصف أو المادة...'
                    : 'Search by lesson title, grade, or subject...'
                }
                className="w-full ps-9 pe-8 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs sm:text-sm text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#0B1F3A] dark:focus:border-[#C6A253]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute top-1/2 -translate-y-1/2 end-2.5 p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  aria-label={isRtl ? 'مسح البحث' : 'Clear search'}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {availableSubjects.length > 1 && (
              <select
                value={subjectFilter}
                onChange={(e) => setSubjectFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-bold text-[#0B1F3A] dark:text-slate-100"
              >
                <option value="all">{isRtl ? 'كل المواد' : 'All Subjects'}</option>
                {availableSubjects.map((subj) => (
                  <option key={subj} value={subj}>
                    {subj}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setHideEmptyCategories((prev) => !prev)}
              className={`px-3 py-2 rounded-xl border text-xs font-bold transition-colors whitespace-nowrap ${
                hideEmptyCategories
                  ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                  : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#C6A253]'
              }`}
            >
              {hideEmptyCategories
                ? isRtl
                  ? 'الأقسام المعبأة فقط'
                  : 'Populated Only'
                : isRtl
                ? 'إخفاء الأقسام الفارغة'
                : 'Hide Empty Sections'}
            </button>
          </div>

          {/* Horizontal Category Filter / Jump Strip */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors whitespace-nowrap ${
                selectedCategory === 'all'
                  ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                  : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-[#C6A253]'
              }`}
            >
              <span>{isRtl ? 'عرض جميع التصنيفات' : 'All Categories'}</span>
              <span className="font-mono-num text-[11px] opacity-80">({totalDeliverablesCount})</span>
            </button>

            {allCategories.map((cat) => {
              const Icon = CATEGORY_ICON[cat.id];
              const isSelected = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(isSelected ? 'all' : cat.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors whitespace-nowrap ${
                    isSelected
                      ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-[#C6A253]'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${isSelected ? 'text-[#D8BA75]' : 'text-[#A58032]'}`} />
                  <span>{isRtl ? cat.titleAr : cat.titleEn}</span>
                  <span
                    className={`font-mono-num text-[11px] ${
                      isSelected ? 'text-[#D8BA75]' : 'text-slate-400'
                    }`}
                  >
                    ({cat.items.length})
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        )}
      </section>

      {/* Moved Full Executed Lessons List & Folders (shown in 'all' and 'lessons' modes) */}
      {allLessonsSection && (viewMode === 'all' || viewMode === 'lessons') && (
        <div className="space-y-6">{allLessonsSection}</div>
      )}

      {/* Categorized Sections View (shown in 'all' and 'categories' modes) */}
      {(viewMode === 'all' || viewMode === 'categories') && (
      activeProjects.length === 0 ? (
        <section className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#0B1F3A]/5 dark:bg-slate-800 text-[#A58032] flex items-center justify-center mx-auto">
            <BookOpen className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="text-base font-extrabold text-[#0B1F3A] dark:text-slate-100">
              {isRtl ? 'لا توجد مشاريع منفذة بعد' : 'No Executed Projects Yet'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {isRtl
                ? 'ابدأ برفع ملف PDF أو صور لدرسك واختر ما تريده (خطة درس، عرض تقديمي، اختبار ومسابقة، لعبة، أو الحزمة الكاملة) وستظهر جميعها هنا مصنّفة تلقائيًا.'
                : 'Upload a lesson PDF or images and choose any deliverables you need — they will appear automatically grouped here.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onCreateProjectWithOutputs(undefined)}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-xs sm:text-sm font-extrabold hover:bg-[#132E52] transition-colors"
          >
            <Sparkles className="w-4 h-4 text-[#D8BA75]" />
            <span>{isRtl ? 'رفع أول درس الآن' : 'Upload First Lesson Now'}</span>
          </button>
        </section>
      ) : visibleCategories.length === 0 ? (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center space-y-3">
          <p className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
            {isRtl ? 'لا توجد مشاريع مطابقة للفلتر الحالي.' : 'No projects match the current filter.'}
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setSubjectFilter('all');
              setSelectedCategory('all');
              setHideEmptyCategories(false);
            }}
            className="text-xs font-bold text-[#A58032] hover:underline"
          >
            {isRtl ? 'إعادة ضبط الفلاتر' : 'Reset Filters'}
          </button>
        </section>
      ) : (
        /* Categorized Sections Divided by Clear Headings */
        <div className="space-y-6">
          {visibleCategories.map((group) => {
            const Icon = CATEGORY_ICON[group.id];
            const accentClass = CATEGORY_ACCENT[group.id];
            const openLabel = CATEGORY_OPEN_CTA[group.id][isRtl ? 'ar' : 'en'];

            return (
              <section
                key={group.id}
                id={`executed-cat-${group.id}`}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden"
              >
                {/* Section Heading Header */}
                <div className="px-5 sm:px-6 py-4 bg-[#F7F9FC] dark:bg-slate-950/70 border-b border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${accentClass}`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-num text-[11px] font-extrabold text-[#A58032]">
                          {group.numberLabel}
                        </span>
                        <h2 className="text-base sm:text-lg font-extrabold text-[#0B1F3A] dark:text-slate-100">
                          {isRtl ? group.titleAr : group.titleEn}
                        </h2>
                        <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-extrabold font-mono-num text-[#0B1F3A] dark:text-slate-200">
                          {group.items.length} {isRtl ? 'مشروع' : 'items'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {isRtl ? group.subtitleAr : group.subtitleEn}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onCreateProjectWithOutputs(group.createPresetOutputs)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[#C6A253] hover:text-[#A58032] transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#A58032]" />
                    <span>
                      {isRtl ? `إنشاء في ${group.titleAr}` : `Create ${group.titleEn}`}
                    </span>
                  </button>
                </div>

                {/* Section Cards Grid */}
                {group.items.length === 0 ? (
                  <div className="px-6 py-6 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
                    <span>
                      {isRtl
                        ? `لا توجد عناصر منفذة ضمن «${group.titleAr}» حتى الآن.`
                        : `No completed items in "${group.titleEn}" yet.`}
                    </span>
                    <button
                      type="button"
                      onClick={() => onCreateProjectWithOutputs(group.createPresetOutputs)}
                      className="inline-flex items-center gap-1 font-bold text-[#0B1F3A] dark:text-[#D8BA75] hover:underline whitespace-nowrap"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#A58032]" />
                      <span>
                        {isRtl ? 'رفع درس وتوليد هذا النوع الآن' : 'Upload lesson & generate now'}
                      </span>
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="p-4 sm:p-6 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                      {group.items
                        .slice(
                          0,
                          selectedCategory === group.id
                            ? categoryLimits[group.id] ?? defaultCategoryLimit * 2
                            : categoryLimits[group.id] ?? defaultCategoryLimit
                        )
                        .map(({ project, metric, preview }) => {
                          const updatedLabel = formatShortDate(
                            project.updatedAt || project.createdAt,
                            isRtl
                          );
                          const isActiveCard = Boolean(
                            activeProjectId && activeProjectId === project.id
                          );
                          return (
                            <article
                              key={`${group.id}_${project.id}`}
                              onMouseEnter={() => onPrefetchProject?.(project)}
                              className={`lesson-library-card group relative overflow-hidden rounded-xl border p-4 flex flex-col justify-between gap-3.5 ${
                                isActiveCard
                                  ? 'border-[#C6A253] bg-[#FBF8F0] dark:bg-slate-900 ring-1 ring-[#C6A253]/35'
                                  : 'border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-950/60 hover:border-[#C6A253] dark:hover:border-[#D8BA75]/70 hover:bg-white dark:hover:bg-slate-900'
                              }`}
                            >
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-[var(--brand-accent-strong)] dark:bg-[var(--brand-accent)] scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] origin-center motion-reduce:transition-none"
                              />
                              <div className="space-y-2">
                                <div className="flex items-start justify-between gap-2">
                                  <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100 leading-snug line-clamp-2">
                                    {project.title}
                                  </h3>
                                  <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-bold font-mono-num text-[#0B1F3A] dark:text-slate-200 whitespace-nowrap shrink-0">
                                    {metric}
                                  </span>
                                </div>

                                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                                  {[project.subject, project.grade || project.stage, updatedLabel]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </p>

                                {preview && (
                                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2 pt-0.5">
                                    {preview}
                                  </p>
                                )}
                              </div>

                              <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onPointerDown={() => onPrefetchProject?.(project)}
                                  onFocus={() => onPrefetchProject?.(project)}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenProject(project, group.openTab);
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132E52] active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer"
                                >
                                  <span>{openLabel}</span>
                                  <ArrowIcon className="w-3.5 h-3.5 text-[#D8BA75]" />
                                </button>

                                <button
                                  type="button"
                                  onPointerDown={() => onPrefetchProject?.(project)}
                                  onFocus={() => onPrefetchProject?.(project)}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenProject(project, 'hub');
                                  }}
                                  className="text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-[#D8BA75] active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer"
                                >
                                  {isRtl ? 'فتح في مساحة العمل' : 'Open in Workspace'}
                                </button>
                              </div>
                            </article>
                          );
                        })}
                    </div>
                    {(() => {
                      const currentCap =
                        selectedCategory === group.id
                          ? categoryLimits[group.id] ?? defaultCategoryLimit * 2
                          : categoryLimits[group.id] ?? defaultCategoryLimit;
                      const hiddenCount = group.items.length - currentCap;
                      if (hiddenCount <= 0) return null;
                      return (
                        <div className="px-5 pb-4 flex justify-center">
                          <button
                            type="button"
                            onClick={() =>
                              startViewTransition(() =>
                                setCategoryLimits((prev) => ({
                                  ...prev,
                                  [group.id]: currentCap + defaultCategoryLimit * 2,
                                }))
                              )
                            }
                            className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[#C6A253] transition-colors cursor-pointer"
                          >
                            <ChevronDown className="w-3.5 h-3.5 text-[#A58032]" />
                            <span>
                              {isRtl
                                ? `عرض المزيد في هذا التصنيف (${hiddenCount} متبقٍ)`
                                : `Show More in Category (${hiddenCount} remaining)`}
                            </span>
                          </button>
                        </div>
                      );
                    })()}
                  </>
                )}
              </section>
            );
          })}
        </div>
      )
      )}

      {/* Load More Cloud Lessons (when viewing categories only) */}
      {viewMode === 'categories' && hasMoreProjects && onLoadMoreProjects && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            {isRtl
              ? `تم تحميل ${projects.length} من أصل ${Math.max(totalLessonsCount ?? 0, projects.length)} درسًا منفذًا`
              : `Loaded ${projects.length} of ${Math.max(totalLessonsCount ?? 0, projects.length)} executed lessons`}
          </p>
          <button
            type="button"
            disabled={loadingMoreProjects}
            onClick={onLoadMoreProjects}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132E52] disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
          >
            {loadingMoreProjects ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-[#D8BA75]" />
            )}
            <span>
              {loadingMoreProjects
                ? isRtl
                  ? 'جارٍ تحميل المزيد...'
                  : 'Loading more...'
                : isRtl
                ? 'تحميل المزيد من الدروس المنفذة'
                : 'Load More Executed Lessons'}
            </span>
          </button>
        </div>
      )}
    </div>
  );
};
