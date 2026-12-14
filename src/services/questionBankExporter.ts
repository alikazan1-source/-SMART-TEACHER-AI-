import {
  buildSafeXlsxUint8Array,
  downloadSafeXlsx,
  type SafeXlsxSheet,
} from './safeXlsxBuilder';
import type { AppLanguage, LessonProject, QuestionBankItem } from '../types/lesson';

export type BloomLevelKey =
  | 'remember'
  | 'understand'
  | 'apply'
  | 'analyze'
  | 'evaluate'
  | 'create';

export interface BloomLevelMeta {
  key: BloomLevelKey;
  labelAr: string;
  labelEn: string;
  shortAr: string;
  shortEn: string;
  barColor: string;
}

export const BLOOM_LEVELS_META: BloomLevelMeta[] = [
  {
    key: 'remember',
    labelAr: 'التذكر',
    labelEn: 'Remember',
    shortAr: 'التذكر',
    shortEn: 'Remember',
    barColor: '#0B1F3A',
  },
  {
    key: 'understand',
    labelAr: 'الفهم',
    labelEn: 'Understand',
    shortAr: 'الفهم',
    shortEn: 'Understand',
    barColor: '#1B3B66',
  },
  {
    key: 'apply',
    labelAr: 'التطبيق',
    labelEn: 'Apply',
    shortAr: 'التطبيق',
    shortEn: 'Apply',
    barColor: '#2E5B88',
  },
  {
    key: 'analyze',
    labelAr: 'التحليل',
    labelEn: 'Analyze',
    shortAr: 'التحليل',
    shortEn: 'Analyze',
    barColor: '#5B7A6C',
  },
  {
    key: 'evaluate',
    labelAr: 'التقويم',
    labelEn: 'Evaluate',
    shortAr: 'التقويم',
    shortEn: 'Evaluate',
    barColor: '#A58032',
  },
  {
    key: 'create',
    labelAr: 'الإبداع',
    labelEn: 'Create',
    shortAr: 'الإبداع',
    shortEn: 'Create',
    barColor: '#C6A253',
  },
];

/**
 * Normalizes any Arabic or English Bloom's Taxonomy label (including diacritics or variants)
 * into one of the 6 canonical BloomLevelKey values.
 */
export function normalizeBloomLevel(raw?: string | null): BloomLevelKey {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // strip Arabic tashkeel
    .replace(/[أإآ]/g, 'ا');

  if (!cleaned) return 'understand';

  if (
    cleaned.includes('remember') ||
    cleaned.includes('recall') ||
    cleaned.includes('knowledge') ||
    cleaned.includes('تذكر') ||
    cleaned.includes('حفظ') ||
    cleaned.includes('معرف')
  ) {
    return 'remember';
  }
  if (
    cleaned.includes('understand') ||
    cleaned.includes('comprehen') ||
    cleaned.includes('فهم') ||
    cleaned.includes('استيعاب')
  ) {
    return 'understand';
  }
  if (
    cleaned.includes('apply') ||
    cleaned.includes('appli') ||
    cleaned.includes('تطبيق') ||
    cleaned.includes('ممارس')
  ) {
    return 'apply';
  }
  if (
    cleaned.includes('analy') ||
    cleaned.includes('تحليل') ||
    cleaned.includes('استنتاج') ||
    cleaned.includes('مقارن')
  ) {
    return 'analyze';
  }
  if (
    cleaned.includes('evaluat') ||
    cleaned.includes('judg') ||
    cleaned.includes('تقويم') ||
    cleaned.includes('تقييم') ||
    cleaned.includes('نقد')
  ) {
    return 'evaluate';
  }
  if (
    cleaned.includes('creat') ||
    cleaned.includes('synth') ||
    cleaned.includes('design') ||
    cleaned.includes('ابداع') ||
    cleaned.includes('ابتكار') ||
    cleaned.includes('انشاء') ||
    cleaned.includes('تركيب') ||
    cleaned.includes('تصميم')
  ) {
    return 'create';
  }

  return 'understand';
}

