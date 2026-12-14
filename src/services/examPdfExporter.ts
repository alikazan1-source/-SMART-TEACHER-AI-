import type { AppLanguage, QuestionBankItem } from '../types/lesson';
import {
  FlattenedQuestionItem,
  getBloomLabel,
  getDifficultyLabel,
  getQuestionTypeLabel,
} from './questionBankExporter';
import {
  formatMarksAr,
  OFFICIAL_ASSOCIATION_LOGO_PATH,
  toArabicDigits,
} from './competitionPdfExporter';
import {
  buildPdfWatermarkOverlayHtml,
  getPdfWatermarkStyles,
  resolvePdfWatermarkText,
  type PdfWatermarkConfig,
} from './pdfWatermarkService';
import { printHtmlViaHiddenIframe } from './pdfPrintCore';

export interface ExamQuestionSelection {
  uid: string;
  item: FlattenedQuestionItem;
  points: number;
  subBreakdown?: string;
}

export interface ExamHeaderConfig {
  associationName: string;
  departmentName: string;
  schoolName: string;
  examTitle: string;
  examTitleAnswerKey: string;
  topicTitle: string;
  subject: string;
  grade: string;
  semester: string;
  date: string;
  examDuration: string;
  teacherName: string;
  instructions: string;
  showBloomInKey: boolean;
  showAssociationLogo: boolean;
  associationLogoUrl: string;
  secondarySchoolLogoUrl?: string;
  showBaremeSummaryTable: boolean;
  watermark?: PdfWatermarkConfig;
}

export type ExamVersionMode = 'student' | 'answer_key' | 'both';
export type ExamFormVariant = 'A' | 'B' | 'A_AND_B';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function deterministicShuffle<T>(arr: T[], rand: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  if (copy.length >= 2 && copy.every((item, idx) => item === arr[idx])) {
    // Guarantee Form B order visibly differs from Form A whenever section has >= 2 items
    const first = copy.shift()!;
    copy.push(first);
  }
  return copy;
}

function remapMcqOptionsForFormB(
  question: QuestionBankItem,
  rand: () => number
): QuestionBankItem {
  if (question.type !== 'mcq' || !Array.isArray(question.options) || question.options.length < 2) {
    return question;
  }
  const origOptions = question.options.map((opt) => String(opt));
  const indexed = origOptions.map((text, idx) => ({ text, idx }));
  const shuffled = deterministicShuffle(indexed, rand);

  // Remap answer if it was specified by letter ('أ'/'ب'/'ج'/'د' or 'A'/'B'/'C'/'D')
  let nextAnswer = question.answer;
  const trimmedAns = String(question.answer || '').trim();
  const arLetterIdx = OPTION_LETTERS_AR.indexOf(trimmedAns);
  const enLetterIdx = OPTION_LETTERS_EN.indexOf(trimmedAns.toUpperCase());
  if (arLetterIdx >= 0 && arLetterIdx < origOptions.length) {
    const newPos = shuffled.findIndex((entry) => entry.idx === arLetterIdx);
    if (newPos >= 0 && newPos < OPTION_LETTERS_AR.length) {
      nextAnswer = OPTION_LETTERS_AR[newPos];
    }
  } else if (enLetterIdx >= 0 && enLetterIdx < origOptions.length) {
    const newPos = shuffled.findIndex((entry) => entry.idx === enLetterIdx);
    if (newPos >= 0 && newPos < OPTION_LETTERS_EN.length) {
      nextAnswer = OPTION_LETTERS_EN[newPos];
    }
  }

  return {
    ...question,
    options: shuffled.map((entry) => entry.text),
    answer: nextAnswer,
  };
}

/**
 * Generates an equivalent Exam Form B with shuffled question order within each
 * question type and shuffled MCQ options while preserving exact point totals,
 * per-lesson weight, and accurate answer keys.
 */
export function createEquivalentFormBSelections(
  selections: ExamQuestionSelection[],
  seed: number = 2026
): ExamQuestionSelection[] {
  const rand = mulberry32(seed || 2026);
  const byType = new Map<QuestionBankItem['type'], ExamQuestionSelection[]>();
  for (const sel of selections) {
    const type = sel.item.question.type;
    const list = byType.get(type) || [];
    list.push(sel);
    byType.set(type, list);
  }

  const out: ExamQuestionSelection[] = [];
  for (const type of SECTION_ORDER) {
    const list = byType.get(type);
    if (!list || list.length === 0) continue;
    const shuffledItems = deterministicShuffle(list, rand);
    for (const sel of shuffledItems) {
      const nextQuestion = remapMcqOptionsForFormB(sel.item.question, rand);
      out.push({
        ...sel,
        item: {
          ...sel.item,
          question: nextQuestion,
        },
      });
    }
  }
  return out;
}

export function applyFormLabelToConfig(
  config: ExamHeaderConfig,
  formCode: 'A' | 'B',
  lang: AppLanguage
): ExamHeaderConfig {
  const suffixAr = formCode === 'A' ? ' (نموذج أ)' : ' (نموذج ب)';
  const suffixEn = formCode === 'A' ? ' (Form A)' : ' (Form B)';
  const suffix = lang === 'ar' ? suffixAr : suffixEn;
  const cleanTitle = (config.examTitle || '').replace(/\s*\((?:نموذج\s*[أب]|Form\s*[AB])\)\s*$/i, '');
  const cleanKeyTitle = (config.examTitleAnswerKey || '').replace(
    /\s*\((?:نموذج\s*[أب]|Form\s*[AB])\)\s*$/i,
    ''
  );
  return {
    ...config,
    examTitle: `${cleanTitle}${suffix}`,
    examTitleAnswerKey: `${cleanKeyTitle}${suffix}`,
  };
}

const ARABIC_ORDINALS = [
  'الأوّل',
  'الثاني',
  'الثالث',
  'الرابع',
  'الخامس',
  'السادس',
];

const OPTION_LETTERS_AR = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];
const OPTION_LETTERS_EN = ['A', 'B', 'C', 'D', 'E', 'F'];

const SECTION_ORDER: QuestionBankItem['type'][] = [
  'true_false',
  'mcq',
  'fill_blank',
  'short_answer',
];

const SECTION_INSTRUCTIONS: Record<
  QuestionBankItem['type'],
  { ar: string; en: string }
> = {
  true_false: {
    ar: 'ضع علامة (✓) أمام العبارة الصحيحة وعلامة (✗) أمام العبارة الخاطئة، مع تصحيح الخطأ إن وُجد:',
    en: 'Mark (✓) for True and (✗) for False, and correct any false statement:',
  },
  mcq: {
    ar: 'اختر الإجابة الصحيحة الوحيدة لكلّ فقرة ممّا يلي:',
    en: 'Select the single correct answer for each item below:',
  },
  fill_blank: {
    ar: 'أكمل الفراغات الآتية بما يناسبها بدقّة:',
    en: 'Fill in each blank accurately with the appropriate term or phrase:',
  },
  short_answer: {
    ar: 'أجب بوضوح واختصار عمّا يلي:',
    en: 'Answer each of the following questions clearly and concisely:',
  },
};

function escapeHtml(text: string | number | undefined | null): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function roundQuarter(val: number): number {
  return Math.round(val * 4) / 4;
}

function detectTrueFalsePolarity(answer: string): 'true' | 'false' {
  const norm = String(answer || '').trim().toLowerCase();
  if (
    norm.startsWith('خطأ') ||
    norm.startsWith('خاطئ') ||
    norm.includes('عبارة خاطئة') ||
    norm.includes('غير صحيح') ||
    norm.startsWith('false') ||
    norm === 'f' ||
    norm === '✗' ||
    norm === '×' ||
    norm === 'x' ||
    norm === 'no' ||
    norm === 'لا'
  ) {
    return 'false';
  }
  return 'true';
}

