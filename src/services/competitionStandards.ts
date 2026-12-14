import type {
  AppLanguage,
  CompetitionBloomLevel,
  CompetitionQuestion,
  ElectronicCompetition,
} from '../types/lesson';
import { enforceTwelverSalutation } from './islamicSalutationGuard';

export type AccreditationDimensionId =
  | 'content'
  | 'skills'
  | 'competency_situation'
  | 'formulation'
  | 'measurement'
  | 'fairness';

export interface AccreditationStandardDefinition {
  id: AccreditationDimensionId;
  order: number;
  titleAr: string;
  titleEn: string;
  matrixLabelAr: string;
  matrixLabelEn: string;
  matrixIndicatorAr: string;
  matrixIndicatorEn: string;
  criteriaAr: string[];
  criteriaEn: string[];
}

export const COMPETITION_ACCREDITATION_STANDARDS: readonly AccreditationStandardDefinition[] = [
  {
    id: 'content',
    order: 1,
    titleAr: 'المعايير البنائية والتربوية والمنهج الديني (جدول المواصفات)',
    titleEn: 'Structural, Curriculum & Religious Content Standards (Table of Specifications)',
    matrixLabelAr: 'جدول المواصفات والمحتوى',
    matrixLabelEn: 'Specs & Content',
    matrixIndicatorAr:
      'ارتباط كل سؤال بهدف إجرائي/مؤشر كفاية، شمولية وتمثيل نسبي للوحدات والمحاور، ضبط شرعي ولغوي كامل، وخلوّ تام من ذكر أي ملف مرفق أو مستند مرجعي خارجي.',
    matrixIndicatorEn:
      'Every item maps to an operational objective/competency, proportional unit coverage, full doctrinal accuracy, and zero mention of uploaded/reference files.',
    criteriaAr: [
      'الارتباط بالأهداف والكفايات: يقيس كل سؤال هدفًا إجرائيًا محددًا أو مؤشر كفاية منصوصًا عليه في المنهاج الرسمي، بعيدًا عن الجزئيات الهامشية غير المقررة.',
      'الشمولية والتمثيل النسبي: تغطية جميع الوحدات ومحاور المادة (النصوص الشرعية، المفاهيم والعقيدة، السيرة والقيم والأخلاق، وتحليل المواقف/النصوص) بما يتناسب مع الوزن النسبي وعدد الحصص.',
      'الضبط الشرعي واللغوي الكامل للآيات والأحاديث والمصطلحات المرجعية والسلامة الإملائية والنحوية (مع الالتزام الحصري بعبارة «صلى الله عليه وآله وسلم»).',
      'صياغة جميع الأسئلة كمسابقة رسمية مستقلة بذاتها دون أي إشارة إلى ملف مرفق أو نص مرفوع أو مستند مرجعي خارجي أو رقم صفحة.',
    ],
    criteriaEn: [
      'Objective & Competency Alignment: every question measures a specific operational objective or competency indicator from the official curriculum.',
      'Comprehensive Proportional Representation: balanced coverage across all assigned units and subject strands (sacred texts, concepts/doctrine, biography/values, analysis) matching instructional weight.',
      'Complete doctrinal and linguistic precision for verses, hadiths, grammar, and punctuation (using «صلى الله عليه وآله وسلم»).',
      'Self-contained official competition phrasing with zero mention of any uploaded file, attached document, external reference document, or page number.',
    ],
  },
  {
    id: 'skills',
    order: 2,
    titleAr: 'تدرّج مستويات التفكير (هرم بلوم المطوّر: 20–30% دنيا / 70–80% عليا)',
    titleEn: 'Cognitive Progression (Revised Bloom: 20–30% Lower / 70–80% Higher)',
    matrixLabelAr: 'هرم بلوم (المهارات)',
    matrixLabelEn: 'Bloom Hierarchy',
    matrixIndicatorAr:
      'مستويات دنيا (تذكّر وفهم: 20–30%) لتمهيد الطريق، ومستويات عليا (تطبيق، تحليل، تقويم، إبداع/تركيب: 70–80%) لقياس التفكير النقدي وحل المشكلات.',
    matrixIndicatorEn:
      'Lower-order items (Remember & Understand: 20–30%) paired with higher-order thinking (Apply, Analyze, Evaluate, Create: 70–80%).',
    criteriaAr: [
      'المستويات الدنيا (التذكّر والفهم): تُخصص لها نسبة مضبوطة (20–30% تقريبًا) لتمهيد الطريق أمام المتعلم وتثبيت الأساسيات دون حصر الاختبار في الحفظ.',
      'المستويات العليا (التطبيق، التحليل، التقويم، الإبداع/التركيب): تُخصص لها النسبة الأكبر (70–80% تقريبًا) لقياس التفكير النقدي وحل المشكلات وإبداء الرأي المعلّل.',
      'الربط بين المعرفة الدينية والسلوك اليومي وتوظيف القيم (الصدق، الأمانة، تحمّل المسؤولية، الحوار، الثبات على المبدأ) في مواقف حياتية واقعية.',
    ],
    criteriaEn: [
      'Lower-Order Thinking (Remember & Understand): calibrated at ~20–30% to scaffold students without reducing the test to memorization.',
      'Higher-Order Thinking (Apply, Analyze, Evaluate, Create/Synthesize): ~70–80% dedicated to critical thinking, problem solving, and reasoned judgment.',
      'Connects religious knowledge to everyday conduct and values (honesty, trust, responsibility, dialogue, steadfastness).',
    ],
  },
  {
    id: 'competency_situation',
    order: 3,
    titleAr: 'معايير الوضعية التقييمية (المقاربة بالكفايات)',
    titleEn: 'Assessment Situation Standards (Competency-Based Approach)',
    matrixLabelAr: 'الوضعية التقييمية',
    matrixLabelEn: 'Competency Situation',
    matrixIndicatorAr:
      'وضعية مشكلة واقعية ذات دلالة، استقلالية الأسئلة وعدم بنائها على نتيجة سؤال سابق، وتوظيف معطيات/نصوص/جداول بيداغوجية مدمجة للتحليل.',
    matrixIndicatorEn:
      'Realistic problem situations, independent non-chained questions, and embedded pedagogical stimuli (texts, tables, charts, scenarios) for student analysis.',
    criteriaAr: [
      'الواقعية والدلالة: صياغة الأسئلة ضمن «وضعية مشكلة» مستقاة من واقع المتعلم أو الحياة اليومية، بحيث يجد المتعلم معنى وفائدة حقيقية من حلّها.',
      'الاستقلالية (عدم الترابط): تجنّب بناء سؤال على نتيجة سؤال سابق، حتى لا يخسر المتعلم علامات متتالية بسبب خطأ واحد في البداية.',
      'توظيف المعطيات والمستندات البيداغوجية المدمجة: الاعتماد على نصوص مدمجة أو جداول أو رسوم بيانية أو مواقف/خرائط داخل السؤال نفسه يقرأها المتعلم ويحللها لاستخراج المعطيات قبل الإجابة (دون أي ذكر لملف مرفق أو نص مرفوع).',
    ],
    criteriaEn: [
      'Realism & Meaningfulness: frame questions inside authentic problem situations drawn from students’ daily life so solving them feels purposeful.',
      'Item Independence (Non-Chaining): never make a question depend on the computed or selected answer of a previous question so one mistake does not cascade.',
      'Embedded Pedagogical Stimuli: include self-contained short texts, tables, charts, or scenarios directly inside the item for students to read and extract evidence from (without citing uploaded teacher files).',
    ],
  },
  {
    id: 'formulation',
    order: 4,
    titleAr: 'معايير الصياغة اللغوية والفنية وتنوّع الأنماط',
    titleEn: 'Linguistic, Technical Formulation & Format Variety Standards',
    matrixLabelAr: 'الصياغة وتنوّع الأنماط',
    matrixLabelEn: 'Formulation & Variety',
    matrixIndicatorAr:
      'لغة مباشرة بلا غموض أو نفي مزدوج، أفعال إجرائية محددة (استخرج، قارن، علّل، برهن، اقترح حلاً) بلا أفعال غامضة، ومزج بين الموضوعي والتعليلي/المقالي القصير.',
    matrixIndicatorEn:
      'Clear direct language free of ambiguity or double negatives, precise operational verbs (no vague verbs), and balanced objective + constructed-response items.',
    criteriaAr: [
      'الوضوح والدقة: لغة سليمة، بسيطة، ومباشرة خالية من الغموض أو التأويلات المزدوجة، مع الابتعاد التام عن النفي المزدوج.',
      'تحديد المطلوب بأفعال إجرائية دقيقة (استخرج، قارن، علّل، برهن، اقترح حلاً، حدّد، بيّن أثر) وتجنّب الأفعال العامة والغامضة مثل (تكلّم عن، اشرح بإطلاق).',
      'التنوّع في أنماط الأسئلة: المزج المتوازن بين الأسئلة الموضوعية (اختيار من متعدد، صح أو خطأ مع التعليل، مطابقة، تصنيف) والأسئلة التحليلية/المقالية القصيرة التي تتطلب تعليلاً أو إنتاجًا كتابيًا.',
      'تطابق العناوين والتعليمات مع طبيعة المهارة المطلوبة وتخصيص مساحة كتابية متناسبة مع طول الإجابة المتوقعة.',
    ],
    criteriaEn: [
      'Clarity & Precision: clear, direct language free from ambiguity, double interpretations, and double negatives.',
      'Exact Operational Action Verbs: use specific verbs (extract, compare, justify, prove, propose a solution) and avoid vague prompts (talk about, explain generally).',
      'Balanced Item-Type Variety: blend objective formats (MCQ, true/false with justification, matching, categorization) with short constructed/analytical items.',
      'Aligned headers, instructions, and proportional writing space matching the expected response length.',
    ],
  },
  {
    id: 'measurement',
    order: 5,
    titleAr: 'معايير الزمن، توزيع العلامات، وشبكة التصحيح المعيارية (Rubric)',
    titleEn: 'Timing, Cognitive Marks & Standardized Grading Rubric',
    matrixLabelAr: 'الزمن وشبكة التصحيح',
    matrixLabelEn: 'Timing & Rubric',
    matrixIndicatorAr:
      'زمن مناسب يترك هامشًا للمراجعة، أوزان عادلة وفق الجهد المعرفي، وشبكة تصحيح معيارية مفصّلة (Rubric) تحدّد العلامة لكل خطوة أو مؤشر بموضوعية.',
    matrixIndicatorEn:
      'Adequate exam time with review margin, cognitive-weighted mark distribution, and a standardized step-by-step rubric eliminating grader subjectivity.',
    criteriaAr: [
      'ملاءمة الزمن مع هامش للمراجعة: تناسب طول المسابقة وعدد أسئلتها مع الوقت المخصص للإنجاز مع ترك هامش كافٍ للتفكير والكتابة والمراجعة.',
      'عدالة توزيع العلامات: تتناسب علامة كل سؤال مع الجهد المعرفي المطلوب، فتنال المستويات العليا أوزانًا أعلى من التذكّر المباشر.',
      'شبكة تصحيح معيارية (Rubric): إرفاق المسابقة بسلّم تصحيح واضح ومفصّل يحدّد توزيع العلامات بدقة على كل خطوة أو مؤشر لضمان الموضوعية وعدم تأثر العلامة بذاتية المصحّح.',
    ],
    criteriaEn: [
      'Time Adequacy with Review Margin: competition length and depth fit comfortably within allotted time while leaving margin for review.',
      'Fair Cognitive Mark Weights: higher-order analytical, evaluative, and creative items receive proportionally greater weight than direct recall.',
      'Standardized Grading Rubric: detailed step-by-step partial-credit breakdown per indicator to guarantee objective grading free of rater subjectivity.',
    ],
  },
  {
    id: 'fairness',
    order: 6,
    titleAr: 'معايير العدالة والشمول ومراعاة الفروق الفردية',
    titleEn: 'Fairness, Inclusion & Individual Differences Standards',
    matrixLabelAr: 'العدالة والفروق الفردية',
    matrixLabelEn: 'Fairness & Differentiation',
    matrixIndicatorAr:
      'تدرّج الأسئلة (سهل ← متوسط ← صعب) لتمكين المتوسط وتمييز المتفوق، ملاءمة عمرية ونفسية، وإنصاف ومرونة في قبول الصياغات اللغوية الصحيحة.',
    matrixIndicatorEn:
      'Easy → Medium → Hard difficulty progression for individual differences, age appropriateness, and semantic fairness in grading.',
    criteriaAr: [
      'مراعاة الفروق الفردية: تدرّج الأسئلة من السهل إلى المتوسط فالصعب، لتمكين المتعلم المتوسط من النجاح وتمييز المتعلم المتفوق.',
      'ملاءمة المستوى العمري والنفسي ومراعاة نضج طلاب المرحلة بصياغة محفّزة ومناسبة لقدراتهم.',
      'الإنصاف والمرونة في قبول الإجابات الصحيحة التي تختلف في صياغتها اللغوية ما دامت تؤدي المعنى العلمي والشرعي المطلوب بدقة.',
    ],
    criteriaEn: [
      'Individual Differences: deliberate progression from Easy → Medium → Hard so average learners succeed while high achievers are distinguished.',
      'Developmental Appropriateness: age- and stage-aligned vocabulary and cognitive demand in a balanced, motivating tone.',
      'Semantic Fairness: accept valid student phrasings that accurately express the required meaning rather than rewarding rote verbatim copying.',
    ],
  },
];

