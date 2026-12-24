import React from 'react';
import {
  BookOpen,
  Clock,
  Compass,
  Globe,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  X,
} from 'lucide-react';
import type { AppLanguage, LessonProject } from '../types/lesson';
import type { NavSection } from '../services/appRouteUtils';
import { stripAdaptedTitleSuffix } from '../utils/officialPrepHelper';
import { AppBrandLogo } from './AppBrandLogo';
import { PWAInstallButton } from './PWAControls';

export interface SidebarNavItem {
  id: NavSection;
  label: string;
  icon: React.ReactNode;
  badge?: number;
}

export interface SidebarNavGroup {
  id: string;
  label: string;
  items: SidebarNavItem[];
}

interface AppSidebarNavProps {
  lang: AppLanguage;
  isRtl: boolean;
  mobileMenuOpen: boolean;
  sidebarCollapsed: boolean;
  section: NavSection;
  activeProjectId: string | null;
  navGroups: SidebarNavGroup[];
  recentQuickLessons: LessonProject[];
  darkMode: boolean;
  isDemoSession: boolean;
  authActionLabel: string;
  onCloseMobileMenu: () => void;
  onToggleSidebarCollapsed: () => void;
  onNavClick: (section: NavSection) => void;
  onOpenRecentProject: (project: LessonProject) => void;
  onToggleLanguage: () => void;
  onToggleThemeMode: () => void;
  onStartTour: () => void;
  onSignOutOrSignIn: () => void | Promise<void>;
}

