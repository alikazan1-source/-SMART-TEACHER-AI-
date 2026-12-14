import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  PageBreak,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import type { AppLanguage, QuestionBankItem } from '../types/lesson';
import {
  getBloomLabel,
  getDifficultyLabel,
  getQuestionTypeLabel,
} from './questionBankExporter';
import {
  applyFormLabelToConfig,
  computeLessonMarksDistribution,
  createEquivalentFormBSelections,
  defaultExamSubBreakdown,
  type ExamFormVariant,
  type ExamHeaderConfig,
  type ExamQuestionSelection,
  type ExamVersionMode,
} from './examPdfExporter';
import { formatMarksAr, toArabicDigits } from './competitionPdfExporter';
import {
  getDocumentExportTemplate,
  type DocumentExportTemplateId,
} from './documentExportTemplates';

const SECTION_ORDER: QuestionBankItem['type'][] = [
  'true_false',
  'mcq',
  'fill_blank',
  'short_answer',
];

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

function roundQuarter(val: number): number {
  return Math.round(val * 4) / 4;
}

function groupSelectionsByType(selections: ExamQuestionSelection[]) {
  const byType = new Map<QuestionBankItem['type'], ExamQuestionSelection[]>();
  for (const sel of selections) {
    const list = byType.get(sel.item.question.type) || [];
    list.push(sel);
    byType.set(sel.item.question.type, list);
  }
  const out: Array<{
    type: QuestionBankItem['type'];
    instructionAr: string;
    instructionEn: string;
    selections: ExamQuestionSelection[];
    sectionMarks: number;
  }> = [];
  for (const t of SECTION_ORDER) {
    const list = byType.get(t);
    if (!list || list.length === 0) continue;
    out.push({
      type: t,
      instructionAr: SECTION_INSTRUCTIONS[t].ar,
      instructionEn: SECTION_INSTRUCTIONS[t].en,
      selections: list,
      sectionMarks: roundQuarter(list.reduce((sum, s) => sum + (Number(s.points) || 0), 0)),
    });
  }
  return out;
}

function makeCellBorders(colorHex: string) {
  return {
    top: { style: BorderStyle.SINGLE, size: 4, color: colorHex },
    bottom: { style: BorderStyle.SINGLE, size: 4, color: colorHex },
    left: { style: BorderStyle.SINGLE, size: 4, color: colorHex },
    right: { style: BorderStyle.SINGLE, size: 4, color: colorHex },
  };
}

function makeParagraph(
  text: string,
  options: {
    isRtl: boolean;
    bold?: boolean;
    size?: number;
    color?: string;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    spacingBefore?: number;
    spacingAfter?: number;
    font?: string;
  }
): Paragraph {
  const font = options.font || (options.isRtl ? 'Cairo' : 'Calibri');
  return new Paragraph({
    bidirectional: options.isRtl,
    alignment: options.align || (options.isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT),
    spacing: {
      before: options.spacingBefore ?? 40,
      after: options.spacingAfter ?? 60,
      line: 300,
    },
    children: [
      new TextRun({
        text,
        bold: Boolean(options.bold),
        size: options.size ?? 22,
        color: options.color || '1E293B',
        font,
        rightToLeft: options.isRtl,
      }),
    ],
  });
}

