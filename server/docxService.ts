import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  Packer,
  PageNumber,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import type { LessonProject } from '../src/types/lesson';
import { resolveOfficialPrepForm, stripAdaptedTitleSuffix } from '../src/utils/officialPrepHelper';
import {
  getDocumentExportTemplate,
  type DocumentExportTemplateId,
} from '../src/services/documentExportTemplates';

export interface OfficialDocxBrandingOptions {
  teacherName?: string;
  schoolName?: string;
  templateId?: DocumentExportTemplateId;
}

const ARABIC_FONT = 'Arial';

function makeRtlParagraph(
  text: string,
  options?: {
    bold?: boolean;
    size?: number;
    color?: string;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    spacingBefore?: number;
    spacingAfter?: number;
    isRtl?: boolean;
  }
): Paragraph {
  const isRtl = options?.isRtl !== false;
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l, idx, arr) => l.length > 0 || arr.length === 1);

  const runs: TextRun[] = [];
  lines.forEach((line, idx) => {
    if (idx > 0) {
      runs.push(new TextRun({ break: 1 }));
    }
    runs.push(
      new TextRun({
        text: line,
        bold: options?.bold,
        size: options?.size ?? 20, // 10pt
        color: options?.color ?? '1E293B',
        font: ARABIC_FONT,
        rightToLeft: isRtl,
      })
    );
  });

  return new Paragraph({
    bidirectional: isRtl,
    alignment: options?.align ?? (isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT),
    spacing: {
      before: options?.spacingBefore ?? 40,
      after: options?.spacingAfter ?? 40,
      line: 276,
    },
    children: runs,
  });
}

function cellBorders(color = 'CBD5E1', size = 6) {
  return {
    top: { style: BorderStyle.SINGLE, size, color },
    bottom: { style: BorderStyle.SINGLE, size, color },
    left: { style: BorderStyle.SINGLE, size, color },
    right: { style: BorderStyle.SINGLE, size, color },
  };
}

function cellMargins(padY = 100, padX = 110) {
  return {
    top: padY,
    bottom: padY,
    left: padX,
    right: padX,
  };
}

/**
 * Generates an Arabic RTL, landscape A4, print-ready Microsoft Word (.docx)
 * document faithfully following the approved official lesson preparation table:
 * أهداف الدرس ← الطريقة ← الخطوات والأنشطة ← الأمثلة والقصص والاستشهادات ← الوسائل والمستندات ← الوقت ← التقويم
 * followed by الأنشطة البيتية and ملاحظات المعلم.
 * Supports both Official Classic and Modern Colorful document templates.
 */
