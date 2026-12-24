import type { LessonProject } from '../types/lesson';

export type ObjectiveDomainKey = 'cognitive' | 'skill' | 'affective' | 'general';
export type DifficultyLevelKey = 'easy' | 'medium' | 'hard';
export type BloomTierKey =
  | 'remember'
  | 'understand'
  | 'apply'
  | 'analyze'
  | 'evaluate'
  | 'create';

export interface DomainBreakdownItem {
  key: ObjectiveDomainKey;
  count: number;
  percentage: number;
}

export interface DifficultyBreakdownItem {
  key: DifficultyLevelKey;
  count: number;
  percentage: number;
}

export interface BloomBreakdownItem {
  key: BloomTierKey;
  count: number;
  percentage: number;
}

export interface QuestionTypeBreakdownItem {
  type: 'mcq' | 'true_false' | 'fill_blank' | 'short_answer' | 'competition';
  count: number;
  percentage: number;
}

export interface ConceptTagStat {
  normalizedKey: string;
  label: string;
  count: number;
  lessonCount: number;
  percentage: number;
  sampleDefinition?: string;
  lessons: { id: string; title: string; subject: string }[];
}

export interface LessonAnalyticsRow {
  id: string;
  title: string;
  subject: string;
  grade?: string;
  objectivesCount: number;
  cognitiveCount: number;
  skillCount: number;
  affectiveCount: number;
  questionsCount: number;
  easyCount: number;
  mediumCount: number;
  hardCount: number;
  conceptsCount: number;
}

export interface ExecutedLessonsAnalyticsSummary {
  totalLessons: number;
  hydratedLessons: number;
  subjects: string[];

  totalObjectives: number;
  avgObjectivesPerLesson: number;
  lessonsWithObjectives: number;
  objectiveDomains: DomainBreakdownItem[];

  totalQuestions: number;
  avgQuestionsPerLesson: number;
  lessonsWithQuestions: number;
  difficultyDistribution: DifficultyBreakdownItem[];
  questionTypes: QuestionTypeBreakdownItem[];

  bloomDistribution: BloomBreakdownItem[];
  totalBloomTagged: number;
  bloomDifficultyMatrix: Record<BloomTierKey, Record<DifficultyLevelKey, number>>;

  totalConceptMentions: number;
  uniqueConceptCount: number;
  lessonsWithConcepts: number;
  conceptTags: ConceptTagStat[];

  perLessonRows: LessonAnalyticsRow[];
}

function normalizeTagText(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // strip Arabic diacritics
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeBloomLevel(raw?: string | null): BloomTierKey | null {
  if (!raw) return null;
  const s = normalizeTagText(String(raw));
  if (!s) return null;
  if (s.includes('remember') || s.includes('تذكر') || s.includes('حفظ') || s.includes('معرف')) {
    return 'remember';
  }
  if (s.includes('understand') || s.includes('فهم') || s.includes('استيعاب') || s.includes('شرح') || s.includes('تفسير')) {
    return 'understand';
  }
  if (s.includes('apply') || s.includes('تطبيق') || s.includes('استخدام')) {
    return 'apply';
  }
  if (s.includes('analy') || s.includes('تحليل') || s.includes('مقارن') || s.includes('استنتاج')) {
    return 'analyze';
  }
  if (s.includes('evaluat') || s.includes('تقويم') || s.includes('تقييم') || s.includes('نقد') || s.includes('حكم')) {
    return 'evaluate';
  }
  if (s.includes('creat') || s.includes('ابداع') || s.includes('ابتكار') || s.includes('تركيب') || s.includes('تصميم')) {
    return 'create';
  }
  return null;
}

function normalizeDifficulty(raw?: string | null): DifficultyLevelKey {
  const s = (raw || '').trim().toLowerCase();
  if (s === 'easy' || s === 'سهل' || s === 'بسيط') return 'easy';
  if (s === 'hard' || s === 'صعب' || s === 'متقدم' || s === 'تحدي') return 'hard';
  return 'medium';
}

function pct(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 100);
}