export function defaultExamSubBreakdown(
  item: FlattenedQuestionItem,
  points: number,
  lang: AppLanguage
): string {
  const isRtl = lang === 'ar';
  const cleanMarks = roundQuarter(points);
  const q = item.question;

  if (!isRtl) {
    if (q.type === 'true_false') {
      const polarity = detectTrueFalsePolarity(q.answer);
      if (polarity === 'false') {
        const signMark = cleanMarks >= 2 ? 1 : 0.5;
        const corrMark = Math.max(0, roundQuarter(cleanMarks - signMark));
        return `${signMark} pt sign + ${corrMark} pts correction`;
      }
      return `${cleanMarks} pts for correct sign`;
    }
    return `${cleanMarks} ${cleanMarks === 1 ? 'pt' : 'pts'}`;
  }

  if (q.type === 'true_false') {
    const polarity = detectTrueFalsePolarity(q.answer);
    if (polarity === 'false') {
      const signMark = cleanMarks >= 2 ? 1 : 0.5;
      const corrMark = Math.max(0, roundQuarter(cleanMarks - signMark));
      return corrMark > 0
        ? `${formatMarksAr(signMark)} للإشارة + ${formatMarksAr(corrMark)} للتصحيح`
        : `${formatMarksAr(signMark)} للإشارة`;
    }
    return `${formatMarksAr(cleanMarks)} للإشارة الصحيحة`;
  }
  if (q.type === 'mcq') {
    return `${formatMarksAr(cleanMarks)} للاختيار الصحيح`;
  }
  if (q.type === 'fill_blank') {
    return `${formatMarksAr(cleanMarks)} للإكمال الصحيح`;
  }
  return `${formatMarksAr(cleanMarks)} للإجابة التامة الواضحة`;
}

/**
 * Scales selected exam questions cleanly to hit an exact target total (e.g., 10, 20, 30, 40)
 * in crisp 0.5-mark increments weighted by question type and difficulty.
 */
export function autoScaleExamSelections(
  selections: ExamQuestionSelection[],
  targetTotal: number,
  lang: AppLanguage
): ExamQuestionSelection[] {
  if (selections.length === 0) return selections;

  const weights = selections.map((sel) => {
    const q = sel.item.question;
    const typeWeight =
      q.type === 'short_answer'
        ? 2.2
        : q.type === 'true_false' && detectTrueFalsePolarity(q.answer) === 'false'
        ? 1.5
        : q.type === 'fill_blank'
        ? 1.25
        : 1.0;
    const diffBoost = q.difficulty === 'hard' ? 1.25 : q.difficulty === 'medium' ? 1.1 : 1.0;
    return typeWeight * diffBoost;
  });

  const weightSum = weights.reduce((a, b) => a + b, 0) || 1;
  const totalUnits = Math.max(selections.length, Math.round(targetTotal * 2));
  const rawUnits = weights.map((w) => (w / weightSum) * totalUnits);
  const floorUnits = rawUnits.map((u) => Math.max(1, Math.floor(u)));

  let currentUnits = floorUnits.reduce((a, b) => a + b, 0);
  if (currentUnits < totalUnits) {
    const order = rawUnits
      .map((u, i) => ({ i, frac: u - Math.floor(u) }))
      .sort((a, b) => b.frac - a.frac);
    let idx = 0;
    while (currentUnits < totalUnits) {
      floorUnits[order[idx % order.length].i] += 1;
      currentUnits += 1;
      idx += 1;
    }
  } else if (currentUnits > totalUnits) {
    const order = floorUnits
      .map((u, i) => ({ i, u }))
      .sort((a, b) => b.u - a.u);
    let idx = 0;
    while (currentUnits > totalUnits && idx < order.length * 4) {
      const targetIdx = order[idx % order.length].i;
      if (floorUnits[targetIdx] > 1) {
        floorUnits[targetIdx] -= 1;
        currentUnits -= 1;
      }
      idx += 1;
    }
  }

  return selections.map((sel, idx) => {
    const nextPoints = floorUnits[idx] / 2;
    return {
      ...sel,
      points: nextPoints,
      subBreakdown: defaultExamSubBreakdown(sel.item, nextPoints, lang),
    };
  });
}

export interface LessonMarksBreakdownItem {
  projectId: string;
  projectTitle: string;
  questionCount: number;
  marks: number;
  weightPct: number;
}

/**
 * Summarizes total questions, marks, and percentage weight contributed by each lesson in the exam.
 */
export function computeLessonMarksDistribution(
  selections: ExamQuestionSelection[]
): LessonMarksBreakdownItem[] {
  const totalMarks = roundQuarter(
    selections.reduce((sum, s) => sum + (Number(s.points) || 0), 0)
  );
  const byProject = new Map<string, { title: string; count: number; marks: number }>();
  for (const sel of selections) {
    const pid = sel.item.projectId;
    const prev = byProject.get(pid);
    if (prev) {
      prev.count += 1;
      prev.marks = roundQuarter(prev.marks + (Number(sel.points) || 0));
    } else {
      byProject.set(pid, {
        title: sel.item.projectTitle,
        count: 1,
        marks: roundQuarter(Number(sel.points) || 0),
      });
    }
  }
  return Array.from(byProject.entries()).map(([projectId, data]) => ({
    projectId,
    projectTitle: data.title,
    questionCount: data.count,
    marks: data.marks,
    weightPct: totalMarks > 0 ? Math.round((data.marks / totalMarks) * 100) : 0,
  }));
}

export interface BalancedMultiLessonExamOptions {
  targetQuestionCount: number;
  targetTotalMarks: number;
  lang: AppLanguage;
}

/**
 * Stratified round-robin assembler for Monthly / Term exams across 2–6+ lessons.
 * Guarantees balanced coverage across EVERY chosen lesson while diversifying Bloom levels
 * and question types, then scales marks cleanly to the requested total (e.g. /20, /30, /40, /50).
 */
export function assembleBalancedMultiLessonExam(
  pool: Array<{ uid: string; item: FlattenedQuestionItem }>,
  options: BalancedMultiLessonExamOptions
): ExamQuestionSelection[] {
  if (pool.length === 0) return [];
  const targetCount = Math.max(1, Math.min(pool.length, Math.round(options.targetQuestionCount)));

  // Group candidate questions by source lesson and sort each lesson's bucket to interleave Bloom & types
  const lessonOrder: string[] = [];
  const byLesson = new Map<string, Array<{ uid: string; item: FlattenedQuestionItem }>>();
  for (const entry of pool) {
    const pid = entry.item.projectId;
    if (!byLesson.has(pid)) {
      lessonOrder.push(pid);
      byLesson.set(pid, []);
    }
    byLesson.get(pid)!.push(entry);
  }

  const picked: ExamQuestionSelection[] = [];
  const pickedUids = new Set<string>();
  const bloomUsage = new Map<string, number>();
  const typeUsage = new Map<string, number>();

  // Round-robin across lessons so every selected lesson gets equal representation
  let safety = 0;
  while (picked.length < targetCount && safety < targetCount * 4) {
    safety += 1;
    let addedInPass = false;

    for (const pid of lessonOrder) {
      if (picked.length >= targetCount) break;
      const remaining = (byLesson.get(pid) || []).filter((e) => !pickedUids.has(e.uid));
      if (remaining.length === 0) continue;

      // Pick the candidate from this lesson that maximizes Bloom & Question-Type diversity
      remaining.sort((a, b) => {
        const scoreA =
          (bloomUsage.get(a.item.bloomKey) || 0) * 2 +
          (typeUsage.get(a.item.question.type) || 0) * 1.5;
        const scoreB =
          (bloomUsage.get(b.item.bloomKey) || 0) * 2 +
          (typeUsage.get(b.item.question.type) || 0) * 1.5;
        return scoreA - scoreB;
      });

      const best = remaining[0];
      pickedUids.add(best.uid);
      bloomUsage.set(best.item.bloomKey, (bloomUsage.get(best.item.bloomKey) || 0) + 1);
      typeUsage.set(best.item.question.type, (typeUsage.get(best.item.question.type) || 0) + 1);
      picked.push({
        uid: best.uid,
        item: best.item,
        points: best.item.question.type === 'short_answer' ? 3 : 2,
      });
      addedInPass = true;
    }

    if (!addedInPass) break;
  }

  return autoScaleExamSelections(picked, options.targetTotalMarks, options.lang);
}

interface GroupedExamSection {
  type: QuestionBankItem['type'];
  instructionAr: string;
  instructionEn: string;
  selections: ExamQuestionSelection[];
  sectionMarks: number;
}