export const UNIFIED_RUBRIC_FLEXIBILITY_NOTE_AR =
  'مبدأ سلّم التصحيح الموحّد والإنصاف التربوي: تُعتمد الدرجات الجزئية المبيّنة في جدول الباريم لضمان موضوعية التصحيح، وتُقبل كل إجابة صحيحة يؤدي بها الطالب المعنى العلمي والشرعي المطلوب بدقة وإن اختلفت صياغتها اللغوية عن النص الحرفي، مع مراعاة الفروق الفردية والابتعاد عن مكافأة الحفظ الآلي وحده.';

export const UNIFIED_RUBRIC_FLEXIBILITY_NOTE_EN =
  'Unified Rubric & Fairness Principle: Award partial credit according to the Barème breakdown for objective grading. Accept any accurate student phrasing that conveys the required meaning clearly rather than rewarding rote verbatim memorization alone.';

/**
 * Cognitive weight multipliers aligned with Revised Bloom's Taxonomy (Standard 4: Fair Mark Distribution).
 * Ensures analytical, evaluative, and creative items carry higher mark weights than direct recall.
 */
export const BLOOM_COGNITIVE_WEIGHT: Record<CompetitionBloomLevel, number> = {
  remember: 0.8,
  understand: 1.0,
  apply: 1.18,
  analyze: 1.32,
  evaluate: 1.45,
  create: 1.5,
};

