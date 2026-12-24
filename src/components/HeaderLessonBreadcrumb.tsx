import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Check, ChevronDown, Home, Search } from 'lucide-react';
import type { AppLanguage, LessonProject } from '../types/lesson';
import { stripAdaptedTitleSuffix } from '../utils/officialPrepHelper';

interface HeaderLessonBreadcrumbProps {
  lang: AppLanguage;
  activeProject: LessonProject | null;
  projects: LessonProject[];
  sectionLabel: string;
  isDashboardHome: boolean;
  onGoHome: () => void;
  onSelectProject: (project: LessonProject) => void;
}

export const HeaderLessonBreadcrumb: React.FC<HeaderLessonBreadcrumbProps> = ({
  lang,
  activeProject,
  projects,
  sectionLabel,
  isDashboardHome,
  onGoHome,
  onSelectProject,
}) => {
  const isRtl = lang === 'ar';
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [filterText, setFilterText] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!switcherOpen) return;
    setFilterText('');
    const tId = window.setTimeout(() => inputRef.current?.focus(), 20);
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setSwitcherOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSwitcherOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(tId);
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [switcherOpen]);

  const switchableLessons = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return projects
      .filter((p) => p.status !== 'archived')
      .filter((p) => {
        if (!q) return true;
        return (
          (p.title || '').toLowerCase().includes(q) ||
          (p.subject || '').toLowerCase().includes(q) ||
          (p.grade || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 12);
  }, [projects, filterText]);

  if (!activeProject) {
    return (
      <div className="flex items-center gap-1.5 min-w-0">
        {!isDashboardHome && (
          <>
            <button
              type="button"
              onClick={onGoHome}
              className="hidden sm:inline-flex items-center gap-1 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-[#0B1F3A] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
              title={isRtl ? 'العودة للرئيسية' : 'Back to Home'}
            >
              <Home className="w-3.5 h-3.5" />
              <span>{isRtl ? 'الرئيسية' : 'Home'}</span>
            </button>
            <span className="hidden sm:inline text-slate-300 dark:text-slate-600 text-xs select-none">/</span>
          </>
        )}
        <p className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100 truncate">
          {sectionLabel}
        </p>
      </div>
    );
  }

  const cleanActiveTitle = stripAdaptedTitleSuffix(activeProject.title) || activeProject.title;

  return (
    <div className="flex items-center gap-1.5 min-w-0" ref={containerRef}>
      <button
        type="button"
        onClick={onGoHome}
        className="hidden sm:inline-flex items-center gap-1 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-[#0B1F3A] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
        title={isRtl ? 'العودة إلى قائمة الدروس' : 'Back to My Lessons'}
      >
        <Home className="w-3.5 h-3.5" />
        <span>{isRtl ? 'دروسي' : 'Lessons'}</span>
      </button>
      <span className="hidden sm:inline text-slate-300 dark:text-slate-600 text-xs select-none">/</span>

      <div className="relative min-w-0 flex-1 sm:flex-initial">
        <button
          type="button"
          onClick={() => setSwitcherOpen((v) => !v)}
          aria-expanded={switcherOpen}
          title={isRtl ? 'تبديل سريع إلى درس آخر' : 'Switch quickly to another lesson'}
          className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-2 py-1.5 -mx-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-[13.5px] sm:text-sm font-bold text-[#0B1F3A] dark:text-slate-100 transition-colors max-w-full sm:max-w-[300px] md:max-w-[360px]"
        >
          <span className="truncate">{cleanActiveTitle}</span>
          {projects.length > 1 && (
            <ChevronDown
              className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-150 ${
                switcherOpen ? 'rotate-180' : ''
              }`}
            />
          )}
        </button>

        {switcherOpen && projects.length > 1 && (
          <div
            className="fixed inset-x-3 top-16 sm:absolute sm:inset-auto sm:start-0 sm:mt-2 sm:w-[340px] rounded-2xl sm:rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden z-50"
            role="menu"
          >
            <div className="p-2.5 sm:p-2 border-b border-slate-100 dark:border-slate-800">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-2.5" />
                <input
                  ref={inputRef}
                  type="text"
                  value={filterText}
                  onChange={(e) => setFilterText(e.target.value)}
                  placeholder={isRtl ? 'تبديل سريع إلى درس...' : 'Switch to lesson...'}
                  className="w-full ps-8 pe-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-950 text-xs text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[var(--brand-primary)]"
                />
              </div>
            </div>

            <div className="max-h-[60dvh] sm:max-h-72 overflow-y-auto py-1">
              {switchableLessons.length === 0 ? (
                <p className="px-3 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                  {isRtl ? 'لا توجد دروس مطابقة.' : 'No matching lessons.'}
                </p>
              ) : (
                switchableLessons.map((proj) => {
                  const isCurrent = proj.id === activeProject.id;
                  const cleanTitle = stripAdaptedTitleSuffix(proj.title) || proj.title;
                  return (
                    <button
                      key={proj.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setSwitcherOpen(false);
                        if (!isCurrent) onSelectProject(proj);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3 py-2.5 sm:py-2 min-h-[44px] sm:min-h-0 text-start transition-colors ${
                        isCurrent
                          ? 'bg-[var(--brand-accent-soft)]/50 dark:bg-slate-800 text-[#0B1F3A] dark:text-white'
                          : 'text-[#0B1F3A] dark:text-slate-200 hover:bg-[#F7F9FC] dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <BookOpen className="w-3.5 h-3.5 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)] shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold truncate">{cleanTitle}</p>
                        <p className="text-[10.5px] sm:text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {[proj.subject, proj.grade].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                      {isCurrent && (
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
