import {
  ALL_LESSON_OUTPUTS,
  type AppLanguage,
  type LessonProject,
  type RequestedLessonOutput,
} from '../types/lesson';
import type { WorkspaceTab } from '../components/ProjectWorkspace';

export interface LessonOutputOptionMeta {
  id: RequestedLessonOutput;
  titleAr: string;
  titleEn: string;
  labelAr: string;
  labelEn: string;
  descriptionAr: string;
  descriptionEn: string;
  badgeAr: string;
  badgeEn: string;
  accent: string;
  targetTab: WorkspaceTab;
}

export const LESSON_OUTPUT_OPTIONS: LessonOutputOptionMeta[] = [
  {
    id: 'plan',
    titleAr: 'نموذج التحضير المعتمد',
    titleEn: 'Approved Lesson Plan',
    labelAr: 'نموذج التحضير المعتمد',
    labelEn: 'Approved Lesson Plan',
    descriptionAr: 'نموذج التحضير الرسمي بالأهداف والمراحل والتوقيت والوسائل والتقويم',
    descriptionEn: 'Official structured lesson plan with objectives, timeline, methods & assessment',
    badgeAr: 'تحضير رسمي',
    badgeEn: 'Official Plan',
    accent: 'emerald',
    targetTab: 'plan',
  },
  {
    id: 'assistant',
    titleAr: 'مساعد الحصة الذكي',
    titleEn: 'Smart Class Assistant',
    labelAr: 'مساعد الحصة الذكي',
    labelEn: 'Smart Class Assistant',
    descriptionAr: 'دليل تفاعلي لإدارة وقت الحصة والأنشطة الصفية وخطوات الشرح المباشر',
    descriptionEn: 'Live classroom pacing guide, talking points, and facilitation assistant',
    badgeAr: 'إدارة الحصة',
    badgeEn: 'Live Guide',
    accent: 'teal',
    targetTab: 'assistant',
  },
  {
    id: 'interactive',
    titleAr: 'الدرس التفاعلي',
    titleEn: 'Interactive Lesson',
    labelAr: 'الدرس التفاعلي',
    labelEn: 'Interactive Lesson',
    descriptionAr: 'محطات تعلّم تفاعلية متدرجة وأنشطة استكشاف ومطابقة وترتيب',
    descriptionEn: 'Multi-stage interactive lesson with exploration, matching, and ordering tasks',
    badgeAr: 'تعلّم تفاعلي',
    badgeEn: 'Interactive',
    accent: 'sky',
    targetTab: 'interactive',
  },
  {
    id: 'presentation',
    titleAr: 'PowerPoint والتصميم',
    titleEn: 'PowerPoint & Design',
    labelAr: 'PowerPoint والتصميم',
    labelEn: 'PowerPoint & Design',
    descriptionAr: 'عرض تقديمي متقدم وشامل لكل تفاصيل الدرس وأدلته وأمثلته جاهز للتصدير',
    descriptionEn: 'Advanced comprehensive PowerPoint deck covering every detail, proof & example',
    badgeAr: 'عرض شامل',
    badgeEn: 'Full Deck',
    accent: 'indigo',
    targetTab: 'presentation',
  },
  {
    id: 'flashcards',
    titleAr: 'بطاقات المراجعة السريعة',
    titleEn: 'Quick Review Flashcards',
    labelAr: 'بطاقات المراجعة السريعة',
    labelEn: 'Quick Review Flashcards',
    descriptionAr: 'بطاقات ثنائية الوجه لمراجعة المفاهيم والمصطلحات والأدلة بسرعة',
    descriptionEn: 'Two-sided spaced-review flashcards for key concepts, terms, and proofs',
    badgeAr: 'مراجعة سريعة',
    badgeEn: 'Flashcards',
    accent: 'cyan',
    targetTab: 'flashcards',
  },
  {
    id: 'mindmap',
    titleAr: 'الخريطة الذهنية والبطاقات',
    titleEn: 'Mind Map & Concept Cards',
    labelAr: 'الخريطة الذهنية والبطاقات',
    labelEn: 'Mind Map & Concept Cards',
    descriptionAr: 'خريطة مفاهيمية بصرية مترابطة وبطاقات تلخيصية لهيكلة الدرس',
    descriptionEn: 'Visual concept map and structured summary cards connecting all lesson ideas',
    badgeAr: 'خريطة ذهنية',
    badgeEn: 'Mind Map',
    accent: 'blue',
    targetTab: 'mindmap',
  },
  {
    id: 'competition',
    titleAr: 'المسابقة الإلكترونية',
    titleEn: 'Electronic Competition',
    labelAr: 'المسابقة الإلكترونية',
    labelEn: 'Electronic Competition',
    descriptionAr: 'مسابقة صفية تفاعلية بمؤقت وفرق وتصحيح تلقائي وفق المعايير التربوية',
    descriptionEn: 'Timed team-based classroom competition with rubric scoring & instant feedback',
    badgeAr: 'مسابقة صفية',
    badgeEn: 'Competition',
    accent: 'amber',
    targetTab: 'competition',
  },
  {
    id: 'game',
    titleAr: 'مركز الألعاب التفاعلية',
    titleEn: 'Interactive Games Hub',
    labelAr: 'مركز الألعاب التفاعلية',
    labelEn: 'Interactive Games Hub',
    descriptionAr: 'لعبة تعليمية صفية محفّزة بمراحل وتحديات ونقاط لزيادة تفاعل الطلاب',
    descriptionEn: 'Playable gamified classroom challenges with rounds, levels, and scoring',
    badgeAr: 'لعبة تعليمية',
    badgeEn: 'Game Hub',
    accent: 'violet',
    targetTab: 'game',
  },
  {
    id: 'reel',
    titleAr: 'فيديو ريلز تربوي',
    titleEn: 'Educational Reels Video',
    labelAr: 'فيديو ريلز تربوي',
    labelEn: 'Educational Reels Video',
    descriptionAr: 'سيناريو فيديو تربوي قصير (Reels/Shorts) بمشاهد وتعليق صوتي وجذب بصري',
    descriptionEn: 'Short-form educational Reels/Shorts script with visual scenes & narration',
    badgeAr: 'ريلز تربوي',
    badgeEn: 'Edu Reel',
    accent: 'rose',
    targetTab: 'reel',
  },
  {
    id: 'questions',
    titleAr: 'بنك الأسئلة',
    titleEn: 'Question Bank',
    labelAr: 'بنك الأسئلة',
    labelEn: 'Question Bank',
    descriptionAr: 'بنك أسئلة متنوع ومصنّف وفق هرم بلوم ومستويات الصعوبة مع الإجابات',
    descriptionEn: 'Categorized question bank aligned to Bloom taxonomy and difficulty levels',
    badgeAr: 'بنك أسئلة',
    badgeEn: 'Questions',
    accent: 'orange',
    targetTab: 'questions',
  },
];

