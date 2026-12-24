import React from 'react';
import { Award, Palette } from 'lucide-react';
import type { AppLanguage, LessonProject, TeacherProfile } from '../types/lesson';
import { resolveActivePalette, type AppearanceSettings } from '../services/appearanceService';
import { AppBrandLogo } from './AppBrandLogo';
import { TeacherSidebarAllowanceMeter } from './TeacherDailyAllowanceMeter';
import { AiPlatformIndicator } from './AiPlatformIndicator';
import { ComfortableReadingToggle } from './ComfortableReadingToggle';

interface SiteAccountBannerProps {
  profile: TeacherProfile;
  isAdmin: boolean;
  isDemoSession: boolean;
  projects: LessonProject[];
  lang: AppLanguage;
  appearance: AppearanceSettings;
  gamification: {
    level: number;
    earnedBadgesCount: number;
    totalBadgesCount: number;
    totalXp: number;
  };
  comfortableReading: boolean;
  onToggleComfortableReading: () => void;
  onOpenAppearance: () => void;
  onGoHome: () => void;
  onOpenSettings: () => void;
  onOpenAllowanceDetails: () => void;
}

/**
 * Flagship Primary Site Banner placed across the top of the main workspace.
 * Band 1: Professional Institutional Brand Title (المعلّم الذكي / SMART TEACHER AI) + Teacher Identity (Name, Email, File #, Role).
 * Band 2: Level/Badges/XP, Live Daily AI Allowance Meter, AI Agent Switcher, Site Colors & Fonts Studio trigger, and Comfortable Reading Mode Toggle.
 */
