import type {
  AppLanguage,
  AssessmentPurpose,
  CompetitionBloomLevel,
  CompetitionFormat,
  CompetitionQuestion,
  CompetitionQuestionType,
  ElectronicCompetition,
  LessonProject,
} from '../types/lesson';
import { normalizeBloomLevel } from './questionBankExporter';
import {
  BLOOM_RECOMMENDED_SECONDS,
  normalizeCompetitionBloomLevels,
  sanitizeCompetitionForStandards,
} from './competitionStandards';

export interface CompetitionFormatMeta {
  id: CompetitionFormat;
  nameAr: string;
  nameEn: string;
  descAr: string;
  descEn: string;
  pedagogyAr: string;
  pedagogyEn: string;
}

export const COMPETITION_FORMATS: CompetitionFormatMeta[] = [
  {
    id: 'quiz_arena',
    nameAr: 'حلبة المعرفة السريعة',
    nameEn: 'Fast-Paced Quiz Arena',
    descAr: 'جولات تفاعلية مؤقّتة مع نقاط السرعة ومضاعفة السلاسل المتتالية والتغذية الراجعة الفورية.',
    descEn: 'Timed interactive rounds with speed bonuses, answer streaks, and instant formative feedback.',
    pedagogyAr: 'تقويم تكويني سريع وإثارة دافعية الصف',
    pedagogyEn: 'Rapid formative check & high engagement',
  },
  {
    id: 'jeopardy_grid',
    nameAr: 'لوحة التحدي المتدرّج (Jeopardy)',
    nameEn: 'Tiered Challenge Board',
    descAr: 'شبكة محاور ودرجات (100 إلى 400) متدرّجة وفق عمق بلوم تمنح الفرق حرية اختيار التحدي.',
    descEn: 'Category-by-points grid (100–400) mapped to Bloom depth for strategic team selection.',
    pedagogyAr: 'التمايز والتفكير الاستراتيجي وتغطية المحاور',
    pedagogyEn: 'Differentiation & strategic topic coverage',
  },
  {
    id: 'million_ladder',
    nameAr: 'سلّم التميّز المعرفي',
    nameEn: 'Knowledge Escalation Ladder',
    descAr: 'أسئلة تصاعدية من التذكّر إلى التحليل والتقويم مع 3 وسائل مساعدة تربوية ذكية.',
    descEn: 'Progressive Bloom difficulty ladder with 3 built-in educational lifelines.',
    pedagogyAr: 'السقالات التعليمية والتدرّج المعرفي',
    pedagogyEn: 'Scaffolded cognitive progression',
  },
  {
    id: 'team_relay',
    nameAr: 'سباق الفرق التعاوني',
    nameEn: 'Cooperative Team Relay',
    descAr: 'تنافس تعاوني بين فريقين إلى 4 فرق بأدوار متبادلة وتقييم متوازن للمهارات العليا.',
    descEn: 'Turn-based cooperative challenge for 2–4 teams emphasizing group reasoning.',
    pedagogyAr: 'التعلّم التعاوني وبناء الحجة الجماعية',
    pedagogyEn: 'Collaborative learning & group debate',
  },
];

export interface CompetitionQuestionTypeMeta {
  id: CompetitionQuestionType;
  labelAr: string;
  labelEn: string;
  shortDescAr: string;
  shortDescEn: string;
}

export const COMPETITION_QUESTION_TYPES: CompetitionQuestionTypeMeta[] = [
  {
    id: 'single_choice',
    labelAr: 'اختيار من متعدد',
    labelEn: 'Single Choice',
    shortDescAr: '4 بدائل محكمة مع مشتتات ذكية',
    shortDescEn: '4 options with plausible distractors',
  },
  {
    id: 'multi_select',
    labelAr: 'اختيار متعدد الإجابات',
    labelEn: 'Multi-Select',
    shortDescAr: 'تحديد جميع الإجابات الصحيحة (تقييم الكفايات)',
    shortDescEn: 'Check all that apply (competency assessment)',
  },
  {
    id: 'true_false_justify',
    labelAr: 'صواب أم خطأ مع التعليل',
    labelEn: 'True/False + Justify',
    shortDescAr: 'قياس الدقة المفاهيمية وتصحيح الأخطاء الشائعة',
    shortDescEn: 'Checks conceptual accuracy with explanation',
  },
  {
    id: 'case_scenario',
    labelAr: 'موقف حياتي / تحليل حالة',
    labelEn: 'Real-Life Scenario',
    shortDescAr: 'تقييم أصيل للتطبيق واتخاذ القرار',
    shortDescEn: 'Authentic application & decision-making',
  },
  {
    id: 'sequencing',
    labelAr: 'الترتيب المنطقي والتسلسل',
    labelEn: 'Logical Sequencing',
    shortDescAr: 'ترتيب الخطوات أو الأحداث وفق تسلسلها الصحيح',
    shortDescEn: 'Order steps or events chronologically',
  },
  {
    id: 'matching',
    labelAr: 'المزاوجة والربط المفاهيمي',
    labelEn: 'Concept Matching',
    shortDescAr: 'ربط المصطلحات أو النصوص بدلالاتها وأثرها',
    shortDescEn: 'Connect concepts with meanings or outcomes',
  },
  {
    id: 'categorization',
    labelAr: 'التصنيف المفاهيمي',
    labelEn: 'Categorization',
    shortDescAr: 'فرز العناصر والأمثلة ضمن فئات محددة',
    shortDescEn: 'Sort items into conceptual buckets',
  },
];

export const ASSESSMENT_PURPOSES: {
  id: AssessmentPurpose | 'balanced';
  labelAr: string;
  labelEn: string;
}[] = [
  { id: 'balanced', labelAr: 'تقييم شامل متوازن', labelEn: 'Balanced Assessment' },
  { id: 'diagnostic', labelAr: 'تقويم تشخيصي (قبلي)', labelEn: 'Diagnostic (Pre-Check)' },
  { id: 'formative', labelAr: 'تقويم تكويني (بنائي)', labelEn: 'Formative (Ongoing)' },
  { id: 'summative', labelAr: 'تقويم ختامي (تحصيلي)', labelEn: 'Summative (Mastery)' },
  { id: 'enrichment', labelAr: 'تحدٍ إثرائي للمتفوقين', labelEn: 'Enrichment Challenge' },
];

export const COMPETITION_BLOOM_LABELS: Record<
  CompetitionBloomLevel,
  { ar: string; en: string; color: string }
> = {
  remember: { ar: 'التذكّر', en: 'Remember', color: '#475569' },
  understand: { ar: 'الفهم', en: 'Understand', color: '#0369A1' },
  apply: { ar: 'التطبيق', en: 'Apply', color: '#0F766E' },
  analyze: { ar: 'التحليل', en: 'Analyze', color: '#A58032' },
  evaluate: { ar: 'التقويم', en: 'Evaluate', color: '#9A3412' },
  create: { ar: 'الإبداع', en: 'Create', color: '#6D28D9' },
};

export const DEFAULT_TEAM_COLORS = ['#0B1F3A', '#A58032', '#0F766E', '#6D28D9'];

export function getQuestionTypeLabel(type: CompetitionQuestionType, lang: AppLanguage): string {
  const found = COMPETITION_QUESTION_TYPES.find((t) => t.id === type);
  if (!found) return type;
  return lang === 'ar' ? found.labelAr : found.labelEn;
}

