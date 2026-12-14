import type { AppLanguage, LessonProject, TeacherProfile } from '../types/lesson';

export type PlanTier = TeacherProfile['planTier'];

export type AiUsageCategory =
  | 'lesson'
  | 'presentation'
  | 'competition_game'
  | 'reel_audio'
  | 'regenerate';

export interface PlanQuotaConfig {
  tier: PlanTier;
  nameAr: string;
  nameEn: string;
  dailyLessonsLimit: number;
  dailyAiOpsLimit: number;
  voiceRateAr: string;
  voiceRateEn: string;
  libraryLimitAr: string;
  libraryLimitEn: string;
}

export const PLAN_QUOTA_CONFIGS: Record<PlanTier, PlanQuotaConfig> = {
  starter: {
    tier: 'starter',
    nameAr: 'الباقة المجانية (Starter)',
    nameEn: 'Starter Plan (Free)',
    dailyLessonsLimit: 20,
    dailyAiOpsLimit: 60,
    voiceRateAr: '3 طلبات صوتية / دقيقة',
    voiceRateEn: '3 AI voiceovers / min',
    libraryLimitAr: 'مكتبة دروس غير محدودة',
    libraryLimitEn: 'Unlimited saved lessons',
  },
  pro: {
    tier: 'pro',
    nameAr: 'باقة المعلم المحترف (Pro)',
    nameEn: 'Pro Educator Plan',
    dailyLessonsLimit: 100,
    dailyAiOpsLimit: 300,
    voiceRateAr: 'أولوية عالية للتوليد الصوتي',
    voiceRateEn: 'High-priority voiceover quota',
    libraryLimitAr: 'مكتبة دروس غير محدودة',
    libraryLimitEn: 'Unlimited saved lessons',
  },
  institution: {
    tier: 'institution',
    nameAr: 'الباقة المؤسسية (Institution)',
    nameEn: 'Institutional Plan',
    dailyLessonsLimit: 500,
    dailyAiOpsLimit: 1500,
    voiceRateAr: 'سعة مؤسسية موسّعة',
    voiceRateEn: 'Expanded institutional quota',
    libraryLimitAr: 'مكتبة دروس غير محدودة',
    libraryLimitEn: 'Unlimited saved lessons',
  },
};

export interface DailyAiUsageRecord {
  dateKey: string; // YYYY-MM-DD in local timezone
  lessonsGenerated: number;
  presentationsAndVisuals: number;
  competitionsAndGames: number;
  reelsAndAudio: number;
  regenerations: number;
  totalAiOps: number;
  totalTokensToday: number;
}

export type QuotaMeterLevel = 'abundant' | 'moderate' | 'low' | 'critical' | 'depleted';

export interface QuotaMeterVisualState {
  level: QuotaMeterLevel;
  hex: string;
  barClass: string;
  trackClass: string;
  textClass: string;
  sidebarBarClass: string;
  sidebarTextClass: string;
  sidebarCardClass: string;
  cardBorderClass: string;
  labelAr: string;
  labelEn: string;
}

