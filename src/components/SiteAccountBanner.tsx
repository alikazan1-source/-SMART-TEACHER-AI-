import React from 'react';
import { Award } from 'lucide-react';
import type { AppLanguage, LessonProject, TeacherProfile } from '../types/lesson';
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
  gamification: {
    level: number;
    earnedBadgesCount: number;
    totalBadgesCount: number;
    totalXp: number;
  };
  comfortableReading: boolean;
  onToggleComfortableReading: () => void;
  onGoHome: () => void;
  onOpenSettings: () => void;
  onOpenAllowanceDetails: () => void;
}

/**
 * Flagship Primary Site Banner placed across the top of the main workspace.
 * Band 1: Professional Institutional Brand Title (المعلّم الذكي / SMART TEACHER AI) + Teacher Identity (Name, Email, File #, Role).
 * Band 2: Level/Badges/XP, Live Daily AI Allowance Meter, AI Agent Switcher, and Comfortable Reading Mode Toggle.
 */
export const SiteAccountBanner: React.FC<SiteAccountBannerProps> = ({
  profile,
  isAdmin,
  isDemoSession,
  projects,
  lang,
  gamification,
  comfortableReading,
  onToggleComfortableReading,
  onGoHome,
  onOpenSettings,
  onOpenAllowanceDetails,
}) => {
  const isRtl = lang === 'ar';
  const initial = (profile.displayName || 'T').trim().charAt(0).toUpperCase();

  return (
    <section
      aria-label={isRtl ? 'البانر الأساسي للمنصة والحساب' : 'Primary Site Brand & Account Banner'}
      dir={isRtl ? 'rtl' : 'ltr'}
      className="no-print relative overflow-hidden bg-gradient-to-l from-[#071529] via-[#0E2444] to-[#091B34] text-white border-b border-[#C6A253]/30 px-3 sm:px-6 py-3"
    >
      {/* Subtle architectural gold top hairline */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-l from-transparent via-[#D8BA75]/70 to-transparent"
      />

      <div className="max-w-7xl mx-auto space-y-2.5">
        {/* Band 1: Professional App Brand Title + Teacher Identity */}
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5 pb-2.5 border-b border-white/[0.09]">
          <AppBrandLogo lang={lang} variant="banner" onClick={onGoHome} />

          <button
            type="button"
            onClick={onOpenSettings}
            title={isRtl ? 'فتح الملف الشخصي والأوسمة والإعدادات' : 'Open profile, badges & settings'}
            className="group flex items-center gap-3 text-start min-w-0 hover:opacity-95 transition-opacity cursor-pointer"
          >
            <span className="w-9 h-9 rounded-full bg-white/10 border border-[#C6A253]/50 text-[#E5C97B] text-sm font-extrabold flex items-center justify-center shrink-0 group-hover:bg-white/15 transition-colors">
              {initial}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="text-[13.5px] font-extrabold text-white truncate max-w-[200px] leading-tight">
                  {profile.displayName}
                </span>
                {(profile.fileNumber || isAdmin) && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#E5C97B] whitespace-nowrap">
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
              <p className="text-[11px] text-slate-300/85 truncate max-w-[260px] mt-0.5">
                {profile.email}
              </p>
            </div>
          </button>
        </div>

        {/* Band 2: Organized Progress, Daily Allowance, AI Agent & Comfortable Reading Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
            {/* Level, Badges & XP */}
            <button
              type="button"
              onClick={onOpenSettings}
              title={isRtl ? 'عرض الأوسمة ومستوى الإنجاز' : 'View badges & achievements'}
              className="flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 transition-colors text-start cursor-pointer whitespace-nowrap shrink-0"
            >
              <Award className="w-4 h-4 text-[#E5C97B] shrink-0" />
              <div className="leading-tight">
                <p className="text-[11.5px] font-bold text-white">
                  {isRtl
                    ? `المستوى ${gamification.level} · ${gamification.earnedBadgesCount}/${gamification.totalBadgesCount} أوسمة`
                    : `Level ${gamification.level} · ${gamification.earnedBadgesCount}/${gamification.totalBadgesCount} Badges`}
                </p>
                <p className="text-[10.5px] font-mono-num tabular-nums font-bold text-[#E5C97B] mt-0.5">
                  {gamification.totalXp} XP
                </p>
              </div>
            </button>

            {/* Daily AI Allowance Meter */}
            <div className="w-full sm:w-auto shrink-0">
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

          {/* AI Agent Switcher & Comfortable Reading Mode */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <AiPlatformIndicator lang={lang} variant="banner" />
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
