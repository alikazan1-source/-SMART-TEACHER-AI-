import {
  ALL_LESSON_OUTPUTS,
  type AppLanguage,
  type LessonProject,
  type RequestedLessonOutput,
} from '../types/lesson';
import type { WorkspaceTab } from '../components/ProjectWorkspace';
import { computeProjectModuleReadiness } from '../services/moduleReadiness';

export interface LessonOutputOptionMeta {
  id: RequestedLessonOutput;
  titleAr: string;
  titleEn: string;
  shortAr: string;
  shortEn: string;
  descAr: string;
  descEn: string;
  targetTab: WorkspaceTab;
}

export const LESSON_OUTPUT_OPTIONS: LessonOutputOptionMeta[] = [
  {
    id: 'plan',
    titleAr: 'خطة الدرس المعتمدة',
    titleEn: 'Official Lesson Plan',
    shortAr: 'خطة الدرس',
    shortEn: 'Lesson Plan',
    descAr: 'نموذج التحضير الرسمي (Word وPDF) وتوزيع الزمن والأهداف',
    descEn: 'Official prep sheet (Word & PDF), timing & objectives',
    targetTab: 'plan',
  },
  {
    id: 'presentation',
    titleAr: 'عرض تقديمي PowerPoint',
    titleEn: 'PowerPoint Presentation',
    shortAr: 'عرض تقديمي',
    shortEn: 'Presentation',
    descAr: 'شرائح منسّقة وجاهزة للعرض الصفي والتصدير بصيغة PPTX',
    descEn: 'Branded classroom slides ready to edit and export to PPTX',
    targetTab: 'presentation',
  },
  {
    id: 'questions',
    titleAr: 'اختبار أسئلة ومسابقة',
    titleEn: 'Quiz, Exam & Competition',
    shortAr: 'اختبار ومسابقة',
    shortEn: 'Quiz & Competition',
    descAr: 'بنك أسئلة مصنّف حسب بلوم + مسابقة إلكترونية + درس تفاعلي',
    descEn: 'Bloom question bank + interactive competition + lesson activities',
    targetTab: 'competition',
  },
  {
    id: 'game',
    titleAr: 'لعبة تعليمية تفاعلية',
    titleEn: 'Educational Game',
    shortAr: 'لعبة تعليمية',
    shortEn: 'Educational Game',
    descAr: 'لعبة صفية تفاعلية (من سيربح المليون / تحدي مفاهيم) للطلاب',
    descEn: 'Interactive classroom game derived directly from the lesson',
    targetTab: 'game',
  },
];

export function isAllOutputsSelected(outputs: RequestedLessonOutput[]): boolean {
  return ALL_LESSON_OUTPUTS.every((id) => outputs.includes(id));
}