function groupExamSelections(selections: ExamQuestionSelection[]): GroupedExamSection[] {
  const byType = new Map<QuestionBankItem['type'], ExamQuestionSelection[]>();
  selections.forEach((sel) => {
    const list = byType.get(sel.item.question.type) || [];
    list.push(sel);
    byType.set(sel.item.question.type, list);
  });

  const sections: GroupedExamSection[] = [];
  for (const t of SECTION_ORDER) {
    const list = byType.get(t);
    if (!list || list.length === 0) continue;
    const sectionMarks = roundQuarter(
      list.reduce((sum, s) => sum + (Number(s.points) || 0), 0)
    );
    sections.push({
      type: t,
      instructionAr: SECTION_INSTRUCTIONS[t].ar,
      instructionEn: SECTION_INSTRUCTIONS[t].en,
      selections: list,
      sectionMarks,
    });
  }
  return sections;
}

function getOfficialExamStyles(isRtl: boolean): string {
  const fontStack = isRtl
    ? "'Tajawal', 'Cairo', 'Amiri', 'Segoe UI', Tahoma, sans-serif"
    : "'Plus Jakarta Sans', 'Segoe UI', Tahoma, sans-serif";

  return `
    * { box-sizing: border-box; }
    @page { size: A4 portrait; margin: 12mm; }
    html, body {
      margin: 0;
      padding: 0;
      background: #FFFFFF;
      color: #1A2421;
      font-family: ${fontStack};
      direction: ${isRtl ? 'rtl' : 'ltr'};
      text-align: ${isRtl ? 'right' : 'left'};
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .ex-doc-sheet {
      width: 100%;
      max-width: 794px;
      margin: 0 auto;
      background: #FFFFFF;
      padding: 16px 22px 14px;
      font-size: 12px;
      line-height: 1.55;
      color: #1A2421;
    }
    .ex-page-break {
      page-break-before: always;
      break-before: page;
      margin-top: 22px;
      border-top: 2px dashed #CBD5E1;
      padding-top: 20px;
    }
    @media print {
      .ex-doc-sheet { padding: 0; max-width: none; }
      .ex-page-break { margin-top: 0; border-top: 0; padding-top: 0; }
    }

    /* Official Header Box matching Lebanese Religious Education Association template */
    .ex-header-box {
      display: grid;
      grid-template-columns: 86px 1fr 86px;
      align-items: center;
      gap: 10px;
      border: 1.5px solid #14532D;
      border-radius: 6px;
      padding: 7px 12px;
      margin-bottom: 7px;
      background: #FFFFFF;
    }
    .ex-logo-col {
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 62px;
    }
    .ex-logo {
      max-width: 72px;
      max-height: 64px;
      width: auto;
      height: auto;
      object-fit: contain;
    }
    .ex-logo-spacer {
      width: 64px;
      height: 64px;
    }
    .ex-center-col {
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 1px;
    }
    .ex-org-main {
      font-size: 15px;
      font-weight: 800;
      color: #14532D;
      line-height: 1.28;
    }
    .ex-org-sub {
      font-size: 12.5px;
      font-weight: 700;
      color: #1E3A2A;
      line-height: 1.25;
    }
    .ex-org-school {
      font-size: 12px;
      font-weight: 700;
      color: #1E3A2A;
      line-height: 1.25;
    }
    .ex-title-badge {
      margin-top: 4px;
      background: #EDF7F0;
      border: 1.2px solid #14532D;
      border-radius: 6px;
      padding: 2px 16px;
      font-size: 12.5px;
      font-weight: 800;
      color: #14532D;
    }

    /* Student & Exam Metadata Table */
    .ex-meta-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 7px;
      border: 1.4px solid #14532D;
      font-size: 11.5px;
    }
    .ex-meta-table td {
      border: 1px solid #14532D;
      padding: 4px 8px;
      vertical-align: middle;
    }
    .ex-meta-name { width: 48%; }
    .ex-meta-date { width: 29%; }
    .ex-meta-score {
      width: 23%;
      background: #F0F8F2;
      text-align: center;
    }
    .ex-score-label {
      font-size: 11px;
      font-weight: 700;
      color: #14532D;
      margin-bottom: 1px;
    }
    .ex-score-val {
      font-size: 14px;
      font-weight: 800;
      color: #14532D;
      font-variant-numeric: tabular-nums;
    }
    .ex-dots {
      color: #64748B;
      letter-spacing: 0.4px;
    }

    /* Topic & Instructions Strip */
    .ex-topic-bar {
      background: #F0F8F2;
      border: 1.2px solid #14532D;
      border-radius: 5px;
      padding: 5px 12px;
      text-align: center;
      font-size: 13px;
      font-weight: 800;
      color: #14532D;
      margin-bottom: 7px;
    }
    .ex-instructions-bar {
      background: #F8FBF9;
      border: 1px solid #C5DDD0;
      border-radius: 5px;
      padding: 4px 10px;
      font-size: 11.2px;
      color: #334155;
      margin-bottom: 8px;
    }

    /* Official Section Bar */
    .ex-section-block {
      margin-bottom: 9px;
    }
    .ex-section-block:last-child {
      margin-bottom: 0;
    }
    .ex-sec-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      background: #EDF7F0;
      border: 1px solid #C5DDD0;
      ${isRtl ? 'border-right: 4px solid #14532D;' : 'border-left: 4px solid #14532D;'}
      padding: 5px 10px;
      margin-bottom: 5px;
      break-after: avoid;
      page-break-after: avoid;
    }
    .ex-sec-bar-cont {
      background: #F6FBF8;
      padding: 3px 10px;
      margin-bottom: 4px;
    }
    .ex-sec-bar-cont .ex-sec-title {
      font-size: 11.2px;
    }
    .ex-sec-title {
      font-size: 12px;
      font-weight: 700;
      color: #14532D;
      flex: 1;
    }
    .ex-sec-marks {
      font-size: 11.5px;
      font-weight: 800;
      color: #14532D;
      white-space: nowrap;
      flex-shrink: 0;
    }

    /* Official Forest-Green Table (True/False & Barème Summary) */
    .ex-tf-table {
      width: 100%;
      border-collapse: collapse;
      border: 1.2px solid #14532D;
      font-size: 11.6px;
      margin-bottom: 4px;
    }
    .ex-tf-table thead {
      display: table-header-group;
    }
    .ex-tf-table th {
      background: #14532D;
      color: #FFFFFF;
      font-weight: 700;
      padding: 5px 7px;
      border: 1px solid #14532D;
    }
    .ex-tf-table td {
      border: 1px solid #B7D2C3;
      padding: 5px 8px;
      vertical-align: top;
    }
    .ex-tf-table tr {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .ex-col-num {
      text-align: center;
      font-weight: 800;
      color: #14532D;
      vertical-align: middle !important;
    }
    .ex-col-stmt {
      text-align: ${isRtl ? 'right' : 'left'};
    }
    .ex-col-sign {
      text-align: center;
      vertical-align: middle !important;
    }
    .ex-stmt-text {
      font-weight: 600;
      color: #111827;
      margin-bottom: 3px;
    }
    .ex-corr-line {
      font-size: 11.2px;
      color: #374151;
    }
    .ex-corr-lbl {
      font-weight: 700;
      color: #14532D;
      margin-inline-end: 4px;
    }
    .ex-empty-sign {
      font-size: 12.5px;
      color: #475569;
      font-weight: 700;
    }

    /* Crimson Answer Key & Barème Ink */
    .ex-red-strong { color: #A61C1C; font-weight: 800; }
    .ex-red-sign { color: #A61C1C; font-weight: 800; font-size: 13.5px; }
    .ex-red-text { color: #A61C1C; font-weight: 700; }
    .ex-red-sub { color: #A61C1C; font-size: 10.6px; font-weight: 700; margin-top: 1px; }

    /* Numbered Items (Block layout so native browser print paginates consecutively between questions) */
    .ex-items-list {
      display: block;
    }
    .ex-q-item {
      padding: 5px 7px;
      margin-bottom: 4px;
      border-bottom: 1px dashed #CBD5E1;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .ex-q-item:last-child {
      border-bottom: 0;
      margin-bottom: 0;
    }
    .ex-q-stem {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 5px;
      margin-bottom: 4px;
    }
    .ex-q-num {
      font-weight: 800;
      color: #14532D;
    }
    .ex-q-text {
      font-weight: 700;
      color: #111827;
      flex: 1;
    }
    .ex-q-marks {
      font-size: 11px;
      font-weight: 700;
      color: #14532D;
    }
    .ex-opts-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 4px 12px;
      padding-inline-start: 12px;
    }
    .ex-opt-item {
      display: flex;
      align-items: baseline;
      gap: 5px;
      font-size: 11.6px;
      color: #1F2937;
      padding: 2px 5px;
      border-radius: 4px;
    }
    .ex-opt-correct {
      color: #A61C1C;
      font-weight: 800;
      background: #FEF2F2;
      border: 1px solid #FECACA;
    }
    .ex-opt-box {
      font-weight: 800;
      font-size: 12px;
    }
    .ex-opt-letter {
      font-weight: 800;
      color: #14532D;
    }
    .ex-opt-correct .ex-opt-letter { color: #A61C1C; }
    .ex-dot-line {
      border-bottom: 1px dotted #94A3B8;
      height: 19px;
      margin-top: 3px;
      margin-inline-start: 12px;
    }
    .ex-key-answer-line {
      margin-top: 4px;
      padding-inline-start: 12px;
      font-size: 11.6px;
      color: #A61C1C;
      font-weight: 700;
      line-height: 1.5;
    }
    .ex-key-note {
      margin-top: 3px;
      padding-inline-start: 12px;
      font-size: 11px;
      color: #7F1D1D;
      font-weight: 600;
    }
    .ex-key-meta {
      margin-top: 2px;
      padding-inline-start: 12px;
      font-size: 10px;
      color: #64748B;
    }
    .ex-total-row td {
      background: #EDF7F0;
      font-weight: 800;
      color: #14532D;
    }

    /* Official Footer */
    .ex-footer {
      margin-top: 10px;
      padding-top: 6px;
      border-top: 1px solid #C5DDD0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 10.5px;
      color: #475569;
    }
  `;
}

