import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  ImageRun,
  Packer,
  PageBreak,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import type {
  AppLanguage,
  CompetitionQuestion,
  CompetitionQuestionType,
  ElectronicCompetition,
} from '../types/lesson';
import {
  computeTotalBaremeMarks,
  defaultSubBreakdownForQuestion,
  formatMarksAr,
  OFFICIAL_ASSOCIATION_LOGO_PATH,
  toArabicDigits,
  type OfficialCompetitionPdfOptions,
} from './competitionPdfExporter';
import { COMPETITION_BLOOM_LABELS } from './competitionService';
import type { DocumentExportTemplateId } from './documentExportTemplates';
import {
  COMPETITION_ACCREDITATION_STANDARDS,
  sanitizeCompetitionForStandards,
  stripCompetitionReferenceDocumentMentions,
  UNIFIED_RUBRIC_FLEXIBILITY_NOTE_AR,
  UNIFIED_RUBRIC_FLEXIBILITY_NOTE_EN,
} from './competitionStandards';

export interface OfficialCompetitionWordOptions extends OfficialCompetitionPdfOptions {
  templateId: DocumentExportTemplateId;
  includeTeacherNotesBox: boolean;
  includePedagogicalFeedback: boolean;
  includePageFooter: boolean;
  customInstructions?: string;
}

/**
 * Exact 1:1 Official Competition Palette matching `competitionPdfExporter.ts`
 * (Lebanese Religious Education Association Official Sheet Design).
 */
const OFFICIAL_PDF_PALETTE = {
  green: '14532D',
  greenDark: '1E3A2A',
  mintBadge: 'EDF7F0',
  mintSoft: 'F0F8F2',
  mintSubtle: 'F6FBF8',
  rubricBg: 'F7FBF9',
  gridBorder: 'B7D2C3',
  softBorder: 'C5DDD0',
  crimson: 'A61C1C',
  correctFill: 'FEF2F2',
  correctBorder: 'FECACA',
  ink: '111827',
  body: '1F2937',
  muted: '475569',
  dots: '64748B',
  dashed: 'CBD5E1',
  white: 'FFFFFF',
} as const;

const SECTION_ORDER: CompetitionQuestionType[] = [
  'true_false_justify',
  'single_choice',
  'multi_select',
  'case_scenario',
  'sequencing',
  'matching',
  'categorization',
];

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

const SECTION_INSTRUCTIONS: Record<CompetitionQuestionType, { ar: string; en: string }> = {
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

function clean(raw: string | number | undefined | null): string {
  return stripCompetitionReferenceDocumentMentions(String(raw ?? '').replace(/\r\n/g, '\n').trim());
}

function roundQuarter(val: number): number {
  return Math.round(val * 4) / 4;
}

function makeBorders(colorHex: string, size = 4, style: (typeof BorderStyle)[keyof typeof BorderStyle] = BorderStyle.SINGLE) {
  return {
    top: { style, size, color: colorHex },
    bottom: { style, size, color: colorHex },
    left: { style, size, color: colorHex },
    right: { style, size, color: colorHex },
  };
}

function makeNoBorders() {
  return {
    top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  };
}

function run(
  text: string,
  opts: {
    isRtl: boolean;
    bold?: boolean;
    italics?: boolean;
    size?: number;
    color?: string;
    font?: string;
  }
): TextRun {
  return new TextRun({
    text: clean(text),
    bold: Boolean(opts.bold),
    italics: Boolean(opts.italics),
    size: opts.size ?? 22,
    color: opts.color || OFFICIAL_PDF_PALETTE.ink,
    font: opts.font || (opts.isRtl ? 'Tajawal' : 'Calibri'),
    rightToLeft: opts.isRtl,
  });
}

function p(
  text: string,
  opts: {
    isRtl: boolean;
    bold?: boolean;
    italics?: boolean;
    size?: number;
    color?: string;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    before?: number;
    after?: number;
    indentStart?: number;
    font?: string;
    keepNext?: boolean;
  }
): Paragraph {
  return new Paragraph({
    bidirectional: opts.isRtl,
    alignment: opts.align || (opts.isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT),
    keepNext: opts.keepNext,
    spacing: {
      before: opts.before ?? 20,
      after: opts.after ?? 35,
      line: 276,
    },
    indent: opts.indentStart ? { start: opts.indentStart } : undefined,
    children: [run(text, opts)],
  });
}

interface ResolvedWordLogo {
  bytes: Uint8Array;
  type: 'png' | 'jpg' | 'gif';
}

function decodeBase64ToBytes(b64: string): Uint8Array {
  if (typeof atob === 'function') {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }
  return Uint8Array.from(Buffer.from(b64, 'base64'));
}

async function resolveLogoBytes(src?: string): Promise<ResolvedWordLogo | null> {
  if (!src) return null;
  try {
    const dataMatch = src.match(/^data:image\/(png|jpeg|jpg|gif);base64,(.+)$/i);
    if (dataMatch) {
      const ext = dataMatch[1].toLowerCase();
      const type: 'png' | 'jpg' | 'gif' =
        ext === 'jpeg' || ext === 'jpg' ? 'jpg' : ext === 'gif' ? 'gif' : 'png';
      return {
        bytes: decodeBase64ToBytes(dataMatch[2]),
        type,
      };
    }

    if (typeof fetch === 'function' && (src.startsWith('/') || /^https?:\/\//i.test(src))) {
      const resp = await fetch(src);
      if (!resp.ok) return null;
      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      const buf = new Uint8Array(await resp.arrayBuffer());
      if (buf.byteLength === 0) return null;
      const type: 'png' | 'jpg' | 'gif' =
        ct.includes('jpeg') || ct.includes('jpg')
          ? 'jpg'
          : ct.includes('gif')
          ? 'gif'
          : 'png';
      return { bytes: buf, type };
    }
  } catch {
    return null;
  }
  return null;
}

interface GroupedSection {
  type: CompetitionQuestionType;
  instructionAr: string;
  instructionEn: string;
  questions: CompetitionQuestion[];
  sectionMarks: number;
}

function groupQuestionsByType(
  questions: CompetitionQuestion[],
  baremeMap: OfficialCompetitionPdfOptions['baremeMap']
): GroupedSection[] {
  const map = new Map<CompetitionQuestionType, CompetitionQuestion[]>();
  for (const q of questions) {
    const list = map.get(q.type) || [];
    list.push(q);
    map.set(q.type, list);
  }
  const sections: GroupedSection[] = [];
  for (const t of SECTION_ORDER) {
    const list = map.get(t);
    if (!list || list.length === 0) continue;
    const sectionMarks = roundQuarter(
      list.reduce((sum, q) => sum + (Number(baremeMap[q.id]?.marks) || 2), 0)
    );
    sections.push({
      type: t,
      instructionAr: SECTION_INSTRUCTIONS[t].ar,
      instructionEn: SECTION_INSTRUCTIONS[t].en,
      questions: list,
      sectionMarks,
    });
  }
  return sections;
}

/**
 * 1. Official Header Box matching `.of-header-box` in `competitionPdfExporter.ts`:
 * White background, Forest-Green (#14532D) outer frame, 3 columns (Assoc Logo | Org + Title Badge | School Logo).
 */
function buildOfficialHeaderBox(
  options: OfficialCompetitionWordOptions,
  isAnswerKey: boolean,
  isRtl: boolean,
  primaryLogo: ResolvedWordLogo | null,
  secondaryLogo: ResolvedWordLogo | null
): Table {
  const P = OFFICIAL_PDF_PALETTE;
  const font = isRtl ? 'Tajawal' : 'Calibri';
  const examTitle = isAnswerKey ? options.examTitleAnswerKey : options.examTitleStudent;

  const makeLogoCell = (logo: ResolvedWordLogo | null) =>
    new TableCell({
      width: { size: 16, type: WidthType.PERCENTAGE },
      verticalAlign: VerticalAlign.CENTER,
      shading: { type: ShadingType.CLEAR, fill: P.white },
      borders: makeNoBorders(),
      margins: { top: 60, bottom: 60, left: 60, right: 60 },
      children: logo
        ? [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 0, after: 0 },
              children: [
                new ImageRun({
                  data: logo.bytes,
                  type: logo.type,
                  transformation: { width: 58, height: 58 },
                }),
              ],
            }),
          ]
        : [p('', { isRtl, size: 14, align: AlignmentType.CENTER, before: 0, after: 0 })],
    });

  const centerChildren: (Paragraph | Table)[] = [
    p(options.associationName || 'جمعية التعليم الديني الإسلامي', {
      isRtl,
      bold: true,
      size: 28,
      color: P.green,
      align: AlignmentType.CENTER,
      before: 0,
      after: 20,
      font,
    }),
  ];

  if (options.departmentName?.trim()) {
    centerChildren.push(
      p(options.departmentName, {
        isRtl,
        bold: true,
        size: 23,
        color: P.greenDark,
        align: AlignmentType.CENTER,
        before: 0,
        after: 20,
        font,
      })
    );
  }

  if (options.schoolName?.trim()) {
    centerChildren.push(
      p(options.schoolName, {
        isRtl,
        bold: true,
        size: 22,
        color: P.greenDark,
        align: AlignmentType.CENTER,
        before: 0,
        after: 30,
        font,
      })
    );
  }

  // Nested Official Title Badge (.of-title-badge)
  centerChildren.push(
    new Table({
      width: { size: 88, type: WidthType.PERCENTAGE },
      alignment: AlignmentType.CENTER,
      visuallyRightToLeft: isRtl,
      borders: makeBorders(P.green, 8),
      rows: [
        new TableRow({
          children: [
            new TableCell({
              shading: { type: ShadingType.CLEAR, fill: P.mintBadge },
              borders: makeBorders(P.green, 8),
              margins: { top: 45, bottom: 45, left: 120, right: 120 },
              children: [
                p(examTitle, {
                  isRtl,
                  bold: true,
                  size: 23,
                  color: P.green,
                  align: AlignmentType.CENTER,
                  before: 0,
                  after: 0,
                  font,
                }),
              ],
            }),
          ],
        }),
      ],
    })
  );

  const centerCell = new TableCell({
    width: { size: 68, type: WidthType.PERCENTAGE },
    verticalAlign: VerticalAlign.CENTER,
    shading: { type: ShadingType.CLEAR, fill: P.white },
    borders: makeNoBorders(),
    margins: { top: 75, bottom: 75, left: 80, right: 80 },
    children: centerChildren,
  });

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    visuallyRightToLeft: isRtl,
    borders: makeBorders(P.green, 12),
    rows: [
      new TableRow({
        children: [makeLogoCell(primaryLogo), centerCell, makeLogoCell(secondaryLogo)],
      }),
    ],
  });
}

