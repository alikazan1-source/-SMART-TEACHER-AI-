import type { LessonProject, TeacherProfile } from '../types/lesson';
import {
  AMBASSADOR_BRONZE_TARGET,
  AMBASSADOR_GOLD_TARGET,
  AMBASSADOR_SILVER_TARGET,
  getColleagueInvitesCount,
} from './colleagueInviteService';

export type BadgeTier = 'locked' | 'bronze' | 'silver' | 'gold';

export type BadgeIconKey =
  | 'lesson_creator'
  | 'pro_designer'
  | 'question_bank'
  | 'interactive_innovator'
  | 'reels_producer'
  | 'planner_sharer'
  | 'ambassador';

export interface TeacherBadge {
  id: string;
  iconKey: BadgeIconKey;
  titleAr: string;
  titleEn: string;
  descriptionAr: string;
  descriptionEn: string;
  criteriaAr: string;
  criteriaEn: string;
  tier: BadgeTier;
  earned: boolean;
  currentValue: number;
  bronzeTarget: number;
  silverTarget: number;
  goldTarget: number;
  nextTarget: number;
  progressPct: number;
  xpAwarded: number;
}

export interface TeacherGamificationSummary {
  level: number;
  rankTitleAr: string;
  rankTitleEn: string;
  totalXp: number;
  levelFloorXp: number;
  nextLevelXp: number;
  levelProgressPct: number;
  earnedBadgesCount: number;
  goldBadgesCount: number;
  totalBadgesCount: number;
  badges: TeacherBadge[];
  metrics: {
    lessonsCount: number;
    slidesCount: number;
    questionsCount: number;
    interactiveCount: number;
    reelsCount: number;
    plannerAndShareCount: number;
    invitedColleaguesCount: number;
  };
}

interface RankDefinition {
  minXp: number;
  level: number;
  titleAr: string;
  titleEn: string;
}

const TEACHER_RANKS: RankDefinition[] = [
  { minXp: 0, level: 1, titleAr: 'معلّم مُنطلق', titleEn: 'Starter Educator' },
  { minXp: 150, level: 2, titleAr: 'معلّم رقمي نشط', titleEn: 'Active Digital Teacher' },
  { minXp: 400, level: 3, titleAr: 'مُصمّم دروس متميّز', titleEn: 'Skilled Lesson Designer' },
  { minXp: 750, level: 4, titleAr: 'مُبدع التعليم التفاعلي', titleEn: 'Interactive Learning Creator' },
  { minXp: 1200, level: 5, titleAr: 'خبير التحضير الذكي', titleEn: 'Smart Prep Specialist' },
  { minXp: 1800, level: 6, titleAr: 'رائد الابتكار التربوي', titleEn: 'Pedagogical Innovator' },
  { minXp: 2600, level: 7, titleAr: 'سفير التعليم الرقمي', titleEn: 'Master Digital Educator' },
];

function evaluateTier(
  value: number,
  bronzeTarget: number,
  silverTarget: number,
  goldTarget: number
): { tier: BadgeTier; nextTarget: number; progressPct: number; xpAwarded: number } {
  if (value >= goldTarget) {
    return { tier: 'gold', nextTarget: goldTarget, progressPct: 100, xpAwarded: 260 };
  }
  if (value >= silverTarget) {
    const pct = Math.min(99, Math.round(((value - silverTarget) / Math.max(1, goldTarget - silverTarget)) * 100));
    return { tier: 'silver', nextTarget: goldTarget, progressPct: Math.max(66, Math.round((value / goldTarget) * 100)), xpAwarded: 150 + Math.round(pct * 0.4) };
  }
  if (value >= bronzeTarget) {
    return {
      tier: 'bronze',
      nextTarget: silverTarget,
      progressPct: Math.max(33, Math.min(99, Math.round((value / silverTarget) * 100))),
      xpAwarded: 80,
    };
  }
  return {
    tier: 'locked',
    nextTarget: bronzeTarget,
    progressPct: Math.min(95, Math.round((value / Math.max(1, bronzeTarget)) * 100)),
    xpAwarded: 0,
  };
}