export async function buildOfficialLessonDocxBuffer(
  project: LessonProject,
  branding?: OfficialDocxBrandingOptions
): Promise<Buffer> {
  const isRtl = project.language !== 'en';
  const prep = resolveOfficialPrepForm(project, branding?.teacherName);
  const cleanTitle = stripAdaptedTitleSuffix(prep.lessonTitle || project.title);
  const totalMinutes = prep.rows.reduce((sum, r) => sum + (Number(r.minutes) || 0), 0);
  const cleanSchool = String(branding?.schoolName || '').trim().slice(0, 100);
  const cleanTeacher = String(branding?.teacherName || prep.teacherName || '').trim().slice(0, 100);

  const template = getDocumentExportTemplate(branding?.templateId);
  const isModern = template.family === 'modern';
  const c = template.colors;

  // Modern Colorful Hero Banner Table vs Classic Formal Centered Title
  const topTitleNodes: (Paragraph | Table)[] = isModern
    ? [
        new Table({
          visuallyRightToLeft: isRtl,
          layout: TableLayoutType.FIXED,
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: 76, type: WidthType.PERCENTAGE },
                  shading: { type: ShadingType.CLEAR, fill: c.primary },
                  borders: {
                    top: { style: BorderStyle.SINGLE, size: 8, color: c.primary },
                    left: { style: BorderStyle.SINGLE, size: 8, color: c.primary },
                    right: { style: BorderStyle.SINGLE, size: 8, color: c.primary },
                    bottom: { style: BorderStyle.SINGLE, size: 24, color: c.secondary },
                  },
                  margins: cellMargins(130, 160),
                  children: [
                    ...(cleanSchool
                      ? [
                          makeRtlParagraph(cleanSchool, {
                            bold: true,
                            size: 19,
                            color: c.bannerEyebrow,
                            spacingBefore: 0,
                            spacingAfter: 30,
                            isRtl,
                          }),
                        ]
                      : []),
                    makeRtlParagraph(
                      isRtl ? 'نموذج تحضير الدرس المعتمد' : 'Official Lesson Preparation Plan',
                      {
                        bold: true,
                        size: 30,
                        color: c.bannerText,
                        spacingBefore: 0,
                        spacingAfter: 40,
                        isRtl,
                      }
                    ),
                    makeRtlParagraph(
                      [
                        prep.subject || project.subject,
                        cleanTitle,
                        cleanTeacher ? `${isRtl ? 'المعلم:' : 'Teacher:'} ${cleanTeacher}` : '',
                      ]
                        .filter(Boolean)
                        .join('  ·  '),
                      {
                        bold: true,
                        size: 21,
                        color: c.bannerSubtext,
                        spacingBefore: 0,
                        spacingAfter: 0,
                        isRtl,
                      }
                    ),
                  ],
                }),
                new TableCell({
                  width: { size: 24, type: WidthType.PERCENTAGE },
                  shading: { type: ShadingType.CLEAR, fill: c.primaryDark },
                  verticalAlign: VerticalAlign.CENTER,
                  borders: {
                    top: { style: BorderStyle.SINGLE, size: 8, color: c.primaryDark },
                    left: { style: BorderStyle.SINGLE, size: 8, color: c.primaryDark },
                    right: { style: BorderStyle.SINGLE, size: 8, color: c.primaryDark },
                    bottom: { style: BorderStyle.SINGLE, size: 24, color: c.accent },
                  },
                  margins: cellMargins(120, 120),
                  children: [
                    makeRtlParagraph(isRtl ? 'مدة الحصة المعتمدة' : 'Class Duration', {
                      bold: true,
                      size: 18,
                      color: c.bannerEyebrow,
                      align: AlignmentType.CENTER,
                      spacingBefore: 0,
                      spacingAfter: 30,
                      isRtl,
                    }),
                    makeRtlParagraph(
                      isRtl ? `${prep.durationMinutes} دقيقة` : `${prep.durationMinutes} min`,
                      {
                        bold: true,
                        size: 28,
                        color: c.bannerText,
                        align: AlignmentType.CENTER,
                        spacingBefore: 0,
                        spacingAfter: 0,
                        isRtl,
                      }
                    ),
                  ],
                }),
              ],
            }),
          ],
        }),
        new Paragraph({ spacing: { before: 80, after: 40 } }),
      ]
    : [
        ...(cleanSchool
          ? [
              makeRtlParagraph(cleanSchool, {
                bold: true,
                size: 22,
                color: c.textMuted,
                align: AlignmentType.CENTER,
                spacingAfter: 40,
                isRtl,
              }),
            ]
          : []),
        makeRtlParagraph(
          isRtl ? 'نموذج تحضير الدرس المعتمد' : 'Official Lesson Preparation Form',
          {
            bold: true,
            size: 30,
            color: c.primary,
            align: AlignmentType.CENTER,
            spacingAfter: 140,
            isRtl,
          }
        ),
      ];

  // Header metadata table (2 rows x 4 columns)
  const metaTable = new Table({
    visuallyRightToLeft: isRtl,
    layout: TableLayoutType.FIXED,
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 25, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: c.metaFill },
            borders: cellBorders(c.metaBorder),
            margins: cellMargins(),
            children: [
              makeRtlParagraph(isRtl ? 'المادة:' : 'Subject:', { bold: true, size: 20, color: c.primary, isRtl }),
              makeRtlParagraph(prep.subject || 'التربية الدينية', { bold: true, size: 22, color: c.textDark, isRtl }),
            ],
          }),
          new TableCell({
            width: { size: 35, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: c.metaFill },
            borders: cellBorders(c.metaBorder),
            margins: cellMargins(),
            children: [
              makeRtlParagraph(isRtl ? 'عنوان الدرس:' : 'Lesson Title:', { bold: true, size: 20, color: c.primary, isRtl }),
              makeRtlParagraph(cleanTitle, { bold: true, size: 22, color: c.textDark, isRtl }),
            ],
          }),
          new TableCell({
            width: { size: 20, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: c.metaFill },
            borders: cellBorders(c.metaBorder),
            margins: cellMargins(),
            children: [
              makeRtlParagraph(isRtl ? 'الصف:' : 'Grade:', { bold: true, size: 20, color: c.primary, isRtl }),
              makeRtlParagraph(prep.grade || '....................', { size: 20, color: c.textDark, isRtl }),
            ],
          }),
          new TableCell({
            width: { size: 20, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: c.metaFill },
            borders: cellBorders(c.metaBorder),
            margins: cellMargins(),
            children: [
              makeRtlParagraph(isRtl ? 'التاريخ:' : 'Date:', { bold: true, size: 20, color: c.primary, isRtl }),
              makeRtlParagraph(prep.date?.trim() ? prep.date : '.... / .... / ........', {
                bold: Boolean(prep.date?.trim()),
                size: 20,
                color: prep.date?.trim() ? c.textDark : c.textMuted,
                isRtl,
              }),
            ],
          }),
        ],
      }),
      new TableRow({
        children: [
          new TableCell({
            width: { size: 25, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: c.metaSubFill },
            borders: cellBorders(c.tableBorder),
            margins: cellMargins(),
            children: [
              makeRtlParagraph(isRtl ? 'اسم المعلم / المعلمة:' : 'Teacher Name:', { bold: true, size: 18, color: c.primary, isRtl }),
              makeRtlParagraph(cleanTeacher || '....................', { bold: true, size: 20, color: c.textDark, isRtl }),
            ],
          }),
          new TableCell({
            columnSpan: 2,
            width: { size: 55, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: c.metaSubFill },
            borders: cellBorders(c.tableBorder),
            margins: cellMargins(),
            children: [
              makeRtlParagraph(
                isRtl
                  ? `مستوى التفكير (تصنيف بلوم): ${prep.thinkingLevel}`
                  : `Thinking Level (Bloom): ${prep.thinkingLevel}`,
                { bold: true, size: 19, color: c.primary, isRtl }
              ),
            ],
          }),
          new TableCell({
            width: { size: 20, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: c.metaSubFill },
            borders: cellBorders(c.tableBorder),
            margins: cellMargins(),
            children: [
              makeRtlParagraph(
                isRtl
                  ? `المدة: ${prep.durationMinutes} د (الجدول: ${totalMinutes} د)`
                  : `Duration: ${prep.durationMinutes}m (Table: ${totalMinutes}m)`,
                { bold: true, size: 18, color: c.primary, isRtl }
              ),
            ],
          }),
        ],
      }),
    ],
  });

  // 7-Column Official Preparation Table in exact required order:
  // أهداف الدرس ← الطريقة ← الخطوات والأنشطة ← الأمثلة والقصص والاستشهادات ← الوسائل والمستندات ← الوقت ← التقويم
  const columnWidths = [16, 11, 24, 18, 11, 6, 14]; // Sums to 100%
  const headers = isRtl
    ? [
        'أهداف الدرس',
        'الطريقة',
        'الخطوات والأنشطة',
        'الأمثلة والقصص والاستشهادات',
        'الوسائل والمستندات',
        'الوقت',
        'التقويم',
      ]
    : [
        'Learning Objectives',
        'Method',
        'Steps & Activities',
        'Examples, Stories & Citations',
        'Aids & Documents',
        'Time',
        'Assessment',
      ];

  const headerRow = new TableRow({
    tableHeader: true,
    children: headers.map((title, idx) =>
      new TableCell({
        width: { size: columnWidths[idx], type: WidthType.PERCENTAGE },
        shading: {
          type: ShadingType.CLEAR,
          fill: isModern && idx === 5 ? c.secondary : c.tableHeaderFill,
        },
        borders: cellBorders(c.tableHeaderBorder),
        verticalAlign: VerticalAlign.CENTER,
        margins: cellMargins(),
        children: [
          makeRtlParagraph(title, {
            bold: true,
            size: 20,
            color: 'FFFFFF',
            align: AlignmentType.CENTER,
            isRtl,
          }),
        ],
      })
    ),
  });

  const bodyRows = prep.rows.map((row, rowIdx) => {
    const rowFill = rowIdx % 2 === 1 ? c.rowAltFill : 'FFFFFF';
    const objectiveText = `${rowIdx + 1}. ${row.objective}${
      row.bloomLevel ? `\n[${isRtl ? 'مستوى بلوم' : 'Bloom'}: ${row.bloomLevel}]` : ''
    }`;
    const timeText = isRtl ? `${row.minutes} د` : `${row.minutes}m`;

    const values = [
      objectiveText,
      row.method,
      row.stepsAndActivities,
      row.examplesAndCitations,
      row.aidsAndDocuments,
      timeText,
      row.assessment,
    ];

    return new TableRow({
      cantSplit: true,
      children: values.map((val, colIdx) => {
        const cellFill =
          isModern && colIdx === 5
            ? c.badgeBg
            : isModern && colIdx === 0 && rowIdx % 2 === 0
            ? c.metaFill
            : rowFill;
        return new TableCell({
          width: { size: columnWidths[colIdx], type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, fill: cellFill },
          borders: cellBorders(c.tableBorder),
          verticalAlign: colIdx === 5 ? VerticalAlign.CENTER : VerticalAlign.TOP,
          margins: cellMargins(),
          children: [
            makeRtlParagraph(val, {
              bold: colIdx === 0 || colIdx === 5,
              size: 19,
              color:
                colIdx === 5
                  ? isModern
                    ? c.badgeText
                    : c.primary
                  : colIdx === 0
                  ? c.primary
                  : c.textDark,
              align: colIdx === 5 ? AlignmentType.CENTER : isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
              isRtl,
            }),
          ],
        });
      }),
    });
  });

  const totalRow = new TableRow({
    children: [
      new TableCell({
        columnSpan: 5,
        shading: { type: ShadingType.CLEAR, fill: c.totalFill },
        borders: cellBorders(c.totalBorder),
        margins: cellMargins(),
        children: [
          makeRtlParagraph(
            isRtl ? 'إجمالي زمن الحصة الموزّع على الأهداف والأنشطة' : 'Total Allocated Class Time',
            { bold: true, size: 20, color: c.primaryDark, isRtl }
          ),
        ],
      }),
      new TableCell({
        shading: { type: ShadingType.CLEAR, fill: isModern ? c.secondary : c.primary },
        borders: cellBorders(isModern ? c.secondary : c.primary),
        verticalAlign: VerticalAlign.CENTER,
        margins: cellMargins(),
        children: [
          makeRtlParagraph(isRtl ? `${totalMinutes} دقيقة` : `${totalMinutes} min`, {
            bold: true,
            size: 20,
            color: 'FFFFFF',
            align: AlignmentType.CENTER,
            isRtl,
          }),
        ],
      }),
      new TableCell({
        shading: { type: ShadingType.CLEAR, fill: c.totalFill },
        borders: cellBorders(c.totalBorder),
        margins: cellMargins(),
        children: [
          makeRtlParagraph(
            totalMinutes === prep.durationMinutes
              ? isRtl
                ? 'مطابق تمامًا لزمن الحصة'
                : 'Exact duration match'
              : isRtl
              ? `المطلوب: ${prep.durationMinutes} د`
              : `Target: ${prep.durationMinutes}m`,
            { bold: true, size: 18, color: c.primaryDark, align: AlignmentType.CENTER, isRtl }
          ),
        ],
      }),
    ],
  });

  const prepTable = new Table({
    visuallyRightToLeft: isRtl,
    layout: TableLayoutType.FIXED,
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [headerRow, ...bodyRows, totalRow],
  });

  // Closing Fields Table: 1. الأنشطة البيتية  2. ملاحظات المعلم
  const homeworkItems =
    prep.homeworkActivities.length > 0
      ? prep.homeworkActivities.map((h, i) => `${i + 1}. ${h}`).join('\n')
      : '....................................................................................';

  const notesItems =
    prep.teacherNotes.length > 0
      ? prep.teacherNotes.map((n) => `• ${n}`).join('\n')
      : '....................................................................................';

  const footerTable = new Table({
    visuallyRightToLeft: isRtl,
    layout: TableLayoutType.FIXED,
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: isModern
      ? [
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                shading: { type: ShadingType.CLEAR, fill: c.primary },
                borders: cellBorders(c.primary),
                margins: cellMargins(75, 110),
                children: [
                  makeRtlParagraph(isRtl ? '1. الأنشطة البيتية' : '1. Homework Activities', {
                    bold: true,
                    size: 21,
                    color: 'FFFFFF',
                    spacingBefore: 0,
                    spacingAfter: 0,
                    isRtl,
                  }),
                ],
              }),
              new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                shading: { type: ShadingType.CLEAR, fill: c.secondary },
                borders: cellBorders(c.secondary),
                margins: cellMargins(75, 110),
                children: [
                  makeRtlParagraph(isRtl ? '2. ملاحظات المعلم' : '2. Teacher Notes', {
                    bold: true,
                    size: 21,
                    color: 'FFFFFF',
                    spacingBefore: 0,
                    spacingAfter: 0,
                    isRtl,
                  }),
                ],
              }),
            ],
          }),
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                shading: { type: ShadingType.CLEAR, fill: c.metaFill },
                borders: cellBorders(c.cardBorder),
                margins: cellMargins(),
                children: [makeRtlParagraph(homeworkItems, { size: 19, color: c.textDark, isRtl })],
              }),
              new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                shading: { type: ShadingType.CLEAR, fill: c.metaSubFill },
                borders: cellBorders(c.cardBorder),
                margins: cellMargins(),
                children: [makeRtlParagraph(notesItems, { size: 19, color: c.textDark, isRtl })],
              }),
            ],
          }),
        ]
      : [
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                shading: { type: ShadingType.CLEAR, fill: 'FFFFFF' },
                borders: cellBorders(c.tableBorder),
                margins: cellMargins(),
                children: [
                  makeRtlParagraph(isRtl ? '1. الأنشطة البيتية' : '1. Homework Activities', {
                    bold: true,
                    size: 21,
                    color: c.primary,
                    spacingAfter: 80,
                    isRtl,
                  }),
                  makeRtlParagraph(homeworkItems, { size: 19, color: c.textDark, isRtl }),
                ],
              }),
              new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                shading: { type: ShadingType.CLEAR, fill: 'FFFFFF' },
                borders: cellBorders(c.tableBorder),
                margins: cellMargins(),
                children: [
                  makeRtlParagraph(isRtl ? '2. ملاحظات المعلم' : '2. Teacher Notes', {
                    bold: true,
                    size: 21,
                    color: c.primary,
                    spacingAfter: 80,
                    isRtl,
                  }),
                  makeRtlParagraph(notesItems, { size: 19, color: c.textDark, isRtl }),
                ],
              }),
            ],
          }),
        ],
  });

  const warmUpHook = (project.lessonPlan?.warmUp?.hook || '').trim();
  const warmUpPrompt = (project.lessonPlan?.warmUp?.teacherPrompt || '').trim();
  const warmUpMinutes = Number(project.lessonPlan?.warmUp?.minutes || 0);
  const warmUpTable = warmUpHook
    ? new Table({
        visuallyRightToLeft: isRtl,
        layout: TableLayoutType.FIXED,
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: isModern
          ? [
              new TableRow({
                cantSplit: true,
                children: [
                  new TableCell({
                    shading: { type: ShadingType.CLEAR, fill: c.cardHeaderFill },
                    borders: cellBorders(c.cardBorder),
                    margins: cellMargins(70, 110),
                    children: [
                      makeRtlParagraph(
                        isRtl
                          ? `التهيئة والتمهيد للدرس${warmUpMinutes > 0 ? ` (${warmUpMinutes} دقائق)` : ''}`
                          : `Lesson Warm-Up${warmUpMinutes > 0 ? ` (${warmUpMinutes} min)` : ''}`,
                        { bold: true, size: 20, color: c.cardHeaderText, spacingBefore: 0, spacingAfter: 0, isRtl }
                      ),
                    ],
                  }),
                ],
              }),
              new TableRow({
                cantSplit: true,
                children: [
                  new TableCell({
                    shading: { type: ShadingType.CLEAR, fill: 'FFFFFF' },
                    borders: cellBorders(c.cardBorder),
                    margins: cellMargins(),
                    children: [
                      makeRtlParagraph(warmUpHook, { size: 19, color: c.textDark, isRtl }),
                      ...(warmUpPrompt
                        ? [
                            makeRtlParagraph(
                              isRtl ? `توجيه المعلم: ${warmUpPrompt}` : `Teacher Prompt: ${warmUpPrompt}`,
                              { size: 18, color: c.textMuted, spacingBefore: 40, isRtl }
                            ),
                          ]
                        : []),
                    ],
                  }),
                ],
              }),
            ]
          : [
              new TableRow({
                cantSplit: true,
                children: [
                  new TableCell({
                    shading: { type: ShadingType.CLEAR, fill: c.metaSubFill },
                    borders: cellBorders(c.metaBorder),
                    margins: cellMargins(),
                    children: [
                      makeRtlParagraph(
                        isRtl
                          ? `التهيئة والتمهيد للدرس${warmUpMinutes > 0 ? ` (${warmUpMinutes} دقائق)` : ''}:`
                          : `Lesson Warm-Up${warmUpMinutes > 0 ? ` (${warmUpMinutes} min)` : ''}:`,
                        { bold: true, size: 20, color: c.primary, spacingAfter: 40, isRtl }
                      ),
                      makeRtlParagraph(warmUpHook, { size: 19, color: c.textDark, isRtl }),
                      ...(warmUpPrompt
                        ? [
                            makeRtlParagraph(
                              isRtl ? `توجيه المعلم: ${warmUpPrompt}` : `Teacher Prompt: ${warmUpPrompt}`,
                              { size: 18, color: c.textMuted, spacingBefore: 40, isRtl }
                            ),
                          ]
                        : []),
                    ],
                  }),
                ],
              }),
            ],
      })
    : null;

  const headerBannerParts = [
    cleanSchool,
    prep.subject || project.subject,
    cleanTitle,
    cleanTeacher ? (isRtl ? `المعلم: ${cleanTeacher}` : `Teacher: ${cleanTeacher}`) : '',
  ].filter(Boolean);

  const footerMetaParts = [
    cleanTeacher ? (isRtl ? `المعلم: ${cleanTeacher}` : `Teacher: ${cleanTeacher}`) : '',
    prep.date?.trim() ? (isRtl ? `التاريخ: ${prep.date.trim()}` : `Date: ${prep.date.trim()}`) : '',
  ].filter(Boolean);

  const signatureTable = new Table({
    visuallyRightToLeft: isRtl,
    layout: TableLayoutType.FIXED,
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: c.metaFill },
            borders: cellBorders(c.metaBorder),
            margins: cellMargins(80, 120),
            children: [
              makeRtlParagraph(isRtl ? 'إعداد المعلم / المعلمة' : 'Prepared by Teacher', {
                bold: true,
                size: 18,
                color: c.primary,
                align: AlignmentType.CENTER,
                spacingAfter: 30,
                isRtl,
              }),
              makeRtlParagraph(cleanTeacher || '................................', {
                bold: true,
                size: 20,
                color: c.textDark,
                align: AlignmentType.CENTER,
                isRtl,
              }),
            ],
          }),
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            shading: { type: ShadingType.CLEAR, fill: c.metaFill },
            borders: cellBorders(c.metaBorder),
            margins: cellMargins(80, 120),
            children: [
              makeRtlParagraph(isRtl ? 'اعتماد مدير المدرسة / المشرف التربوي' : 'Principal / Supervisor', {
                bold: true,
                size: 18,
                color: c.primary,
                align: AlignmentType.CENTER,
                spacingAfter: 30,
                isRtl,
              }),
              makeRtlParagraph('................................', {
                size: 19,
                color: c.textMuted,
                align: AlignmentType.CENTER,
                isRtl,
              }),
            ],
          }),
        ],
      }),
    ],
  });

  const doc = new Document({
    creator: cleanTeacher || 'SMART TEACHER AI',
    title: cleanTitle,
    description: isRtl ? 'نموذج تحضير درس تربوي معتمد' : 'Official Lesson Preparation Plan',
    sections: [
      {
        properties: {
          page: {
            size: {
              orientation: PageOrientation.LANDSCAPE,
            },
            margin: {
              top: 720,
              bottom: 720,
              left: 600,
              right: 600,
            },
          },
        },
        headers: {
          default: new Header({
            children: [
              makeRtlParagraph(headerBannerParts.join('  ·  '), {
                size: 17,
                color: isModern ? c.primary : c.textMuted,
                bold: isModern,
                align: AlignmentType.CENTER,
                spacingBefore: 0,
                spacingAfter: 60,
                isRtl,
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                bidirectional: isRtl,
                alignment: AlignmentType.CENTER,
                spacing: { before: 40, after: 0 },
                children: [
                  ...(footerMetaParts.length > 0
                    ? [
                        new TextRun({
                          text: `${footerMetaParts.join('  ·  ')}  ·  `,
                          size: 17,
                          color: c.textMuted,
                          font: ARABIC_FONT,
                          rightToLeft: isRtl,
                        }),
                      ]
                    : []),
                  new TextRun({
                    text: isRtl ? 'صفحة ' : 'Page ',
                    size: 17,
                    color: c.textMuted,
                    font: ARABIC_FONT,
                    rightToLeft: isRtl,
                  }),
                  new TextRun({
                    children: [PageNumber.CURRENT],
                    size: 17,
                    color: c.primary,
                    bold: true,
                    font: ARABIC_FONT,
                  }),
                  new TextRun({
                    text: isRtl ? ' من ' : ' of ',
                    size: 17,
                    color: c.textMuted,
                    font: ARABIC_FONT,
                    rightToLeft: isRtl,
                  }),
                  new TextRun({
                    children: [PageNumber.TOTAL_PAGES],
                    size: 17,
                    color: c.primary,
                    bold: true,
                    font: ARABIC_FONT,
                  }),
                ],
              }),
            ],
          }),
        },
        children: [
          ...topTitleNodes,
          metaTable,
          ...(warmUpTable
            ? [new Paragraph({ spacing: { before: 100, after: 40 } }), warmUpTable]
            : []),
          new Paragraph({ spacing: { before: 120, after: 60 } }),
          prepTable,
          new Paragraph({ spacing: { before: 120, after: 60 } }),
          footerTable,
          new Paragraph({ spacing: { before: 100, after: 40 } }),
          signatureTable,
        ],
      },
    ],
  });

  return Packer.toBuffer(doc);
}