export function getPurposeLabel(purpose: AssessmentPurpose, lang: AppLanguage): string {
  const found = ASSESSMENT_PURPOSES.find((p) => p.id === purpose);
  if (!found) return purpose;
  return lang === 'ar' ? found.labelAr : found.labelEn;
}

export function extractLessonContextForCompetition(project: LessonProject): {
  lessonSummary: string;
  objectives: string[];
  keyConcepts: string[];
} {
  const parts: string[] = [];
  if (project.analysis?.summary) {
    parts.push(project.analysis.summary);
  }
  if (project.analysis?.mainIdeas?.length) {
    parts.push(
      project.analysis.mainIdeas.map((m) => `${m.title}: ${m.details}`).join('\n')
    );
  }
  if (project.lessonPlan?.contentStages?.length) {
    parts.push(
      project.lessonPlan.contentStages
        .map((s) => `${s.title}: ${s.summary} (${(s.keyPoints || []).join('، ')})`)
        .join('\n')
    );
  }
  if (project.lessonPlan?.officialPrepForm?.rows?.length) {
    parts.push(
      project.lessonPlan.officialPrepForm.rows
        .map((r) => `${r.objective} — ${r.examplesAndCitations || r.stepsAndActivities}`)
        .join('\n')
    );
  }
  if (project.lessonPlan?.realLifeApplications?.length) {
    parts.push(`تطبيقات حياتية: ${project.lessonPlan.realLifeApplications.join(' | ')}`);
  }

  const objectives = [
    ...(project.lessonPlan?.objectives?.map((o) => o.text) || []),
    ...(project.lessonPlan?.officialPrepForm?.rows?.map((r) => r.objective) || []),
    ...(project.analysis?.suggestedObjectives || []),
  ]
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 12);

  const keyConcepts = [
    ...(project.analysis?.concepts?.map((c) => `${c.term}: ${c.definition}`) || []),
    ...(project.interactiveLesson?.flashcards?.map((f) => `${f.front}: ${f.back}`) || []),
  ]
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 16);

  return {
    lessonSummary: parts.join('\n\n').slice(0, 7500) || project.title,
    objectives: Array.from(new Set(objectives)),
    keyConcepts: Array.from(new Set(keyConcepts)),
  };
}

export interface LocalCompetitionOptions {
  format: CompetitionFormat;
  playMode: 'teams' | 'individual';
  selectedTypes: CompetitionQuestionType[];
  bloomLevels?: CompetitionBloomLevel[];
  assessmentFocus: AssessmentPurpose | 'balanced';
  defaultTimePerQuestion: number;
  enableSpeedBonus: boolean;
  enableLifelines: boolean;
  teamNames: string[];
  lang: AppLanguage;
  questionCount?: number;
}

function safeText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value).trim();
  return '';
}