export function isAllOutputsSelected(outputs: RequestedLessonOutput[]): boolean {
  return ALL_LESSON_OUTPUTS.every((id) => outputs.includes(id));
}

/**
 * Toggles an output selection.
 * - Clicking `'all'` selects all 10 deliverables.
 * - When all outputs are currently selected and the teacher clicks a single item,
 *   it switches directly to ONLY that item (1-click focus UX).
 * - Prevents ending up with 0 selected outputs (always keeps at least 1 selected).
 */
export function toggleRequestedOutput(
  current: RequestedLessonOutput[],
  clicked: RequestedLessonOutput | 'all'
): RequestedLessonOutput[] {
  if (clicked === 'all') {
    return [...ALL_LESSON_OUTPUTS];
  }
  const normalized = current.length > 0 ? current : [...ALL_LESSON_OUTPUTS];
  if (isAllOutputsSelected(normalized)) {
    return [clicked];
  }
  if (normalized.includes(clicked)) {
    if (normalized.length === 1) {
      return normalized;
    }
    return normalized.filter((item) => item !== clicked);
  }
  const next = [...normalized, clicked];
  return ALL_LESSON_OUTPUTS.filter((id) => next.includes(id));
}

export function resolveInitialTabForOutputs(outputs: RequestedLessonOutput[]): WorkspaceTab {
  if (outputs.length === 1) {
    const match = LESSON_OUTPUT_OPTIONS.find((opt) => opt.id === outputs[0]);
    if (match) return match.targetTab;
  }
  return 'hub';
}