function buildVariantChildren(
  config: ExamHeaderConfig,
  selections: ExamQuestionSelection[],
  isAnswerKey: boolean,
  lang: AppLanguage,
  templateId: DocumentExportTemplateId
): (Paragraph | Table)[] {
  const isRtl = lang === 'ar';
  const tpl = getDocumentExportTemplate(templateId);
  const c = tpl.colors;
  const font = isRtl ? 'Cairo' : 'Calibri';
  const sections = groupSelectionsByType(selections);
  const totalPoints = roundQuarter(
    selections.reduce((sum, s) => sum + (Number(s.points) || 0), 0)
  );
  const lessonDistribution = computeLessonMarksDistribution(selections);
  const children: (Paragraph | Table)[] = [];

  // 1. Official Top Banner Table
  const headingLine = isAnswerKey ? config.examTitleAnswerKey : config.examTitle;
  const orgLine = [config.associationName, config.departmentName, config.schoolName]
    .filter((s) => Boolean(s && s.trim()))
    .join(' · ');

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      visuallyRightToLeft: isRtl,
      rows: [
        new TableRow({
          children: [
            new TableCell({
              shading: { type: ShadingType.CLEAR, fill: c.primary },
              borders: makeCellBorders(c.primaryDark),
              margins: { top: 140, bottom: 140, left: 180, right: 180 },
              children: [
                makeParagraph(orgLine || (isRtl ? 'نموذج الاختبار الرسمي' : 'Official Assessment'), {
                  isRtl,
                  bold: true,
                  size: 20,
                  color: c.bannerEyebrow,
                  align: AlignmentType.CENTER,
                  spacingBefore: 0,
                  spacingAfter: 40,
                  font,
                }),
                makeParagraph(headingLine, {
                  isRtl,
                  bold: true,
                  size: 30,
                  color: c.bannerText,
                  align: AlignmentType.CENTER,
                  spacingBefore: 0,
                  spacingAfter: 40,
                  font,
                }),
                makeParagraph(config.topicTitle || config.subject, {
                  isRtl,
                  bold: false,
                  size: 21,
                  color: c.bannerSubtext,
                  align: AlignmentType.CENTER,
                  spacingBefore: 0,
                  spacingAfter: 0,
                  font,
                }),
              ],
            }),
          ],
        }),
      ],
    })
  );

  // 2. Exam Metadata Grid (Subject, Grade, Semester, Duration, Date, Total Marks)
  const metaPairs: Array<[string, string]> = [
    [isRtl ? 'المادة' : 'Subject', config.subject || '—'],
    [isRtl ? 'الصف الدراسي' : 'Grade', config.grade || '—'],
    [isRtl ? 'الفصل الدراسي' : 'Term', config.semester || '—'],
    [isRtl ? 'المدّة الزمنية' : 'Duration', config.examDuration || '—'],
    [isRtl ? 'التاريخ' : 'Date', config.date || '—'],
    [
      isRtl ? 'العلامة الكلّية' : 'Total Marks',
      isRtl ? formatMarksAr(totalPoints) : `${totalPoints} pts`,
    ],
  ];

  const metaRows: TableRow[] = [];
  for (let i = 0; i < metaPairs.length; i += 2) {
    const left = metaPairs[i];
    const right = metaPairs[i + 1];
    metaRows.push(
      new TableRow({
        children: [
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: c.metaFill },
            borders: makeCellBorders(c.tableBorder),
            margins: { top: 70, bottom: 70, left: 120, right: 120 },
            children: [
              new Paragraph({
                bidirectional: isRtl,
                alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
                children: [
                  new TextRun({
                    text: `${left[0]}: `,
                    bold: true,
                    size: 20,
                    color: c.primary,
                    font,
                    rightToLeft: isRtl,
                  }),
                  new TextRun({
                    text: left[1],
                    size: 20,
                    color: c.textDark,
                    font,
                    rightToLeft: isRtl,
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: c.metaFill },
            borders: makeCellBorders(c.tableBorder),
            margins: { top: 70, bottom: 70, left: 120, right: 120 },
            children: [
              new Paragraph({
                bidirectional: isRtl,
                alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
                children: [
                  new TextRun({
                    text: `${right[0]}: `,
                    bold: true,
                    size: 20,
                    color: c.primary,
                    font,
                    rightToLeft: isRtl,
                  }),
                  new TextRun({
                    text: right[1],
                    bold: i + 1 === metaPairs.length - 1,
                    size: 20,
                    color: i + 1 === metaPairs.length - 1 ? 'A61C1C' : c.textDark,
                    font,
                    rightToLeft: isRtl,
                  }),
                ],
              }),
            ],
          }),
        ],
      })
    );
  }

  // Student info row on Student Copy
  if (!isAnswerKey) {
    metaRows.push(
      new TableRow({
        children: [
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: 'FFFFFF' },
            borders: makeCellBorders(c.tableBorder),
            margins: { top: 80, bottom: 80, left: 120, right: 120 },
            children: [
              makeParagraph(
                isRtl
                  ? 'اسم الطالب/ة: .............................................'
                  : 'Student Name: .............................................',
                { isRtl, bold: true, size: 20, color: c.primary, spacingBefore: 0, spacingAfter: 0, font }
              ),
            ],
          }),
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: 'FFFFFF' },
            borders: makeCellBorders(c.tableBorder),
            margins: { top: 80, bottom: 80, left: 120, right: 120 },
            children: [
              makeParagraph(
                isRtl
                  ? `الشعبة: ................    العلامة: ........ / ${toArabicDigits(totalPoints)}`
                  : `Section: ............    Score: ...... / ${totalPoints}`,
                { isRtl, bold: true, size: 20, color: c.primary, spacingBefore: 0, spacingAfter: 0, font }
              ),
            ],
          }),
        ],
      })
    );
  }

  children.push(
    new Paragraph({ spacing: { before: 60, after: 40 }, children: [] }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      visuallyRightToLeft: isRtl,
      rows: metaRows,
    })
  );

  // Covered Lessons line when multiple lessons are included
  if (lessonDistribution.length > 1) {
    const lessonNames = lessonDistribution.map((l) => l.projectTitle).join(isRtl ? ' · ' : ' · ');
    children.push(
      makeParagraph(
        `${isRtl ? 'الدروس المشمولة في الاختبار:' : 'Covered Lessons:'} ${lessonNames}`,
        {
          isRtl,
          bold: false,
          size: 19,
          color: c.textMuted,
          spacingBefore: 80,
          spacingAfter: 60,
          font,
        }
      )
    );
  }

  if (!isAnswerKey && config.instructions?.trim()) {
    children.push(
      makeParagraph(`${isRtl ? 'توجيهات هامّة:' : 'Instructions:'} ${config.instructions.trim()}`, {
        isRtl,
        bold: true,
        size: 20,
        color: c.primaryDark,
        spacingBefore: 60,
        spacingAfter: 80,
        font,
      })
    );
  }

  // 3. Question Sections
  sections.forEach((sec, secIdx) => {
    const secLabel = isRtl
      ? `السؤال ${ARABIC_ORDINALS[secIdx] || toArabicDigits(secIdx + 1)}: ${sec.instructionAr}`
      : `Section ${secIdx + 1}: ${sec.instructionEn}`;
    const secMarksLabel = isRtl
      ? `(${formatMarksAr(sec.sectionMarks)})`
      : `(${sec.sectionMarks} pts)`;

    children.push(
      new Paragraph({ spacing: { before: 120, after: 40 }, children: [] }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        visuallyRightToLeft: isRtl,
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 80, type: WidthType.PERCENTAGE },
                shading: { type: ShadingType.CLEAR, fill: c.cardHeaderFill },
                borders: makeCellBorders(c.cardBorder),
                margins: { top: 75, bottom: 75, left: 120, right: 120 },
                children: [
                  makeParagraph(secLabel, {
                    isRtl,
                    bold: true,
                    size: 22,
                    color: c.cardHeaderText,
                    spacingBefore: 0,
                    spacingAfter: 0,
                    font,
                  }),
                ],
              }),
              new TableCell({
                width: { size: 20, type: WidthType.PERCENTAGE },
                shading: { type: ShadingType.CLEAR, fill: c.badgeBg },
                borders: makeCellBorders(c.cardBorder),
                margins: { top: 75, bottom: 75, left: 80, right: 80 },
                children: [
                  makeParagraph(secMarksLabel, {
                    isRtl,
                    bold: true,
                    size: 21,
                    color: 'A61C1C',
                    align: AlignmentType.CENTER,
                    spacingBefore: 0,
                    spacingAfter: 0,
                    font,
                  }),
                ],
              }),
            ],
          }),
        ],
      })
    );

    if (sec.type === 'true_false') {
      const tfRows: TableRow[] = [
        new TableRow({
          tableHeader: true,
          children: [
            new TableCell({
              width: { size: 8, type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, fill: c.tableHeaderFill },
              borders: makeCellBorders(c.tableHeaderBorder),
              margins: { top: 60, bottom: 60, left: 60, right: 60 },
              children: [
                makeParagraph('#', {
                  isRtl,
                  bold: true,
                  size: 19,
                  color: 'FFFFFF',
                  align: AlignmentType.CENTER,
                  spacingBefore: 0,
                  spacingAfter: 0,
                  font,
                }),
              ],
            }),
            new TableCell({
              width: { size: 64, type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, fill: c.tableHeaderFill },
              borders: makeCellBorders(c.tableHeaderBorder),
              margins: { top: 60, bottom: 60, left: 100, right: 100 },
              children: [
                makeParagraph(isRtl ? 'العبارة والتصحيح' : 'Statement & Correction', {
                  isRtl,
                  bold: true,
                  size: 19,
                  color: 'FFFFFF',
                  spacingBefore: 0,
                  spacingAfter: 0,
                  font,
                }),
              ],
            }),
            new TableCell({
              width: { size: 16, type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, fill: c.tableHeaderFill },
              borders: makeCellBorders(c.tableHeaderBorder),
              margins: { top: 60, bottom: 60, left: 60, right: 60 },
              children: [
                makeParagraph(isRtl ? 'الإشارة' : 'T / F', {
                  isRtl,
                  bold: true,
                  size: 19,
                  color: 'FFFFFF',
                  align: AlignmentType.CENTER,
                  spacingBefore: 0,
                  spacingAfter: 0,
                  font,
                }),
              ],
            }),
            new TableCell({
              width: { size: 12, type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, fill: c.tableHeaderFill },
              borders: makeCellBorders(c.tableHeaderBorder),
              margins: { top: 60, bottom: 60, left: 60, right: 60 },
              children: [
                makeParagraph(isRtl ? 'العلامة' : 'Marks', {
                  isRtl,
                  bold: true,
                  size: 19,
                  color: 'FFFFFF',
                  align: AlignmentType.CENTER,
                  spacingBefore: 0,
                  spacingAfter: 0,
                  font,
                }),
              ],
            }),
          ],
        }),
      ];

      sec.selections.forEach((sel, qIdx) => {
        const q = sel.item.question;
        const pts = roundQuarter(Number(sel.points) || 1);
        const sub = sel.subBreakdown?.trim() || defaultExamSubBreakdown(sel.item, pts, lang);
        const statementParagraphs: Paragraph[] = [
          makeParagraph(q.question, {
            isRtl,
            bold: false,
            size: 21,
            color: c.textDark,
            spacingBefore: 0,
            spacingAfter: isAnswerKey ? 40 : 60,
            font,
          }),
        ];
        if (isAnswerKey) {
          statementParagraphs.push(
            makeParagraph(
              `${isRtl ? 'الإجابة النموذجية:' : 'Answer:'} ${q.answer}${
                q.explanation ? ` — ${q.explanation}` : ''
              }`,
              {
                isRtl,
                bold: true,
                size: 19,
                color: '14532D',
                spacingBefore: 0,
                spacingAfter: 20,
                font,
              }
            )
          );
          if (config.showBloomInKey) {
            statementParagraphs.push(
              makeParagraph(
                `${sel.item.projectTitle} · ${getBloomLabel(sel.item.bloomKey, lang)} · ${sub}`,
                { isRtl, size: 17, color: c.textMuted, spacingBefore: 0, spacingAfter: 0, font }
              )
            );
          }
        } else {
          statementParagraphs.push(
            makeParagraph(
              isRtl
                ? 'التصحيح (إن كانت خاطئة): ....................................................................'
                : 'Correction (if false): ....................................................................',
              { isRtl, size: 18, color: c.textMuted, spacingBefore: 0, spacingAfter: 0, font }
            )
          );
        }

        tfRows.push(
          new TableRow({
            children: [
              new TableCell({
                shading: { type: ShadingType.CLEAR, fill: qIdx % 2 === 1 ? c.rowAltFill : 'FFFFFF' },
                borders: makeCellBorders(c.tableBorder),
                margins: { top: 60, bottom: 60, left: 60, right: 60 },
                children: [
                  makeParagraph(isRtl ? toArabicDigits(qIdx + 1) : String(qIdx + 1), {
                    isRtl,
                    bold: true,
                    size: 20,
                    color: c.primary,
                    align: AlignmentType.CENTER,
                    spacingBefore: 0,
                    spacingAfter: 0,
                    font,
                  }),
                ],
              }),
              new TableCell({
                shading: { type: ShadingType.CLEAR, fill: qIdx % 2 === 1 ? c.rowAltFill : 'FFFFFF' },
                borders: makeCellBorders(c.tableBorder),
                margins: { top: 60, bottom: 60, left: 100, right: 100 },
                children: statementParagraphs,
              }),
              new TableCell({
                shading: { type: ShadingType.CLEAR, fill: qIdx % 2 === 1 ? c.rowAltFill : 'FFFFFF' },
                borders: makeCellBorders(c.tableBorder),
                margins: { top: 60, bottom: 60, left: 60, right: 60 },
                children: [
                  makeParagraph(
                    isAnswerKey ? q.answer.slice(0, 12) : '(      )',
                    {
                      isRtl,
                      bold: isAnswerKey,
                      size: 20,
                      color: isAnswerKey ? '14532D' : c.textMuted,
                      align: AlignmentType.CENTER,
                      spacingBefore: 0,
                      spacingAfter: 0,
                      font,
                    }
                  ),
                ],
              }),
              new TableCell({
                shading: { type: ShadingType.CLEAR, fill: qIdx % 2 === 1 ? c.rowAltFill : 'FFFFFF' },
                borders: makeCellBorders(c.tableBorder),
                margins: { top: 60, bottom: 60, left: 60, right: 60 },
                children: [
                  makeParagraph(isRtl ? toArabicDigits(pts) : String(pts), {
                    isRtl,
                    bold: true,
                    size: 20,
                    color: 'A61C1C',
                    align: AlignmentType.CENTER,
                    spacingBefore: 0,
                    spacingAfter: 0,
                    font,
                  }),
                ],
              }),
            ],
          })
        );
      });

      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          visuallyRightToLeft: isRtl,
          rows: tfRows,
        })
      );
    } else {
      const letters = isRtl ? OPTION_LETTERS_AR : OPTION_LETTERS_EN;
      sec.selections.forEach((sel, qIdx) => {
        const q = sel.item.question;
        const pts = roundQuarter(Number(sel.points) || 2);
        const sub = sel.subBreakdown?.trim() || defaultExamSubBreakdown(sel.item, pts, lang);
        const numPrefix = isRtl ? `${toArabicDigits(qIdx + 1)}- ` : `${qIdx + 1}. `;
        const marksTag = isRtl ? ` (${formatMarksAr(pts)})` : ` (${pts} pts)`;

        children.push(
          new Paragraph({
            bidirectional: isRtl,
            alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
            spacing: { before: 100, after: 45, line: 300 },
            children: [
              new TextRun({
                text: numPrefix,
                bold: true,
                size: 22,
                color: c.primary,
                font,
                rightToLeft: isRtl,
              }),
              new TextRun({
                text: q.question,
                bold: true,
                size: 22,
                color: c.textDark,
                font,
                rightToLeft: isRtl,
              }),
              new TextRun({
                text: marksTag,
                bold: true,
                size: 20,
                color: 'A61C1C',
                font,
                rightToLeft: isRtl,
              }),
            ],
          })
        );

        if (q.type === 'mcq' && q.options && q.options.length > 0) {
          const normAns = (q.answer || '').trim().toLowerCase();
          q.options.forEach((opt, oi) => {
            const optNorm = opt.trim().toLowerCase();
            const isRight =
              isAnswerKey &&
              normAns.length > 0 &&
              (optNorm === normAns || normAns.includes(optNorm) || optNorm.includes(normAns));
            const prefix = `${isRight ? '✓ ' : '○ '}${letters[oi] || String(oi + 1)}- `;
            children.push(
              makeParagraph(`${prefix}${opt}`, {
                isRtl,
                bold: isRight,
                size: 20,
                color: isRight ? '14532D' : c.textDark,
                spacingBefore: 15,
                spacingAfter: 25,
                font,
              })
            );
          });
        } else if (!isAnswerKey) {
          const lines = q.type === 'short_answer' ? 2 : 1;
          for (let l = 0; l < lines; l += 1) {
            children.push(
              makeParagraph(
                '..........................................................................................................................',
                { isRtl, size: 20, color: '94A3B8', spacingBefore: 40, spacingAfter: 40, font }
              )
            );
          }
        }

        if (isAnswerKey) {
          if (q.type !== 'mcq' || q.answer) {
            children.push(
              makeParagraph(
                `${isRtl ? 'الإجابة النموذجية:' : 'Model Answer:'} ${q.answer}`,
                {
                  isRtl,
                  bold: true,
                  size: 20,
                  color: '14532D',
                  spacingBefore: 30,
                  spacingAfter: 25,
                  font,
                }
              )
            );
          }
          if (q.explanation?.trim()) {
            children.push(
              makeParagraph(
                `${isRtl ? 'توضيح / معيار التصحيح:' : 'Rubric Note:'} ${q.explanation.trim()}`,
                { isRtl, size: 19, color: c.textMuted, spacingBefore: 0, spacingAfter: 25, font }
              )
            );
          }
          if (config.showBloomInKey) {
            children.push(
              makeParagraph(
                `${sel.item.projectTitle} · ${getQuestionTypeLabel(q.type, lang)} · ${getBloomLabel(
                  sel.item.bloomKey,
                  lang
                )} · ${getDifficultyLabel(q.difficulty, lang)} · ${sub}`,
                { isRtl, size: 17, color: c.textMuted, spacingBefore: 0, spacingAfter: 50, font }
              )
            );
          }
        }
      });
    }
  });

  // 4. Barème Summary Table + Per-Lesson Marks Distribution on Answer Key
  if (isAnswerKey && config.showBaremeSummaryTable !== false) {
    children.push(
      makeParagraph(
        isRtl
          ? 'أولًا: جدول توزيع الدرجات (الباريم) حسب أقسام الاختبار ومهارات بلوم'
          : "1. Marking Scheme (Barème) by Section & Bloom's Skills",
        {
          isRtl,
          bold: true,
          size: 22,
          color: c.primary,
          spacingBefore: 160,
          spacingAfter: 60,
          font,
        }
      )
    );

    const secTableRows: TableRow[] = [
      new TableRow({
        tableHeader: true,
        children: [
          isRtl ? 'القسم' : 'Section',
          isRtl ? 'المهارات المعرفية (بلوم)' : "Bloom's Levels",
          isRtl ? 'عدد البنود' : 'Items',
          isRtl ? 'العلامة' : 'Marks',
        ].map(
          (hdr) =>
            new TableCell({
              shading: { type: ShadingType.CLEAR, fill: c.tableHeaderFill },
              borders: makeCellBorders(c.tableHeaderBorder),
              margins: { top: 65, bottom: 65, left: 90, right: 90 },
              children: [
                makeParagraph(hdr, {
                  isRtl,
                  bold: true,
                  size: 19,
                  color: 'FFFFFF',
                  align: AlignmentType.CENTER,
                  spacingBefore: 0,
                  spacingAfter: 0,
                  font,
                }),
              ],
            })
        ),
      }),
      ...sections.map((sec, idx) => {
        const blooms = Array.from(
          new Set(sec.selections.map((s) => getBloomLabel(s.item.bloomKey, lang)))
        ).join(isRtl ? '، ' : ', ');
        const secTitle = isRtl
          ? `السؤال ${ARABIC_ORDINALS[idx] || toArabicDigits(idx + 1)}`
          : `Section ${idx + 1}`;
        return new TableRow({
          children: [
            secTitle,
            blooms,
            isRtl ? toArabicDigits(sec.selections.length) : String(sec.selections.length),
            isRtl ? formatMarksAr(sec.sectionMarks) : `${sec.sectionMarks} pts`,
          ].map((val, cIdx) =>
            new TableCell({
              shading: { type: ShadingType.CLEAR, fill: idx % 2 === 1 ? c.rowAltFill : 'FFFFFF' },
              borders: makeCellBorders(c.tableBorder),
              margins: { top: 60, bottom: 60, left: 90, right: 90 },
              children: [
                makeParagraph(val, {
                  isRtl,
                  bold: cIdx === 0 || cIdx === 3,
                  size: 19,
                  color: cIdx === 3 ? 'A61C1C' : c.textDark,
                  align: cIdx >= 2 ? AlignmentType.CENTER : isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
                  spacingBefore: 0,
                  spacingAfter: 0,
                  font,
                }),
              ],
            })
          ),
        });
      }),
      new TableRow({
        children: [
          new TableCell({
            columnSpan: 2,
            shading: { type: ShadingType.CLEAR, fill: c.totalFill },
            borders: makeCellBorders(c.totalBorder),
            margins: { top: 70, bottom: 70, left: 90, right: 90 },
            children: [
              makeParagraph(isRtl ? 'المجموع الكلّي للاختبار' : 'Grand Total', {
                isRtl,
                bold: true,
                size: 20,
                color: c.primary,
                align: AlignmentType.CENTER,
                spacingBefore: 0,
                spacingAfter: 0,
                font,
              }),
            ],
          }),
          new TableCell({
            shading: { type: ShadingType.CLEAR, fill: c.totalFill },
            borders: makeCellBorders(c.totalBorder),
            margins: { top: 70, bottom: 70, left: 90, right: 90 },
            children: [
              makeParagraph(
                isRtl ? toArabicDigits(selections.length) : String(selections.length),
                {
                  isRtl,
                  bold: true,
                  size: 20,
                  color: c.primary,
                  align: AlignmentType.CENTER,
                  spacingBefore: 0,
                  spacingAfter: 0,
                  font,
                }
              ),
            ],
          }),
          new TableCell({
            shading: { type: ShadingType.CLEAR, fill: c.totalFill },
            borders: makeCellBorders(c.totalBorder),
            margins: { top: 70, bottom: 70, left: 90, right: 90 },
            children: [
              makeParagraph(isRtl ? formatMarksAr(totalPoints) : `${totalPoints} pts`, {
                isRtl,
                bold: true,
                size: 20,
                color: 'A61C1C',
                align: AlignmentType.CENTER,
                spacingBefore: 0,
                spacingAfter: 0,
                font,
              }),
            ],
          }),
        ],
      }),
    ];

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        visuallyRightToLeft: isRtl,
        rows: secTableRows,
      })
    );

    // Per-Lesson Grade Distribution Table whenever multiple lessons are included
    if (lessonDistribution.length > 1) {
      children.push(
        makeParagraph(
          isRtl
            ? 'ثانيًا: جدول توزيع الدرجات والوزن النسبي حسب الدروس المشمولة'
            : '2. Grade Distribution & Weight by Included Lesson',
          {
            isRtl,
            bold: true,
            size: 22,
            color: c.primary,
            spacingBefore: 160,
            spacingAfter: 60,
            font,
          }
        )
      );

      const lessonTableRows: TableRow[] = [
        new TableRow({
          tableHeader: true,
          children: [
            isRtl ? 'الدرس' : 'Lesson',
            isRtl ? 'عدد الأسئلة' : 'Questions',
            isRtl ? 'مجموع العلامات' : 'Marks',
            isRtl ? 'الوزن النسبي' : 'Weight %',
          ].map(
            (hdr) =>
              new TableCell({
                shading: { type: ShadingType.CLEAR, fill: c.tableHeaderFill },
                borders: makeCellBorders(c.tableHeaderBorder),
                margins: { top: 65, bottom: 65, left: 90, right: 90 },
                children: [
                  makeParagraph(hdr, {
                    isRtl,
                    bold: true,
                    size: 19,
                    color: 'FFFFFF',
                    align: AlignmentType.CENTER,
                    spacingBefore: 0,
                    spacingAfter: 0,
                    font,
                  }),
                ],
              })
          ),
        }),
        ...lessonDistribution.map((entry, idx) =>
          new TableRow({
            children: [
              entry.projectTitle,
              isRtl ? toArabicDigits(entry.questionCount) : String(entry.questionCount),
              isRtl ? formatMarksAr(entry.marks) : `${entry.marks} pts`,
              isRtl ? `${toArabicDigits(entry.weightPct)}%` : `${entry.weightPct}%`,
            ].map((val, cIdx) =>
              new TableCell({
                shading: { type: ShadingType.CLEAR, fill: idx % 2 === 1 ? c.rowAltFill : 'FFFFFF' },
                borders: makeCellBorders(c.tableBorder),
                margins: { top: 60, bottom: 60, left: 90, right: 90 },
                children: [
                  makeParagraph(val, {
                    isRtl,
                    bold: cIdx === 0 || cIdx === 2,
                    size: 19,
                    color: cIdx === 2 ? 'A61C1C' : c.textDark,
                    align: cIdx >= 1 ? AlignmentType.CENTER : isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
                    spacingBefore: 0,
                    spacingAfter: 0,
                    font,
                  }),
                ],
              })
            ),
          })
        ),
      ];

      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          visuallyRightToLeft: isRtl,
          rows: lessonTableRows,
        })
      );
    }
  }

  return children;
}