function truncateText(text: string, maxLen = 140): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trim()}…`;
}

/**
 * Deterministic instant competition builder that converts ALL available lesson content
 * (Question Bank, Interactive Lesson, Source Analysis, Lesson Plan, Official Prep Form, Slides)
 * into a rich modern multi-format competition. Works immediately offline and in Demo mode with zero API latency.
 */
export function buildLocalCompetitionFromProject(
  project: LessonProject,
  options: LocalCompetitionOptions
): ElectronicCompetition {
  const isRtl = options.lang === 'ar';
  const lessonTitle = safeText(project?.title) || (isRtl ? 'الدرس الحالي' : 'Current Lesson');
  const rawSelected = Array.isArray(options.selectedTypes) ? options.selectedTypes : [];
  const allowed = new Set<CompetitionQuestionType>(
    rawSelected.length > 0
      ? rawSelected
      : ['single_choice', 'true_false_justify', 'case_scenario', 'sequencing', 'matching']
  );

  const targetCount = Math.min(
    16,
    Math.max(4, Math.round(Number(options.questionCount) || 8))
  );

  const defaultCats = isRtl
    ? ['المفاهيم الأساسية', 'الفهم والتحليل', 'التطبيق الحياتي', 'التركيب والتميّز']
    : ['Core Concepts', 'Understanding', 'Real-Life Application', 'Synthesis & Mastery'];

  const stageNames = (project?.lessonPlan?.contentStages || [])
    .map((s) => safeText(s?.title))
    .filter(Boolean)
    .slice(0, 4);
  const categories = stageNames.length >= 2 ? stageNames : defaultCats;

  const pickCategory = (idx: number) => categories[idx % categories.length];
  const pickPurpose = (idx: number): AssessmentPurpose => {
    if (options.assessmentFocus && options.assessmentFocus !== 'balanced') {
      return options.assessmentFocus;
    }
    const cycle: AssessmentPurpose[] = ['diagnostic', 'formative', 'formative', 'summative', 'enrichment'];
    return cycle[idx % cycle.length];
  };

  const questions: CompetitionQuestion[] = [];
  const seenPrompts = new Set<string>();
  const defaultTime = Math.min(180, Math.max(10, Math.round(Number(options.defaultTimePerQuestion) || 30)));

  const pushUniqueQuestion = (q: CompetitionQuestion): boolean => {
    const key = safeText(q.prompt).toLowerCase();
    if (!key || seenPrompts.has(key)) return false;
    seenPrompts.add(key);
    questions.push(q);
    return true;
  };

  // Helper pool of clean short lesson answers/definitions for synthesizing plausible distractors
  const conceptItems = (project?.analysis?.concepts || [])
    .map((c) => ({ term: safeText(c?.term), definition: safeText(c?.definition), pageRef: safeText(c?.pageRef) || undefined }))
    .filter((c) => c.term && c.definition);

  const flashcardItems = (project?.interactiveLesson?.flashcards || [])
    .map((f) => ({ term: safeText(f?.front), definition: safeText(f?.back), pageRef: safeText(f?.pageRef) || undefined }))
    .filter((f) => f.term && f.definition);

  const mergedTermPairs = (() => {
    const map = new Map<string, { term: string; definition: string; pageRef?: string }>();
    [...conceptItems, ...flashcardItems].forEach((item) => {
      const k = item.term.toLowerCase();
      if (!map.has(k)) map.set(k, item);
    });
    return Array.from(map.values());
  })();

  const mainIdeaItems = (project?.analysis?.mainIdeas || [])
    .map((m) => ({ title: safeText(m?.title), details: safeText(m?.details), pageRef: safeText(m?.pageRef) || undefined }))
    .filter((m) => m.title);

  const distractorPool = Array.from(
    new Set(
      [
        ...mergedTermPairs.map((p) => truncateText(p.definition, 95)),
        ...mergedTermPairs.map((p) => truncateText(p.term, 80)),
        ...(project?.questionBank || []).map((q) => truncateText(safeText(q?.answer), 95)),
        ...mainIdeaItems.map((m) => truncateText(m.title, 85)),
      ].filter((s) => s.length >= 4)
    )
  );

  const buildChoiceOptions = (correctAnswer: string, preferredPool: string[] = []): { options: string[]; correctIndex: number } => {
    const cleanCorrect = truncateText(correctAnswer, 120);
    const distractors: string[] = [];
    const candidates = [...preferredPool, ...distractorPool];
    for (const cand of candidates) {
      const c = truncateText(cand, 120);
      if (
        c &&
        c.toLowerCase() !== cleanCorrect.toLowerCase() &&
        !distractors.some((d) => d.toLowerCase() === c.toLowerCase())
      ) {
        distractors.push(c);
      }
      if (distractors.length >= 3) break;
    }
    const fallbacks = isRtl
      ? [
          'مفهوم لا يرتبط بمحاور هذا الدرس',
          'عبارة تخلط بين السبب والنتيجة',
          'تفسير غير دقيق لما ورد في النص المعتمد',
        ]
      : [
          'Concept unrelated to this lesson scope',
          'Statement reversing cause and effect',
          'Inaccurate interpretation of the lesson text',
        ];
    for (const fb of fallbacks) {
      if (distractors.length >= 3) break;
      if (fb.toLowerCase() !== cleanCorrect.toLowerCase() && !distractors.includes(fb)) {
        distractors.push(fb);
      }
    }
    const insertAt = questions.length % 4;
    const opts = [...distractors.slice(0, 3)];
    opts.splice(Math.min(insertAt, opts.length), 0, cleanCorrect);
    return { options: opts, correctIndex: Math.min(insertAt, opts.length - 1) };
  };

  // 1. Pull MCQs from interactiveLesson & ALL questionBank items (mcq, true_false, short_answer, fill_blank, open)
  if (allowed.has('single_choice') || allowed.has('case_scenario')) {
    const mcqs = project?.interactiveLesson?.mcqQuestions || [];
    mcqs.forEach((m, idx) => {
      const qPrompt = safeText(m?.question);
      if (!qPrompt) return;
      const asScenario = allowed.has('case_scenario') && idx % 2 === 1;
      const type: CompetitionQuestionType = asScenario
        ? 'case_scenario'
        : allowed.has('single_choice')
        ? 'single_choice'
        : 'case_scenario';
      const cleanedOpts = Array.isArray(m?.options)
        ? m.options.map((o) => safeText(o)).filter(Boolean)
        : [];
      const opts = cleanedOpts.length >= 2 ? cleanedOpts : isRtl ? ['نعم', 'لا'] : ['Yes', 'No'];
      pushUniqueQuestion({
        id: `cq_mcq_${idx + 1}`,
        type,
        category: pickCategory(questions.length),
        bloomLevel: asScenario ? 'apply' : 'understand',
        assessmentPurpose: pickPurpose(questions.length),
        difficulty: asScenario ? 'medium' : 'easy',
        points: asScenario ? 200 : 100,
        timeLimitSeconds: defaultTime,
        scenarioContext: asScenario
          ? isRtl
            ? `في سياق تطبيق مفاهيم درس «${lessonTitle}» داخل موقف صفي أو حياتي واقعي:`
            : `In an authentic classroom or real-life scenario applying "${lessonTitle}":`
          : undefined,
        prompt: qPrompt,
        options: opts,
        correctIndex: Math.min(opts.length - 1, Math.max(0, Number(m?.correctIndex) || 0)),
        hint: isRtl
          ? 'تأمل الفكرة المحورية للدرس واستبعد البدائل غير الدقيقة أولًا.'
          : 'Recall the central concept of the lesson and eliminate partial distractors.',
        pedagogicalFeedback:
          safeText(m?.feedback) ||
          (isRtl ? 'إجابة موثّقة من محتوى الدرس المعتمد.' : 'Verified from the approved lesson content.'),
        pageRef: safeText(m?.pageRef) || undefined,
        origin: m?.origin || 'source',
      });
    });

    const bankItems = Array.isArray(project?.questionBank) ? project.questionBank : [];
    bankItems.forEach((q, idx) => {
      const qPrompt = safeText(q?.question);
      const qAnswer = safeText(q?.answer);
      if (!qPrompt) return;

      // Handle true_false in Question Bank
      if (q.type === 'true_false' && allowed.has('true_false_justify')) {
        const lowerAns = qAnswer.toLowerCase();
        const isFalseAns =
          lowerAns.includes('خطأ') ||
          lowerAns.includes('خاطئ') ||
          lowerAns === 'false' ||
          lowerAns === 'no' ||
          lowerAns === 'لا';
        pushUniqueQuestion({
          id: `cq_bank_tf_${idx + 1}`,
          type: 'true_false_justify',
          category: pickCategory(questions.length),
          bloomLevel: normalizeBloomLevel(q.bloomLevel),
          assessmentPurpose: pickPurpose(questions.length),
          difficulty: q.difficulty || 'easy',
          points: 100,
          timeLimitSeconds: Math.max(15, defaultTime - 5),
          prompt: qPrompt,
          isTrue: !isFalseAns,
          justification:
            safeText(q.explanation) ||
            qAnswer ||
            (isRtl ? 'إجابة مستندة إلى النص المعتمد في الدرس.' : 'Grounded in the approved lesson text.'),
          hint: isRtl
            ? 'تحقق من دقة كل عبارة وفق ما ورد في الدرس.'
            : 'Verify every part of the statement against the lesson text.',
          pedagogicalFeedback: safeText(q.explanation) || qAnswer,
          pageRef: safeText(q.pageRef) || undefined,
          origin: q.origin || 'source',
        });
        return;
      }

      const rawOpts = Array.isArray(q.options)
        ? q.options.map((o) => safeText(o)).filter(Boolean)
        : [];

      let opts: string[] = [];
      let correctIndex = 0;

      if (rawOpts.length >= 2) {
        opts = rawOpts.slice(0, 6);
        const foundIdx = qAnswer
          ? opts.findIndex(
              (o) =>
                o.toLowerCase() === qAnswer.toLowerCase() ||
                o.toLowerCase().includes(qAnswer.toLowerCase()) ||
                qAnswer.toLowerCase().includes(o.toLowerCase())
            )
          : 0;
        correctIndex = foundIdx >= 0 ? foundIdx : 0;
      } else if (qAnswer) {
        const synthesized = buildChoiceOptions(qAnswer);
        opts = synthesized.options;
        correctIndex = synthesized.correctIndex;
      } else {
        return;
      }

      const bloom = normalizeBloomLevel(q.bloomLevel);
      const isScenarioType =
        allowed.has('case_scenario') && (q.type === 'short_answer' || bloom === 'apply' || bloom === 'evaluate');
      pushUniqueQuestion({
        id: `cq_bank_${idx + 1}`,
        type: isScenarioType
          ? 'case_scenario'
          : allowed.has('single_choice')
          ? 'single_choice'
          : 'case_scenario',
        category: pickCategory(questions.length),
        bloomLevel: bloom,
        assessmentPurpose: pickPurpose(questions.length),
        difficulty: q.difficulty || 'medium',
        points: q.difficulty === 'hard' ? 300 : q.difficulty === 'medium' ? 200 : 100,
        timeLimitSeconds: defaultTime,
        scenarioContext: isScenarioType
          ? isRtl
            ? `تطبيق عملي مستوحى من أهداف درس «${lessonTitle}»:`
            : `Applied scenario drawn from "${lessonTitle}":`
          : undefined,
        prompt: qPrompt,
        options: opts,
        correctIndex,
        hint: isRtl
          ? 'اربط السؤال بالأهداف الرئيسية ومفاهيم الدرس.'
          : 'Connect the stem back to the key lesson objectives.',
        pedagogicalFeedback: safeText(q.explanation) || qAnswer || (isRtl ? 'إجابة معتمدة من بنك الأسئلة.' : 'Verified from Question Bank.'),
        pageRef: safeText(q.pageRef) || undefined,
        origin: q.origin || 'source',
      });
    });

    // Pull fillBlankQuestions & revealCards if available
    (project?.interactiveLesson?.fillBlankQuestions || []).forEach((fb, idx) => {
      const sentence = safeText(fb?.sentenceWithBlank);
      const ans = safeText(fb?.correctAnswer);
      if (!sentence || !ans) return;
      const built = buildChoiceOptions(ans);
      pushUniqueQuestion({
        id: `cq_fb_${idx + 1}`,
        type: allowed.has('single_choice') ? 'single_choice' : 'case_scenario',
        category: pickCategory(questions.length),
        bloomLevel: 'remember',
        assessmentPurpose: pickPurpose(questions.length),
        difficulty: 'easy',
        points: 100,
        timeLimitSeconds: defaultTime,
        prompt: isRtl ? `أكمل الفراغ بالكلمة الأدق: ${sentence}` : `Complete the blank accurately: ${sentence}`,
        options: built.options,
        correctIndex: built.correctIndex,
        hint: safeText(fb?.hint) || (isRtl ? 'استحضر المصطلح الدقيق من الدرس.' : 'Recall the exact lesson term.'),
        pedagogicalFeedback: isRtl ? `الإجابة الدقيقة هي: «${ans}».` : `The accurate answer is "${ans}".`,
        origin: fb?.origin || 'source',
      });
    });

    (project?.interactiveLesson?.revealCards || []).forEach((rc, idx) => {
      const promptText = safeText(rc?.prompt);
      const ans = safeText(rc?.answer);
      if (!promptText || !ans) return;
      const built = buildChoiceOptions(ans);
      pushUniqueQuestion({
        id: `cq_rc_${idx + 1}`,
        type: allowed.has('case_scenario') ? 'case_scenario' : 'single_choice',
        category: pickCategory(questions.length),
        bloomLevel: 'apply',
        assessmentPurpose: pickPurpose(questions.length),
        difficulty: 'medium',
        points: 200,
        timeLimitSeconds: defaultTime,
        scenarioContext: allowed.has('case_scenario')
          ? isRtl
            ? `موقف تحليلي من درس «${lessonTitle}»:`
            : `Analytical scenario from "${lessonTitle}":`
          : undefined,
        prompt: promptText,
        options: built.options,
        correctIndex: built.correctIndex,
        hint: isRtl ? 'تأمّل النتيجة المنطقية المرتبطة بمحتوى الدرس.' : 'Trace the logical outcome grounded in the lesson.',
        pedagogicalFeedback: ans,
        pageRef: safeText(rc?.pageRef) || undefined,
        origin: 'source',
      });
    });
  }

  // 2. Pull True / False + Justification
  if (allowed.has('true_false_justify')) {
    const tfs = project?.interactiveLesson?.trueFalseQuestions || [];
    tfs.forEach((tf, idx) => {
      const statement = safeText(tf?.statement);
      if (!statement) return;
      const expl = safeText(tf?.explanation) || (isRtl ? 'عبارة موثّقة من محتوى الدرس.' : 'Grounded in the lesson text.');
      pushUniqueQuestion({
        id: `cq_tf_${idx + 1}`,
        type: 'true_false_justify',
        category: pickCategory(questions.length),
        bloomLevel: 'understand',
        assessmentPurpose: pickPurpose(questions.length),
        difficulty: 'easy',
        points: 100,
        timeLimitSeconds: Math.max(15, defaultTime - 5),
        prompt: statement,
        isTrue: Boolean(tf?.isTrue),
        justification: expl,
        hint: isRtl
          ? 'دقّق في كل لفظ داخل العبارة للتحقق من صحتها التامة.'
          : 'Examine every clause carefully to verify complete accuracy.',
        pedagogicalFeedback: expl,
        pageRef: safeText(tf?.pageRef) || undefined,
        origin: tf?.origin || 'source',
      });
    });
  }

  // 3. Pull Sequencing from orderingActivity, contentStages, timeline, or presentation slides
  if (allowed.has('sequencing')) {
    const ord = project?.interactiveLesson?.orderingActivity;
    const ordSteps = Array.isArray(ord?.correctOrder)
      ? ord.correctOrder.map((s) => safeText(s)).filter(Boolean)
      : [];
    const stageSteps = (project?.lessonPlan?.contentStages || [])
      .map((s) => safeText(s?.title))
      .filter(Boolean)
      .slice(0, 4);
    const timelineSteps = (project?.lessonPlan?.timeline || [])
      .map((t) => safeText(t?.phase))
      .filter(Boolean)
      .slice(0, 4);
    const slideSteps = (project?.presentation?.slides || [])
      .filter((s) => s.layout !== 'cover')
      .map((s) => safeText(s?.title))
      .filter(Boolean)
      .slice(0, 4);

    if (ordSteps.length >= 3) {
      pushUniqueQuestion({
        id: 'cq_seq_1',
        type: 'sequencing',
        category: pickCategory(questions.length),
        bloomLevel: 'analyze',
        assessmentPurpose: pickPurpose(questions.length),
        difficulty: 'medium',
        points: 250,
        timeLimitSeconds: defaultTime + 15,
        prompt: safeText(ord?.prompt) || (isRtl ? `رتّب الخطوات التالية في درس «${lessonTitle}»:` : `Order these steps in "${lessonTitle}":`),
        sequenceItems: ordSteps,
        hint: isRtl
          ? 'ابدأ بتحديد الخطوة التأسيسية الأولى ثم تتبّع التسلسل المنطقي.'
          : 'Identify the foundational first step, then trace the logical progression.',
        pedagogicalFeedback: isRtl
          ? `الترتيب الصحيح يعكس البناء المنطقي لمحاور درس «${lessonTitle}».`
          : `This exact sequence reflects the logical structure of "${lessonTitle}".`,
        origin: ord?.origin || 'source',
      });
    } else {
      const bestSteps =
        stageSteps.length >= 3
          ? stageSteps
          : timelineSteps.length >= 3
          ? timelineSteps
          : slideSteps.length >= 3
          ? slideSteps
          : [];
      if (bestSteps.length >= 3) {
        pushUniqueQuestion({
          id: 'cq_seq_stages',
          type: 'sequencing',
          category: pickCategory(questions.length),
          bloomLevel: 'analyze',
          assessmentPurpose: pickPurpose(questions.length),
          difficulty: 'medium',
          points: 250,
          timeLimitSeconds: defaultTime + 15,
          prompt: isRtl
            ? `رتّب المحاور التالية وفق التسلسل المنطقي لعرض درس «${lessonTitle}»:`
            : `Order the following stages according to the logical flow of "${lessonTitle}":`,
          sequenceItems: bestSteps,
          hint: isRtl
            ? 'فكّر في التدرّج من التمهيد والمفهوم إلى التطبيق والنتائج.'
            : 'Think from foundational concept through application and conclusion.',
          pedagogicalFeedback: isRtl
            ? 'التسلسل المنطقي يساعد على ترسيخ الروابط بين أفكار الدرس.'
            : 'Logical sequencing strengthens conceptual connections across the lesson.',
          origin: 'source',
        });
      }
    }
  }

  // 4. Pull Concept Matching from dragMatchActivity, flashcards, or analysis.concepts
  if (allowed.has('matching')) {
    const dm = project?.interactiveLesson?.dragMatchActivity;
    const validDmPairs = Array.isArray(dm?.pairs)
      ? dm.pairs
          .map((p, i) => ({ id: safeText(p?.id) || `mp_${i}`, left: safeText(p?.left), right: safeText(p?.right) }))
          .filter((p) => p.left && p.right)
      : [];

    if (validDmPairs.length >= 2) {
      pushUniqueQuestion({
        id: 'cq_match_1',
        type: 'matching',
        category: pickCategory(questions.length),
        bloomLevel: 'apply',
        assessmentPurpose: pickPurpose(questions.length),
        difficulty: 'medium',
        points: 250,
        timeLimitSeconds: defaultTime + 15,
        prompt: safeText(dm?.prompt) || (isRtl ? 'طابق بين كل مفهوم وما يقابله:' : 'Match each concept with its pair:'),
        matchingPairs: validDmPairs.slice(0, 4),
        hint: isRtl
          ? 'ابدأ بربط المفاهيم الأكثر وضوحًا لتسهيل تحديد البقية.'
          : 'Pair the clearest concepts first to narrow down the remaining matches.',
        pedagogicalFeedback: isRtl
          ? 'الربط المفاهيمي الدقيق يؤكد الفهم العميق لعناصر الدرس.'
          : 'Accurate concept matching confirms deep understanding of lesson relationships.',
        origin: dm?.origin || 'source',
      });
    } else if (mergedTermPairs.length >= 2) {
      pushUniqueQuestion({
        id: 'cq_match_concepts',
        type: 'matching',
        category: pickCategory(questions.length),
        bloomLevel: 'apply',
        assessmentPurpose: pickPurpose(questions.length),
        difficulty: 'medium',
        points: 250,
        timeLimitSeconds: defaultTime + 15,
        prompt: isRtl
          ? 'طابق بين كل مصطلح أو مفهوم وما يقابله من معنى أو دلالة:'
          : 'Match each concept with its corresponding definition or significance:',
        matchingPairs: mergedTermPairs.slice(0, 4).map((c, i) => ({
          id: `mp_c_${i}`,
          left: truncateText(c.term, 70),
          right: truncateText(c.definition, 110),
        })),
        hint: isRtl
          ? 'ابحث عن الكلمات المفتاحية المشتركة بين المفهوم وشرحه.'
          : 'Look for key terms connecting each concept to its explanation.',
        pedagogicalFeedback: isRtl
          ? 'أحسنت في ربط المصطلحات بدلالاتها المعتمدة في الدرس.'
          : 'Great work connecting each lesson concept with its core definition.',
        origin: 'source',
      });
    }
  }

  // 5. Synthesize a Multi-Select competency question from keyPoints, objectives, mainIdeas, or slide bullets
  if (allowed.has('multi_select')) {
    const keyPoints = [
      ...(project?.lessonPlan?.contentStages || []).flatMap((s) => (s?.keyPoints || []).map((k) => safeText(k))),
      ...mainIdeaItems.map((m) => m.title),
      ...(project?.lessonPlan?.objectives || []).map((o) => safeText(o?.text)),
      ...(project?.presentation?.slides || []).flatMap((s) => (s?.bullets || []).map((b) => safeText(b))),
    ].filter((k) => k.length > 6);

    const uniquePoints = Array.from(new Set(keyPoints));
    if (uniquePoints.length >= 2) {
      pushUniqueQuestion({
        id: 'cq_multi_1',
        type: 'multi_select',
        category: pickCategory(questions.length),
        bloomLevel: 'evaluate',
        assessmentPurpose: pickPurpose(questions.length),
        difficulty: 'hard',
        points: 300,
        timeLimitSeconds: defaultTime + 10,
        prompt: isRtl
          ? `اختر جميع العبارات الصحيحة التي وردت كأفكار رئيسية في درس «${lessonTitle}» (أكثر من إجابة صحيحة):`
          : `Select ALL statements that represent verified core takeaways of "${lessonTitle}":`,
        options: [
          truncateText(uniquePoints[0], 120),
          isRtl
            ? 'الاعتماد على الحفظ الآلي دون فهم المعنى أو التطبيق العملي.'
            : 'Relying solely on rote memorization without understanding or application.',
          truncateText(uniquePoints[1], 120),
          isRtl
            ? 'إهمال الأدلة والشواهد العلمية أو النصية عند استنتاج الأحكام.'
            : 'Ignoring textual or scientific evidence when drawing conclusions.',
        ],
        correctIndices: [0, 2],
        hint: isRtl
          ? 'هناك إجابتان صحيحتان تمثلان جوهر ما تعلمناه في هذا الدرس.'
          : 'There are two correct options reflecting the authentic core ideas of this lesson.',
        pedagogicalFeedback: isRtl
          ? 'أسئلة الاختيار المتعدد الإجابات تقيس دقة التمييز والقدرة على التقييم الشامل.'
          : 'Multi-select assessment verifies comprehensive discrimination rather than single-choice guessing.',
        origin: 'ai_suggestion',
      });
    }
  }

  // 6. Synthesize a Categorization question from concepts + real-life applications or ideas
  if (allowed.has('categorization')) {
    const apps = (project?.lessonPlan?.realLifeApplications || [])
      .map((a) => safeText(a))
      .filter(Boolean)
      .slice(0, 2);
    const concepts = mergedTermPairs.map((c) => c.term).slice(0, 2);
    if (apps.length >= 2 && concepts.length >= 2) {
      pushUniqueQuestion({
        id: 'cq_cat_1',
        type: 'categorization',
        category: pickCategory(questions.length),
        bloomLevel: 'analyze',
        assessmentPurpose: pickPurpose(questions.length),
        difficulty: 'hard',
        points: 300,
        timeLimitSeconds: defaultTime + 15,
        prompt: isRtl
          ? 'صنّف العناصر التالية بين «المفاهيم النظرية للدرس» و«التطبيقات الحياتية والعملية»:'
          : 'Classify each item into "Core Concepts" or "Real-Life Applications":',
        categories: isRtl
          ? ['مفاهيم نظرية أساسية', 'تطبيقات حياتية وعملية']
          : ['Core Concepts', 'Real-Life Applications'],
        categorizationItems: [
          { id: 'cat_0', text: truncateText(concepts[0], 90), categoryIndex: 0 },
          { id: 'cat_1', text: truncateText(apps[0], 90), categoryIndex: 1 },
          { id: 'cat_2', text: truncateText(concepts[1], 90), categoryIndex: 0 },
          { id: 'cat_3', text: truncateText(apps[1], 90), categoryIndex: 1 },
        ],
        hint: isRtl
          ? 'ميّز بين المصطلح النظري والممارسة السلوكية أو التطبيق العملي.'
          : 'Distinguish abstract lesson concepts from practical everyday applications.',
        pedagogicalFeedback: isRtl
          ? 'القدرة على التصنيف بين المفهوم والتطبيق من أبرز مؤشرات الفهم العميق في التقييم الحديث.'
          : 'Sorting theory from real-world practice demonstrates deep analytical mastery.',
        origin: 'ai_suggestion',
      });
    }
  }

  // 7. Pull legacy competitionChallenge rounds
  const legacyRounds = project?.interactiveLesson?.competitionChallenge?.rounds || [];
  legacyRounds.forEach((r, idx) => {
    if (questions.length >= targetCount) return;
    const qText = safeText(r?.question);
    const rOpts = Array.isArray(r?.options) ? r.options.map((o) => safeText(o)).filter(Boolean) : [];
    if (!qText || rOpts.length < 2) return;
    pushUniqueQuestion({
      id: `cq_round_${idx + 1}`,
      type: allowed.has('single_choice') ? 'single_choice' : Array.from(allowed)[0],
      category: pickCategory(questions.length),
      bloomLevel: 'apply',
      assessmentPurpose: pickPurpose(questions.length),
      difficulty: 'medium',
      points: Number(r?.points) || 200,
      timeLimitSeconds: defaultTime,
      prompt: qText,
      options: rOpts,
      correctIndex: Math.min(rOpts.length - 1, Math.max(0, Number(r?.correctIndex) || 0)),
      hint: isRtl ? 'تذكّر أبرز النقاط التي ناقشناها في صلب الدرس.' : 'Recall the key points from the lesson core.',
      pedagogicalFeedback: isRtl
        ? 'أحسنت! يرتبط هذا السؤال مباشرة بمخرجات التعلّم المعتمدة.'
        : 'Well done! This item aligns directly with the lesson learning outcomes.',
      origin: 'source',
    });
  });

  // 8. Rich Content Enrichment: if we still have fewer than targetCount questions,
  // synthesize authentic questions directly from analysis.concepts, analysis.mainIdeas,
  // lessonPlan.criticalQuestions, officialPrepForm.rows, and presentation.slides!
  if (questions.length < targetCount) {
    // 8a. From concepts (term -> definition MCQ)
    mergedTermPairs.forEach((concept, idx) => {
      if (questions.length >= targetCount) return;
      if (!allowed.has('single_choice') && !allowed.has('case_scenario')) return;
      const otherDefs = mergedTermPairs
        .filter((_, j) => j !== idx)
        .map((c) => c.definition);
      const built = buildChoiceOptions(concept.definition, otherDefs);
      pushUniqueQuestion({
        id: `cq_concept_${idx + 1}`,
        type: allowed.has('single_choice') ? 'single_choice' : 'case_scenario',
        category: pickCategory(questions.length),
        bloomLevel: 'understand',
        assessmentPurpose: pickPurpose(questions.length),
        difficulty: 'easy',
        points: 100,
        timeLimitSeconds: defaultTime,
        prompt: isRtl
          ? `أيّ العبارات التالية توضّح بدقة مفهوم «${concept.term}» كما ورد في الدرس؟`
          : `Which statement accurately defines "${concept.term}" as presented in the lesson?`,
        options: built.options,
        correctIndex: built.correctIndex,
        hint: isRtl ? 'تذكّر الكلمة المفتاحية التي تميّز هذا المصطلح.' : 'Focus on the defining keyword of this concept.',
        pedagogicalFeedback: `${concept.term}: ${concept.definition}`,
        pageRef: concept.pageRef,
        origin: 'source',
      });
    });

    // 8b. From mainIdeas (true/false or comprehension MCQ)
    mainIdeaItems.forEach((idea, idx) => {
      if (questions.length >= targetCount) return;
      if (allowed.has('true_false_justify') && idea.details) {
        pushUniqueQuestion({
          id: `cq_idea_tf_${idx + 1}`,
          type: 'true_false_justify',
          category: pickCategory(questions.length),
          bloomLevel: 'understand',
          assessmentPurpose: pickPurpose(questions.length),
          difficulty: 'easy',
          points: 100,
          timeLimitSeconds: Math.max(15, defaultTime - 5),
          prompt: isRtl
            ? `من المحاور الأساسية في الدرس: ${idea.title} — ${truncateText(idea.details, 130)}`
            : `A core pillar of this lesson is ${idea.title}: ${truncateText(idea.details, 130)}`,
          isTrue: true,
          justification: idea.details,
          hint: isRtl ? 'اربط العبارة بالأفكار الرئيسية الواردة في تحليل الدرس.' : 'Check this against the main ideas of the lesson.',
          pedagogicalFeedback: idea.details,
          pageRef: idea.pageRef,
          origin: 'source',
        });
      } else if ((allowed.has('single_choice') || allowed.has('case_scenario')) && idea.details) {
        const otherDetails = mainIdeaItems.filter((_, j) => j !== idx).map((m) => m.details).filter(Boolean);
        const built = buildChoiceOptions(idea.details, otherDetails);
        pushUniqueQuestion({
          id: `cq_idea_mcq_${idx + 1}`,
          type: allowed.has('case_scenario') ? 'case_scenario' : 'single_choice',
          category: pickCategory(questions.length),
          bloomLevel: 'analyze',
          assessmentPurpose: pickPurpose(questions.length),
          difficulty: 'medium',
          points: 200,
          timeLimitSeconds: defaultTime,
          prompt: isRtl
            ? `ما التوضيح الأدق للفكرة المحورية «${idea.title}» في هذا الدرس؟`
            : `Which explanation best captures the core idea "${idea.title}"?`,
          options: built.options,
          correctIndex: built.correctIndex,
          hint: isRtl ? 'راجع تفاصيل هذا المحور في خطة الدرس.' : 'Recall the key supporting detail for this idea.',
          pedagogicalFeedback: idea.details,
          pageRef: idea.pageRef,
          origin: 'source',
        });
      }
    });

    // 8c. From criticalQuestions
    (project?.lessonPlan?.criticalQuestions || []).forEach((cq, idx) => {
      if (questions.length >= targetCount) return;
      if (!allowed.has('case_scenario') && !allowed.has('single_choice')) return;
      const qText = safeText(cq?.question);
      const insight = safeText(cq?.expectedInsight);
      if (!qText || !insight) return;
      const built = buildChoiceOptions(insight);
      pushUniqueQuestion({
        id: `cq_crit_${idx + 1}`,
        type: allowed.has('case_scenario') ? 'case_scenario' : 'single_choice',
        category: pickCategory(questions.length),
        bloomLevel: 'evaluate',
        assessmentPurpose: pickPurpose(questions.length),
        difficulty: 'hard',
        points: 300,
        timeLimitSeconds: defaultTime + 10,
        scenarioContext: allowed.has('case_scenario')
          ? isRtl
            ? `سؤال تفكير ناقد مرتبط بدرس «${lessonTitle}»:`
            : `Critical thinking challenge for "${lessonTitle}":`
          : undefined,
        prompt: qText,
        options: built.options,
        correctIndex: built.correctIndex,
        hint: isRtl ? 'حلّل الأثر المنطقي ووازن بين البدائل قبل الاختيار.' : 'Analyze the logical consequence before selecting.',
        pedagogicalFeedback: insight,
        origin: cq?.origin || 'ai_suggestion',
      });
    });

    // 8d. From officialPrepForm rows or presentation slides (when lesson only has plan/slides)
    (project?.lessonPlan?.officialPrepForm?.rows || []).forEach((row, idx) => {
      if (questions.length >= targetCount) return;
      const obj = safeText(row?.objective);
      const evalText = safeText(row?.assessment) || safeText(row?.examplesAndCitations) || safeText(row?.stepsAndActivities);
      if (!obj || !evalText) return;
      if (allowed.has('single_choice') || allowed.has('case_scenario')) {
        const built = buildChoiceOptions(evalText);
        pushUniqueQuestion({
          id: `cq_prep_${idx + 1}`,
          type: allowed.has('single_choice') ? 'single_choice' : 'case_scenario',
          category: pickCategory(questions.length),
          bloomLevel: 'apply',
          assessmentPurpose: pickPurpose(questions.length),
          difficulty: 'medium',
          points: 200,
          timeLimitSeconds: defaultTime,
          prompt: isRtl
            ? `لتحقيق الهدف التعليمي «${truncateText(obj, 110)}»، أيّ التطبيقات أو الشواهد الآتية هو الأنسب؟`
            : `To achieve the objective "${truncateText(obj, 110)}", which evidence or application fits best?`,
          options: built.options,
          correctIndex: built.correctIndex,
          hint: isRtl ? 'اربط بين الهدف التعليمي والنشاط أو الشاهد الموافق له.' : 'Match the objective with its corresponding lesson evidence.',
          pedagogicalFeedback: evalText,
          origin: 'source',
        });
      }
    });

    (project?.presentation?.slides || []).forEach((slide, idx) => {
      if (questions.length >= targetCount) return;
      if (slide.layout === 'cover') return;
      const sTitle = safeText(slide?.title);
      const firstBullet = (slide?.bullets || []).map((b) => safeText(b)).find((b) => b.length >= 6);
      if (!sTitle || !firstBullet) return;
      if (allowed.has('single_choice') || allowed.has('case_scenario')) {
        const otherBullets = (project?.presentation?.slides || [])
          .filter((other) => other.id !== slide.id)
          .flatMap((other) => (other.bullets || []).map((b) => safeText(b)))
          .filter(Boolean);
        const built = buildChoiceOptions(firstBullet, otherBullets);
        pushUniqueQuestion({
          id: `cq_slide_${idx + 1}`,
          type: allowed.has('single_choice') ? 'single_choice' : 'case_scenario',
          category: pickCategory(questions.length),
          bloomLevel: 'understand',
          assessmentPurpose: pickPurpose(questions.length),
          difficulty: 'easy',
          points: 100,
          timeLimitSeconds: defaultTime,
          prompt: isRtl
            ? `وفق شريحة «${sTitle}»، أيّ العبارات الآتية تُعد معلومة صحيحة من الدرس؟`
            : `According to the slide "${sTitle}", which statement is accurate?`,
          options: built.options,
          correctIndex: built.correctIndex,
          hint: isRtl ? 'استحضر النقاط الرئيسة التي عُرضت في هذا المحور.' : 'Recall the main points shown in this section.',
          pedagogicalFeedback: firstBullet,
          pageRef: safeText(slide?.pageRef) || undefined,
          origin: 'source',
        });
      }
    });
  }

  // Trim to targetCount while keeping variety
  const finalQuestions = questions.slice(0, targetCount);

  // Ensure at least 1 editable question exists even on an empty draft project
  if (finalQuestions.length === 0) {
    const firstAllowed = Array.from(allowed)[0] || 'single_choice';
    finalQuestions.push(createBlankCompetitionQuestion(firstAllowed, options.lang, defaultTime));
  }

  // If Jeopardy Grid format, normalize point tiers (100, 200, 300, 400) per category
  if (options.format === 'jeopardy_grid') {
    const catCounter: Record<string, number> = {};
    const tiers = [100, 200, 300, 400];
    finalQuestions.forEach((q) => {
      const count = catCounter[q.category] || 0;
      q.points = tiers[count % tiers.length];
      catCounter[q.category] = count + 1;
    });
  } else if (options.format === 'million_ladder') {
    const diffRank: Record<string, number> = { easy: 0, medium: 1, hard: 2 };
    finalQuestions.sort((a, b) => (diffRank[a.difficulty] ?? 1) - (diffRank[b.difficulty] ?? 1));
    finalQuestions.forEach((q, idx) => {
      q.points = (idx + 1) * 100;
    });
  }

  const rawTeams = Array.isArray(options.teamNames) ? options.teamNames : [];
  const safeTeams = (rawTeams.length >= 2
    ? rawTeams.slice(0, 4)
    : isRtl
    ? ['فريق الروّاد', 'فريق التميّز']
    : ['Team Pioneers', 'Team Excellence']
  ).map((name, idx) => ({
    id: `team_${idx + 1}`,
    name: safeText(name) || (isRtl ? `الفريق ${idx + 1}` : `Team ${idx + 1}`),
    color: DEFAULT_TEAM_COLORS[idx % DEFAULT_TEAM_COLORS.length],
  }));

  const bloomPointsMap: Record<CompetitionBloomLevel, number> = {
    remember: 100,
    understand: 150,
    apply: 200,
    analyze: 250,
    evaluate: 300,
    create: 300,
  };

  const requestedBlooms = normalizeCompetitionBloomLevels(options.bloomLevels);
  const requestedBloomSet = new Set<CompetitionBloomLevel>(requestedBlooms);
  const nonRecallBlooms = requestedBlooms.filter((lvl) => lvl !== 'remember');
  const maxRecallAllowed =
    nonRecallBlooms.length > 0 ? Math.max(1, Math.floor(finalQuestions.length * 0.2)) : finalQuestions.length;
  let recallAssigned = 0;

  const standardsAlignedQuestions: CompetitionQuestion[] = finalQuestions.map((q, idx) => {
    let targetBloom: CompetitionBloomLevel = requestedBloomSet.has(q.bloomLevel)
      ? q.bloomLevel
      : requestedBlooms[idx % requestedBlooms.length];

    // Enforce balanced Bloom progression: cap direct recall <= 20% when higher levels are active
    if (targetBloom === 'remember' && nonRecallBlooms.length > 0) {
      if (recallAssigned >= maxRecallAllowed) {
        targetBloom = nonRecallBlooms[idx % nonRecallBlooms.length];
      } else {
        recallAssigned += 1;
      }
    }

    // Ensure upper requested Bloom levels (evaluate/create) appear in longer competitions
    if (
      finalQuestions.length >= requestedBlooms.length &&
      idx < requestedBlooms.length &&
      !requestedBloomSet.has(q.bloomLevel)
    ) {
      targetBloom = requestedBlooms[idx];
    }

    const difficulty: 'easy' | 'medium' | 'hard' =
      targetBloom === 'remember' || targetBloom === 'understand'
        ? 'easy'
        : targetBloom === 'apply'
        ? 'medium'
        : 'hard';

    return {
      ...q,
      bloomLevel: targetBloom,
      difficulty,
      points: Math.max(q.points || 100, bloomPointsMap[targetBloom] || 150),
      timeLimitSeconds: Math.max(
        q.timeLimitSeconds || defaultTime,
        BLOOM_RECOMMENDED_SECONDS[targetBloom] || defaultTime
      ),
      pageRef: undefined,
    };
  });

  const nowIso = new Date().toISOString();
  return sanitizeCompetitionForStandards({
    id: `comp_${Date.now()}`,
    title: isRtl ? `مسابقة درس: ${lessonTitle}` : `Lesson Competition: ${lessonTitle}`,
    subtitle: isRtl
      ? `مسابقة تربوية متكاملة وفق معايير الاعتماد الخمسة وتصنيف بلوم المطوّر · ${safeText(project?.grade) || safeText(project?.subject) || lessonTitle}`
      : `Accredited educational assessment aligned with the 5 Standards & Revised Bloom · ${safeText(project?.grade) || safeText(project?.subject) || lessonTitle}`,
    format: options.format,
    playMode: options.playMode,
    teams: safeTeams,
    defaultTimePerQuestion: defaultTime,
    enableSpeedBonus: options.enableSpeedBonus,
    enableLifelines: options.enableLifelines,
    enableSoundEffects: true,
    showInstantFeedback: true,
    passingPercentage: 70,
    pedagogicalNote: isRtl
      ? 'تم بناء المسابقة وفق المعايير الخمسة المعتمدة وتصنيف بلوم المطوّر (توازن المحاور، تدرّج التفكير، وضوح الأفعال الإجرائية، عدالة الأوزان، والمرونة التربوية) دون ذكر أي مستند مرجعي.'
      : 'Built according to the 5 Accreditation Standards and Revised Bloom’s Taxonomy without referencing any uploaded document.',
    questions: standardsAlignedQuestions,
    createdAt: nowIso,
    updatedAt: nowIso,
  });
}

export function createBlankCompetitionQuestion(
  type: CompetitionQuestionType,
  lang: AppLanguage,
  defaultTime = 30
): CompetitionQuestion {
  const isRtl = lang === 'ar';
  const bloomLevel: CompetitionBloomLevel =
    type === 'case_scenario' ? 'analyze' : type === 'multi_select' ? 'evaluate' : 'understand';
  const base: CompetitionQuestion = {
    id: `cq_custom_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    type,
    category: isRtl ? 'المفاهيم الأساسية' : 'Core Concepts',
    bloomLevel,
    assessmentPurpose: 'formative',
    difficulty: bloomLevel === 'analyze' || bloomLevel === 'evaluate' ? 'hard' : 'medium',
    points: bloomLevel === 'evaluate' ? 300 : bloomLevel === 'analyze' ? 250 : 150,
    timeLimitSeconds: Math.max(defaultTime, BLOOM_RECOMMENDED_SECONDS[bloomLevel] || defaultTime),
    prompt: isRtl
      ? 'حدّد أو علّل الإجابة الصحيحة بوضوح ودقّة (دون الإشارة لأي مستند مرجعي)...'
      : 'Identify or justify the correct answer clearly...',
    hint: isRtl ? 'تلميح تربوي يساعد الطالب على التفكير والاستنتاج...' : 'Scaffolding hint to guide student reasoning...',
    pedagogicalFeedback: isRtl
      ? 'تُقبل الإجابة الصحيحة بأي صياغة لغوية تؤدي المعنى العلمي والشرعي المطلوب بدقة.'
      : 'Accept any accurate student phrasing that conveys the required meaning clearly.',
    origin: 'ai_suggestion',
  };

  if (type === 'single_choice' || type === 'case_scenario') {
    base.options = isRtl
      ? ['الخيار الأول', 'الخيار الثاني', 'الخيار الثالث', 'الخيار الرابع']
      : ['Option A', 'Option B', 'Option C', 'Option D'];
    base.correctIndex = 0;
    if (type === 'case_scenario') {
      base.scenarioContext = isRtl
        ? 'موقف حياتي أو صفي: واجه طالب موقفًا يتطلب تطبيق ما تعلمه في الدرس...'
        : 'Real-life scenario: A student faces a situation requiring application of the lesson...';
    }
  } else if (type === 'multi_select') {
    base.options = isRtl
      ? ['عبارة صحيحة أولى', 'عبارة غير دقيقة', 'عبارة صحيحة ثانية', 'مشتّت جزئي']
      : ['Correct Statement 1', 'Distractor 1', 'Correct Statement 2', 'Distractor 2'];
    base.correctIndices = [0, 2];
  } else if (type === 'true_false_justify') {
    base.isTrue = true;
    base.justification = isRtl
      ? 'التعليل التربوي لصحة العبارة أو تصحيحها...'
      : 'Pedagogical justification or correction...';
  } else if (type === 'sequencing') {
    base.sequenceItems = isRtl
      ? ['الخطوة الأولى', 'الخطوة الثانية', 'الخطوة الثالثة', 'الخطوة الرابعة']
      : ['First Step', 'Second Step', 'Third Step', 'Fourth Step'];
  } else if (type === 'matching') {
    base.matchingPairs = isRtl
      ? [
          { id: 'mp_1', left: 'المفهوم الأول', right: 'دلالته أو أثره الأول' },
          { id: 'mp_2', left: 'المفهوم الثاني', right: 'دلالته أو أثره الثاني' },
          { id: 'mp_3', left: 'المفهوم الثالث', right: 'دلالته أو أثره الثالث' },
        ]
      : [
          { id: 'mp_1', left: 'Concept 1', right: 'Definition 1' },
          { id: 'mp_2', left: 'Concept 2', right: 'Definition 2' },
          { id: 'mp_3', left: 'Concept 3', right: 'Definition 3' },
        ];
  } else if (type === 'categorization') {
    base.categories = isRtl ? ['الفئة الأولى', 'الفئة الثانية'] : ['Category A', 'Category B'];
    base.categorizationItems = isRtl
      ? [
          { id: 'ci_1', text: 'العنصر الأول', categoryIndex: 0 },
          { id: 'ci_2', text: 'العنصر الثاني', categoryIndex: 1 },
          { id: 'ci_3', text: 'العنصر الثالث', categoryIndex: 0 },
          { id: 'ci_4', text: 'العنصر الرابع', categoryIndex: 1 },
        ]
      : [
          { id: 'ci_1', text: 'Item 1', categoryIndex: 0 },
          { id: 'ci_2', text: 'Item 2', categoryIndex: 1 },
          { id: 'ci_3', text: 'Item 3', categoryIndex: 0 },
          { id: 'ci_4', text: 'Item 4', categoryIndex: 1 },
        ];
  }

  return base;
}