export function formatRequestedOutputsSummary(
  outputs: RequestedLessonOutput[],
  lang: AppLanguage
): string {
  if (outputs.length === 0 || isAllOutputsSelected(outputs)) {
    return lang === 'ar'
      ? `الحزمة الكاملة (جميع المخرجات الـ ${ALL_LESSON_OUTPUTS.length})`
      : `Full Package (All ${ALL_LESSON_OUTPUTS.length} Deliverables)`;
  }
  const labels = LESSON_OUTPUT_OPTIONS.filter((opt) => outputs.includes(opt.id)).map((opt) =>
    lang === 'ar' ? opt.titleAr : opt.titleEn
  );
  if (labels.length <= 3) {
    return labels.join(' + ');
  }
  const head = labels.slice(0, 2).join(' + ');
  const rest = labels.length - 2;
  return lang === 'ar' ? `${head} + ${rest} مخرجات أخرى` : `${head} + ${rest} more`;
}

export type ExecutedCategoryId =
  | 'plan'
  | 'presentation'
  | 'competition'
  | 'questions'
  | 'game'
  | 'interactive'
  | 'mindmap'
  | 'reel';

export interface ExecutedCategoryItem {
  project: LessonProject;
  targetTab: WorkspaceTab;
  metric: string;
  preview: string;
}

export interface ExecutedCategoryGroup {
  id: ExecutedCategoryId;
  numberLabel: string;
  titleAr: string;
  titleEn: string;
  subtitleAr: string;
  subtitleEn: string;
  openTab: WorkspaceTab;
  targetTab: WorkspaceTab;
  createPresetOutputs?: RequestedLessonOutput[];
  items: ExecutedCategoryItem[];
}

function toTimestampMs(raw: unknown): number {
  if (!raw) return 0;
  if (typeof raw === 'number') return raw;
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof raw === 'object' && raw !== null && 'seconds' in raw) {
    const sec = Number((raw as { seconds?: unknown }).seconds);
    return Number.isFinite(sec) ? sec * 1000 : 0;
  }
  return 0;
}

export function getProjectDeliverableCounts(project: LessonProject): {
  hasPlan: boolean;
  planRows: number;
  slidesCount: number;
  hasCompetition: boolean;
  competitionCount: number;
  questionsCount: number;
  hasGame: boolean;
  hasInteractive: boolean;
  stagesCount: number;
  hasMindmap: boolean;
  conceptsCount: number;
  hasReel: boolean;
  reelScenesCount: number;
} {
  const s = project.indexSummary;
  const planRows =
    project.lessonPlan?.officialPrepForm?.rows?.length ??
    project.lessonPlan?.timeline?.length ??
    s?.planRowsCount ??
    0;
  const hasPlan = Boolean(project.lessonPlan) || Boolean(s?.hasLessonPlan) || planRows > 0;

  const slidesCount = project.presentation?.slides?.length ?? s?.slidesCount ?? 0;

  const competitionCount =
    project.electronicCompetition?.questions?.length ?? s?.competitionCount ?? 0;
  const hasCompetition =
    Boolean(project.electronicCompetition && competitionCount > 0) ||
    Boolean(s?.hasCompetition) ||
    competitionCount > 0;

  const questionsCount = project.questionBank?.length ?? s?.questionsCount ?? 0;

  const hasGame = Boolean(project.educationalGame) || Boolean(s?.hasGame);

  const stagesCount = project.interactiveLesson?.stages?.length ?? s?.stagesCount ?? 0;
  const hasInteractive =
    Boolean(project.interactiveLesson && stagesCount > 0) ||
    Boolean(s?.hasInteractive) ||
    stagesCount > 0;

  const branchesCount = project.interactiveLesson?.conceptMap?.branches?.length ?? 0;
  const flashcardsCount = project.interactiveLesson?.flashcards?.length ?? 0;
  const conceptsCount =
    branchesCount ||
    flashcardsCount ||
    project.analysis?.concepts?.length ||
    s?.conceptsCount ||
    0;
  const hasMindmap = branchesCount > 0 || flashcardsCount > 0 || conceptsCount >= 2;

  const reelScenesCount = project.educationalReel?.scenes?.length ?? s?.reelScenesCount ?? 0;
  const hasReel =
    Boolean(project.educationalReel && reelScenesCount > 0) ||
    Boolean(s?.hasReel) ||
    reelScenesCount > 0;

  return {
    hasPlan,
    planRows,
    slidesCount,
    hasCompetition,
    competitionCount,
    questionsCount,
    hasGame,
    hasInteractive,
    stagesCount,
    hasMindmap,
    conceptsCount,
    hasReel,
    reelScenesCount,
  };
}

