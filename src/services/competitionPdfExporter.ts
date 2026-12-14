import type {
  AppLanguage,
  CompetitionQuestion,
  CompetitionQuestionType,
  ElectronicCompetition,
  LessonProject,
} from '../types/lesson';
import { COMPETITION_BLOOM_LABELS } from './competitionService';
import {
  BLOOM_COGNITIVE_WEIGHT,
  COMPETITION_ACCREDITATION_STANDARDS,
  sanitizeCompetitionForStandards,
  UNIFIED_RUBRIC_FLEXIBILITY_NOTE_AR,
  UNIFIED_RUBRIC_FLEXIBILITY_NOTE_EN,
} from './competitionStandards';
import {
  buildPdfWatermarkOverlayHtml,
  getPdfWatermarkStyles,
  resolvePdfWatermarkText,
  type PdfWatermarkConfig,
} from './pdfWatermarkService';
import { printHtmlViaHiddenIframe } from './pdfPrintCore';

export const OFFICIAL_ASSOCIATION_LOGO_PATH =
  '/assets/aistudio/56936286_2652204891518005_9007905922890072064_n_38ee3e9e.png';

export type CompetitionPdfVariant = 'student' | 'answer_key' | 'both';

export interface QuestionBaremeEntry {
  questionId: string;
  marks: number;
  subBreakdown?: string;
}

export interface OfficialCompetitionPdfOptions {
  associationName: string;
  departmentName: string;
  schoolName: string;
  teacherName?: string;
  examTitleStudent: string;
  examTitleAnswerKey: string;
  subjectLabel: string;
  topicTitle: string;
  gradeLabel: string;
  examDate: string;
  durationMinutes: number;
  totalMarksTarget: number;
  variant: CompetitionPdfVariant;
  showAssociationLogo: boolean;
  associationLogoUrl: string;
  secondarySchoolLogoUrl?: string;
  showBaremeSummaryTable: boolean;
  baremeMap: Record<string, QuestionBaremeEntry>;
  watermark?: PdfWatermarkConfig;
}

const ARABIC_ORDINALS = [
  'الأوّل',
  'الثاني',
  'الثالث',
  'الرابع',
  'الخامس',
  'السادس',
  'السابع',
  'الثامن',
];

const OPTION_LETTERS_AR = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];
const OPTION_LETTERS_EN = ['A', 'B', 'C', 'D', 'E', 'F'];

function escapeHtml(value: string | number | undefined | null): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatMarksAr(marks: number): string {
  const rounded = Math.round(marks * 4) / 4;
  if (rounded === 0.5) return 'نصف علامة';
  if (rounded === 1) return '١ علامة';
  if (rounded === 2) return 'علامتان';
  if (rounded >= 3 && rounded <= 10 && Number.isInteger(rounded)) {
    return `${toArabicDigits(rounded)} علامات`;
  }
  return `${toArabicDigits(rounded)} علامة`;
}

export function toArabicDigits(value: string | number): string {
  const map = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(value).replace(/\d/g, (d) => map[Number(d)] ?? d);
}

export function defaultSubBreakdownForQuestion(
  q: CompetitionQuestion,
  marks: number,
  isRtl: boolean
): string {
  const cleanMarks = Math.round(marks * 4) / 4;
  if (!isRtl) {
    if (q.type === 'true_false_justify') {
      return q.isTrue
        ? `${cleanMarks} pts for correct sign`
        : `${Math.min(1, cleanMarks)} pt sign + ${Math.max(0, cleanMarks - Math.min(1, cleanMarks))} pts correction`;
    }
    if (q.type === 'matching' && q.matchingPairs?.length) {
      const each = Math.round((cleanMarks / q.matchingPairs.length) * 4) / 4;
      return `${each} pt per pair`;
    }
    if (q.type === 'categorization' && q.categorizationItems?.length) {
      const each = Math.round((cleanMarks / q.categorizationItems.length) * 4) / 4;
      return `${each} pt per item`;
    }
    if (q.type === 'sequencing' && q.sequenceItems?.length) {
      const each = Math.round((cleanMarks / q.sequenceItems.length) * 4) / 4;
      return `${each} pt per ordered step`;
    }
    return `${cleanMarks} pts`;
  }

  if (q.type === 'true_false_justify') {
    if (q.isTrue === false) {
      const signMark = cleanMarks >= 2 ? 1 : 0.5;
      const corrMark = Math.max(0, Math.round((cleanMarks - signMark) * 4) / 4);
      return `${formatMarksAr(signMark)} للإشارة + ${formatMarksAr(corrMark)} للتصحيح`;
    }
    return `${formatMarksAr(cleanMarks)} للإشارة الصحيحة`;
  }
  if (q.type === 'multi_select' && q.correctIndices?.length) {
    const each = Math.round((cleanMarks / q.correctIndices.length) * 4) / 4;
    return `${formatMarksAr(each)} لكل خيار صحيح`;
  }
  if (q.type === 'matching' && q.matchingPairs?.length) {
    const each = Math.round((cleanMarks / q.matchingPairs.length) * 4) / 4;
    return `${formatMarksAr(each)} لكل مطابقة صحيحة`;
  }
  if (q.type === 'categorization' && q.categorizationItems?.length) {
    const each = Math.round((cleanMarks / q.categorizationItems.length) * 4) / 4;
    return `${formatMarksAr(each)} لكل عنصر مصنّف`;
  }
  if (q.type === 'sequencing' && q.sequenceItems?.length) {
    const each = Math.round((cleanMarks / q.sequenceItems.length) * 4) / 4;
    return `${formatMarksAr(each)} لكل خطوة مرتّبة`;
  }
  if (q.type === 'case_scenario') {
    if (cleanMarks >= 2) {
      const choiceMark = Math.round((cleanMarks * 0.5) * 4) / 4;
      const reasonMark = Math.max(0, Math.round((cleanMarks - choiceMark) * 4) / 4);
      return `${formatMarksAr(choiceMark)} للاختيار الصحيح + ${formatMarksAr(reasonMark)} للتحليل والتعليل القيمي (تُقبل الصياغة المكافئة)`;
    }
    return `${formatMarksAr(cleanMarks)} للتحليل والاختيار الصحيح`;
  }
  if (q.bloomLevel === 'analyze' || q.bloomLevel === 'evaluate' || q.bloomLevel === 'create') {
    return `${formatMarksAr(cleanMarks)} وفق دقّة الفكرة والتعليل (تُقبل الصياغة المكافئة)`;
  }
  return formatMarksAr(cleanMarks);
}

/**
 * Smartly distributes a target total grade (e.g., 20 marks) across competition questions
 * proportionally to Revised Bloom's Taxonomy cognitive weight & question complexity (Standard 4: Fair Marks),
 * rounded to clean 0.5 increments so the sum matches the exact target total with zero rounding error.
 */
