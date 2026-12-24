import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  Loader2,
  Save,
} from 'lucide-react';
import type { AppLanguage } from '../types/lesson';
import type { WorkspaceTab } from './ProjectWorkspace';

export interface WorkspaceQuickTabMeta {
  id: WorkspaceTab;
  label: string;
  icon: React.ReactNode;
  iconBoxActive: string;
  iconBoxIdle: string;
}

interface WorkspaceQuickNavBarProps {
  lang: AppLanguage;
  activeTab: WorkspaceTab;
  tabs: WorkspaceQuickTabMeta[];
  dirty: boolean;
  saving: boolean;
  autoSaving: boolean;
  onSelectTab: (tab: WorkspaceTab) => void;
  onSave: () => void;
}

export const WorkspaceQuickNavBar: React.FC<WorkspaceQuickNavBarProps> = ({
  lang,
  activeTab,
  tabs,
  dirty,
  saving,
  autoSaving,
  onSelectTab,
  onSave,
}) => {
  const isRtl = lang === 'ar';
  const [menuOpen, setMenuOpen] = useState(false);
  const [showTopBtn, setShowTopBtn] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const currentIdx = tabs.findIndex((t) => t.id === activeTab);
  const currentTab = currentIdx >= 0 ? tabs[currentIdx] : null;
  const prevTab = currentIdx > 0 ? tabs[currentIdx - 1] : null;
  const nextTab = currentIdx >= 0 && currentIdx < tabs.length - 1 ? tabs[currentIdx + 1] : null;

  useEffect(() => {
    const onScroll = () => {
      setShowTopBtn(window.scrollY > 360);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  if (activeTab === 'hub' || !currentTab) return null;

  return (
    <div
      className="lg:sticky lg:top-[58px] z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 shadow-xs no-print transition-colors"
      aria-label={isRtl ? 'التنقل السريع بين أقسام الدرس' : 'Quick lesson module navigation'}
    >
      {/* Left / Start: Hub Return + Current Module Jump Menu */}
      <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
        <button
          type="button"
          onClick={() => onSelectTab('hub')}
          className="inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 px-2.5 py-1.5 rounded-xl sm:rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[var(--brand-accent-strong)] transition-colors whitespace-nowrap shrink-0"
          title={isRtl ? 'العودة إلى شبكة بطاقات الدرس' : 'Back to all lesson cards'}
        >
          <LayoutGrid className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
          <span className="hidden sm:inline">{isRtl ? 'بطاقات الدرس' : 'All Modules'}</span>
        </button>

        {/* Jump-to-Module Dropdown (Mobile Bottom Sheet / Desktop Popover) */}
        <div className="relative min-w-0 flex-1 sm:flex-initial" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            className="w-full sm:w-auto inline-flex items-center gap-2 min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded-xl sm:rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-extrabold text-[#0B1F3A] dark:text-white hover:border-[var(--brand-primary)] transition-colors max-w-full sm:max-w-[300px]"
          >
            <span
              className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 ${currentTab.iconBoxActive}`}
            >
              {currentTab.icon}
            </span>
            <span className="truncate flex-1 text-start">{currentTab.label}</span>
            <span className="text-[10px] font-mono-num tabular-nums text-slate-400 shrink-0">
              {currentIdx + 1}/{tabs.length}
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-150 ${
                menuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {menuOpen && (
            <>
              <div
                className="sm:hidden fixed inset-0 bg-slate-950/40 backdrop-blur-[1px] z-40"
                onClick={() => setMenuOpen(false)}
                aria-hidden="true"
              />
              <div
                className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] sm:absolute sm:inset-auto sm:start-0 sm:mt-2 sm:w-[min(92vw,520px)] rounded-2xl sm:rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl sm:shadow-xl p-2.5 sm:p-2 z-50"
                role="menu"
              >
                <div className="sm:hidden w-10 h-1 rounded-full bg-slate-200 dark:bg-slate-700 mx-auto mb-2" aria-hidden="true" />
                <div className="px-2 py-1.5 text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center justify-between border-b border-slate-100 dark:border-slate-800 mb-1.5">
                  <span>{isRtl ? 'الانتقال السريع إلى قسم:' : 'Jump directly to module:'}</span>
                  <span className="font-mono-num tabular-nums">{tabs.length}</span>
                </div>
                <div className="space-y-2.5 max-h-[58dvh] sm:max-h-[64vh] overflow-y-auto px-0.5">
                  {(
                    [
                      {
                        key: 'prep',
                        label: isRtl ? 'التحضير والخطة' : 'Planning & Prep',
                        ids: ['plan', 'assistant', 'mindmap', 'flashcards'],
                      },
                      {
                        key: 'visuals',
                        label: isRtl ? 'العرض والمرئيات' : 'Deck & Visuals',
                        ids: ['presentation', 'reel'],
                      },
                      {
                        key: 'assess',
                        label: isRtl ? 'التقييم والمسابقات' : 'Assessment & Quizzes',
                        ids: ['questions', 'competition'],
                      },
                      {
                        key: 'engage',
                        label: isRtl ? 'التفاعل والألعاب' : 'Interactive & Games',
                        ids: ['interactive', 'game', 'classroom-coach'],
                      },
                      {
                        key: 'share',
                        label: isRtl ? 'المشاركة والتصدير والسجل' : 'Exports & History',
                        ids: ['downloads', 'audit', 'history'],
                      },
                    ] as const
                  ).map((cluster) => {
                    const clusterTabs = tabs.filter((t) =>
                      (cluster.ids as readonly string[]).includes(t.id)
                    );
                    if (clusterTabs.length === 0) return null;
                    return (
                      <div key={cluster.key}>
                        <div className="px-2 py-1 text-[10px] font-extrabold text-slate-500 dark:text-slate-400">
                          {cluster.label}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                          {clusterTabs.map((tab) => {
                            const idx = tabs.findIndex((t) => t.id === tab.id);
                            const isCurrent = tab.id === activeTab;
                            return (
                              <button
                                key={tab.id}
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setMenuOpen(false);
                                  onSelectTab(tab.id);
                                }}
                                className={`flex items-center gap-2.5 px-3 py-2.5 sm:px-2.5 sm:py-2 min-h-[44px] sm:min-h-0 rounded-xl sm:rounded-lg text-start text-xs font-bold transition-colors ${
                                  isCurrent
                                    ? 'bg-[var(--brand-primary)] text-white'
                                    : 'text-[#0B1F3A] dark:text-slate-200 hover:bg-[#F7F9FC] dark:hover:bg-slate-800'
                                }`}
                              >
                                <span
                                  className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 ${
                                    isCurrent ? tab.iconBoxActive : tab.iconBoxIdle
                                  }`}
                                >
                                  {tab.icon}
                                </span>
                                <span className="truncate flex-1">{tab.label}</span>
                                <span
                                  className={`text-[10px] font-mono-num tabular-nums shrink-0 ${
                                    isCurrent ? 'text-white/75' : 'text-slate-400'
                                  }`}
                                >
                                  {idx + 1}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Right / End: Prev/Next Module + Save + Back to Top */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-800/80 p-0.5">
          <button
            type="button"
            disabled={!prevTab}
            onClick={() => prevTab && onSelectTab(prevTab.id)}
            title={
              prevTab
                ? isRtl
                  ? `السابق: ${prevTab.label}`
                  : `Previous: ${prevTab.label}`
                : undefined
            }
            className="inline-flex items-center justify-center gap-1 min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 px-2 py-1 rounded-md text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700 disabled:opacity-35 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
          >
            {isRtl ? <ChevronRight className="w-4 h-4 sm:w-3.5 sm:h-3.5" /> : <ChevronLeft className="w-4 h-4 sm:w-3.5 sm:h-3.5" />}
            <span className="hidden md:inline">{isRtl ? 'السابق' : 'Prev'}</span>
          </button>
          <span className="h-4 w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true" />
          <button
            type="button"
            disabled={!nextTab}
            onClick={() => nextTab && onSelectTab(nextTab.id)}
            title={
              nextTab
                ? isRtl
                  ? `التالي: ${nextTab.label}`
                  : `Next: ${nextTab.label}`
                : undefined
            }
            className="inline-flex items-center justify-center gap-1 min-h-[40px] min-w-[40px] sm:min-h-0 sm:min-w-0 px-2 py-1 rounded-md text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700 disabled:opacity-35 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
          >
            <span className="hidden md:inline">{isRtl ? 'التالي' : 'Next'}</span>
            {isRtl ? <ChevronLeft className="w-4 h-4 sm:w-3.5 sm:h-3.5" /> : <ChevronRight className="w-4 h-4 sm:w-3.5 sm:h-3.5" />}
          </button>
        </div>

        <button
          type="button"
          disabled={!dirty || saving || autoSaving}
          onClick={onSave}
          title={isRtl ? 'حفظ سريع للتعديلات (Ctrl+S)' : 'Quick Save (Ctrl+S)'}
          className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 px-3 py-1.5 rounded-xl sm:rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
            dirty
              ? 'bg-[var(--brand-primary)] text-white hover:bg-[var(--brand-primary-hover)]'
              : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 cursor-default'
          }`}
        >
          {saving || autoSaving ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : dirty ? (
            <Save className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
          ) : (
            <Check className="w-3.5 h-3.5" />
          )}
          <span className="hidden sm:inline">
            {saving || autoSaving
              ? isRtl
                ? 'جارٍ الحفظ...'
                : 'Saving...'
              : dirty
              ? isRtl
                ? 'حفظ (Ctrl+S)'
                : 'Save (Ctrl+S)'
              : isRtl
              ? 'محفوظ'
              : 'Saved'}
          </span>
        </button>

        {showTopBtn && (
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            title={isRtl ? 'العودة إلى أعلى الصفحة' : 'Scroll to top'}
            aria-label={isRtl ? 'العودة إلى أعلى الصفحة' : 'Scroll to top'}
            className="hidden sm:inline-flex p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-[var(--brand-accent-strong)] hover:text-[#0B1F3A] dark:hover:text-white transition-colors shrink-0"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};