/**
 * Organizes all executed (non-archived) projects into categorized sections by deliverable heading:
 * خطط الدروس - العروض التقديمية - المسابقات - بنوك الأسئلة - الألعاب التفاعلية - الدروس التفاعلية - الخرائط الذهنية والبطاقات - فيديوهات الريلز
 */
export function categorizeExecutedProjects(
  projects: LessonProject[],
  lang: AppLanguage = 'ar'
): ExecutedCategoryGroup[] {
  const isRtl = lang === 'ar';
  const activeProjects = projects
    .filter((p) => p.status !== 'archived')
    .sort(
      (a, b) =>
        toTimestampMs(b.updatedAt || b.createdAt) - toTimestampMs(a.updatedAt || a.createdAt)
    );

  const groups: ExecutedCategoryGroup[] = [
    {
      id: 'plan',
      numberLabel: '01',
      titleAr: 'خطط الدروس',
      titleEn: 'Lesson Plans',
      subtitleAr: 'نماذج التحضير الرسمية المعتمدة وخطط الحصص المنجزة',
      subtitleEn: 'Approved official lesson plans and structured classroom timelines',
      openTab: 'plan',
      targetTab: 'plan',
      createPresetOutputs: ['plan'],
      items: [],
    },
    {
      id: 'presentation',
      numberLabel: '02',
      titleAr: 'العروض التقديمية',
      titleEn: 'Presentations',
      subtitleAr: 'شرائح PowerPoint الاحترافية الشاملة الجاهزة للعرض والتصدير',
      subtitleEn: 'Comprehensive classroom-ready PowerPoint slide decks',
      openTab: 'presentation',
      targetTab: 'presentation',
      createPresetOutputs: ['presentation'],
      items: [],
    },
    {
      id: 'competition',
      numberLabel: '03',
      titleAr: 'المسابقات',
      titleEn: 'Competitions',
      subtitleAr: 'المسابقات الإلكترونية والتحديات الصفية الموقوتة',
      subtitleEn: 'Interactive classroom competitions and timed quiz arenas',
      openTab: 'competition',
      targetTab: 'competition',
      createPresetOutputs: ['competition'],
      items: [],
    },
    {
      id: 'questions',
      numberLabel: '04',
      titleAr: 'بنوك الأسئلة والاختبارات',
      titleEn: 'Question Banks & Tests',
      subtitleAr: 'الاختبارات التقييمية وبنوك الأسئلة المصنّفة وفق بلوم',
      subtitleEn: 'Bloom-aligned question banks and printable tests',
      openTab: 'questions',
      targetTab: 'questions',
      createPresetOutputs: ['questions'],
      items: [],
    },
    {
      id: 'game',
      numberLabel: '05',
      titleAr: 'الألعاب التفاعلية',
      titleEn: 'Interactive Games',
      subtitleAr: 'الألعاب التعليمية والتحديات التفاعلية للطلاب',
      subtitleEn: 'Gamified classroom activities and learning games',
      openTab: 'game',
      targetTab: 'game',
      createPresetOutputs: ['game'],
      items: [],
    },
    {
      id: 'interactive',
      numberLabel: '06',
      titleAr: 'الدروس التفاعلية',
      titleEn: 'Interactive Lessons',
      subtitleAr: 'مسارات التعلّم التفاعلي ومحطات الأنشطة الصفية',
      subtitleEn: 'Interactive learning stages and guided activities',
      openTab: 'interactive',
      targetTab: 'interactive',
      createPresetOutputs: ['interactive'],
      items: [],
    },
    {
      id: 'mindmap',
      numberLabel: '07',
      titleAr: 'الخرائط الذهنية وبطاقات المراجعة',
      titleEn: 'Mind Maps & Flashcards',
      subtitleAr: 'خرائط المفاهيم البصرية وبطاقات المراجعة السريعة',
      subtitleEn: 'Visual concept maps and spaced-review flashcards',
      openTab: 'mindmap',
      targetTab: 'mindmap',
      createPresetOutputs: ['mindmap', 'flashcards'],
      items: [],
    },
    {
      id: 'reel',
      numberLabel: '08',
      titleAr: 'فيديوهات الريلز التربوية',
      titleEn: 'Educational Reels',
      subtitleAr: 'سيناريوهات وفيديوهات الريلز التربوية القصيرة',
      subtitleEn: 'Short-form educational reel scripts and storyboards',
      openTab: 'reel',
      targetTab: 'reel',
      createPresetOutputs: ['reel'],
      items: [],
    },
  ];

  const byId = new Map<ExecutedCategoryId, ExecutedCategoryGroup>(groups.map((g) => [g.id, g]));

  for (const project of activeProjects) {
    const counts = getProjectDeliverableCounts(project);
    const baseSummary = project.analysis?.summary?.trim() || '';

    if (counts.hasPlan) {
      byId.get('plan')!.items.push({
        project,
        targetTab: 'plan',
        metric: isRtl
          ? counts.planRows > 0
            ? `${counts.planRows} مراحل تحضير`
            : 'خطة جاهزة'
          : counts.planRows > 0
          ? `${counts.planRows} stages`
          : 'Plan ready',
        preview:
          project.lessonPlan?.objectives?.[0]?.text ||
          baseSummary.slice(0, 120) ||
          '',
      });
    }

    if (counts.slidesCount > 0) {
      byId.get('presentation')!.items.push({
        project,
        targetTab: 'presentation',
        metric: isRtl ? `${counts.slidesCount} شريحة` : `${counts.slidesCount} slides`,
        preview:
          project.presentation?.slides?.[0]?.subtitle ||
          baseSummary.slice(0, 120) ||
          '',
      });
    }

    if (counts.hasCompetition) {
      byId.get('competition')!.items.push({
        project,
        targetTab: 'competition',
        metric: isRtl
          ? counts.competitionCount > 0
            ? `${counts.competitionCount} سؤال`
            : 'مسابقة جاهزة'
          : counts.competitionCount > 0
          ? `${counts.competitionCount} items`
          : 'Ready',
        preview:
          project.electronicCompetition?.subtitle ||
          baseSummary.slice(0, 120) ||
          '',
      });
    }

    if (counts.questionsCount > 0) {
      byId.get('questions')!.items.push({
        project,
        targetTab: 'questions',
        metric: isRtl ? `${counts.questionsCount} سؤال` : `${counts.questionsCount} Qs`,
        preview:
          project.questionBank?.[0]?.question ||
          baseSummary.slice(0, 120) ||
          '',
      });
    }

    if (counts.hasGame) {
      byId.get('game')!.items.push({
        project,
        targetTab: 'game',
        metric: isRtl ? 'لعبة تفاعلية' : 'Playable game',
        preview:
          project.educationalGame?.subtitle ||
          baseSummary.slice(0, 120) ||
          '',
      });
    }

    if (counts.hasInteractive) {
      byId.get('interactive')!.items.push({
        project,
        targetTab: 'interactive',
        metric: isRtl
          ? counts.stagesCount > 0
            ? `${counts.stagesCount} محطات`
            : 'درس تفاعلي'
          : counts.stagesCount > 0
          ? `${counts.stagesCount} stages`
          : 'Interactive',
        preview:
          project.interactiveLesson?.openingScreen?.subtitle ||
          baseSummary.slice(0, 120) ||
          '',
      });
    }

    if (counts.hasMindmap) {
      byId.get('mindmap')!.items.push({
        project,
        targetTab: 'mindmap',
        metric: isRtl
          ? counts.conceptsCount > 0
            ? `${counts.conceptsCount} مفاهيم`
            : 'خريطة وبطاقات'
          : counts.conceptsCount > 0
          ? `${counts.conceptsCount} concepts`
          : 'Mind map',
        preview:
          project.interactiveLesson?.conceptMap?.centerNode ||
          baseSummary.slice(0, 120) ||
          '',
      });
    }

    if (counts.hasReel) {
      byId.get('reel')!.items.push({
        project,
        targetTab: 'reel',
        metric: isRtl
          ? counts.reelScenesCount > 0
            ? `${counts.reelScenesCount} مشاهد`
            : 'ريلز جاهز'
          : counts.reelScenesCount > 0
          ? `${counts.reelScenesCount} scenes`
          : 'Reel ready',
        preview:
          project.educationalReel?.title ||
          project.educationalReel?.scenes?.[0]?.headline ||
          baseSummary.slice(0, 120) ||
          '',
      });
    }
  }

  return groups;
}
