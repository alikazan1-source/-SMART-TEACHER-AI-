import type { AppLanguage, LessonProject } from '../types/lesson';
import type { LessonModuleId } from './moduleReadiness';
import { resolveOfficialPrepForm } from '../utils/officialPrepHelper';

export interface EngagementDimension {
  id: 'variety' | 'interactivity' | 'pacing' | 'cognitive' | 'visuals';
  label: string;
  score: number; // 0-100
  detail: string;
}

export interface EnergyTimelinePoint {
  minute: number;
  energy: number; // 0-100
  phaseLabel: string;
  isDip: boolean;
}

export interface EngagementRecommendation {
  id: string;
  priority: 'high' | 'medium' | 'low';
  title: string;
  description: string;
  impactPoints: number;
  actionLabel?: string;
  targetTab?: LessonModuleId;
}

export interface StudentEngagementReport {
  overallScore: number;
  tier: 'high' | 'moderate' | 'needs_boost';
  tierLabel: string;
  summaryText: string;
  dimensions: EngagementDimension[];
  energyCurve: EnergyTimelinePoint[];
  recommendations: EngagementRecommendation[];
  detectedActivitiesCount: number;
  detectedMethodsCount: number;
  activitiesSummary: string[];
  weakDimensions: string[];
}

function clamp(n: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, Math.round(n)));
}

/**
 * Analyzes a LessonProject's activities, methods, gamification, pacing, Bloom variety,
 * and visual/real-life elements to estimate classroom Student Enthusiasm (0-100)
 * along with an attention/energy curve and actionable recommendations.
 */