export function autoDistributeBareme(
  questions: CompetitionQuestion[],
  targetTotal: number,
  isRtl: boolean
): Record<string, QuestionBaremeEntry> {
  const result: Record<string, QuestionBaremeEntry> = {};
  if (questions.length === 0) return result;

  const weights = questions.map((q) => {
    const base = q.points || 100;
    const bloomWeight = BLOOM_COGNITIVE_WEIGHT[q.bloomLevel] ?? 1.0;
    const typeBoost =
      q.type === 'case_scenario' || q.type === 'categorization'
        ? 1.25
        : q.type === 'matching' || q.type === 'sequencing' || q.type === 'multi_select'
        ? 1.15
        : q.type === 'true_false_justify' && q.isTrue === false
        ? 1.15
        : 1.0;
    return Math.max(10, base * bloomWeight * typeBoost);
  });

  const weightSum = weights.reduce((a, b) => a + b, 0) || 1;
  // Work in half-mark units for crisp Lebanese/Arabic grading barèmes (e.g., 1, 1.5, 2, 2.5, 3, 4)
  const totalUnits = Math.max(questions.length, Math.round(targetTotal * 2));
  const rawUnits = weights.map((w) => (w / weightSum) * totalUnits);
  const floorUnits = rawUnits.map((u) => Math.max(1, Math.floor(u)));

  let currentUnits = floorUnits.reduce((a, b) => a + b, 0);
  // Adjust remainder by largest fractional part (or reduce largest items if overshot)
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

  questions.forEach((q, idx) => {
    const marks = floorUnits[idx] / 2;
    result[q.id] = {
      questionId: q.id,
      marks,
      subBreakdown: defaultSubBreakdownForQuestion(q, marks, isRtl),
    };
  });

  return result;
}

export function buildDefaultOfficialPdfOptions(
  project: LessonProject,
  competition: ElectronicCompetition,
  lang: AppLanguage,
  schoolName = ''
): OfficialCompetitionPdfOptions {
  const isRtl = lang === 'ar';
  const subjectText = (project.subject || (isRtl ? 'التربية الدينية' : 'Religious Education')).trim();
  const now = new Date();
  const dateStr = isRtl
    ? `${toArabicDigits(now.getDate())} - ${toArabicDigits(now.getMonth() + 1)} - ${toArabicDigits(now.getFullYear())}`
    : now.toISOString().slice(0, 10);

  const totalMarksTarget = 20;
  const baremeMap = autoDistributeBareme(competition.questions || [], totalMarksTarget, isRtl);

  const estDuration = Math.max(
    15,
    Math.min(
      60,
      Math.round(
        ((competition.questions || []).reduce(
          (s, q) => s + (q.timeLimitSeconds || competition.defaultTimePerQuestion || 30),
          0
        ) /
          60) *
          3
      ) || 20
    )
  );

  return {
    associationName: 'جمعية التعليم الديني الإسلامي',
    departmentName: 'دائرة التربية الدينية في بيروت',
    schoolName: schoolName.trim(),
    examTitleStudent: isRtl
      ? `الاختبار الجزئي في ${subjectText}`
      : `Assessment Competition in ${subjectText}`,
    examTitleAnswerKey: isRtl
      ? `أسس تصحيح الاختبار الجزئي والباريم في ${subjectText}`
      : `Answer Key & Marking Scheme (Barème) — ${subjectText}`,
    subjectLabel: subjectText,
    topicTitle: project.title || competition.title,
    gradeLabel: project.grade || '',
    examDate: dateStr,
    durationMinutes: estDuration,
    totalMarksTarget,
    variant: 'both',
    showAssociationLogo: true,
    associationLogoUrl: OFFICIAL_ASSOCIATION_LOGO_PATH,
    secondarySchoolLogoUrl: '',
    showBaremeSummaryTable: true,
    baremeMap,
  };
}

interface GroupedSection {
  type: CompetitionQuestionType;
  instructionAr: string;
  instructionEn: string;
  questions: CompetitionQuestion[];
  sectionMarks: number;
}

const SECTION_ORDER: CompetitionQuestionType[] = [
  'true_false_justify',
  'single_choice',
  'multi_select',
  'case_scenario',
  'sequencing',
  'matching',
  'categorization',
];

const SECTION_INSTRUCTIONS: Record<
  CompetitionQuestionType,
  { ar: string; en: string }
> = {
  true_false_justify: {
    ar: 'ضع علامة (✓) أمام العبارة الصحيحة وعلامة (✗) أمام العبارة الخاطئة، مع تصحيح الخطأ إن وُجد:',
    en: 'Mark (✓) for True and (✗) for False, and correct any false statement:',
  },
  single_choice: {
    ar: 'اختر الإجابة الصحيحة الوحيدة لكلّ فقرة ممّا يلي:',
    en: 'Select the single correct answer for each item below:',
  },
  multi_select: {
    ar: 'حدّد جميع الإجابات الصحيحة لكلّ فقرة ممّا يلي (قد توجد أكثر من إجابة صحيحة):',
    en: 'Check all correct options for each item below:',
  },
  case_scenario: {
    ar: 'اقرأ الموقف التطبيقي الآتي بتأنٍّ، ثمّ أجب عن السؤال المطلوب بوضوح ودقّة:',
    en: 'Read the real-life scenario carefully and choose/explain the best response:',
  },
  sequencing: {
    ar: 'رتّب الخطوات أو الأحداث الآتية وفق تسلسلها المنطقي الصحيح (من ١ إلى النهاية):',
    en: 'Arrange the following steps or events in their correct logical sequence:',
  },
  matching: {
    ar: 'طابق بين كلّ مفهوم في العمود (أ) وما يناسبه بدقّة في العمود (ب):',
    en: 'Match each item in Column A with its corresponding definition in Column B:',
  },
  categorization: {
    ar: 'صنّف العناصر الآتية بدقّة ضمن الفئات المناسبة في الجدول:',
    en: 'Classify each item accurately into its conceptual category:',
  },
};

function groupCompetitionQuestions(
  questions: CompetitionQuestion[],
  baremeMap: Record<string, QuestionBaremeEntry>
): GroupedSection[] {
  const byType = new Map<CompetitionQuestionType, CompetitionQuestion[]>();
  questions.forEach((q) => {
    const list = byType.get(q.type) || [];
    list.push(q);
    byType.set(q.type, list);
  });

  const sections: GroupedSection[] = [];
  for (const t of SECTION_ORDER) {
    const qs = byType.get(t);
    if (!qs || qs.length === 0) continue;
    const sectionMarks = qs.reduce(
      (sum, q) => sum + (baremeMap[q.id]?.marks ?? 2),
      0
    );
    sections.push({
      type: t,
      instructionAr: SECTION_INSTRUCTIONS[t].ar,
      instructionEn: SECTION_INSTRUCTIONS[t].en,
      questions: qs,
      sectionMarks: Math.round(sectionMarks * 4) / 4,
    });
  }
  return sections;
}

export function computeTotalBaremeMarks(
  questions: CompetitionQuestion[],
  baremeMap: Record<string, QuestionBaremeEntry>
): number {
  const total = questions.reduce(
    (sum, q) => sum + (baremeMap[q.id]?.marks ?? 2),
    0
  );
  return Math.round(total * 4) / 4;
}