export function computeTeacherGamification(
  projects: LessonProject[],
  profile: TeacherProfile,
  foldersCount = 0,
  invitedColleaguesCount?: number
): TeacherGamificationSummary {
  const resolvedInvitesCount =
    typeof invitedColleaguesCount === 'number'
      ? Math.max(0, invitedColleaguesCount)
      : getColleagueInvitesCount(profile.uid || 'demo');
  const realProjects = projects.filter((p) => !p.isDemoSample);
  const effectiveProjects = realProjects.length > 0 ? realProjects : projects;

  const lessonsCount = effectiveProjects.length;

  let slidesCount = 0;
  let customizedDesignCount = 0;
  let questionsCount = 0;
  let interactiveCount = 0;
  let reelsCount = 0;
  let sharedCount = 0;
  let scheduledCount = 0;

  for (const proj of effectiveProjects) {
    const idx = proj.isLightweightIndex ? proj.indexSummary : undefined;
    const slideLen = proj.presentation?.slides?.length || idx?.slidesCount || 0;
    slidesCount += slideLen;

    const templateId = proj.designConfig?.templateId || idx?.templateId;
    if (templateId && templateId !== 'royal_navy') {
      customizedDesignCount += 1;
    }

    const bankLen = proj.questionBank?.length || idx?.questionsCount || 0;
    const mcqLen = proj.interactiveLesson?.mcqQuestions?.length || 0;
    const tfLen = proj.interactiveLesson?.trueFalseQuestions?.length || 0;
    const fbLen = proj.interactiveLesson?.fillBlankQuestions?.length || 0;
    const compLen =
      proj.electronicCompetition?.questions?.length || idx?.competitionCount || 0;
    const formativeLen = (proj.electronicCompetition?.formativeQuizzes || []).reduce(
      (sum, qz) => sum + (qz.questions?.length || 0),
      0
    );
    questionsCount += bankLen + mcqLen + tfLen + fbLen + compLen + formativeLen;

    const hasInteractiveFeature =
      Boolean(proj.educationalGame) ||
      Boolean(proj.electronicCompetition?.questions?.length) ||
      Boolean(proj.electronicCompetition?.formativeQuizzes?.length) ||
      Boolean(proj.interactiveLesson?.embeddedResources?.length) ||
      Boolean(proj.interactiveLesson?.stages?.length) ||
      Boolean(idx?.hasGame || idx?.hasCompetition || idx?.hasInteractive);
    if (hasInteractiveFeature) {
      interactiveCount += 1;
    }

    if ((proj.educationalReel && proj.educationalReel.scenes?.length > 0) || idx?.hasReel) {
      reelsCount += 1;
    }

    if (proj.isShared && proj.shareToken) {
      sharedCount += 1;
    }

    if (proj.scheduledSession?.date) {
      scheduledCount += 1;
    }
  }

  const designerScore = slidesCount + customizedDesignCount * 4;
  const plannerAndShareCount = scheduledCount + sharedCount + foldersCount;

  const badgeConfigs: Array<{
    id: string;
    iconKey: BadgeIconKey;
    titleAr: string;
    titleEn: string;
    descriptionAr: string;
    descriptionEn: string;
    criteriaAr: string;
    criteriaEn: string;
    value: number;
    bronze: number;
    silver: number;
    gold: number;
  }> = [
    {
      id: 'lesson_creator',
      iconKey: 'lesson_creator',
      titleAr: 'مُعدّ الدروس',
      titleEn: 'Lesson Creator',
      descriptionAr: 'تُمنح للمعلّم الذي يُعدّ خطط دروس متكاملة ويحفظها في مكتبته التعليمية.',
      descriptionEn: 'Awarded for crafting and publishing structured lesson preparations.',
      criteriaAr: 'البرونزي: 1 درس · الفضي: 5 دروس · الذهبي: 12 درسًا',
      criteriaEn: 'Bronze: 1 lesson · Silver: 5 lessons · Gold: 12 lessons',
      value: lessonsCount,
      bronze: 1,
      silver: 5,
      gold: 12,
    },
    {
      id: 'pro_designer',
      iconKey: 'pro_designer',
      titleAr: 'المصمّم المحترف',
      titleEn: 'Pro Designer',
      descriptionAr: 'تُمنح مقابل تصميم شرائح عروض تقديمية غنية وتخصيص القوالب البصرية.',
      descriptionEn: 'Earned by building rich PowerPoint slide decks and customizing visual themes.',
      criteriaAr: 'البرونزي: 8 نقاط تصميم · الفضي: 30 · الذهبي: 75',
      criteriaEn: 'Bronze: 8 design pts · Silver: 30 · Gold: 75 (slides + custom templates)',
      value: designerScore,
      bronze: 8,
      silver: 30,
      gold: 75,
    },
    {
      id: 'question_bank_contributor',
      iconKey: 'question_bank',
      titleAr: 'مساهم بنك الأسئلة',
      titleEn: 'Question Bank Contributor',
      descriptionAr: 'تُمنح لبناء بنوك أسئلة متدرّجة وفق بلوم واختبارات تكوينية وتفاعلية.',
      descriptionEn: 'Awarded for authoring Bloom-aligned assessment questions and formative quizzes.',
      criteriaAr: 'البرونزي: 5 أسئلة · الفضي: 25 سؤالًا · الذهبي: 60 سؤالًا',
      criteriaEn: 'Bronze: 5 questions · Silver: 25 · Gold: 60 questions',
      value: questionsCount,
      bronze: 5,
      silver: 25,
      gold: 60,
    },
    {
      id: 'interactive_innovator',
      iconKey: 'interactive_innovator',
      titleAr: 'مُبتكر التفاعل والألعاب',
      titleEn: 'Interactive Innovator',
      descriptionAr: 'تُمنح عند تفعيل الدروس التفاعلية، المسابقات، الألعاب، أو الروابط المضمّنة.',
      descriptionEn: 'Earned by creating interactive lessons, classroom games, competitions, or embeds.',
      criteriaAr: 'البرونزي: 1 درس تفاعلي · الفضي: 4 · الذهبي: 10',
      criteriaEn: 'Bronze: 1 interactive lesson · Silver: 4 · Gold: 10',
      value: interactiveCount,
      bronze: 1,
      silver: 4,
      gold: 10,
    },
    {
      id: 'reels_producer',
      iconKey: 'reels_producer',
      titleAr: 'مُنتج الريلز التربوي',
      titleEn: 'Reels Producer',
      descriptionAr: 'تُمنح لتحويل الدروس إلى فيديوهات ملخّصة قصيرة (60 ثانية) للمشاركة والمعاينة.',
      descriptionEn: 'Awarded for turning lessons into 60-second AI summary Reels for preview & sharing.',
      criteriaAr: 'البرونزي: 1 فيديو ريلز · الفضي: 3 · الذهبي: 8',
      criteriaEn: 'Bronze: 1 summary Reel · Silver: 3 · Gold: 8 Reels',
      value: reelsCount,
      bronze: 1,
      silver: 3,
      gold: 8,
    },
    {
      id: 'planner_and_sharer',
      iconKey: 'planner_sharer',
      titleAr: 'المعلّم المنظّم والمُشارك',
      titleEn: 'Planner & Community Sharer',
      descriptionAr: 'تُمنح لجدولة الحصص على التقويم التفاعلي، تنظيم المجلدات، ومشاركة الدروس.',
      descriptionEn: 'Earned by scheduling classes on the calendar, organizing folders, and sharing lessons.',
      criteriaAr: 'البرونزي: 1 نشاط تنظيم/مشاركة · الفضي: 4 · الذهبي: 10',
      criteriaEn: 'Bronze: 1 scheduled/shared item · Silver: 4 · Gold: 10',
      value: plannerAndShareCount,
      bronze: 1,
      silver: 4,
      gold: 10,
    },
    {
      id: 'smart_teacher_ambassador',
      iconKey: 'ambassador',
      titleAr: 'سفير المعلم الذكي',
      titleEn: 'Smart Teacher Ambassador',
      descriptionAr: 'تُمنح للمعلّم الذي يشارك المنصة ويدعو زملاءه عبر البريد الإلكتروني أو روابط الدعوة المخصّصة.',
      descriptionEn: 'Awarded for inviting fellow teachers to explore the platform via email or custom referral links.',
      criteriaAr: `البرونزي: ${AMBASSADOR_BRONZE_TARGET} زملاء · الفضي: ${AMBASSADOR_SILVER_TARGET} زملاء · الذهبي: ${AMBASSADOR_GOLD_TARGET} زملاء`,
      criteriaEn: `Bronze: ${AMBASSADOR_BRONZE_TARGET} colleagues · Silver: ${AMBASSADOR_SILVER_TARGET} · Gold: ${AMBASSADOR_GOLD_TARGET}`,
      value: resolvedInvitesCount,
      bronze: AMBASSADOR_BRONZE_TARGET,
      silver: AMBASSADOR_SILVER_TARGET,
      gold: AMBASSADOR_GOLD_TARGET,
    },
  ];

  const badges: TeacherBadge[] = badgeConfigs.map((cfg) => {
    const evalRes = evaluateTier(cfg.value, cfg.bronze, cfg.silver, cfg.gold);
    return {
      id: cfg.id,
      iconKey: cfg.iconKey,
      titleAr: cfg.titleAr,
      titleEn: cfg.titleEn,
      descriptionAr: cfg.descriptionAr,
      descriptionEn: cfg.descriptionEn,
      criteriaAr: cfg.criteriaAr,
      criteriaEn: cfg.criteriaEn,
      tier: evalRes.tier,
      earned: evalRes.tier !== 'locked',
      currentValue: cfg.value,
      bronzeTarget: cfg.bronze,
      silverTarget: cfg.silver,
      goldTarget: cfg.gold,
      nextTarget: evalRes.nextTarget,
      progressPct: evalRes.progressPct,
      xpAwarded: evalRes.xpAwarded,
    };
  });

  const badgeXp = badges.reduce((sum, b) => sum + b.xpAwarded, 0);
  const activityXp =
    lessonsCount * 45 +
    Math.min(400, slidesCount * 3) +
    Math.min(350, questionsCount * 4) +
    reelsCount * 50 +
    sharedCount * 30 +
    scheduledCount * 25 +
    Math.min(300, resolvedInvitesCount * 35) +
    Math.min(200, (profile.aiGenerationsCount || 0) * 10);

  const totalXp = badgeXp + activityXp;

  let currentRank = TEACHER_RANKS[0];
  let nextRank: RankDefinition | null = TEACHER_RANKS[1] || null;
  for (let i = 0; i < TEACHER_RANKS.length; i++) {
    if (totalXp >= TEACHER_RANKS[i].minXp) {
      currentRank = TEACHER_RANKS[i];
      nextRank = TEACHER_RANKS[i + 1] || null;
    }
  }

  const levelFloorXp = currentRank.minXp;
  const nextLevelXp = nextRank ? nextRank.minXp : currentRank.minXp + 1000;
  const levelProgressPct = nextRank
    ? Math.min(100, Math.max(4, Math.round(((totalXp - levelFloorXp) / Math.max(1, nextLevelXp - levelFloorXp)) * 100)))
    : 100;

  return {
    level: currentRank.level,
    rankTitleAr: currentRank.titleAr,
    rankTitleEn: currentRank.titleEn,
    totalXp,
    levelFloorXp,
    nextLevelXp,
    levelProgressPct,
    earnedBadgesCount: badges.filter((b) => b.earned).length,
    goldBadgesCount: badges.filter((b) => b.tier === 'gold').length,
    totalBadgesCount: badges.length,
    badges,
    metrics: {
      lessonsCount,
      slidesCount,
      questionsCount,
      interactiveCount,
      reelsCount,
      plannerAndShareCount,
      invitedColleaguesCount: resolvedInvitesCount,
    },
  };
}