export interface StudentWorksheetDocxOptions {
  includeWarmup?: boolean;
  includeActivity?: boolean;
  includeAssessment?: boolean;
  includeHomework?: boolean;
  templateId?: DocumentExportTemplateId;
  teacherName?: string;
  schoolName?: string;
}

/**
 * Generates an A4 Portrait, Arabic RTL printable Student Activity Worksheet (.docx)
 * containing Warm-Up, Classroom Interactive Activity, Closing Assessment, and Homework
 * while strictly omitting all model answers and teacher explanations.
 * Supports Official Classic and Modern Colorful document templates.
 */
export async function buildStudentWorksheetDocxBuffer(
  project: LessonProject,
  options?: StudentWorksheetDocxOptions
): Promise<Buffer> {
  const isRtl = project.language !== 'en';
  const prep = resolveOfficialPrepForm(project);
  const includeWarmup = options?.includeWarmup !== false;
  const includeActivity = options?.includeActivity !== false;
  const includeAssessment = options?.includeAssessment !== false;
  const includeHomework = options?.includeHomework !== false;
  const cleanSchool = String(options?.schoolName || '').trim().slice(0, 100);

  const template = getDocumentExportTemplate(options?.templateId);
  const isModern = template.family === 'modern';
  const c = template.colors;

  const dottedLine = () =>
    makeRtlParagraph(
      '........................................................................................................................',
      { size: 19, color: c.tableBorder, spacingBefore: 60, spacingAfter: 60, isRtl }
    );

  const sectionHeader = (title: string, sectionIdx: 0 | 1 | 2 | 3) => {
    const sec = c.worksheetSections[sectionIdx];
    return new Table({
      visuallyRightToLeft: isRtl,
      layout: TableLayoutType.FIXED,
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              shading: { type: ShadingType.CLEAR, fill: sec.headBg },
              borders: cellBorders(sec.headBg),
              margins: { top: 85, bottom: 85, left: 130, right: 130 },
              children: [
                makeRtlParagraph(title, {
                  bold: true,
                  size: 22,
                  color: sec.headText,
                  spacingBefore: 0,
                  spacingAfter: 0,
                  isRtl,
                }),
              ],
            }),
          ],
        }),
      ],
    });
  };

  const children: (Paragraph | Table)[] = [];

  // Title Header Banner: Colorful Hero Banner for Modern vs Formal Centered Header for Classic
  if (isModern) {
    children.push(
      new Table({
        visuallyRightToLeft: isRtl,
        layout: TableLayoutType.FIXED,
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                shading: { type: ShadingType.CLEAR, fill: c.primary },
                borders: {
                  top: { style: BorderStyle.SINGLE, size: 8, color: c.primary },
                  left: { style: BorderStyle.SINGLE, size: 8, color: c.primary },
                  right: { style: BorderStyle.SINGLE, size: 8, color: c.primary },
                  bottom: { style: BorderStyle.SINGLE, size: 24, color: c.secondary },
                },
                margins: cellMargins(130, 160),
                children: [
                  ...(cleanSchool
                    ? [
                        makeRtlParagraph(cleanSchool, {
                          bold: true,
                          size: 18,
                          color: c.bannerEyebrow,
                          align: AlignmentType.CENTER,
                          spacingBefore: 0,
                          spacingAfter: 25,
                          isRtl,
                        }),
                      ]
                    : []),
                  makeRtlParagraph(
                    isRtl ? 'بطاقة نشاط وتقويم للطلبة' : 'Student Activity Worksheet',
                    {
                      bold: true,
                      size: 30,
                      color: c.bannerText,
                      align: AlignmentType.CENTER,
                      spacingBefore: 0,
                      spacingAfter: 40,
                      isRtl,
                    }
                  ),
                  makeRtlParagraph(
                    `${prep.subject || project.subject}  ·  ${prep.lessonTitle || project.title}${
                      prep.grade || project.grade ? `  ·  ${prep.grade || project.grade}` : ''
                    }`,
                    {
                      bold: true,
                      size: 21,
                      color: c.bannerSubtext,
                      align: AlignmentType.CENTER,
                      spacingBefore: 0,
                      spacingAfter: 0,
                      isRtl,
                    }
                  ),
                ],
              }),
            ],
          }),
        ],
      })
    );
    children.push(new Paragraph({ spacing: { before: 80, after: 40 } }));
  } else {
    if (cleanSchool) {
      children.push(
        makeRtlParagraph(cleanSchool, {
          bold: true,
          size: 20,
          color: c.textMuted,
          align: AlignmentType.CENTER,
          spacingAfter: 30,
          isRtl,
        })
      );
    }
    children.push(
      makeRtlParagraph(isRtl ? 'بطاقة نشاط وتقويم للطلبة' : 'Student Activity Worksheet', {
        bold: true,
        size: 30,
        color: c.primary,
        align: AlignmentType.CENTER,
        spacingAfter: 60,
        isRtl,
      })
    );
    children.push(
      makeRtlParagraph(
        `${prep.subject || project.subject}  ·  ${prep.lessonTitle || project.title}${
          prep.grade || project.grade ? `  ·  ${prep.grade || project.grade}` : ''
        }`,
        {
          bold: true,
          size: 22,
          color: c.textMuted,
          align: AlignmentType.CENTER,
          spacingAfter: 140,
          isRtl,
        }
      )
    );
  }

  // Student info header box
  children.push(
    new Table({
      visuallyRightToLeft: isRtl,
      layout: TableLayoutType.FIXED,
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 44, type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, fill: c.metaFill },
              borders: cellBorders(c.metaBorder),
              margins: cellMargins(),
              children: [
                makeRtlParagraph(
                  isRtl ? 'اسم الطالب/ـة: ...................................' : 'Student Name: .........................',
                  { bold: true, size: 20, color: c.primary, isRtl }
                ),
              ],
            }),
            new TableCell({
              width: { size: 28, type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, fill: c.metaFill },
              borders: cellBorders(c.metaBorder),
              margins: cellMargins(),
              children: [
                makeRtlParagraph(
                  isRtl ? 'الصف والشعبة: .................' : 'Class / Section: ............',
                  { bold: true, size: 20, color: c.primary, isRtl }
                ),
              ],
            }),
            new TableCell({
              width: { size: 28, type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, fill: c.metaFill },
              borders: cellBorders(c.metaBorder),
              margins: cellMargins(),
              children: [
                makeRtlParagraph(
                  isRtl ? 'التاريخ: .... / .... / ........' : 'Date: .... / .... / ........',
                  { bold: true, size: 20, color: c.primary, isRtl }
                ),
              ],
            }),
          ],
        }),
      ],
    })
  );

  children.push(new Paragraph({ spacing: { before: 120, after: 40 } }));

  // 1. Warm-up (No Answer)
  const warmupPrompt =
    project.lessonPlan?.warmUp?.hook?.trim() ||
    project.interactiveLesson?.openingScreen?.hookQuestion?.trim() ||
    project.lessonPlan?.priorKnowledge?.questions?.[0]?.trim() ||
    '';

  if (includeWarmup && warmupPrompt) {
    const sec0 = c.worksheetSections[0];
    children.push(sectionHeader(isRtl ? 'أولاً: التهيئة والتفكير المبدئي' : '1. Warm-Up Reflection', 0));
    children.push(
      new Table({
        visuallyRightToLeft: isRtl,
        layout: TableLayoutType.FIXED,
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                shading: { type: ShadingType.CLEAR, fill: isModern ? sec0.softBg : 'FFFFFF' },
                borders: cellBorders(sec0.border),
                margins: cellMargins(),
                children: [
                  makeRtlParagraph(warmupPrompt, { bold: true, size: 21, color: c.textDark, spacingAfter: 80, isRtl }),
                  dottedLine(),
                  dottedLine(),
                ],
              }),
            ],
          }),
        ],
      })
    );
    children.push(new Paragraph({ spacing: { before: 120, after: 40 } }));
  }

  // 2. Classroom Interactive Activity (Instructions & Blank Prompts Only — No Expected Outcome / No Answers)
  const activities = (project.lessonPlan?.activities || []).slice(0, 2);
  const fillBlanks = (project.interactiveLesson?.fillBlankQuestions || []).slice(0, 3);
  if (includeActivity && (activities.length > 0 || fillBlanks.length > 0)) {
    const sec1 = c.worksheetSections[1];
    children.push(sectionHeader(isRtl ? 'ثانياً: النشاط الصفي التفاعلي' : '2. Classroom Interactive Activity', 1));
    const activityChildren: Paragraph[] = [];
    activities.forEach((act, idx) => {
      activityChildren.push(
        makeRtlParagraph(
          `${idx + 1}. ${act.title} (${act.minutes} ${isRtl ? 'دقائق' : 'min'})`,
          { bold: true, size: 21, color: sec1.headBg, spacingBefore: idx > 0 ? 100 : 40, isRtl }
        )
      );
      activityChildren.push(makeRtlParagraph(act.instructions, { size: 20, color: c.textDark, isRtl }));
      activityChildren.push(dottedLine());
      activityChildren.push(dottedLine());
    });
    if (fillBlanks.length > 0) {
      activityChildren.push(
        makeRtlParagraph(isRtl ? 'أكمل الفراغات الآتية بما يناسبها:' : 'Fill in the blanks:', {
          bold: true,
          size: 21,
          color: sec1.headBg,
          spacingBefore: 100,
          isRtl,
        })
      );
      fillBlanks.forEach((fb, idx) => {
        activityChildren.push(
          makeRtlParagraph(`${idx + 1}. ${fb.sentenceWithBlank}`, {
            size: 20,
            color: c.textDark,
            spacingBefore: 60,
            isRtl,
          })
        );
      });
    }
    children.push(
      new Table({
        visuallyRightToLeft: isRtl,
        layout: TableLayoutType.FIXED,
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                shading: { type: ShadingType.CLEAR, fill: isModern ? sec1.softBg : 'FFFFFF' },
                borders: cellBorders(sec1.border),
                margins: cellMargins(),
                children: activityChildren,
              }),
            ],
          }),
        ],
      })
    );
    children.push(new Paragraph({ spacing: { before: 120, after: 40 } }));
  }

  // 3. Closing Assessment (Questions ONLY — Strictly Zero Model Answers)
  const studentQuestions: { type: 'mcq' | 'true_false' | 'short'; prompt: string; options?: string[] }[] = [];
  (project.questionBank || []).slice(0, 5).forEach((q) => {
    if (q.type === 'mcq' && q.options && q.options.length > 0) {
      studentQuestions.push({ type: 'mcq', prompt: q.question, options: q.options });
    } else if (q.type === 'true_false') {
      studentQuestions.push({ type: 'true_false', prompt: q.question });
    } else {
      studentQuestions.push({ type: 'short', prompt: q.question });
    }
  });
  if (studentQuestions.length === 0) {
    (project.interactiveLesson?.mcqQuestions || []).slice(0, 2).forEach((q) => {
      studentQuestions.push({ type: 'mcq', prompt: q.question, options: q.options });
    });
    (project.interactiveLesson?.trueFalseQuestions || []).slice(0, 2).forEach((q) => {
      studentQuestions.push({ type: 'true_false', prompt: q.statement });
    });
    (project.lessonPlan?.summativeAssessment || []).slice(0, 2).forEach((q) => {
      studentQuestions.push({ type: 'short', prompt: q });
    });
  }

  if (includeAssessment && studentQuestions.length > 0) {
    const sec2 = c.worksheetSections[2];
    children.push(sectionHeader(isRtl ? 'ثالثاً: التقويم الختامي (اختبر فهمك)' : '3. Closing Assessment', 2));
    const qParagraphs: Paragraph[] = [];
    studentQuestions.slice(0, 5).forEach((q, idx) => {
      qParagraphs.push(
        makeRtlParagraph(`${idx + 1}. ${q.prompt}`, {
          bold: true,
          size: 20,
          color: isModern ? sec2.headBg : c.primary,
          spacingBefore: idx > 0 ? 110 : 40,
          isRtl,
        })
      );
      if (q.type === 'mcq' && q.options) {
        qParagraphs.push(
          makeRtlParagraph(q.options.map((opt) => `☐  ${opt}`).join('      '), {
            size: 19,
            color: c.textDark,
            spacingBefore: 40,
            isRtl,
          })
        );
      } else if (q.type === 'true_false') {
        qParagraphs.push(
          makeRtlParagraph(
            isRtl ? '(    ) عبارة صحيحة            (    ) عبارة خاطئة' : '(    ) True            (    ) False',
            { size: 19, color: c.textMuted, spacingBefore: 40, isRtl }
          )
        );
      } else {
        qParagraphs.push(dottedLine());
        qParagraphs.push(dottedLine());
      }
    });

    children.push(
      new Table({
        visuallyRightToLeft: isRtl,
        layout: TableLayoutType.FIXED,
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                shading: { type: ShadingType.CLEAR, fill: isModern ? sec2.softBg : 'FFFFFF' },
                borders: cellBorders(sec2.border),
                margins: cellMargins(),
                children: qParagraphs,
              }),
            ],
          }),
        ],
      })
    );
    children.push(new Paragraph({ spacing: { before: 120, after: 40 } }));
  }

  // 4. Reflective Homework
  const homeworkList =
    prep.homeworkActivities.filter((h) => h.trim().length > 0).length > 0
      ? prep.homeworkActivities.filter((h) => h.trim().length > 0).slice(0, 2)
      : project.lessonPlan?.homework?.task?.trim()
      ? [project.lessonPlan.homework.task.trim()]
      : [];

  if (includeHomework && homeworkList.length > 0) {
    const sec3 = c.worksheetSections[3];
    children.push(sectionHeader(isRtl ? 'رابعاً: النشاط البيتي التأملي' : '4. Reflective Homework', 3));
    children.push(
      new Table({
        visuallyRightToLeft: isRtl,
        layout: TableLayoutType.FIXED,
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                shading: { type: ShadingType.CLEAR, fill: sec3.softBg },
                borders: cellBorders(sec3.border),
                margins: cellMargins(),
                children: [
                  ...homeworkList.map((h, i) =>
                    makeRtlParagraph(`${i + 1}. ${h}`, { size: 20, color: c.textDark, isRtl })
                  ),
                  dottedLine(),
                ],
              }),
            ],
          }),
        ],
      })
    );
  }

  const doc = new Document({
    creator: options?.teacherName || 'SMART TEACHER AI',
    title: `${prep.lessonTitle || project.title} - Student Worksheet`,
    description: isRtl ? 'بطاقة نشاط وتقويم للطلبة بدون إجابات' : 'Printable Student Activity Worksheet',
    sections: [
      {
        properties: {
          page: {
            size: {
              orientation: PageOrientation.PORTRAIT,
            },
            margin: {
              top: 720,
              bottom: 720,
              left: 720,
              right: 720,
            },
          },
        },
        children,
      },
    ],
  });

  return Packer.toBuffer(doc);
}
