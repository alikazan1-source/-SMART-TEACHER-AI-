import type { AppLanguage, LessonProject, OfficialPrepTableRow } from '../types/lesson';
import { resolveOfficialPrepForm } from '../utils/officialPrepHelper';
import {
  buildPdfWatermarkOverlayHtml,
  getPdfWatermarkStyles,
  loadSavedPdfWatermarkConfig,
  resolvePdfWatermarkText,
  type PdfWatermarkConfig,
} from './pdfWatermarkService';
import { printHtmlViaHiddenIframe } from './pdfPrintCore';

export type ProfessionalPrintScope = 'both' | 'plan_only' | 'questions_only';
export type ProfessionalPrintColorTheme = 'clear_color' | 'ink_saver_bw';
export type ProfessionalWritingSpaceDensity = 'standard' | 'spacious';

export interface ProfessionalPrintOptions {
  scope: ProfessionalPrintScope;
  colorTheme: ProfessionalPrintColorTheme;
  writingSpaceDensity: ProfessionalWritingSpaceDensity;
  includeTeacherNotesSpace: boolean;
  includeAnswerKeyPage: boolean;
  includeSignatureFooter: boolean;
  teacherName?: string;
  schoolName?: string;
  schoolLogoUrl?: string;
  watermark?: PdfWatermarkConfig;
}

export const DEFAULT_PROFESSIONAL_PRINT_OPTIONS: ProfessionalPrintOptions = {
  scope: 'both',
  colorTheme: 'clear_color',
  writingSpaceDensity: 'standard',
  includeTeacherNotesSpace: true,
  includeAnswerKeyPage: true,
  includeSignatureFooter: true,
};

export interface PrintableQuestionEntry {
  id: string;
  type: 'mcq' | 'true_false' | 'fill_blank' | 'short_answer';
  question: string;
  options?: string[];
  answer: string;
  explanation?: string;
  difficultyLabel?: string;
  bloomLabel?: string;
  pageRef?: string;
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function formatMultilineHtml(text: string): string {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) return '—';
  return lines.map((line) => `<div>${escapeHtml(line)}</div>`).join('');
}

function mapDifficultyLabel(diff: string | undefined, isRtl: boolean): string {
  if (!diff) return '';
  if (diff === 'easy') return isRtl ? 'سهل' : 'Easy';
  if (diff === 'medium') return isRtl ? 'متوسط' : 'Medium';
  if (diff === 'hard' || diff === 'advanced') return isRtl ? 'متقدم' : 'Advanced';
  return diff;
}

function mapBloomLabel(bloom: string | undefined, isRtl: boolean): string {
  if (!bloom) return '';
  const mapAr: Record<string, string> = {
    remember: 'تذكّر',
    understand: 'فهم',
    apply: 'تطبيق',
    analyze: 'تحليل',
    evaluate: 'تقويم',
    create: 'إبداع',
  };
  const mapEn: Record<string, string> = {
    remember: 'Remember',
    understand: 'Understand',
    apply: 'Apply',
    analyze: 'Analyze',
    evaluate: 'Evaluate',
    create: 'Create',
  };
  return (isRtl ? mapAr[bloom] : mapEn[bloom]) || bloom;
}

/**
 * Unifies lesson questions from questionBank + interactiveLesson + lessonPlan assessments
 * so the printable worksheet is always rich and complete.
 */
export function collectPrintableQuestions(
  project: LessonProject,
  lang: AppLanguage
): PrintableQuestionEntry[] {
  const isRtl = lang === 'ar';
  const result: PrintableQuestionEntry[] = [];
  const seen = new Set<string>();

  const pushUnique = (entry: PrintableQuestionEntry) => {
    const key = entry.question.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!key || seen.has(key)) return;
    seen.add(key);
    result.push(entry);
  };

  // 1. Primary Question Bank
  for (const q of project.questionBank || []) {
    if (!q?.question?.trim()) continue;
    pushUnique({
      id: q.id || `qb_${result.length + 1}`,
      type: q.type || 'short_answer',
      question: q.question.trim(),
      options: Array.isArray(q.options) ? q.options.filter(Boolean) : undefined,
      answer: q.answer || '',
      explanation: q.explanation || '',
      difficultyLabel: mapDifficultyLabel(q.difficulty, isRtl),
      bloomLabel: mapBloomLabel(q.bloomLevel, isRtl),
      pageRef: q.pageRef,
    });
  }

  // 2. Supplement from Interactive Lesson if needed
  const il = project.interactiveLesson;
  if (il) {
    for (const q of il.mcqQuestions || []) {
      if (!q?.question?.trim()) continue;
      const ans =
        Array.isArray(q.options) && typeof q.correctIndex === 'number'
          ? q.options[q.correctIndex] || ''
          : '';
      pushUnique({
        id: q.id || `mcq_${result.length + 1}`,
        type: 'mcq',
        question: q.question.trim(),
        options: q.options || [],
        answer: ans,
        explanation: q.feedback || '',
        pageRef: q.pageRef,
      });
    }
    for (const q of il.trueFalseQuestions || []) {
      if (!q?.statement?.trim()) continue;
      pushUnique({
        id: q.id || `tf_${result.length + 1}`,
        type: 'true_false',
        question: q.statement.trim(),
        answer: q.isTrue ? (isRtl ? 'صواب' : 'True') : isRtl ? 'خطأ' : 'False',
        explanation: q.explanation || '',
        pageRef: q.pageRef,
      });
    }
    for (const q of il.fillBlankQuestions || []) {
      if (!q?.sentenceWithBlank?.trim()) continue;
      pushUnique({
        id: q.id || `fb_${result.length + 1}`,
        type: 'fill_blank',
        question: q.sentenceWithBlank.trim(),
        answer: q.correctAnswer || '',
        explanation: q.hint || '',
      });
    }
  }

  // 3. Supplement from Lesson Plan critical / summative questions
  const lp = project.lessonPlan;
  if (lp) {
    for (const c of lp.criticalQuestions || []) {
      if (!c?.question?.trim()) continue;
      pushUnique({
        id: `crit_${result.length + 1}`,
        type: 'short_answer',
        question: c.question.trim(),
        answer: c.expectedInsight || '',
        bloomLabel: isRtl ? 'تفكير ناقد' : 'Critical Thinking',
      });
    }
    for (const s of lp.summativeAssessment || []) {
      if (!s?.trim()) continue;
      pushUnique({
        id: `sum_${result.length + 1}`,
        type: 'short_answer',
        question: s.trim(),
        answer: '',
        bloomLabel: isRtl ? 'تقويم ختامي' : 'Summative',
      });
    }
  }

  return result;
}