/**
 * Recommended time per question (seconds) by Revised Bloom level (Standard 4: Time Adequacy).
 */
export const BLOOM_RECOMMENDED_SECONDS: Record<CompetitionBloomLevel, number> = {
  remember: 25,
  understand: 30,
  apply: 35,
  analyze: 45,
  evaluate: 50,
  create: 55,
};

/**
 * Canonical 6-level Revised Bloom's Taxonomy progression order:
 * التذكّر ← الفهم ← التطبيق ← التحليل ← التقويم ← الإبداع
 */
export const COMPETITION_BLOOM_ORDER: readonly CompetitionBloomLevel[] = [
  'remember',
  'understand',
  'apply',
  'analyze',
  'evaluate',
  'create',
];

/**
 * Normalizes a requested Bloom levels list into canonical Revised Bloom progression order,
 * defaulting to all 6 levels when omitted or empty.
 */
export function normalizeCompetitionBloomLevels(
  levels?: readonly CompetitionBloomLevel[] | null
): CompetitionBloomLevel[] {
  if (!Array.isArray(levels) || levels.length === 0) {
    return [...COMPETITION_BLOOM_ORDER];
  }
  const allowed = new Set<CompetitionBloomLevel>(COMPETITION_BLOOM_ORDER);
  const picked = new Set<CompetitionBloomLevel>();
  for (const lvl of levels) {
    if (allowed.has(lvl)) picked.add(lvl);
  }
  if (picked.size === 0) return [...COMPETITION_BLOOM_ORDER];
  return COMPETITION_BLOOM_ORDER.filter((lvl) => picked.has(lvl));
}

// Patterns that accidentally leak references to uploaded files, source documents, or page citations
// into competition stems/options — strictly prohibited by user directive:
// "عدم ذكر أي مستند مرجعي في المسابقة من خلال النص المرفوع"
const REFERENCE_DOCUMENT_PATTERNS: RegExp[] = [
  /(?:بحسب|وفق|وفقًا لـ?|استنادًا إلى|بناءً على|انطلاقًا من|من خلال|كما ورد في|في ضوء|المذكور(?:ة)? في|الوارد(?:ة)? في|الذي ورد في|التي وردت في)\s+(?:ال)?(?:نص|مستند|ملف|مصدر|مرجع|كتاب|درس|مرفق)(?:\s+(?:ال)?(?:مرفوع|مرفق|مرجعي|سابق|معطى|مقرر|مدرسي|أعلاه|المذكور|المعتمد))?(?:\s*[،,:؛\-–—])?/gi,
  /(?:في|من)\s+(?:ال)?(?:مستند\s+المرجعي|نص\s+المرفوع|ملف\s+المرفق|ملف\s+المرفوع|مصدر\s+المرفوع|مصدر\s+المرفق|مرفق\s+الدرس)(?:\s*[،,:؛\-–—])?/gi,
  /(?:المستند\s+المرجعي|النص\s+المرفوع|الملف\s+المرفوع|الملف\s+المرفق|المصدر\s+المرفوع|المصدر\s+المرفق)/gi,
  /\(\s*(?:ص|صفحة|الصفحة|ص\.|p\.?|pp\.?|page)\s*[\d٠-٩]+(?:\s*[-–—]\s*[\d٠-٩]+)?\s*\)/gi,
  /(?:\[)\s*(?:ص|صفحة|الصفحة|ص\.|p\.?|pp\.?|page)\s*[\d٠-٩]+(?:\s*[-–—]\s*[\d٠-٩]+)?\s*(?:\])/gi,
  /(?:بحسب|وفق|في)\s+(?:الصفحة|صفحة|ص\.?)\s*[\d٠-٩]+(?:\s*[،,:؛\-–—])?/gi,
  /\b(?:according to|based on|from|in)\s+the\s+(?:uploaded|attached|provided|reference|source)\s+(?:text|document|file|pdf|material|passage|excerpt)(?:\s*[,;:\-–—])?/gi,
  /\b(?:uploaded|attached|reference)\s+(?:document|file|text|pdf)\b/gi,
];

/**
 * Checks whether a text string contains any prohibited mention of an uploaded text,
 * reference document, attached file, or page citation.
 */
export function hasReferenceDocumentMention(text: string | undefined | null): boolean {
  if (!text || !text.trim()) return false;
  return REFERENCE_DOCUMENT_PATTERNS.some((pattern) => {
    pattern.lastIndex = 0;
    return pattern.test(text);
  });
}

/**
 * Removes any prohibited mention of an uploaded text / reference document / page reference
 * while normalizing punctuation and enforcing Twelver Shia salutation «صلى الله عليه وآله وسلم».
 */
