import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Eye,
  FileQuestion,
  Film,
  Flame,
  Gamepad2,
  History,
  Layers,
  Loader2,
  Network,
  Presentation,
  RefreshCw,
  ShieldCheck,
  Trophy,
} from 'lucide-react';
import type { AppLanguage, LessonProject } from '../types/lesson';
import type {
  LessonModuleId,
  ProjectReadinessSummary,
} from '../services/moduleReadiness';
import { ModuleQuickActionsMenu } from './ModuleQuickActionsMenu';

const DIRECT_GENERATABLE_MODULES: LessonModuleId[] = [
  'presentation',
  'competition',
  'game',
  'reel',
];

const CARD_ENTRANCE_DELAYS = [
  'delay-[0ms]',
  'delay-[40ms]',
  'delay-[80ms]',
  'delay-[120ms]',
  'delay-[160ms]',
  'delay-[200ms]',
  'delay-[240ms]',
  'delay-[280ms]',
  'delay-[320ms]',
  'delay-[360ms]',
  'delay-[400ms]',
] as const;

interface HomeModuleCardsGridProps {
  lang: AppLanguage;
  focusedProject: LessonProject;
  projects: LessonProject[];
  readiness: ProjectReadinessSummary;
  isGenerating?: boolean;
  generatingModuleId?: LessonModuleId | null;
  generatingLabel?: string;
  canDirectGenerate?: boolean;
  isOnline?: boolean;
  teacherName?: string;
  schoolName?: string;
  onSelectFocusedProject: (projectId: string) => void;
  onOpenModule: (project: LessonProject, moduleId: LessonModuleId) => void;
  onEnsureFullProject?: (project: LessonProject) => Promise<LessonProject>;
  onNotify?: (message: string) => void;
  onGenerateModule?: (project: LessonProject, moduleId: LessonModuleId) => void | Promise<void>;
  onGenerateAllMissing?: (
    project: LessonProject,
    missingModuleIds: LessonModuleId[]
  ) => void | Promise<void>;
}

type ModuleCategoryFilter = 'all' | 'teaching' | 'engagement' | 'quality';

const MODULE_CATEGORY_MAP: Record<LessonModuleId, Exclude<ModuleCategoryFilter, 'all'>> = {
  plan: 'teaching',
  presentation: 'teaching',
  interactive: 'teaching',
  mindmap: 'teaching',
  questions: 'engagement',
  competition: 'engagement',
  game: 'engagement',
  'classroom-coach': 'engagement',
  reel: 'engagement',
  audit: 'quality',
  history: 'quality',
};

const MODULE_VISUALS: Record<
  LessonModuleId,
  {
    icon: React.ReactNode;
    iconBg: string;
    topBarBg: string;
    accentText: string;
    hoverBorder: string;
    hoverSurfaceTint: string;
  }