export function getBloomLabel(key: BloomLevelKey, lang: AppLanguage): string {
  const found = BLOOM_LEVELS_META.find((b) => b.key === key);
  if (!found) return key;
  return lang === 'ar' ? found.labelAr : found.labelEn;
}

export function getQuestionTypeLabel(
  type: QuestionBankItem['type'],
  lang: AppLanguage
): string {
  const isRtl = lang === 'ar';
  switch (type) {
    case 'mcq':
      return isRtl ? 'اختيار من متعدد' : 'Multiple Choice';
    case 'true_false':
      return isRtl ? 'صح وخطأ' : 'True / False';
    case 'fill_blank':
      return isRtl ? 'إكمال الفراغ' : 'Fill in the Blank';
    case 'short_answer':
    default:
      return isRtl ? 'مقالي قصير' : 'Short Answer';
  }
}

export type DifficultyLevelKey = 'easy' | 'medium' | 'hard';

export interface DifficultyLevelMeta {
  key: DifficultyLevelKey;
  labelAr: string;
  labelEn: string;
  abilityHintAr: string;
  abilityHintEn: string;
  barColor: string;
}

export const DIFFICULTY_LEVELS_META: DifficultyLevelMeta[] = [
  {
    key: 'easy',
    labelAr: 'سهل',
    labelEn: 'Easy',
    abilityHintAr: 'تأسيس ودعم الفهم الأساسي',
    abilityHintEn: 'Foundational support & recall',
    barColor: '#059669',
  },
  {
    key: 'medium',
    labelAr: 'متوسط',
    labelEn: 'Medium',
    abilityHintAr: 'إتقان المهارات الصفية الأساسية',
    abilityHintEn: 'Core grade-level mastery',
    barColor: '#D97706',
  },
  {
    key: 'hard',
    labelAr: 'متقدم',
    labelEn: 'Advanced',
    abilityHintAr: 'تفكير عليا وإثراء للموهوبين',
    abilityHintEn: 'Higher-order & enrichment',
    barColor: '#0B1F3A',
  },
];

/**
 * Normalizes any Arabic or English difficulty label into 'easy' | 'medium' | 'hard'.
 */
export function normalizeDifficultyLevel(raw?: string | null): DifficultyLevelKey {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا');

  if (!cleaned) return 'medium';

  if (
    cleaned === 'easy' ||
    cleaned.includes('easy') ||
    cleaned.includes('foundational') ||
    cleaned.includes('beginner') ||
    cleaned.includes('basic') ||
    cleaned.includes('سهل') ||
    cleaned.includes('مبتدئ') ||
    cleaned.includes('تاسيس')
  ) {
    return 'easy';
  }

  if (
    cleaned === 'hard' ||
    cleaned === 'advanced' ||
    cleaned.includes('hard') ||
    cleaned.includes('advanc') ||
    cleaned.includes('challeng') ||
    cleaned.includes('enrich') ||
    cleaned.includes('متقدم') ||
    cleaned.includes('صعب') ||
    cleaned.includes('اثرا')
  ) {
    return 'hard';
  }

  return 'medium';
}

export function getDifficultyLabel(
  difficulty: QuestionBankItem['difficulty'] | string | undefined,
  lang: AppLanguage
): string {
  const isRtl = lang === 'ar';
  const normalized = normalizeDifficultyLevel(difficulty);
  switch (normalized) {
    case 'easy':
      return isRtl ? 'سهل' : 'Easy';
    case 'hard':
      return isRtl ? 'متقدم' : 'Advanced';
    case 'medium':
    default:
      return isRtl ? 'متوسط' : 'Medium';
  }
}

export interface DifficultyDistributionEntry {
  key: DifficultyLevelKey;
  labelAr: string;
  labelEn: string;
  barColor: string;
  count: number;
  percentage: number;
}