export function stripCompetitionReferenceDocumentMentions(text: string): string {
  if (!text) return '';
  let cleaned = text;
  for (const pattern of REFERENCE_DOCUMENT_PATTERNS) {
    pattern.lastIndex = 0;
    cleaned = cleaned.replace(pattern, ' ');
  }
  cleaned = cleaned
    .replace(/\s+([،,؛;:.؟?!])/g, '$1')
    .replace(/^[\s،,؛;:\-–—]+/, '')
    .replace(/\(\s*\)/g, '')
    .replace(/\[\s*\]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return enforceTwelverSalutation(cleaned);
}

/**
 * Sanitizes an entire CompetitionQuestion so it complies with the strict No-Reference-Document
 * rule and Twelver Shia doctrinal phrasing across every student- and teacher-facing field.
 */
export function sanitizeCompetitionQuestionForStandards(
  q: CompetitionQuestion
): CompetitionQuestion {
  return {
    ...q,
    category: stripCompetitionReferenceDocumentMentions(q.category || ''),
    scenarioContext: q.scenarioContext
      ? stripCompetitionReferenceDocumentMentions(q.scenarioContext)
      : undefined,
    prompt: stripCompetitionReferenceDocumentMentions(q.prompt || ''),
    options: q.options?.map((opt) => stripCompetitionReferenceDocumentMentions(opt)),
    justification: q.justification
      ? stripCompetitionReferenceDocumentMentions(q.justification)
      : undefined,
    sequenceItems: q.sequenceItems?.map((item) =>
      stripCompetitionReferenceDocumentMentions(item)
    ),
    matchingPairs: q.matchingPairs?.map((pair) => ({
      ...pair,
      left: stripCompetitionReferenceDocumentMentions(pair.left),
      right: stripCompetitionReferenceDocumentMentions(pair.right),
    })),
    categories: q.categories?.map((cat) => stripCompetitionReferenceDocumentMentions(cat)),
    categorizationItems: q.categorizationItems?.map((item) => ({
      ...item,
      text: stripCompetitionReferenceDocumentMentions(item.text),
    })),
    hint: q.hint ? stripCompetitionReferenceDocumentMentions(q.hint) : undefined,
    pedagogicalFeedback: stripCompetitionReferenceDocumentMentions(
      q.pedagogicalFeedback || ''
    ),
    learningOutcome: q.learningOutcome
      ? stripCompetitionReferenceDocumentMentions(q.learningOutcome)
      : undefined,
    // Strictly never emit a reference-document page citation in competition questions
    pageRef: undefined,
  };
}

/**
 * Sanitizes an entire ElectronicCompetition payload against the No-Reference-Document rule
 * and Twelver Shia doctrinal standards.
 */
export function sanitizeCompetitionForStandards(
  competition: ElectronicCompetition
): ElectronicCompetition {
  return {
    ...competition,
    title: stripCompetitionReferenceDocumentMentions(competition.title || ''),
    subtitle: stripCompetitionReferenceDocumentMentions(competition.subtitle || ''),
    pedagogicalNote: competition.pedagogicalNote
      ? stripCompetitionReferenceDocumentMentions(competition.pedagogicalNote)
      : undefined,
    questions: (competition.questions || []).map(sanitizeCompetitionQuestionForStandards),
  };
}

export interface AccreditationDimensionAudit {
  id: AccreditationDimensionId;
  matrixLabelAr: string;
  matrixLabelEn: string;
  indicatorAr: string;
  indicatorEn: string;
  status: 'pass' | 'warning';
  score: number;
  detailAr: string;
  detailEn: string;
}

export interface CompetitionAccreditationAudit {
  overallScore: number;
  isAccreditedReady: boolean;
  referenceDocumentLeakCount: number;
  hasDoctrinalSalutationIssue: boolean;
  chainedQuestionLeakCount: number;
  doubleNegationCount: number;
  vagueVerbCount: number;
  bloomDistribution: Record<CompetitionBloomLevel, number>;
  recallPercentage: number;
  lowerOrderPercentage: number;
  higherOrderPercentage: number;
  estimatedExamMinutes: number;
  dimensions: AccreditationDimensionAudit[];
}

const OPERATIONAL_VERB_REGEX_AR =
  /(?:حدّد|حدد|اختر|قارن|استنتج|علّل|علل|برهن|بيّن|بين|وضّح|وضح|صنّف|صنف|رتّب|رتب|صل|اربط|قيّم|قيم|اقترح|اذكر|استخرج|ما\s+أثر|كيف|لماذا|أيّ|أي|هل|صحّح|صحح)/;
const OPERATIONAL_VERB_REGEX_EN =
  /\b(?:identify|choose|select|compare|infer|justify|prove|explain|classify|categorize|order|sequence|match|evaluate|propose|extract|determine|analyze|why|how|which)\b/i;

const DOUBLE_NEGATION_REGEX =
  /(?:لا\s+يمكن\s+ألا|لا\s+يصح\s+ألا|ليس\s+غير|ليس\s+من\s+غير|ما\s+عدا\s+عدم|لا\s+يخلو\s+من\s+عدم|غير\s+غير|لا\s+ينبغي\s+عدم|\bnot\s+(?:un|in|im|ir|non)[a-z]+\b|\bcannot\s+not\b|\bnever\s+not\b)/i;

const VAGUE_VERB_REGEX =
  /(?:^\s*(?:تكلّم|تكلم|تحدّث|تحدث)\s+عن(?:\s|$)|^\s*اشرح\s+(?:بشكل\s+عام|ما\s+تعرفه|الدرس)(?:\s|$)|\btalk\s+about\b|\bwrite\s+anything\s+about\b)/i;

const CHAINED_QUESTION_DEPENDENCY_REGEX =
  /(?:بناءً\s+على\s+إجابتك\s+(?:في\s+)?السؤال\s+السابق|اعتمادًا\s+على\s+(?:نتيجة|إجابة)\s+السؤال\s+(?:السابق|رقم)|من\s+خلال\s+نتيجة\s+السؤال\s+السابق|وفقًا\s+لإجابتك\s+السابقة|\bbased\s+on\s+your\s+(?:previous|earlier)\s+answer\b|\busing\s+your\s+result\s+from\s+question\b)/i;

const NON_CANONICAL_SALUTATION_REGEX =
  /صلى الله عليه وسلم(?!\s*وآله)|عليه الصلاة والسلام|\(ص\)|\(صلعم\)|ﷺ/;

function collectQuestionAuditTexts(q: CompetitionQuestion): string[] {
  return [
    q.prompt,
    q.scenarioContext,
    q.justification,
    q.hint,
    q.pedagogicalFeedback,
    ...(q.options || []),
    ...(q.sequenceItems || []),
    ...(q.matchingPairs?.flatMap((p) => [p.left, p.right]) || []),
    ...(q.categories || []),
    ...(q.categorizationItems?.map((i) => i.text) || []),
  ].filter((t): t is string => Boolean(t && t.trim()));
}

/**
 * Evaluates any ElectronicCompetition against the 6 Unified Modern & Religious Competition
 * Accreditation Dimensions (Table of Specifications, Revised Bloom 20-30% / 70-80%,
 * Competency Problem-Situation & Independence, Linguistic Clarity & Variety,
 * Standardized Rubric & Review Margin, and Easy-Medium-Hard Individual Differences)
 * + Strict No-Reference-Document Rule.
 */
export function evaluateCompetitionAccreditationMatrix(
  competition: ElectronicCompetition,
  baremeMap?: Record<string, { marks: number; subBreakdown?: string }>,
  durationMinutes?: number
): CompetitionAccreditationAudit {
  const questions = competition.questions || [];
  const total = questions.length;

  const bloomDistribution: Record<CompetitionBloomLevel, number> = {
    remember: 0,
    understand: 0,
    apply: 0,
    analyze: 0,
    evaluate: 0,
    create: 0,
  };

  let referenceDocumentLeakCount = 0;
  let hasDoctrinalSalutationIssue = false;
  let chainedQuestionLeakCount = 0;
  let doubleNegationCount = 0;
  let vagueVerbCount = 0;
  let operationalVerbCount = 0;
  let valueOrLifeLinkCount = 0;
  let embeddedStimulusCount = 0;
  let feedbackOrRubricCount = 0;
  let learningOutcomeLinkedCount = 0;

  const distinctCategories = new Set<string>();
  const distinctTypes = new Set<string>();
  const distinctDifficulties = new Set<string>();

  if (hasReferenceDocumentMention(competition.title)) referenceDocumentLeakCount += 1;
  if (hasReferenceDocumentMention(competition.subtitle)) referenceDocumentLeakCount += 1;

  for (const q of questions) {
    if (q.bloomLevel && q.bloomLevel in bloomDistribution) {
      bloomDistribution[q.bloomLevel] += 1;
    } else {
      bloomDistribution.understand += 1;
    }
    if (q.category?.trim()) distinctCategories.add(q.category.trim());
    if (q.learningOutcome?.trim()) learningOutcomeLinkedCount += 1;
    distinctTypes.add(q.type);
    distinctDifficulties.add(q.difficulty);

    if (q.pageRef?.trim()) {
      referenceDocumentLeakCount += 1;
    }

    const promptText = (q.prompt || '').trim();
    if (CHAINED_QUESTION_DEPENDENCY_REGEX.test(`${promptText} ${q.scenarioContext || ''}`)) {
      chainedQuestionLeakCount += 1;
    }
    if (DOUBLE_NEGATION_REGEX.test(promptText)) {
      doubleNegationCount += 1;
    }
    if (VAGUE_VERB_REGEX.test(promptText)) {
      vagueVerbCount += 1;
    }

    const texts = collectQuestionAuditTexts(q);
    for (const txt of texts) {
      if (hasReferenceDocumentMention(txt)) {
        referenceDocumentLeakCount += 1;
      }
      if (NON_CANONICAL_SALUTATION_REGEX.test(txt)) {
        hasDoctrinalSalutationIssue = true;
      }
    }

    if (
      OPERATIONAL_VERB_REGEX_AR.test(promptText) ||
      OPERATIONAL_VERB_REGEX_EN.test(promptText) ||
      q.type === 'true_false_justify' ||
      q.type === 'matching' ||
      q.type === 'sequencing' ||
      q.type === 'categorization'
    ) {
      operationalVerbCount += 1;
    }

    if (
      q.type === 'case_scenario' ||
      q.bloomLevel === 'apply' ||
      q.bloomLevel === 'evaluate' ||
      q.bloomLevel === 'create' ||
      Boolean(q.scenarioContext?.trim()) ||
      /(?:موقف|سلوك|حيات|اليومي|الصدق|الأمانة|المسؤولية|الحوار|المجتمع|المدرس|الأسرة|الوالد|وضعية|مشكلة)/i.test(
        `${q.prompt} ${q.scenarioContext || ''}`
      )
    ) {
      valueOrLifeLinkCount += 1;
    }

    if (
      Boolean(q.scenarioContext?.trim()) ||
      (q.matchingPairs && q.matchingPairs.length >= 2) ||
      (q.categorizationItems && q.categorizationItems.length >= 2) ||
      (q.sequenceItems && q.sequenceItems.length >= 2) ||
      /[«"﴿].+[»"﴾]/.test(promptText)
    ) {
      embeddedStimulusCount += 1;
    }

    if (q.pedagogicalFeedback?.trim() || q.justification?.trim()) {
      feedbackOrRubricCount += 1;
    }
  }

  const recallCount = bloomDistribution.remember;
  const lowerOrderCount = bloomDistribution.remember + bloomDistribution.understand;
  const higherOrderCount =
    bloomDistribution.apply +
    bloomDistribution.analyze +
    bloomDistribution.evaluate +
    bloomDistribution.create;
  const distinctBloomCount = Object.values(bloomDistribution).filter((n) => n > 0).length;

  const recallPercentage = total > 0 ? Math.round((recallCount / total) * 100) : 0;
  const lowerOrderPercentage = total > 0 ? Math.round((lowerOrderCount / total) * 100) : 0;
  const higherOrderPercentage = total > 0 ? Math.round((higherOrderCount / total) * 100) : 0;

  // 1. Structural, Curriculum & Religious Content Dimension (جدول المواصفات)
  const contentClean = referenceDocumentLeakCount === 0 && !hasDoctrinalSalutationIssue;
  const contentBalanced = distinctCategories.size >= 2 || distinctTypes.size >= 2 || total <= 3;
  const contentScore =
    total === 0
      ? 0
      : Math.max(
          20,
          (contentClean ? 60 : 20) +
            (contentBalanced ? 25 : 10) +
            (referenceDocumentLeakCount === 0 ? 15 : 0)
        );
  const contentStatus: 'pass' | 'warning' = contentClean && contentBalanced ? 'pass' : 'warning';
  const contentDetailAr =
    referenceDocumentLeakCount > 0
      ? `تم رصد ${referenceDocumentLeakCount} إشارة إلى مستند مرجعي/صفحة — اضغط زر التنظيف لإزالتها فورًا.`
      : hasDoctrinalSalutationIssue
      ? 'توجد عبارة صلاة على النبي تحتاج ضبطًا إلى «صلى الله عليه وآله وسلم».'
      : `جدول مواصفات متوازن (${distinctCategories.size} محاور · ${distinctTypes.size} أنماط${
          learningOutcomeLinkedCount > 0 ? ` · ${learningOutcomeLinkedCount} مؤشر كفاية` : ''
        }) وخلوّ تام من أي مستند مرجعي خارجي.`;
  const contentDetailEn =
    referenceDocumentLeakCount > 0
      ? `Found ${referenceDocumentLeakCount} reference-document/page mention(s) — click Clean to remove.`
      : hasDoctrinalSalutationIssue
      ? 'Salutation phrasing needs normalization to «صلى الله عليه وآله وسلم».'
      : `Balanced Table of Specifications (${distinctCategories.size} topics / ${distinctTypes.size} formats) with zero external reference mentions.`;

  // 2. Cognitive Progression Dimension (هرم بلوم: 20-30% دنيا / 70-80% عليا)
  const recallControlled = recallPercentage <= 35;
  const higherOrderStrong = higherOrderPercentage >= 55 || total <= 2;
  const hasBloomBreadth = distinctBloomCount >= Math.min(3, Math.max(1, total));
  const skillsScore =
    total === 0
      ? 0
      : (recallControlled ? 30 : 10) +
        (higherOrderStrong ? 35 : 15) +
        (hasBloomBreadth ? 35 : 15);
  const skillsStatus: 'pass' | 'warning' =
    recallControlled && higherOrderStrong && hasBloomBreadth ? 'pass' : 'warning';
  const skillsDetailAr = `تدرّج بلوم عبر ${distinctBloomCount} مستويات: دنيا (تذكّر وفهم ${lowerOrderPercentage}% · المستهدف 20–30%)، عليا (تطبيق/تحليل/تقويم/إبداع ${higherOrderPercentage}% · المستهدف 70–80%).`;
  const skillsDetailEn = `${distinctBloomCount} Bloom levels: Lower-order ${lowerOrderPercentage}% (target 20–30%) · Higher-order ${higherOrderPercentage}% (target 70–80%).`;

  // 3. Competency Assessment Situation Dimension (المقاربة بالكفايات)
  const questionsIndependent = chainedQuestionLeakCount === 0;
  const hasRealLifeSituation = valueOrLifeLinkCount >= 1;
  const hasStimuliOrData = embeddedStimulusCount >= 1 || total <= 2;
  const competencyScore =
    total === 0
      ? 0
      : (questionsIndependent ? 40 : 10) +
        (hasRealLifeSituation ? 35 : 15) +
        (hasStimuliOrData ? 25 : 15);
  const competencyStatus: 'pass' | 'warning' =
    questionsIndependent && hasRealLifeSituation ? 'pass' : 'warning';
  const competencyDetailAr = !questionsIndependent
    ? `تنبيه: تم رصد ${chainedQuestionLeakCount} سؤال مبني على نتيجة سؤال سابق — يجب فصل الأسئلة لضمان الاستقلالية.`
    : `استقلالية كاملة للأسئلة ✓ · ${valueOrLifeLinkCount} وضعية واقعية/قيمية · ${embeddedStimulusCount} سؤال بمعطيات أو مواقف مدمجة للتحليل.`;
  const competencyDetailEn = !questionsIndependent
    ? `Alert: ${chainedQuestionLeakCount} chained question(s) depend on a previous answer — make each item independent.`
    : `Full question independence ✓ · ${valueOrLifeLinkCount} real-life/value situation(s) · ${embeddedStimulusCount} item(s) with embedded analysis stimuli.`;

  // 4. Linguistic & Technical Formulation Dimension
  const verbRatio = total > 0 ? operationalVerbCount / total : 0;
  const noDoubleNegation = doubleNegationCount === 0;
  const noVagueVerbs = vagueVerbCount === 0;
  const hasFormatVariety = distinctTypes.size >= 2 || total <= 2;
  const formulationScore =
    total === 0
      ? 0
      : Math.round(
          (noDoubleNegation ? 25 : 10) +
            (noVagueVerbs ? 20 : 5) +
            (hasFormatVariety ? 15 : 8) +
            verbRatio * 40
        );
  const formulationStatus: 'pass' | 'warning' =
    verbRatio >= 0.75 && noDoubleNegation && noVagueVerbs ? 'pass' : 'warning';
  const formulationDetailAr =
    !noDoubleNegation || !noVagueVerbs
      ? `يُرجى المراجعة اللغوية: ${
          doubleNegationCount > 0 ? `${doubleNegationCount} صيغة نفي مزدوج` : ''
        }${doubleNegationCount > 0 && vagueVerbCount > 0 ? ' · ' : ''}${
          vagueVerbCount > 0 ? `${vagueVerbCount} فعل عام غامض (تكلّم عن/اشرح)` : ''
        }.`
      : `${operationalVerbCount}/${total} أسئلة بأفعال إجرائية دقيقة · خلوّ من النفي المزدوج والأفعال الغامضة ✓ · تنوّع عبر ${distinctTypes.size} أنماط.`;
  const formulationDetailEn =
    !noDoubleNegation || !noVagueVerbs
      ? `Review phrasing: ${doubleNegationCount} double negative(s), ${vagueVerbCount} vague verb(s).`
      : `${operationalVerbCount}/${total} precise operational verbs · zero double negatives/vague prompts ✓ · ${distinctTypes.size} item formats.`;

  // 5. Timing, Fair Marks & Standardized Rubric Dimension
  const totalSec = questions.reduce(
    (sum, q) => sum + (q.timeLimitSeconds || competition.defaultTimePerQuestion || 30),
    0
  );
  // Include a built-in ~20% review margin for students
  const estimatedExamMinutes = Math.max(
    15,
    Math.min(60, Math.round((totalSec / 60) * 3.4) || 20)
  );
  const activeDuration = durationMinutes ?? estimatedExamMinutes;
  const timeAdequate = activeDuration >= Math.max(10, Math.ceil(total * 1.5));

  let fairCognitiveWeights = true;
  if (total > 0) {
    const getWeight = (q: CompetitionQuestion) =>
      baremeMap?.[q.id]?.marks ?? q.points ?? 100;
    const rememberItems = questions.filter((q) => q.bloomLevel === 'remember');
    const higherItems = questions.filter(
      (q) =>
        q.bloomLevel === 'analyze' ||
        q.bloomLevel === 'evaluate' ||
        q.bloomLevel === 'create'
    );
    if (rememberItems.length > 0 && higherItems.length > 0) {
      const avgRemember =
        rememberItems.reduce((s, q) => s + getWeight(q), 0) / rememberItems.length;
      const avgHigher =
        higherItems.reduce((s, q) => s + getWeight(q), 0) / higherItems.length;
      fairCognitiveWeights = avgHigher >= avgRemember;
    }
  }

  const hasRubricCoverage = total > 0 && feedbackOrRubricCount >= Math.ceil(total * 0.8);
  const measurementScore =
    total === 0
      ? 0
      : (timeAdequate ? 35 : 15) +
        (fairCognitiveWeights ? 35 : 15) +
        (hasRubricCoverage ? 30 : 10);
  const measurementStatus: 'pass' | 'warning' =
    timeAdequate && fairCognitiveWeights && hasRubricCoverage ? 'pass' : 'warning';
  const measurementDetailAr = `زمن مقترح ${activeDuration} دقيقة (يشمل هامش المراجعة) · أوزان ${
    fairCognitiveWeights ? 'عادلة وفق عمق بلوم' : 'تحتاج رفع وزن الأسئلة التحليلية'
  } · شبكة تصحيح معيارية (Rubric) موضوعية.`;
  const measurementDetailEn = `Est. ${activeDuration} min (with review margin) · ${
    fairCognitiveWeights ? 'Cognitive-weighted marks verified' : 'Raise analytical question weights'
  } · Standardized step-by-step rubric ready.`;

  // 6. Fairness, Inclusion & Individual Differences (سهل -> متوسط -> صعب)
  const hasDifficultySpread = distinctDifficulties.size >= 2 || total <= 3;
  const hasFullThreeTierSpread = distinctDifficulties.size >= 3;
  const fairnessScore =
    total === 0
      ? 0
      : (hasFullThreeTierSpread ? 45 : hasDifficultySpread ? 40 : 20) +
        (hasRubricCoverage ? 35 : 15) +
        (contentClean ? 20 : 10);
  const fairnessStatus: 'pass' | 'warning' =
    hasDifficultySpread && hasRubricCoverage ? 'pass' : 'warning';
  const fairnessDetailAr = hasFullThreeTierSpread
    ? 'تدرّج كامل لمراعاة الفروق الفردية (سهل ← متوسط ← صعب) مع مرونة وإنصاف في قبول الصياغات الصحيحة.'
    : 'تدرّج عادل في الصعوبة وملاءمة نمائية مع اعتماد مبدأ الإنصاف والمرونة في قبول الصياغات اللغوية الصحيحة.';
  const fairnessDetailEn = hasFullThreeTierSpread
    ? 'Full Easy → Medium → Hard progression for individual differences with semantic-flexibility grading.'
    : 'Balanced difficulty spread, stage-appropriate phrasing, and semantic-flexibility grading rubric.';

  const dimensions: AccreditationDimensionAudit[] = [
    {
      id: 'content',
      matrixLabelAr: COMPETITION_ACCREDITATION_STANDARDS[0].matrixLabelAr,
      matrixLabelEn: COMPETITION_ACCREDITATION_STANDARDS[0].matrixLabelEn,
      indicatorAr: COMPETITION_ACCREDITATION_STANDARDS[0].matrixIndicatorAr,
      indicatorEn: COMPETITION_ACCREDITATION_STANDARDS[0].matrixIndicatorEn,
      status: contentStatus,
      score: contentScore,
      detailAr: contentDetailAr,
      detailEn: contentDetailEn,
    },
    {
      id: 'skills',
      matrixLabelAr: COMPETITION_ACCREDITATION_STANDARDS[1].matrixLabelAr,
      matrixLabelEn: COMPETITION_ACCREDITATION_STANDARDS[1].matrixLabelEn,
      indicatorAr: COMPETITION_ACCREDITATION_STANDARDS[1].matrixIndicatorAr,
      indicatorEn: COMPETITION_ACCREDITATION_STANDARDS[1].matrixIndicatorEn,
      status: skillsStatus,
      score: skillsScore,
      detailAr: skillsDetailAr,
      detailEn: skillsDetailEn,
    },
    {
      id: 'competency_situation',
      matrixLabelAr: COMPETITION_ACCREDITATION_STANDARDS[2].matrixLabelAr,
      matrixLabelEn: COMPETITION_ACCREDITATION_STANDARDS[2].matrixLabelEn,
      indicatorAr: COMPETITION_ACCREDITATION_STANDARDS[2].matrixIndicatorAr,
      indicatorEn: COMPETITION_ACCREDITATION_STANDARDS[2].matrixIndicatorEn,
      status: competencyStatus,
      score: competencyScore,
      detailAr: competencyDetailAr,
      detailEn: competencyDetailEn,
    },
    {
      id: 'formulation',
      matrixLabelAr: COMPETITION_ACCREDITATION_STANDARDS[3].matrixLabelAr,
      matrixLabelEn: COMPETITION_ACCREDITATION_STANDARDS[3].matrixLabelEn,
      indicatorAr: COMPETITION_ACCREDITATION_STANDARDS[3].matrixIndicatorAr,
      indicatorEn: COMPETITION_ACCREDITATION_STANDARDS[3].matrixIndicatorEn,
      status: formulationStatus,
      score: formulationScore,
      detailAr: formulationDetailAr,
      detailEn: formulationDetailEn,
    },
    {
      id: 'measurement',
      matrixLabelAr: COMPETITION_ACCREDITATION_STANDARDS[4].matrixLabelAr,
      matrixLabelEn: COMPETITION_ACCREDITATION_STANDARDS[4].matrixLabelEn,
      indicatorAr: COMPETITION_ACCREDITATION_STANDARDS[4].matrixIndicatorAr,
      indicatorEn: COMPETITION_ACCREDITATION_STANDARDS[4].matrixIndicatorEn,
      status: measurementStatus,
      score: measurementScore,
      detailAr: measurementDetailAr,
      detailEn: measurementDetailEn,
    },
    {
      id: 'fairness',
      matrixLabelAr: COMPETITION_ACCREDITATION_STANDARDS[5].matrixLabelAr,
      matrixLabelEn: COMPETITION_ACCREDITATION_STANDARDS[5].matrixLabelEn,
      indicatorAr: COMPETITION_ACCREDITATION_STANDARDS[5].matrixIndicatorAr,
      indicatorEn: COMPETITION_ACCREDITATION_STANDARDS[5].matrixIndicatorEn,
      status: fairnessStatus,
      score: fairnessScore,
      detailAr: fairnessDetailAr,
      detailEn: fairnessDetailEn,
    },
  ];

  const overallScore =
    dimensions.length > 0
      ? Math.round(dimensions.reduce((s, d) => s + d.score, 0) / dimensions.length)
      : 0;

  return {
    overallScore,
    isAccreditedReady:
      referenceDocumentLeakCount === 0 &&
      !hasDoctrinalSalutationIssue &&
      chainedQuestionLeakCount === 0 &&
      overallScore >= 80,
    referenceDocumentLeakCount,
    hasDoctrinalSalutationIssue,
    chainedQuestionLeakCount,
    doubleNegationCount,
    vagueVerbCount,
    bloomDistribution,
    recallPercentage,
    lowerOrderPercentage,
    higherOrderPercentage,
    estimatedExamMinutes,
    dimensions,
  };
}

/**
 * Authoritative prompt block injected into Gemini & backup AI competition generation so every
 * competition strictly obeys all 6 unified Religious + Modern Competency-Based Accreditation
 * Standards, Table of Specifications, Revised Bloom (20-30% lower / 70-80% higher),
 * and the zero-external-reference-document rule.
 */
export const COMPETITION_STANDARDS_PROMPT_BLOCK = `MANDATORY 6-PILLAR RELIGIOUS & MODERN COMPETENCY-BASED COMPETITION ACCREDITATION STANDARDS:
1. STRUCTURAL, TABLE OF SPECIFICATIONS & RELIGIOUS CONTENT (المعايير البنائية وجدول المواصفات والمنهج الديني):
   - Objective & Competency Alignment: every question MUST measure a specific operational objective or competency indicator from the approved curriculum (populate "learningOutcome" for each question).
   - Proportional Representation: distribute questions across all lesson units/strands (sacred texts, concepts & doctrine, biography/values/ethics, situational/textual analysis) according to instructional weight.
   - Maintain 100% doctrinal, Quranic, Hadith, spelling, grammar, and punctuation accuracy. Always write «صلى الله عليه وآله وسلم» exclusively for Prophet Muhammad (Twelver Shia standard).
   - CRITICAL ZERO-EXTERNAL-REFERENCE RULE (شرط إلزامي صارم): NEVER mention, cite, or allude to any uploaded text, attached teacher file, external reference document, or textbook page number ANYWHERE in the title, subtitle, scenarios, prompts, options, justifications, hints, or feedback! FORBIDDEN phrases: "بحسب النص المرفوع", "في المستند المرجعي", "وفق الملف المرفق", "من خلال النص المرفوع", "كما ورد في المصدر", "ص 14", "based on the uploaded document". Do NOT populate "pageRef".

2. COGNITIVE PROGRESSION — REVISED BLOOM HIERARCHY (تدرّج مستويات التفكير — هرم بلوم):
   - Target ratio: ~20–30% lower-order items ("remember" capped <= 20%, plus "understand") to scaffold students, and ~70–80% higher-order items ("apply", "analyze", "evaluate", "create") measuring critical thinking and problem solving.
   - Connect religious knowledge to realistic daily student behavior & values (الصدق، الأمانة، تحمّل المسؤولية، الحوار، الثبات على المبدأ).

3. COMPETENCY-BASED ASSESSMENT SITUATION (معايير الوضعية التقييمية — المقاربة بالكفايات):
   - Realism & Meaningfulness: embed applied/analytical items inside realistic daily-life problem situations ("وضعية مشكلة") meaningful to the learner.
   - Strict Question Independence (الاستقلالية وعدم الترابط): NEVER build a question on the answer/result of a previous question so one mistake never cascades into subsequent mark losses.
   - Embedded Pedagogical Stimuli (توظيف المعطيات المدمجة): when a question requires reading/analyzing a short quote, mini-table, scenario, or data excerpt, embed that stimulus self-contained INSIDE "scenarioContext" or "prompt" itself (never refer to an external uploaded file or page number).

4. LINGUISTIC, TECHNICAL CLARITY & FORMAT VARIETY (معايير الصياغة اللغوية والفنية وتنوّع الأنماط):
   - Use clear, direct, unambiguous language. STRICTLY AVOID double negatives (النفي المزدوج).
   - Use precise operational action verbs (استخرج، قارن، علّل، برهن، اقترح حلاً، حدّد، استنتج، بيّن أثر، صنّف، رتّب، قيّم). STRICTLY AVOID vague prompts like "تكلّم عن..." or "اشرح بإطلاق...".
   - Mix objective formats (single_choice, multi_select, true_false_justify, matching, categorization) with analytical/justificatory reasoning items (case_scenario, true_false_justify).

5. TIMING WITH REVIEW MARGIN, COGNITIVE MARKS & STANDARDIZED RUBRIC (الزمن وشبكة التصحيح المعيارية):
   - Calibrate "timeLimitSeconds" generously so the total exam leaves a clear review margin for students.
   - Assign higher "points" and time to higher-order Bloom questions ("analyze": 250pts/45s, "evaluate": 300pts/50s, "create": 300pts/55s, "apply": 200pts/35s) compared to lower-order recall/comprehension ("remember": 100pts/25s, "understand": 150pts/30s).
   - Write concrete, indicator-based "pedagogicalFeedback" and "justification" serving as a standardized, objective Rubric eliminating grader subjectivity.

6. FAIRNESS & INDIVIDUAL DIFFERENCES (العدالة ومراعاة الفروق الفردية):
   - Order and balance questions progressively across Easy → Medium → Hard (تدرّج من السهل إلى المتوسط فالصعب) to enable average students to succeed while distinguishing top performers.
   - Match vocabulary to student stage and reward genuine understanding and valid alternative phrasing over rote verbatim memorization.`;

export function formatAccreditationSummaryLine(
  audit: CompetitionAccreditationAudit,
  lang: AppLanguage
): string {
  const passed = audit.dimensions.filter((d) => d.status === 'pass').length;
  const totalDims = audit.dimensions.length;
  return lang === 'ar'
    ? `مصفوفة الاعتماد التربوي: ${passed}/${totalDims} أبعاد محقّقة · درجة الجاهزية ${audit.overallScore}% · بلوم (دنيا ${audit.lowerOrderPercentage}% / عليا ${audit.higherOrderPercentage}%) · خلوّ من المستندات المرجعية الخارجية: ${
        audit.referenceDocumentLeakCount === 0 ? 'متحقّق ✓' : 'يتطلّب تنظيفًا'
      }`
    : `Accreditation Matrix: ${passed}/${totalDims} dimensions passed · Readiness ${audit.overallScore}% · Bloom (Lower ${audit.lowerOrderPercentage}% / Higher ${audit.higherOrderPercentage}%) · Zero external reference mentions: ${
        audit.referenceDocumentLeakCount === 0 ? 'Verified ✓' : 'Needs cleanup'
      }`;
}