> = {
  plan: {
    icon: <BookOpen className="w-5 h-5" />,
    iconBg: 'bg-blue-50 text-blue-700 border border-blue-200/70 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/60',
    topBarBg: 'bg-blue-500/80',
    accentText: 'text-blue-700 dark:text-blue-400',
    hoverBorder: 'hover:border-blue-300 dark:hover:border-blue-600/70',
    hoverSurfaceTint: 'from-blue-500/[0.04] via-transparent to-transparent dark:from-blue-400/[0.07]',
  },
  interactive: {
    icon: <Layers className="w-5 h-5" />,
    iconBg: 'bg-teal-50 text-teal-700 border border-teal-200/70 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800/60',
    topBarBg: 'bg-teal-500/80',
    accentText: 'text-teal-700 dark:text-teal-400',
    hoverBorder: 'hover:border-teal-300 dark:hover:border-teal-600/70',
    hoverSurfaceTint: 'from-teal-500/[0.04] via-transparent to-transparent dark:from-teal-400/[0.07]',
  },
  presentation: {
    icon: <Presentation className="w-5 h-5" />,
    iconBg: 'bg-amber-50 text-amber-700 border border-amber-200/70 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60',
    topBarBg: 'bg-amber-500/80',
    accentText: 'text-amber-700 dark:text-amber-400',
    hoverBorder: 'hover:border-amber-300 dark:hover:border-amber-600/70',
    hoverSurfaceTint: 'from-amber-500/[0.05] via-transparent to-transparent dark:from-amber-400/[0.07]',
  },
  mindmap: {
    icon: <Network className="w-5 h-5" />,
    iconBg: 'bg-cyan-50 text-cyan-700 border border-cyan-200/70 dark:bg-cyan-950/60 dark:text-cyan-300 dark:border-cyan-800/60',
    topBarBg: 'bg-cyan-500/80',
    accentText: 'text-cyan-700 dark:text-cyan-400',
    hoverBorder: 'hover:border-cyan-300 dark:hover:border-cyan-600/70',
    hoverSurfaceTint: 'from-cyan-500/[0.04] via-transparent to-transparent dark:from-cyan-400/[0.07]',
  },
  'classroom-coach': {
    icon: <Flame className="w-5 h-5" />,
    iconBg: 'bg-orange-50 text-orange-700 border border-orange-200/70 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800/60',
    topBarBg: 'bg-orange-500/80',
    accentText: 'text-orange-700 dark:text-orange-400',
    hoverBorder: 'hover:border-orange-300 dark:hover:border-orange-600/70',
    hoverSurfaceTint: 'from-orange-500/[0.04] via-transparent to-transparent dark:from-orange-400/[0.07]',
  },
  competition: {
    icon: <Trophy className="w-5 h-5" />,
    iconBg: 'bg-emerald-50 text-emerald-700 border border-emerald-200/70 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60',
    topBarBg: 'bg-emerald-500/80',
    accentText: 'text-emerald-700 dark:text-emerald-400',
    hoverBorder: 'hover:border-emerald-300 dark:hover:border-emerald-600/70',
    hoverSurfaceTint: 'from-emerald-500/[0.04] via-transparent to-transparent dark:from-emerald-400/[0.07]',
  },
  game: {
    icon: <Gamepad2 className="w-5 h-5" />,
    iconBg: 'bg-rose-50 text-rose-700 border border-rose-200/70 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/60',
    topBarBg: 'bg-rose-500/80',
    accentText: 'text-rose-700 dark:text-rose-400',
    hoverBorder: 'hover:border-rose-300 dark:hover:border-rose-600/70',
    hoverSurfaceTint: 'from-rose-500/[0.04] via-transparent to-transparent dark:from-rose-400/[0.07]',
  },
  reel: {
    icon: <Film className="w-5 h-5" />,
    iconBg: 'bg-indigo-50 text-indigo-700 border border-indigo-200/70 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/60',
    topBarBg: 'bg-indigo-500/80',
    accentText: 'text-indigo-700 dark:text-indigo-400',
    hoverBorder: 'hover:border-indigo-300 dark:hover:border-indigo-600/70',
    hoverSurfaceTint: 'from-indigo-500/[0.04] via-transparent to-transparent dark:from-indigo-400/[0.07]',
  },
  questions: {
    icon: <FileQuestion className="w-5 h-5" />,
    iconBg: 'bg-violet-50 text-violet-700 border border-violet-200/70 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800/60',
    topBarBg: 'bg-violet-500/80',
    accentText: 'text-violet-700 dark:text-violet-400',
    hoverBorder: 'hover:border-violet-300 dark:hover:border-violet-600/70',
    hoverSurfaceTint: 'from-violet-500/[0.04] via-transparent to-transparent dark:from-violet-400/[0.07]',
  },
  audit: {
    icon: <ShieldCheck className="w-5 h-5" />,
    iconBg: 'bg-slate-100 text-slate-700 border border-slate-200/80 dark:bg-slate-800/80 dark:text-slate-300 dark:border-slate-700',
    topBarBg: 'bg-[#C6A253]',
    accentText: 'text-slate-700 dark:text-slate-300',
    hoverBorder: 'hover:border-[#C6A253]/80',
    hoverSurfaceTint: 'from-amber-500/[0.04] via-transparent to-transparent dark:from-amber-400/[0.06]',
  },
  history: {
    icon: <History className="w-5 h-5" />,
    iconBg: 'bg-sky-50 text-sky-700 border border-sky-200/70 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/60',
    topBarBg: 'bg-sky-500/80',
    accentText: 'text-sky-700 dark:text-sky-400',
    hoverBorder: 'hover:border-sky-300 dark:hover:border-sky-600/70',
    hoverSurfaceTint: 'from-sky-500/[0.04] via-transparent to-transparent dark:from-sky-400/[0.07]',
  },
};