export const SiteAccountBanner: React.FC<SiteAccountBannerProps> = ({
  profile,
  isAdmin,
  isDemoSession,
  projects,
  lang,
  appearance,
  gamification,
  comfortableReading,
  onToggleComfortableReading,
  onOpenAppearance,
  onGoHome,
  onOpenSettings,
  onOpenAllowanceDetails,
}) => {
  const isRtl = lang === 'ar';
  const initial = (profile.displayName || 'T').trim().charAt(0).toUpperCase();
  const activePalette = resolveActivePalette(appearance);

  return (
    <section
      aria-label={isRtl ? 'البانر الأساسي للمنصة والحساب' : 'Primary Site Brand & Account Banner'}
      dir={isRtl ? 'rtl' : 'ltr'}
      className="no-print relative overflow-hidden bg-gradient-to-l from-[var(--brand-primary)] via-[var(--brand-primary-hover)] to-[var(--brand-primary)] text-white border-b border-[var(--brand-accent)]/35 px-3 sm:px-6 py-2 sm:py-3 transition-colors duration-200"
    >
      {/* Subtle architectural accent top hairline */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-l from-transparent via-[var(--brand-accent)]/80 to-transparent"
      />

      <div className="max-w-7xl mx-auto space-y-2 sm:space-y-2.5">
        {/* Band 1: Professional App Brand Title + Teacher Identity */}
        <div className="flex items-center justify-between gap-2.5 sm:gap-x-6 sm:gap-y-2.5 pb-2 sm:pb-2.5 border-b border-white/[0.10]">
          <AppBrandLogo lang={lang} variant="banner" onClick={onGoHome} />

          <button
            type="button"
            onClick={onOpenSettings}
            title={isRtl ? 'فتح الملف الشخصي والأوسمة والإعدادات' : 'Open profile, badges & settings'}
            className="group flex items-center gap-2 sm:gap-3 text-start min-w-0 min-h-[44px] sm:min-h-0 hover:opacity-95 transition-opacity cursor-pointer"
          >
            <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/10 border border-[var(--brand-accent)]/55 text-[var(--brand-accent)] text-xs sm:text-sm font-extrabold flex items-center justify-center shrink-0 group-hover:bg-white/15 transition-colors">
              {initial}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="text-xs sm:text-[13.5px] font-extrabold text-white truncate max-w-[118px] sm:max-w-[200px] leading-tight">
                  {profile.displayName}
                </span>
                {(profile.fileNumber || isAdmin) && (
                  <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-bold text-[var(--brand-accent)] whitespace-nowrap">
                    {profile.fileNumber && (
                      <span className="font-mono-num tabular-nums">
                        {isRtl ? `ملف: ${profile.fileNumber}` : `File: ${profile.fileNumber}`}
                      </span>
                    )}
                    {profile.fileNumber && isAdmin && (
                      <span aria-hidden="true" className="text-white/35">
                        ·
                      </span>
                    )}
                    {isAdmin && <span>{isRtl ? 'مدير المنصة' : 'Platform Admin'}</span>}
                  </span>
                )}
              </div>
              <p className="hidden sm:block text-[11px] text-slate-200/85 truncate max-w-[260px] mt-0.5">
                {profile.email}
              </p>
              {(profile.fileNumber || isAdmin) && (
                <p className="sm:hidden text-[10px] font-bold text-[var(--brand-accent)] truncate max-w-[118px] mt-0.5">
                  {isAdmin
                    ? isRtl
                      ? 'مدير المنصة'
                      : 'Admin'
                    : isRtl
                    ? `ملف: ${profile.fileNumber}`
                    : `File: ${profile.fileNumber}`}
                </p>
              )}
            </div>
          </button>
        </div>

        {/* Band 2: Horizontally Scrollable Single-Row Rail on Mobile, Wrapped Layout on Tablet/Desktop */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar snap-x snap-mandatory pb-0.5 sm:pb-0 sm:flex-wrap sm:overflow-visible sm:justify-between sm:gap-2.5">
          <div className="flex items-center gap-2 sm:gap-2.5 sm:flex-wrap sm:flex-1 min-w-0 shrink-0 sm:shrink">
            {/* Level, Badges & XP */}
            <button
              type="button"
              onClick={onOpenSettings}
              title={isRtl ? 'عرض الأوسمة ومستوى الإنجاز' : 'View badges & achievements'}
              className="snap-start flex items-center gap-2 sm:gap-2.5 px-2.5 sm:px-3 py-1.5 min-h-[42px] sm:min-h-0 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/12 transition-colors text-start cursor-pointer whitespace-nowrap shrink-0"
            >
              <Award className="w-4 h-4 text-[var(--brand-accent)] shrink-0" />
              <div className="leading-tight">
                <p className="text-[11px] sm:text-[11.5px] font-bold text-white">
                  {isRtl
                    ? `المستوى ${gamification.level} · ${gamification.earnedBadgesCount}/${gamification.totalBadgesCount} أوسمة`
                    : `Level ${gamification.level} · ${gamification.earnedBadgesCount}/${gamification.totalBadgesCount} Badges`}
                </p>
                <p className="text-[10px] sm:text-[10.5px] font-mono-num tabular-nums font-bold text-[var(--brand-accent)] mt-0.5">
                  {gamification.totalXp} XP
                </p>
              </div>
            </button>

            {/* Daily AI Allowance Meter */}
            <div className="snap-start shrink-0">
              <TeacherSidebarAllowanceMeter
                uid={profile.uid}
                planTier={profile.planTier}
                projects={projects}
                lang={lang}
                isDemoMode={isDemoSession}
                variant="banner"
                onClick={onOpenAllowanceDetails}
              />
            </div>
          </div>

          {/* AI Agent Switcher, Dedicated Colors & Fonts Studio Trigger, & Comfortable Reading Mode */}
          <div className="snap-start flex items-center gap-2 sm:flex-wrap shrink-0">
            <AiPlatformIndicator lang={lang} variant="banner" />

            <button
              type="button"
              onClick={onOpenAppearance}
              title={
                isRtl
                  ? 'تغيير ألوان الموقع والخطوط العربية وتصغير أو تكبير حجم الخط'
                  : 'Customize site colors, Arabic fonts, and font size'
              }
              className="inline-flex items-center gap-2 px-3 py-1.5 min-h-[42px] sm:min-h-[36px] rounded-xl bg-white/[0.08] hover:bg-white/[0.16] border border-[var(--brand-accent)]/40 text-xs font-bold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Palette className="w-3.5 h-3.5 text-[var(--brand-accent)] shrink-0" />
              <span>{isRtl ? 'الألوان والخطوط' : 'Colors & Fonts'}</span>
              <span className="inline-flex items-center gap-0.5" aria-hidden="true">
                <span
                  className="w-2.5 h-2.5 rounded-full border border-white/60"
                  style={{ backgroundColor: activePalette.primary }}
                />
                <span
                  className="w-2.5 h-2.5 rounded-full border border-white/60"
                  style={{ backgroundColor: activePalette.accent }}
                />
              </span>
              {appearance.fontScale !== 100 && (
                <span className="text-[10.5px] font-mono-num tabular-nums text-[var(--brand-accent)]">
                  {appearance.fontScale}%
                </span>
              )}
            </button>

            <ComfortableReadingToggle
              enabled={comfortableReading}
              onToggle={onToggleComfortableReading}
              lang={lang}
              variant="dark-bar"
            />
          </div>
        </div>
      </div>
    </section>
  );
};