/**
 * Intuitive toggle rules:
 * - Clicking 'all' selects all 4 outputs.
 * - If all 4 are currently selected and the teacher clicks a single output card,
 *   immediately focus ONLY that single deliverable (1-click "Presentation Only", "Plan Only", etc.).
 * - Otherwise toggle the clicked deliverable in/out while always keeping at least 1 selected.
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
    const only = outputs[0];
    if (only === 'plan') return 'plan';
    if (only === 'presentation') return 'presentation';
    if (only === 'questions') return 'competition';
    if (only === 'game') return 'game';
  }
  return 'hub';
}

export function formatRequestedOutputsSummary(
  outputs: RequestedLessonOutput[],
  lang: AppLanguage
): string {
  const isRtl = lang === 'ar';
  if (isAllOutputsSelected(outputs)) {
    return isRtl
      ? 'الحزمة الكاملة (خطة الدرس + عرض PowerPoint + اختبار ومسابقة + لعبة تعليمية)'
      : 'Full Package (Lesson Plan + PowerPoint + Quiz & Competition + Educational Game)';
  }
  const labels = LESSON_OUTPUT_OPTIONS.filter((opt) => outputs.includes(opt.id)).map((opt) =>
    isRtl ? opt.shortAr : opt.shortEn
  );
  return labels.join(' + ');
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

export interface ExecutedCategoryEntry {
  project: LessonProject;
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
  createPresetOutputs?: RequestedLessonOutput[];
  items: ExecutedCategoryEntry[];
}

export function categorizeExecutedProjects(
  projects: LessonProject[],
  lang: AppLanguage
): ExecutedCategoryGroup[] {
  const activeProjects = projects.filter((p) => p.status !== 'archived');

  const groups: ExecutedCategoryGroup[] = [
    {
      id: 'plan',
      numberLabel: '01',
      titleAr: 'خطط الدروس المعتمدة',
      titleEn: 'Official Lesson Plans',
      subtitleAr: 'نماذج التحضير الرسمية القابلة للتعديل والتصدير إلى Word وPDF',
      subtitleEn: 'Approved preparation sheets ready for Word & PDF export',
      openTab: 'plan',
      createPresetOutputs: ['plan'],
      items: [],
    },
    {
      id: 'presentation',
      numberLabel: '02',
      titleAr: 'العروض التقديمية (PowerPoint)',
      titleEn: 'Presentations (PowerPoint)',
      subtitleAr: 'عروض شرائح تعليمية منسّقة للعرض الصفي والتنزيل بصيغة PPTX',
      subtitleEn: 'Branded slide decks ready for classroom presentation and PPTX download',
      openTab: 'presentation',
      createPresetOutputs: ['presentation'],
      items: [],
    },
    {
      id: 'competition',
      numberLabel: '03',
      titleAr: 'المسابقات الإلكترونية والتقويم التكويني',
      titleEn: 'Electronic Competitions & Quizzes',
      subtitleAr: 'مسابقات صفية بمؤقت، أسئلة مصنّفة وباريم تصحيح رسمي PDF وWord',
      subtitleEn: 'Timed classroom competitions with official PDF & Word marking schemes',
      openTab: 'competition',
      createPresetOutputs: ['questions'],
      items: [],
    },
    {
      id: 'questions',
      numberLabel: '04',
      titleAr: 'اختبارات وبنوك الأسئلة',
      titleEn: 'Question Banks & Exams',
      subtitleAr: 'أسئلة مصنّفة وفق تصنيف بلوم ومستويات الصعوبة مع منشئ الاختبارات',
      subtitleEn: 'Bloom-aligned questions with difficulty levels and exam builder',
      openTab: 'questions',
      createPresetOutputs: ['questions'],
      items: [],
    },
    {
      id: 'game',
      numberLabel: '05',
      titleAr: 'الألعاب التعليمية التفاعلية',
      titleEn: 'Interactive Educational Games',
      subtitleAr: 'ألعاب صفية ممتعة (من سيربح المليون، مطابقة، فرز، خريطة كنز)',
      subtitleEn: 'Classroom games (Mini Millionaire, Memory Match, Concept Sort, Treasure Path)',
      openTab: 'game',
      createPresetOutputs: ['game'],
      items: [],
    },
    {
      id: 'interactive',
      numberLabel: '06',
      titleAr: 'الدروس التفاعلية',
      titleEn: 'Interactive Lessons',
      subtitleAr: 'محطات شرح تفاعلية، بطاقات اكتشاف، وأنشطة صفية للطلاب',
      subtitleEn: 'Interactive teaching stages, reveal cards, and student activities',
      openTab: 'interactive',
      createPresetOutputs: ['questions'],
      items: [],
    },
    {
      id: 'mindmap',
      numberLabel: '07',
      titleAr: 'الخرائط الذهنية وبطاقات المراجعة',
      titleEn: 'Mind Maps & Flashcards',
      subtitleAr: 'خرائط مفاهيم بصرية وبطاقات استذكار تفاعلية للسبورة والطباعة',
      subtitleEn: 'Visual concept maps and interactive study flashcards',
      openTab: 'mindmap',
      createPresetOutputs: ['plan', 'questions'],
      items: [],
    },
    {
      id: 'reel',
      numberLabel: '08',
      titleAr: 'فيديوهات الريلز التربوية',
      titleEn: 'Educational Reels',
      subtitleAr: 'ملخصات فيديو عمودية (9:16) بصوت عربي ومشاهد بصرية سريعة',
      subtitleEn: 'Vertical 9:16 educational reels with narration and visual scenes',
      openTab: 'reel',
      createPresetOutputs: ['plan'],
      items: [],
    },
  ];

  const groupMap = new Map<ExecutedCategoryId, ExecutedCategoryGroup>(
    groups.map((g) => [g.id, g])
  );

  for (const project of activeProjects) {
    const readiness = computeProjectModuleReadiness(project, lang);
    for (const mod of readiness.modules) {
      if (!mod.ready) continue;
      const targetGroup = groupMap.get(mod.id as ExecutedCategoryId);
      if (!targetGroup) continue;
      targetGroup.items.push({
        project,
        metric: mod.metric,
        preview: mod.previewSnippets[0] || '',
      });
    }
  }

  return groups;
}
