import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpenCheck,
  CalendarCheck2,
  CheckCircle2,
  Film,
  Gamepad2,
  HelpCircle,
  Lock,
  Palette,
  Trophy,
  Users,
} from 'lucide-react';
import {
  computeTeacherGamification,
  type BadgeIconKey,
  type BadgeTier,
  type TeacherBadge,
} from '../services/gamificationService';
import { INVITES_UPDATED_EVENT } from '../services/colleagueInviteService';
import type { AppLanguage, LessonProject, TeacherProfile } from '../types/lesson';

interface TeacherBadgesSectionProps {
  projects: LessonProject[];
  profile: TeacherProfile;
  foldersCount?: number;
  lang: AppLanguage;
}

function renderBadgeIcon(iconKey: BadgeIconKey, className = 'w-5 h-5') {
  switch (iconKey) {
    case 'lesson_creator':
      return <BookOpenCheck className={className} />;
    case 'pro_designer':
      return <Palette className={className} />;
    case 'question_bank':
      return <HelpCircle className={className} />;
    case 'interactive_innovator':
      return <Gamepad2 className={className} />;
    case 'reels_producer':
      return <Film className={className} />;
    case 'planner_sharer':
      return <CalendarCheck2 className={className} />;
    case 'ambassador':
      return <Users className={className} />;
  }
}

function getTierStyles(tier: BadgeTier, isRtl: boolean) {
  switch (tier) {
    case 'gold':
      return {
        label: isRtl ? 'الوسام الذهبي' : 'Gold Tier',
        emblemClass:
          'bg-amber-500/15 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-400/60 dark:border-amber-500/50',
        labelClass: 'text-amber-700 dark:text-amber-300',
        barClass: 'bg-amber-500',
        cardBorder: 'border-amber-300/70 dark:border-amber-700/60 bg-white dark:bg-slate-900',
      };
    case 'silver':
      return {
        label: isRtl ? 'الوسام الفضي' : 'Silver Tier',
        emblemClass:
          'bg-indigo-500/15 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border-indigo-400/50 dark:border-indigo-500/50',
        labelClass: 'text-indigo-700 dark:text-indigo-300',
        barClass: 'bg-indigo-600 dark:bg-indigo-400',
        cardBorder: 'border-indigo-200 dark:border-indigo-800/70 bg-white dark:bg-slate-900',
      };
    case 'bronze':
      return {
        label: isRtl ? 'الوسام البرونزي' : 'Bronze Tier',
        emblemClass:
          'bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-400/50 dark:border-emerald-500/50',
        labelClass: 'text-emerald-700 dark:text-emerald-300',
        barClass: 'bg-emerald-600 dark:bg-emerald-400',
        cardBorder: 'border-emerald-200 dark:border-emerald-800/70 bg-white dark:bg-slate-900',
      };
    default:
      return {
        label: isRtl ? 'قيد الإنجاز' : 'In Progress',
        emblemClass:
          'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-200 dark:border-slate-700',
        labelClass: 'text-slate-500 dark:text-slate-400',
        barClass: 'bg-slate-400 dark:bg-slate-600',
        cardBorder: 'border-slate-200 dark:border-slate-800 bg-[#F7F9FC]/70 dark:bg-slate-950/60',
      };
  }
}