export function getQuotaMeterVisualState(
  remainingPct: number,
  isDepleted: boolean = false
): QuotaMeterVisualState {
  const pct = Math.max(0, Math.min(100, Math.round(remainingPct)));
  if (isDepleted || pct <= 0) {
    return {
      level: 'depleted',
      hex: '#DC2626',
      barClass: 'bg-red-600 dark:bg-red-500',
      trackClass: 'bg-red-100 dark:bg-red-950/60 ring-1 ring-red-400/80 dark:ring-red-500/70',
      textClass: 'text-red-700 dark:text-red-400',
      sidebarBarClass: 'bg-red-500',
      sidebarTextClass: 'text-red-300',
      sidebarCardClass: 'bg-red-950/55 border-red-400/60 hover:bg-red-950/75',
      cardBorderClass: 'border-red-300 dark:border-red-800/80',
      labelAr: 'نفد الرصيد اليومي',
      labelEn: 'Daily balance depleted',
    };
  }
  if (pct <= 15) {
    return {
      level: 'critical',
      hex: '#EF4444',
      barClass: 'bg-red-500 dark:bg-red-500',
      trackClass: 'bg-red-50 dark:bg-slate-800',
      textClass: 'text-red-600 dark:text-red-400',
      sidebarBarClass: 'bg-red-400',
      sidebarTextClass: 'text-red-300',
      sidebarCardClass: 'bg-red-950/35 border-red-400/45 hover:bg-red-950/50',
      cardBorderClass: 'border-red-200 dark:border-red-900/70',
      labelAr: 'أوشك الرصيد على النفاد',
      labelEn: 'Almost depleted',
    };
  }
  if (pct <= 35) {
    return {
      level: 'low',
      hex: '#F97316',
      barClass: 'bg-orange-500 dark:bg-orange-400',
      trackClass: 'bg-slate-100 dark:bg-slate-800',
      textClass: 'text-orange-700 dark:text-orange-400',
      sidebarBarClass: 'bg-orange-400',
      sidebarTextClass: 'text-orange-300',
      sidebarCardClass: 'bg-white/8 border-orange-400/40 hover:bg-white/14',
      cardBorderClass: 'border-orange-200 dark:border-orange-900/60',
      labelAr: 'الرصيد ينخفض',
      labelEn: 'Running low',
    };
  }
  if (pct <= 65) {
    return {
      level: 'moderate',
      hex: '#D97706',
      barClass: 'bg-amber-500 dark:bg-amber-400',
      trackClass: 'bg-slate-100 dark:bg-slate-800',
      textClass: 'text-amber-700 dark:text-amber-400',
      sidebarBarClass: 'bg-amber-400',
      sidebarTextClass: 'text-amber-200',
      sidebarCardClass: 'bg-white/8 border-amber-400/35 hover:bg-white/14',
      cardBorderClass: 'border-slate-200 dark:border-slate-800',
      labelAr: 'استهلاك متوسط',
      labelEn: 'Moderate balance',
    };
  }
  return {
    level: 'abundant',
    hex: '#10B981',
    barClass: 'bg-emerald-500 dark:bg-emerald-400',
    trackClass: 'bg-slate-100 dark:bg-slate-800',
    textClass: 'text-emerald-700 dark:text-emerald-400',
    sidebarBarClass: 'bg-emerald-400',
    sidebarTextClass: 'text-emerald-300',
    sidebarCardClass: 'bg-white/8 border-white/12 hover:bg-white/14',
    cardBorderClass: 'border-slate-200 dark:border-slate-800',
    labelAr: 'الرصيد اليومي وفير',
    labelEn: 'Healthy daily balance',
  };
}

export interface DailyAiUsageSummary {
  plan: PlanQuotaConfig;
  dateKey: string;
  lessonsUsedToday: number;
  lessonsLimit: number;
  lessonsRemaining: number;
  lessonsPct: number;
  lessonsRemainingPct: number;
  opsUsedToday: number;
  opsLimit: number;
  opsRemaining: number;
  opsPct: number;
  opsRemainingPct: number;
  overallRemainingPct: number;
  meterLevel: QuotaMeterLevel;
  breakdown: {
    lessons: number;
    presentationsAndVisuals: number;
    competitionsAndGames: number;
    reelsAndAudio: number;
    regenerations: number;
  };
  totalTokensToday: number;
  status: 'nominal' | 'approaching' | 'near_limit';
}

export const AI_USAGE_UPDATED_EVENT = 'smart-teacher:ai-usage-updated';
const STORAGE_PREFIX = 'smart_teacher_ai_daily_usage_v1_';