export function computeDifficultyDistribution(
  questions: Pick<QuestionBankItem, 'difficulty'>[]
): DifficultyDistributionEntry[] {
  const counts: Record<DifficultyLevelKey, number> = {
    easy: 0,
    medium: 0,
    hard: 0,
  };

  for (const q of questions) {
    counts[normalizeDifficultyLevel(q.difficulty)] += 1;
  }

  const total = questions.length;
  return DIFFICULTY_LEVELS_META.map((meta) => ({
    key: meta.key,
    labelAr: meta.labelAr,
    labelEn: meta.labelEn,
    barColor: meta.barColor,
    count: counts[meta.key],
    percentage: total > 0 ? Math.round((counts[meta.key] / total) * 100) : 0,
  }));
}

export interface FlattenedQuestionItem {
  projectId: string;
  projectTitle: string;
  subject: string;
  stage: string;
  grade: string;
  semester: string;
  question: QuestionBankItem;
  bloomKey: BloomLevelKey;
  difficultyKey: DifficultyLevelKey;
}

export function flattenProjectQuestions(projects: LessonProject[]): FlattenedQuestionItem[] {
  const items: FlattenedQuestionItem[] = [];
  for (const project of projects) {
    const bank = project.questionBank || [];
    for (const q of bank) {
      items.push({
        projectId: project.id,
        projectTitle: project.title || '',
        subject: project.subject || '',
        stage: project.stage || '',
        grade: project.grade || '',
        semester: project.semester || '',
        question: q,
        bloomKey: normalizeBloomLevel(q.bloomLevel),
        difficultyKey: normalizeDifficultyLevel(q.difficulty),
      });
    }
  }
  return items;
}

export interface BloomDistributionEntry {
  key: BloomLevelKey;
  labelAr: string;
  labelEn: string;
  barColor: string;
  count: number;
  percentage: number;
}

export function computeBloomDistribution(
  questions: Pick<QuestionBankItem, 'bloomLevel'>[]
): BloomDistributionEntry[] {
  const counts: Record<BloomLevelKey, number> = {
    remember: 0,
    understand: 0,
    apply: 0,
    analyze: 0,
    evaluate: 0,
    create: 0,
  };

  for (const q of questions) {
    const key = normalizeBloomLevel(q.bloomLevel);
    counts[key] += 1;
  }

  const total = questions.length;
  return BLOOM_LEVELS_META.map((meta) => ({
    key: meta.key,
    labelAr: meta.labelAr,
    labelEn: meta.labelEn,
    barColor: meta.barColor,
    count: counts[meta.key],
    percentage: total > 0 ? Math.round((counts[meta.key] / total) * 100) : 0,
  }));
}