export function evaluateStudentEnthusiasm(
  project: LessonProject,
  lang: AppLanguage
): StudentEngagementReport {
  const isRtl = lang === 'ar';
  const prep = resolveOfficialPrepForm(project);
  const plan = project.lessonPlan;
  const interactive = project.interactiveLesson;
  const slides = project.presentation?.slides || [];
  const questions = project.questionBank || [];
  const compQuestions = project.electronicCompetition?.questions || [];
  const game = project.educationalGame;
  const reelScenes = project.educationalReel?.scenes || [];

  const hasGame = Boolean(
    game &&
      ((game.memoryPairs?.length || 0) > 0 ||
        (game.sortItems?.length || 0) > 0 ||
        (game.pathStations?.length || 0) > 0 ||
        (game.wordPuzzles?.length || 0) > 0 ||
        (game.millionaireQuestions?.length || 0) > 0)
  );
  const hasCompetition =
    compQuestions.length > 0 || (project.electronicCompetition?.formativeQuizzes?.length || 0) > 0;
  const hasReel = reelScenes.length > 0;

  // 1. Activity & Method Variety (0-100)
  const uniqueMethods = new Set<string>();
  prep.rows.forEach((r) => {
    const m = (r.method || '').trim();
    if (m) uniqueMethods.add(m);
  });
  (plan?.strategies || []).forEach((s) => {
    const clean = s.trim();
    if (clean) uniqueMethods.add(clean);
  });

  const activityModes = new Set<string>();
  (plan?.activities || []).forEach((a) => {
    if (a.mode) activityModes.add(a.mode);
  });
  const totalActivities =
    (plan?.activities?.length || 0) +
    (interactive?.dragMatchActivity?.pairs?.length ? 1 : 0) +
    (interactive?.orderingActivity?.correctOrder?.length ? 1 : 0) +
    (interactive?.flashcards?.length ? 1 : 0);

  const hasGroupOrPair = activityModes.has('group') || activityModes.has('pairs');
  const varietyScore = clamp(
    28 +
      Math.min(4, uniqueMethods.size) * 11 +
      Math.min(4, totalActivities) * 6 +
      (hasGroupOrPair ? 10 : 0)
  );

  // 2. Interactivity & Gamification (0-100)
  const interactiveStagesCount = interactive?.stages?.length || 0;
  const interactiveQuizzesCount =
    (interactive?.mcqQuestions?.length || 0) +
    (interactive?.trueFalseQuestions?.length || 0) +
    (interactive?.fillBlankQuestions?.length || 0);
  const embeddedCount = interactive?.embeddedResources?.length || 0;

  const interactivityScore = clamp(
    20 +
      (interactiveStagesCount > 0 ? 18 : 0) +
      (interactiveQuizzesCount >= 3 ? 14 : interactiveQuizzesCount > 0 ? 8 : 0) +
      (hasGame ? 22 : 0) +
      (hasCompetition ? 18 : 0) +
      (embeddedCount > 0 ? 8 : 0)
  );

  // 3. Pacing & Attention Curve (0-100)
  const hasWarmUp = Boolean(plan?.warmUp?.hook?.trim());
  const rowDurations = prep.rows.map((r) => Number(r.minutes) || 0).filter((m) => m > 0);
  const longestStretch = rowDurations.length > 0 ? Math.max(...rowDurations) : project.durationMinutes;
  const wellSegmented = prep.rows.length >= 3 && longestStretch <= 12;
  const pacingPenalty = longestStretch > 16 ? 18 : longestStretch > 12 ? 8 : 0;
  const pacingScore = clamp(
    45 +
      (hasWarmUp ? 20 : 0) +
      (wellSegmented ? 20 : prep.rows.length >= 2 ? 10 : 0) +
      (plan?.formativeAssessment?.length ? 12 : 0) -
      pacingPenalty
  );

  // 4. Cognitive & Bloom Balance (0-100)
  const bloomLevels = new Set<string>();
  questions.forEach((q) => {
    if (q.bloomLevel) bloomLevels.add(q.bloomLevel);
  });
  prep.rows.forEach((r) => {
    if (r.bloomLevel) bloomLevels.add(r.bloomLevel);
  });
  const hasHigherOrder =
    bloomLevels.has('apply') ||
    bloomLevels.has('analyze') ||
    bloomLevels.has('evaluate') ||
    bloomLevels.has('التطبيق') ||
    bloomLevels.has('التحليل') ||
    bloomLevels.has('التقويم') ||
    bloomLevels.has('الإبداع');
  const hasCriticalQs = (plan?.criticalQuestions?.length || 0) > 0;

  const cognitiveScore = clamp(
    30 +
      Math.min(5, bloomLevels.size) * 10 +
      (hasHigherOrder ? 12 : 0) +
      (hasCriticalQs ? 8 : 0)
  );

  // 5. Visuals, Media & Real-Life Relevance (0-100)
  const slidesWithVisuals = slides.filter(
    (s) => s.imageDataUrl || s.illustrationSvg || s.chartData || s.tableData
  ).length;
  const hasRealLife = (plan?.realLifeApplications?.length || 0) > 0;
  const hasQuotesOrExamples =
    (project.analysis?.quotes?.length || 0) + (project.analysis?.examples?.length || 0) > 0;

  const visualsScore = clamp(
    24 +
      (slides.length >= 6 ? 16 : slides.length > 0 ? 10 : 0) +
      Math.min(3, slidesWithVisuals) * 8 +
      (hasRealLife ? 16 : 0) +
      (hasQuotesOrExamples ? 10 : 0) +
      (hasReel ? 12 : 0)
  );

  const overallScore = clamp(
    varietyScore * 0.24 +
      interactivityScore * 0.26 +
      pacingScore * 0.18 +
      cognitiveScore * 0.16 +
      visualsScore * 0.16
  );

  const tier: StudentEngagementReport['tier'] =
    overallScore >= 78 ? 'high' : overallScore >= 56 ? 'moderate' : 'needs_boost';

  const tierLabel =
    tier === 'high'
      ? isRtl
        ? 'حماس وتفاعل مرتفع جدًا'
        : 'High Student Enthusiasm'
      : tier === 'moderate'
      ? isRtl
        ? 'تفاعل جيد قابل للتنشيط'
        : 'Moderate — Ready to Boost'
      : isRtl
      ? 'يحتاج جرعة حماس وأنشطة نشطة'
      : 'Needs Active Energizers';

  const summaryText =
    tier === 'high'
      ? isRtl
        ? 'الدرس غني بتنوع الاستراتيجيات والعناصر التفاعلية، مما يحافظ على يقظة الطلاب طوال الحصة.'
        : 'Strong mix of active strategies and interactive elements keeps students energized throughout.'
      : tier === 'moderate'
      ? isRtl
        ? 'بنية الدرس متماسكة، وإضافة لعبة صفية أو نشاط جماعي قصير سيرفع الحماس إلى مستوى ممتاز.'
        : 'Solid lesson foundation; adding a game or short team challenge will lift energy sharply.'
      : isRtl
      ? 'يميل الدرس حاليًا إلى الشرح النظري أكثر من التفاعل؛ يُنصح بإدراج لعبة أو مسابقة أو نشاط ثنائي سريع.'
      : 'Currently leans toward direct explanation; add a quick interactive game, quiz, or pair activity.';

  const dimensions: EngagementDimension[] = [
    {
      id: 'variety',
      label: isRtl ? 'تنوّع الأنشطة والاستراتيجيات' : 'Activity & Strategy Variety',
      score: varietyScore,
      detail: isRtl
        ? `${uniqueMethods.size} استراتيجية تدريس · ${totalActivities} نشاط`
        : `${uniqueMethods.size} strategies · ${totalActivities} activities`,
    },
    {
      id: 'interactivity',
      label: isRtl ? 'التلعيب والتفاعل الصفي' : 'Gamification & Interactivity',
      score: interactivityScore,
      detail: isRtl
        ? `${hasGame ? 'لعبة جاهزة' : 'بدون لعبة'} · ${hasCompetition ? 'مسابقة مفعّلة' : 'بدون مسابقة'}`
        : `${hasGame ? 'Game ready' : 'No game'} · ${hasCompetition ? 'Quiz arena ready' : 'No competition'}`,
    },
    {
      id: 'pacing',
      label: isRtl ? 'إيقاع الحصة ومنحنى الانتباه' : 'Pacing & Attention Span',
      score: pacingScore,
      detail: isRtl
        ? `${prep.rows.length} محطات زمنية · أطول فقرة ${longestStretch} د`
        : `${prep.rows.length} blocks · longest stretch ${longestStretch} min`,
    },
    {
      id: 'cognitive',
      label: isRtl ? 'توازن التفكير والتحدي (بلوم)' : 'Cognitive & Bloom Challenge',
      score: cognitiveScore,
      detail: isRtl
        ? `${bloomLevels.size} مستويات بلوم · ${questions.length} سؤال`
        : `${bloomLevels.size} Bloom levels · ${questions.length} questions`,
    },
    {
      id: 'visuals',
      label: isRtl ? 'الجاذبية البصرية والربط بالواقع' : 'Visuals & Real-Life Hooks',
      score: visualsScore,
      detail: isRtl
        ? `${slidesWithVisuals} شريحة بصرية · ${hasRealLife ? 'مرتبط بالواقع' : 'يحتاج ربطًا واقعيًا'}`
        : `${slidesWithVisuals} visual slides · ${hasRealLife ? 'Real-life linked' : 'Add real-life link'}`,
    },
  ];

  // Build Minute-by-Minute Classroom Energy Curve
  const energyCurve: EnergyTimelinePoint[] = [];
  let cursorMin = 0;
  const totalDuration = Math.max(15, project.durationMinutes || 40);

  // Minute 0: Opening hook
  energyCurve.push({
    minute: 0,
    energy: hasWarmUp ? 84 : 62,
    phaseLabel: isRtl ? 'التهيئة والانطلاق' : 'Opening Hook',
    isDip: !hasWarmUp,
  });

  if (prep.rows.length > 0) {
    prep.rows.forEach((row, idx) => {
      const dur = Math.max(3, Number(row.minutes) || Math.round(totalDuration / prep.rows.length));
      cursorMin = Math.min(totalDuration, cursorMin + dur);
      const methodLower = `${row.method || ''} ${row.stepsAndActivities || ''}`.toLowerCase();
      const isInteractiveRow =
        methodLower.includes('تعاون') ||
        methodLower.includes('مجموع') ||
        methodLower.includes('لعب') ||
        methodLower.includes('مسابق') ||
        methodLower.includes('عصف') ||
        methodLower.includes('حوار') ||
        methodLower.includes('نشاط') ||
        methodLower.includes('group') ||
        methodLower.includes('game') ||
        methodLower.includes('discussion');
      const longPenalty = dur > 12 ? 16 : dur > 9 ? 7 : 0;
      const base = isInteractiveRow ? 85 : 64;
      const pointEnergy = clamp(base - longPenalty + (idx === prep.rows.length - 1 && (hasGame || hasCompetition) ? 10 : 0), 38, 96);
      energyCurve.push({
        minute: cursorMin,
        energy: pointEnergy,
        phaseLabel:
          (row.objective || '').trim().slice(0, 28) ||
          (isRtl ? `المرحلة ${idx + 1}` : `Stage ${idx + 1}`),
        isDip: pointEnergy < 58,
      });
    });
  } else {
    energyCurve.push(
      {
        minute: Math.round(totalDuration * 0.4),
        energy: interactivityScore >= 60 ? 74 : 52,
        phaseLabel: isRtl ? 'منتصف الشرح' : 'Mid-Lesson',
        isDip: interactivityScore < 60,
      },
      {
        minute: totalDuration,
        energy: hasGame || hasCompetition ? 88 : 60,
        phaseLabel: isRtl ? 'الغلق والتقويم' : 'Closing',
        isDip: !(hasGame || hasCompetition),
      }
    );
  }

  // Actionable Recommendations
  const recommendations: EngagementRecommendation[] = [];

  if (!hasGame) {
    recommendations.push({
      id: 'add_game',
      priority: 'high',
      title: isRtl ? 'أضف لعبة تعليمية تفاعلية (5 دقائق)' : 'Add a 5-Min Interactive Game',
      description: isRtl
        ? 'إدراج لعبة «من سيربح المليون» أو «مطابقة المفردات» في منتصف أو ختام الحصة يرفع حماس الطلاب فورًا.'
        : 'Adding Mini Millionaire or Vocabulary Match mid-lesson or at closing dramatically boosts participation.',
      impactPoints: 14,
      actionLabel: isRtl ? 'فتح مركز الألعاب' : 'Open Game Hub',
      targetTab: 'game',
    });
  }

  if (!hasCompetition) {
    recommendations.push({
      id: 'add_competition',
      priority: 'high',
      title: isRtl ? 'فعّل مسابقة صفية بمؤقت بين الفرق' : 'Activate a Timed Team Competition',
      description: isRtl
        ? 'تقسيم الصف إلى فريقين في تحدٍ سريع من 4 أسئلة يحوّل المراجعة الروتينية إلى تنافس إيجابي.'
        : 'A 4-question timed team challenge turns routine review into high-energy friendly competition.',
      impactPoints: 12,
      actionLabel: isRtl ? 'إنشاء المسابقة' : 'Build Competition',
      targetTab: 'competition',
    });
  }

  if (longestStretch > 12) {
    recommendations.push({
      id: 'break_long_stretch',
      priority: 'high',
      title: isRtl
        ? `قسّم الفقرة الطويلة (${longestStretch} دقيقة) بنشاط ثنائي سريع`
        : `Break Up the ${longestStretch}-Min Stretch`,
      description: isRtl
        ? 'انتباه الطلاب ينخفض بعد 10–12 دقيقة من الشرح المتواصل؛ أضف سؤال «فكّر – زاوج – شارك» لدقيقتين.'
        : 'Attention dips after 10-12 minutes of continuous talk; insert a 2-minute Think-Pair-Share check.',
      impactPoints: 10,
      actionLabel: isRtl ? 'تعديل خطة التحضير' : 'Edit Prep Plan',
      targetTab: 'plan',
    });
  }

  if (!hasGroupOrPair) {
    recommendations.push({
      id: 'add_collab',
      priority: 'medium',
      title: isRtl ? 'أضف نشاطًا جماعيًا أو ثنائيًا واحدًا' : 'Add a Pair or Group Activity',
      description: isRtl
        ? 'العمل التعاوني يمنح الطلاب الخجولين أمانًا للمشاركة ويشغل الطلاب سريعي الفهم بدور قيادي.'
        : 'Collaborative work gives shy students safe participation and channels fast finishers into team roles.',
      impactPoints: 9,
      actionLabel: isRtl ? 'فتح الدرس التفاعلي' : 'Open Interactive Lesson',
      targetTab: 'interactive',
    });
  }

  if (!hasReel) {
    recommendations.push({
      id: 'add_reel',
      priority: 'low',
      title: isRtl ? 'اعرض فيديو ريلز تربوي (60 ثانية) كتمهيد مشوّق' : 'Use a 60s Educational Reel as a Hook',
      description: isRtl
        ? 'افتتاح الحصة بمقطع مرئي قصير بصوت عربي واضح يجذب انتباه الطلاب في أول دقيقة.'
        : 'Opening with a crisp 60-second narrated vertical video hooks student curiosity immediately.',
      impactPoints: 7,
      actionLabel: isRtl ? 'استوديو الريلز' : 'Open Reels Studio',
      targetTab: 'reel',
    });
  }

  if (!hasRealLife) {
    recommendations.push({
      id: 'add_reallife',
      priority: 'medium',
      title: isRtl ? 'اربط الدرس بموقف حياتي قريب من عالم الطلاب' : 'Connect to a Real-Life Student Scenario',
      description: isRtl
        ? 'الإجابة المبكرة عن سؤال «أين نستفيد من هذا في حياتنا؟» تمنع الملل والاعتراض أثناء الشرح.'
        : 'Showing real-world relevance early prevents boredom and skeptical questions during class.',
      impactPoints: 8,
      actionLabel: isRtl ? 'فتح الخريطة الذهنية' : 'Open Mind Map',
      targetTab: 'mindmap',
    });
  }

  const activitiesSummary: string[] = [
    ...Array.from(uniqueMethods).slice(0, 4).map((m) => (isRtl ? `استراتيجية: ${m}` : `Strategy: ${m}`)),
    ...(hasWarmUp ? [isRtl ? 'تهيئة وتمهيد افتتاحي' : 'Opening warm-up hook'] : []),
    ...(hasGame ? [isRtl ? `لعبة تعليمية (${game?.title || game?.gameType})` : `Game (${game?.gameType})`] : []),
    ...(hasCompetition ? [isRtl ? `مسابقة إلكترونية (${compQuestions.length} أسئلة)` : `Competition (${compQuestions.length} Qs)`] : []),
    ...(hasReel ? [isRtl ? 'فيديو ريلز تربوي' : 'Educational Reel'] : []),
    ...(slides.length > 0 ? [isRtl ? `عرض تقديمي (${slides.length} شريحة)` : `Slides (${slides.length})`] : []),
  ];

  const weakDimensions = dimensions
    .filter((d) => d.score < 72)
    .map((d) => `${d.label} (${d.score}%)`);

  return {
    overallScore,
    tier,
    tierLabel,
    summaryText,
    dimensions,
    energyCurve,
    recommendations: recommendations.slice(0, 5),
    detectedActivitiesCount: totalActivities + (hasGame ? 1 : 0) + (hasCompetition ? 1 : 0),
    detectedMethodsCount: uniqueMethods.size,
    activitiesSummary,
    weakDimensions,
  };
}