export const TeacherBadgesSection: React.FC<TeacherBadgesSectionProps> = ({
  projects,
  profile,
  foldersCount = 0,
  lang,
}) => {
  const isRtl = lang === 'ar';
  const [filter, setFilter] = useState<'all' | 'earned' | 'in_progress'>('all');
  const [inviteTick, setInviteTick] = useState(0);

  useEffect(() => {
    const onInvitesUpdated = () => setInviteTick((v) => v + 1);
    window.addEventListener(INVITES_UPDATED_EVENT, onInvitesUpdated);
    return () => window.removeEventListener(INVITES_UPDATED_EVENT, onInvitesUpdated);
  }, []);

  const summary = useMemo(
    () => computeTeacherGamification(projects, profile, foldersCount),
    [projects, profile, foldersCount, inviteTick]
  );

  const visibleBadges = useMemo(() => {
    if (filter === 'earned') return summary.badges.filter((b) => b.earned);
    if (filter === 'in_progress') return summary.badges.filter((b) => !b.earned);
    return summary.badges;
  }, [summary.badges, filter]);

  const renderBadgeCard = (badge: TeacherBadge) => {
    const styles = getTierStyles(badge.tier, isRtl);
    const title = isRtl ? badge.titleAr : badge.titleEn;
    const desc = isRtl ? badge.descriptionAr : badge.descriptionEn;
    const criteria = isRtl ? badge.criteriaAr : badge.criteriaEn;

    return (
      <div
        key={badge.id}
        className={`rounded-xl border p-4 flex flex-col justify-between gap-3.5 transition-transform duration-200 ${
          badge.earned ? 'hover:-translate-y-0.5' : 'opacity-90'
        } ${styles.cardBorder}`}
      >
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div
              className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${styles.emblemClass}`}
            >
              {renderBadgeIcon(badge.iconKey, 'w-5 h-5')}
            </div>

            <div className="text-end">
              <p className={`text-[11px] font-extrabold ${styles.labelClass}`}>{styles.label}</p>
              <p className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400 mt-0.5">
                {badge.earned
                  ? `+${badge.xpAwarded} XP`
                  : isRtl
                  ? 'غير مفتوح بعد'
                  : 'Locked'}
              </p>
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100">{title}</h3>
              {badge.earned ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              )}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{desc}</p>
          </div>
        </div>

        <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="text-slate-500 dark:text-slate-400 font-semibold">
              {badge.tier === 'gold'
                ? isRtl
                  ? 'أعلى مستوى مكتمل'
                  : 'Max Tier Reached'
                : isRtl
                ? 'التقدّم للمستوى التالي'
                : 'Next Milestone'}
            </span>
            <span className="font-mono-num font-extrabold text-[#0B1F3A] dark:text-slate-200">
              {badge.currentValue} / {badge.nextTarget}
            </span>
          </div>

          <div className="h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${styles.barClass}`}
              style={{ width: `${badge.progressPct}%` }}
            />
          </div>

          <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">{criteria}</p>
        </div>
      </div>
    );
  };

  return (
    <section
      id="teacher-badges"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-6 transition-colors"
    >
      {/* Header & Teacher Level Overview */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-5">
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-[var(--brand-primary)] text-[var(--brand-accent)] flex items-center justify-center shrink-0">
            <Trophy className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]">
              <Award className="w-3.5 h-3.5" />
              <span>
                {isRtl
                  ? `المستوى ${summary.level} · ${summary.rankTitleAr}`
                  : `Level ${summary.level} · ${summary.rankTitleEn}`}
              </span>
            </div>
            <h2 className="text-base sm:text-lg font-extrabold text-[#0B1F3A] dark:text-slate-100">
              {isRtl ? 'أوسمة الإنجاز والتميّز الرقمي للمعلّم' : 'Teacher Digital Badges & Achievements'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-2xl leading-relaxed">
              {isRtl
                ? 'تُمنح الأوسمة تلقائيًا بناءً على نشاطك الفعلي في إعداد الدروس، تصميم الشرائح، إثراء بنك الأسئلة، وإنتاج الريلز التربوي.'
                : 'Digital badges unlock automatically from your real activity across lesson creation, slide design, question banks, and educational Reels.'}
            </p>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="flex items-center gap-4 text-center">
          <div>
            <p className="text-xl font-extrabold font-mono-num text-[#0B1F3A] dark:text-white">
              {summary.earnedBadgesCount}/{summary.totalBadgesCount}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isRtl ? 'الأوسمة المكتسبة' : 'Badges Earned'}
            </p>
          </div>
          <div className="w-px h-8 bg-slate-200 dark:bg-slate-800" />
          <div>
            <p className="text-xl font-extrabold font-mono-num text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]">
              {summary.totalXp.toLocaleString()}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isRtl ? 'نقاط الخبرة XP' : 'Total XP'}
            </p>
          </div>
        </div>
      </div>

      {/* Level XP Progress Bar */}
      <div className="p-4 rounded-xl bg-[#F7F9FC] dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-extrabold text-[#0B1F3A] dark:text-slate-100">
            {isRtl
              ? `التقدّم نحو المستوى ${summary.level + 1}`
              : `Progress toward Level ${summary.level + 1}`}
          </span>
          <span className="font-mono-num font-bold text-slate-600 dark:text-slate-300">
            {summary.totalXp.toLocaleString()} / {summary.nextLevelXp.toLocaleString()} XP ({summary.levelProgressPct}%)
          </span>
        </div>
        <div className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full rounded-full bg-[var(--brand-primary)] dark:bg-[var(--brand-accent)] transition-all duration-500"
            style={{ width: `${summary.levelProgressPct}%` }}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
          <span>
            {isRtl ? 'الدروس:' : 'Lessons:'} {summary.metrics.lessonsCount} ·{' '}
            {isRtl ? 'الشرائح:' : 'Slides:'} {summary.metrics.slidesCount} ·{' '}
            {isRtl ? 'الأسئلة:' : 'Questions:'} {summary.metrics.questionsCount} ·{' '}
            {isRtl ? 'الريلز:' : 'Reels:'} {summary.metrics.reelsCount}
          </span>
          {summary.goldBadgesCount > 0 && (
            <span className="font-bold text-amber-700 dark:text-amber-300">
              {isRtl
                ? `${summary.goldBadgesCount} وسام ذهبي مكتمل`
                : `${summary.goldBadgesCount} Gold Badge${summary.goldBadgesCount > 1 ? 's' : ''}`}
            </span>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950 p-1 text-xs font-bold">
          {(
            [
              { id: 'all', labelAr: `الكل (${summary.totalBadgesCount})`, labelEn: `All (${summary.totalBadgesCount})` },
              {
                id: 'earned',
                labelAr: `المكتسبة (${summary.earnedBadgesCount})`,
                labelEn: `Earned (${summary.earnedBadgesCount})`,
              },
              {
                id: 'in_progress',
                labelAr: `قيد الإنجاز (${summary.totalBadgesCount - summary.earnedBadgesCount})`,
                labelEn: `In Progress (${summary.totalBadgesCount - summary.earnedBadgesCount})`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                filter === tab.id
                  ? 'bg-[var(--brand-primary)] text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
              }`}
            >
              {isRtl ? tab.labelAr : tab.labelEn}
            </button>
          ))}
        </div>
      </div>

      {/* Digital Badges Grid */}
      {visibleBadges.length === 0 ? (
        <div className="p-8 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400">
          {filter === 'earned'
            ? isRtl
              ? 'ابدأ بإنشاء أول درس أو بنك أسئلة لفتح أول وسام رقمي لك!'
              : 'Create your first lesson or question bank to unlock your first digital badge!'
            : isRtl
            ? 'أحسنت! لقد فتحت جميع الأوسمة المتاحة في المنصة.'
            : 'Outstanding! You have unlocked every available badge on the platform.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleBadges.map(renderBadgeCard)}
        </div>
      )}
    </section>
  );
};