function buildRuledLinesHtml(lineCount: number): string {
  const safeCount = Math.max(1, Math.min(8, lineCount));
  return `<div class="pp-lines">${Array.from({ length: safeCount })
    .map(() => `<div class="pp-line"></div>`)
    .join('')}</div>`;
}

function getThemePalette(theme: ProfessionalPrintColorTheme) {
  if (theme === 'ink_saver_bw') {
    return {
      inkPrimary: '#111827',
      inkBody: '#1F2937',
      inkMuted: '#4B5563',
      accent: '#111827',
      accentBorder: '#374151',
      tintBg: '#F3F4F6',
      subtleBg: '#FAFAFA',
      borderStrong: '#374151',
      borderLight: '#9CA3AF',
      ruleLine: '#9CA3AF',
      sectionBadgeBg: '#111827',
      sectionBadgeText: '#FFFFFF',
    };
  }
  return {
    inkPrimary: '#0F294A',
    inkBody: '#1E293B',
    inkMuted: '#475569',
    accent: '#9A6F1E',
    accentBorder: '#C6A253',
    tintBg: '#F1F5FA',
    subtleBg: '#FAFBFD',
    borderStrong: '#1E3A5F',
    borderLight: '#CBD5E1',
    ruleLine: '#94A3B8',
    sectionBadgeBg: '#0F294A',
    sectionBadgeText: '#FFFFFF',
  };
}

function getProfessionalPrintStyles(
  lang: AppLanguage,
  theme: ProfessionalPrintColorTheme
): string {
  const isRtl = lang === 'ar';
  const p = getThemePalette(theme);
  const bodyFont = isRtl
    ? "'Tajawal', 'Cairo', 'Segoe UI', Tahoma, Arial, sans-serif"
    : "'Plus Jakarta Sans', 'Segoe UI', Arial, sans-serif";
  const headFont = isRtl
    ? "'Cairo', 'Tajawal', 'Segoe UI', Tahoma, Arial, sans-serif"
    : "'Plus Jakarta Sans', 'Segoe UI', Arial, sans-serif";

  return `
    .pp-root, .pp-root * { box-sizing: border-box; }
    .pp-root {
      font-family: ${bodyFont};
      color: ${p.inkBody};
      font-size: 11px;
      line-height: 1.6;
      background: #FFFFFF;
      direction: ${isRtl ? 'rtl' : 'ltr'};
      text-align: ${isRtl ? 'right' : 'left'};
    }
    .pp-doc-header {
      border: 1.5px solid ${p.borderStrong};
      border-top: 4px solid ${p.accentBorder};
      border-radius: 6px;
      padding: 12px 14px;
      background: #FFFFFF;
      margin-bottom: 10px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .pp-doc-header-main {
      flex: 1;
      min-width: 0;
    }
    .pp-eyebrow {
      font-size: 9.5px;
      font-weight: 700;
      color: ${p.accent};
      margin-bottom: 2px;
    }
    .pp-doc-title {
      margin: 0;
      font-family: ${headFont};
      font-size: 16.5px;
      font-weight: 800;
      color: ${p.inkPrimary};
      line-height: 1.3;
    }
    .pp-doc-subtitle {
      font-size: 11.5px;
      font-weight: 600;
      color: ${p.inkMuted};
      margin-top: 2px;
    }
    .pp-logo-box {
      width: 52px;
      height: 52px;
      border: 1px solid ${p.borderLight};
      border-radius: 6px;
      padding: 4px;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #FFFFFF;
      flex-shrink: 0;
    }
    .pp-logo-box img {
      max-width: 100%;
      max-height: 100%;
      object-fit: contain;
    }
    .pp-meta-grid {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      margin-bottom: 10px;
    }
    .pp-meta-grid td {
      border: 1px solid ${p.borderLight};
      background: ${p.subtleBg};
      padding: 5px 8px;
      vertical-align: top;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .pp-meta-label {
      font-size: 9px;
      font-weight: 700;
      color: ${p.accent};
      margin-bottom: 1px;
    }
    .pp-meta-val {
      font-size: 11px;
      font-weight: 700;
      color: ${p.inkPrimary};
    }
    .pp-section {
      border: 1px solid ${p.borderLight};
      border-radius: 6px;
      overflow: hidden;
      margin-bottom: 10px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .pp-section-head {
      background: ${p.tintBg};
      border-bottom: 1.5px solid ${p.borderLight};
      padding: 6px 10px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .pp-section-title {
      font-family: ${headFont};
      font-size: 11.5px;
      font-weight: 800;
      color: ${p.inkPrimary};
      margin: 0;
    }
    .pp-section-hint {
      font-size: 9.5px;
      color: ${p.inkMuted};
      font-weight: 600;
    }
    .pp-section-body {
      padding: 8px 10px;
      background: #FFFFFF;
    }
    .pp-two-col {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }
    .pp-list {
      margin: 0;
      padding-inline-start: 18px;
    }
    .pp-list li {
      margin-bottom: 3px;
      color: ${p.inkBody};
    }
    .pp-list li:last-child { margin-bottom: 0; }
    .pp-table {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      margin-bottom: 10px;
    }
    .pp-table thead { display: table-header-group; }
    .pp-table th {
      background: ${p.tintBg};
      color: ${p.inkPrimary};
      border: 1.2px solid ${p.borderStrong};
      padding: 6px 6px;
      font-family: ${headFont};
      font-size: 10.2px;
      font-weight: 800;
      text-align: ${isRtl ? 'right' : 'left'};
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .pp-table td {
      border: 1px solid ${p.borderLight};
      padding: 6px 6px;
      font-size: 10px;
      vertical-align: top;
      color: ${p.inkBody};
      word-wrap: break-word;
      overflow-wrap: break-word;
    }
    .pp-table tr {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .pp-table tr:nth-child(even) td {
      background: ${p.subtleBg};
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .pp-num {
      font-family: 'IBM Plex Mono', monospace;
      font-variant-numeric: tabular-nums;
      font-weight: 700;
    }
    .pp-lines {
      display: flex;
      flex-direction: column;
      gap: 0;
      margin-top: 4px;
    }
    .pp-line {
      height: 24px;
      border-bottom: 1px dashed ${p.ruleLine};
      width: 100%;
    }
    .pp-notes-box {
      border: 1.2px solid ${p.borderStrong};
      border-radius: 6px;
      padding: 8px 12px 10px;
      margin-bottom: 10px;
      background: #FFFFFF;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .pp-notes-title {
      font-family: ${headFont};
      font-size: 11px;
      font-weight: 800;
      color: ${p.inkPrimary};
      margin-bottom: 4px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .pp-notes-sub {
      font-size: 9.5px;
      font-weight: 600;
      color: ${p.inkMuted};
    }
    .pp-student-bar {
      display: grid;
      grid-template-columns: 2fr 1.2fr 1fr 0.9fr;
      gap: 8px;
      border: 1.4px solid ${p.borderStrong};
      border-radius: 6px;
      padding: 8px 10px;
      background: ${p.subtleBg};
      margin-bottom: 10px;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .pp-student-field {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .pp-student-label {
      font-size: 9.2px;
      font-weight: 800;
      color: ${p.inkPrimary};
    }
    .pp-student-blank {
      border-bottom: 1.2px solid ${p.borderStrong};
      height: 16px;
      width: 100%;
    }
    .pp-q-card {
      border: 1px solid ${p.borderLight};
      border-radius: 6px;
      padding: 8px 11px 10px;
      margin-bottom: 9px;
      background: #FFFFFF;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .pp-q-head {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      margin-bottom: 5px;
    }
    .pp-q-num {
      flex-shrink: 0;
      min-width: 24px;
      height: 22px;
      border-radius: 4px;
      background: ${p.sectionBadgeBg};
      color: ${p.sectionBadgeText};
      font-family: 'IBM Plex Mono', monospace;
      font-size: 10.5px;
      font-weight: 800;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .pp-q-text {
      flex: 1;
      font-size: 11.5px;
      font-weight: 700;
      color: ${p.inkPrimary};
      line-height: 1.55;
    }
    .pp-q-meta {
      font-size: 9px;
      color: ${p.inkMuted};
      font-weight: 600;
      margin-top: 2px;
    }
    .pp-options-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px 12px;
      margin: 6px 0 6px;
      padding-inline-start: 28px;
    }
    .pp-option {
      display: flex;
      align-items: flex-start;
      gap: 7px;
      font-size: 10.6px;
      color: ${p.inkBody};
    }
    .pp-circle {
      width: 14px;
      height: 14px;
      border: 1.3px solid ${p.borderStrong};
      border-radius: 999px;
      flex-shrink: 0;
      margin-top: 2px;
      background: #FFFFFF;
    }
    .pp-tf-row {
      display: flex;
      align-items: center;
      gap: 20px;
      padding-inline-start: 28px;
      margin: 6px 0 4px;
      font-weight: 700;
      color: ${p.inkPrimary};
    }
    .pp-checkbox {
      display: inline-block;
      width: 14px;
      height: 14px;
      border: 1.3px solid ${p.borderStrong};
      border-radius: 3px;
      margin-inline-end: 6px;
      vertical-align: middle;
      background: #FFFFFF;
    }
    .pp-answer-prompt {
      font-size: 9.5px;
      font-weight: 700;
      color: ${p.inkMuted};
      margin-top: 5px;
    }
    .pp-signatures {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 10px;
      margin-top: 10px;
      padding-top: 8px;
      border-top: 1.2px solid ${p.borderLight};
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .pp-sig-box {
      border: 1px solid ${p.borderLight};
      border-radius: 5px;
      padding: 7px 9px;
      text-align: center;
      background: ${p.subtleBg};
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .pp-sig-label {
      font-size: 9.5px;
      font-weight: 800;
      color: ${p.inkPrimary};
      margin-bottom: 3px;
    }
    .pp-sig-name {
      font-size: 10px;
      font-weight: 700;
      color: ${p.inkBody};
      margin-bottom: 6px;
    }
    .pp-sig-line {
      font-size: 9px;
      color: ${p.inkMuted};
    }
    .pp-page-footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-top: 1px solid ${p.borderLight};
      padding-top: 6px;
      margin-top: 8px;
      font-size: 9px;
      color: ${p.inkMuted};
    }
    .pp-page-break {
      page-break-before: always;
      break-before: page;
    }
  `;
}

