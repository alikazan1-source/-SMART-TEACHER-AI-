import JSZip from 'jszip';
import { CURRICULUM_STAGES, inferStageId, SEMESTERS_LIST } from '../data/curriculumTaxonomy';
import { sanitizeExportFilename, triggerBlobDownload } from './pdfPrintCore';
import type { AppLanguage, LessonProject, ProjectStatus, TeacherProfile } from '../types/lesson';

export interface ExportLessonsExcelOptions {
  projects: LessonProject[];
  teacher?: Partial<TeacherProfile> | null;
  lang: AppLanguage;
  filterLabel?: string;
  exportedAt?: Date;
}

export interface ExportLessonsExcelResult {
  fileName: string;
  rowCount: number;
  gradeGroupsCount: number;
}

const EXCEL_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * Strips illegal XML 1.0 control characters and escapes XML entities.
 */
function escapeXml(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Neutralizes spreadsheet formula injection (CSV/Excel DDE & formula cells)
 * by prefixing untrusted text values starting with =, +, -, @, tab, or CR.
 */
export function sanitizeExcelText(raw: unknown): string {
  const str = String(raw ?? '').replace(/\r\n/g, '\n').trim();
  if (!str) return '';
  if (/^[\s]*[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Converts a 1-based column number (1 = A, 27 = AA) into an Excel column letter.
 */
function colIndexToLetter(colIndex: number): string {
  let n = colIndex;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

function cellRef(colIndex: number, rowIndex: number): string {
  return `${colIndexToLetter(colIndex)}${rowIndex}`;
}

function xmlStringCell(ref: string, value: unknown, styleId: number): string {
  const safe = escapeXml(sanitizeExcelText(value));
  return `<c r="${ref}" s="${styleId}" t="inlineStr"><is><t xml:space="preserve">${safe}</t></is></c>`;
}

function xmlNumberCell(ref: string, value: number, styleId: number): string {
  const finite = Number.isFinite(value) ? value : 0;
  return `<c r="${ref}" s="${styleId}" t="n"><v>${finite}</v></c>`;
}

function xmlFormulaCell(
  ref: string,
  formula: string,
  cachedValue: number,
  styleId: number
): string {
  const finite = Number.isFinite(cachedValue) ? cachedValue : 0;
  return `<c r="${ref}" s="${styleId}"><f>${escapeXml(formula)}</f><v>${finite}</v></c>`;
}

function xmlBlankCell(ref: string, styleId: number): string {
  return `<c r="${ref}" s="${styleId}"/>`;
}

function formatDateValue(value: unknown, lang: AppLanguage): string {
  if (!value) return '—';
  let date: Date | null = null;
  if (value instanceof Date) {
    date = value;
  } else if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  } else if (typeof value === 'object' && value !== null) {
    if ('toDate' in value && typeof (value as { toDate?: unknown }).toDate === 'function') {
      try {
        date = (value as { toDate: () => Date }).toDate();
      } catch {
        date = null;
      }
    } else if ('seconds' in value && typeof (value as { seconds?: unknown }).seconds === 'number') {
      date = new Date((value as { seconds: number }).seconds * 1000);
    }
  }
  if (!date || Number.isNaN(date.getTime())) return '—';
  try {
    return date.toLocaleDateString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-US', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function resolveStageLabel(project: LessonProject, lang: AppLanguage): string {
  const stageId = inferStageId(project.stage, project.grade);
  const found = CURRICULUM_STAGES.find((s) => s.id === stageId);
  if (found) {
    return lang === 'ar' ? found.labelAr : found.labelEn;
  }
  const raw = (project.stage || '').trim();
  if (raw) return raw;
  return lang === 'ar' ? 'غير محددة' : 'Unspecified';
}

function resolveSemesterLabel(rawSemester: string | undefined, lang: AppLanguage): string {
  const raw = (rawSemester || '').trim();
  if (!raw) return lang === 'ar' ? 'غير محدد' : 'Unspecified';
  const lower = raw.toLowerCase();
  if (lower === 'first' || lower.includes('الأول') || lower.includes('الاول') || lower.includes('1')) {
    return lang === 'ar' ? SEMESTERS_LIST[0].labelAr : SEMESTERS_LIST[0].labelEn;
  }
  if (lower === 'second' || lower.includes('الثاني') || lower.includes('2')) {
    return lang === 'ar' ? SEMESTERS_LIST[1].labelAr : SEMESTERS_LIST[1].labelEn;
  }
  if (lower === 'third' || lower.includes('الثالث') || lower.includes('3')) {
    return lang === 'ar' ? SEMESTERS_LIST[2].labelAr : SEMESTERS_LIST[2].labelEn;
  }
  return raw;
}

function resolveStatusLabel(status: ProjectStatus | undefined, lang: AppLanguage): string {
  switch (status) {
    case 'ready':
      return lang === 'ar' ? 'مكتمل وجاهز' : 'Ready';
    case 'analyzing':
      return lang === 'ar' ? 'قيد التحضير' : 'In Progress';
    case 'archived':
      return lang === 'ar' ? 'مؤرشف' : 'Archived';
    case 'draft':
    default:
      return lang === 'ar' ? 'مسودة' : 'Draft';
  }
}

function resolveStatusStyleId(status: ProjectStatus | undefined): number {
  switch (status) {
    case 'ready':
      return 14;
    case 'analyzing':
      return 15;
    case 'archived':
    case 'draft':
    default:
      return 16;
  }
}

function extractSlidesCount(project: LessonProject): number {
  if (Array.isArray(project.presentation?.slides)) {
    return project.presentation.slides.length;
  }
  if (typeof project.indexSummary?.slidesCount === 'number') {
    return project.indexSummary.slidesCount;
  }
  return 0;
}

function extractQuestionsCount(project: LessonProject): number {
  if (Array.isArray(project.questionBank)) {
    return project.questionBank.length;
  }
  if (typeof project.indexSummary?.questionsCount === 'number') {
    return project.indexSummary.questionsCount;
  }
  return 0;
}

function extractDeliverablesSummary(project: LessonProject, lang: AppLanguage): string {
  const items: string[] = [];
  const hasPlan = Boolean(project.lessonPlan || project.indexSummary?.hasLessonPlan);
  const hasSlides = extractSlidesCount(project) > 0;
  const hasInteractive = Boolean(project.interactiveLesson || project.indexSummary?.hasInteractive);
  const hasCompetition = Boolean(
    project.electronicCompetition || project.indexSummary?.hasCompetition
  );
  const hasGame = Boolean(project.educationalGame || project.indexSummary?.hasGame);
  const hasReel = Boolean(project.educationalReel || project.indexSummary?.hasReel);
  const hasQuestions = extractQuestionsCount(project) > 0;

  if (hasPlan) items.push(lang === 'ar' ? 'خطة درس' : 'Lesson Plan');
  if (hasSlides) items.push(lang === 'ar' ? 'عرض تقديمي' : 'Presentation');
  if (hasInteractive) items.push(lang === 'ar' ? 'درس تفاعلي' : 'Interactive');
  if (hasCompetition) items.push(lang === 'ar' ? 'مسابقة إلكترونية' : 'Competition');
  if (hasGame) items.push(lang === 'ar' ? 'لعبة تعليمية' : 'Game');
  if (hasReel) items.push(lang === 'ar' ? 'ريلز تعليمي' : 'Reel');
  if (hasQuestions) items.push(lang === 'ar' ? 'بنك أسئلة' : 'Question Bank');

  if (items.length === 0) {
    return lang === 'ar' ? 'تحضير أولي' : 'Initial Prep';
  }
  return items.join(lang === 'ar' ? '، ' : ', ');
}

function extractObjectivesOrSummary(project: LessonProject): string {
  const summaryText =
    project.analysis?.executiveSummary?.overview ||
    project.indexSummary?.summaryOverview ||
    project.analysis?.summary ||
    '';

  const objectives = project.lessonPlan?.objectives?.map((o) => o.text).filter(Boolean) || [];
  if (objectives.length > 0) {
    const joined = objectives.slice(0, 3).map((t, i) => `${i + 1}. ${t}`).join('\n');
    return joined.slice(0, 420);
  }

  const suggested = project.analysis?.suggestedObjectives?.filter(Boolean) || [];
  if (suggested.length > 0) {
    return suggested.slice(0, 3).map((t, i) => `${i + 1}. ${t}`).join('\n').slice(0, 420);
  }

  return summaryText.trim().slice(0, 420) || '—';
}

function formatScheduledSession(project: LessonProject): string {
  const sched = project.scheduledSession;
  if (!sched?.date) return '—';
  const parts = [sched.date];
  if (sched.time) parts.push(sched.time);
  if (sched.className) parts.push(`(${sched.className})`);
  return parts.join(' ');
}

function estimateRowHeight(texts: string[], minHeight = 26, maxHeight = 96): number {
  let maxLines = 1;
  for (const text of texts) {
    if (!text) continue;
    const explicitLines = text.split('\n');
    let count = 0;
    for (const line of explicitLines) {
      count += Math.max(1, Math.ceil(line.length / 36));
    }
    if (count > maxLines) maxLines = count;
  }
  return Math.min(maxHeight, Math.max(minHeight, maxLines * 16 + 10));
}

function buildStylesXml(lang: AppLanguage): string {
  const textAlign = lang === 'ar' ? 'right' : 'left';
  const readingOrder = lang === 'ar' ? '2' : '1';
  const fontName = lang === 'ar' ? 'Tahoma' : 'Calibri';

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="10">
    <font><sz val="11"/><color rgb="FF1E293B"/><name val="${fontName}"/></font>
    <font><b/><sz val="15"/><color rgb="FFFFFFFF"/><name val="${fontName}"/></font>
    <font><b/><sz val="10.5"/><color rgb="FF0B1F3A"/><name val="${fontName}"/></font>
    <font><sz val="10.5"/><color rgb="FF334155"/><name val="${fontName}"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="${fontName}"/></font>
    <font><b/><sz val="11"/><color rgb="FF0B1F3A"/><name val="${fontName}"/></font>
    <font><b/><sz val="10.5"/><color rgb="FF14532D"/><name val="${fontName}"/></font>
    <font><b/><sz val="10.5"/><color rgb="FF92400E"/><name val="${fontName}"/></font>
    <font><b/><sz val="10.5"/><color rgb="FF475569"/><name val="${fontName}"/></font>
    <font><i/><sz val="10"/><color rgb="FFE5C67E"/><name val="${fontName}"/></font>
  </fonts>
  <fills count="11">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF0B1F3A"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFAF5E8"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF1E4C3"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFFFFF"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF8FAFC"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFDCFCE7"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEF3C7"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF132E52"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="4">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
      <diagonal/>
    </border>
    <border>
      <left style="thin"><color rgb="FFC6A253"/></left>
      <right style="thin"><color rgb="FFC6A253"/></right>
      <top style="thin"><color rgb="FFC6A253"/></top>
      <bottom style="thin"><color rgb="FFC6A253"/></bottom>
      <diagonal/>
    </border>
    <border>
      <left style="thin"><color rgb="FF1E3A5F"/></left>
      <right style="thin"><color rgb="FF1E3A5F"/></right>
      <top style="thin"><color rgb="FF1E3A5F"/></top>
      <bottom style="medium"><color rgb="FFC6A253"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="20">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center" wrapText="1" readingOrder="${readingOrder}"/>
    </xf>
    <xf numFmtId="0" fontId="9" fillId="10" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center" wrapText="1" readingOrder="${readingOrder}"/>
    </xf>
    <xf numFmtId="0" fontId="2" fillId="4" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="${textAlign}" vertical="center" wrapText="1" readingOrder="${readingOrder}"/>
    </xf>
    <xf numFmtId="0" fontId="3" fillId="3" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="${textAlign}" vertical="center" wrapText="1" readingOrder="${readingOrder}"/>
    </xf>
    <xf numFmtId="0" fontId="4" fillId="2" borderId="3" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center" wrapText="1" readingOrder="${readingOrder}"/>
    </xf>
    <xf numFmtId="0" fontId="0" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="${textAlign}" vertical="center" wrapText="1" readingOrder="${readingOrder}"/>
    </xf>
    <xf numFmtId="0" fontId="0" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="${textAlign}" vertical="center" wrapText="1" readingOrder="${readingOrder}"/>
    </xf>
    <xf numFmtId="0" fontId="5" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="${textAlign}" vertical="center" wrapText="1" readingOrder="${readingOrder}"/>
    </xf>
    <xf numFmtId="0" fontId="5" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="${textAlign}" vertical="center" wrapText="1" readingOrder="${readingOrder}"/>
    </xf>
    <xf numFmtId="3" fontId="0" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="3" fontId="0" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="0" fontId="0" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center" wrapText="1" readingOrder="${readingOrder}"/>
    </xf>
    <xf numFmtId="0" fontId="0" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center" wrapText="1" readingOrder="${readingOrder}"/>
    </xf>
    <xf numFmtId="0" fontId="6" fillId="7" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center" wrapText="1" readingOrder="${readingOrder}"/>
    </xf>
    <xf numFmtId="0" fontId="7" fillId="8" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center" wrapText="1" readingOrder="${readingOrder}"/>
    </xf>
    <xf numFmtId="0" fontId="8" fillId="9" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center" wrapText="1" readingOrder="${readingOrder}"/>
    </xf>
    <xf numFmtId="0" fontId="5" fillId="4" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="${textAlign}" vertical="center" wrapText="1" readingOrder="${readingOrder}"/>
    </xf>
    <xf numFmtId="3" fontId="5" fillId="4" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="0" fontId="5" fillId="4" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
  </cellXfs>
  <cellStyles count="1">
    <cellStyle name="Normal" xfId="0" builtinId="0"/>
  </cellStyles>
</styleSheet>`;
}

interface GradeSummaryRow {
  stageOrder: number;
  stageLabel: string;
  gradeLabel: string;
  lessonsCount: number;
  readyCount: number;
  totalMinutes: number;
  totalSlides: number;
  totalQuestions: number;
}

function buildGradeSummaries(projects: LessonProject[], lang: AppLanguage): GradeSummaryRow[] {
  const stageOrderMap: Record<string, number> = {
    primary: 1,
    middle: 2,
    high: 3,
    hawza: 4,
    other: 5,
  };
  const map = new Map<string, GradeSummaryRow>();

  for (const project of projects) {
    const stageId = inferStageId(project.stage, project.grade);
    const stageLabel = resolveStageLabel(project, lang);
    const gradeLabel =
      (project.grade || '').trim() || (lang === 'ar' ? 'صف غير محدد' : 'Unspecified Grade');
    const key = `${stageId}::${gradeLabel}`;
    const existing = map.get(key) || {
      stageOrder: stageOrderMap[stageId] ?? 5,
      stageLabel,
      gradeLabel,
      lessonsCount: 0,
      readyCount: 0,
      totalMinutes: 0,
      totalSlides: 0,
      totalQuestions: 0,
    };
    existing.lessonsCount += 1;
    if (project.status === 'ready') existing.readyCount += 1;
    existing.totalMinutes += Number(project.durationMinutes) || 0;
    existing.totalSlides += extractSlidesCount(project);
    existing.totalQuestions += extractQuestionsCount(project);
    map.set(key, existing);
  }

  return Array.from(map.values()).sort((a, b) => {
    if (a.stageOrder !== b.stageOrder) return a.stageOrder - b.stageOrder;
    return a.gradeLabel.localeCompare(b.gradeLabel, lang === 'ar' ? 'ar' : 'en');
  });
}

function buildMergedRowCells(
  rowIndex: number,
  segments: { startCol: number; endCol: number; text?: unknown; num?: number; styleId: number }[]
): { cellsXml: string; merges: string[] } {
  const cells: string[] = [];
  const merges: string[] = [];

  for (const seg of segments) {
    for (let col = seg.startCol; col <= seg.endCol; col++) {
      const ref = cellRef(col, rowIndex);
      if (col === seg.startCol) {
        if (typeof seg.num === 'number') {
          cells.push(xmlNumberCell(ref, seg.num, seg.styleId));
        } else {
          cells.push(xmlStringCell(ref, seg.text ?? '', seg.styleId));
        }
      } else {
        cells.push(xmlBlankCell(ref, seg.styleId));
      }
    }
    if (seg.endCol > seg.startCol) {
      merges.push(`${cellRef(seg.startCol, rowIndex)}:${cellRef(seg.endCol, rowIndex)}`);
    }
  }

  return { cellsXml: cells.join(''), merges };
}

function buildLessonsSheetXml(
  projects: LessonProject[],
  teacher: Partial<TeacherProfile> | null | undefined,
  lang: AppLanguage,
  filterLabel: string | undefined,
  exportedAt: Date
): string {
  const isAr = lang === 'ar';
  const totalCols = 17;
  const colWidths = [
    6,  // A: #
    34, // B: Lesson Title
    18, // C: Subject
    20, // D: Stage
    18, // E: Grade
    20, // F: Semester
    14, // G: Duration
    15, // H: Status
    22, // I: Teacher Name
    24, // J: School
    22, // K: Specialty / File No
    20, // L: Scheduled Session
    12, // M: Slides
    12, // N: Questions
    30, // O: Ready Deliverables
    44, // P: Objectives / Summary
    16, // Q: Last Updated
  ];

  const teacherName =
    (teacher?.displayName || '').trim() || (isAr ? 'المعلّم' : 'Teacher');
  const schoolName =
    (teacher?.schoolName || '').trim() || (isAr ? 'غير محدد' : 'Not specified');
  const specialty =
    (teacher?.specialty || '').trim() || (isAr ? 'التربية والتعليم' : 'Education');
  const fileNumber = (teacher?.fileNumber || '').trim() || '—';
  const teacherEmail = (teacher?.email || '').trim() || '—';
  const teacherSpecialtyAndFile =
    fileNumber !== '—' ? `${specialty} (${fileNumber})` : specialty;

  const formattedExportDate = formatDateValue(exportedAt, lang);
  const distinctGrades = Array.from(
    new Set(
      projects
        .map((p) => (p.grade || '').trim())
        .filter(Boolean)
    )
  );
  const gradesSummaryText =
    distinctGrades.length > 0
      ? distinctGrades.slice(0, 6).join(isAr ? '، ' : ', ') +
        (distinctGrades.length > 6 ? ` (+${distinctGrades.length - 6})` : '')
      : isAr
      ? 'غير مصنّفة بصف'
      : 'Unassigned';

  const scopeLabel =
    (filterLabel || '').trim() ||
    (isAr ? 'قائمة الدروس الحالية بالكامل' : 'Entire Current Lessons List');

  const merges: string[] = [];
  const rows: string[] = [];

  // Row 1: Main Title Banner
  {
    const title = isAr
      ? 'سجل وقائمة الدروس التعليمية المنسّقة — تفاصيل المعلم والصف'
      : 'Formatted Educational Lessons List — Teacher & Grade Details';
    const { cellsXml, merges: m } = buildMergedRowCells(1, [
      { startCol: 1, endCol: totalCols, text: title, styleId: 1 },
    ]);
    merges.push(...m);
    rows.push(`<row r="1" ht="34" customHeight="1">${cellsXml}</row>`);
  }

  // Row 2: Subtitle Banner
  {
    const subtitle = isAr
      ? `${schoolName}  •  المعلّم: ${teacherName}  •  تاريخ التصدير: ${formattedExportDate}  •  إجمالي الدروس: ${projects.length}`
      : `${schoolName}  •  Teacher: ${teacherName}  •  Exported: ${formattedExportDate}  •  Total Lessons: ${projects.length}`;
    const { cellsXml, merges: m } = buildMergedRowCells(2, [
      { startCol: 1, endCol: totalCols, text: subtitle, styleId: 2 },
    ]);
    merges.push(...m);
    rows.push(`<row r="2" ht="22" customHeight="1">${cellsXml}</row>`);
  }

  // Row 3: Teacher Details Row 1
  {
    const { cellsXml, merges: m } = buildMergedRowCells(3, [
      { startCol: 1, endCol: 2, text: isAr ? 'اسم المعلم' : 'Teacher Name', styleId: 3 },
      { startCol: 3, endCol: 6, text: teacherName, styleId: 4 },
      { startCol: 7, endCol: 8, text: isAr ? 'المدرسة / المؤسسة' : 'School / Institution', styleId: 3 },
      { startCol: 9, endCol: 12, text: schoolName, styleId: 4 },
      { startCol: 13, endCol: 14, text: isAr ? 'رقم الملف / الوظيفي' : 'File / Staff No.', styleId: 3 },
      { startCol: 15, endCol: 17, text: fileNumber, styleId: 4 },
    ]);
    merges.push(...m);
    rows.push(`<row r="3" ht="24" customHeight="1">${cellsXml}</row>`);
  }

  // Row 4: Teacher Details Row 2
  {
    const { cellsXml, merges: m } = buildMergedRowCells(4, [
      { startCol: 1, endCol: 2, text: isAr ? 'التخصص' : 'Specialty', styleId: 3 },
      { startCol: 3, endCol: 6, text: specialty, styleId: 4 },
      { startCol: 7, endCol: 8, text: isAr ? 'البريد الإلكتروني' : 'Email Address', styleId: 3 },
      { startCol: 9, endCol: 12, text: teacherEmail, styleId: 4 },
      { startCol: 13, endCol: 14, text: isAr ? 'تاريخ التصدير' : 'Export Date', styleId: 3 },
      { startCol: 15, endCol: 17, text: formattedExportDate, styleId: 4 },
    ]);
    merges.push(...m);
    rows.push(`<row r="4" ht="24" customHeight="1">${cellsXml}</row>`);
  }

  // Row 5: Scope & Grade Coverage Row
  {
    const { cellsXml, merges: m } = buildMergedRowCells(5, [
      { startCol: 1, endCol: 2, text: isAr ? 'عدد الدروس المصدّرة' : 'Exported Lessons', styleId: 3 },
      { startCol: 3, endCol: 6, num: projects.length, styleId: 4 },
      { startCol: 7, endCol: 8, text: isAr ? 'الصفوف المشمولة' : 'Grades Included', styleId: 3 },
      { startCol: 9, endCol: 12, text: gradesSummaryText, styleId: 4 },
      { startCol: 13, endCol: 14, text: isAr ? 'نطاق القائمة' : 'List Scope', styleId: 3 },
      { startCol: 15, endCol: 17, text: scopeLabel, styleId: 4 },
    ]);
    merges.push(...m);
    rows.push(`<row r="5" ht="24" customHeight="1">${cellsXml}</row>`);
  }

  // Row 6: Spacer
  rows.push(`<row r="6" ht="10" customHeight="1"/>`);

  // Row 7: Table Headers
  const headers = isAr
    ? [
        '#',
        'عنوان الدرس',
        'المادة',
        'المرحلة التعليمية',
        'الصف الدراسي',
        'الفصل الدراسي',
        'المدة (دقيقة)',
        'الحالة',
        'اسم المعلم',
        'المدرسة',
        'التخصص / الرقم الوظيفي',
        'موعد الحصة المجدول',
        'الشرائح',
        'الأسئلة',
        'المخرجات الجاهزة',
        'الأهداف / الملخص',
        'آخر تحديث',
      ]
    : [
        '#',
        'Lesson Title',
        'Subject',
        'Educational Stage',
        'Grade',
        'Semester',
        'Duration (min)',
        'Status',
        'Teacher Name',
        'School',
        'Specialty / File No.',
        'Scheduled Session',
        'Slides',
        'Questions',
        'Ready Deliverables',
        'Objectives / Summary',
        'Last Updated',
      ];

  const headerCells = headers
    .map((label, idx) => xmlStringCell(cellRef(idx + 1, 7), label, 5))
    .join('');
  rows.push(`<row r="7" ht="30" customHeight="1">${headerCells}</row>`);

  // Data Rows (starting at row 8)
  let totalMinutes = 0;
  let totalSlides = 0;
  let totalQuestions = 0;
  const firstDataRow = 8;

  projects.forEach((project, idx) => {
    const rowNum = firstDataRow + idx;
    const isOdd = idx % 2 === 1;
    const textStyle = isOdd ? 7 : 6;
    const titleStyle = isOdd ? 9 : 8;
    const numStyle = isOdd ? 11 : 10;
    const centerTextStyle = isOdd ? 13 : 12;
    const statusStyle = resolveStatusStyleId(project.status);

    const stageLabel = resolveStageLabel(project, lang);
    const gradeLabel = (project.grade || '').trim() || (isAr ? 'غير محدد' : 'Unspecified');
    const semesterLabel = resolveSemesterLabel(project.semester, lang);
    const duration = Number(project.durationMinutes) || 0;
    const slidesCount = extractSlidesCount(project);
    const questionsCount = extractQuestionsCount(project);
    const deliverables = extractDeliverablesSummary(project, lang);
    const objectivesSummary = extractObjectivesOrSummary(project);
    const scheduleLabel = formatScheduledSession(project);
    const updatedLabel = formatDateValue(project.updatedAt || project.createdAt, lang);
    const rowTeacherName = project.educationalReel?.customTeacherName?.trim() || teacherName;
    const rowSchoolName = project.educationalReel?.customSchoolName?.trim() || schoolName;

    totalMinutes += duration;
    totalSlides += slidesCount;
    totalQuestions += questionsCount;

    const cells = [
      xmlNumberCell(cellRef(1, rowNum), idx + 1, numStyle),
      xmlStringCell(cellRef(2, rowNum), project.title || (isAr ? 'درس بدون عنوان' : 'Untitled Lesson'), titleStyle),
      xmlStringCell(cellRef(3, rowNum), project.subject || '—', textStyle),
      xmlStringCell(cellRef(4, rowNum), stageLabel, centerTextStyle),
      xmlStringCell(cellRef(5, rowNum), gradeLabel, centerTextStyle),
      xmlStringCell(cellRef(6, rowNum), semesterLabel, centerTextStyle),
      xmlNumberCell(cellRef(7, rowNum), duration, numStyle),
      xmlStringCell(cellRef(8, rowNum), resolveStatusLabel(project.status, lang), statusStyle),
      xmlStringCell(cellRef(9, rowNum), rowTeacherName, textStyle),
      xmlStringCell(cellRef(10, rowNum), rowSchoolName, textStyle),
      xmlStringCell(cellRef(11, rowNum), teacherSpecialtyAndFile, textStyle),
      xmlStringCell(cellRef(12, rowNum), scheduleLabel, centerTextStyle),
      xmlNumberCell(cellRef(13, rowNum), slidesCount, numStyle),
      xmlNumberCell(cellRef(14, rowNum), questionsCount, numStyle),
      xmlStringCell(cellRef(15, rowNum), deliverables, textStyle),
      xmlStringCell(cellRef(16, rowNum), objectivesSummary, textStyle),
      xmlStringCell(cellRef(17, rowNum), updatedLabel, centerTextStyle),
    ];

    const rowHeight = estimateRowHeight([project.title, deliverables, objectivesSummary]);
    rows.push(`<row r="${rowNum}" ht="${rowHeight}" customHeight="1">${cells.join('')}</row>`);
  });

  // Totals Footer Row
  const lastDataRow = firstDataRow + Math.max(projects.length - 1, 0);
  const totalsRow = firstDataRow + projects.length;
  const hasData = projects.length > 0;

  const totalCells = [
    xmlStringCell(cellRef(1, totalsRow), isAr ? 'الإجمالي' : 'Total', 19),
    hasData
      ? xmlFormulaCell(
          cellRef(2, totalsRow),
          `COUNTA(B${firstDataRow}:B${lastDataRow})`,
          projects.length,
          18
        )
      : xmlNumberCell(cellRef(2, totalsRow), 0, 18),
    xmlStringCell(
      cellRef(3, totalsRow),
      isAr ? `${projects.length} درس` : `${projects.length} lessons`,
      17
    ),
    xmlBlankCell(cellRef(4, totalsRow), 19),
    xmlBlankCell(cellRef(5, totalsRow), 19),
    xmlBlankCell(cellRef(6, totalsRow), 19),
    hasData
      ? xmlFormulaCell(
          cellRef(7, totalsRow),
          `SUM(G${firstDataRow}:G${lastDataRow})`,
          totalMinutes,
          18
        )
      : xmlNumberCell(cellRef(7, totalsRow), 0, 18),
    xmlBlankCell(cellRef(8, totalsRow), 19),
    xmlBlankCell(cellRef(9, totalsRow), 19),
    xmlBlankCell(cellRef(10, totalsRow), 19),
    xmlBlankCell(cellRef(11, totalsRow), 19),
    xmlBlankCell(cellRef(12, totalsRow), 19),
    hasData
      ? xmlFormulaCell(
          cellRef(13, totalsRow),
          `SUM(M${firstDataRow}:M${lastDataRow})`,
          totalSlides,
          18
        )
      : xmlNumberCell(cellRef(13, totalsRow), 0, 18),
    hasData
      ? xmlFormulaCell(
          cellRef(14, totalsRow),
          `SUM(N${firstDataRow}:N${lastDataRow})`,
          totalQuestions,
          18
        )
      : xmlNumberCell(cellRef(14, totalsRow), 0, 18),
    xmlBlankCell(cellRef(15, totalsRow), 19),
    xmlBlankCell(cellRef(16, totalsRow), 19),
    xmlBlankCell(cellRef(17, totalsRow), 19),
  ];
  rows.push(`<row r="${totalsRow}" ht="28" customHeight="1">${totalCells.join('')}</row>`);

  const colsXml = colWidths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join('');

  const autoFilterXml = hasData
    ? `<autoFilter ref="A7:${colIndexToLetter(totalCols)}${lastDataRow}"/>`
    : '';

  const mergeCellsXml =
    merges.length > 0
      ? `<mergeCells count="${merges.length}">${merges
          .map((ref) => `<mergeCell ref="${ref}"/>`)
          .join('')}</mergeCells>`
      : '';

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheetViews>
    <sheetView tabSelected="1" rightToLeft="${isAr ? '1' : '0'}" workbookViewId="0">
      <pane ySplit="7" topLeftCell="A8" activePane="bottomLeft" state="frozen"/>
    </sheetView>
  </sheetViews>
  <sheetFormatPr defaultRowHeight="22"/>
  <cols>${colsXml}</cols>
  <sheetData>${rows.join('')}</sheetData>
  ${autoFilterXml}
  ${mergeCellsXml}
  <pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.25" footer="0.25"/>
  <pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;
}

function buildSummarySheetXml(
  gradeRows: GradeSummaryRow[],
  teacher: Partial<TeacherProfile> | null | undefined,
  lang: AppLanguage,
  exportedAt: Date
): string {
  const isAr = lang === 'ar';
  const totalCols = 8;
  const colWidths = [8, 24, 24, 16, 16, 18, 16, 16];
  const teacherName =
    (teacher?.displayName || '').trim() || (isAr ? 'المعلّم' : 'Teacher');
  const schoolName =
    (teacher?.schoolName || '').trim() || (isAr ? 'غير محدد' : 'Not specified');
  const formattedExportDate = formatDateValue(exportedAt, lang);

  const merges: string[] = [];
  const rows: string[] = [];

  // Row 1: Title
  {
    const title = isAr
      ? 'ملخص الدروس حسب المرحلة التعليمية والصف الدراسي'
      : 'Lessons Summary by Educational Stage & Grade';
    const { cellsXml, merges: m } = buildMergedRowCells(1, [
      { startCol: 1, endCol: totalCols, text: title, styleId: 1 },
    ]);
    merges.push(...m);
    rows.push(`<row r="1" ht="32" customHeight="1">${cellsXml}</row>`);
  }

  // Row 2: Subtitle
  {
    const subtitle = isAr
      ? `المعلّم: ${teacherName}  •  ${schoolName}  •  تاريخ التصدير: ${formattedExportDate}`
      : `Teacher: ${teacherName}  •  ${schoolName}  •  Exported: ${formattedExportDate}`;
    const { cellsXml, merges: m } = buildMergedRowCells(2, [
      { startCol: 1, endCol: totalCols, text: subtitle, styleId: 2 },
    ]);
    merges.push(...m);
    rows.push(`<row r="2" ht="22" customHeight="1">${cellsXml}</row>`);
  }

  // Row 3: Spacer
  rows.push(`<row r="3" ht="10" customHeight="1"/>`);

  // Row 4: Headers
  const headers = isAr
    ? [
        '#',
        'المرحلة التعليمية',
        'الصف الدراسي',
        'عدد الدروس',
        'الدروس المكتملة',
        'إجمالي الدقائق',
        'إجمالي الشرائح',
        'إجمالي الأسئلة',
      ]
    : [
        '#',
        'Educational Stage',
        'Grade',
        'Lessons Count',
        'Ready Lessons',
        'Total Minutes',
        'Total Slides',
        'Total Questions',
      ];

  rows.push(
    `<row r="4" ht="28" customHeight="1">${headers
      .map((h, i) => xmlStringCell(cellRef(i + 1, 4), h, 5))
      .join('')}</row>`
  );

  const firstDataRow = 5;
  let sumLessons = 0;
  let sumReady = 0;
  let sumMinutes = 0;
  let sumSlides = 0;
  let sumQuestions = 0;

  gradeRows.forEach((group, idx) => {
    const rowNum = firstDataRow + idx;
    const isOdd = idx % 2 === 1;
    const textStyle = isOdd ? 7 : 6;
    const boldStyle = isOdd ? 9 : 8;
    const numStyle = isOdd ? 11 : 10;

    sumLessons += group.lessonsCount;
    sumReady += group.readyCount;
    sumMinutes += group.totalMinutes;
    sumSlides += group.totalSlides;
    sumQuestions += group.totalQuestions;

    const cells = [
      xmlNumberCell(cellRef(1, rowNum), idx + 1, numStyle),
      xmlStringCell(cellRef(2, rowNum), group.stageLabel, textStyle),
      xmlStringCell(cellRef(3, rowNum), group.gradeLabel, boldStyle),
      xmlNumberCell(cellRef(4, rowNum), group.lessonsCount, numStyle),
      xmlNumberCell(cellRef(5, rowNum), group.readyCount, numStyle),
      xmlNumberCell(cellRef(6, rowNum), group.totalMinutes, numStyle),
      xmlNumberCell(cellRef(7, rowNum), group.totalSlides, numStyle),
      xmlNumberCell(cellRef(8, rowNum), group.totalQuestions, numStyle),
    ];
    rows.push(`<row r="${rowNum}" ht="26" customHeight="1">${cells.join('')}</row>`);
  });

  const lastDataRow = firstDataRow + Math.max(gradeRows.length - 1, 0);
  const totalsRow = firstDataRow + gradeRows.length;
  const hasData = gradeRows.length > 0;

  const totalCells = [
    xmlStringCell(cellRef(1, totalsRow), isAr ? 'الإجمالي' : 'Total', 19),
    xmlBlankCell(cellRef(2, totalsRow), 19),
    xmlStringCell(
      cellRef(3, totalsRow),
      isAr ? `${gradeRows.length} صفوف` : `${gradeRows.length} grades`,
      17
    ),
    hasData
      ? xmlFormulaCell(cellRef(4, totalsRow), `SUM(D${firstDataRow}:D${lastDataRow})`, sumLessons, 18)
      : xmlNumberCell(cellRef(4, totalsRow), 0, 18),
    hasData
      ? xmlFormulaCell(cellRef(5, totalsRow), `SUM(E${firstDataRow}:E${lastDataRow})`, sumReady, 18)
      : xmlNumberCell(cellRef(5, totalsRow), 0, 18),
    hasData
      ? xmlFormulaCell(cellRef(6, totalsRow), `SUM(F${firstDataRow}:F${lastDataRow})`, sumMinutes, 18)
      : xmlNumberCell(cellRef(6, totalsRow), 0, 18),
    hasData
      ? xmlFormulaCell(cellRef(7, totalsRow), `SUM(G${firstDataRow}:G${lastDataRow})`, sumSlides, 18)
      : xmlNumberCell(cellRef(7, totalsRow), 0, 18),
    hasData
      ? xmlFormulaCell(cellRef(8, totalsRow), `SUM(H${firstDataRow}:H${lastDataRow})`, sumQuestions, 18)
      : xmlNumberCell(cellRef(8, totalsRow), 0, 18),
  ];
  rows.push(`<row r="${totalsRow}" ht="28" customHeight="1">${totalCells.join('')}</row>`);

  const colsXml = colWidths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join('');

  const autoFilterXml = hasData
    ? `<autoFilter ref="A4:${colIndexToLetter(totalCols)}${lastDataRow}"/>`
    : '';

  const mergeCellsXml =
    merges.length > 0
      ? `<mergeCells count="${merges.length}">${merges
          .map((ref) => `<mergeCell ref="${ref}"/>`)
          .join('')}</mergeCells>`
      : '';

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheetViews>
    <sheetView rightToLeft="${isAr ? '1' : '0'}" workbookViewId="0">
      <pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/>
    </sheetView>
  </sheetViews>
  <sheetFormatPr defaultRowHeight="22"/>
  <cols>${colsXml}</cols>
  <sheetData>${rows.join('')}</sheetData>
  ${autoFilterXml}
  ${mergeCellsXml}
  <pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.25" footer="0.25"/>
  <pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;
}

/**
 * Generates a real, styled OpenXML (.xlsx) workbook binary as Uint8Array.
 * Safe in both browser and Node/Vitest environments.
 */
export async function buildLessonsExcelBuffer(
  options: ExportLessonsExcelOptions
): Promise<{ buffer: Uint8Array; gradeGroupsCount: number }> {
  const { projects, teacher, lang, filterLabel } = options;
  const exportedAt = options.exportedAt || new Date();
  const isAr = lang === 'ar';
  const sheet1Name = isAr ? 'قائمة الدروس' : 'Lessons List';
  const sheet2Name = isAr ? 'ملخص الصفوف والمراحل' : 'Summary by Grade';
  const gradeRows = buildGradeSummaries(projects, lang);

  const zip = new JSZip();

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`
  );

  const isoNow = exportedAt.toISOString();
  const creator = escapeXml(sanitizeExcelText(teacher?.displayName || 'Smart Teacher'));
  const docTitle = escapeXml(isAr ? 'قائمة الدروس المنسّقة' : 'Formatted Lessons List');

  zip.file(
    'docProps/core.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>${docTitle}</dc:title>
  <dc:creator>${creator}</dc:creator>
  <cp:lastModifiedBy>${creator}</cp:lastModifiedBy>
  <dcterms:created xsi:type="dcterms:W3CDTF">${isoNow}</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">${isoNow}</dcterms:modified>
</cp:coreProperties>`
  );

  zip.file(
    'docProps/app.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">
  <Application>Smart Teacher Platform</Application>
  <HeadingPairs>
    <vt:vector size="2" baseType="variant">
      <vt:variant><vt:lpstr>Worksheets</vt:lpstr></vt:variant>
      <vt:variant><vt:i4>2</vt:i4></vt:variant>
    </vt:vector>
  </HeadingPairs>
  <TitlesOfParts>
    <vt:vector size="2" baseType="lpstr">
      <vt:lpstr>${escapeXml(sheet1Name)}</vt:lpstr>
      <vt:lpstr>${escapeXml(sheet2Name)}</vt:lpstr>
    </vt:vector>
  </TitlesOfParts>
</Properties>`
  );

  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <bookViews>
    <workbookView xWindow="0" yWindow="0" windowWidth="24000" windowHeight="14000"/>
  </bookViews>
  <sheets>
    <sheet name="${escapeXml(sheet1Name)}" sheetId="1" r:id="rId1"/>
    <sheet name="${escapeXml(sheet2Name)}" sheetId="2" r:id="rId2"/>
  </sheets>
</workbook>`
  );

  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
  );

  zip.file('xl/styles.xml', buildStylesXml(lang));
  zip.file(
    'xl/worksheets/sheet1.xml',
    buildLessonsSheetXml(projects, teacher, lang, filterLabel, exportedAt)
  );
  zip.file(
    'xl/worksheets/sheet2.xml',
    buildSummarySheetXml(gradeRows, teacher, lang, exportedAt)
  );

  const buffer = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  return { buffer, gradeGroupsCount: gradeRows.length };
}

/**
 * Builds and downloads a formatted Excel (.xlsx) spreadsheet containing the
 * entire current lessons list along with teacher & grade details.
 */
export async function exportLessonsListToExcel(
  options: ExportLessonsExcelOptions
): Promise<ExportLessonsExcelResult> {
  const exportedAt = options.exportedAt || new Date();
  const { buffer, gradeGroupsCount } = await buildLessonsExcelBuffer({
    ...options,
    exportedAt,
  });

  const dateStamp = exportedAt.toISOString().slice(0, 10);
  const teacherPart = (options.teacher?.displayName || '').trim();
  const rawName =
    options.lang === 'ar'
      ? `قائمة_الدروس_${teacherPart || 'المعلم'}_${dateStamp}`
      : `Lessons_List_${teacherPart || 'Teacher'}_${dateStamp}`;
  const fileName = sanitizeExportFilename(rawName, `lessons_list_${dateStamp}`, 'xlsx');

  const blob = new Blob([buffer as unknown as BlobPart], { type: EXCEL_MIME });
  triggerBlobDownload(blob, fileName);

  return {
    fileName,
    rowCount: options.projects.length,
    gradeGroupsCount,
  };
}
