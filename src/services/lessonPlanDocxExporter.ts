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
import type { LessonProject } from '../types/lesson';
import { resolveOfficialPrepForm, stripAdaptedTitleSuffix } from '../utils/officialPrepHelper';
import {
  getDocumentExportTemplate,
  loadSavedDocumentExportTemplate,
  type DocumentExportTemplateId,
} from './documentExportTemplates';
import { enforceTwelverSalutation } from './islamicSalutationGuard';

export interface DirectLessonDocxOptions {
  teacherName?: string;
  schoolName?: string;
  templateId?: DocumentExportTemplateId;
}

const DOC_FONT = 'Arial';

function makeStyledParagraph(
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
  const rawLines = enforceTwelverSalutation(String(text || ''))
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line, idx, arr) => line.length > 0 || arr.length === 1);

  const runs: TextRun[] = [];
  rawLines.forEach((line, idx) => {
    if (idx > 0) {
      runs.push(new TextRun({ break: 1 }));
    }
    runs.push(
      new TextRun({
        text: line,
        bold: options?.bold,
        size: options?.size ?? 20, // 10pt
        color: options?.color ?? '1E293B',
        font: DOC_FONT,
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

function makeBorders(color = 'CBD5E1', size = 6) {
  return {
    top: { style: BorderStyle.SINGLE, size, color },
    bottom: { style: BorderStyle.SINGLE, size, color },
    left: { style: BorderStyle.SINGLE, size, color },
    right: { style: BorderStyle.SINGLE, size, color },
  };
}

function makeCellMargins(padY = 95, padX = 110) {
  return {
    top: padY,
    bottom: padY,
    left: padX,
    right: padX,
  };
}

function buildSectionHeading(title: string, colorHex: string, borderHex: string, isRtl: boolean): Paragraph {
  return new Paragraph({
    bidirectional: isRtl,
    alignment: isRtl ? AlignmentType.RIGHT : AlignmentType.LEFT,
    spacing: { before: 180, after: 80 },
    border: {
      bottom: { style: BorderStyle.SINGLE, size: 10, color: borderHex },
    },
    children: [
      new TextRun({
        text: title,
        bold: true,
        size: 24, // 12pt
        color: colorHex,
        font: DOC_FONT,
        rightToLeft: isRtl,
      }),
    ],
  });
}

/**
 * Generates a formatted, print-ready A4 Landscape Microsoft Word (.docx) Blob
 * directly in the browser using the `docx` library (zero server roundtrip, offline-ready).
 */
export async function buildLessonPlanDocxBlobDirect(
  project: LessonProject,
  options?: DirectLessonDocxOptions
): Promise<Blob> {
  const isRtl = project.language !== 'en';
  const prep = resolveOfficialPrepForm(project, options?.teacherName);
  const cleanTitle = stripAdaptedTitleSuffix(prep.lessonTitle || project.title) || (isRtl ? 'خطة الدرس' : 'Lesson Plan');
  const totalMinutes = prep.rows.reduce((sum, r) => sum + (Number(r.minutes) || 0), 0);
  const cleanSchool = String(options?.schoolName || '').trim().slice(0, 100);
  const cleanTeacher = String(options?.teacherName || prep.teacherName || '').trim().slice(0, 100);

  const templateId = options?.templateId ?? loadSavedDocumentExportTemplate();
  const template = getDocumentExportTemplate(templateId);
  const c = template.colors;

  // 1. Header Title Banner Table
  const bannerCellChildren: Paragraph[] = [
    makeStyledParagraph(
      cleanSchool || (isRtl ? 'نموذج تحضير الدرس المعتمد' : 'Approved Lesson Preparation Plan'),
      {
        bold: true,
        size: 20,
        color: c.bannerEyebrow,
        align: AlignmentType.CENTER,
        spacingBefore: 20,
        spacingAfter: 40,
        isRtl,
      }
    ),
    makeStyledParagraph(cleanTitle, {
      bold: true,
      size: 32, // 16pt
      color: c.bannerText,
      align: AlignmentType.CENTER,
      spacingBefore: 20,
      spacingAfter: 60,
      isRtl,
    }),
  ];

  const subtitleParts = [
    prep.subject || project.subject,
    project.stage,
    prep.grade || project.grade,
    project.semester,
    cleanTeacher ? `${isRtl ? 'المعلم:' : 'Teacher:'} ${cleanTeacher}` : '',
  ].filter(Boolean);

  if (subtitleParts.length > 0) {
    bannerCellChildren.push(
      makeStyledParagraph(subtitleParts.join('  ·  '), {
        size: 19,
        color: c.bannerSubtext,
        align: AlignmentType.CENTER,
        spacingBefore: 0,
        spacingAfter: 20,
        isRtl,
      })
    );
  }

  const bannerTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    visuallyRightToLeft: isRtl,
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 100, type: WidthType.PERCENTAGE },
            shading: { fill: c.primary, type: ShadingType.CLEAR, color: 'auto' },
            borders: makeBorders(c.secondary, 12),
            margins: makeCellMargins(140, 180),
            children: bannerCellChildren,
          }),
        ],
      }),
    ],
  });

  // 2. Lesson Metadata Grid (2 rows x 4 columns)
  const metaPairs: Array<[string, string]> = [
    [isRtl ? 'المادة الدراسية' : 'Subject', prep.subject || project.subject || '—'],
    [
      isRtl ? 'الصف / المرحلة' : 'Grade / Stage',
      [project.stage, prep.grade || project.grade].filter(Boolean).join(' · ') || '—',
    ],
    [isRtl ? 'تاريخ الحصة' : 'Lesson Date', prep.date || '—'],
    [
      isRtl ? 'الزمن المعتمد' : 'Duration',
      `${prep.durationMinutes} ${isRtl ? 'دقيقة' : 'min'}`,
    ],
    [isRtl ? 'اسم المعلم / المعلمة' : 'Teacher Name', cleanTeacher || '................................'],
    [isRtl ? 'مستوى التفكير (بلوم)' : 'Bloom Thinking Level', prep.thinkingLevel || '—'],
  ];

  const makeMetaCell = (label: string, value: string, widthPct: number) =>
    new TableCell({
      width: { size: widthPct, type: WidthType.PERCENTAGE },
      shading: { fill: c.metaFill, type: ShadingType.CLEAR, color: 'auto' },
      borders: makeBorders(c.metaBorder, 6),
      margins: makeCellMargins(70, 100),
      verticalAlign: VerticalAlign.CENTER,
      children: [
        makeStyledParagraph(label, {
          bold: true,
          size: 17,
          color: c.accent,
          spacingBefore: 0,
          spacingAfter: 20,
          isRtl,
        }),
        makeStyledParagraph(value, {
          bold: true,
          size: 19,
          color: c.textDark,
          spacingBefore: 0,
          spacingAfter: 0,
          isRtl,
        }),
      ],
    });

  const metadataTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    visuallyRightToLeft: isRtl,
    rows: [
      new TableRow({
        children: [
          makeMetaCell(metaPairs[0][0], metaPairs[0][1], 28),
          makeMetaCell(metaPairs[1][0], metaPairs[1][1], 28),
          makeMetaCell(metaPairs[2][0], metaPairs[2][1], 22),
          makeMetaCell(metaPairs[3][0], metaPairs[3][1], 22),
        ],
      }),
      new TableRow({
        children: [
          new TableCell({
            columnSpan: 2,
            width: { size: 56, type: WidthType.PERCENTAGE },
            shading: { fill: c.metaSubFill, type: ShadingType.CLEAR, color: 'auto' },
            borders: makeBorders(c.metaBorder, 6),
            margins: makeCellMargins(70, 100),
            children: [
              makeStyledParagraph(metaPairs[5][0], {
                bold: true,
                size: 17,
                color: c.accent,
                spacingBefore: 0,
                spacingAfter: 20,
                isRtl,
              }),
              makeStyledParagraph(metaPairs[5][1], {
                size: 19,
                color: c.textDark,
                spacingBefore: 0,
                spacingAfter: 0,
                isRtl,
              }),
            ],
          }),
          new TableCell({
            columnSpan: 2,
            width: { size: 44, type: WidthType.PERCENTAGE },
            shading: { fill: c.metaSubFill, type: ShadingType.CLEAR, color: 'auto' },
            borders: makeBorders(c.metaBorder, 6),
            margins: makeCellMargins(70, 100),
            children: [
              makeStyledParagraph(metaPairs[4][0], {
                bold: true,
                size: 17,
                color: c.accent,
                spacingBefore: 0,
                spacingAfter: 20,
                isRtl,
              }),
              makeStyledParagraph(metaPairs[4][1], {
                bold: true,
                size: 19,
                color: c.textDark,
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

  // 3. Optional Warm-up & Hook Block
  const warmUpNodes: (Paragraph | Table)[] = [];
  if (project.lessonPlan?.warmUp?.hook) {
    warmUpNodes.push(
      buildSectionHeading(
        isRtl
          ? `التمهيد والتهيئة الحافزة (${project.lessonPlan.warmUp.minutes || 5} دقائق)`
          : `Warm-Up & Motivation (${project.lessonPlan.warmUp.minutes || 5} min)`,
        c.primary,
        c.secondary,
        isRtl
      )
    );
    warmUpNodes.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        layout: TableLayoutType.FIXED,
        visuallyRightToLeft: isRtl,
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 100, type: WidthType.PERCENTAGE },
                shading: { fill: c.rowAltFill, type: ShadingType.CLEAR, color: 'auto' },
                borders: makeBorders(c.cardBorder, 6),
                margins: makeCellMargins(90, 130),
                children: [
                  makeStyledParagraph(project.lessonPlan.warmUp.hook, {
                    size: 20,
                    color: c.textDark,
                    isRtl,
                  }),
                  ...(project.lessonPlan.warmUp.teacherPrompt
                    ? [
                        makeStyledParagraph(
                          `${isRtl ? 'توجيه المعلم: ' : 'Teacher Prompt: '}${project.lessonPlan.warmUp.teacherPrompt}`,
                          {
                            bold: true,
                            size: 18,
                            color: c.textMuted,
                            spacingBefore: 50,
                            isRtl,
                          }
                        ),
                      ]
                    : []),
                ],
              }),
            ],
          }),
        ],
      })
    );
  }

  // 4. Main Official 7-Column Preparation Table
  const colSpecs = [
    {
      label: isRtl ? 'أهداف الدرس' : 'Objectives',
      widthPct: 16,
    },
    {
      label: isRtl ? 'الطريقة' : 'Method',
      widthPct: 11,
    },
    {
      label: isRtl ? 'الخطوات والأنشطة' : 'Steps & Activities',
      widthPct: 24,
    },
    {
      label: isRtl ? 'الأمثلة والقصص والاستشهادات' : 'Examples & Citations',
      widthPct: 16,
    },
    {
      label: isRtl ? 'الوسائل والمستندات' : 'Aids & Media',
      widthPct: 12,
    },
    {
      label: isRtl ? 'الوقت' : 'Time',
      widthPct: 7,
    },
    {
      label: isRtl ? 'التقويم' : 'Assessment',
      widthPct: 14,
    },
  ];

  const headerRow = new TableRow({
    tableHeader: true,
    children: colSpecs.map(
      (col) =>
        new TableCell({
          width: { size: col.widthPct, type: WidthType.PERCENTAGE },
          shading: { fill: c.tableHeaderFill, type: ShadingType.CLEAR, color: 'auto' },
          borders: makeBorders(c.tableHeaderBorder, 8),
          margins: makeCellMargins(100, 85),
          verticalAlign: VerticalAlign.CENTER,
          children: [
            makeStyledParagraph(col.label, {
              bold: true,
              size: 19,
              color: 'FFFFFF',
              align: AlignmentType.CENTER,
              spacingBefore: 10,
              spacingAfter: 10,
              isRtl,
            }),
          ],
        })
    ),
  });

  const dataRows = prep.rows.map((row, idx) => {
    const fill = idx % 2 === 1 ? c.rowAltFill : 'FFFFFF';
    const objectiveText = row.bloomLevel
      ? `${row.objective}\n[${isRtl ? 'مستوى بلوم:' : 'Bloom:'} ${row.bloomLevel}]`
      : row.objective;
    const aidsText = row.pageRef
      ? `${row.aidsAndDocuments}\n(${row.pageRef})`
      : row.aidsAndDocuments;
    const minutesText = `${row.minutes} ${isRtl ? 'د' : 'm'}`;

    const values = [
      objectiveText,
      row.method,
      row.stepsAndActivities,
      row.examplesAndCitations,
      aidsText,
      minutesText,
      row.assessment,
    ];

    return new TableRow({
      cantSplit: true,
      children: values.map((val, colIdx) => {
        const isMinutesCol = colIdx === 5;
        return new TableCell({
          width: { size: colSpecs[colIdx].widthPct, type: WidthType.PERCENTAGE },
          shading: { fill, type: ShadingType.CLEAR, color: 'auto' },
          borders: makeBorders(c.tableBorder, 6),
          margins: makeCellMargins(85, 85),
          verticalAlign: VerticalAlign.TOP,
          children: [
            makeStyledParagraph(val || '—', {
              bold: colIdx === 0 || isMinutesCol,
              size: 18,
              color: isMinutesCol ? c.primary : c.textDark,
              align: isMinutesCol
                ? AlignmentType.CENTER
                : isRtl
                ? AlignmentType.RIGHT
                : AlignmentType.LEFT,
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
        width: { size: 79, type: WidthType.PERCENTAGE },
        shading: { fill: c.totalFill, type: ShadingType.CLEAR, color: 'auto' },
        borders: makeBorders(c.totalBorder, 8),
        margins: makeCellMargins(80, 110),
        verticalAlign: VerticalAlign.CENTER,
        children: [
          makeStyledParagraph(
            isRtl
              ? `إجمالي الزمن الموزّع على خطوات التحضير (الزمن المعتمد للحصة: ${prep.durationMinutes} دقيقة)`
              : `Total Allocated Lesson Time (Approved Duration: ${prep.durationMinutes} min)`,
            {
              bold: true,
              size: 19,
              color: c.primary,
              isRtl,
            }
          ),
        ],
      }),
      new TableCell({
        width: { size: 7, type: WidthType.PERCENTAGE },
        shading: { fill: c.totalFill, type: ShadingType.CLEAR, color: 'auto' },
        borders: makeBorders(c.totalBorder, 8),
        margins: makeCellMargins(80, 70),
        verticalAlign: VerticalAlign.CENTER,
        children: [
          makeStyledParagraph(`${totalMinutes} ${isRtl ? 'د' : 'm'}`, {
            bold: true,
            size: 20,
            color: c.primary,
            align: AlignmentType.CENTER,
            isRtl,
          }),
        ],
      }),
      new TableCell({
        width: { size: 14, type: WidthType.PERCENTAGE },
        shading: { fill: c.totalFill, type: ShadingType.CLEAR, color: 'auto' },
        borders: makeBorders(c.totalBorder, 8),
        margins: makeCellMargins(80, 90),
        verticalAlign: VerticalAlign.CENTER,
        children: [
          makeStyledParagraph(
            totalMinutes === prep.durationMinutes
              ? isRtl
                ? 'توزيع زمني مطابق ✓'
                : 'Balanced Timing ✓'
              : isRtl
              ? `فارق ${Math.abs(totalMinutes - prep.durationMinutes)} د`
              : `Delta ${Math.abs(totalMinutes - prep.durationMinutes)}m`,
            {
              bold: true,
              size: 17,
              color: totalMinutes === prep.durationMinutes ? '15803D' : 'B45309',
              align: AlignmentType.CENTER,
              isRtl,
            }
          ),
        ],
      }),
    ],
  });

  const prepMatrixTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    visuallyRightToLeft: isRtl,
    rows: [headerRow, ...dataRows, totalRow],
  });

  // 5. Closing Cards: Homework Activities & Teacher Notes
  const homeworkItems =
    prep.homeworkActivities.length > 0
      ? prep.homeworkActivities
      : project.lessonPlan?.homework?.task
      ? [project.lessonPlan.homework.task]
      : [isRtl ? 'مراجعة مفاهيم الدرس وحل أنشطة الكتاب المدرسي.' : 'Review lesson concepts and complete textbook exercises.'];

  const notesItems =
    prep.teacherNotes.length > 0
      ? prep.teacherNotes
      : project.lessonPlan?.strategies?.length
      ? [
          `${isRtl ? 'الاستراتيجيات المعتمدة: ' : 'Strategies: '}${project.lessonPlan.strategies.join(' · ')}`,
        ]
      : [isRtl ? 'مراعاة الفروق الفردية وتشجيع المشاركة الصفية.' : 'Support differentiated learning and active classroom participation.'];

  const closingTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    visuallyRightToLeft: isRtl,
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            shading: { fill: c.cardHeaderFill, type: ShadingType.CLEAR, color: 'auto' },
            borders: makeBorders(c.cardBorder, 6),
            margins: makeCellMargins(80, 110),
            children: [
              makeStyledParagraph(isRtl ? 'الأنشطة البيتية والتكليفات' : 'Homework & Extension', {
                bold: true,
                size: 20,
                color: c.cardHeaderText,
                isRtl,
              }),
            ],
          }),
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            shading: { fill: c.cardHeaderFill, type: ShadingType.CLEAR, color: 'auto' },
            borders: makeBorders(c.cardBorder, 6),
            margins: makeCellMargins(80, 110),
            children: [
              makeStyledParagraph(isRtl ? 'ملاحظات وتأملات المعلم' : 'Teacher Notes & Reflections', {
                bold: true,
                size: 20,
                color: c.cardHeaderText,
                isRtl,
              }),
            ],
          }),
        ],
      }),
      new TableRow({
        children: [
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            shading: { fill: 'FFFFFF', type: ShadingType.CLEAR, color: 'auto' },
            borders: makeBorders(c.cardBorder, 6),
            margins: makeCellMargins(90, 110),
            children: homeworkItems.map((item, idx) =>
              makeStyledParagraph(`${idx + 1}. ${item}`, { size: 18, color: c.textDark, isRtl })
            ),
          }),
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            shading: { fill: 'FFFFFF', type: ShadingType.CLEAR, color: 'auto' },
            borders: makeBorders(c.cardBorder, 6),
            margins: makeCellMargins(90, 110),
            children: notesItems.map((item, idx) =>
              makeStyledParagraph(`${idx + 1}. ${item}`, { size: 18, color: c.textDark, isRtl })
            ),
          }),
        ],
      }),
    ],
  });

  // 6. Official Teacher & Supervisor Signature Strip
  const signatureTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    visuallyRightToLeft: isRtl,
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            shading: { fill: c.metaFill, type: ShadingType.CLEAR, color: 'auto' },
            borders: makeBorders(c.metaBorder, 6),
            margins: makeCellMargins(80, 120),
            children: [
              makeStyledParagraph(isRtl ? 'إعداد المعلم / المعلمة' : 'Prepared by Teacher', {
                bold: true,
                size: 18,
                color: c.accent,
                align: AlignmentType.CENTER,
                spacingBefore: 0,
                spacingAfter: 30,
                isRtl,
              }),
              makeStyledParagraph(cleanTeacher || '................................', {
                bold: true,
                size: 20,
                color: c.primary,
                align: AlignmentType.CENTER,
                spacingBefore: 0,
                spacingAfter: 0,
                isRtl,
              }),
            ],
          }),
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            shading: { fill: c.metaFill, type: ShadingType.CLEAR, color: 'auto' },
            borders: makeBorders(c.metaBorder, 6),
            margins: makeCellMargins(80, 120),
            children: [
              makeStyledParagraph(isRtl ? 'اعتماد مدير المدرسة / المشرف التربوي' : 'School Principal / Supervisor', {
                bold: true,
                size: 18,
                color: c.accent,
                align: AlignmentType.CENTER,
                spacingBefore: 0,
                spacingAfter: 30,
                isRtl,
              }),
              makeStyledParagraph('................................', {
                size: 19,
                color: c.textMuted,
                align: AlignmentType.CENTER,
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

  const doc = new Document({
    creator: cleanTeacher || 'Smart Teacher AI',
    title: cleanTitle,
    subject: prep.subject || project.subject,
    description: isRtl
      ? 'خطة تحضير درس معتمدة بصيغة Microsoft Word'
      : 'Formatted Microsoft Word Lesson Preparation Plan',
    sections: [
      {
        properties: {
          page: {
            size: {
              orientation: PageOrientation.LANDSCAPE,
              width: 16838, // A4 Landscape width in twips (297mm)
              height: 11906, // A4 Landscape height in twips (210mm)
            },
            margin: {
              top: 680,
              bottom: 680,
              left: 720,
              right: 720,
            },
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                bidirectional: isRtl,
                alignment: isRtl ? AlignmentType.LEFT : AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: [cleanTitle, prep.subject || project.subject, cleanTeacher ? `${isRtl ? 'المعلم:' : 'Teacher:'} ${cleanTeacher}` : '']
                      .filter(Boolean)
                      .join('  ·  '),
                    size: 16,
                    color: '64748B',
                    font: DOC_FONT,
                    rightToLeft: isRtl,
                  }),
                ],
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
                children: [
                  new TextRun({
                    text: isRtl ? 'صفحة ' : 'Page ',
                    size: 16,
                    color: '64748B',
                    font: DOC_FONT,
                    rightToLeft: isRtl,
                  }),
                  new TextRun({
                    children: [PageNumber.CURRENT],
                    size: 16,
                    color: '334155',
                    font: DOC_FONT,
                    bold: true,
                  }),
                  new TextRun({
                    text: isRtl ? ' من ' : ' of ',
                    size: 16,
                    color: '64748B',
                    font: DOC_FONT,
                    rightToLeft: isRtl,
                  }),
                  new TextRun({
                    children: [PageNumber.TOTAL_PAGES],
                    size: 16,
                    color: '334155',
                    font: DOC_FONT,
                    bold: true,
                  }),
                ],
              }),
            ],
          }),
        },
        children: [
          bannerTable,
          new Paragraph({ spacing: { before: 100, after: 40 }, children: [] }),
          metadataTable,
          ...warmUpNodes,
          buildSectionHeading(
            isRtl ? 'جدول خطة التحضير المعتمدة' : 'Official Lesson Preparation Matrix',
            c.primary,
            c.secondary,
            isRtl
          ),
          prepMatrixTable,
          new Paragraph({ spacing: { before: 140, after: 40 }, children: [] }),
          closingTable,
          new Paragraph({ spacing: { before: 120, after: 40 }, children: [] }),
          signatureTable,
        ],
      },
    ],
  });

  return Packer.toBlob(doc);
}

/**
 * Generates and immediately downloads a formatted Microsoft Word (.docx) lesson plan
 * directly in the user's browser using `docx`.
 */
export async function exportLessonPlanDocxDirect(
  project: LessonProject,
  options?: DirectLessonDocxOptions
): Promise<string> {
  const blob = await buildLessonPlanDocxBlobDirect(project, options);
  const cleanTitleForFile = stripAdaptedTitleSuffix(project.lessonPlan?.officialPrepForm?.lessonTitle || project.title) || 'Lesson_Plan';
  const safeBase = cleanTitleForFile
    .replace(/[^\w\u0600-\u06FF-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  const fileName =
    project.language === 'en'
      ? `${safeBase || 'Lesson_Plan'}_Lesson_Plan.docx`
      : `${safeBase || 'خطة_الدرس'}_تحضير_الدرس.docx`;

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  return fileName;
}