function buildExportTableMatrix(
  items: FlattenedQuestionItem[],
  lang: AppLanguage
): { headers: string[]; rows: (string | number)[][] } {
  const isRtl = lang === 'ar';
  const headers = isRtl
    ? [
        '#',
        'عنوان الدرس',
        'المادة',
        'المرحلة',
        'الصف الدراسي',
        'الفصل الدراسي',
        'نوع السؤال',
        'مستوى بلوم',
        'الصعوبة',
        'المصدر',
        'رقم الصفحة',
        'نص السؤال',
        'الخيارات',
        'الإجابة النموذجية',
        'الشرح والتعليل',
      ]
    : [
        '#',
        'Lesson Title',
        'Subject',
        'Stage',
        'Grade',
        'Semester',
        'Question Type',
        "Bloom's Level",
        'Difficulty',
        'Origin',
        'Page Ref',
        'Question',
        'Options',
        'Model Answer',
        'Explanation',
      ];

  const rows = items.map((entry, idx) => {
    const q = entry.question;
    const optionsJoined = (q.options || []).filter(Boolean).join(' | ');
    const originLabel =
      q.origin === 'source'
        ? isRtl
          ? 'من المصدر الأصلي'
          : 'Original Source'
        : isRtl
        ? 'مقترح ذكي'
        : 'AI Enriched';

    return [
      idx + 1,
      entry.projectTitle,
      entry.subject,
      entry.stage,
      entry.grade,
      entry.semester,
      getQuestionTypeLabel(q.type, lang),
      getBloomLabel(entry.bloomKey, lang),
      getDifficultyLabel(q.difficulty, lang),
      originLabel,
      q.pageRef || '',
      q.question || '',
      optionsJoined,
      q.answer || '',
      q.explanation || '',
    ];
  });

  return { headers, rows };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function sanitizeFileBase(name: string): string {
  return (name || 'question_bank')
    .replace(/[^\w\u0600-\u06FF-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 60);
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildQuestionsCsvString(
  items: FlattenedQuestionItem[],
  lang: AppLanguage
): string {
  const { headers, rows } = buildExportTableMatrix(items, lang);
  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  // UTF-8 BOM guarantees proper Arabic rendering when opened directly in Excel
  return `\uFEFF${csvLines.join('\r\n')}`;
}

/**
 * Exports all supplied Question Bank items into a single UTF-8 BOM CSV file
 * that opens cleanly in Microsoft Excel, Google Sheets, and Apple Numbers with full Arabic support.
 */
export function exportQuestionsToCsv(
  items: FlattenedQuestionItem[],
  lang: AppLanguage,
  fileNamePrefix = 'smart_teacher_question_bank'
): void {
  const csvContent = buildQuestionsCsvString(items, lang);
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const dateStamp = new Date().toISOString().slice(0, 10);
  triggerBlobDownload(blob, `${sanitizeFileBase(fileNamePrefix)}_${dateStamp}.csv`);
}

function buildQuestionsSheets(
  items: FlattenedQuestionItem[],
  lang: AppLanguage
): SafeXlsxSheet[] {
  const isRtl = lang === 'ar';
  const { headers, rows } = buildExportTableMatrix(items, lang);

  // Sheet 1: All Questions
  const questionsSheet: SafeXlsxSheet = {
    name: isRtl ? 'بنك الأسئلة' : 'Question Bank',
    rows: [headers, ...rows],
    colWidths: [
      5,  // #
      28, // Lesson Title
      18, // Subject
      16, // Stage
      18, // Grade
      15, // Semester
      18, // Question Type
      14, // Bloom
      11, // Difficulty
      16, // Origin
      12, // Page Ref
      46, // Question
      42, // Options
      30, // Model Answer
      38, // Explanation
    ],
    rtl: isRtl,
    headerRowIndex: 0,
  };

  // Sheet 2: Bloom's Taxonomy Distribution Summary
  const distribution = computeBloomDistribution(items.map((i) => i.question));
  const summaryHeaders = isRtl
    ? ['مستوى تصنيف بلوم', 'عدد الأسئلة', 'النسبة المئوية (%)']
    : ["Bloom's Taxonomy Level", 'Question Count', 'Percentage (%)'];
  const summaryRows: (string | number)[][] = distribution.map((d) => [
    isRtl ? d.labelAr : d.labelEn,
    d.count,
    `${d.percentage}%`,
  ]);
  summaryRows.push([isRtl ? 'الإجمالي' : 'Total', items.length, '100%']);

  const summarySheet: SafeXlsxSheet = {
    name: isRtl ? 'توزيع بلوم' : 'Bloom Summary',
    rows: [summaryHeaders, ...summaryRows],
    colWidths: [24, 16, 18],
    rtl: isRtl,
    headerRowIndex: 0,
  };

  return [questionsSheet, summarySheet];
}

export async function buildQuestionsExcelBytes(
  items: FlattenedQuestionItem[],
  lang: AppLanguage
): Promise<Uint8Array> {
  return buildSafeXlsxUint8Array(buildQuestionsSheets(items, lang));
}

/**
 * Exports all supplied Question Bank items into a native multi-sheet Excel (.xlsx) workbook:
 * - Sheet 1: Full Question Bank table with formatted column widths and RTL sheet view for Arabic
 * - Sheet 2: Bloom's Taxonomy distribution summary table
 */
export async function exportQuestionsToExcel(
  items: FlattenedQuestionItem[],
  lang: AppLanguage,
  fileNamePrefix = 'smart_teacher_question_bank'
): Promise<void> {
  const dateStamp = new Date().toISOString().slice(0, 10);
  await downloadSafeXlsx(
    buildQuestionsSheets(items, lang),
    `${sanitizeFileBase(fileNamePrefix)}_${dateStamp}.xlsx`
  );
}