/**
 * Lightweight synthesized Web Audio chimes (zero external audio URLs).
 */
export function playCompetitionChime(
  kind: 'correct' | 'wrong' | 'victory' | 'select' | 'tick' | 'timeout'
): void {
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, start: number, duration: number, type: OscillatorType = 'sine', gainVal = 0.08) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(gainVal, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration);
    };

    if (kind === 'correct') {
      playTone(523.25, now, 0.14, 'triangle', 0.09);
      playTone(659.25, now + 0.11, 0.22, 'triangle', 0.09);
    } else if (kind === 'wrong') {
      playTone(260, now, 0.16, 'sawtooth', 0.05);
      playTone(210, now + 0.13, 0.22, 'sawtooth', 0.05);
    } else if (kind === 'victory') {
      playTone(523.25, now, 0.15, 'triangle', 0.09);
      playTone(659.25, now + 0.12, 0.15, 'triangle', 0.09);
      playTone(783.99, now + 0.24, 0.16, 'triangle', 0.09);
      playTone(1046.5, now + 0.36, 0.35, 'triangle', 0.1);
    } else if (kind === 'tick') {
      playTone(880, now, 0.055, 'sine', 0.055);
    } else if (kind === 'timeout') {
      playTone(392, now, 0.16, 'triangle', 0.09);
      playTone(311.13, now + 0.14, 0.18, 'triangle', 0.09);
      playTone(233.08, now + 0.3, 0.32, 'sawtooth', 0.06);
    } else {
      playTone(440, now, 0.07, 'sine', 0.05);
    }

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 900);
  } catch {
    // Ignore autoplay/audio context errors gracefully
  }
}