export const HomeModuleCardsGrid: React.FC<HomeModuleCardsGridProps> = ({
  lang,
  focusedProject,
  projects,
  readiness,
  isGenerating = false,
  generatingModuleId = null,
  generatingLabel = '',
  canDirectGenerate = true,
  isOnline = true,
  teacherName = '',
  schoolName = '',
  onSelectFocusedProject,
  onOpenModule,
  onEnsureFullProject,
  onNotify,
  onGenerateModule,
  onGenerateAllMissing,
}) => {
  const isRtl = lang === 'ar';
  const showSpinnerOverlay = isGenerating || generatingModuleId !== null;
  const [cardsEntered, setCardsEntered] = useState(false);
  const [entranceSettled, setEntranceSettled] = useState(false);
  const [openMenuModId, setOpenMenuModId] = useState<LessonModuleId | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<ModuleCategoryFilter>('all');

  // Trigger smooth staggered Tailwind entrance transitions on mount and when switching focused lesson
  useEffect(() => {
    setCardsEntered(false);
    setEntranceSettled(false);
    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setCardsEntered(true);
      });
    });
    const settleTimer = window.setTimeout(() => {
      setEntranceSettled(true);
    }, 650);

    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
      window.clearTimeout(settleTimer);
    };
  }, [focusedProject.id]);

  const missingGeneratableIds = readiness.modules
    .filter((mod) => !mod.ready && DIRECT_GENERATABLE_MODULES.includes(mod.id))
    .map((mod) => mod.id);

  const activeGeneratingModule = generatingModuleId
    ? readiness.modules.find((m) => m.id === generatingModuleId) || null
    : null;

  const resolvedSpinnerTitle = isRtl
    ? 'جارٍ توليد المكونات التعليمية...'
    : 'Generating Educational Modules...';

  const resolvedSpinnerSubtitle =
    generatingLabel ||
    (activeGeneratingModule
      ? isRtl
        ? `يتم الآن إعداد «${activeGeneratingModule.title}» من محتوى الدرس`
        : `Building "${activeGeneratingModule.title}" from your lesson content`
      : isRtl
      ? 'يتم الآن تجهيز وبناء مكونات الدرس التفاعلية بالذكاء الاصطناعي'
      : 'Preparing your interactive lesson components with AI');

  const visibleModules =
    categoryFilter === 'all'
      ? readiness.modules
      : readiness.modules.filter((m) => (MODULE_CATEGORY_MAP[m.id] || 'teaching') === categoryFilter);

  const categoryFilters: { id: ModuleCategoryFilter; label: string }[] = [
    { id: 'all', label: isRtl ? `الكل (${readiness.modules.length})` : `All (${readiness.modules.length})` },
    { id: 'teaching', label: isRtl ? 'التدريس والعرض' : 'Teaching & Slides' },
    { id: 'engagement', label: isRtl ? 'التفاعل والأسئلة' : 'Interactive & Quizzes' },
    { id: 'quality', label: isRtl ? 'التدقيق والسجل' : 'Audit & History' },
  ];

  return (
    <section className="space-y-4">
      {/* Active Lesson Selector, Category Filter & Readiness Bar */}
      <div
        className={`app-surface-card rounded-2xl p-4 sm:p-5 space-y-4 transition-[opacity,transform,border-color,background-color] duration-300 ease-out motion-reduce:transition-none motion-reduce:opacity-100 motion-reduce:translate-y-0 ${
          cardsEntered ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-3.5 sm:gap-4">
          <div className="space-y-1.5 min-w-0">
            <p className="text-[11px] font-bold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]">
              {isRtl ? 'بوابة مكونات الدرس المفتوح · معاينة فورية' : 'Active Lesson Module Hub · Instant Preview'}
            </p>
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 sm:gap-2.5">
              <h2 className="text-base sm:text-lg font-extrabold text-[#0B1F3A] dark:text-white truncate max-w-full sm:max-w-md">
                {focusedProject.title}
              </h2>
              {projects.length > 1 && (
                <select
                  value={focusedProject.id}
                  disabled={showSpinnerOverlay}
                  onChange={(e) => onSelectFocusedProject(e.target.value)}
                  aria-label={isRtl ? 'تبديل الدرس المعروض' : 'Switch focused lesson'}
                  className="w-full sm:w-auto min-h-[42px] sm:min-h-0 px-3 py-2 sm:py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F4F6FA] dark:bg-slate-950 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 sm:max-w-[230px] truncate disabled:opacity-60 touch-manipulation"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 sm:gap-4 w-full sm:w-auto">
            {onGenerateAllMissing && canDirectGenerate && missingGeneratableIds.length > 0 && (
              <button
                type="button"
                disabled={showSpinnerOverlay}
                onClick={() => void onGenerateAllMissing(focusedProject, missingGeneratableIds)}
                className="w-full sm:w-auto min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-2 px-4 sm:px-3.5 py-2.5 sm:py-2 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white text-xs font-extrabold active:scale-[0.98] transition-all disabled:opacity-60 whitespace-nowrap shrink-0 touch-manipulation cursor-pointer"
              >
                {showSpinnerOverlay ? (
                  <Loader2 className="w-4 h-4 sm:w-3.5 sm:h-3.5 animate-spin text-[var(--brand-accent)]" />
                ) : (
                  <RefreshCw className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[var(--brand-accent)]" />
                )}
                <span>
                  {showSpinnerOverlay
                    ? isRtl
                      ? 'جارٍ التوليد...'
                      : 'Generating...'
                    : isRtl
                    ? `توليد المكونات (${missingGeneratableIds.length})`
                    : `Generate Missing (${missingGeneratableIds.length})`}
                </span>
              </button>
            )}

            <div className="w-full sm:w-auto sm:min-w-[210px] space-y-1.5">
              <div className="flex items-center justify-between text-xs gap-3">
                <span className="font-bold text-[#0B1F3A] dark:text-slate-200">
                  {isRtl ? 'جاهزية مكونات الدرس' : 'Module Readiness'}
                </span>
                <span className="font-mono-num tabular-nums font-extrabold text-emerald-700 dark:text-emerald-400">
                  {readiness.readyCount} / {readiness.totalCount} ({readiness.percent}%)
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-l from-emerald-500 to-teal-600 transition-transform duration-300 origin-right rtl:origin-right ltr:origin-left"
                  style={{ transform: `scaleX(${Math.max(0.03, readiness.percent / 100)})` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Clean Segmented Category Filter for effortless scanning */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-1 px-1">
          {categoryFilters.map((f) => {
            const active = categoryFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setCategoryFilter(f.id)}
                className={`min-h-[40px] sm:min-h-0 px-3.5 sm:px-3 py-2 sm:py-1.5 rounded-lg text-xs font-bold active:scale-[0.98] transition-all whitespace-nowrap shrink-0 touch-manipulation cursor-pointer ${
                  active
                    ? 'bg-[#0B1F3A] dark:bg-slate-800 text-white dark:text-[var(--brand-accent)] shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 bg-slate-50/80 dark:bg-slate-800/40 sm:bg-transparent hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-[#0B1F3A] dark:hover:text-white'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Upgraded Module Cards Grid with Circular Loading Spinner Overlay */}
      <div className="relative" aria-busy={showSpinnerOverlay}>
        {showSpinnerOverlay && (
          <div
            role="status"
            aria-live="polite"
            className="absolute inset-0 z-20 rounded-2xl bg-white/80 dark:bg-slate-950/80 backdrop-blur-[3px] flex items-center justify-center p-6 transition-opacity duration-200"
          >
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-xl px-7 py-6 max-w-sm w-full text-center space-y-3.5">
              {/* Circular Loading Spinner */}
              <div className="relative w-14 h-14 mx-auto flex items-center justify-center">
                <span
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full border-4 border-slate-200 dark:border-slate-700"
                />
                <span
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full border-4 border-transparent border-t-[var(--brand-primary)] border-e-[var(--brand-accent)] dark:border-t-[var(--brand-accent)] dark:border-e-white animate-spin motion-reduce:animate-none"
                />
                <Loader2
                  aria-hidden="true"
                  className="w-5 h-5 text-[var(--brand-primary)] dark:text-[var(--brand-accent)] animate-spin motion-reduce:animate-none"
                />
              </div>

              <div className="space-y-1">
                <p className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                  {resolvedSpinnerTitle}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {resolvedSpinnerSubtitle}
                </p>
              </div>
            </div>
          </div>
        )}

        <div
          className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 transition-opacity duration-200 ${
            showSpinnerOverlay ? 'opacity-45 pointer-events-none select-none' : ''
          }`}
        >
          {visibleModules.map((mod, index) => {
            const v = MODULE_VISUALS[mod.id] || MODULE_VISUALS.plan;
            const hasPreview = mod.previewSnippets.length > 0;
            const isCardGenerating = generatingModuleId === mod.id;
            const canGenerateThisCard =
              !mod.ready &&
              canDirectGenerate &&
              Boolean(onGenerateModule) &&
              DIRECT_GENERATABLE_MODULES.includes(mod.id);
            const staggerDelayClass = entranceSettled
              ? 'delay-0'
              : CARD_ENTRANCE_DELAYS[Math.min(index, CARD_ENTRANCE_DELAYS.length - 1)];

            const isMenuOpen = openMenuModId === mod.id;

            return (
              <div
                key={`${focusedProject.id}-${mod.id}`}
                role="button"
                tabIndex={showSpinnerOverlay ? -1 : 0}
                aria-disabled={showSpinnerOverlay}
                onClick={() => {
                  if (showSpinnerOverlay) return;
                  onOpenModule(focusedProject, mod.id);
                }}
                onKeyDown={(e) => {
                  if (showSpinnerOverlay) return;
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenModule(focusedProject, mod.id);
                  }
                }}
                className={`lesson-module-card group relative cursor-pointer text-start bg-white dark:bg-[#111A2C] border rounded-2xl p-5 flex flex-col justify-between gap-4 ${
                  isMenuOpen ? 'z-30' : 'z-0'
                } ${
                  entranceSettled
                    ? ''
                    : `${staggerDelayClass} ${
                        cardsEntered
                          ? 'opacity-100 translate-y-0 scale-100'
                          : 'opacity-0 translate-y-3 scale-[0.985]'
                      }`
                } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-accent)]/60 ${
                  isCardGenerating
                    ? 'border-[var(--brand-primary)] dark:border-[var(--brand-accent)] ring-2 ring-[var(--brand-accent)]/30'
                    : `border-slate-200/85 dark:border-slate-800 ${v.hoverBorder}`
                }`}
              >
                {/* Clipped decorative hover surface + subtle sheen sweep + hairline accent */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-2xl overflow-hidden"
                >
                  <span
                    className={`absolute inset-0 bg-gradient-to-br ${v.hoverSurfaceTint} opacity-0 group-hover:opacity-100 transition-opacity duration-250 ease-out motion-reduce:transition-none`}
                  />
                  <span className="lesson-module-sheen" />
                  <span
                    className={`absolute inset-x-0 top-0 h-0.5 ${v.topBarBg} ${
                      isCardGenerating ? 'scale-x-100' : 'scale-x-0 group-hover:scale-x-100'
                    } transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] origin-center motion-reduce:transition-none`}
                  />
                </span>

                <div className="relative z-10 space-y-3.5">
                  {/* Icon + Explicit Readiness Indicator + Quick Actions Dropdown */}
                  <div className="flex items-start justify-between gap-2">
                    <div
                      className={`lesson-module-icon w-11 h-11 rounded-xl ${v.iconBg} flex items-center justify-center`}
                    >
                      {isCardGenerating ? (
                        <Loader2 className="w-5 h-5 animate-spin motion-reduce:animate-none" />
                      ) : (
                        v.icon
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-extrabold whitespace-nowrap transition-transform duration-200 ease-out group-hover:scale-[1.03] motion-reduce:transform-none ${
                          isCardGenerating
                            ? 'text-[var(--brand-primary)] dark:text-[var(--brand-accent)]'
                            : mod.ready
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {isCardGenerating ? (
                          <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin motion-reduce:animate-none" />
                        ) : mod.ready ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>
                          {isCardGenerating
                            ? isRtl
                              ? 'جارٍ التوليد...'
                              : 'Generating...'
                            : mod.readyLabel}
                        </span>
                      </span>
                      <ModuleQuickActionsMenu
                        project={focusedProject}
                        moduleId={mod.id}
                        lang={lang}
                        ready={mod.ready}
                        isOnline={isOnline}
                        teacherName={teacherName}
                        schoolName={schoolName}
                        onEnsureFullProject={onEnsureFullProject}
                        onOpenModule={() => onOpenModule(focusedProject, mod.id)}
                        onNotify={onNotify}
                        onOpenChange={(opened) =>
                          setOpenMenuModId((prev) =>
                            opened ? mod.id : prev === mod.id ? null : prev
                          )
                        }
                      />
                    </div>
                  </div>

                  {/* Module Title & Subtitle */}
                  <div className="space-y-1">
                    <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100 leading-snug group-hover:text-[var(--brand-primary)] dark:group-hover:text-[var(--brand-accent)] transition-colors duration-200">
                      {mod.title}
                    </h3>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-2">
                      {mod.subtitle}
                    </p>
                  </div>

                  {/* Live Quick Preview of Ready Content */}
                  <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800/90 space-y-1.5 opacity-85 group-hover:opacity-100 transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:-translate-y-0.5 motion-reduce:transform-none">
                    <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-500 dark:text-slate-400">
                      <Eye className={`w-3 h-3 shrink-0 transition-transform duration-200 group-hover:scale-110 motion-reduce:transform-none ${v.accentText}`} />
                      <span>{mod.previewLabel}</span>
                    </div>
                    {hasPreview ? (
                      <ul className="space-y-1">
                        {mod.previewSnippets.slice(0, 2).map((line, idx) => (
                          <li
                            key={idx}
                            className="text-[11px] text-slate-700 dark:text-slate-300 truncate leading-snug flex items-center gap-1.5"
                          >
                            <span className={`font-bold shrink-0 ${v.accentText}`} aria-hidden="true">
                              ›
                            </span>
                            <span className="truncate">{line}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                        {isRtl
                          ? 'انقر لتوليد وتخصيص هذا المكوّن فورًا من نص الدرس.'
                          : 'Click to generate and customize this module from your lesson.'}
                      </p>
                    )}
                  </div>
                </div>

                {/* Footer Metric + Direct Generate / Open Affordance */}
                <div className="relative z-10 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                  <span className={`font-bold font-mono-num tabular-nums ${v.accentText}`}>
                    {mod.metric}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    {canGenerateThisCard && (
                      <button
                        type="button"
                        disabled={showSpinnerOverlay}
                        onClick={(e) => {
                          e.stopPropagation();
                          void onGenerateModule?.(focusedProject, mod.id);
                        }}
                        className="inline-flex items-center justify-center gap-1 min-h-[38px] sm:min-h-0 px-3.5 sm:px-2.5 py-2 sm:py-1 rounded-lg sm:rounded-md bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white text-xs sm:text-[11px] font-bold transition-[background-color,transform] duration-150 hover:scale-[1.03] active:scale-[0.97] whitespace-nowrap shrink-0 touch-manipulation cursor-pointer"
                      >
                        <span>{isRtl ? 'توليد الآن' : 'Generate'}</span>
                      </button>
                    )}
                    <span className="inline-flex items-center gap-1 font-bold text-slate-500 dark:text-slate-400 group-hover:text-[#0B1F3A] dark:group-hover:text-white transition-colors duration-200 whitespace-nowrap">
                      <span>{isRtl ? 'فتح' : 'Open'}</span>
                      {isRtl ? (
                        <ArrowLeft className="lesson-module-cta-arrow w-3.5 h-3.5" />
                      ) : (
                        <ArrowRight className="lesson-module-cta-arrow w-3.5 h-3.5" />
                      )}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