function buildOfficialExamHeaderHtml(
  config: ExamHeaderConfig,
  totalPoints: number,
  isAnswerKey: boolean,
  isRtl: boolean,
  resolvedAssocLogo: string,
  resolvedSchoolLogo: string
): string {
  const assocName = config.associationName?.trim() || 'جمعية التعليم الديني الإسلامي';
  const deptName = config.departmentName?.trim() || 'دائرة التربية الدينية في بيروت';
  const schoolName = config.schoolName?.trim() || '';
  const subjectText = config.subject?.trim() || (isRtl ? 'التربية الدينية' : 'Religious Education');

  const badgeTitle = isAnswerKey
    ? config.examTitleAnswerKey?.trim() ||
      (isRtl
        ? `أسس تصحيح الاختبار والباريم في ${subjectText}`
        : `Answer Key & Barème — ${subjectText}`)
    : config.examTitle?.trim() ||
      (isRtl ? `الاختبار الجزئي في ${subjectText}` : `Assessment Exam — ${subjectText}`);

  const totalStr = isRtl ? toArabicDigits(roundQuarter(totalPoints)) : String(roundQuarter(totalPoints));

  const assocLogoMarkup =
    config.showAssociationLogo !== false && resolvedAssocLogo
      ? `<img src="${escapeHtml(resolvedAssocLogo)}" alt="${escapeHtml(assocName)}" class="ex-logo" />`
      : `<div class="ex-logo-spacer"></div>`;

  const schoolLogoMarkup = resolvedSchoolLogo
    ? `<img src="${escapeHtml(resolvedSchoolLogo)}" alt="${escapeHtml(schoolName || 'School Logo')}" class="ex-logo" />`
    : `<div class="ex-logo-spacer"></div>`;

  const nameCellContent = isAnswerKey
    ? `<span class="ex-red-strong">${isRtl ? 'نموذج التصحيح والباريم' : 'Answer Key & Barème'}</span>`
    : `<span class="ex-dots">..................................................</span>`;

  const gradeParts = [config.grade?.trim(), config.semester?.trim()].filter(Boolean).join(' — ');
  const gradeCellContent = gradeParts
    ? `${escapeHtml(gradeParts)} <span class="ex-dots">..................</span>`
    : `<span class="ex-dots">..................................................</span>`;

  const dateText = config.date?.trim()
    ? config.date.trim()
    : isRtl
    ? '.... - .... - ......'
    : '.... / .... / ......';

  const durationText =
    config.examDuration?.trim() || (isRtl ? '٤٥ دقيقة' : '45 minutes');

  const scoreValue = isAnswerKey
    ? `${totalStr} / ${totalStr}`
    : isRtl
    ? `${totalStr} / _____`
    : `_____ / ${totalStr}`;

  const topicText =
    config.topicTitle?.trim() ||
    [config.subject?.trim(), config.semester?.trim()].filter(Boolean).join(' — ') ||
    (isRtl ? 'اختبار شامل' : 'Comprehensive Assessment');

  return `
    <div class="ex-header-box">
      <div class="ex-logo-col">${assocLogoMarkup}</div>
      <div class="ex-center-col">
        <div class="ex-org-main">${escapeHtml(assocName)}</div>
        ${deptName ? `<div class="ex-org-sub">${escapeHtml(deptName)}</div>` : ''}
        ${schoolName ? `<div class="ex-org-school">${escapeHtml(schoolName)}</div>` : ''}
        <div class="ex-title-badge">${escapeHtml(badgeTitle)}</div>
      </div>
      <div class="ex-logo-col">${schoolLogoMarkup}</div>
    </div>

    <table class="ex-meta-table">
      <tbody>
        <tr>
          <td class="ex-meta-name">
            <strong>${isRtl ? 'الاسم والشهرة:' : 'Student Name:'}</strong> ${nameCellContent}
          </td>
          <td class="ex-meta-date">
            <strong>${isRtl ? 'التاريخ:' : 'Date:'}</strong> ${escapeHtml(dateText)}
          </td>
          <td class="ex-meta-score" rowspan="2">
            <div class="ex-score-label">${isRtl ? 'العلامة المستحقة' : 'Score'}</div>
            <div class="ex-score-val">${escapeHtml(scoreValue)}</div>
          </td>
        </tr>
        <tr>
          <td>
            <strong>${isRtl ? 'الصف والشعبة:' : 'Grade & Section:'}</strong> ${gradeCellContent}
          </td>
          <td>
            <strong>${isRtl ? 'المدّة:' : 'Duration:'}</strong> ${escapeHtml(durationText)}
          </td>
        </tr>
      </tbody>
    </table>

    <div class="ex-topic-bar">
      <strong>${isRtl ? 'الموضوع:' : 'Topic:'}</strong> ${escapeHtml(topicText)}
    </div>

    ${
      !isAnswerKey && config.instructions?.trim()
        ? `<div class="ex-instructions-bar"><strong>${isRtl ? 'توجيهات:' : 'Instructions:'}</strong> ${escapeHtml(config.instructions)}</div>`
        : ''
    }
  `;
}

function buildSectionBarHtml(
  section: GroupedExamSection,
  sectionIndex: number,
  isRtl: boolean,
  isContinuation = false
): string {
  const ordinal = isRtl
    ? `السؤال ${ARABIC_ORDINALS[sectionIndex] || toArabicDigits(sectionIndex + 1)}`
    : `Section ${sectionIndex + 1}`;

  if (isContinuation) {
    const contLabel = isRtl ? `تابع ${ordinal}` : `${ordinal} (continued)`;
    return `
      <div class="ex-sec-bar ex-sec-bar-cont">
        <div class="ex-sec-title"><strong>${escapeHtml(contLabel)}</strong></div>
      </div>
    `;
  }

  const instruction = isRtl ? section.instructionAr : section.instructionEn;
  const sectionMarksLabel = isRtl
    ? `(${formatMarksAr(section.sectionMarks)})`
    : `(${section.sectionMarks} pts)`;

  return `
    <div class="ex-sec-bar">
      <div class="ex-sec-title"><strong>${escapeHtml(ordinal)}:</strong> ${escapeHtml(instruction)}</div>
      <div class="ex-sec-marks">${escapeHtml(sectionMarksLabel)}</div>
    </div>
  `;
}

function buildExamTrueFalseTableHeadHtml(isRtl: boolean): string {
  return `
    <thead>
      <tr>
        <th style="width:7%; text-align:center;">#</th>
        <th style="width:75%; text-align:center;">${isRtl ? 'العبارة والتصحيح' : 'Statement & Correction'}</th>
        <th style="width:18%; text-align:center;">${isRtl ? 'الإشارة' : 'Mark'}</th>
      </tr>
    </thead>
  `;
}