/**
 * Builds a complete, RTL-native Word (.docx) Document for Student Copy, Answer Key, or Both.
 */
export function buildExamWordDocument(
  config: ExamHeaderConfig,
  selections: ExamQuestionSelection[],
  mode: ExamVersionMode,
  lang: AppLanguage,
  templateId: DocumentExportTemplateId = 'official_classic',
  formVariant: ExamFormVariant = 'A',
  formSeed: number = 2026
): Document {
  const isRtl = lang === 'ar';
  const bodyChildren: (Paragraph | Table)[] = [];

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

  for (let rIdx = 0; rIdx < formRuns.length; rIdx++) {
    const run = formRuns[rIdx];
    const runConfig = run.useLabel ? applyFormLabelToConfig(config, run.code, lang) : config;
    if (rIdx > 0) {
      bodyChildren.push(new Paragraph({ children: [new PageBreak()] }));
    }
    if (mode === 'both') {
      bodyChildren.push(...buildVariantChildren(runConfig, run.runSelections, false, lang, templateId));
      bodyChildren.push(new Paragraph({ children: [new PageBreak()] }));
      bodyChildren.push(...buildVariantChildren(runConfig, run.runSelections, true, lang, templateId));
    } else {
      bodyChildren.push(
        ...buildVariantChildren(runConfig, run.runSelections, mode === 'answer_key', lang, templateId)
      );
    }
  }

  return new Document({
    creator: config.teacherName || 'Smart Teacher AI',
    title: config.examTitle,
    description: config.topicTitle,
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 720,
              bottom: 720,
              left: 760,
              right: 760,
            },
          },
        },
        children: bodyChildren,
      },
    ],
    styles: {
      default: {
        document: {
          run: {
            font: isRtl ? 'Cairo' : 'Calibri',
            size: 22,
          },
        },
      },
    },
  });
}

