import React from 'react';
import { FolderDown, LayoutDashboard, Menu, QrCode, Upload } from 'lucide-react';
import type { NavSection } from '../services/appRouteUtils';

interface AppMobileBottomNavProps {
  isRtl: boolean;
  hasActiveProject: boolean;
  section: NavSection;
  mobileMenuOpen: boolean;
  onNavClick: (section: NavSection) => void;
  onOpenMobileMenu: () => void;
}

export const AppMobileBottomNav: React.FC<AppMobileBottomNavProps> = ({
  isRtl,
  hasActiveProject,
  section,
  mobileMenuOpen,
  onNavClick,
  onOpenMobileMenu,
}) => {
  const isHomeActive =
    !hasActiveProject &&
    (section === 'dashboard' ||
      section === 'presentations' ||
      section === 'interactive' ||
      section === 'questions');

  return (
    <nav
      aria-label={isRtl ? 'التنقل السريع للجوال' : 'Mobile quick navigation'}
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/96 dark:bg-slate-900/96 backdrop-blur-md border-t border-slate-200/90 dark:border-slate-800 px-1.5 pt-1.5 pb-safe no-print shadow-[0_-6px_24px_rgba(11,31,58,0.08)] dark:shadow-[0_-6px_24px_rgba(0,0,0,0.45)]"
    >
      <div className="grid grid-cols-5 items-center gap-1 max-w-lg mx-auto">
        <button
          type="button"
          onClick={() => onNavClick('dashboard')}
          className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[48px] py-1 px-0.5 rounded-xl text-[11px] font-bold transition-colors active:scale-95 ${
            isHomeActive
              ? 'text-[var(--brand-primary)] dark:text-[var(--brand-accent)] bg-[#0B1F3A]/[0.07] dark:bg-white/10'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          {isHomeActive && (
            <span
              aria-hidden="true"
              className="absolute top-0.5 inset-x-4 h-[2.5px] rounded-full bg-[var(--brand-accent-strong)] dark:bg-[var(--brand-accent)]"
            />
          )}
          <LayoutDashboard className="w-[18px] h-[18px]" />
          <span className="truncate max-w-full leading-tight">{isRtl ? 'الرئيسية' : 'Home'}</span>
        </button>

        <button
          type="button"
          onClick={() => onNavClick('student-tools')}
          className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[48px] py-1 px-0.5 rounded-xl text-[11px] font-bold transition-colors active:scale-95 ${
            !hasActiveProject && section === 'student-tools'
              ? 'text-[var(--brand-primary)] dark:text-[var(--brand-accent)] bg-[#0B1F3A]/[0.07] dark:bg-white/10'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          {!hasActiveProject && section === 'student-tools' && (
            <span
              aria-hidden="true"
              className="absolute top-0.5 inset-x-4 h-[2.5px] rounded-full bg-[var(--brand-accent-strong)] dark:bg-[var(--brand-accent)]"
            />
          )}
          <QrCode className="w-[18px] h-[18px]" />
          <span className="truncate max-w-full leading-tight">{isRtl ? 'أدوات QR' : 'QR Tools'}</span>
        </button>

        <button
          type="button"
          onClick={() => onNavClick('new')}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[48px] py-1 px-1.5 rounded-xl text-[11px] font-extrabold transition-all active:scale-95 shadow-sm ${
            !hasActiveProject && section === 'new'
              ? 'bg-[var(--brand-accent-strong)] text-white'
              : 'bg-[var(--brand-primary)] text-white'
          }`}
        >
          <Upload className="w-[18px] h-[18px] text-[var(--brand-accent)]" />
          <span className="truncate max-w-full leading-tight">{isRtl ? 'رفع درس' : 'Upload'}</span>
        </button>

        <button
          type="button"
          onClick={() => onNavClick('downloads')}
          className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[48px] py-1 px-0.5 rounded-xl text-[11px] font-bold transition-colors active:scale-95 ${
            !hasActiveProject && section === 'downloads'
              ? 'text-[var(--brand-primary)] dark:text-[var(--brand-accent)] bg-[#0B1F3A]/[0.07] dark:bg-white/10'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          {!hasActiveProject && section === 'downloads' && (
            <span
              aria-hidden="true"
              className="absolute top-0.5 inset-x-4 h-[2.5px] rounded-full bg-[var(--brand-accent-strong)] dark:bg-[var(--brand-accent)]"
            />
          )}
          <FolderDown className="w-[18px] h-[18px]" />
          <span className="truncate max-w-full leading-tight">{isRtl ? 'التنزيلات' : 'Exports'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenMobileMenu}
          className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[48px] py-1 px-0.5 rounded-xl text-[11px] font-bold transition-colors active:scale-95 ${
            mobileMenuOpen
              ? 'text-[var(--brand-primary)] dark:text-[var(--brand-accent)] bg-[#0B1F3A]/[0.07] dark:bg-white/10'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Menu className="w-[18px] h-[18px]" />
          <span className="truncate max-w-full leading-tight">{isRtl ? 'الخدمات' : 'Services'}</span>
        </button>
      </div>
    </nav>
  );
};