export function getLocalDateKey(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function createEmptyRecord(dateKey: string): DailyAiUsageRecord {
  return {
    dateKey,
    lessonsGenerated: 0,
    presentationsAndVisuals: 0,
    competitionsAndGames: 0,
    reelsAndAudio: 0,
    regenerations: 0,
    totalAiOps: 0,
    totalTokensToday: 0,
  };
}

export function loadDailyAiUsageRecord(uid: string): DailyAiUsageRecord {
  const todayKey = getLocalDateKey();
  const safeUid = (uid || 'demo').trim() || 'demo';
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${safeUid}`);
    if (!raw) return createEmptyRecord(todayKey);
    const parsed = JSON.parse(raw) as Partial<DailyAiUsageRecord>;
    if (!parsed || parsed.dateKey !== todayKey) {
      return createEmptyRecord(todayKey);
    }
    return {
      dateKey: todayKey,
      lessonsGenerated: Math.max(0, Number(parsed.lessonsGenerated) || 0),
      presentationsAndVisuals: Math.max(0, Number(parsed.presentationsAndVisuals) || 0),
      competitionsAndGames: Math.max(0, Number(parsed.competitionsAndGames) || 0),
      reelsAndAudio: Math.max(0, Number(parsed.reelsAndAudio) || 0),
      regenerations: Math.max(0, Number(parsed.regenerations) || 0),
      totalAiOps: Math.max(0, Number(parsed.totalAiOps) || 0),
      totalTokensToday: Math.max(0, Number(parsed.totalTokensToday) || 0),
    };
  } catch {
    return createEmptyRecord(todayKey);
  }
}

export function recordDailyAiUsage(
  uid: string | undefined,
  category: AiUsageCategory,
  tokensUsed: number = 0
): DailyAiUsageRecord {
  const safeUid = (uid || 'demo').trim() || 'demo';
  const current = loadDailyAiUsageRecord(safeUid);
  const next: DailyAiUsageRecord = {
    ...current,
    totalAiOps: current.totalAiOps + 1,
    totalTokensToday: current.totalTokensToday + Math.max(0, Math.round(Number(tokensUsed) || 0)),
  };

  if (category === 'lesson') {
    next.lessonsGenerated += 1;
  } else if (category === 'presentation') {
    next.presentationsAndVisuals += 1;
  } else if (category === 'competition_game') {
    next.competitionsAndGames += 1;
  } else if (category === 'reel_audio') {
    next.reelsAndAudio += 1;
  } else {
    next.regenerations += 1;
  }

  try {
    localStorage.setItem(`${STORAGE_PREFIX}${safeUid}`, JSON.stringify(next));
  } catch {
    // Ignore localStorage quota errors
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(AI_USAGE_UPDATED_EVENT, { detail: { uid: safeUid } }));
  }
  return next;
}

export function extractProjectCreatedDateKey(project: LessonProject): string | null {
  const ts = project.createdAt;
  if (!ts) return null;
  let millis = 0;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    millis = (ts as { toMillis: () => number }).toMillis();
  } else if (typeof ts === 'object' && ts !== null && 'seconds' in ts && typeof (ts as { seconds: number }).seconds === 'number') {
    millis = (ts as { seconds: number }).seconds * 1000;
  } else if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    millis = Number.isNaN(parsed) ? 0 : parsed;
  }
  if (!millis) return null;
  return getLocalDateKey(new Date(millis));
}

export function computeDailyAiUsageSummary(
  uid: string,
  planTier: PlanTier | undefined,
  projects: LessonProject[]
): DailyAiUsageSummary {
  const resolvedTier: PlanTier =
    planTier === 'pro' || planTier === 'institution' ? planTier : 'starter';
  const plan = PLAN_QUOTA_CONFIGS[resolvedTier];
  const record = loadDailyAiUsageRecord(uid);
  const todayKey = record.dateKey;

  // Cross-device reconciliation: count non-demo lessons created today in Firestore
  const cloudLessonsCreatedToday = projects.filter(
    (p) => !p.isDemoSample && extractProjectCreatedDateKey(p) === todayKey
  ).length;

  const lessonsUsedToday = Math.max(record.lessonsGenerated, cloudLessonsCreatedToday);
  // Each full lesson created on another device implies at least 1 AI op
  const opsUsedToday = Math.max(record.totalAiOps, lessonsUsedToday);

  const lessonsLimit = plan.dailyLessonsLimit;
  const opsLimit = plan.dailyAiOpsLimit;

  const lessonsRemaining = Math.max(0, lessonsLimit - lessonsUsedToday);
  const opsRemaining = Math.max(0, opsLimit - opsUsedToday);

  const lessonsPct = Math.min(100, Math.round((lessonsUsedToday / Math.max(1, lessonsLimit)) * 100));
  const opsPct = Math.min(100, Math.round((opsUsedToday / Math.max(1, opsLimit)) * 100));
  const lessonsRemainingPct = Math.max(0, Math.min(100, Math.round((lessonsRemaining / Math.max(1, lessonsLimit)) * 100)));
  const opsRemainingPct = Math.max(0, Math.min(100, Math.round((opsRemaining / Math.max(1, opsLimit)) * 100)));
  const overallRemainingPct =
    lessonsRemaining <= 0 || opsRemaining <= 0
      ? 0
      : Math.min(lessonsRemainingPct, opsRemainingPct);

  const peakPct = Math.max(lessonsPct, opsPct);
  const status: DailyAiUsageSummary['status'] =
    peakPct >= 90 ? 'near_limit' : peakPct >= 70 ? 'approaching' : 'nominal';
  const meterLevel = getQuotaMeterVisualState(
    overallRemainingPct,
    lessonsRemaining <= 0 || opsRemaining <= 0
  ).level;

  return {
    plan,
    dateKey: todayKey,
    lessonsUsedToday,
    lessonsLimit,
    lessonsRemaining,
    lessonsPct,
    lessonsRemainingPct,
    opsUsedToday,
    opsLimit,
    opsRemaining,
    opsPct,
    opsRemainingPct,
    overallRemainingPct,
    meterLevel,
    breakdown: {
      lessons: lessonsUsedToday,
      presentationsAndVisuals: record.presentationsAndVisuals,
      competitionsAndGames: record.competitionsAndGames,
      reelsAndAudio: record.reelsAndAudio,
      regenerations: record.regenerations,
    },
    totalTokensToday: record.totalTokensToday,
    status,
  };
}

export function mergeServerQuotaIntoSummary(
  localSummary: DailyAiUsageSummary,
  serverQuota: {
    lessonsUsed: number;
    lessonsLimit: number;
    opsUsed: number;
    opsLimit: number;
  } | null | undefined
): DailyAiUsageSummary {
  if (!serverQuota) return localSummary;
  const lessonsLimit = Math.max(1, serverQuota.lessonsLimit);
  const opsLimit = Math.max(1, serverQuota.opsLimit);
  const lessonsUsedToday = Math.max(serverQuota.lessonsUsed, localSummary.lessonsUsedToday);
  const opsUsedToday = Math.max(serverQuota.opsUsed, localSummary.opsUsedToday);
  const lessonsRemaining = Math.max(0, lessonsLimit - lessonsUsedToday);
  const opsRemaining = Math.max(0, opsLimit - opsUsedToday);
  const lessonsPct = Math.min(100, Math.round((lessonsUsedToday / lessonsLimit) * 100));
  const opsPct = Math.min(100, Math.round((opsUsedToday / opsLimit) * 100));
  const lessonsRemainingPct = Math.max(0, Math.min(100, Math.round((lessonsRemaining / lessonsLimit) * 100)));
  const opsRemainingPct = Math.max(0, Math.min(100, Math.round((opsRemaining / opsLimit) * 100)));
  const overallRemainingPct =
    lessonsRemaining <= 0 || opsRemaining <= 0
      ? 0
      : Math.min(lessonsRemainingPct, opsRemainingPct);
  const peakPct = Math.max(lessonsPct, opsPct);
  const status: DailyAiUsageSummary['status'] =
    peakPct >= 90 ? 'near_limit' : peakPct >= 70 ? 'approaching' : 'nominal';
  const meterLevel = getQuotaMeterVisualState(
    overallRemainingPct,
    lessonsRemaining <= 0 || opsRemaining <= 0
  ).level;

  return {
    ...localSummary,
    lessonsUsedToday,
    lessonsLimit,
    lessonsRemaining,
    lessonsPct,
    lessonsRemainingPct,
    opsUsedToday,
    opsLimit,
    opsRemaining,
    opsPct,
    opsRemainingPct,
    overallRemainingPct,
    meterLevel,
    status,
  };
}

export function formatTimeUntilMidnightReset(lang: AppLanguage, now: Date = new Date()): string {
  const nextMidnight = new Date(now);
  nextMidnight.setHours(24, 0, 0, 0);
  const diffMinutes = Math.max(1, Math.round((nextMidnight.getTime() - now.getTime()) / 60000));
  const hours = Math.floor(diffMinutes / 60);
  const minutes = diffMinutes % 60;

  if (lang === 'ar') {
    if (hours === 0) return `يتجدد بعد ${minutes} دقيقة`;
    if (minutes === 0) return `يتجدد بعد ${hours} ساعة`;
    return `يتجدد بعد ${hours} س و${minutes} د`;
  }
  if (hours === 0) return `Resets in ${minutes}m`;
  if (minutes === 0) return `Resets in ${hours}h`;
  return `Resets in ${hours}h ${minutes}m`;
}