export const AppSidebarNav: React.FC<AppSidebarNavProps> = ({
  lang,
  isRtl,
  mobileMenuOpen,
  sidebarCollapsed,
  section,
  activeProjectId,
  navGroups,
  recentQuickLessons,
  darkMode,
  isDemoSession,
  authActionLabel,
  onCloseMobileMenu,
  onToggleSidebarCollapsed,
  onNavClick,
  onOpenRecentProject,
  onToggleLanguage,
  onToggleThemeMode,
  onStartTour,
  onSignOutOrSignIn,
}) => {
  return (
    <>
      {mobileMenuOpen && (
        <div
          onClick={onCloseMobileMenu}
          className="fixed inset-0 z-40 bg-black/55 backdrop-blur-[1px] lg:hidden"
        />
      )}

      <aside
        aria-label={isRtl ? 'القائمة الجانبية' : 'Sidebar navigation'}
        className={`${
          mobileMenuOpen
            ? `fixed inset-y-0 z-50 flex w-[min(84vw,288px)] shadow-2xl ${isRtl ? 'right-0' : 'left-0'}`
            : 'hidden'
        } lg:sticky lg:top-0 lg:h-screen lg:z-auto lg:flex ${
          sidebarCollapsed ? 'lg:w-[76px]' : 'lg:w-[264px]'
        } lg:shrink-0 lg:shadow-none bg-gradient-to-b from-[var(--brand-primary)] via-[var(--brand-primary)] to-[var(--brand-primary-hover)] text-white flex-col no-print transition-[width,background-color] duration-200 border-e border-white/[0.08]`}
      >
        <div
          className={`${
            sidebarCollapsed ? 'lg:px-3 lg:flex-col lg:justify-center lg:gap-2.5' : 'px-4 justify-between gap-2'
          } py-3.5 border-b border-white/10 flex items-center`}
        >
          <AppBrandLogo
            lang={lang}
            variant="sidebar"
            iconOnly={sidebarCollapsed}
            onClick={() => onNavClick('dashboard')}
          />
          <button
            type="button"
            onClick={onToggleSidebarCollapsed}
            title={
              sidebarCollapsed
                ? isRtl
                  ? 'توسيع القائمة الجانبية'
                  : 'Expand sidebar'
                : isRtl
                ? 'تصغير القائمة الجانبية لتوسيع مساحة العمل'
                : 'Collapse sidebar for wider workspace'
            }
            aria-label={
              sidebarCollapsed
                ? isRtl
                  ? 'توسيع القائمة الجانبية'
                  : 'Expand sidebar'
                : isRtl
                ? 'تصغير القائمة الجانبية'
                : 'Collapse sidebar'
            }
            className={`hidden lg:inline-flex items-center justify-center p-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors shrink-0 ${
              sidebarCollapsed ? 'mx-auto' : ''
            }`}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="w-4 h-4 text-[var(--brand-accent)]" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
          <button
            type="button"
            onClick={onCloseMobileMenu}
            className="lg:hidden inline-flex items-center justify-center min-h-[44px] min-w-[44px] p-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 active:scale-95 transition-transform"
            aria-label="Close menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className={`flex-1 ${sidebarCollapsed ? 'lg:px-2' : 'px-3'} py-4 space-y-4 overflow-y-auto`}>
          {navGroups.map((group, groupIndex) => (
            <div
              key={group.id}
              className={groupIndex > 0 ? 'pt-3.5 border-t border-white/[0.08] space-y-1' : 'space-y-1'}
            >
              <p
                className={`px-3 pb-1 text-[10.5px] font-bold tracking-wide text-slate-400/90 ${
                  sidebarCollapsed ? 'lg:hidden' : ''
                }`}
              >
                {group.label}
              </p>
              {group.items.map((item) => {
                const isHomeGroup =
                  item.id === 'dashboard' &&
                  (section === 'dashboard' ||
                    section === 'presentations' ||
                    section === 'interactive' ||
                    section === 'questions');
                const isExecutedGroup =
                  item.id === 'executed-projects' &&
                  (section === 'executed-projects' || section === 'library');
                const active = !activeProjectId && (section === item.id || isHomeGroup || isExecutedGroup);
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-tour={`nav-${item.id}`}
                    onClick={() => onNavClick(item.id)}
                    title={item.label}
                    className={`w-full flex items-center ${
                      sidebarCollapsed ? 'lg:justify-center lg:px-2' : 'gap-3 px-3.5'
                    } min-h-[44px] lg:min-h-0 py-2.5 rounded-xl text-[13.5px] transition-all duration-150 whitespace-nowrap ${
                      active
                        ? 'bg-white/12 text-white font-bold ring-1 ring-white/15 shadow-xs'
                        : 'text-slate-300/90 font-medium hover:bg-white/[0.06] hover:text-white'
                    }`}
                  >
                    <span className={`shrink-0 transition-colors ${active ? 'text-[var(--brand-accent)]' : 'text-slate-400'}`}>
                      {item.icon}
                    </span>
                    <span className={`truncate flex-1 text-start ${sidebarCollapsed ? 'lg:hidden' : ''}`}>
                      {item.label}
                    </span>
                    {typeof item.badge === 'number' && item.badge > 0 && !sidebarCollapsed && (
                      <span
                        className={`px-1.5 py-0.5 rounded-md text-[10.5px] font-mono-num font-bold tabular-nums shrink-0 ${
                          active
                            ? 'bg-[var(--brand-accent)] text-[#0B1F3A]'
                            : 'bg-white/10 text-slate-200'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}

          {recentQuickLessons.length > 0 && (
            <div
              className={`pt-3 border-t border-white/10 space-y-1 ${
                sidebarCollapsed ? 'lg:hidden' : ''
              }`}
            >
              <p className="px-3 pb-1 text-[10px] font-bold tracking-wide text-slate-400 flex items-center gap-1.5">
                <Clock className="w-3 h-3 text-[var(--brand-accent)]" />
                <span>{isRtl ? 'وصول سريع لآخر الدروس' : 'Recent Lessons'}</span>
              </p>
              {recentQuickLessons.map((proj) => {
                const isOpenNow = activeProjectId === proj.id;
                const cleanTitle = stripAdaptedTitleSuffix(proj.title) || proj.title;
                return (
                  <button
                    key={proj.id}
                    type="button"
                    onClick={() => onOpenRecentProject(proj)}
                    title={cleanTitle}
                    className={`w-full flex items-center gap-2.5 px-3 min-h-[42px] lg:min-h-0 py-2 lg:py-1.5 rounded-lg text-xs text-start transition-colors ${
                      isOpenNow
                        ? 'bg-white/12 text-white font-bold'
                        : 'text-slate-300/90 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <BookOpen
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isOpenNow ? 'text-[var(--brand-accent)]' : 'text-slate-400'
                      }`}
                    />
                    <span className="truncate">{cleanTitle}</span>
                  </button>
                );
              })}
            </div>
          )}
        </nav>

        <div className={`p-3 pb-safe lg:pb-3 border-t border-white/10 bg-black/15 space-y-2 ${sidebarCollapsed ? 'lg:hidden' : ''}`}>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleLanguage}
              className="flex-1 flex items-center justify-center gap-1.5 min-h-[42px] lg:min-h-0 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-200 whitespace-nowrap"
            >
              <Globe className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
              <span>{lang === 'ar' ? 'English' : 'العربية'}</span>
            </button>
            <button
              type="button"
              onClick={onToggleThemeMode}
              className="flex items-center justify-center min-h-[42px] min-w-[42px] lg:min-h-0 lg:min-w-0 px-2.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-200"
              title={
                darkMode
                  ? isRtl
                    ? 'التبديل إلى النمط النهاري'
                    : 'Switch to Light Mode'
                  : isRtl
                  ? 'التبديل إلى النمط الليلي'
                  : 'Switch to Dark Mode'
              }
              aria-label={isRtl ? 'تبديل النمط الليلي' : 'Toggle Dark Mode'}
            >
              {darkMode ? (
                <Sun className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
              )}
            </button>
            <button
              type="button"
              onClick={onStartTour}
              className="flex items-center justify-center min-h-[42px] min-w-[42px] lg:min-h-0 lg:min-w-0 px-2.5 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-200"
              title={isRtl ? 'جولة تعريفية في المنصة' : 'Quick Workspace Tour'}
              aria-label={isRtl ? 'جولة تعريفية في المنصة' : 'Quick Workspace Tour'}
            >
              <Compass className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
            </button>
            <button
              type="button"
              onClick={() => void onSignOutOrSignIn()}
              className="flex items-center justify-center gap-1.5 min-h-[42px] min-w-[42px] lg:min-h-0 lg:min-w-0 px-2.5 py-2 rounded-lg bg-white/5 hover:bg-red-500/20 text-xs font-semibold text-slate-200"
              title={authActionLabel}
              aria-label={authActionLabel}
              data-demo={isDemoSession ? 'true' : 'false'}
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="sm:hidden pt-1">
            <PWAInstallButton lang={lang} />
          </div>
        </div>
      </aside>
    </>
  );
};