function buildExamTrueFalseRowHtml(
  sel: ExamQuestionSelection,
  idx: number,
  isAnswerKey: boolean,
  config: ExamHeaderConfig,
  lang: AppLanguage
): string {
  const isRtl = lang === 'ar';
  const q = sel.item.question;
  const m = roundQuarter(Number(sel.points) || 2);
  const isFalse = detectTrueFalsePolarity(q.answer) === 'false';
  const signMark = isFalse ? (m >= 2 ? 1 : 0.5) : m;
  const corrMark = isFalse ? Math.max(0, roundQuarter(m - signMark)) : 0;

  const signCell = isAnswerKey
    ? `<div class="ex-red-sign">( ${isFalse ? '✗' : '✓'} )</div>
       <div class="ex-red-sub">(${escapeHtml(isRtl ? formatMarksAr(signMark) : `${signMark} pt`)})</div>`
    : `<div class="ex-empty-sign">( &nbsp;&nbsp;&nbsp;&nbsp; )</div>`;

  const correctionText = q.explanation?.trim() || q.answer?.trim() || '';
  const correctionLine = isAnswerKey
    ? isFalse
      ? `<div class="ex-corr-line">
          <span class="ex-corr-lbl">${isRtl ? 'التصحيح:' : 'Correction:'}</span>
          <span class="ex-red-text">${escapeHtml(correctionText)}</span>
          ${
            corrMark > 0
              ? ` <span class="ex-red-sub">(${escapeHtml(
                  isRtl ? formatMarksAr(corrMark) : `${corrMark} pts`
                )})</span>`
              : ''
          }
        </div>`
      : `<div class="ex-corr-line">
          <span class="ex-corr-lbl">${isRtl ? 'التصحيح:' : 'Correction:'}</span>
          <span class="ex-dots">..............................................................................</span>
        </div>`
    : `<div class="ex-corr-line">
        <span class="ex-corr-lbl">${isRtl ? 'التصحيح:' : 'Correction:'}</span>
        <span class="ex-dots">..............................................................................</span>
      </div>`;

  const bloomMeta =
    isAnswerKey && config.showBloomInKey
      ? `<div style="margin-top:3px; font-size:10px; color:#64748B;">${escapeHtml(
          sel.item.projectTitle
        )} · ${escapeHtml(getBloomLabel(sel.item.bloomKey, lang))} · ${escapeHtml(
          getDifficultyLabel(q.difficulty, lang)
        )}</div>`
      : '';

  return `
    <tr>
      <td class="ex-col-num">${escapeHtml(isRtl ? toArabicDigits(idx + 1) : String(idx + 1))}</td>
      <td class="ex-col-stmt">
        <div class="ex-stmt-text">${escapeHtml(q.question)}</div>
        ${correctionLine}
        ${bloomMeta}
      </td>
      <td class="ex-col-sign">${signCell}</td>
    </tr>
  `;
}