function buildPlanHeaderBlock(
  project: LessonProject,
  lang: AppLanguage,
  options: ProfessionalPrintOptions
): string {
  const isRtl = lang === 'ar';
  const prep = resolveOfficialPrepForm(project, options.teacherName);
  const gradeText = [project.stage, prep.grade || project.grade].filter(Boolean).join(' · ') || '—';
  const dateText = prep.date?.trim() ? prep.date : '.... / .... / ........';
  const schoolText = options.schoolName?.trim() || '';
  const teacherText = options.teacherName?.trim() || prep.teacherName?.trim() || '..................';
  const logoHtml =
    options.schoolLogoUrl && options.schoolLogoUrl.startsWith('data:image/')
      ? `<div class="pp-logo-box"><img src="${options.schoolLogoUrl}" alt="Logo" /></div>`
      : '';

  return `
    <div class="pp-doc-header">
      <div class="pp-doc-header-main">
        <div class="pp-eyebrow">${escapeHtml(
          schoolText
            ? `${schoolText} · ${isRtl ? 'نسخة طباعة احترافية — خطة الدرس' : 'PROFESSIONAL PRINT — LESSON PLAN'}`
            : isRtl
            ? 'المعلّم الذكي · نسخة طباعة احترافية — خطة الدرس'
            : 'SMART TEACHER AI · PROFESSIONAL PRINT — LESSON PLAN'
        )}</div>
        <h1 class="pp-doc-title">${escapeHtml(prep.lessonTitle || project.title)}</h1>
        <div class="pp-doc-subtitle">${escapeHtml(
          [prep.subject || project.subject, gradeText, project.semester].filter(Boolean).join(' · ')
        )}</div>
      </div>
      ${logoHtml}
    </div>
    <table class="pp-meta-grid">
      <tbody>
        <tr>
          <td style="width:24%;">
            <div class="pp-meta-label">${isRtl ? 'المادة الدراسية' : 'Subject'}</div>
            <div class="pp-meta-val">${escapeHtml(prep.subject || project.subject || '—')}</div>
          </td>
          <td style="width:28%;">
            <div class="pp-meta-label">${isRtl ? 'المرحلة والصف' : 'Stage & Grade'}</div>
            <div class="pp-meta-val">${escapeHtml(gradeText)}</div>
          </td>
          <td style="width:16%;">
            <div class="pp-meta-label">${isRtl ? 'زمن الحصة' : 'Duration'}</div>
            <div class="pp-meta-val pp-num">${prep.durationMinutes || project.durationMinutes} ${isRtl ? 'دقيقة' : 'min'}</div>
          </td>
          <td style="width:16%;">
            <div class="pp-meta-label">${isRtl ? 'التاريخ' : 'Date'}</div>
            <div class="pp-meta-val pp-num">${escapeHtml(dateText)}</div>
          </td>
          <td style="width:16%;">
            <div class="pp-meta-label">${isRtl ? 'المعلّم/ـة' : 'Teacher'}</div>
            <div class="pp-meta-val">${escapeHtml(teacherText)}</div>
          </td>
        </tr>
      </tbody>
    </table>
  `;
}