function buildOfficialHeaderHtml(
  options: OfficialCompetitionPdfOptions,
  isAnswerKey: boolean,
  isRtl: boolean,
  resolvedAssocLogo: string,
  totalMarks: number
): string {
  const examTitle = isAnswerKey ? options.examTitleAnswerKey : options.examTitleStudent;
  const totalStr = isRtl ? toArabicDigits(totalMarks) : String(totalMarks);

  const assocLogoMarkup =
    options.showAssociationLogo && resolvedAssocLogo
      ? `<img src="${escapeHtml(resolvedAssocLogo)}" alt="${escapeHtml(options.associationName)}" class="of-logo" />`
      : `<div class="of-logo-spacer"></div>`;

  const schoolLogoMarkup = options.secondarySchoolLogoUrl
    ? `<img src="${escapeHtml(options.secondarySchoolLogoUrl)}" alt="${escapeHtml(options.schoolName || 'School Logo')}" class="of-logo" />`
    : `<div class="of-logo-spacer"></div>`;

  const nameCellContent = isAnswerKey
    ? `<span class="of-red-strong">${isRtl ? 'نموذج التصحيح والباريم' : 'Answer Key & Barème'}</span>`
    : `<span class="of-dots">..................................................</span>`;

  const gradeCellContent = options.gradeLabel
    ? `${escapeHtml(options.gradeLabel)} <span class="of-dots">........................</span>`
    : `<span class="of-dots">..................................................</span>`;

  const scoreValue = isAnswerKey
    ? `${totalStr} / ${totalStr}`
    : isRtl
    ? `${totalStr} / _____`
    : `_____ / ${totalStr}`;

  return `
    <div class="of-header-box">
      <div class="of-logo-col">${assocLogoMarkup}</div>
      <div class="of-center-col">
        <div class="of-org-main">${escapeHtml(options.associationName)}</div>
        ${
          options.departmentName.trim()
            ? `<div class="of-org-sub">${escapeHtml(options.departmentName)}</div>`
            : ''
        }
        ${
          options.schoolName.trim()
            ? `<div class="of-org-school">${escapeHtml(options.schoolName)}</div>`
            : ''
        }
        <div class="of-title-badge">${escapeHtml(examTitle)}</div>
      </div>
      <div class="of-logo-col">${schoolLogoMarkup}</div>
    </div>

    <table class="of-meta-table">
      <tbody>
        <tr>
          <td class="of-meta-name">
            <strong>${isRtl ? 'الاسم والشهرة:' : 'Student Name:'}</strong> ${nameCellContent}
          </td>
          <td class="of-meta-date">
            <strong>${isRtl ? 'التاريخ:' : 'Date:'}</strong> ${escapeHtml(options.examDate)}
          </td>
          <td class="of-meta-score" rowspan="2">
            <div class="of-score-label">${isRtl ? 'العلامة المستحقة' : 'Score'}</div>
            <div class="of-score-val">${escapeHtml(scoreValue)}</div>
          </td>
        </tr>
        <tr>
          <td>
            <strong>${isRtl ? 'الصف والشعبة:' : 'Grade & Section:'}</strong> ${gradeCellContent}
          </td>
          <td>
            <strong>${isRtl ? 'المدّة:' : 'Duration:'}</strong> ${escapeHtml(
              isRtl
                ? `${toArabicDigits(options.durationMinutes)} دقيقة`
                : `${options.durationMinutes} min`
            )}
          </td>
        </tr>
      </tbody>
    </table>

    <div class="of-topic-bar">
      <strong>${isRtl ? 'الموضوع:' : 'Topic:'}</strong> ${escapeHtml(options.topicTitle)}
    </div>
  `;
}