/**
 * Packs and triggers browser download of the generated Word (.docx) exam file.
 */
export async function downloadExamWordDocx(
  config: ExamHeaderConfig,
  selections: ExamQuestionSelection[],
  mode: ExamVersionMode,
  lang: AppLanguage,
  templateId: DocumentExportTemplateId = 'official_classic',
  formVariant: ExamFormVariant = 'A',
  formSeed: number = 2026
): Promise<void> {
  if (selections.length === 0) return;
  const docObj = buildExamWordDocument(
    config,
    selections,
    mode,
    lang,
    templateId,
    formVariant,
    formSeed
  );
  const blob = await Packer.toBlob(docObj);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeTitle = (config.topicTitle || config.examTitle || 'exam')
    .replace(/[^\w\u0600-\u06FF-]+/g, '_')
    .slice(0, 50);
  const suffix =
    mode === 'answer_key'
      ? lang === 'ar'
        ? 'نموذج_الإجابة_والدرجات'
        : 'answer_key'
      : mode === 'student'
      ? lang === 'ar'
        ? 'نسخة_الطالب'
        : 'student_copy'
      : lang === 'ar'
      ? 'الاختبار_مع_نموذج_الإجابة'
      : 'exam_with_answer_key';
  const formSuffix =
    formVariant === 'A_AND_B'
      ? lang === 'ar'
        ? '_نموذج_أ_وب'
        : '_forms_A_B'
      : formVariant === 'B'
      ? lang === 'ar'
        ? '_نموذج_ب'
        : '_form_B'
      : '';
  a.href = url;
  a.download = `${safeTitle}_${suffix}${formSuffix}.docx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