function buildPlanObjectivesAndWarmupBlock(
  project: LessonProject,
  lang: AppLanguage
): string {
  const isRtl = lang === 'ar';
  const prep = resolveOfficialPrepForm(project);
  const objectives =
    prep.rows.length > 0
      ? prep.rows.map((r) => r.objective).filter(Boolean)
      : (project.lessonPlan?.objectives || []).map((o) => o.text).filter(Boolean);
  const hook = project.lessonPlan?.warmUp?.hook?.trim() || '';
  const priorQs = (project.lessonPlan?.priorKnowledge?.questions || []).filter((q) => q?.trim());

  if (objectives.length === 0 && !hook && priorQs.length === 0) return '';

  return `
    <div class="pp-section">
      <div class="pp-section-head">
        <h2 class="pp-section-title">${isRtl ? 'أولاً: الأهداف التعليمية والتهيئة الحافزة' : '1. Learning Objectives & Warm-Up'}</h2>
        <span class="pp-section-hint">${isRtl ? `مستوى التفكير: ${prep.thinkingLevel || 'متنوع'}` : `Bloom: ${prep.thinkingLevel || 'Varied'}`}</span>
      </div>
      <div class="pp-section-body pp-two-col">
        <div>
          <div style="font-weight:800;font-size:10.5px;margin-bottom:4px;">${isRtl ? 'الأهداف السلوكية المستهدفة:' : 'Target Learning Objectives:'}</div>
          ${
            objectives.length > 0
              ? `<ol class="pp-list">${objectives.map((o) => `<li>${escapeHtml(o)}</li>`).join('')}</ol>`
              : `<div>—</div>`
          }
        </div>
        <div>
          <div style="font-weight:800;font-size:10.5px;margin-bottom:4px;">${isRtl ? 'التهيئة وربط المعرفة السابقة:' : 'Warm-Up & Prior Knowledge:'}</div>
          ${hook ? `<div style="margin-bottom:4px;">${formatMultilineHtml(hook)}</div>` : ''}
          ${
            priorQs.length > 0
              ? `<ul class="pp-list">${priorQs.slice(0, 3).map((q) => `<li>${escapeHtml(q)}</li>`).join('')}</ul>`
              : !hook
              ? `<div>—</div>`
              : ''
          }
        </div>
      </div>
    </div>
  `;
}

function buildPlanTableHeadHtml(lang: AppLanguage): string {
  const isRtl = lang === 'ar';
  const cols = isRtl
    ? [
        { label: 'الهدف التعليمي', w: 20 },
        { label: 'إستراتيجية التنفيذ والأنشطة', w: 30 },
        { label: 'الأمثلة والشواهد والوسائل', w: 24 },
        { label: 'الزمن', w: 8 },
        { label: 'التقويم المرحلي', w: 18 },
      ]
    : [
        { label: 'Objective', w: 20 },
        { label: 'Steps & Activities', w: 30 },
        { label: 'Examples, Citations & Aids', w: 24 },
        { label: 'Time', w: 8 },
        { label: 'Assessment', w: 18 },
      ];
  return `<thead><tr>${cols
    .map((c, idx) => `<th style="width:${c.w}%;${idx === 3 ? 'text-align:center;' : ''}">${escapeHtml(c.label)}</th>`)
    .join('')}</tr></thead>`;
}

function buildPlanTableRowHtml(row: OfficialPrepTableRow, idx: number, lang: AppLanguage): string {
  const isRtl = lang === 'ar';
  const examplesAndAids = [row.examplesAndCitations, row.aidsAndDocuments]
    .map((s) => (s || '').trim())
    .filter(Boolean)
    .join('\n');
  const methodAndSteps = [row.method ? `(${row.method})` : '', row.stepsAndActivities]
    .map((s) => (s || '').trim())
    .filter(Boolean)
    .join('\n');

  return `
    <tr>
      <td>
        <div style="font-weight:800;margin-bottom:2px;">${idx + 1}. ${escapeHtml(row.objective || '—')}</div>
        ${row.bloomLevel ? `<div style="font-size:9px;color:#475569;">${escapeHtml(row.bloomLevel)}</div>` : ''}
      </td>
      <td>${formatMultilineHtml(methodAndSteps)}</td>
      <td>${formatMultilineHtml(examplesAndAids)}</td>
      <td style="text-align:center;vertical-align:middle;" class="pp-num">${row.minutes || 0} ${isRtl ? 'د' : 'm'}</td>
      <td>${formatMultilineHtml(row.assessment)}</td>
    </tr>
  `;
}

function buildPlanHomeworkBlock(project: LessonProject, lang: AppLanguage): string {
  const isRtl = lang === 'ar';
  const prep = resolveOfficialPrepForm(project);
  const hw = prep.homeworkActivities.map((s) => s.trim()).filter(Boolean);
  const notes = prep.teacherNotes.map((s) => s.trim()).filter(Boolean);
  if (hw.length === 0 && notes.length === 0) return '';

  return `
    <div class="pp-section">
      <div class="pp-section-head">
        <h2 class="pp-section-title">${isRtl ? 'ثانياً: الواجب البيتي وتوجيهات التنفيذ' : '2. Homework & Implementation Guidance'}</h2>
      </div>
      <div class="pp-section-body pp-two-col">
        <div>
          <div style="font-weight:800;font-size:10.5px;margin-bottom:4px;">${isRtl ? 'الأنشطة البيتية:' : 'Homework Tasks:'}</div>
          ${hw.length > 0 ? `<ol class="pp-list">${hw.map((h) => `<li>${escapeHtml(h)}</li>`).join('')}</ol>` : `<div>—</div>`}
        </div>
        <div>
          <div style="font-weight:800;font-size:10.5px;margin-bottom:4px;">${isRtl ? 'إرشادات للمعلّم:' : 'Teacher Notes:'}</div>
          ${notes.length > 0 ? `<ol class="pp-list">${notes.map((n) => `<li>${escapeHtml(n)}</li>`).join('')}</ol>` : `<div>—</div>`}
        </div>
      </div>
    </div>
  `;
}