/**
 * 2. Official Student & Exam Metadata Table matching `.of-meta-table` in `competitionPdfExporter.ts`:
 * 3 columns (48% Name/Grade | 29% Date/Duration | 23% rowSpan=2 Score Box with #F0F8F2 fill).
 */
function buildOfficialMetaTable(
  options: OfficialCompetitionWordOptions,
  isAnswerKey: boolean,
  totalMarks: number,
  isRtl: boolean
): Table {
  const P = OFFICIAL_PDF_PALETTE;
  const font = isRtl ? 'Tajawal' : 'Calibri';
  const totalStr = isRtl ? toArabicDigits(totalMarks) : String(totalMarks);
  const scoreValue = isAnswerKey
    ? `${totalStr} / ${totalStr}`
    : isRtl
    ? `${totalStr} / _____`
    : `_____ / ${totalStr}`;

  const gradeValue = options.gradeLabel?.trim()
    ? `${options.gradeLabel} ........................`
    : '..................................................';

  const durationText = isRtl
    ? `${toArabicDigits(options.durationMinutes || 30)} دقيقة`
    : `${options.durationMinutes || 30} min`;

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    visuallyRightToLeft: isRtl,
    borders: makeBorders(P.green, 10),
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 48, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            borders: makeBorders(P.green, 6),
            margins: { top: 55, bottom: 55, left: 100, right: 100 },
            children: [
              new Paragraph({
                bidirectional: isRtl,
                alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
                spacing: { before: 0, after: 0 },
                children: [
                  run(isRtl ? 'الاسم والشهرة: ' : 'Student Name: ', {
                    isRtl,
                    bold: true,
                    size: 21,
                    color: P.ink,
                    font,
                  }),
                  isAnswerKey
                    ? run(isRtl ? 'نموذج التصحيح والباريم' : 'Answer Key & Barème', {
                        isRtl,
                        bold: true,
                        size: 21,
                        color: P.crimson,
                        font,
                      })
                    : run('..................................................', {
                        isRtl,
                        size: 20,
                        color: P.dots,
                        font,
                      }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 29, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            borders: makeBorders(P.green, 6),
            margins: { top: 55, bottom: 55, left: 100, right: 100 },
            children: [
              new Paragraph({
                bidirectional: isRtl,
                alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
                spacing: { before: 0, after: 0 },
                children: [
                  run(isRtl ? 'التاريخ: ' : 'Date: ', {
                    isRtl,
                    bold: true,
                    size: 21,
                    color: P.ink,
                    font,
                  }),
                  run(options.examDate || '—', {
                    isRtl,
                    size: 21,
                    color: P.body,
                    font,
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 23, type: WidthType.PERCENTAGE },
            rowSpan: 2,
            verticalAlign: VerticalAlign.CENTER,
            shading: { type: ShadingType.CLEAR, fill: P.mintSoft },
            borders: makeBorders(P.green, 6),
            margins: { top: 55, bottom: 55, left: 80, right: 80 },
            children: [
              p(isRtl ? 'العلامة المستحقة' : 'Score', {
                isRtl,
                bold: true,
                size: 20,
                color: P.green,
                align: AlignmentType.CENTER,
                before: 0,
                after: 20,
                font,
              }),
              p(scoreValue, {
                isRtl,
                bold: true,
                size: 26,
                color: P.green,
                align: AlignmentType.CENTER,
                before: 0,
                after: 0,
                font,
              }),
            ],
          }),
        ],
      }),
      new TableRow({
        children: [
          new TableCell({
            width: { size: 48, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            borders: makeBorders(P.green, 6),
            margins: { top: 55, bottom: 55, left: 100, right: 100 },
            children: [
              new Paragraph({
                bidirectional: isRtl,
                alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
                spacing: { before: 0, after: 0 },
                children: [
                  run(isRtl ? 'الصف والشعبة: ' : 'Grade & Section: ', {
                    isRtl,
                    bold: true,
                    size: 21,
                    color: P.ink,
                    font,
                  }),
                  run(gradeValue, {
                    isRtl,
                    size: 20,
                    color: options.gradeLabel?.trim() ? P.body : P.dots,
                    font,
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 29, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            borders: makeBorders(P.green, 6),
            margins: { top: 55, bottom: 55, left: 100, right: 100 },
            children: [
              new Paragraph({
                bidirectional: isRtl,
                alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
                spacing: { before: 0, after: 0 },
                children: [
                  run(isRtl ? 'المدّة: ' : 'Duration: ', {
                    isRtl,
                    bold: true,
                    size: 21,
                    color: P.ink,
                    font,
                  }),
                  run(durationText, {
                    isRtl,
                    size: 21,
                    color: P.body,
                    font,
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

/**
 * 3. Official Topic Banner Bar matching `.of-topic-bar` in `competitionPdfExporter.ts`.
 */
function buildOfficialTopicBar(options: OfficialCompetitionWordOptions, isRtl: boolean): Table {
  const P = OFFICIAL_PDF_PALETTE;
  const font = isRtl ? 'Tajawal' : 'Calibri';
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    visuallyRightToLeft: isRtl,
    borders: makeBorders(P.green, 8),
    rows: [
      new TableRow({
        children: [
          new TableCell({
            shading: { type: ShadingType.CLEAR, fill: P.mintSoft },
            borders: makeBorders(P.green, 8),
            margins: { top: 65, bottom: 65, left: 120, right: 120 },
            children: [
              new Paragraph({
                bidirectional: isRtl,
                alignment: AlignmentType.CENTER,
                spacing: { before: 0, after: 0 },
                children: [
                  run(isRtl ? 'الموضوع: ' : 'Topic: ', {
                    isRtl,
                    bold: true,
                    size: 24,
                    color: P.green,
                    font,
                  }),
                  run(options.topicTitle || options.subjectLabel, {
                    isRtl,
                    bold: true,
                    size: 24,
                    color: P.green,
                    font,
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

/**
 * 4. Official Section Header Bar matching `.of-sec-bar` in `competitionPdfExporter.ts`:
 * Mint background (#EDF7F0), soft border (#C5DDD0), thick forest-green start bar (#14532D),
 * ordinal + instruction on start side and total section marks on end side.
 */
function buildOfficialSectionBar(
  titleText: string,
  instructionText: string,
  marksText: string,
  isRtl: boolean
): Table {
  const P = OFFICIAL_PDF_PALETTE;
  const font = isRtl ? 'Tajawal' : 'Calibri';

  const startCellBorders = {
    top: { style: BorderStyle.SINGLE, size: 6, color: P.softBorder },
    bottom: { style: BorderStyle.SINGLE, size: 6, color: P.softBorder },
    right: isRtl
      ? { style: BorderStyle.SINGLE, size: 24, color: P.green }
      : { style: BorderStyle.NONE, size: 0, color: P.mintBadge },
    left: isRtl
      ? { style: BorderStyle.NONE, size: 0, color: P.mintBadge }
      : { style: BorderStyle.SINGLE, size: 24, color: P.green },
  };

  const endCellBorders = {
    top: { style: BorderStyle.SINGLE, size: 6, color: P.softBorder },
    bottom: { style: BorderStyle.SINGLE, size: 6, color: P.softBorder },
    left: isRtl
      ? { style: BorderStyle.SINGLE, size: 6, color: P.softBorder }
      : { style: BorderStyle.NONE, size: 0, color: P.mintBadge },
    right: isRtl
      ? { style: BorderStyle.NONE, size: 0, color: P.mintBadge }
      : { style: BorderStyle.SINGLE, size: 6, color: P.softBorder },
  };

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    visuallyRightToLeft: isRtl,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: 80, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            shading: { type: ShadingType.CLEAR, fill: P.mintBadge },
            borders: startCellBorders,
            margins: { top: 65, bottom: 65, left: 100, right: 110 },
            children: [
              new Paragraph({
                bidirectional: isRtl,
                alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
                keepNext: true,
                spacing: { before: 0, after: 0 },
                children: [
                  run(`${titleText}${instructionText ? ': ' : ''}`, {
                    isRtl,
                    bold: true,
                    size: 22,
                    color: P.green,
                    font,
                  }),
                  ...(instructionText
                    ? [
                        run(instructionText, {
                          isRtl,
                          bold: true,
                          size: 21,
                          color: P.green,
                          font,
                        }),
                      ]
                    : []),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 20, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            shading: { type: ShadingType.CLEAR, fill: P.mintBadge },
            borders: endCellBorders,
            margins: { top: 65, bottom: 65, left: 90, right: 90 },
            children: [
              p(marksText, {
                isRtl,
                bold: true,
                size: 21,
                color: P.green,
                align: isRtl ? AlignmentType.LEFT : AlignmentType.RIGHT,
                before: 0,
                after: 0,
                keepNext: true,
                font,
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

/**
 * 5A. Official 3-Column True/False Table matching `.of-tf-table` in `competitionPdfExporter.ts`:
 * [7% # | 75% Statement & Correction | 18% Mark (✓)/(✗)]
 */
function buildTrueFalseSectionTable(
  questions: CompetitionQuestion[],
  isAnswerKey: boolean,
  isRtl: boolean,
  baremeMap: OfficialCompetitionPdfOptions['baremeMap']
): Table {
  const P = OFFICIAL_PDF_PALETTE;
  const font = isRtl ? 'Tajawal' : 'Calibri';

  const headerRow = new TableRow({
    tableHeader: true,
    children: [
      { width: 7, label: '#' },
      { width: 75, label: isRtl ? 'العبارة والتصحيح' : 'Statement & Correction' },
      { width: 18, label: isRtl ? 'الإشارة' : 'Mark' },
    ].map(
      (col) =>
        new TableCell({
          width: { size: col.width, type: WidthType.PERCENTAGE },
          verticalAlign: VerticalAlign.CENTER,
          shading: { type: ShadingType.CLEAR, fill: P.green },
          borders: makeBorders(P.green, 6),
          margins: { top: 65, bottom: 65, left: 70, right: 70 },
          children: [
            p(col.label, {
              isRtl,
              bold: true,
              size: 20,
              color: P.white,
              align: AlignmentType.CENTER,
              before: 0,
              after: 0,
              font,
            }),
          ],
        })
    ),
  });

  const dataRows = questions.map((q, idx) => {
    const entry = baremeMap[q.id];
    const m = roundQuarter(Number(entry?.marks ?? 2));
    const isFalse = q.isTrue === false;
    const signMark = isFalse ? (m >= 2 ? 1 : 0.5) : m;
    const corrMark = isFalse ? roundQuarter(Math.max(0, m - signMark)) : 0;

    const correctionParagraph = new Paragraph({
      bidirectional: isRtl,
      alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
      spacing: { before: 35, after: 0, line: 260 },
      children: [
        run(isRtl ? 'التصحيح: ' : 'Correction: ', {
          isRtl,
          bold: true,
          size: 19,
          color: P.green,
          font,
        }),
        ...(isAnswerKey && isFalse
          ? [
              run(q.justification || q.pedagogicalFeedback || '', {
                isRtl,
                bold: true,
                size: 19,
                color: P.crimson,
                font,
              }),
              ...(corrMark > 0
                ? [
                    run(
                      ` (${isRtl ? formatMarksAr(corrMark) : `${corrMark} pts`})`,
                      {
                        isRtl,
                        bold: true,
                        size: 18,
                        color: P.crimson,
                        font,
                      }
                    ),
                  ]
                : []),
            ]
          : [
              run('..............................................................................', {
                isRtl,
                size: 19,
                color: P.dots,
                font,
              }),
            ]),
      ],
    });

    const signChildren: Paragraph[] = isAnswerKey
      ? [
          p(`( ${isFalse ? '✗' : '✓'} )`, {
            isRtl,
            bold: true,
            size: 24,
            color: P.crimson,
            align: AlignmentType.CENTER,
            before: 0,
            after: 15,
            font,
          }),
          p(`(${isRtl ? formatMarksAr(signMark) : `${signMark} pt`})`, {
            isRtl,
            bold: true,
            size: 18,
            color: P.crimson,
            align: AlignmentType.CENTER,
            before: 0,
            after: 0,
            font,
          }),
        ]
      : [
          p('(      )', {
            isRtl,
            bold: true,
            size: 22,
            color: P.muted,
            align: AlignmentType.CENTER,
            before: 0,
            after: 0,
            font,
          }),
        ];

    return new TableRow({
      cantSplit: true,
      children: [
        new TableCell({
          width: { size: 7, type: WidthType.PERCENTAGE },
          verticalAlign: VerticalAlign.CENTER,
          borders: makeBorders(P.gridBorder, 4),
          margins: { top: 65, bottom: 65, left: 60, right: 60 },
          children: [
            p(isRtl ? toArabicDigits(idx + 1) : String(idx + 1), {
              isRtl,
              bold: true,
              size: 21,
              color: P.green,
              align: AlignmentType.CENTER,
              before: 0,
              after: 0,
              font,
            }),
          ],
        }),
        new TableCell({
          width: { size: 75, type: WidthType.PERCENTAGE },
          verticalAlign: VerticalAlign.TOP,
          borders: makeBorders(P.gridBorder, 4),
          margins: { top: 65, bottom: 65, left: 95, right: 95 },
          children: [
            p(q.prompt, {
              isRtl,
              bold: true,
              size: 21,
              color: P.ink,
              before: 0,
              after: 25,
              font,
            }),
            correctionParagraph,
          ],
        }),
        new TableCell({
          width: { size: 18, type: WidthType.PERCENTAGE },
          verticalAlign: VerticalAlign.CENTER,
          borders: makeBorders(P.gridBorder, 4),
          margins: { top: 65, bottom: 65, left: 60, right: 60 },
          children: signChildren,
        }),
      ],
    });
  });

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    visuallyRightToLeft: isRtl,
    borders: makeBorders(P.green, 8),
    rows: [headerRow, ...dataRows],
  });
}

/**
 * 5B. Renders each non-True/False question in exact 1:1 parity with `buildQuestionItemHtml` in `competitionPdfExporter.ts`.
 */
function buildOfficialQuestionItemBlocks(
  sectionType: CompetitionQuestionType,
  q: CompetitionQuestion,
  idxInSection: number,
  isLastInSection: boolean,
  isAnswerKey: boolean,
  options: OfficialCompetitionWordOptions,
  isRtl: boolean
): (Paragraph | Table)[] {
  const P = OFFICIAL_PDF_PALETTE;
  const font = isRtl ? 'Tajawal' : 'Calibri';
  const letters = isRtl ? OPTION_LETTERS_AR : OPTION_LETTERS_EN;
  const numLabel = isRtl ? `${toArabicDigits(idxInSection + 1)}-` : `${idxInSection + 1}.`;
  const entry = options.baremeMap[q.id];
  const m = roundQuarter(
    Number(
      entry?.marks ??
        (sectionType === 'matching' || sectionType === 'categorization' ? 3 : 2)
    )
  );
  const subText = entry?.subBreakdown?.trim() || defaultSubBreakdownForQuestion(q, m, isRtl);
  const marksInline = isRtl
    ? `(${formatMarksAr(m)}${isAnswerKey && subText ? ` — ${subText}` : ''})`
    : `(${m} pts${isAnswerKey && subText ? ` — ${subText}` : ''})`;

  const blocks: (Paragraph | Table)[] = [];

  // Optional Scenario Box (.of-scenario-box)
  if (q.scenarioContext && q.scenarioContext.trim()) {
    blocks.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        visuallyRightToLeft: isRtl,
        borders: makeBorders(P.softBorder, 6),
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                shading: { type: ShadingType.CLEAR, fill: P.mintSubtle },
                borders: makeBorders(P.softBorder, 6),
                margins: { top: 60, bottom: 60, left: 110, right: 110 },
                children: [
                  new Paragraph({
                    bidirectional: isRtl,
                    alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
                    spacing: { before: 0, after: 0, line: 270 },
                    children: [
                      run(isRtl ? 'الموقف: ' : 'Scenario: ', {
                        isRtl,
                        bold: true,
                        size: 20,
                        color: P.green,
                        font,
                      }),
                      run(q.scenarioContext, {
                        isRtl,
                        size: 20,
                        color: P.body,
                        font,
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
        ],
      })
    );
  }

  // Stem line (.of-q-stem)
  blocks.push(
    new Paragraph({
      bidirectional: isRtl,
      alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
      keepNext: true,
      spacing: { before: 80, after: 45, line: 276 },
      children: [
        run(`${numLabel} `, { isRtl, bold: true, size: 22, color: P.green, font }),
        run(`${q.prompt} `, { isRtl, bold: true, size: 22, color: P.ink, font }),
        run(marksInline, { isRtl, bold: true, size: 19, color: P.green, font }),
      ],
    })
  );

  // SINGLE CHOICE / MULTI SELECT / CASE SCENARIO — 2-Column Options Grid (.of-opts-grid)
  if (
    sectionType === 'single_choice' ||
    sectionType === 'multi_select' ||
    sectionType === 'case_scenario'
  ) {
    const correctSet = new Set<number>(
      q.type === 'multi_select'
        ? q.correctIndices || []
        : typeof q.correctIndex === 'number'
        ? [q.correctIndex]
        : []
    );

    if (q.options && q.options.length > 0) {
      const optRows: TableRow[] = [];
      for (let i = 0; i < q.options.length; i += 2) {
        const pairIndices = [i, i + 1];
        optRows.push(
          new TableRow({
            cantSplit: true,
            children: pairIndices.map((oi) => {
              const opt = q.options?.[oi];
              if (opt === undefined) {
                return new TableCell({
                  width: { size: 50, type: WidthType.PERCENTAGE },
                  borders: makeNoBorders(),
                  margins: { top: 30, bottom: 30, left: 70, right: 70 },
                  children: [p('', { isRtl, size: 18, before: 0, after: 0 })],
                });
              }
              const isRight = isAnswerKey && correctSet.has(oi);
              const marker = isRight ? '✓' : q.type === 'multi_select' ? '☐' : '○';
              return new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                shading: isRight
                  ? { type: ShadingType.CLEAR, fill: P.correctFill }
                  : undefined,
                borders: isRight ? makeBorders(P.correctBorder, 6) : makeNoBorders(),
                margins: { top: 40, bottom: 40, left: 85, right: 85 },
                children: [
                  new Paragraph({
                    bidirectional: isRtl,
                    alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
                    spacing: { before: 0, after: 0, line: 260 },
                    children: [
                      run(`${marker} `, {
                        isRtl,
                        bold: true,
                        size: 21,
                        color: isRight ? P.crimson : P.body,
                        font,
                      }),
                      run(`${letters[oi] || oi + 1}- `, {
                        isRtl,
                        bold: true,
                        size: 20,
                        color: isRight ? P.crimson : P.green,
                        font,
                      }),
                      run(opt, {
                        isRtl,
                        bold: isRight,
                        size: 20,
                        color: isRight ? P.crimson : P.body,
                        font,
                      }),
                    ],
                  }),
                ],
              });
            }),
          })
        );
      }

      blocks.push(
        new Table({
          width: { size: 97, type: WidthType.PERCENTAGE },
          alignment: AlignmentType.CENTER,
          visuallyRightToLeft: isRtl,
          borders: makeNoBorders(),
          rows: optRows,
        })
      );
    } else {
      blocks.push(
        p('........................................................................................', {
          isRtl,
          size: 20,
          color: P.dots,
          indentStart: 200,
          before: 25,
          after: 25,
          font,
        }),
        p('........................................................................................', {
          isRtl,
          size: 20,
          color: P.dots,
          indentStart: 200,
          before: 10,
          after: 25,
          font,
        })
      );
    }

    if (isAnswerKey && options.includePedagogicalFeedback && q.pedagogicalFeedback?.trim()) {
      blocks.push(
        new Paragraph({
          bidirectional: isRtl,
          alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
          indent: { start: 200 },
          spacing: { before: 45, after: 20, line: 260 },
          children: [
            run(isRtl ? 'التوضيح التربوي: ' : 'Rationale: ', {
              isRtl,
              bold: true,
              size: 19,
              color: P.crimson,
              font,
            }),
            run(q.pedagogicalFeedback, {
              isRtl,
              bold: false,
              size: 19,
              color: P.crimson,
              font,
            }),
          ],
        })
      );
    }
  } else if (sectionType === 'sequencing') {
    // SEQUENCING — Bordered Box + Step Text (exact same deterministic order as PDF)
    const steps = q.sequenceItems || [];
    const displayOrder = steps.map((text, correctPos) => ({ text, correctPos }));
    if (!isAnswerKey && displayOrder.length > 2) {
      displayOrder.sort(
        (a, b) =>
          ((a.correctPos * 7 + 3) % displayOrder.length) -
          ((b.correctPos * 7 + 3) % displayOrder.length)
      );
    }

    const seqRows = displayOrder.map(
      (item) =>
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              width: { size: 7, type: WidthType.PERCENTAGE },
              verticalAlign: VerticalAlign.CENTER,
              borders: makeBorders(P.green, 8),
              margins: { top: 35, bottom: 35, left: 40, right: 40 },
              children: [
                p(
                  isAnswerKey
                    ? isRtl
                      ? toArabicDigits(item.correctPos + 1)
                      : String(item.correctPos + 1)
                    : ' ',
                  {
                    isRtl,
                    bold: true,
                    size: 20,
                    color: isAnswerKey ? P.crimson : P.ink,
                    align: AlignmentType.CENTER,
                    before: 0,
                    after: 0,
                    font,
                  }
                ),
              ],
            }),
            new TableCell({
              width: { size: 93, type: WidthType.PERCENTAGE },
              verticalAlign: VerticalAlign.CENTER,
              borders: makeNoBorders(),
              margins: { top: 35, bottom: 35, left: 100, right: 100 },
              children: [
                p(item.text, {
                  isRtl,
                  size: 20,
                  color: P.body,
                  before: 0,
                  after: 0,
                  font,
                }),
              ],
            }),
          ],
        })
    );

    if (seqRows.length > 0) {
      blocks.push(
        new Table({
          width: { size: 96, type: WidthType.PERCENTAGE },
          alignment: AlignmentType.CENTER,
          visuallyRightToLeft: isRtl,
          borders: makeNoBorders(),
          rows: seqRows,
        })
      );
    }
  } else if (sectionType === 'matching') {
    // MATCHING — Official 3-Column Forest-Green Table (42% Column A | 16% Match | 42% Column B)
    const pairs = q.matchingPairs || [];
    const rightOrder = pairs.map((pr, i) => ({ right: pr.right, origIdx: i }));
    if (rightOrder.length > 1) {
      rightOrder.sort(
        (a, b) =>
          ((a.origIdx * 5 + 1) % rightOrder.length) -
          ((b.origIdx * 5 + 1) % rightOrder.length)
      );
    }

    const headerRow = new TableRow({
      tableHeader: true,
      children: [
        { width: 42, label: isRtl ? 'العمود (أ)' : 'Column A' },
        { width: 16, label: isRtl ? 'الرمز' : 'Match' },
        { width: 42, label: isRtl ? 'العمود (ب)' : 'Column B' },
      ].map(
        (col) =>
          new TableCell({
            width: { size: col.width, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: P.green },
            borders: makeBorders(P.green, 6),
            margins: { top: 60, bottom: 60, left: 80, right: 80 },
            children: [
              p(col.label, {
                isRtl,
                bold: true,
                size: 20,
                color: P.white,
                align: AlignmentType.CENTER,
                before: 0,
                after: 0,
                font,
              }),
            ],
          })
      ),
    });

    const dataRows = pairs.map((pair, rowIdx) => {
      const rightItem = rightOrder[rowIdx];
      const matchingLetterIdx = rightOrder.findIndex((r) => r.origIdx === rowIdx);
      const answerLetter = letters[matchingLetterIdx] || String(matchingLetterIdx + 1);
      return new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: 42, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            borders: makeBorders(P.gridBorder, 4),
            margins: { top: 55, bottom: 55, left: 85, right: 85 },
            children: [
              new Paragraph({
                bidirectional: isRtl,
                alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
                spacing: { before: 0, after: 0 },
                children: [
                  run(`${isRtl ? toArabicDigits(rowIdx + 1) : rowIdx + 1}. `, {
                    isRtl,
                    bold: true,
                    size: 20,
                    color: P.green,
                    font,
                  }),
                  run(pair.left, { isRtl, size: 20, color: P.body, font }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 16, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            borders: makeBorders(P.gridBorder, 4),
            margins: { top: 55, bottom: 55, left: 50, right: 50 },
            children: [
              p(isAnswerKey ? `(${answerLetter})` : '(     )', {
                isRtl,
                bold: true,
                size: 20,
                color: isAnswerKey ? P.crimson : P.muted,
                align: AlignmentType.CENTER,
                before: 0,
                after: 0,
                font,
              }),
            ],
          }),
          new TableCell({
            width: { size: 42, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            borders: makeBorders(P.gridBorder, 4),
            margins: { top: 55, bottom: 55, left: 85, right: 85 },
            children: [
              new Paragraph({
                bidirectional: isRtl,
                alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
                spacing: { before: 0, after: 0 },
                children: [
                  run(`${letters[rowIdx] || rowIdx + 1}- `, {
                    isRtl,
                    bold: true,
                    size: 20,
                    color: P.green,
                    font,
                  }),
                  run(rightItem?.right || '', { isRtl, size: 20, color: P.body, font }),
                ],
              }),
            ],
          }),
        ],
      });
    });

    blocks.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        visuallyRightToLeft: isRtl,
        borders: makeBorders(P.green, 8),
        rows: [headerRow, ...dataRows],
      })
    );
  } else if (sectionType === 'categorization') {
    // CATEGORIZATION — Dashed Word Bank + Multi-Column Official Forest-Green Table
    const cats = q.categories || [];
    const catItems = q.categorizationItems || [];

    if (catItems.length > 0) {
      blocks.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          visuallyRightToLeft: isRtl,
          borders: makeBorders(P.green, 6, BorderStyle.DASHED),
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  shading: { type: ShadingType.CLEAR, fill: P.mintSubtle },
                  borders: makeBorders(P.green, 6, BorderStyle.DASHED),
                  margins: { top: 50, bottom: 50, left: 100, right: 100 },
                  children: [
                    new Paragraph({
                      bidirectional: isRtl,
                      alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
                      spacing: { before: 0, after: 0 },
                      children: [
                        run(isRtl ? 'العناصر: ' : 'Items: ', {
                          isRtl,
                          bold: true,
                          size: 20,
                          color: P.green,
                          font,
                        }),
                        run(catItems.map((ci) => clean(ci.text)).join('  ·  '), {
                          isRtl,
                          size: 20,
                          color: P.green,
                          font,
                        }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
          ],
        })
      );
      blocks.push(p('', { isRtl, size: 8, before: 0, after: 25 }));
    }

    if (cats.length > 0) {
      const colW = Math.floor(100 / cats.length);
      blocks.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          visuallyRightToLeft: isRtl,
          borders: makeBorders(P.green, 8),
          rows: [
            new TableRow({
              tableHeader: true,
              children: cats.map(
                (catName) =>
                  new TableCell({
                    width: { size: colW, type: WidthType.PERCENTAGE },
                    shading: { type: ShadingType.CLEAR, fill: P.green },
                    borders: makeBorders(P.green, 6),
                    margins: { top: 60, bottom: 60, left: 80, right: 80 },
                    children: [
                      p(catName, {
                        isRtl,
                        bold: true,
                        size: 20,
                        color: P.white,
                        align: AlignmentType.CENTER,
                        before: 0,
                        after: 0,
                        font,
                      }),
                    ],
                  })
              ),
            }),
            new TableRow({
              cantSplit: true,
              children: cats.map((_, cIdx) => {
                if (isAnswerKey) {
                  const matched = catItems.filter((ci) => ci.categoryIndex === cIdx);
                  return new TableCell({
                    width: { size: colW, type: WidthType.PERCENTAGE },
                    borders: makeBorders(P.gridBorder, 4),
                    margins: { top: 65, bottom: 65, left: 90, right: 90 },
                    children:
                      matched.length > 0
                        ? matched.map((ci) =>
                            p(`• ${ci.text}`, {
                              isRtl,
                              bold: true,
                              size: 19,
                              color: P.crimson,
                              before: 10,
                              after: 20,
                              font,
                            })
                          )
                        : [p('—', { isRtl, size: 19, color: P.muted, align: AlignmentType.CENTER })],
                  });
                }
                return new TableCell({
                  width: { size: colW, type: WidthType.PERCENTAGE },
                  borders: makeBorders(P.gridBorder, 4),
                  margins: { top: 65, bottom: 65, left: 90, right: 90 },
                  children: [
                    p('.......................................', {
                      isRtl,
                      size: 19,
                      color: P.dots,
                      before: 15,
                      after: 25,
                      font,
                    }),
                    p('.......................................', {
                      isRtl,
                      size: 19,
                      color: P.dots,
                      before: 15,
                      after: 25,
                      font,
                    }),
                    p('.......................................', {
                      isRtl,
                      size: 19,
                      color: P.dots,
                      before: 15,
                      after: 15,
                      font,
                    }),
                  ],
                });
              }),
            }),
          ],
        })
      );
    }
  }

  // Subtle dashed divider between questions inside the same section (matching `.of-q-item`)
  if (!isLastInSection) {
    blocks.push(
      new Paragraph({
        spacing: { before: 40, after: 40 },
        border: {
          bottom: { style: BorderStyle.DASHED, size: 4, color: P.dashed },
        },
        children: [],
      })
    );
  }

  return blocks;
}

/**
 * 6. Official Barème Summary, Unified Rubric Note, and 6-Dimension Accreditation Matrix
 * matching `buildBaremeSummaryTableHtml` in `competitionPdfExporter.ts` 1:1.
 */
function buildOfficialBaremeSummaryBlocks(
  sections: GroupedSection[],
  totalMarks: number,
  isRtl: boolean
): (Paragraph | Table)[] {
  const P = OFFICIAL_PDF_PALETTE;
  const font = isRtl ? 'Tajawal' : 'Calibri';
  const totalItems = sections.reduce((sum, s) => sum + s.questions.length, 0);

  const summaryHeaderBar = buildOfficialSectionBar(
    isRtl
      ? 'جدول باريم العلامة وتوزيع المهارات المعرفية'
      : 'Marking Scheme (Barème) & Bloom Distribution',
    '',
    isRtl ? `المجموع: ${formatMarksAr(totalMarks)}` : `Total: ${totalMarks} pts`,
    isRtl
  );

  const summaryTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    visuallyRightToLeft: isRtl,
    borders: makeBorders(P.green, 8),
    rows: [
      new TableRow({
        tableHeader: true,
        children: [
          { width: 22, label: isRtl ? 'السؤال' : 'Section' },
          { width: 44, label: isRtl ? 'المهارات المعرفية (بلوم)' : "Bloom's Skills" },
          { width: 14, label: isRtl ? 'عدد البنود' : 'Items' },
          { width: 20, label: isRtl ? 'العلامة (الباريم)' : 'Marks' },
        ].map(
          (col) =>
            new TableCell({
              width: { size: col.width, type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, fill: P.green },
              borders: makeBorders(P.green, 6),
              margins: { top: 60, bottom: 60, left: 75, right: 75 },
              children: [
                p(col.label, {
                  isRtl,
                  bold: true,
                  size: 19,
                  color: P.white,
                  align: AlignmentType.CENTER,
                  before: 0,
                  after: 0,
                  font,
                }),
              ],
            })
        ),
      }),
      ...sections.map((sec, idx) => {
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
        return new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              width: { size: 22, type: WidthType.PERCENTAGE },
              borders: makeBorders(P.gridBorder, 4),
              margins: { top: 55, bottom: 55, left: 80, right: 80 },
              children: [
                p(secTitle, {
                  isRtl,
                  bold: true,
                  size: 19,
                  color: P.green,
                  before: 0,
                  after: 0,
                  font,
                }),
              ],
            }),
            new TableCell({
              width: { size: 44, type: WidthType.PERCENTAGE },
              borders: makeBorders(P.gridBorder, 4),
              margins: { top: 55, bottom: 55, left: 80, right: 80 },
              children: [
                p(blooms, {
                  isRtl,
                  size: 19,
                  color: P.body,
                  before: 0,
                  after: 0,
                  font,
                }),
              ],
            }),
            new TableCell({
              width: { size: 14, type: WidthType.PERCENTAGE },
              borders: makeBorders(P.gridBorder, 4),
              margins: { top: 55, bottom: 55, left: 60, right: 60 },
              children: [
                p(isRtl ? toArabicDigits(sec.questions.length) : String(sec.questions.length), {
                  isRtl,
                  size: 19,
                  color: P.body,
                  align: AlignmentType.CENTER,
                  before: 0,
                  after: 0,
                  font,
                }),
              ],
            }),
            new TableCell({
              width: { size: 20, type: WidthType.PERCENTAGE },
              borders: makeBorders(P.gridBorder, 4),
              margins: { top: 55, bottom: 55, left: 70, right: 70 },
              children: [
                p(isRtl ? formatMarksAr(sec.sectionMarks) : `${sec.sectionMarks} pts`, {
                  isRtl,
                  bold: true,
                  size: 19,
                  color: P.crimson,
                  align: AlignmentType.CENTER,
                  before: 0,
                  after: 0,
                  font,
                }),
              ],
            }),
          ],
        });
      }),
      // Grand Total Row (.of-total-row)
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            columnSpan: 2,
            shading: { type: ShadingType.CLEAR, fill: P.mintBadge },
            borders: makeBorders(P.gridBorder, 4),
            margins: { top: 65, bottom: 65, left: 80, right: 80 },
            children: [
              p(isRtl ? 'المجموع الكلّي لعلامات المسابقة' : 'Grand Total Competition Marks', {
                isRtl,
                bold: true,
                size: 20,
                color: P.green,
                align: AlignmentType.CENTER,
                before: 0,
                after: 0,
                font,
              }),
            ],
          }),
          new TableCell({
            shading: { type: ShadingType.CLEAR, fill: P.mintBadge },
            borders: makeBorders(P.gridBorder, 4),
            margins: { top: 65, bottom: 65, left: 60, right: 60 },
            children: [
              p(isRtl ? toArabicDigits(totalItems) : String(totalItems), {
                isRtl,
                bold: true,
                size: 20,
                color: P.green,
                align: AlignmentType.CENTER,
                before: 0,
                after: 0,
                font,
              }),
            ],
          }),
          new TableCell({
            shading: { type: ShadingType.CLEAR, fill: P.mintBadge },
            borders: makeBorders(P.gridBorder, 4),
            margins: { top: 65, bottom: 65, left: 70, right: 70 },
            children: [
              p(
                isRtl
                  ? `${toArabicDigits(totalMarks)} / ${toArabicDigits(totalMarks)}`
                  : `${totalMarks} / ${totalMarks}`,
                {
                  isRtl,
                  bold: true,
                  size: 20,
                  color: P.crimson,
                  align: AlignmentType.CENTER,
                  before: 0,
                  after: 0,
                  font,
                }
              ),
            ],
          }),
        ],
      }),
    ],
  });

  // Unified Grading Rubric & Fairness Note Box
  const rubricBox = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    visuallyRightToLeft: isRtl,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            shading: { type: ShadingType.CLEAR, fill: P.rubricBg },
            borders: {
              top: { style: BorderStyle.SINGLE, size: 6, color: P.softBorder },
              bottom: { style: BorderStyle.SINGLE, size: 6, color: P.softBorder },
              right: isRtl
                ? { style: BorderStyle.SINGLE, size: 22, color: P.green }
                : { style: BorderStyle.SINGLE, size: 6, color: P.softBorder },
              left: isRtl
                ? { style: BorderStyle.SINGLE, size: 6, color: P.softBorder }
                : { style: BorderStyle.SINGLE, size: 22, color: P.green },
            },
            margins: { top: 75, bottom: 75, left: 110, right: 110 },
            children: [
              new Paragraph({
                bidirectional: isRtl,
                alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
                spacing: { before: 0, after: 0, line: 270 },
                children: [
                  run(
                    isRtl
                      ? 'سلّم التصحيح الموحّد ومبدأ الإنصاف التربوي: '
                      : 'Unified Grading Rubric & Fairness Principle: ',
                    {
                      isRtl,
                      bold: true,
                      size: 19,
                      color: P.green,
                      font,
                    }
                  ),
                  run(
                    isRtl
                      ? UNIFIED_RUBRIC_FLEXIBILITY_NOTE_AR
                      : UNIFIED_RUBRIC_FLEXIBILITY_NOTE_EN,
                    {
                      isRtl,
                      size: 18,
                      color: P.body,
                      font,
                    }
                  ),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  // 6-Dimension Competition Accreditation Matrix Table
  const matrixHeading = p(
    isRtl
      ? 'مصفوفة اعتماد المسابقة التربوية (جدول المواصفات · المقاربة بالكفايات · هرم بلوم · شبكة التصحيح):'
      : 'Competition Accreditation Matrix (6 Modern Curriculum & Competency Standards):',
    {
      isRtl,
      bold: true,
      size: 20,
      color: P.green,
      before: 110,
      after: 45,
      keepNext: true,
      font,
    }
  );

  const matrixTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    visuallyRightToLeft: isRtl,
    borders: makeBorders(P.green, 8),
    rows: [
      new TableRow({
        tableHeader: true,
        children: [
          new TableCell({
            width: { size: 24, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: P.green },
            borders: makeBorders(P.green, 6),
            margins: { top: 55, bottom: 55, left: 75, right: 75 },
            children: [
              p(isRtl ? 'البعد التربوي' : 'Dimension', {
                isRtl,
                bold: true,
                size: 18,
                color: P.white,
                align: AlignmentType.CENTER,
                before: 0,
                after: 0,
                font,
              }),
            ],
          }),
          new TableCell({
            width: { size: 76, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: P.green },
            borders: makeBorders(P.green, 6),
            margins: { top: 55, bottom: 55, left: 85, right: 85 },
            children: [
              p(isRtl ? 'المؤشر الأساسي للتحقق والاعتماد' : 'Core Verification Indicator', {
                isRtl,
                bold: true,
                size: 18,
                color: P.white,
                before: 0,
                after: 0,
                font,
              }),
            ],
          }),
        ],
      }),
      ...COMPETITION_ACCREDITATION_STANDARDS.map(
        (std, idx) =>
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: 24, type: WidthType.PERCENTAGE },
                shading: {
                  type: ShadingType.CLEAR,
                  fill: idx % 2 === 0 ? P.white : P.mintSubtle,
                },
                borders: makeBorders(P.gridBorder, 4),
                margins: { top: 50, bottom: 50, left: 75, right: 75 },
                children: [
                  p(isRtl ? std.matrixLabelAr : std.matrixLabelEn, {
                    isRtl,
                    bold: true,
                    size: 18,
                    color: P.green,
                    align: AlignmentType.CENTER,
                    before: 0,
                    after: 0,
                    font,
                  }),
                ],
              }),
              new TableCell({
                width: { size: 76, type: WidthType.PERCENTAGE },
                shading: {
                  type: ShadingType.CLEAR,
                  fill: idx % 2 === 0 ? P.white : P.mintSubtle,
                },
                borders: makeBorders(P.gridBorder, 4),
                margins: { top: 50, bottom: 50, left: 85, right: 85 },
                children: [
                  p(isRtl ? std.matrixIndicatorAr : std.matrixIndicatorEn, {
                    isRtl,
                    size: 18,
                    color: P.body,
                    before: 0,
                    after: 0,
                    font,
                  }),
                ],
              }),
            ],
          })
      ),
    ],
  });

  return [
    p('', { isRtl, size: 8, before: 80, after: 20 }),
    summaryHeaderBar,
    p('', { isRtl, size: 6, before: 0, after: 25 }),
    summaryTable,
    p('', { isRtl, size: 8, before: 40, after: 20 }),
    rubricBox,
    matrixHeading,
    matrixTable,
  ];
}

function buildCompetitionVariantContent(
  competition: ElectronicCompetition,
  options: OfficialCompetitionWordOptions,
  isAnswerKey: boolean,
  lang: AppLanguage,
  primaryLogo: ResolvedWordLogo | null,
  secondaryLogo: ResolvedWordLogo | null
): (Paragraph | Table)[] {
  const isRtl = lang === 'ar';
  const P = OFFICIAL_PDF_PALETTE;
  const font = isRtl ? 'Tajawal' : 'Calibri';
  const questions = competition.questions || [];
  const totalMarks = computeTotalBaremeMarks(questions, options.baremeMap);
  const sections = groupQuestionsByType(questions, options.baremeMap);

  const children: (Paragraph | Table)[] = [];

  // 1. Official White Forest-Green Header Box
  children.push(
    buildOfficialHeaderBox(options, isAnswerKey, isRtl, primaryLogo, secondaryLogo)
  );
  children.push(p('', { isRtl, size: 8, before: 0, after: 35 }));

  // 2. Official 3-Column Metadata & Score Box Table
  children.push(buildOfficialMetaTable(options, isAnswerKey, totalMarks, isRtl));
  children.push(p('', { isRtl, size: 8, before: 0, after: 35 }));

  // 3. Official Centered Topic Banner Bar
  children.push(buildOfficialTopicBar(options, isRtl));

  // Optional General Instructions (Student Copy only if customized)
  if (!isAnswerKey && options.customInstructions?.trim()) {
    children.push(
      p(options.customInstructions, {
        isRtl,
        italics: true,
        size: 19,
        color: P.muted,
        align: AlignmentType.CENTER,
        before: 45,
        after: 35,
        font,
      })
    );
  } else {
    children.push(p('', { isRtl, size: 8, before: 0, after: 40 }));
  }

  // 4. Grouped Question Sections (Exact PDF Section Order & Instructions)
  sections.forEach((sec, sIdx) => {
    const ordinal = isRtl
      ? `السؤال ${ARABIC_ORDINALS[sIdx] || toArabicDigits(sIdx + 1)}`
      : `Section ${sIdx + 1}`;
    const instruction = isRtl ? sec.instructionAr : sec.instructionEn;
    const sectionMarksLabel = isRtl
      ? `(${formatMarksAr(sec.sectionMarks)})`
      : `(${sec.sectionMarks} pts)`;

    children.push(buildOfficialSectionBar(ordinal, instruction, sectionMarksLabel, isRtl));
    children.push(p('', { isRtl, size: 6, before: 0, after: 25 }));

    if (sec.type === 'true_false_justify') {
      children.push(
        buildTrueFalseSectionTable(sec.questions, isAnswerKey, isRtl, options.baremeMap)
      );
    } else {
      sec.questions.forEach((q, qIdx) => {
        children.push(
          ...buildOfficialQuestionItemBlocks(
            sec.type,
            q,
            qIdx,
            qIdx === sec.questions.length - 1,
            isAnswerKey,
            options,
            isRtl
          )
        );
      });
    }

    children.push(p('', { isRtl, size: 8, before: 0, after: 55 }));
  });

  // 5. Official Barème Summary + Unified Rubric + 6-Dimension Matrix (Answer Key copy)
  if (isAnswerKey && options.showBaremeSummaryTable) {
    children.push(...buildOfficialBaremeSummaryBlocks(sections, totalMarks, isRtl));
  }

  // 6. Optional Editable Teacher / Signature Strip (styled in matching forest-green theme)
  if (options.includeTeacherNotesBox) {
    children.push(p('', { isRtl, size: 8, before: 60, after: 20 }));
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        visuallyRightToLeft: isRtl,
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                shading: { type: ShadingType.CLEAR, fill: P.mintSubtle },
                borders: makeBorders(P.softBorder, 6),
                margins: { top: 65, bottom: 65, left: 110, right: 110 },
                children: [
                  p(
                    isAnswerKey
                      ? isRtl
                        ? 'ملاحظات المعلّم / لجنة التصحيح: ....................................................................................'
                        : 'Teacher / Grading Committee Notes: ........................................................................'
                      : isRtl
                      ? 'بالتوفيق والنجاح الدائم — توقيع المعلّم: ............................   |   توقيع وليّ الأمر: ............................'
                      : 'Best Wishes — Teacher Signature: ..........................   |   Parent Signature: ..........................',
                    {
                      isRtl,
                      bold: true,
                      size: 18,
                      color: P.green,
                      before: 0,
                      after: 0,
                      font,
                    }
                  ),
                ],
              }),
            ],
          }),
        ],
      })
    );
  }

  return children;
}

/**
 * Builds an editable, RTL-aware Microsoft Word (.docx) Document matching the exact
 * Official PDF Competition & Barème template design 1:1.
 */
export async function buildOfficialCompetitionWordDocument(
  competition: ElectronicCompetition,
  lang: AppLanguage,
  options: OfficialCompetitionWordOptions
): Promise<Document> {
  const cleanCompetition = sanitizeCompetitionForStandards(competition);
  const isRtl = lang === 'ar';
  const P = OFFICIAL_PDF_PALETTE;
  const font = isRtl ? 'Tajawal' : 'Calibri';

  const primaryLogo = options.showAssociationLogo
    ? await resolveLogoBytes(options.associationLogoUrl || OFFICIAL_ASSOCIATION_LOGO_PATH)
    : null;
  const secondaryLogo = options.secondarySchoolLogoUrl
    ? await resolveLogoBytes(options.secondarySchoolLogoUrl)
    : null;

  const bodyChildren: (Paragraph | Table)[] = [];

  if (options.variant === 'student' || options.variant === 'both') {
    bodyChildren.push(
      ...buildCompetitionVariantContent(
        cleanCompetition,
        options,
        false,
        lang,
        primaryLogo,
        secondaryLogo
      )
    );
  }

  if (options.variant === 'both') {
    bodyChildren.push(new Paragraph({ children: [new PageBreak()] }));
  }

  if (options.variant === 'answer_key' || options.variant === 'both') {
    bodyChildren.push(
      ...buildCompetitionVariantContent(
        cleanCompetition,
        options,
        true,
        lang,
        primaryLogo,
        secondaryLogo
      )
    );
  }

  const footerLeft = [options.associationName, options.departmentName]
    .map((s) => (s || '').trim())
    .filter(Boolean)
    .join(' · ');
  const footerRight =
    options.variant === 'answer_key'
      ? isRtl
        ? 'نموذج التصحيح والباريم'
        : 'Answer Key & Barème'
      : options.variant === 'student'
      ? isRtl
        ? 'نسخة الطالب'
        : 'Student Copy'
      : isRtl
      ? 'النموذج الرسمي للمسابقة والباريم'
      : 'Official Competition & Barème';

  return new Document({
    creator: options.teacherName || options.associationName || 'SMART TEACHER AI',
    title: clean(options.topicTitle || competition.title),
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 680,
              bottom: 680,
              left: 680,
              right: 680,
            },
          },
        },
        footers: options.includePageFooter
          ? {
              default: new Footer({
                children: [
                  new Paragraph({
                    bidirectional: isRtl,
                    alignment: AlignmentType.CENTER,
                    border: {
                      top: { style: BorderStyle.SINGLE, size: 6, color: P.softBorder },
                    },
                    spacing: { before: 40, after: 0 },
                    children: [
                      run(`${footerLeft}   |   ${footerRight}`, {
                        isRtl,
                        size: 17,
                        color: P.muted,
                        font,
                      }),
                    ],
                  }),
                ],
              }),
            }
          : undefined,
        children: bodyChildren,
      },
    ],
    styles: {
      default: {
        document: {
          run: {
            font,
            size: 21,
          },
        },
      },
    },
  });
}

/**
 * Generates and downloads an editable Official Competition & Barème Microsoft Word (.docx) file
 * matching the exact official PDF layout.
 */
export async function downloadOfficialCompetitionWord(
  competition: ElectronicCompetition,
  lang: AppLanguage,
  options: OfficialCompetitionWordOptions
): Promise<void> {
  const docObj = await buildOfficialCompetitionWordDocument(competition, lang, options);
  const blob = await Packer.toBlob(docObj);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeTitle = clean(options.topicTitle || competition.title || 'competition')
    .replace(/[^\w\u0600-\u06FF-]+/g, '_')
    .slice(0, 50);
  const suffix =
    options.variant === 'answer_key'
      ? lang === 'ar'
        ? 'الباريم_ونموذج_الإجابة'
        : 'answer_key_bareme'
      : options.variant === 'student'
      ? lang === 'ar'
        ? 'نسخة_الطالب'
        : 'student_copy'
      : lang === 'ar'
      ? 'المسابقة_الرسمية_والباريم'
      : 'official_competition_bareme';

  a.href = url;
  a.download = `${safeTitle}_${suffix}.docx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