export function isLessonSummaryOnly(project: LessonProject): boolean {
  const hasRichData = Boolean(
    project.lessonPlan ||
      project.analysis ||
      (project.questionBank && project.questionBank.length > 0) ||
      project.electronicCompetition ||
      project.interactiveLesson
  );
  return !hasRichData && Boolean(project.isLightweightIndex || project.indexSummary);
}

export function computeExecutedLessonsAnalytics(
  projects: LessonProject[],
  subjectFilter = 'all'
): ExecutedLessonsAnalyticsSummary {
  // Deduplicate by project ID
  const dedupedMap = new Map<string, LessonProject>();
  for (const p of projects) {
    if (p && p.id && !dedupedMap.has(p.id)) {
      dedupedMap.set(p.id, p);
    }
  }
  const allProjects = Array.from(dedupedMap.values());

  const subjectSet = new Set<string>();
  for (const p of allProjects) {
    const s = (p.subject || '').trim();
    if (s) subjectSet.add(s);
  }
  const subjects = Array.from(subjectSet).sort((a, b) => a.localeCompare(b));

  const scopedProjects =
    subjectFilter === 'all'
      ? allProjects
      : allProjects.filter((p) => (p.subject || '').trim() === subjectFilter);

  const domainCounts: Record<ObjectiveDomainKey, number> = {
    cognitive: 0,
    skill: 0,
    affective: 0,
    general: 0,
  };

  const difficultyCounts: Record<DifficultyLevelKey, number> = {
    easy: 0,
    medium: 0,
    hard: 0,
  };

  const qTypeCounts: Record<
    'mcq' | 'true_false' | 'fill_blank' | 'short_answer' | 'competition',
    number
  > = {
    mcq: 0,
    true_false: 0,
    fill_blank: 0,
    short_answer: 0,
    competition: 0,
  };

  const bloomCounts: Record<BloomTierKey, number> = {
    remember: 0,
    understand: 0,
    apply: 0,
    analyze: 0,
    evaluate: 0,
    create: 0,
  };

  const bloomDifficultyMatrix: Record<BloomTierKey, Record<DifficultyLevelKey, number>> = {
    remember: { easy: 0, medium: 0, hard: 0 },
    understand: { easy: 0, medium: 0, hard: 0 },
    apply: { easy: 0, medium: 0, hard: 0 },
    analyze: { easy: 0, medium: 0, hard: 0 },
    evaluate: { easy: 0, medium: 0, hard: 0 },
    create: { easy: 0, medium: 0, hard: 0 },
  };

  const conceptAccumulator = new Map<
    string,
    {
      label: string;
      count: number;
      sampleDefinition?: string;
      lessonMap: Map<string, { id: string; title: string; subject: string }>;
    }
  >();

  let hydratedLessons = 0;
  let lessonsWithObjectives = 0;
  let lessonsWithQuestions = 0;
  let lessonsWithConcepts = 0;
  let totalConceptMentions = 0;

  const perLessonRows: LessonAnalyticsRow[] = [];

  for (const proj of scopedProjects) {
    if (!isLessonSummaryOnly(proj)) {
      hydratedLessons += 1;
    }

    // 1. Learning Objectives
    let projObjCount = 0;
    let projCog = 0;
    let projSkill = 0;
    let projAff = 0;

    const planObjectives = proj.lessonPlan?.objectives || [];
    if (planObjectives.length > 0) {
      for (const obj of planObjectives) {
        if (!obj?.text?.trim()) continue;
        projObjCount += 1;
        if (obj.domain === 'cognitive') {
          domainCounts.cognitive += 1;
          projCog += 1;
        } else if (obj.domain === 'skill') {
          domainCounts.skill += 1;
          projSkill += 1;
        } else if (obj.domain === 'affective') {
          domainCounts.affective += 1;
          projAff += 1;
        } else {
          domainCounts.general += 1;
        }
      }
    } else {
      const extracted = proj.analysis?.extractedObjectives || [];
      const suggested = proj.analysis?.suggestedObjectives || [];
      const fallbackCount =
        extracted.length > 0
          ? extracted.length
          : suggested.filter((s) => Boolean(s?.trim())).length;
      if (fallbackCount > 0) {
        projObjCount += fallbackCount;
        domainCounts.general += fallbackCount;
      }
    }

    // Bloom levels from official prep rows
    for (const row of proj.lessonPlan?.officialPrepForm?.rows || []) {
      const bloom = normalizeBloomLevel(row.bloomLevel);
      if (bloom) {
        bloomCounts[bloom] += 1;
      }
    }

    if (projObjCount > 0) lessonsWithObjectives += 1;

    // 2. Question Difficulty Levels & Types
    let projQCount = 0;
    let projEasy = 0;
    let projMed = 0;
    let projHard = 0;

    for (const q of proj.questionBank || []) {
      if (!q?.question?.trim()) continue;
      projQCount += 1;
      const diff = normalizeDifficulty(q.difficulty);
      difficultyCounts[diff] += 1;
      if (diff === 'easy') projEasy += 1;
      else if (diff === 'hard') projHard += 1;
      else projMed += 1;

      if (q.type === 'mcq' || q.type === 'true_false' || q.type === 'fill_blank' || q.type === 'short_answer') {
        qTypeCounts[q.type] += 1;
      } else {
        qTypeCounts.mcq += 1;
      }

      const bloom = normalizeBloomLevel(q.bloomLevel);
      if (bloom) {
        bloomCounts[bloom] += 1;
        bloomDifficultyMatrix[bloom][diff] += 1;
      }
    }

    for (const cq of proj.electronicCompetition?.questions || []) {
      if (!cq?.prompt?.trim()) continue;
      projQCount += 1;
      const diff = normalizeDifficulty(cq.difficulty);
      difficultyCounts[diff] += 1;
      if (diff === 'easy') projEasy += 1;
      else if (diff === 'hard') projHard += 1;
      else projMed += 1;

      qTypeCounts.competition += 1;

      const bloom = normalizeBloomLevel(cq.bloomLevel);
      if (bloom) {
        bloomCounts[bloom] += 1;
        bloomDifficultyMatrix[bloom][diff] += 1;
      }
    }

    if (projQCount === 0 && (proj.indexSummary?.questionsCount || 0) > 0) {
      // Unhydrated lightweight index fallback until full doc hydrates
      const fallbackQ = proj.indexSummary?.questionsCount || 0;
      projQCount += fallbackQ;
      projMed += fallbackQ;
      difficultyCounts.medium += fallbackQ;
      qTypeCounts.mcq += fallbackQ;
    }

    if (projQCount > 0) lessonsWithQuestions += 1;

    // 3. Concept Tags
    const lessonConceptsSeen = new Set<string>();
    const addConcept = (rawLabel?: string, definition?: string) => {
      const cleaned = (rawLabel || '').trim();
      if (cleaned.length < 2 || cleaned.length > 64) return;
      const key = normalizeTagText(cleaned);
      if (!key || key.length < 2) return;

      totalConceptMentions += 1;
      lessonConceptsSeen.add(key);

      const existing = conceptAccumulator.get(key);
      if (existing) {
        existing.count += 1;
        if (!existing.sampleDefinition && definition?.trim()) {
          existing.sampleDefinition = definition.trim();
        }
        existing.lessonMap.set(proj.id, {
          id: proj.id,
          title: proj.title,
          subject: proj.subject,
        });
      } else {
        const lessonMap = new Map<string, { id: string; title: string; subject: string }>();
        lessonMap.set(proj.id, {
          id: proj.id,
          title: proj.title,
          subject: proj.subject,
        });
        conceptAccumulator.set(key, {
          label: cleaned,
          count: 1,
          sampleDefinition: definition?.trim() || undefined,
          lessonMap,
        });
      }
    };

    for (const c of proj.analysis?.concepts || []) {
      addConcept(c?.term, c?.definition);
    }

    const conceptMap = proj.interactiveLesson?.conceptMap;
    if (conceptMap) {
      if (conceptMap.centerNode && !lessonConceptsSeen.has(normalizeTagText(conceptMap.centerNode))) {
        addConcept(conceptMap.centerNode);
      }
      for (const branch of conceptMap.branches || []) {
        if (branch?.title && !lessonConceptsSeen.has(normalizeTagText(branch.title))) {
          addConcept(branch.title);
        }
      }
    }

    if (lessonConceptsSeen.size > 0) {
      lessonsWithConcepts += 1;
    }

    perLessonRows.push({
      id: proj.id,
      title: proj.title,
      subject: proj.subject || '',
      grade: proj.grade || proj.stage,
      objectivesCount: projObjCount,
      cognitiveCount: projCog,
      skillCount: projSkill,
      affectiveCount: projAff,
      questionsCount: projQCount,
      easyCount: projEasy,
      mediumCount: projMed,
      hardCount: projHard,
      conceptsCount: lessonConceptsSeen.size || proj.indexSummary?.conceptsCount || 0,
    });
  }

  const totalObjectives =
    domainCounts.cognitive +
    domainCounts.skill +
    domainCounts.affective +
    domainCounts.general;

  const totalQuestions =
    difficultyCounts.easy + difficultyCounts.medium + difficultyCounts.hard;

  const totalBloomTagged =
    bloomCounts.remember +
    bloomCounts.understand +
    bloomCounts.apply +
    bloomCounts.analyze +
    bloomCounts.evaluate +
    bloomCounts.create;

  const objectiveDomains: DomainBreakdownItem[] = (
    ['cognitive', 'skill', 'affective', 'general'] as ObjectiveDomainKey[]
  )
    .filter((k) => k !== 'general' || domainCounts.general > 0)
    .map((key) => ({
      key,
      count: domainCounts[key],
      percentage: pct(domainCounts[key], totalObjectives),
    }));

  const difficultyDistribution: DifficultyBreakdownItem[] = (
    ['easy', 'medium', 'hard'] as DifficultyLevelKey[]
  ).map((key) => ({
    key,
    count: difficultyCounts[key],
    percentage: pct(difficultyCounts[key], totalQuestions),
  }));

  const questionTypes: QuestionTypeBreakdownItem[] = (
    ['mcq', 'true_false', 'fill_blank', 'short_answer', 'competition'] as const
  )
    .filter((t) => qTypeCounts[t] > 0)
    .map((type) => ({
      type,
      count: qTypeCounts[type],
      percentage: pct(qTypeCounts[type], totalQuestions),
    }));

  const bloomDistribution: BloomBreakdownItem[] = (
    ['remember', 'understand', 'apply', 'analyze', 'evaluate', 'create'] as BloomTierKey[]
  ).map((key) => ({
    key,
    count: bloomCounts[key],
    percentage: pct(bloomCounts[key], totalBloomTagged),
  }));

  const conceptTags: ConceptTagStat[] = Array.from(conceptAccumulator.entries())
    .map(([normalizedKey, entry]) => ({
      normalizedKey,
      label: entry.label,
      count: entry.count,
      lessonCount: entry.lessonMap.size,
      percentage: pct(entry.count, totalConceptMentions),
      sampleDefinition: entry.sampleDefinition,
      lessons: Array.from(entry.lessonMap.values()),
    }))
    .sort((a, b) => b.count - a.count || b.lessonCount - a.lessonCount || a.label.localeCompare(b.label));

  const totalLessons = scopedProjects.length;

  return {
    totalLessons,
    hydratedLessons,
    subjects,
    totalObjectives,
    avgObjectivesPerLesson:
      totalLessons > 0 ? Math.round((totalObjectives / totalLessons) * 10) / 10 : 0,
    lessonsWithObjectives,
    objectiveDomains,
    totalQuestions,
    avgQuestionsPerLesson:
      totalLessons > 0 ? Math.round((totalQuestions / totalLessons) * 10) / 10 : 0,
    lessonsWithQuestions,
    difficultyDistribution,
    questionTypes,
    bloomDistribution,
    totalBloomTagged,
    bloomDifficultyMatrix,
    totalConceptMentions,
    uniqueConceptCount: conceptTags.length,
    lessonsWithConcepts,
    conceptTags,
    perLessonRows: perLessonRows.sort(
      (a, b) =>
        b.objectivesCount + b.questionsCount + b.conceptsCount -
        (a.objectivesCount + a.questionsCount + a.conceptsCount)
    ),
  };
}