function buildTeacherWritingSpacesBlock(
  lang: AppLanguage,
  density: ProfessionalWritingSpaceDensity
): string {
  const isRtl = lang === 'ar';
  const lineCount = density === 'spacious' ? 5 : 3;
  return `
    <div class="pp-two-col" style="margin-bottom:10px;">
      <div class="pp-notes-box" style="margin-bottom:0;">
        <div class="pp-notes-title">
          <span>${isRtl ? 'مساحة كتابة: ملاحظات المعلّم الصفية أثناء التنفيذ' : 'Writing Space: Live Classroom Notes'}</span>
        </div>
        <div class="pp-notes-sub">${isRtl ? 'نقاط القوة، تفاعل الطلاب، والتعديلات الميدانية:' : 'Highlights, student engagement & pacing adjustments:'}</div>
        ${buildRuledLinesHtml(lineCount)}
      </div>
      <div class="pp-notes-box" style="margin-bottom:0;">
        <div class="pp-notes-title">
          <span>${isRtl ? 'مساحة كتابة: التأمل بعد الحصة ومراعاة الفروق الفردية' : 'Writing Space: Post-Lesson Reflection & Differentiation'}</span>
        </div>
        <div class="pp-notes-sub">${isRtl ? 'خطوات الدعم العلاجي والإثرائي للحصة القادمة:' : 'Remedial & enrichment actions for the next session:'}</div>
        ${buildRuledLinesHtml(lineCount)}
      </div>
    </div>
  `;
}

function buildSignatureFooterBlock(lang: AppLanguage, teacherName?: string): string {
  const isRtl = lang === 'ar';
  return `
    <div class="pp-signatures">
      <div class="pp-sig-box">
        <div class="pp-sig-label">${isRtl ? 'إعداد المعلّم/ـة' : 'Prepared By (Teacher)'}</div>
        <div class="pp-sig-name">${escapeHtml(teacherName?.trim() || '........................')}</div>
        <div class="pp-sig-line">${isRtl ? 'التوقيع: ......................' : 'Signature: ...................'}</div>
      </div>
      <div class="pp-sig-box">
        <div class="pp-sig-label">${isRtl ? 'منسّق المادة / المشرف التربوي' : 'Subject Supervisor'}</div>
        <div class="pp-sig-name">........................</div>
        <div class="pp-sig-line">${isRtl ? 'التوقيع: ......................' : 'Signature: ...................'}</div>
      </div>
      <div class="pp-sig-box">
        <div class="pp-sig-label">${isRtl ? 'مدير/ـة المدرسة' : 'School Principal'}</div>
        <div class="pp-sig-name">........................</div>
        <div class="pp-sig-line">${isRtl ? 'الختم والتاريخ: ..../..../......' : 'Date & Stamp: ..../..../......'}</div>
      </div>
    </div>
  `;
}

function buildWorksheetHeaderBlock(
  project: LessonProject,
  lang: AppLanguage,
  options: ProfessionalPrintOptions,
  questionCount: number
): string {
  const isRtl = lang === 'ar';
  const gradeText = [project.stage, project.grade].filter(Boolean).join(' · ') || '—';
  const schoolText = options.schoolName?.trim() || '';
  const logoHtml =
    options.schoolLogoUrl && options.schoolLogoUrl.startsWith('data:image/')
      ? `<div class="pp-logo-box"><img src="${options.schoolLogoUrl}" alt="Logo" /></div>`
      : '';

  return `
    <div class="pp-doc-header">
      <div class="pp-doc-header-main">
        <div class="pp-eyebrow">${escapeHtml(
          schoolText
            ? `${schoolText} · ${isRtl ? 'ورقة أسئلة وتدريبات قابلة للطباعة' : 'PRINTABLE QUESTIONS WORKSHEET'}`
            : isRtl
            ? 'المعلّم الذكي · ورقة أسئلة وتدريبات قابلة للطباعة'
            : 'SMART TEACHER AI · PRINTABLE QUESTIONS WORKSHEET'
        )}</div>
        <h1 class="pp-doc-title">${escapeHtml(project.title)}</h1>
        <div class="pp-doc-subtitle">${escapeHtml(
          [
            project.subject,
            gradeText,
            isRtl ? `عدد الأسئلة: ${questionCount}` : `${questionCount} Questions`,
          ]
            .filter(Boolean)
            .join(' · ')
        )}</div>
      </div>
      ${logoHtml}
    </div>
    <div class="pp-student-bar">
      <div class="pp-student-field">
        <span class="pp-student-label">${isRtl ? 'اسم الطالب/ـة:' : 'Student Name:'}</span>
        <div class="pp-student-blank"></div>
      </div>
      <div class="pp-student-field">
        <span class="pp-student-label">${isRtl ? 'الصف / الشعبة:' : 'Class / Section:'}</span>
        <div class="pp-student-blank"></div>
      </div>
      <div class="pp-student-field">
        <span class="pp-student-label">${isRtl ? 'التاريخ:' : 'Date:'}</span>
        <div class="pp-student-blank"></div>
      </div>
      <div class="pp-student-field">
        <span class="pp-student-label">${isRtl ? 'الدرجة:' : 'Score:'}</span>
        <div class="pp-student-blank" style="text-align:center;font-size:10px;color:#475569;">/</div>
      </div>
    </div>
  `;
}

function buildQuestionCardHtml(
  q: PrintableQuestionEntry,
  idx: number,
  lang: AppLanguage,
  density: ProfessionalWritingSpaceDensity
): string {
  const isRtl = lang === 'ar';
  const letters = isRtl ? ['أ', 'ب', 'ج', 'د', 'هـ'] : ['A', 'B', 'C', 'D', 'E'];
  const metaParts = [q.bloomLabel, q.difficultyLabel, q.pageRef].filter(Boolean);

  let bodyHtml = '';
  if (q.type === 'mcq' && q.options && q.options.length > 0) {
    bodyHtml = `
      <div class="pp-options-grid">
        ${q.options
          .slice(0, 5)
          .map(
            (opt, oIdx) => `
          <div class="pp-option">
            <span class="pp-circle"></span>
            <span><strong>${letters[oIdx] || oIdx + 1})</strong> ${escapeHtml(opt)}</span>
          </div>`
          )
          .join('')}
      </div>
      <div class="pp-answer-prompt">${isRtl ? 'التعليل / سبب الاختيار (اختياري للكتابة):' : 'Brief reasoning (optional):'}</div>
      ${buildRuledLinesHtml(density === 'spacious' ? 2 : 1)}
    `;
  } else if (q.type === 'true_false') {
    bodyHtml = `
      <div class="pp-tf-row">
        <span><span class="pp-checkbox"></span>${isRtl ? 'صواب' : 'True'}</span>
        <span><span class="pp-checkbox"></span>${isRtl ? 'خطأ' : 'False'}</span>
      </div>
      <div class="pp-answer-prompt">${isRtl ? 'التصويب أو التعليل:' : 'Correction / Justification:'}</div>
      ${buildRuledLinesHtml(density === 'spacious' ? 3 : 2)}
    `;
  } else if (q.type === 'fill_blank') {
    bodyHtml = `
      <div class="pp-answer-prompt">${isRtl ? 'الإجابة:' : 'Answer:'}</div>
      ${buildRuledLinesHtml(density === 'spacious' ? 3 : 2)}
    `;
  } else {
    bodyHtml = `
      <div class="pp-answer-prompt">${isRtl ? 'مساحة الإجابة:' : 'Written Answer:'}</div>
      ${buildRuledLinesHtml(density === 'spacious' ? 5 : 3)}
    `;
  }

  return `
    <div class="pp-q-card">
      <div class="pp-q-head">
        <span class="pp-q-num">${idx + 1}</span>
        <div class="pp-q-text">
          <div>${escapeHtml(q.question)}</div>
          ${metaParts.length > 0 ? `<div class="pp-q-meta">${escapeHtml(metaParts.join(' · '))}</div>` : ''}
        </div>
      </div>
      ${bodyHtml}
    </div>
  `;
}