function buildTrueFalseSectionHtml(
  section: GroupedExamSection,
  sectionIndex: number,
  isAnswerKey: boolean,
  config: ExamHeaderConfig,
  lang: AppLanguage
): string {
  const isRtl = lang === 'ar';
  const rows = section.selections
    .map((sel, idx) => buildExamTrueFalseRowHtml(sel, idx, isAnswerKey, config, lang))
    .join('');

  return `
    <div class="ex-section-block">
      ${buildSectionBarHtml(section, sectionIndex, isRtl, false)}
      <table class="ex-tf-table">
        ${buildExamTrueFalseTableHeadHtml(isRtl)}
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
}

function buildNumberedItemHtml(
  sel: ExamQuestionSelection,
  idx: number,
  isAnswerKey: boolean,
  config: ExamHeaderConfig,
  lang: AppLanguage
): string {
  const isRtl = lang === 'ar';
  const letters = isRtl ? OPTION_LETTERS_AR : OPTION_LETTERS_EN;
  const q = sel.item.question;
  const m = roundQuarter(Number(sel.points) || 2);
  const subText = sel.subBreakdown?.trim() || defaultExamSubBreakdown(sel.item, m, lang);
  const numLabel = isRtl ? `${toArabicDigits(idx + 1)}-` : `${idx + 1}.`;
  const marksInline = isRtl
    ? `(${formatMarksAr(m)}${isAnswerKey && subText && subText !== formatMarksAr(m) ? ` — ${subText}` : ''})`
    : `(${m} pts${isAnswerKey && subText ? ` — ${subText}` : ''})`;

  let bodyHtml = '';

  if (q.type === 'mcq' && q.options && q.options.length > 0) {
    const normalizedAnswer = (q.answer || '').trim().toLowerCase();
    bodyHtml = `<div class="ex-opts-grid">
      ${q.options
        .map((opt, oi) => {
          const optNorm = opt.trim().toLowerCase();
          const isRight =
            isAnswerKey &&
            normalizedAnswer.length > 0 &&
            (optNorm === normalizedAnswer ||
              normalizedAnswer.includes(optNorm) ||
              optNorm.includes(normalizedAnswer));
          return `
            <div class="ex-opt-item ${isRight ? 'ex-opt-correct' : ''}">
              <span class="ex-opt-box">${isRight ? '✓' : '○'}</span>
              <span class="ex-opt-letter">${escapeHtml(letters[oi] || String(oi + 1))}-</span>
              <span>${escapeHtml(opt)}</span>
            </div>
          `;
        })
        .join('')}
    </div>`;

    if (isAnswerKey && q.explanation?.trim()) {
      bodyHtml += `<div class="ex-key-note"><strong>${isRtl ? 'التوضيح التربوي:' : 'Rationale:'}</strong> ${escapeHtml(q.explanation)}</div>`;
    }
  } else if (q.type === 'fill_blank') {
    bodyHtml = isAnswerKey
      ? `<div class="ex-key-answer-line">${escapeHtml(q.answer)}</div>${
          q.explanation?.trim()
            ? `<div class="ex-key-note"><strong>${isRtl ? 'التوضيح:' : 'Note:'}</strong> ${escapeHtml(q.explanation)}</div>`
            : ''
        }`
      : `<div class="ex-dot-line"></div>`;
  } else {
    // short_answer
    bodyHtml = isAnswerKey
      ? `<div class="ex-key-answer-line">${escapeHtml(q.answer)}</div>${
          q.explanation?.trim()
            ? `<div class="ex-key-note"><strong>${isRtl ? 'معيار التصحيح:' : 'Rubric Note:'}</strong> ${escapeHtml(q.explanation)}</div>`
            : ''
        }`
      : `<div class="ex-dot-line"></div><div class="ex-dot-line"></div>`;
  }

  const keyMeta =
    isAnswerKey && config.showBloomInKey
      ? `<div class="ex-key-meta">${escapeHtml(sel.item.projectTitle)} · ${escapeHtml(
          getQuestionTypeLabel(q.type, lang)
        )} · ${escapeHtml(getBloomLabel(sel.item.bloomKey, lang))} · ${escapeHtml(
          getDifficultyLabel(q.difficulty, lang)
        )}</div>`
      : '';

  return `
    <div class="ex-q-item">
      <div class="ex-q-stem">
        <span class="ex-q-num">${escapeHtml(numLabel)}</span>
        <span class="ex-q-text">${escapeHtml(q.question)}</span>
        <span class="ex-q-marks">${escapeHtml(marksInline)}</span>
      </div>
      ${bodyHtml}
      ${keyMeta}
    </div>
  `;
}

function buildExamSectionHtml(
  section: GroupedExamSection,
  sectionIndex: number,
  isAnswerKey: boolean,
  config: ExamHeaderConfig,
  lang: AppLanguage
): string {
  const isRtl = lang === 'ar';
  if (section.type === 'true_false') {
    return buildTrueFalseSectionHtml(section, sectionIndex, isAnswerKey, config, lang);
  }
  const itemsHtml = section.selections
    .map((sel, idx) => buildNumberedItemHtml(sel, idx, isAnswerKey, config, lang))
    .join('');

  return `
    <div class="ex-section-block">
      ${buildSectionBarHtml(section, sectionIndex, isRtl)}
      <div class="ex-items-list">${itemsHtml}</div>
    </div>
  `;
}

function buildExamBaremeSummaryTableHtml(
  sections: GroupedExamSection[],
  totalPoints: number,
  lang: AppLanguage
): string {
  const isRtl = lang === 'ar';
  const totalClean = roundQuarter(totalPoints);
  const rows = sections
    .map((sec, idx) => {
      const blooms = Array.from(
        new Set(sec.selections.map((s) => getBloomLabel(s.item.bloomKey, lang)))
      ).join(isRtl ? '، ' : ', ');
      const secTitle = isRtl
        ? `السؤال ${ARABIC_ORDINALS[idx] || toArabicDigits(idx + 1)}`
        : `Section ${idx + 1}`;
      return `
        <tr>
          <td style="font-weight:700; color:#14532D;">${escapeHtml(secTitle)}</td>
          <td>${escapeHtml(blooms)}</td>
          <td style="text-align:center;">${escapeHtml(
            isRtl ? toArabicDigits(sec.selections.length) : String(sec.selections.length)
          )}</td>
          <td style="text-align:center; font-weight:800; color:#A61C1C;">${escapeHtml(
            isRtl ? formatMarksAr(sec.sectionMarks) : `${sec.sectionMarks} pts`
          )}</td>
        </tr>
      `;
    })
    .join('');

  const totalCount = sections.reduce((s, x) => s + x.selections.length, 0);
  const allSelections = sections.flatMap((sec) => sec.selections);
  const lessonBreakdown = computeLessonMarksDistribution(allSelections);

  const perLessonTableHtml =
    lessonBreakdown.length > 1
      ? `
      <div class="ex-sec-bar" style="margin-top:10px;">
        <div class="ex-sec-title"><strong>${
          isRtl
            ? 'جدول توزيع الدرجات والوزن النسبي حسب الدروس المشمولة:'
            : 'Grade Distribution & Weight by Included Lesson:'
        }</strong></div>
        <div class="ex-sec-marks">${escapeHtml(
          isRtl
            ? `${toArabicDigits(lessonBreakdown.length)} دروس`
            : `${lessonBreakdown.length} lessons`
        )}</div>
      </div>
      <table class="ex-tf-table">
        <thead>
          <tr>
            <th style="width:52%; text-align:center;">${isRtl ? 'عنوان الدرس' : 'Lesson Title'}</th>
            <th style="width:14%; text-align:center;">${isRtl ? 'عدد الأسئلة' : 'Questions'}</th>
            <th style="width:20%; text-align:center;">${isRtl ? 'العلامة' : 'Marks'}</th>
            <th style="width:14%; text-align:center;">${isRtl ? 'الوزن %' : 'Weight %'}</th>
          </tr>
        </thead>
        <tbody>
          ${lessonBreakdown
            .map(
              (lb) => `
            <tr>
              <td style="font-weight:700; color:#0B1F3A;">${escapeHtml(lb.projectTitle)}</td>
              <td style="text-align:center;">${escapeHtml(
                isRtl ? toArabicDigits(lb.questionCount) : String(lb.questionCount)
              )}</td>
              <td style="text-align:center; font-weight:800; color:#A61C1C;">${escapeHtml(
                isRtl ? formatMarksAr(lb.marks) : `${lb.marks} pts`
              )}</td>
              <td style="text-align:center; font-weight:700; color:#14532D;">${escapeHtml(
                isRtl ? `${toArabicDigits(lb.weightPct)}%` : `${lb.weightPct}%`
              )}</td>
            </tr>
          `
            )
            .join('')}
        </tbody>
      </table>
    `
      : '';

  return `
    <div class="ex-section-block">
      <div class="ex-sec-bar">
        <div class="ex-sec-title"><strong>${
          isRtl
            ? 'جدول باريم العلامة وتوزيع المهارات المعرفية:'
            : "Marking Scheme (Barème) & Bloom's Distribution:"
        }</strong></div>
        <div class="ex-sec-marks">${escapeHtml(
          isRtl ? `المجموع: ${formatMarksAr(totalClean)}` : `Total: ${totalClean} pts`
        )}</div>
      </div>
      <table class="ex-tf-table">
        <thead>
          <tr>
            <th style="width:22%; text-align:center;">${isRtl ? 'السؤال' : 'Section'}</th>
            <th style="width:44%; text-align:center;">${isRtl ? 'المهارات المعرفية (بلوم)' : "Bloom's Skills"}</th>
            <th style="width:14%; text-align:center;">${isRtl ? 'عدد البنود' : 'Items'}</th>
            <th style="width:20%; text-align:center;">${isRtl ? 'العلامة (الباريم)' : 'Marks'}</th>
          </tr>
        </thead>
        <tbody>
          ${rows}
          <tr class="ex-total-row">
            <td colspan="2" style="text-align:center;">${isRtl ? 'المجموع الكلّي للاختبار' : 'Grand Total'}</td>
            <td style="text-align:center;">${escapeHtml(
              isRtl ? toArabicDigits(totalCount) : String(totalCount)
            )}</td>
            <td style="text-align:center; color:#A61C1C;">${escapeHtml(
              isRtl
                ? `${toArabicDigits(totalClean)} / ${toArabicDigits(totalClean)}`
                : `${totalClean} / ${totalClean}`
            )}</td>
          </tr>
        </tbody>
      </table>
      ${perLessonTableHtml}
    </div>
  `;
}

let cachedAssocLogoDataUrl: string | null = null;

async function resolveImageAsDataUrl(url: string): Promise<string> {
  if (!url) return '';
  if (url.startsWith('data:')) return url;
  if (url === OFFICIAL_ASSOCIATION_LOGO_PATH && cachedAssocLogoDataUrl) {
    return cachedAssocLogoDataUrl;
  }
  try {
    const res = await fetch(url);
    if (!res.ok) return url;
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to encode logo'));
      reader.readAsDataURL(blob);
    });
    if (url === OFFICIAL_ASSOCIATION_LOGO_PATH && dataUrl) {
      cachedAssocLogoDataUrl = dataUrl;
    }
    return dataUrl || url;
  } catch {
    return url;
  }
}

function buildSingleExamCopyInnerHtml(
  sections: GroupedExamSection[],
  config: ExamHeaderConfig,
  totalPoints: number,
  isAnswerKey: boolean,
  lang: AppLanguage,
  resolvedAssocLogo: string,
  resolvedSchoolLogo: string,
  pageFooterNote: string
): string {
  const isRtl = lang === 'ar';
  const headerHtml = buildOfficialExamHeaderHtml(
    config,
    totalPoints,
    isAnswerKey,
    isRtl,
    resolvedAssocLogo,
    resolvedSchoolLogo
  );

  const sectionsHtml = sections
    .map((sec, idx) => buildExamSectionHtml(sec, idx, isAnswerKey, config, lang))
    .join('');

  const baremeSummary =
    isAnswerKey && config.showBaremeSummaryTable !== false
      ? buildExamBaremeSummaryTableHtml(sections, totalPoints, lang)
      : '';

  const footerRight = [
    config.associationName?.trim() || 'جمعية التعليم الديني الإسلامي',
    config.departmentName?.trim() || 'دائرة التربية الدينية في بيروت',
    config.schoolName?.trim(),
  ]
    .filter(Boolean)
    .join(' - ');

  return `
    ${headerHtml}
    ${sectionsHtml}
    ${baremeSummary}
    <div class="ex-footer">
      <span>${escapeHtml(footerRight)}</span>
      <strong style="color:#14532D;">${isRtl ? 'بالتوفيق والنجاح' : 'Best Wishes'}</strong>
      <span>${escapeHtml(pageFooterNote)}</span>
    </div>
  `;
}

/**
 * Builds a complete standalone A4 Portrait printable HTML document matching
 * the official Lebanese Islamic Religious Education Association format for
 * Student Copy, Answer Key & Barème, or Both Copies Combined.
 */
export function buildExamPrintHtml(
  config: ExamHeaderConfig,
  selections: ExamQuestionSelection[],
  mode: ExamVersionMode,
  lang: AppLanguage,
  inlinedAssocLogo?: string,
  inlinedSchoolLogo?: string,
  formVariant: ExamFormVariant = 'A',
  formSeed: number = 2026
): string {
  const isRtl = lang === 'ar';
  const totalPoints = roundQuarter(
    selections.reduce((s, item) => s + (Number(item.points) || 0), 0)
  );
  const resolvedAssocLogo =
    inlinedAssocLogo ?? (config.associationLogoUrl || OFFICIAL_ASSOCIATION_LOGO_PATH);
  const resolvedSchoolLogo = inlinedSchoolLogo ?? (config.secondarySchoolLogoUrl || '');

  const formRuns: Array<{
    code: 'A' | 'B';
    useLabel: boolean;
    runSelections: ExamQuestionSelection[];
  }> =
    formVariant === 'A_AND_B'
      ? [
          { code: 'A', useLabel: true, runSelections: selections },
          { code: 'B', useLabel: true, runSelections: createEquivalentFormBSelections(selections, formSeed) },
        ]
      : formVariant === 'B'
      ? [{ code: 'B', useLabel: true, runSelections: createEquivalentFormBSelections(selections, formSeed) }]
      : [{ code: 'A', useLabel: false, runSelections: selections }];

  const copies: string[] = [];
  for (const run of formRuns) {
    const runConfig = run.useLabel ? applyFormLabelToConfig(config, run.code, lang) : config;
    const sections = groupExamSelections(run.runSelections);
    const formTag = run.useLabel
      ? isRtl
        ? run.code === 'A'
          ? ' · نموذج أ'
          : ' · نموذج ب'
        : ` · Form ${run.code}`
      : '';

    if (mode === 'student' || mode === 'both') {
      copies.push(`
        <div class="ex-doc-sheet ${copies.length > 0 ? 'ex-page-break' : ''}">
          ${buildSingleExamCopyInnerHtml(
            sections,
            runConfig,
            totalPoints,
            false,
            lang,
            resolvedAssocLogo,
            resolvedSchoolLogo,
            `${isRtl ? 'نسخة الطالب' : 'Student Copy'}${formTag}`
          )}
        </div>
      `);
    }
    if (mode === 'answer_key' || mode === 'both') {
      copies.push(`
        <div class="ex-doc-sheet ${copies.length > 0 ? 'ex-page-break' : ''}">
          ${buildSingleExamCopyInnerHtml(
            sections,
            runConfig,
            totalPoints,
            true,
            lang,
            resolvedAssocLogo,
            resolvedSchoolLogo,
            `${isRtl ? 'نموذج التصحيح والباريم' : 'Answer Key & Barème'}${formTag}`
          )}
        </div>
      `);
    }
  }

  const resolvedWatermarkText = resolvePdfWatermarkText(config.watermark, {
    schoolName: config.schoolName || config.associationName,
    teacherName: config.teacherName,
    lang,
  });
  const watermarkCss = resolvedWatermarkText ? getPdfWatermarkStyles(lang) : '';
  const watermarkOverlayHtml = resolvedWatermarkText
    ? buildPdfWatermarkOverlayHtml(resolvedWatermarkText, {
        strength: config.watermark?.strength,
        fixedForPrint: true,
      })
    : '';

  return `<!DOCTYPE html>
<html lang="${isRtl ? 'ar' : 'en'}" dir="${isRtl ? 'rtl' : 'ltr'}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(config.topicTitle || config.examTitle)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@600;700;800&family=Tajawal:wght@500;700;800&display=swap" rel="stylesheet" />
  <style>${getOfficialExamStyles(isRtl)}${watermarkCss}</style>
</head>
<body>
  ${watermarkOverlayHtml}
  ${copies.join('\n')}
</body>
</html>`;
}

/**
 * Direct vector print / browser Save-as-PDF via a sandbox-safe hidden iframe
 * with inlined official Association logo.
 */
export async function printExamHtml(
  config: ExamHeaderConfig,
  selections: ExamQuestionSelection[],
  mode: ExamVersionMode,
  lang: AppLanguage,
  formVariant: ExamFormVariant = 'A',
  formSeed: number = 2026
): Promise<void> {
  const inlinedAssocLogo =
    config.showAssociationLogo !== false
      ? await resolveImageAsDataUrl(config.associationLogoUrl || OFFICIAL_ASSOCIATION_LOGO_PATH)
      : '';
  const inlinedSchoolLogo = config.secondarySchoolLogoUrl
    ? await resolveImageAsDataUrl(config.secondarySchoolLogoUrl)
    : '';

  const html = buildExamPrintHtml(
    config,
    selections,
    mode,
    lang,
    inlinedAssocLogo,
    inlinedSchoolLogo,
    formVariant,
    formSeed
  );

  printHtmlViaHiddenIframe(html, { fontWaitMs: 1200, printDelayMs: 180, cleanupDelayMs: 1500 });
}

/**
 * Generates and downloads a crisp multi-page A4 Portrait PDF (.pdf) directly
 * preserving Arabic RTL shaping, the official Association logo, Forest Green styling,
 * Barème marking scheme, and clean pagination across Student Copy and/or Answer Key.
 */
export async function downloadExamPdf(
  config: ExamHeaderConfig,
  selections: ExamQuestionSelection[],
  mode: ExamVersionMode,
  lang: AppLanguage,
  formVariant: ExamFormVariant = 'A',
  formSeed: number = 2026
): Promise<void> {
  const isRtl = lang === 'ar';
  const totalPoints = roundQuarter(
    selections.reduce((s, item) => s + (Number(item.points) || 0), 0)
  );

  const formRuns: Array<{
    code: 'A' | 'B';
    useLabel: boolean;
    runSelections: ExamQuestionSelection[];
  }> =
    formVariant === 'A_AND_B'
      ? [
          { code: 'A', useLabel: true, runSelections: selections },
          { code: 'B', useLabel: true, runSelections: createEquivalentFormBSelections(selections, formSeed) },
        ]
      : formVariant === 'B'
      ? [{ code: 'B', useLabel: true, runSelections: createEquivalentFormBSelections(selections, formSeed) }]
      : [{ code: 'A', useLabel: false, runSelections: selections }];

  const inlinedAssocLogo =
    config.showAssociationLogo !== false
      ? await resolveImageAsDataUrl(config.associationLogoUrl || OFFICIAL_ASSOCIATION_LOGO_PATH)
      : '';
  const inlinedSchoolLogo = config.secondarySchoolLogoUrl
    ? await resolveImageAsDataUrl(config.secondarySchoolLogoUrl)
    : '';

  if (document.fonts && typeof document.fonts.ready?.then === 'function') {
    await Promise.race([
      document.fonts.ready,
      new Promise((r) => window.setTimeout(r, 1400)),
    ]);
  }

  const pageW = 794;
  const pageH = 1122;
  const padX = 32;
  const padY = 24;
  const contentW = pageW - padX * 2;
  const footerReserve = 30;
  const maxBodyH = pageH - padY * 2 - footerReserve;

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-16000px';
  host.style.top = '0';
  host.style.width = `${pageW}px`;
  host.style.background = '#FFFFFF';
  host.style.zIndex = '-1';
  host.style.pointerEvents = 'none';
  host.setAttribute('dir', isRtl ? 'rtl' : 'ltr');

  const resolvedWatermarkText = resolvePdfWatermarkText(config.watermark, {
    schoolName: config.schoolName || config.associationName,
    teacherName: config.teacherName,
    lang,
  });
  const watermarkCss = resolvedWatermarkText ? getPdfWatermarkStyles(lang) : '';
  const watermarkOverlayHtml = resolvedWatermarkText
    ? buildPdfWatermarkOverlayHtml(resolvedWatermarkText, {
        strength: config.watermark?.strength,
        fixedForPrint: false,
      })
    : '';

  const styleEl = document.createElement('style');
  styleEl.textContent = `${getOfficialExamStyles(isRtl)}${watermarkCss}`;
  host.appendChild(styleEl);
  document.body.appendChild(host);

  try {
    const [{ toPng }, { jsPDF }] = await Promise.all([
      import('html-to-image'),
      import('jspdf'),
    ]);

    const createElementFromHtml = (html: string): HTMLElement => {
      const tpl = document.createElement('template');
      tpl.innerHTML = html.trim();
      const firstEl = tpl.content.firstElementChild as HTMLElement | null;
      if (firstEl && tpl.content.children.length === 1) {
        return firstEl;
      }
      const wrapper = document.createElement('div');
      wrapper.innerHTML = html;
      return wrapper;
    };

    const createTableRowFromHtml = (rowHtml: string): HTMLTableRowElement => {
      const tbl = document.createElement('table');
      tbl.innerHTML = `<tbody>${rowHtml}</tbody>`;
      return tbl.querySelector('tr') as HTMLTableRowElement;
    };

    const variantsToRender: boolean[] = [];
    if (mode === 'student' || mode === 'both') {
      variantsToRender.push(false);
    }
    if (mode === 'answer_key' || mode === 'both') {
      variantsToRender.push(true);
    }

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });
    let pdfPageCount = 0;

    const footerRight = [
      config.associationName?.trim() || 'جمعية التعليم الديني الإسلامي',
      config.departmentName?.trim() || 'دائرة التربية الدينية في بيروت',
      config.schoolName?.trim(),
    ]
      .filter(Boolean)
      .join(' - ');

    for (const run of formRuns) {
      const runConfig = run.useLabel ? applyFormLabelToConfig(config, run.code, lang) : config;
      const sections = groupExamSelections(run.runSelections);
      for (const isAnswerKey of variantsToRender) {
        const headerHtml = buildOfficialExamHeaderHtml(
          runConfig,
          totalPoints,
          isAnswerKey,
          isRtl,
          inlinedAssocLogo,
          inlinedSchoolLogo
        );

      // Live DOM probe container so questions and table rows flow consecutively across A4 pages
      const probe = document.createElement('div');
      probe.style.width = `${contentW}px`;
      probe.style.fontSize = '12px';
      probe.style.lineHeight = '1.55';
      probe.setAttribute('dir', isRtl ? 'rtl' : 'ltr');
      host.appendChild(probe);

      const variantPages: string[] = [];
      const getProbeHeight = (): number =>
        Math.ceil(probe.getBoundingClientRect().height);

      const commitPage = () => {
        if (probe.children.length > 0) {
          variantPages.push(probe.innerHTML);
          probe.innerHTML = '';
        }
      };

      const appendBlockFlow = (html: string) => {
        const el = createElementFromHtml(html);
        probe.appendChild(el);
        if (probe.children.length > 1 && getProbeHeight() > maxBodyH) {
          el.remove();
          commitPage();
          probe.appendChild(el);
        }
      };

      appendBlockFlow(`<div class="ex-header-wrap">${headerHtml}</div>`);

      for (let secIdx = 0; secIdx < sections.length; secIdx++) {
        const sec = sections[secIdx];
        const barHtml = buildSectionBarHtml(sec, secIdx, isRtl, false);
        const contBarHtml = buildSectionBarHtml(sec, secIdx, isRtl, true);

        if (sec.type === 'true_false') {
          const theadHtml = buildExamTrueFalseTableHeadHtml(isRtl);
          let activeTbody: HTMLTableSectionElement | null = null;

          for (let qIdx = 0; qIdx < sec.selections.length; qIdx++) {
            const rowHtml = buildExamTrueFalseRowHtml(
              sec.selections[qIdx],
              qIdx,
              isAnswerKey,
              config,
              lang
            );

            if (qIdx === 0 || !activeTbody) {
              const secEl = createElementFromHtml(`
                <div class="ex-section-block">
                  ${barHtml}
                  <table class="ex-tf-table">
                    ${theadHtml}
                    <tbody>${rowHtml}</tbody>
                  </table>
                </div>
              `);
              probe.appendChild(secEl);
              if (probe.children.length > 1 && getProbeHeight() > maxBodyH) {
                secEl.remove();
                commitPage();
                probe.appendChild(secEl);
              }
              activeTbody = secEl.querySelector('tbody');
            } else {
              const rowEl = createTableRowFromHtml(rowHtml);
              activeTbody.appendChild(rowEl);
              if (getProbeHeight() > maxBodyH) {
                rowEl.remove();
                commitPage();
                const contSecEl = createElementFromHtml(`
                  <div class="ex-section-block">
                    ${contBarHtml}
                    <table class="ex-tf-table">
                      ${theadHtml}
                      <tbody></tbody>
                    </table>
                  </div>
                `);
                probe.appendChild(contSecEl);
                activeTbody = contSecEl.querySelector('tbody');
                if (activeTbody) {
                  activeTbody.appendChild(rowEl);
                }
              }
            }
          }
        } else {
          let activeList: HTMLElement | null = null;

          for (let qIdx = 0; qIdx < sec.selections.length; qIdx++) {
            const itemHtml = buildNumberedItemHtml(
              sec.selections[qIdx],
              qIdx,
              isAnswerKey,
              config,
              lang
            );

            if (qIdx === 0 || !activeList) {
              const secEl = createElementFromHtml(`
                <div class="ex-section-block">
                  ${barHtml}
                  <div class="ex-items-list">${itemHtml}</div>
                </div>
              `);
              probe.appendChild(secEl);
              if (probe.children.length > 1 && getProbeHeight() > maxBodyH) {
                secEl.remove();
                commitPage();
                probe.appendChild(secEl);
              }
              activeList = secEl.querySelector('.ex-items-list');
            } else {
              const itemEl = createElementFromHtml(itemHtml);
              activeList.appendChild(itemEl);
              if (getProbeHeight() > maxBodyH) {
                itemEl.remove();
                commitPage();
                const contSecEl = createElementFromHtml(`
                  <div class="ex-section-block">
                    ${contBarHtml}
                    <div class="ex-items-list"></div>
                  </div>
                `);
                probe.appendChild(contSecEl);
                activeList = contSecEl.querySelector('.ex-items-list');
                if (activeList) {
                  activeList.appendChild(itemEl);
                }
              }
            }
          }
        }
      }

      if (isAnswerKey && config.showBaremeSummaryTable !== false) {
        appendBlockFlow(buildExamBaremeSummaryTableHtml(sections, totalPoints, lang));
      }

      commitPage();
      probe.remove();

      for (let pIdx = 0; pIdx < variantPages.length; pIdx++) {
        const pageEl = document.createElement('div');
        pageEl.style.width = `${pageW}px`;
        pageEl.style.height = `${pageH}px`;
        pageEl.style.padding = `${padY}px ${padX}px`;
        pageEl.style.display = 'flex';
        pageEl.style.flexDirection = 'column';
        pageEl.style.justifyContent = 'space-between';
        pageEl.style.position = 'relative';
        pageEl.style.background = '#FFFFFF';
        pageEl.style.overflow = 'hidden';
        pageEl.style.fontSize = '12px';
        pageEl.style.lineHeight = '1.55';
        pageEl.setAttribute('dir', isRtl ? 'rtl' : 'ltr');

        const pageCounter = isRtl
          ? `صفحة ${toArabicDigits(pIdx + 1)} من ${toArabicDigits(variantPages.length)}`
          : `Page ${pIdx + 1} of ${variantPages.length}`;

        pageEl.innerHTML = `
          ${watermarkOverlayHtml}
          <div style="position:relative;z-index:1;">${variantPages[pIdx]}</div>
          <div class="ex-footer" style="position:relative;z-index:1;">
            <span>${escapeHtml(footerRight)}</span>
            <strong style="color:#14532D;">${isRtl ? 'بالتوفيق والنجاح' : 'Best Wishes'}</strong>
            <span>${escapeHtml(pageCounter)}</span>
          </div>
        `;

        host.appendChild(pageEl);

        let imgData: string;
        try {
          imgData = await toPng(pageEl, {
            width: pageW,
            height: pageH,
            pixelRatio: 2,
            backgroundColor: '#FFFFFF',
            cacheBust: true,
          });
        } catch {
          imgData = await toPng(pageEl, {
            width: pageW,
            height: pageH,
            pixelRatio: 2,
            backgroundColor: '#FFFFFF',
            skipFonts: true,
          });
        }

        pageEl.remove();

        if (pdfPageCount > 0) {
          pdf.addPage('a4', 'portrait');
        }
        pdf.addImage(imgData, 'PNG', 0, 0, 210, 297, undefined, 'FAST');
        pdfPageCount += 1;
      }
      }
    }

    const safeTitle = (config.topicTitle || config.examTitle || 'exam')
      .replace(/[^\w\u0600-\u06FF-]+/g, '_')
      .slice(0, 50);
    const suffix =
      mode === 'answer_key'
        ? 'bareme'
        : mode === 'student'
        ? 'student_copy'
        : 'official_with_bareme';
    const formSuffix =
      formVariant === 'A_AND_B' ? '_forms_A_B' : formVariant === 'B' ? '_form_B' : '';
    pdf.save(`${safeTitle}_${suffix}${formSuffix}.pdf`);
  } finally {
    host.remove();
  }
}