function buildSectionBarHtml(
  section: GroupedSection,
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
      <div class="of-sec-bar of-sec-bar-cont">
        <div class="of-sec-title"><strong>${escapeHtml(contLabel)}</strong></div>
      </div>
    `;
  }

  const instruction = isRtl ? section.instructionAr : section.instructionEn;
  const sectionMarksLabel = isRtl
    ? `(${formatMarksAr(section.sectionMarks)})`
    : `(${section.sectionMarks} pts)`;

  return `
    <div class="of-sec-bar">
      <div class="of-sec-title"><strong>${escapeHtml(ordinal)}:</strong> ${escapeHtml(instruction)}</div>
      <div class="of-sec-marks">${escapeHtml(sectionMarksLabel)}</div>
    </div>
  `;
}

function buildTrueFalseTableHeadHtml(isRtl: boolean): string {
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

function buildTrueFalseRowHtml(
  q: CompetitionQuestion,
  idx: number,
  isAnswerKey: boolean,
  isRtl: boolean,
  baremeMap: Record<string, QuestionBaremeEntry>
): string {
  const entry = baremeMap[q.id];
  const m = entry?.marks ?? 2;
  const isFalse = q.isTrue === false;
  const signMark = isFalse ? (m >= 2 ? 1 : 0.5) : m;
  const corrMark = isFalse ? Math.max(0, Math.round((m - signMark) * 4) / 4) : 0;

  const signCell = isAnswerKey
    ? `<div class="of-red-sign">( ${isFalse ? '✗' : '✓'} )</div>
       <div class="of-red-sub">(${escapeHtml(isRtl ? formatMarksAr(signMark) : `${signMark} pt`)})</div>`
    : `<div class="of-empty-sign">( &nbsp;&nbsp;&nbsp;&nbsp; )</div>`;

  const correctionLine = isAnswerKey
    ? isFalse
      ? `<div class="of-corr-line">
          <span class="of-corr-lbl">${isRtl ? 'التصحيح:' : 'Correction:'}</span>
          <span class="of-red-text">${escapeHtml(q.justification || q.pedagogicalFeedback)}</span>
          ${
            corrMark > 0
              ? ` <span class="of-red-sub">(${escapeHtml(
                  isRtl ? formatMarksAr(corrMark) : `${corrMark} pts`
                )})</span>`
              : ''
          }
        </div>`
      : `<div class="of-corr-line">
          <span class="of-corr-lbl">${isRtl ? 'التصحيح:' : 'Correction:'}</span>
          <span class="of-dots">..............................................................................</span>
        </div>`
    : `<div class="of-corr-line">
        <span class="of-corr-lbl">${isRtl ? 'التصحيح:' : 'Correction:'}</span>
        <span class="of-dots">..............................................................................</span>
      </div>`;

  return `
    <tr>
      <td class="of-col-num">${escapeHtml(isRtl ? toArabicDigits(idx + 1) : String(idx + 1))}</td>
      <td class="of-col-stmt">
        <div class="of-stmt-text">${escapeHtml(q.prompt)}</div>
        ${correctionLine}
      </td>
      <td class="of-col-sign">${signCell}</td>
    </tr>
  `;
}

function buildQuestionItemHtml(
  sectionType: CompetitionQuestionType,
  q: CompetitionQuestion,
  idx: number,
  isAnswerKey: boolean,
  isRtl: boolean,
  baremeMap: Record<string, QuestionBaremeEntry>
): string {
  const letters = isRtl ? OPTION_LETTERS_AR : OPTION_LETTERS_EN;
  const numLabel = isRtl ? `${toArabicDigits(idx + 1)}-` : `${idx + 1}.`;

  // SINGLE CHOICE / MULTI SELECT / CASE SCENARIO
  if (
    sectionType === 'single_choice' ||
    sectionType === 'multi_select' ||
    sectionType === 'case_scenario'
  ) {
    const entry = baremeMap[q.id];
    const m = entry?.marks ?? 2;
    const subText =
      entry?.subBreakdown || defaultSubBreakdownForQuestion(q, m, isRtl);
    const marksInline = isRtl
      ? `(${formatMarksAr(m)}${isAnswerKey && subText ? ` — ${subText}` : ''})`
      : `(${m} pts${isAnswerKey && subText ? ` — ${subText}` : ''})`;

    const scenarioBox = q.scenarioContext
      ? `<div class="of-scenario-box"><strong>${isRtl ? 'الموقف:' : 'Scenario:'}</strong> ${escapeHtml(q.scenarioContext)}</div>`
      : '';

    const correctSet = new Set<number>(
      q.type === 'multi_select'
        ? q.correctIndices || []
        : typeof q.correctIndex === 'number'
        ? [q.correctIndex]
        : []
    );

    const optionsHtml =
      q.options && q.options.length > 0
        ? `<div class="of-opts-grid">
            ${q.options
              .map((opt, oi) => {
                const isRight = correctSet.has(oi);
                const marker =
                  isAnswerKey && isRight
                    ? '✓'
                    : q.type === 'multi_select'
                    ? '☐'
                    : '○';
                return `
                  <div class="of-opt-item ${isAnswerKey && isRight ? 'of-opt-correct' : ''}">
                    <span class="of-opt-box">${marker}</span>
                    <span class="of-opt-letter">${escapeHtml(letters[oi] || String(oi + 1))}-</span>
                    <span>${escapeHtml(opt)}</span>
                  </div>
                `;
              })
              .join('')}
          </div>`
        : `<div class="of-answer-lines">
            <div class="of-dot-line"></div>
            <div class="of-dot-line"></div>
          </div>`;

    const keyNote =
      isAnswerKey && q.pedagogicalFeedback
        ? `<div class="of-key-note"><strong>${isRtl ? 'التوضيح التربوي:' : 'Rationale:'}</strong> ${escapeHtml(q.pedagogicalFeedback)}</div>`
        : '';

    return `
      <div class="of-q-item">
        ${scenarioBox}
        <div class="of-q-stem">
          <span class="of-q-num">${escapeHtml(numLabel)}</span>
          <span class="of-q-text">${escapeHtml(q.prompt)}</span>
          <span class="of-q-marks">${escapeHtml(marksInline)}</span>
        </div>
        ${optionsHtml}
        ${keyNote}
      </div>
    `;
  }

  // SEQUENCING
  if (sectionType === 'sequencing') {
    const entry = baremeMap[q.id];
    const m = entry?.marks ?? 2;
    const subText =
      entry?.subBreakdown || defaultSubBreakdownForQuestion(q, m, isRtl);
    const steps = q.sequenceItems || [];
    const displayOrder = steps.map((text, correctPos) => ({ text, correctPos }));
    if (!isAnswerKey && displayOrder.length > 2) {
      displayOrder.sort(
        (a, b) =>
          ((a.correctPos * 7 + 3) % displayOrder.length) -
          ((b.correctPos * 7 + 3) % displayOrder.length)
      );
    }

    const marksInline = isRtl
      ? `(${formatMarksAr(m)}${isAnswerKey && subText ? ` — ${subText}` : ''})`
      : `(${m} pts${isAnswerKey && subText ? ` — ${subText}` : ''})`;

    const stepRows = displayOrder
      .map(
        (item) => `
        <div class="of-seq-row">
          <span class="of-seq-box ${isAnswerKey ? 'of-red-strong' : ''}">
            ${isAnswerKey ? escapeHtml(isRtl ? toArabicDigits(item.correctPos + 1) : String(item.correctPos + 1)) : '&nbsp;'}
          </span>
          <span class="of-seq-text">${escapeHtml(item.text)}</span>
        </div>
      `
      )
      .join('');

    return `
      <div class="of-q-item">
        <div class="of-q-stem">
          <span class="of-q-num">${escapeHtml(numLabel)}</span>
          <span class="of-q-text">${escapeHtml(q.prompt)}</span>
          <span class="of-q-marks">${escapeHtml(marksInline)}</span>
        </div>
        <div class="of-seq-list">${stepRows}</div>
      </div>
    `;
  }

  // MATCHING
  if (sectionType === 'matching') {
    const entry = baremeMap[q.id];
    const m = entry?.marks ?? 3;
    const subText =
      entry?.subBreakdown || defaultSubBreakdownForQuestion(q, m, isRtl);
    const pairs = q.matchingPairs || [];
    const marksInline = isRtl
      ? `(${formatMarksAr(m)}${isAnswerKey && subText ? ` — ${subText}` : ''})`
      : `(${m} pts${isAnswerKey && subText ? ` — ${subText}` : ''})`;

    const rightOrder = pairs.map((p, i) => ({ right: p.right, origIdx: i }));
    if (rightOrder.length > 1) {
      rightOrder.sort(
        (a, b) =>
          ((a.origIdx * 5 + 1) % rightOrder.length) -
          ((b.origIdx * 5 + 1) % rightOrder.length)
      );
    }

    const rows = pairs
      .map((p, rowIdx) => {
        const rightItem = rightOrder[rowIdx];
        const matchingLetterIdx = rightOrder.findIndex((r) => r.origIdx === rowIdx);
        const answerLetter = letters[matchingLetterIdx] || String(matchingLetterIdx + 1);
        return `
          <tr>
            <td class="of-match-cell"><strong>${escapeHtml(isRtl ? toArabicDigits(rowIdx + 1) : String(rowIdx + 1))}.</strong> ${escapeHtml(p.left)}</td>
            <td class="of-match-mid">
              ${
                isAnswerKey
                  ? `<span class="of-red-strong">(${escapeHtml(answerLetter)})</span>`
                  : `( &nbsp;&nbsp;&nbsp; )`
              }
            </td>
            <td class="of-match-cell"><strong>${escapeHtml(letters[rowIdx] || String(rowIdx + 1))}-</strong> ${escapeHtml(rightItem?.right || '')}</td>
          </tr>
        `;
      })
      .join('');

    return `
      <div class="of-q-item">
        <div class="of-q-stem">
          <span class="of-q-num">${escapeHtml(numLabel)}</span>
          <span class="of-q-text">${escapeHtml(q.prompt)}</span>
          <span class="of-q-marks">${escapeHtml(marksInline)}</span>
        </div>
        <table class="of-tf-table">
          <thead>
            <tr>
              <th style="width:42%; text-align:center;">${isRtl ? 'العمود (أ)' : 'Column A'}</th>
              <th style="width:16%; text-align:center;">${isRtl ? 'الرمز' : 'Match'}</th>
              <th style="width:42%; text-align:center;">${isRtl ? 'العمود (ب)' : 'Column B'}</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `;
  }

  // CATEGORIZATION
  const entry = baremeMap[q.id];
  const m = entry?.marks ?? 3;
  const subText =
    entry?.subBreakdown || defaultSubBreakdownForQuestion(q, m, isRtl);
  const cats = q.categories || [];
  const catItems = q.categorizationItems || [];
  const marksInline = isRtl
    ? `(${formatMarksAr(m)}${isAnswerKey && subText ? ` — ${subText}` : ''})`
    : `(${m} pts${isAnswerKey && subText ? ` — ${subText}` : ''})`;

  const bankStrip = `<div class="of-word-bank"><strong>${isRtl ? 'العناصر:' : 'Items:'}</strong> ${catItems
    .map((ci) => escapeHtml(ci.text))
    .join(' &nbsp;·&nbsp; ')}</div>`;

  const colWidth = cats.length > 0 ? Math.floor(100 / cats.length) : 50;
  const headers = cats
    .map((c) => `<th style="width:${colWidth}%; text-align:center;">${escapeHtml(c)}</th>`)
    .join('');

  const cells = cats
    .map((_, cIdx) => {
      if (isAnswerKey) {
        const matched = catItems.filter((ci) => ci.categoryIndex === cIdx);
        return `<td class="of-cat-cell">
          ${matched
            .map((ci) => `<div class="of-red-text">• ${escapeHtml(ci.text)}</div>`)
            .join('')}
        </td>`;
      }
      return `<td class="of-cat-cell">
        <div class="of-dot-line"></div>
        <div class="of-dot-line"></div>
        <div class="of-dot-line"></div>
      </td>`;
    })
    .join('');

  return `
    <div class="of-q-item">
      <div class="of-q-stem">
        <span class="of-q-num">${escapeHtml(numLabel)}</span>
        <span class="of-q-text">${escapeHtml(q.prompt)}</span>
        <span class="of-q-marks">${escapeHtml(marksInline)}</span>
      </div>
      ${bankStrip}
      <table class="of-tf-table">
        <thead><tr>${headers}</tr></thead>
        <tbody><tr>${cells}</tr></tbody>
      </table>
    </div>
  `;
}

function buildSectionHtml(
  section: GroupedSection,
  sectionIndex: number,
  isAnswerKey: boolean,
  isRtl: boolean,
  baremeMap: Record<string, QuestionBaremeEntry>
): string {
  const sectionBar = buildSectionBarHtml(section, sectionIndex, isRtl, false);

  if (section.type === 'true_false_justify') {
    const rows = section.questions
      .map((q, idx) =>
        buildTrueFalseRowHtml(q, idx, isAnswerKey, isRtl, baremeMap)
      )
      .join('');

    return `
      <div class="of-section-block">
        ${sectionBar}
        <table class="of-tf-table">
          ${buildTrueFalseTableHeadHtml(isRtl)}
          <tbody>
            ${rows}
          </tbody>
        </table>
      </div>
    `;
  }

  const itemsHtml = section.questions
    .map((q, idx) =>
      buildQuestionItemHtml(section.type, q, idx, isAnswerKey, isRtl, baremeMap)
    )
    .join('');

  return `
    <div class="of-section-block">
      ${sectionBar}
      <div class="of-items-list">${itemsHtml}</div>
    </div>
  `;
}

function buildBaremeSummaryTableHtml(
  sections: GroupedSection[],
  totalMarks: number,
  isRtl: boolean
): string {
  const rows = sections
    .map((sec, idx) => {
      const blooms = Array.from(
        new Set(
          sec.questions.map((q) =>
            isRtl
              ? COMPETITION_BLOOM_LABELS[q.bloomLevel]?.ar || q.bloomLevel
              : COMPETITION_BLOOM_LABELS[q.bloomLevel]?.en || q.bloomLevel
          )
        )
      ).join('، ');
      const secTitle = isRtl
        ? `السؤال ${ARABIC_ORDINALS[idx] || toArabicDigits(idx + 1)}`
        : `Section ${idx + 1}`;
      return `
        <tr>
          <td style="font-weight:700; color:#14532D;">${escapeHtml(secTitle)}</td>
          <td>${escapeHtml(blooms)}</td>
          <td style="text-align:center;">${escapeHtml(isRtl ? toArabicDigits(sec.questions.length) : String(sec.questions.length))}</td>
          <td style="text-align:center; font-weight:800; color:#A61C1C;">${escapeHtml(
            isRtl ? formatMarksAr(sec.sectionMarks) : `${sec.sectionMarks} pts`
          )}</td>
        </tr>
      `;
    })
    .join('');

  return `
    <div class="of-section-block of-bareme-summary">
      <div class="of-sec-bar">
        <div class="of-sec-title"><strong>${isRtl ? 'جدول باريم العلامة وتوزيع المهارات المعرفية:' : 'Marking Scheme (Barème) & Bloom Distribution:'}</strong></div>
        <div class="of-sec-marks">${escapeHtml(isRtl ? `المجموع: ${formatMarksAr(totalMarks)}` : `Total: ${totalMarks} pts`)}</div>
      </div>
      <table class="of-tf-table">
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
          <tr class="of-total-row">
            <td colspan="2" style="text-align:center;">${isRtl ? 'المجموع الكلّي للمسابقة' : 'Grand Total'}</td>
            <td style="text-align:center;">${escapeHtml(
              isRtl
                ? toArabicDigits(sections.reduce((s, x) => s + x.questions.length, 0))
                : String(sections.reduce((s, x) => s + x.questions.length, 0))
            )}</td>
            <td style="text-align:center; color:#A61C1C;">${escapeHtml(
              isRtl ? `${toArabicDigits(totalMarks)} / ${toArabicDigits(totalMarks)}` : `${totalMarks} / ${totalMarks}`
            )}</td>
          </tr>
        </tbody>
      </table>
      <div style="margin-top:10px; padding:8px 10px; border:1px solid #C5DDD0; border-right:3.5px solid #14532D; background:#F7FBF9; border-radius:4px; font-size:11px; line-height:1.65; color:#1E293B;">
        <strong style="color:#14532D;">${isRtl ? 'سلّم التصحيح الموحّد ومبدأ الإنصاف التربوي:' : 'Unified Grading Rubric & Fairness Principle:'}</strong>
        <span>${escapeHtml(isRtl ? UNIFIED_RUBRIC_FLEXIBILITY_NOTE_AR : UNIFIED_RUBRIC_FLEXIBILITY_NOTE_EN)}</span>
      </div>
      <div style="margin-top:10px;">
        <div style="font-size:11.5px; font-weight:800; color:#14532D; margin-bottom:4px;">
          ${isRtl ? 'مصفوفة اعتماد المسابقة التربوية (جدول المواصفات · المقاربة بالكفايات · هرم بلوم · شبكة التصحيح):' : 'Competition Accreditation Matrix (6 Modern Curriculum & Competency Standards):'}
        </div>
        <table class="of-tf-table" style="font-size:10.5px;">
          <thead>
            <tr>
              <th style="width:24%; text-align:center;">${isRtl ? 'البعد التربوي' : 'Dimension'}</th>
              <th style="width:76%; text-align:start;">${isRtl ? 'المؤشر الأساسي للتحقق والاعتماد' : 'Core Verification Indicator'}</th>
            </tr>
          </thead>
          <tbody>
            ${COMPETITION_ACCREDITATION_STANDARDS.map(
              (std) => `
                <tr>
                  <td style="font-weight:700; color:#14532D; text-align:center;">${escapeHtml(isRtl ? std.matrixLabelAr : std.matrixLabelEn)}</td>
                  <td>${escapeHtml(isRtl ? std.matrixIndicatorAr : std.matrixIndicatorEn)}</td>
                </tr>
              `
            ).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function getOfficialStyles(isRtl: boolean): string {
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
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .of-doc-sheet {
      width: 100%;
      max-width: 794px;
      margin: 0 auto;
      background: #FFFFFF;
      padding: 16px 22px 14px;
      font-size: 12px;
      line-height: 1.55;
      color: #1A2421;
    }
    .of-page-break {
      page-break-before: always;
      break-before: page;
      margin-top: 22px;
      border-top: 2px dashed #CBD5E1;
      padding-top: 20px;
    }
    @media print {
      .of-doc-sheet { padding: 0; max-width: none; }
      .of-page-break { margin-top: 0; border-top: 0; padding-top: 0; }
    }

    /* Official Header Box matching uploaded Lebanese Religious Education Association template */
    .of-header-box {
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
    .of-logo-col {
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 62px;
    }
    .of-logo {
      max-width: 72px;
      max-height: 64px;
      width: auto;
      height: auto;
      object-fit: contain;
    }
    .of-logo-spacer {
      width: 64px;
      height: 64px;
    }
    .of-center-col {
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 1px;
    }
    .of-org-main {
      font-size: 15px;
      font-weight: 800;
      color: #14532D;
      line-height: 1.28;
    }
    .of-org-sub {
      font-size: 12.5px;
      font-weight: 700;
      color: #1E3A2A;
      line-height: 1.25;
    }
    .of-org-school {
      font-size: 12px;
      font-weight: 700;
      color: #1E3A2A;
      line-height: 1.25;
    }
    .of-title-badge {
      margin-top: 4px;
      background: #EDF7F0;
      border: 1.2px solid #14532D;
      border-radius: 6px;
      padding: 2px 16px;
      font-size: 12.5px;
      font-weight: 800;
      color: #14532D;
    }

    /* Student & Exam Metadata Box */
    .of-meta-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 7px;
      border: 1.4px solid #14532D;
      font-size: 11.5px;
    }
    .of-meta-table td {
      border: 1px solid #14532D;
      padding: 4px 8px;
      vertical-align: middle;
    }
    .of-meta-name { width: 48%; }
    .of-meta-date { width: 29%; }
    .of-meta-score {
      width: 23%;
      background: #F0F8F2;
      text-align: center;
    }
    .of-score-label {
      font-size: 11px;
      font-weight: 700;
      color: #14532D;
      margin-bottom: 1px;
    }
    .of-score-val {
      font-size: 14px;
      font-weight: 800;
      color: #14532D;
      font-variant-numeric: tabular-nums;
    }
    .of-dots {
      color: #64748B;
      letter-spacing: 0.4px;
    }

    /* Topic Banner */
    .of-topic-bar {
      background: #F0F8F2;
      border: 1.2px solid #14532D;
      border-radius: 5px;
      padding: 5px 12px;
      text-align: center;
      font-size: 13px;
      font-weight: 800;
      color: #14532D;
      margin-bottom: 8px;
    }

    /* Section Header Bar (Exact uploaded sheet styling) */
    .of-section-block {
      margin-bottom: 9px;
    }
    .of-section-block:last-child {
      margin-bottom: 0;
    }
    .of-sec-bar {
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
    .of-sec-bar-cont {
      background: #F6FBF8;
      padding: 3px 10px;
      margin-bottom: 4px;
    }
    .of-sec-bar-cont .of-sec-title {
      font-size: 11.2px;
    }
    .of-sec-title {
      font-size: 12px;
      font-weight: 700;
      color: #14532D;
      flex: 1;
    }
    .of-sec-marks {
      font-size: 11.5px;
      font-weight: 800;
      color: #14532D;
      white-space: nowrap;
      flex-shrink: 0;
    }

    /* Official Forest-Green Table (True/False, Matching, Categorization, Barème) */
    .of-tf-table {
      width: 100%;
      border-collapse: collapse;
      border: 1.2px solid #14532D;
      font-size: 11.6px;
      margin-bottom: 4px;
    }
    .of-tf-table thead {
      display: table-header-group;
    }
    .of-tf-table th {
      background: #14532D;
      color: #FFFFFF;
      font-weight: 700;
      padding: 5px 7px;
      border: 1px solid #14532D;
    }
    .of-tf-table td {
      border: 1px solid #B7D2C3;
      padding: 5px 8px;
      vertical-align: top;
    }
    .of-tf-table tr {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .of-col-num {
      text-align: center;
      font-weight: 800;
      color: #14532D;
      vertical-align: middle !important;
    }
    .of-col-stmt {
      text-align: ${isRtl ? 'right' : 'left'};
    }
    .of-col-sign {
      text-align: center;
      vertical-align: middle !important;
    }
    .of-stmt-text {
      font-weight: 600;
      color: #111827;
      margin-bottom: 3px;
    }
    .of-corr-line {
      font-size: 11.2px;
      color: #374151;
    }
    .of-corr-lbl {
      font-weight: 700;
      color: #14532D;
      margin-inline-end: 4px;
    }
    .of-empty-sign {
      font-size: 12.5px;
      color: #475569;
      font-weight: 700;
    }

    /* Crimson Answer Key & Barème Ink */
    .of-red-strong { color: #A61C1C; font-weight: 800; }
    .of-red-sign { color: #A61C1C; font-weight: 800; font-size: 13.5px; }
    .of-red-text { color: #A61C1C; font-weight: 700; }
    .of-red-sub { color: #A61C1C; font-size: 10.6px; font-weight: 700; margin-top: 1px; }

    /* Numbered Items (Block layout so native browser print paginates consecutively between questions) */
    .of-items-list {
      display: block;
    }
    .of-q-item {
      padding: 5px 7px;
      margin-bottom: 4px;
      border-bottom: 1px dashed #CBD5E1;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .of-q-item:last-child {
      border-bottom: 0;
      margin-bottom: 0;
    }
    .of-scenario-box {
      background: #F6FBF8;
      border: 1px solid #C5DDD0;
      border-radius: 5px;
      padding: 5px 9px;
      margin-bottom: 5px;
      font-size: 11.4px;
      color: #1E293B;
    }
    .of-q-stem {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 5px;
      margin-bottom: 4px;
    }
    .of-q-num {
      font-weight: 800;
      color: #14532D;
    }
    .of-q-text {
      font-weight: 700;
      color: #111827;
      flex: 1;
    }
    .of-q-marks {
      font-size: 11px;
      font-weight: 700;
      color: #14532D;
    }
    .of-opts-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 4px 12px;
      padding-inline-start: 12px;
    }
    .of-opt-item {
      display: flex;
      align-items: baseline;
      gap: 5px;
      font-size: 11.6px;
      color: #1F2937;
      padding: 2px 5px;
      border-radius: 4px;
    }
    .of-opt-correct {
      color: #A61C1C;
      font-weight: 800;
      background: #FEF2F2;
      border: 1px solid #FECACA;
    }
    .of-opt-box {
      font-weight: 800;
      font-size: 12px;
    }
    .of-opt-letter {
      font-weight: 800;
      color: #14532D;
    }
    .of-opt-correct .of-opt-letter { color: #A61C1C; }
    .of-key-note {
      margin-top: 4px;
      padding-inline-start: 12px;
      font-size: 11px;
      color: #A61C1C;
      font-weight: 600;
    }

    /* Sequencing & Matching & Categorization */
    .of-seq-list {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding-inline-start: 12px;
    }
    .of-seq-row {
      display: flex;
      align-items: center;
      gap: 7px;
      font-size: 11.6px;
    }
    .of-seq-box {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 22px;
      height: 20px;
      border: 1.2px solid #14532D;
      border-radius: 4px;
      font-size: 11.5px;
      flex-shrink: 0;
    }
    .of-match-cell { font-size: 11.4px; }
    .of-match-mid { text-align: center; vertical-align: middle !important; font-weight: 700; }
    .of-word-bank {
      background: #F6FBF8;
      border: 1px dashed #14532D;
      border-radius: 5px;
      padding: 4px 9px;
      margin-bottom: 5px;
      font-size: 11.4px;
      color: #14532D;
    }
    .of-cat-cell { min-height: 46px; }
    .of-dot-line {
      border-bottom: 1px dotted #94A3B8;
      height: 17px;
      margin-bottom: 2px;
    }

    .of-total-row td {
      background: #EDF7F0;
      font-weight: 800;
      color: #14532D;
    }

    /* Official Footer matching uploaded PDF */
    .of-footer {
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

function buildSingleCopyInnerHtml(
  sections: GroupedSection[],
  options: OfficialCompetitionPdfOptions,
  isAnswerKey: boolean,
  isRtl: boolean,
  resolvedAssocLogo: string,
  totalMarks: number,
  pageFooterNote: string
): string {
  const headerHtml = buildOfficialHeaderHtml(
    options,
    isAnswerKey,
    isRtl,
    resolvedAssocLogo,
    totalMarks
  );

  const sectionsHtml = sections
    .map((sec, idx) =>
      buildSectionHtml(sec, idx, isAnswerKey, isRtl, options.baremeMap)
    )
    .join('');

  const baremeSummary =
    isAnswerKey && options.showBaremeSummaryTable
      ? buildBaremeSummaryTableHtml(sections, totalMarks, isRtl)
      : '';

  const footerRight = [
    options.associationName,
    options.departmentName,
    options.schoolName,
  ]
    .filter(Boolean)
    .join(' - ');

  return `
    ${headerHtml}
    ${sectionsHtml}
    ${baremeSummary}
    <div class="of-footer">
      <span>${escapeHtml(footerRight)}</span>
      <strong style="color:#14532D;">${isRtl ? 'بالتوفيق والنجاح' : 'Best Wishes'}</strong>
      <span>${escapeHtml(pageFooterNote)}</span>
    </div>
  `;
}

export function buildOfficialCompetitionPrintHtml(
  competition: ElectronicCompetition,
  lang: AppLanguage,
  options: OfficialCompetitionPdfOptions,
  inlinedAssociationLogo?: string
): string {
  const isRtl = lang === 'ar';
  const cleanCompetition = sanitizeCompetitionForStandards(competition);
  const questions = cleanCompetition.questions || [];
  const sections = groupCompetitionQuestions(questions, options.baremeMap);
  const totalMarks = computeTotalBaremeMarks(questions, options.baremeMap);
  const resolvedLogo = inlinedAssociationLogo || options.associationLogoUrl;

  const copies: string[] = [];
  if (options.variant === 'student' || options.variant === 'both') {
    copies.push(`
      <div class="of-doc-sheet">
        ${buildSingleCopyInnerHtml(
          sections,
          options,
          false,
          isRtl,
          resolvedLogo,
          totalMarks,
          isRtl ? 'نسخة الطالب' : 'Student Copy'
        )}
      </div>
    `);
  }
  if (options.variant === 'answer_key' || options.variant === 'both') {
    copies.push(`
      <div class="of-doc-sheet ${copies.length > 0 ? 'of-page-break' : ''}">
        ${buildSingleCopyInnerHtml(
          sections,
          options,
          true,
          isRtl,
          resolvedLogo,
          totalMarks,
          isRtl ? 'نموذج التصحيح والباريم' : 'Answer Key & Barème'
        )}
      </div>
    `);
  }

  const resolvedWatermarkText = resolvePdfWatermarkText(options.watermark, {
    schoolName: options.schoolName || options.associationName,
    teacherName: options.teacherName,
    lang,
  });
  const watermarkCss = resolvedWatermarkText ? getPdfWatermarkStyles(lang) : '';
  const watermarkOverlayHtml = resolvedWatermarkText
    ? buildPdfWatermarkOverlayHtml(resolvedWatermarkText, {
        strength: options.watermark?.strength,
        fixedForPrint: true,
      })
    : '';

  return `<!DOCTYPE html>
<html lang="${isRtl ? 'ar' : 'en'}" dir="${isRtl ? 'rtl' : 'ltr'}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(options.topicTitle || competition.title)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@600;700;800&family=Tajawal:wght@500;700;800&display=swap" rel="stylesheet" />
  <style>${getOfficialStyles(isRtl)}${watermarkCss}</style>
</head>
<body>
  ${watermarkOverlayHtml}
  ${copies.join('\n')}
</body>
</html>`;
}

let cachedLogoDataUrl: string | null = null;

async function resolveImageAsDataUrl(url: string): Promise<string> {
  if (!url) return '';
  if (url.startsWith('data:')) return url;
  if (url === OFFICIAL_ASSOCIATION_LOGO_PATH && cachedLogoDataUrl) {
    return cachedLogoDataUrl;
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
      cachedLogoDataUrl = dataUrl;
    }
    return dataUrl || url;
  } catch {
    return url;
  }
}

/**
 * Opens clean hidden iframe print dialog (zero window.open, works cleanly in iframe sandboxes).
 */
export async function printOfficialCompetitionPdf(
  competition: ElectronicCompetition,
  lang: AppLanguage,
  options: OfficialCompetitionPdfOptions
): Promise<void> {
  const inlinedLogo = options.showAssociationLogo
    ? await resolveImageAsDataUrl(options.associationLogoUrl)
    : '';
  const html = buildOfficialCompetitionPrintHtml(
    competition,
    lang,
    options,
    inlinedLogo
  );

  printHtmlViaHiddenIframe(html, { fontWaitMs: 1200, printDelayMs: 180, cleanupDelayMs: 1500 });
}

/**
 * Generates and downloads a crisp multi-page A4 Portrait PDF (.pdf) directly
 * preserving Arabic RTL shaping, the uploaded Association Logo, Forest Green styling,
 * and clean pagination without cutting through question blocks.
 */
export async function downloadOfficialCompetitionPdf(
  competition: ElectronicCompetition,
  lang: AppLanguage,
  options: OfficialCompetitionPdfOptions
): Promise<void> {
  const isRtl = lang === 'ar';
  const questions = competition.questions || [];
  const sections = groupCompetitionQuestions(questions, options.baremeMap);
  const totalMarks = computeTotalBaremeMarks(questions, options.baremeMap);

  const inlinedLogo = options.showAssociationLogo
    ? await resolveImageAsDataUrl(options.associationLogoUrl)
    : '';
  const inlinedSchoolLogo = options.secondarySchoolLogoUrl
    ? await resolveImageAsDataUrl(options.secondarySchoolLogoUrl)
    : '';

  const effectiveOptions: OfficialCompetitionPdfOptions = {
    ...options,
    associationLogoUrl: inlinedLogo,
    secondarySchoolLogoUrl: inlinedSchoolLogo,
  };

  if (document.fonts && typeof document.fonts.ready?.then === 'function') {
    await Promise.race([
      document.fonts.ready,
      new Promise((resolve) => window.setTimeout(resolve, 1400)),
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
  host.style.left = '-10000px';
  host.style.top = '0';
  host.style.width = `${pageW}px`;
  host.style.background = '#FFFFFF';
  host.style.zIndex = '-1';
  host.style.pointerEvents = 'none';
  host.setAttribute('dir', isRtl ? 'rtl' : 'ltr');

  const resolvedWatermarkText = resolvePdfWatermarkText(options.watermark, {
    schoolName: options.schoolName || options.associationName,
    teacherName: options.teacherName,
    lang,
  });
  const watermarkCss = resolvedWatermarkText ? getPdfWatermarkStyles(lang) : '';
  const watermarkOverlayHtml = resolvedWatermarkText
    ? buildPdfWatermarkOverlayHtml(resolvedWatermarkText, {
        strength: options.watermark?.strength,
        fixedForPrint: false,
      })
    : '';

  const styleEl = document.createElement('style');
  styleEl.textContent = `${getOfficialStyles(isRtl)}${watermarkCss}`;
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
    if (options.variant === 'student' || options.variant === 'both') {
      variantsToRender.push(false);
    }
    if (options.variant === 'answer_key' || options.variant === 'both') {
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
      options.associationName,
      options.departmentName,
      options.schoolName,
    ]
      .filter(Boolean)
      .join(' - ');

    for (const isAnswerKey of variantsToRender) {
      const headerHtml = buildOfficialHeaderHtml(
        effectiveOptions,
        isAnswerKey,
        isRtl,
        inlinedLogo,
        totalMarks
      );

      // Live DOM probe container matching the exact page body width & typography
      // so consecutive questions and table rows pack tightly across pages without gaps or clipping.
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

      // 1. Official header at top of page 1 for this copy
      appendBlockFlow(`<div class="of-header-wrap">${headerHtml}</div>`);

      // 2. Pack every section item-by-item / row-by-row consecutively
      for (let secIdx = 0; secIdx < sections.length; secIdx++) {
        const sec = sections[secIdx];
        const barHtml = buildSectionBarHtml(sec, secIdx, isRtl, false);
        const contBarHtml = buildSectionBarHtml(sec, secIdx, isRtl, true);

        if (sec.type === 'true_false_justify') {
          const theadHtml = buildTrueFalseTableHeadHtml(isRtl);
          let activeTbody: HTMLTableSectionElement | null = null;

          for (let qIdx = 0; qIdx < sec.questions.length; qIdx++) {
            const rowHtml = buildTrueFalseRowHtml(
              sec.questions[qIdx],
              qIdx,
              isAnswerKey,
              isRtl,
              effectiveOptions.baremeMap
            );

            if (qIdx === 0 || !activeTbody) {
              const secEl = createElementFromHtml(`
                <div class="of-section-block">
                  ${barHtml}
                  <table class="of-tf-table">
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
                  <div class="of-section-block">
                    ${contBarHtml}
                    <table class="of-tf-table">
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

          for (let qIdx = 0; qIdx < sec.questions.length; qIdx++) {
            const itemHtml = buildQuestionItemHtml(
              sec.type,
              sec.questions[qIdx],
              qIdx,
              isAnswerKey,
              isRtl,
              effectiveOptions.baremeMap
            );

            if (qIdx === 0 || !activeList) {
              const secEl = createElementFromHtml(`
                <div class="of-section-block">
                  ${barHtml}
                  <div class="of-items-list">${itemHtml}</div>
                </div>
              `);
              probe.appendChild(secEl);
              if (probe.children.length > 1 && getProbeHeight() > maxBodyH) {
                secEl.remove();
                commitPage();
                probe.appendChild(secEl);
              }
              activeList = secEl.querySelector('.of-items-list');
            } else {
              const itemEl = createElementFromHtml(itemHtml);
              activeList.appendChild(itemEl);
              if (getProbeHeight() > maxBodyH) {
                itemEl.remove();
                commitPage();
                const contSecEl = createElementFromHtml(`
                  <div class="of-section-block">
                    ${contBarHtml}
                    <div class="of-items-list"></div>
                  </div>
                `);
                probe.appendChild(contSecEl);
                activeList = contSecEl.querySelector('.of-items-list');
                if (activeList) {
                  activeList.appendChild(itemEl);
                }
              }
            }
          }
        }
      }

      // 3. Barème summary table flows right after the last question if space permits
      if (isAnswerKey && effectiveOptions.showBaremeSummaryTable) {
        appendBlockFlow(buildBaremeSummaryTableHtml(sections, totalMarks, isRtl));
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
          <div class="of-footer" style="position:relative;z-index:1;">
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

    const safeName = (options.topicTitle || competition.title || 'competition')
      .replace(/[^\w\u0600-\u06FF-]+/g, '_')
      .slice(0, 55);
    const suffix =
      options.variant === 'student'
        ? 'student'
        : options.variant === 'answer_key'
        ? 'bareme'
        : 'official_with_bareme';
    pdf.save(`${safeName}_${suffix}.pdf`);
  } finally {
    host.remove();
  }
}