function buildWorksheetFreeSpaceBox(
  lang: AppLanguage,
  density: ProfessionalWritingSpaceDensity
): string {
  const isRtl = lang === 'ar';
  return `
    <div class="pp-notes-box">
      <div class="pp-notes-title">
        <span>${isRtl ? 'مساحة حرة للحل الإضافي أو سؤال المعلّم / التغذية الراجعة' : 'Extra Workspace / Teacher Feedback'}</span>
      </div>
      ${buildRuledLinesHtml(density === 'spacious' ? 5 : 3)}
    </div>
  `;
}

function buildAnswerKeyHeaderBlock(
  project: LessonProject,
  lang: AppLanguage
): string {
  const isRtl = lang === 'ar';
  return `
    <div class="pp-doc-header">
      <div class="pp-doc-header-main">
        <div class="pp-eyebrow">${isRtl ? 'نسخة المعلّم فقط · نموذج الإجابة الإرشادي' : 'TEACHER COPY ONLY · MODEL ANSWER KEY'}</div>
        <h1 class="pp-doc-title">${escapeHtml(project.title)} — ${isRtl ? 'نموذج الإجابات' : 'Answer Key'}</h1>
        <div class="pp-doc-subtitle">${escapeHtml([project.subject, project.grade].filter(Boolean).join(' · '))}</div>
      </div>
    </div>
  `;
}

function buildAnswerKeyRowHtml(q: PrintableQuestionEntry, idx: number, lang: AppLanguage): string {
  const isRtl = lang === 'ar';
  return `
    <tr>
      <td style="text-align:center;" class="pp-num">${idx + 1}</td>
      <td>${escapeHtml(q.question.slice(0, 120))}${q.question.length > 120 ? '...' : ''}</td>
      <td style="font-weight:700;">${escapeHtml(q.answer || (isRtl ? 'إجابة مفتوحة يقدّرها المعلّم' : 'Open teacher-graded response'))}</td>
      <td>${escapeHtml(q.explanation || '—')}</td>
    </tr>
  `;
}

/**
 * Builds a complete standalone printable A4 HTML document covering the selected scope
 * (Lesson Plan, Questions with blank writing spaces, and optional separate Answer Key).
 */
export function buildProfessionalPrintHtml(
  project: LessonProject,
  lang: AppLanguage,
  options: ProfessionalPrintOptions
): string {
  const isRtl = lang === 'ar';
  const prep = resolveOfficialPrepForm(project);
  const questions = collectPrintableQuestions(project, lang);

  const includePlan = options.scope === 'both' || options.scope === 'plan_only';
  const includeQuestions = options.scope === 'both' || options.scope === 'questions_only';

  const sections: string[] = [];

  if (includePlan) {
    const planTableMarkup =
      prep.rows.length > 0
        ? `<table class="pp-table">
            ${buildPlanTableHeadHtml(lang)}
            <tbody>${prep.rows.map((r, i) => buildPlanTableRowHtml(r, i, lang)).join('')}</tbody>
          </table>`
        : '';

    sections.push(`
      <div>
        ${buildPlanHeaderBlock(project, lang, options)}
        ${buildPlanObjectivesAndWarmupBlock(project, lang)}
        ${planTableMarkup}
        ${buildPlanHomeworkBlock(project, lang)}
        ${options.includeTeacherNotesSpace ? buildTeacherWritingSpacesBlock(lang, options.writingSpaceDensity) : ''}
        ${options.includeSignatureFooter ? buildSignatureFooterBlock(lang, options.teacherName) : ''}
      </div>
    `);
  }

  if (includeQuestions) {
    const qMarkup =
      questions.length > 0
        ? questions
            .map((q, idx) => buildQuestionCardHtml(q, idx, lang, options.writingSpaceDensity))
            .join('')
        : `<div class="pp-notes-box">
             <div class="pp-notes-title"><span>${isRtl ? 'لا توجد أسئلة مولّدة بعد — مساحة لكتابة أسئلة المعلّم' : 'No generated questions yet — blank teacher question space'}</span></div>
             ${buildRuledLinesHtml(8)}
           </div>`;

    sections.push(`
      <div class="${includePlan ? 'pp-page-break' : ''}">
        ${buildWorksheetHeaderBlock(project, lang, options, questions.length)}
        ${qMarkup}
        ${buildWorksheetFreeSpaceBox(lang, options.writingSpaceDensity)}
      </div>
    `);

    if (options.includeAnswerKeyPage && questions.length > 0) {
      sections.push(`
        <div class="pp-page-break">
          ${buildAnswerKeyHeaderBlock(project, lang)}
          <table class="pp-table">
            <thead>
              <tr>
                <th style="width:7%;text-align:center;">#</th>
                <th style="width:35%;">${isRtl ? 'السؤال' : 'Question'}</th>
                <th style="width:28%;">${isRtl ? 'الإجابة النموذجية' : 'Model Answer'}</th>
                <th style="width:30%;">${isRtl ? 'التوضيح / التغذية الراجعة' : 'Explanation / Feedback'}</th>
              </tr>
            </thead>
            <tbody>
              ${questions.map((q, idx) => buildAnswerKeyRowHtml(q, idx, lang)).join('')}
            </tbody>
          </table>
        </div>
      `);
    }
  }

  const docTitle = `${project.title} — ${isRtl ? 'طباعة احترافية' : 'Professional Print'}`;
  const wmConfig = options.watermark ?? loadSavedPdfWatermarkConfig();
  const wmText = resolvePdfWatermarkText(wmConfig, {
    schoolName: options.schoolName,
    teacherName: options.teacherName,
    lang,
  });
  const wmHtml = buildPdfWatermarkOverlayHtml(wmText, {
    strength: wmConfig.strength,
    fixedForPrint: true,
  });

  return `<!DOCTYPE html>
<html lang="${lang}" dir="${isRtl ? 'rtl' : 'ltr'}">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(docTitle)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@600;700;800&family=IBM+Plex+Mono:wght@500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700;800&family=Tajawal:wght@400;500;700&display=swap" rel="stylesheet" />
  <style>
    @page { size: A4 portrait; margin: 11mm; }
    html, body { margin: 0; padding: 0; background: #FFFFFF; }
    ${getProfessionalPrintStyles(lang, options.colorTheme)}
    ${getPdfWatermarkStyles(lang)}
  </style>
</head>
<body>
  <div class="pp-root" style="position:relative;">
    ${wmHtml}
    ${sections.join('\n')}
  </div>
</body>
</html>`;
}

/**
 * Triggers direct browser print / vector Save-as-PDF via a sandbox-safe hidden iframe
 * (never uses window.open).
 */
export function printProfessionalPdf(
  project: LessonProject,
  lang: AppLanguage,
  options: ProfessionalPrintOptions
): void {
  const html = buildProfessionalPrintHtml(project, lang, options);
  printHtmlViaHiddenIframe(html, { fontWaitMs: 1300, printDelayMs: 120, cleanupDelayMs: 1800 });
}

interface PrintPageChunk {
  sectionLabel: string;
  blocks: string[];
}

/**
 * Generates and downloads a multi-page, block-safe A4 Portrait PDF (.pdf) with crisp
 * print-optimized colors, full Arabic RTL shaping, and lined writing spaces for both
 * the lesson plan and the questions worksheet.
 */
export async function downloadProfessionalPdf(
  project: LessonProject,
  lang: AppLanguage,
  options: ProfessionalPrintOptions
): Promise<{ totalPages: number }> {
  const isRtl = lang === 'ar';
  const prep = resolveOfficialPrepForm(project);
  const questions = collectPrintableQuestions(project, lang);

  const includePlan = options.scope === 'both' || options.scope === 'plan_only';
  const includeQuestions = options.scope === 'both' || options.scope === 'questions_only';

  // Exact 96dpi A4 Portrait canvas
  const pageW = 794;
  const pageH = 1122;
  const padX = 34;
  const padY = 30;
  const contentW = pageW - padX * 2;
  const footerReserve = 30;
  const maxBodyH = pageH - padY * 2 - footerReserve;

  if (document.fonts && typeof document.fonts.ready?.then === 'function') {
    await Promise.race([
      document.fonts.ready,
      new Promise((resolve) => window.setTimeout(resolve, 1500)),
    ]);
  }

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-16000px';
  host.style.top = '0';
  host.style.width = `${pageW}px`;
  host.style.zIndex = '-1';
  host.style.pointerEvents = 'none';
  host.style.background = '#FFFFFF';
  document.body.appendChild(host);

  try {
    const styleEl = document.createElement('style');
    styleEl.textContent = `${getProfessionalPrintStyles(lang, options.colorTheme)}\n${getPdfWatermarkStyles(lang)}`;
    host.appendChild(styleEl);

    const measurer = document.createElement('div');
    measurer.className = 'pp-root';
    measurer.style.width = `${contentW}px`;
    host.appendChild(measurer);

    const measureHtml = (html: string): number => {
      if (!html.trim()) return 0;
      const w = document.createElement('div');
      w.innerHTML = html;
      measurer.appendChild(w);
      const h = Math.ceil(w.getBoundingClientRect().height);
      w.remove();
      return h;
    };

    const pages: PrintPageChunk[] = [];

    const paginateBlocks = (
      sectionLabel: string,
      items: { html: string; height: number }[]
    ) => {
      const valid = items.filter((b) => b.html.trim().length > 0);
      if (valid.length === 0) return;

      let currentBlocks: string[] = [];
      let usedH = 0;

      for (const item of valid) {
        if (usedH + item.height > maxBodyH && currentBlocks.length > 0) {
          pages.push({ sectionLabel, blocks: currentBlocks });
          currentBlocks = [];
          usedH = 0;
        }
        currentBlocks.push(item.html);
        usedH += item.height;
      }

      if (currentBlocks.length > 0) {
        pages.push({ sectionLabel, blocks: currentBlocks });
      }
    };

    // --- PART 1: LESSON PLAN ---
    if (includePlan) {
      const planLabel = isRtl ? 'خطة الدرس · نسخة الطباعة الاحترافية' : 'Lesson Plan · Professional Print';
      const planBlocks: { html: string; height: number }[] = [];

      const headerHtml = buildPlanHeaderBlock(project, lang, options);
      planBlocks.push({ html: headerHtml, height: measureHtml(headerHtml) });

      const objWarmupHtml = buildPlanObjectivesAndWarmupBlock(project, lang);
      if (objWarmupHtml) {
        planBlocks.push({ html: objWarmupHtml, height: measureHtml(objWarmupHtml) });
      }

      // Chunk preparation table rows safely so rows never split mid-cell
      if (prep.rows.length > 0) {
        const theadHtml = buildPlanTableHeadHtml(lang);
        const rowHtmls = prep.rows.map((r, i) => buildPlanTableRowHtml(r, i, lang));

        const probe = document.createElement('div');
        probe.innerHTML = `<table class="pp-table">${theadHtml}<tbody>${rowHtmls.join('')}</tbody></table>`;
        measurer.appendChild(probe);
        const theadH = Math.ceil(probe.querySelector('thead')?.getBoundingClientRect().height || 32);
        const trHeights = Array.from(probe.querySelectorAll('tbody > tr')).map((tr) =>
          Math.ceil(tr.getBoundingClientRect().height)
        );
        probe.remove();

        let groupRows: string[] = [];
        let groupH = theadH + 12;
        const maxChunkH = Math.floor(maxBodyH * 0.62);

        for (let i = 0; i < rowHtmls.length; i++) {
          const rH = trHeights[i] || 56;
          if (groupRows.length > 0 && groupH + rH > maxChunkH) {
            const tableHtml = `<table class="pp-table">${theadHtml}<tbody>${groupRows.join('')}</tbody></table>`;
            planBlocks.push({ html: tableHtml, height: measureHtml(tableHtml) });
            groupRows = [];
            groupH = theadH + 12;
          }
          groupRows.push(rowHtmls[i]);
          groupH += rH;
        }
        if (groupRows.length > 0) {
          const tableHtml = `<table class="pp-table">${theadHtml}<tbody>${groupRows.join('')}</tbody></table>`;
          planBlocks.push({ html: tableHtml, height: measureHtml(tableHtml) });
        }
      }

      const hwHtml = buildPlanHomeworkBlock(project, lang);
      if (hwHtml) {
        planBlocks.push({ html: hwHtml, height: measureHtml(hwHtml) });
      }

      if (options.includeTeacherNotesSpace) {
        const notesHtml = buildTeacherWritingSpacesBlock(lang, options.writingSpaceDensity);
        planBlocks.push({ html: notesHtml, height: measureHtml(notesHtml) });
      }

      if (options.includeSignatureFooter) {
        const sigHtml = buildSignatureFooterBlock(lang, options.teacherName);
        planBlocks.push({ html: sigHtml, height: measureHtml(sigHtml) });
      }

      paginateBlocks(planLabel, planBlocks);
    }

    // --- PART 2: PRINTABLE QUESTIONS WORKSHEET ---
    if (includeQuestions) {
      const wsLabel = isRtl ? 'ورقة الأسئلة والتقويم · مساحات الإجابة' : 'Questions Worksheet · Writing Spaces';
      const qBlocks: { html: string; height: number }[] = [];

      const wsHeader = buildWorksheetHeaderBlock(project, lang, options, questions.length);
      qBlocks.push({ html: wsHeader, height: measureHtml(wsHeader) });

      if (questions.length > 0) {
        for (let i = 0; i < questions.length; i++) {
          const cardHtml = buildQuestionCardHtml(questions[i], i, lang, options.writingSpaceDensity);
          qBlocks.push({ html: cardHtml, height: measureHtml(cardHtml) });
        }
      } else {
        const emptyBox = `<div class="pp-notes-box">
          <div class="pp-notes-title"><span>${isRtl ? 'مساحة كتابة أسئلة المعلّم' : 'Blank Teacher Questions Space'}</span></div>
          ${buildRuledLinesHtml(8)}
        </div>`;
        qBlocks.push({ html: emptyBox, height: measureHtml(emptyBox) });
      }

      const extraSpace = buildWorksheetFreeSpaceBox(lang, options.writingSpaceDensity);
      qBlocks.push({ html: extraSpace, height: measureHtml(extraSpace) });

      paginateBlocks(wsLabel, qBlocks);

      // --- PART 3: OPTIONAL SEPARATE MODEL ANSWER KEY ---
      if (options.includeAnswerKeyPage && questions.length > 0) {
        const keyLabel = isRtl ? 'نموذج الإجابة الإرشادي (نسخة المعلّم)' : 'Model Answer Key (Teacher Copy)';
        const keyBlocks: { html: string; height: number }[] = [];
        const keyHeader = buildAnswerKeyHeaderBlock(project, lang);
        keyBlocks.push({ html: keyHeader, height: measureHtml(keyHeader) });

        const keyThead = `<thead><tr>
          <th style="width:7%;text-align:center;">#</th>
          <th style="width:35%;">${isRtl ? 'السؤال' : 'Question'}</th>
          <th style="width:28%;">${isRtl ? 'الإجابة النموذجية' : 'Model Answer'}</th>
          <th style="width:30%;">${isRtl ? 'التوضيح' : 'Explanation'}</th>
        </tr></thead>`;
        const keyRows = questions.map((q, idx) => buildAnswerKeyRowHtml(q, idx, lang));

        const chunkSize = 10;
        for (let start = 0; start < keyRows.length; start += chunkSize) {
          const slice = keyRows.slice(start, start + chunkSize);
          const tblHtml = `<table class="pp-table">${keyThead}<tbody>${slice.join('')}</tbody></table>`;
          keyBlocks.push({ html: tblHtml, height: measureHtml(tblHtml) });
        }

        paginateBlocks(keyLabel, keyBlocks);
      }
    }

    measurer.remove();

    const [{ toPng }, { jsPDF }] = await Promise.all([
      import('html-to-image'),
      import('jspdf'),
    ]);
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });
    pdf.setProperties({
      title: `${project.title} — ${isRtl ? 'طباعة احترافية' : 'Professional Print'}`,
      subject: project.subject || '',
      author: options.teacherName?.trim() || 'Smart Teacher AI',
      creator: 'Smart Teacher AI',
    });

    const totalPages = pages.length;
    const wmConfig = options.watermark ?? loadSavedPdfWatermarkConfig();
    const wmText = resolvePdfWatermarkText(wmConfig, {
      schoolName: options.schoolName,
      teacherName: options.teacherName,
      lang,
    });
    const wmOverlayHtml = buildPdfWatermarkOverlayHtml(wmText, {
      strength: wmConfig.strength,
      fixedForPrint: false,
    });

    for (let pIdx = 0; pIdx < totalPages; pIdx++) {
      const pg = pages[pIdx];
      const pageEl = document.createElement('div');
      pageEl.className = 'pp-root';
      pageEl.style.position = 'relative';
      pageEl.style.width = `${pageW}px`;
      pageEl.style.height = `${pageH}px`;
      pageEl.style.padding = `${padY}px ${padX}px`;
      pageEl.style.display = 'flex';
      pageEl.style.flexDirection = 'column';
      pageEl.style.justifyContent = 'space-between';
      pageEl.style.background = '#FFFFFF';
      pageEl.style.overflow = 'hidden';

      const counterText = isRtl
        ? `صفحة ${pIdx + 1} من ${totalPages}`
        : `Page ${pIdx + 1} of ${totalPages}`;

      pageEl.innerHTML = `
        ${wmOverlayHtml}
        <div>${pg.blocks.join('')}</div>
        <div class="pp-page-footer">
          <span>${escapeHtml(`${pg.sectionLabel} · ${project.title}`)}</span>
          <strong class="pp-num">${escapeHtml(counterText)}</strong>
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

      if (pIdx > 0) {
        pdf.addPage('a4', 'portrait');
      }
      pdf.addImage(imgData, 'PNG', 0, 0, 210, 297, undefined, 'FAST');
    }

    const safeTitle = (project.title || 'lesson')
      .replace(/[^\w\u0600-\u06FF-]+/g, '_')
      .slice(0, 55);
    const suffix =
      options.scope === 'both'
        ? 'pro_print_plan_and_questions'
        : options.scope === 'plan_only'
        ? 'pro_print_plan'
        : 'pro_print_questions';
    pdf.save(`${safeTitle}_${suffix}.pdf`);
    return { totalPages };
  } finally {
    host.remove();
  }
}
