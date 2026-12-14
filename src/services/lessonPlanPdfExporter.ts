import type { AppLanguage, LessonProject, OfficialPrepTableRow } from '../types/lesson';
import { resolveOfficialPrepForm } from '../utils/officialPrepHelper';
import {
  buildPdfWatermarkOverlayHtml,
  getPdfWatermarkStyles,
  loadSavedPdfWatermarkConfig,
  resolvePdfWatermarkText,
  type PdfWatermarkConfig,
} from './pdfWatermarkService';
import {
  loadLessonPrintBranding,
  type LessonPlanBrandingConfig,
} from './lessonPlanBrandingService';
import { getDocumentExportTemplate } from './documentExportTemplates';
import { printHtmlViaHiddenIframe } from './pdfPrintCore';

export interface LessonPlanPdfOptions {
  orientation: 'landscape' | 'portrait';
  includeWarmup: boolean;
  includeHomeworkAndNotes: boolean;
  includeDifferentiationAndClosure: boolean;
  includeSignatureFooter: boolean;
  teacherName?: string;
  schoolName?: string;
  schoolLogoUrl?: string;
  watermark?: PdfWatermarkConfig;
  branding?: LessonPlanBrandingConfig;
}

export const DEFAULT_LESSON_PLAN_PDF_OPTIONS: LessonPlanPdfOptions = {
  orientation: 'landscape',
  includeWarmup: true,
  includeHomeworkAndNotes: true,
  includeDifferentiationAndClosure: false,
  includeSignatureFooter: true,
};

function resolveEffectiveBranding(
  branding: LessonPlanBrandingConfig | undefined,
  fallbackSchoolName?: string
): LessonPlanBrandingConfig {
  return branding ? { ...branding } : loadLessonPrintBranding(fallbackSchoolName);
}

function getSafePrintLogoSrc(
  branding: LessonPlanBrandingConfig,
  fallbackLogoUrl?: string
): string | null {
  if (!branding.showSchoolLogo) return null;
  const candidate = (branding.customLogoDataUrl || fallbackLogoUrl || '').trim();
  if (!candidate) return null;
  if (
    /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(candidate) ||
    /^(https:\/\/|\/assets\/)/i.test(candidate)
  ) {
    return candidate;
  }
  return null;
}

function resolvePageMarginMm(branding: LessonPlanBrandingConfig): string {
  if (branding.marginPreset === 'compact') return '7mm';
  if (branding.marginPreset === 'wide') return '14mm';
  return '10mm';
}

function formatTodayPrintDate(lang: AppLanguage): string {
  try {
    return new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function buildSchoolBrandHeaderHtml(
  lang: AppLanguage,
  branding: LessonPlanBrandingConfig,
  fallbackSchoolName?: string,
  fallbackLogoUrl?: string,
  lessonDate?: string
): string {
  if (!branding.showCustomHeader) return '';
  const school = (branding.schoolName || fallbackSchoolName || '').trim();
  const dept = branding.departmentName.trim();
  const year = branding.academicYear.trim();
  const tagline = branding.headerTagline.trim();
  const logoSrc = getSafePrintLogoSrc(branding, fallbackLogoUrl);
  const showDate = branding.showDateInHeader === true;
  const resolvedDate = (lessonDate || '').trim() || formatTodayPrintDate(lang);

  if (!school && !dept && !year && !tagline && !logoSrc && !showDate) return '';

  const isRtl = lang === 'ar';
  const alignClass =
    branding.headerAlignment === 'center'
      ? ' lp-school-header--center'
      : branding.headerAlignment === 'start'
      ? ' lp-school-header--start'
      : '';

  const metaBadgesHtml =
    year || showDate
      ? `<div class="lp-school-meta-group">
          ${
            year
              ? `<div class="lp-school-year">
                  <span>${isRtl ? 'العام الدراسي' : 'Academic Year'}</span>
                  <strong class="lp-mono">${escapeHtml(year)}</strong>
                </div>`
              : ''
          }
          ${
            showDate
              ? `<div class="lp-school-year">
                  <span>${isRtl ? 'التاريخ' : 'Date'}</span>
                  <strong class="lp-mono">${escapeHtml(resolvedDate)}</strong>
                </div>`
              : ''
          }
        </div>`
      : '';

  return `
    <div class="lp-school-header${alignClass}">
      <div class="lp-school-header-main">
        ${
          logoSrc
            ? `<img src="${escapeHtml(logoSrc)}" alt="${escapeHtml(school || 'School Logo')}" referrerpolicy="no-referrer" class="lp-school-logo" />`
            : ''
        }
        <div class="lp-school-identity">
          ${school ? `<div class="lp-school-name">${escapeHtml(school)}</div>` : ''}
          ${dept ? `<div class="lp-school-dept">${escapeHtml(dept)}</div>` : ''}
          ${tagline ? `<div class="lp-school-tagline">${escapeHtml(tagline)}</div>` : ''}
        </div>
      </div>
      ${metaBadgesHtml}
    </div>
  `;
}

function buildCustomPrintFooterHtml(
  lang: AppLanguage,
  branding: LessonPlanBrandingConfig,
  fallbackBrandLabel: string,
  pageCounterText?: string,
  teacherName?: string
): string {
  const showTeacher = branding.showTeacherInFooter === true && Boolean(teacherName?.trim());
  const showPrintDate = branding.showPrintDateInFooter === true;
  if (!branding.showCustomFooter && !branding.showPageNumbers && !showTeacher && !showPrintDate) {
    return '';
  }

  const isRtl = lang === 'ar';
  const school = branding.schoolName.trim();
  const customFooter = branding.footerText.trim();
  const leftParts: string[] = [];

  if (branding.showCustomFooter) {
    leftParts.push(customFooter || (school ? `${school} · ${fallbackBrandLabel}` : fallbackBrandLabel));
  }
  if (showTeacher && teacherName?.trim()) {
    leftParts.push(`${isRtl ? 'إعداد:' : 'Prepared by:'} ${teacherName.trim()}`);
  }
  if (showPrintDate) {
    leftParts.push(`${isRtl ? 'تاريخ الطباعة:' : 'Printed:'} ${formatTodayPrintDate(lang)}`);
  }

  const leftText = leftParts.join(' · ');
  const rightText = branding.showPageNumbers && pageCounterText ? pageCounterText : '';
  if (!leftText && !rightText) return '';

  const centerClass = branding.footerAlignment === 'center' ? ' lp-page-footer--center' : '';

  return `
    <div class="lp-page-footer${centerClass}">
      <span>${escapeHtml(leftText)}</span>
      ${rightText ? `<strong class="lp-mono">${escapeHtml(rightText)}</strong>` : '<span></span>'}
    </div>
  `;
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

function getColumnWidths(orientation: 'landscape' | 'portrait'): number[] {
  // Sums to 100%
  return orientation === 'landscape'
    ? [16, 11, 24, 18, 11, 6, 14]
    : [17, 11, 23, 17, 11, 7, 14];
}

function buildHeaderAndMetaHtml(
  project: LessonProject,
  lang: AppLanguage,
  options: LessonPlanPdfOptions
): string {
  const isRtl = lang === 'ar';
  const prep = resolveOfficialPrepForm(project, options.teacherName);
  const totalMinutes = prep.rows.reduce((sum, r) => sum + (Number(r.minutes) || 0), 0);
  const timingMatch = totalMinutes === prep.durationMinutes;

  const gradeText = [project.stage, prep.grade || project.grade].filter(Boolean).join(' · ') || '—';
  const dateText = prep.date?.trim() ? prep.date : '.... / .... / ........';
  const semesterText = project.semester?.trim() || '';
  const teacherDisplay = options.teacherName?.trim() || prep.teacherName?.trim() || '';

  const branding = resolveEffectiveBranding(options.branding, options.schoolName);
  const schoolBrandStrip = buildSchoolBrandHeaderHtml(
    lang,
    branding,
    options.schoolName,
    options.schoolLogoUrl,
    prep.date?.trim()
  );
  const eyebrowSchool = (branding.schoolName || options.schoolName || '').trim();

  return `
    ${schoolBrandStrip}
    <div class="lp-banner">
      <div>
        <div class="lp-eyebrow">${escapeHtml(
          eyebrowSchool
            ? `${eyebrowSchool} · ${isRtl ? 'نموذج تحضير رسمي' : 'OFFICIAL LESSON PLAN'}`
            : isRtl
            ? 'المعلّم الذكي · SMART TEACHER AI'
            : 'SMART TEACHER AI · OFFICIAL LESSON PLAN'
        )}</div>
        <h1 class="lp-title">${isRtl ? 'نموذج تحضير الدرس المعتمد' : 'Official Lesson Preparation Plan'}</h1>
        <div class="lp-subtitle">${escapeHtml(prep.lessonTitle || project.title)}</div>
      </div>
      <div class="lp-banner-right">
        <div class="lp-duration-box">
          <span class="lp-duration-label">${isRtl ? 'مدة الحصة' : 'Duration'}</span>
          <span class="lp-duration-val">${prep.durationMinutes} ${isRtl ? 'دقيقة' : 'min'}</span>
        </div>
        ${semesterText ? `<div class="lp-semester">${escapeHtml(semesterText)}</div>` : ''}
      </div>
    </div>

    <table class="lp-meta-table">
      <tbody>
        <tr>
          <td style="width:24%;">
            <div class="lp-meta-label">${isRtl ? 'المادة الدراسية' : 'Subject'}</div>
            <div class="lp-meta-val">${escapeHtml(prep.subject || project.subject || '—')}</div>
          </td>
          <td style="width:32%;">
            <div class="lp-meta-label">${isRtl ? 'عنوان الدرس' : 'Lesson Title'}</div>
            <div class="lp-meta-val">${escapeHtml(prep.lessonTitle || project.title)}</div>
          </td>
          <td style="width:24%;">
            <div class="lp-meta-label">${isRtl ? 'المرحلة والصف' : 'Stage & Grade'}</div>
            <div class="lp-meta-val">${escapeHtml(gradeText)}</div>
          </td>
          <td style="width:20%;">
            <div class="lp-meta-label">${isRtl ? 'التاريخ' : 'Date'}</div>
            <div class="lp-meta-val lp-mono">${escapeHtml(dateText)}</div>
          </td>
        </tr>
        <tr>
          <td colspan="2" class="lp-meta-sub">
            <span class="lp-meta-label-inline">${isRtl ? 'مستوى التفكير (تصنيف بلوم):' : 'Bloom Taxonomy Level:'}</span>
            <span class="lp-meta-sub-val">${escapeHtml(prep.thinkingLevel || '—')}</span>
          </td>
          <td class="lp-meta-sub">
            <span class="lp-meta-label-inline">${isRtl ? 'توزيع الوقت:' : 'Time Balance:'}</span>
            <span class="lp-meta-sub-val ${timingMatch ? 'lp-ok' : 'lp-warn'}">
              ${totalMinutes} / ${prep.durationMinutes} ${isRtl ? 'دقيقة' : 'min'}
            </span>
          </td>
          <td class="lp-meta-sub">
            <span class="lp-meta-label-inline">${isRtl ? 'المعلّم/ـة:' : 'Teacher:'}</span>
            <span class="lp-meta-sub-val">${escapeHtml(teacherDisplay || '..................')}</span>
          </td>
        </tr>
      </tbody>
    </table>
  `;
}

function buildWarmupHtml(project: LessonProject, lang: AppLanguage): string {
  const isRtl = lang === 'ar';
  const warmUp = project.lessonPlan?.warmUp;
  const prior = project.lessonPlan?.priorKnowledge;
  const hook = warmUp?.hook?.trim() || '';
  const teacherPrompt = warmUp?.teacherPrompt?.trim() || '';
  const priorQs = (prior?.questions || []).filter((q) => q && q.trim());

  if (!hook && !teacherPrompt && priorQs.length === 0) return '';

  return `
    <div class="lp-card">
      <div class="lp-card-head">${isRtl ? 'التهيئة الحافزة وربط المعرفة السابقة' : 'Warm-Up Hook & Prior Knowledge'}</div>
      <div class="lp-card-body lp-two-col">
        <div>
          <div class="lp-sub-head">${isRtl ? 'سؤال التهيئة والتمهيد' : 'Opening Hook'}${warmUp?.minutes ? ` (${warmUp.minutes} ${isRtl ? 'د' : 'm'})` : ''}</div>
          <div class="lp-text">${formatMultilineHtml(hook || '—')}</div>
          ${teacherPrompt ? `<div class="lp-muted" style="margin-top:4px;">${isRtl ? 'توجيه المعلم: ' : 'Teacher Prompt: '}${escapeHtml(teacherPrompt)}</div>` : ''}
        </div>
        <div>
          <div class="lp-sub-head">${isRtl ? 'أسئلة تنشيط المعرفة السابقة' : 'Prior Knowledge Prompts'}</div>
          ${
            priorQs.length > 0
              ? `<ul class="lp-list">${priorQs.slice(0, 3).map((q) => `<li>${escapeHtml(q)}</li>`).join('')}</ul>`
              : prior?.connectionNote
              ? `<div class="lp-text">${escapeHtml(prior.connectionNote)}</div>`
              : `<div class="lp-muted">—</div>`
          }
        </div>
      </div>
    </div>
  `;
}

function buildPrepTableHeadHtml(lang: AppLanguage, orientation: 'landscape' | 'portrait'): string {
  const isRtl = lang === 'ar';
  const widths = getColumnWidths(orientation);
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
        'Lesson Objectives',
        'Method',
        'Steps & Activities',
        'Examples, Stories & Citations',
        'Aids & Documents',
        'Time',
        'Assessment',
      ];

  return `
    <thead>
      <tr>
        ${headers
          .map(
            (h, idx) =>
              `<th style="width:${widths[idx]}%;${idx === 5 ? 'text-align:center;' : ''}">${escapeHtml(h)}</th>`
          )
          .join('')}
      </tr>
    </thead>
  `;
}

function buildPrepRowHtml(
  row: OfficialPrepTableRow,
  idx: number,
  lang: AppLanguage
): string {
  const isRtl = lang === 'ar';
  const altClass = idx % 2 === 1 ? 'lp-row-alt' : '';

  return `
    <tr class="${altClass}">
      <td>
        <div class="lp-obj-head">
          <span class="lp-obj-num">#${idx + 1}</span>
          ${row.bloomLevel ? `<span class="lp-bloom">${escapeHtml(row.bloomLevel)}</span>` : ''}
        </div>
        <div class="lp-obj-text">${formatMultilineHtml(row.objective)}</div>
      </td>
      <td>${formatMultilineHtml(row.method)}</td>
      <td>${formatMultilineHtml(row.stepsAndActivities)}</td>
      <td>${formatMultilineHtml(row.examplesAndCitations)}</td>
      <td>${formatMultilineHtml(row.aidsAndDocuments)}</td>
      <td style="text-align:center;vertical-align:middle;">
        <div class="lp-time-val">${row.minutes}</div>
        <div class="lp-time-unit">${isRtl ? 'دقيقة' : 'min'}</div>
      </td>
      <td>${formatMultilineHtml(row.assessment)}</td>
    </tr>
  `;
}

function buildPrepTotalRowHtml(project: LessonProject, lang: AppLanguage): string {
  const isRtl = lang === 'ar';
  const prep = resolveOfficialPrepForm(project);
  const totalMinutes = prep.rows.reduce((sum, r) => sum + (Number(r.minutes) || 0), 0);
  const timingMatch = totalMinutes === prep.durationMinutes;

  return `
    <tr class="lp-total-row">
      <td colspan="5">${isRtl ? 'مجموع أوقات جدول التحضير المعتمد' : 'Total Preparation Table Time'}</td>
      <td style="text-align:center;">
        <span class="${timingMatch ? 'lp-ok' : 'lp-warn'}">${totalMinutes} ${isRtl ? 'د' : 'm'}</span>
      </td>
      <td style="font-size:10px;">
        ${
          timingMatch
            ? isRtl
              ? `مطابق لمدة الحصة (${prep.durationMinutes} د)`
              : `Exact match (${prep.durationMinutes} min)`
            : isRtl
            ? `المدة المستهدفة: ${prep.durationMinutes} د`
            : `Target duration: ${prep.durationMinutes} min`
        }
      </td>
    </tr>
  `;
}

function buildHomeworkAndNotesHtml(project: LessonProject, lang: AppLanguage): string {
  const isRtl = lang === 'ar';
  const prep = resolveOfficialPrepForm(project);
  const hw = prep.homeworkActivities.map((s) => s.trim()).filter(Boolean);
  const notes = prep.teacherNotes.map((s) => s.trim()).filter(Boolean);

  return `
    <div class="lp-two-col lp-closing-grid">
      <div class="lp-card" style="margin-bottom:0;">
        <div class="lp-card-head">${isRtl ? '1. الأنشطة البيتية' : '1. Homework Activities'}</div>
        <div class="lp-card-body">
          ${
            hw.length > 0
              ? `<ol class="lp-list lp-ol">${hw.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ol>`
              : `<div class="lp-muted">${isRtl ? 'لا توجد أنشطة بيتية محددة.' : 'No homework tasks specified.'}</div>`
          }
        </div>
      </div>
      <div class="lp-card" style="margin-bottom:0;">
        <div class="lp-card-head">${isRtl ? '2. ملاحظات المعلم والتوجيهات التنفيذية' : '2. Teacher Notes & Implementation Guidance'}</div>
        <div class="lp-card-body">
          ${
            notes.length > 0
              ? `<ol class="lp-list lp-ol">${notes.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ol>`
              : `<div class="lp-muted">${isRtl ? 'لا توجد ملاحظات إضافية.' : 'No additional notes.'}</div>`
          }
        </div>
      </div>
    </div>
  `;
}

function buildDifferentiationAndClosureHtml(project: LessonProject, lang: AppLanguage): string {
  const isRtl = lang === 'ar';
  const strategies = (project.lessonPlan?.strategies || []).filter((s) => s && s.trim());
  const realLife = (project.lessonPlan?.realLifeApplications || []).filter((s) => s && s.trim());
  const criticalQs = (project.lessonPlan?.criticalQuestions || []).filter((c) => c?.question?.trim());
  const summative = (project.lessonPlan?.summativeAssessment || []).filter((s) => s && s.trim());

  if (strategies.length === 0 && realLife.length === 0 && criticalQs.length === 0 && summative.length === 0) {
    return '';
  }

  return `
    <div class="lp-two-col lp-closing-grid">
      <div class="lp-card" style="margin-bottom:0;">
        <div class="lp-card-head">${isRtl ? 'إستراتيجيات التدريس والتطبيقات الحياتية' : 'Teaching Strategies & Real-Life Applications'}</div>
        <div class="lp-card-body lp-diff-stack">
          ${
            strategies.length > 0
              ? `<div><strong>${isRtl ? 'الإستراتيجيات:' : 'Strategies:'}</strong> ${escapeHtml(strategies.join(' · '))}</div>`
              : ''
          }
          ${
            realLife.length > 0
              ? `<div><strong>${isRtl ? 'التطبيقات الحياتية:' : 'Real-Life Links:'}</strong><ul class="lp-list" style="margin-top:3px;">${realLife
                  .slice(0, 3)
                  .map((item) => `<li>${escapeHtml(item)}</li>`)
                  .join('')}</ul></div>`
              : ''
          }
        </div>
      </div>
      <div class="lp-card" style="margin-bottom:0;">
        <div class="lp-card-head">${isRtl ? 'أسئلة التفكير الناقد والتقويم الختامي' : 'Critical Thinking & Summative Assessment'}</div>
        <div class="lp-card-body lp-diff-stack">
          ${
            criticalQs.length > 0
              ? `<div><strong>${isRtl ? 'التفكير الناقد:' : 'Critical Questions:'}</strong><ul class="lp-list" style="margin-top:3px;">${criticalQs
                  .slice(0, 2)
                  .map((c) => `<li>${escapeHtml(c.question)}</li>`)
                  .join('')}</ul></div>`
              : ''
          }
          ${
            summative.length > 0
              ? `<div><strong>${isRtl ? 'التقويم الختامي:' : 'Summative Checks:'}</strong><ul class="lp-list" style="margin-top:3px;">${summative
                  .slice(0, 2)
                  .map((q) => `<li>${escapeHtml(q)}</li>`)
                  .join('')}</ul></div>`
              : ''
          }
        </div>
      </div>
    </div>
  `;
}

function buildSignatureFooterHtml(lang: AppLanguage, teacherName?: string): string {
  const isRtl = lang === 'ar';
  return `
    <div class="lp-signatures">
      <div class="lp-sig-box">
        <div class="lp-sig-label">${isRtl ? 'إعداد المعلّم/ـة' : 'Prepared By (Teacher)'}</div>
        <div class="lp-sig-name">${escapeHtml(teacherName?.trim() || '................................')}</div>
        <div class="lp-sig-line">${isRtl ? 'التوقيع: ..........................' : 'Signature: ......................'}</div>
      </div>
      <div class="lp-sig-box">
        <div class="lp-sig-label">${isRtl ? 'اعتماد المشرف التربوي / منسّق المادة' : 'Subject Coordinator / Supervisor'}</div>
        <div class="lp-sig-name">................................</div>
        <div class="lp-sig-line">${isRtl ? 'التوقيع: ..........................' : 'Signature: ......................'}</div>
      </div>
      <div class="lp-sig-box">
        <div class="lp-sig-label">${isRtl ? 'مدير/ـة المدرسة' : 'School Principal'}</div>
        <div class="lp-sig-name">................................</div>
        <div class="lp-sig-line">${isRtl ? 'التاريخ والختم: .... / .... / ........' : 'Date & Stamp: .... / .... / ........'}</div>
      </div>
    </div>
  `;
}

function getScopedStyles(
  lang: AppLanguage,
  orientation: 'landscape' | 'portrait',
  branding?: LessonPlanBrandingConfig
): string {
  const isRtl = lang === 'ar';
  const fontStack = isRtl
    ? "'Tajawal', 'Cairo', 'Segoe UI', Tahoma, Arial, sans-serif"
    : "'Plus Jakarta Sans', 'Segoe UI', Arial, sans-serif";
  const headingFont = isRtl
    ? "'Cairo', 'Tajawal', 'Segoe UI', Tahoma, Arial, sans-serif"
    : "'Plus Jakarta Sans', 'Segoe UI', Arial, sans-serif";
  const baseFontSize = orientation === 'landscape' ? '11.2px' : '10.2px';
  const cellPad = orientation === 'landscape' ? '6px 7px' : '5px 5px';
  const isInkSaver = branding?.printTheme === 'ink_saver';
  const docTemplate = getDocumentExportTemplate(branding?.exportTemplate);
  const isModern = !isInkSaver && docTemplate.family === 'modern';
  const c = docTemplate.colors;

  const brandPrimary = isInkSaver
    ? '#0F172A'
    : isModern
    ? `#${c.primary}`
    : branding?.brandColor || `#${c.primary}`;
  const brandSecondary = isInkSaver ? '#0F172A' : `#${c.secondary}`;
  const brandAccent = isInkSaver ? '#334155' : `#${c.accent}`;
  const bannerBg = isInkSaver ? '#FFFFFF' : isModern ? c.bannerGradientCss : brandPrimary;
  const bannerText = isInkSaver ? '#0F172A' : '#FFFFFF';
  const bannerSub = isInkSaver ? '#334155' : `#${c.bannerSubtext}`;
  const bannerEyebrow = isInkSaver ? '#475569' : `#${c.bannerEyebrow}`;
  const bannerBorder = isInkSaver ? '2px solid #0F172A' : 'none';
  const metaBg = isInkSaver ? '#FFFFFF' : `#${c.metaFill}`;
  const metaSubBg = isInkSaver ? '#F8FAFC' : `#${c.metaSubFill}`;
  const metaBorderColor = isInkSaver ? '#334155' : `#${c.metaBorder}`;
  const tableHeadBg = isInkSaver ? '#F1F5F9' : isModern ? `#${c.tableHeaderFill}` : brandPrimary;
  const tableHeadText = isInkSaver ? '#0F172A' : '#FFFFFF';
  const tableHeadBorder = isInkSaver ? '#0F172A' : `#${c.tableHeaderBorder}`;
  const tableBorderColor = isInkSaver ? '#94A3B8' : `#${c.tableBorder}`;
  const rowAltBg = isInkSaver ? '#F8FAFC' : `#${c.rowAltFill}`;
  const cardHeadBg = isInkSaver ? '#F1F5F9' : `#${c.cardHeaderFill}`;
  const cardHeadText = isInkSaver ? '#0F172A' : `#${c.cardHeaderText}`;
  const cardBorderColor = isInkSaver ? '#94A3B8' : `#${c.cardBorder}`;
  const bloomBg = isInkSaver ? '#F8FAFC' : `#${c.badgeBg}`;
  const bloomBorder = isInkSaver ? '#64748B' : `#${c.badgeBorder}`;
  const bloomText = isInkSaver ? '#0F172A' : `#${c.badgeText}`;
  const totalBg = isInkSaver ? '#F1F5F9' : `#${c.totalFill}`;
  const totalBorderColor = isInkSaver ? '#0F172A' : `#${c.totalBorder}`;
  const boxRadius = isModern ? '10px' : '7px';

  return `
    .lp-root, .lp-root * { box-sizing: border-box; }
    .lp-root {
      font-family: ${fontStack};
      color: #0F172A;
      font-size: ${baseFontSize};
      line-height: 1.55;
      background: #FFFFFF;
      direction: ${isRtl ? 'rtl' : 'ltr'};
      text-align: ${isRtl ? 'right' : 'left'};
    }
    .lp-school-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 8px 12px;
      margin-bottom: 8px;
      border: 1px solid ${isInkSaver ? '#0F172A' : cardBorderColor};
      border-top: 3px solid ${brandPrimary};
      border-radius: ${boxRadius};
      background: ${isInkSaver ? '#FFFFFF' : isModern ? metaBg : '#F8FAFC'};
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .lp-school-header--center {
      flex-direction: column;
      justify-content: center;
      text-align: center;
      gap: 6px;
    }
    .lp-school-header--center .lp-school-header-main {
      flex-direction: column;
      justify-content: center;
      text-align: center;
      gap: 6px;
    }
    .lp-school-header--start {
      justify-content: flex-start;
      gap: 14px;
    }
    .lp-school-header-main {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }
    .lp-school-meta-group {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
      flex-wrap: wrap;
      justify-content: center;
    }
    .lp-school-logo {
      width: 42px;
      height: 42px;
      object-fit: contain;
      border-radius: 6px;
      border: 1px solid #E2E8F0;
      background: #FFFFFF;
      padding: 2px;
      flex-shrink: 0;
    }
    .lp-school-identity {
      min-width: 0;
    }
    .lp-school-name {
      font-family: ${headingFont};
      font-size: 13px;
      font-weight: 800;
      color: ${brandPrimary};
      line-height: 1.25;
    }
    .lp-school-dept {
      font-size: 10.5px;
      font-weight: 700;
      color: #334155;
      margin-top: 1px;
    }
    .lp-school-tagline {
      font-size: 9.5px;
      color: #64748B;
      margin-top: 1px;
    }
    .lp-school-year {
      display: inline-flex;
      flex-direction: column;
      align-items: center;
      padding: 4px 10px;
      border-radius: 6px;
      border: 1px solid ${cardBorderColor};
      background: #FFFFFF;
      font-size: 9px;
      color: #64748B;
      flex-shrink: 0;
    }
    .lp-school-year strong {
      font-size: 10.5px;
      color: ${brandPrimary};
      margin-top: 1px;
    }
    .lp-banner {
      background: ${bannerBg};
      color: ${bannerText};
      border: ${bannerBorder};
      padding: ${isModern ? '14px 18px' : '12px 16px'};
      border-radius: ${isModern ? '12px' : '8px'};
      border-bottom: 4px solid ${isInkSaver ? '#0F172A' : isModern ? brandAccent : brandSecondary};
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 14px;
      margin-bottom: 10px;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .lp-eyebrow {
      font-size: 9.5px;
      font-weight: 700;
      color: ${bannerEyebrow};
      letter-spacing: 0.04em;
      margin-bottom: 2px;
    }
    .lp-title {
      margin: 0;
      font-family: ${headingFont};
      font-size: 16.5px;
      font-weight: 800;
      color: ${bannerText};
      line-height: 1.3;
    }
    .lp-subtitle {
      font-size: 12px;
      color: ${bannerSub};
      font-weight: 600;
      margin-top: 2px;
    }
    .lp-banner-right {
      text-align: ${isRtl ? 'left' : 'right'};
      flex-shrink: 0;
    }
    .lp-duration-box {
      display: inline-flex;
      flex-direction: column;
      background: ${isInkSaver ? '#F8FAFC' : isModern ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.1)'};
      border: 1px solid ${isInkSaver ? '#0F172A' : isModern ? 'rgba(255,255,255,0.4)' : 'rgba(198,162,83,0.55)'};
      border-radius: ${isModern ? '8px' : '6px'};
      padding: 4px 10px;
      text-align: center;
    }
    .lp-duration-label {
      font-size: 9px;
      color: ${isInkSaver ? '#475569' : bannerEyebrow};
      font-weight: 700;
    }
    .lp-duration-val {
      font-size: 13px;
      font-weight: 800;
      color: ${isInkSaver ? '#0F172A' : '#FFFFFF'};
    }
    .lp-semester {
      font-size: 10px;
      color: ${isInkSaver ? '#334155' : bannerEyebrow};
      font-weight: 700;
      margin-top: 4px;
    }
    .lp-meta-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 10px;
      table-layout: fixed;
    }
    .lp-meta-table td {
      border: 1px solid ${metaBorderColor};
      background: ${metaBg};
      padding: 6px 9px;
      vertical-align: top;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .lp-meta-table td.lp-meta-sub {
      border-color: ${tableBorderColor};
      background: ${metaSubBg};
      padding: 5px 9px;
    }
    .lp-meta-label {
      font-size: 9.5px;
      font-weight: 700;
      color: ${isModern ? brandPrimary : brandAccent};
      margin-bottom: 2px;
    }
    .lp-meta-val {
      font-size: 11.5px;
      font-weight: 800;
      color: ${isModern ? '#0F172A' : brandPrimary};
    }
    .lp-meta-label-inline {
      font-size: 10px;
      font-weight: 700;
      color: #475569;
      margin-inline-end: 4px;
    }
    .lp-meta-sub-val {
      font-size: 10.5px;
      font-weight: 700;
      color: ${brandPrimary};
    }
    .lp-mono {
      font-family: 'IBM Plex Mono', monospace;
      font-variant-numeric: tabular-nums;
    }
    .lp-ok { color: #15803D; font-weight: 800; }
    .lp-warn { color: #B45309; font-weight: 800; }

    .lp-prep-table {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      margin-bottom: 10px;
    }
    .lp-prep-table thead {
      display: table-header-group;
    }
    .lp-prep-table th {
      background: ${tableHeadBg};
      color: ${tableHeadText};
      font-family: ${headingFont};
      font-weight: 700;
      font-size: 10.5px;
      padding: 7px 6px;
      border: 1px solid ${tableHeadBorder};
      text-align: ${isRtl ? 'right' : 'left'};
      vertical-align: middle;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    ${
      isModern
        ? `.lp-prep-table th:nth-child(6) { background: ${brandSecondary}; border-color: ${brandSecondary}; }`
        : ''
    }
    .lp-prep-table td {
      border: 1px solid ${tableBorderColor};
      padding: ${cellPad};
      vertical-align: top;
      color: #1E293B;
      word-wrap: break-word;
      overflow-wrap: break-word;
    }
    .lp-prep-table tr {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .lp-row-alt td {
      background: ${rowAltBg};
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    ${
      isModern
        ? `.lp-prep-table tbody td:nth-child(6) { background: ${bloomBg}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }`
        : ''
    }
    .lp-obj-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 4px;
      margin-bottom: 4px;
    }
    .lp-obj-num {
      font-family: 'IBM Plex Mono', monospace;
      font-size: 10px;
      font-weight: 800;
      color: ${isModern ? brandSecondary : brandAccent};
    }
    .lp-bloom {
      font-size: 9px;
      font-weight: 700;
      color: ${bloomText};
      background: ${bloomBg};
      border: 1px solid ${bloomBorder};
      border-radius: 4px;
      padding: 1px 5px;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .lp-obj-text {
      font-weight: 700;
      color: ${brandPrimary};
    }
    .lp-time-val {
      font-family: 'IBM Plex Mono', monospace;
      font-size: 12.5px;
      font-weight: 800;
      color: ${isModern ? bloomText : brandPrimary};
    }
    .lp-time-unit {
      font-size: 9px;
      color: #64748B;
    }
    .lp-total-row td {
      background: ${totalBg};
      border: 1px solid ${totalBorderColor};
      font-weight: 800;
      color: ${brandPrimary};
      padding: 6px 8px;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    .lp-card {
      border: 1px solid ${cardBorderColor};
      border-radius: ${boxRadius};
      overflow: hidden;
      margin-bottom: 10px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .lp-card-head {
      background: ${cardHeadBg};
      border-bottom: 1px solid ${cardBorderColor};
      padding: 6px 10px;
      font-family: ${headingFont};
      font-weight: 800;
      font-size: 11px;
      color: ${cardHeadText};
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .lp-card-body {
      padding: 8px 10px;
      background: #FFFFFF;
    }
    .lp-two-col {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }
    .lp-closing-grid {
      margin-bottom: 10px;
    }
    .lp-sub-head {
      font-weight: 800;
      color: ${brandPrimary};
      font-size: 10.5px;
      margin-bottom: 3px;
    }
    .lp-text { color: #1E293B; }
    .lp-muted { color: #64748B; font-size: 10px; }
    .lp-list {
      margin: 0;
      padding-inline-start: 16px;
    }
    .lp-list li {
      margin-bottom: 3px;
      color: #1E293B;
    }
    .lp-list li:last-child { margin-bottom: 0; }
    .lp-diff-stack > div {
      margin-bottom: 4px;
    }
    .lp-diff-stack > div:last-child { margin-bottom: 0; }

    .lp-signatures {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 12px;
      margin-top: 10px;
      padding-top: 8px;
      border-top: 1.5px solid #E2E8F0;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .lp-sig-box {
      background: #F7F9FC;
      border: 1px solid #E2E8F0;
      border-radius: 6px;
      padding: 7px 10px;
      text-align: center;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .lp-sig-label {
      font-size: 10px;
      font-weight: 800;
      color: #0B1F3A;
      margin-bottom: 3px;
    }
    .lp-sig-name {
      font-size: 10.5px;
      font-weight: 700;
      color: #334155;
      margin-bottom: 4px;
    }
    .lp-sig-line {
      font-size: 9.5px;
      color: #64748B;
    }
    .lp-page-footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      border-top: 1px solid #E2E8F0;
      padding-top: 6px;
      margin-top: 8px;
      font-size: 9.5px;
      color: #64748B;
    }
    .lp-page-footer--center {
      flex-direction: column;
      justify-content: center;
      text-align: center;
      gap: 2px;
    }
    .lp-page-footer strong {
      color: #0B1F3A;
    }
    ${getPdfWatermarkStyles(lang)}
  `;
}

/**
 * Builds a complete, standalone printable HTML document for the Official Lesson Plan.
 * Used for direct browser print / vector Save-as-PDF via a sandbox-safe hidden iframe.
 */
export function buildLessonPlanPrintHtml(
  project: LessonProject,
  lang: AppLanguage,
  options: LessonPlanPdfOptions
): string {
  const isRtl = lang === 'ar';
  const prep = resolveOfficialPrepForm(project);
  const pageSize = options.orientation === 'landscape' ? 'A4 landscape' : 'A4 portrait';
  const titleText = `${prep.lessonTitle || project.title} — ${isRtl ? 'خطة تحضير الدرس' : 'Lesson Plan'}`;

  const branding = resolveEffectiveBranding(options.branding, options.schoolName);
  const pageMargin = resolvePageMarginMm(branding);
  const rowsHtml = prep.rows.map((r, i) => buildPrepRowHtml(r, i, lang)).join('');
  const wmConfig = options.watermark ?? loadSavedPdfWatermarkConfig();
  const wmText = resolvePdfWatermarkText(wmConfig, {
    schoolName: branding.schoolName || options.schoolName,
    teacherName: options.teacherName,
    lang,
  });
  const wmHtml = buildPdfWatermarkOverlayHtml(wmText, {
    strength: wmConfig.strength,
    fixedForPrint: true,
  });
  const footerFallback = isRtl
    ? `خطة تحضير الدرس · ${prep.lessonTitle || project.title}`
    : `Official Lesson Plan · ${prep.lessonTitle || project.title}`;
  const teacherForFooter = options.teacherName?.trim() || prep.teacherName?.trim() || '';
  const customFooterHtml = buildCustomPrintFooterHtml(
    lang,
    branding,
    footerFallback,
    branding.showPageNumbers ? (isRtl ? 'نسخة مطبوعة معتمدة' : 'Print-Ready Copy') : undefined,
    teacherForFooter
  );

  return `<!DOCTYPE html>
<html lang="${lang}" dir="${isRtl ? 'rtl' : 'ltr'}">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(titleText)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@600;700;800&family=IBM+Plex+Mono:wght@500;600&family=Plus+Jakarta+Sans:wght@500;600;700&family=Tajawal:wght@400;500;700&display=swap" rel="stylesheet" />
  <style>
    @page {
      size: ${pageSize};
      margin: ${pageMargin};
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #FFFFFF;
    }
    ${getScopedStyles(lang, options.orientation, branding)}
  </style>
</head>
<body>
  <div class="lp-root" style="position:relative;">
    ${wmHtml}
    ${buildHeaderAndMetaHtml(project, lang, { ...options, branding })}
    ${options.includeWarmup ? buildWarmupHtml(project, lang) : ''}
    <table class="lp-prep-table">
      ${buildPrepTableHeadHtml(lang, options.orientation)}
      <tbody>
        ${rowsHtml}
        ${buildPrepTotalRowHtml(project, lang)}
      </tbody>
    </table>
    ${options.includeDifferentiationAndClosure ? buildDifferentiationAndClosureHtml(project, lang) : ''}
    ${options.includeHomeworkAndNotes ? buildHomeworkAndNotesHtml(project, lang) : ''}
    ${options.includeSignatureFooter ? buildSignatureFooterHtml(lang, options.teacherName) : ''}
    ${customFooterHtml}
  </div>
</body>
</html>`;
}

/**
 * Opens the browser's print / vector Save-as-PDF dialog targeting ONLY the formatted lesson plan
 * inside a sandbox-safe hidden iframe (never uses window.open).
 */
export function printLessonPlanPdf(
  project: LessonProject,
  lang: AppLanguage,
  options: LessonPlanPdfOptions
): void {
  const html = buildLessonPlanPrintHtml(project, lang, options);
  printHtmlViaHiddenIframe(html, { fontWaitMs: 1200, printDelayMs: 120, cleanupDelayMs: 1500 });
}

/**
 * Generates and directly downloads a multi-page, row-safe, formatted A4 PDF file (.pdf)
 * with full Arabic RTL shaping & Quranic diacritics preserved via SVG foreignObject rendering.
 */
export async function downloadLessonPlanPdf(
  project: LessonProject,
  lang: AppLanguage,
  options: LessonPlanPdfOptions
): Promise<void> {
  const isRtl = lang === 'ar';
  const prep = resolveOfficialPrepForm(project);
  const isLandscape = options.orientation === 'landscape';

  // Exact 96dpi A4 canvas dimensions
  const pageW = isLandscape ? 1122 : 794;
  const pageH = isLandscape ? 794 : 1122;
  const padX = 34;
  const padY = 30;
  const contentW = pageW - padX * 2;
  const footerReserve = 30;
  const maxBodyH = pageH - padY * 2 - footerReserve;

  // Ensure document webfonts are ready before measurement and capture
  if (document.fonts && typeof document.fonts.ready?.then === 'function') {
    await Promise.race([
      document.fonts.ready,
      new Promise((resolve) => window.setTimeout(resolve, 1500)),
    ]);
  }

  // Hidden offscreen staging host (zero Tailwind classes, pure hex CSS)
  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-16000px';
  host.style.top = '0';
  host.style.width = `${pageW}px`;
  host.style.zIndex = '-1';
  host.style.pointerEvents = 'none';
  host.style.background = '#FFFFFF';
  document.body.appendChild(host);

  const branding = resolveEffectiveBranding(options.branding, options.schoolName);
  try {
    const styleEl = document.createElement('style');
    styleEl.textContent = getScopedStyles(lang, options.orientation, branding);
    host.appendChild(styleEl);

    // 1. Measure logical blocks inside a container of exact printable width
    const measurer = document.createElement('div');
    measurer.className = 'lp-root';
    measurer.style.width = `${contentW}px`;
    host.appendChild(measurer);

    const measureHtmlBlock = (html: string): number => {
      if (!html.trim()) return 0;
      const wrapper = document.createElement('div');
      wrapper.innerHTML = html;
      measurer.appendChild(wrapper);
      const h = Math.ceil(wrapper.getBoundingClientRect().height);
      wrapper.remove();
      return h;
    };

    const headerHtml = buildHeaderAndMetaHtml(project, lang, options);
    const warmupHtml = options.includeWarmup ? buildWarmupHtml(project, lang) : '';
    const diffClosureHtml = options.includeDifferentiationAndClosure
      ? buildDifferentiationAndClosureHtml(project, lang)
      : '';
    const hwNotesHtml = options.includeHomeworkAndNotes
      ? buildHomeworkAndNotesHtml(project, lang)
      : '';
    const sigHtml = options.includeSignatureFooter
      ? buildSignatureFooterHtml(lang, options.teacherName)
      : '';

    const tableHeadHtml = buildPrepTableHeadHtml(lang, options.orientation);
    const rowHtmlList = prep.rows.map((row, idx) => buildPrepRowHtml(row, idx, lang));
    const totalRowHtml = buildPrepTotalRowHtml(project, lang);

    // Measure table header + individual rows inside a real table with identical widths
    const tableMeasureWrap = document.createElement('div');
    tableMeasureWrap.innerHTML = `<table class="lp-prep-table">${tableHeadHtml}<tbody>${rowHtmlList.join('')}${totalRowHtml}</tbody></table>`;
    measurer.appendChild(tableMeasureWrap);
    const theadH = Math.ceil(
      tableMeasureWrap.querySelector('thead')?.getBoundingClientRect().height || 34
    );
    const tbodyTrs = Array.from(tableMeasureWrap.querySelectorAll('tbody > tr'));
    const rowHeights = tbodyTrs.slice(0, rowHtmlList.length).map((tr) => Math.ceil(tr.getBoundingClientRect().height));
    const totalRowH = Math.ceil(
      tbodyTrs[rowHtmlList.length]?.getBoundingClientRect().height || 34
    );
    tableMeasureWrap.remove();

    const headerH = measureHtmlBlock(headerHtml);
    const warmupH = measureHtmlBlock(warmupHtml);
    const diffClosureH = measureHtmlBlock(diffClosureHtml);
    const hwNotesH = measureHtmlBlock(hwNotesHtml);
    const sigH = measureHtmlBlock(sigHtml);

    measurer.remove();

    // 2. Paginate cleanly without slicing any table row or closing card
    interface PagePlan {
      blocksBeforeTable: string[];
      tableRows: string[];
      includeTotalRow: boolean;
      blocksAfterTable: string[];
    }

    const pages: PagePlan[] = [];
    let current: PagePlan = {
      blocksBeforeTable: [headerHtml],
      tableRows: [],
      includeTotalRow: false,
      blocksAfterTable: [],
    };
    let usedH = headerH + 6;

    const pushCurrentPage = () => {
      pages.push(current);
      current = {
        blocksBeforeTable: [],
        tableRows: [],
        includeTotalRow: false,
        blocksAfterTable: [],
      };
      usedH = 0;
    };

    if (warmupHtml) {
      if (usedH + warmupH + 8 > maxBodyH && usedH > 0) {
        pushCurrentPage();
      }
      current.blocksBeforeTable.push(warmupHtml);
      usedH += warmupH + 8;
    }

    // Place official 7-column preparation table rows
    for (let i = 0; i < rowHtmlList.length; i++) {
      const rH = rowHeights[i] || 60;
      const needsHeader = current.tableRows.length === 0;
      const needed = (needsHeader ? theadH + 10 : 0) + rH;

      if (usedH + needed > maxBodyH && (current.tableRows.length > 0 || current.blocksBeforeTable.length > 0)) {
        pushCurrentPage();
      }

      if (current.tableRows.length === 0) {
        usedH += theadH + 10;
      }
      current.tableRows.push(rowHtmlList[i]);
      usedH += rH;
    }

    // Place Total Time footer row
    if (usedH + totalRowH + 6 > maxBodyH && current.tableRows.length > 0) {
      pushCurrentPage();
      usedH += theadH + 10;
    }
    current.includeTotalRow = true;
    usedH += totalRowH + 10;

    // Place closing blocks (Differentiation/Closure, Homework/Notes, Signatures)
    const afterBlocks: { html: string; height: number }[] = [
      { html: diffClosureHtml, height: diffClosureH },
      { html: hwNotesHtml, height: hwNotesH },
      { html: sigHtml, height: sigH },
    ].filter((b) => b.html.trim().length > 0);

    for (const blk of afterBlocks) {
      if (usedH + blk.height + 10 > maxBodyH && usedH > 0) {
        pushCurrentPage();
      }
      current.blocksAfterTable.push(blk.html);
      usedH += blk.height + 10;
    }

    pages.push(current);

    // 3. Dynamically load PDF rendering engines and render each discrete A4 page
    const [{ toPng }, { jsPDF }] = await Promise.all([
      import('html-to-image'),
      import('jspdf'),
    ]);
    const pdf = new jsPDF({
      orientation: isLandscape ? 'landscape' : 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });
    pdf.setProperties({
      title: `${prep.lessonTitle || project.title} — ${isRtl ? 'خطة تحضير الدرس' : 'Official Lesson Plan'}`,
      subject: prep.subject || project.subject || '',
      author: options.teacherName?.trim() || 'Smart Teacher AI',
      creator: 'Smart Teacher AI',
    });
    const pdfW = isLandscape ? 297 : 210;
    const pdfH = isLandscape ? 210 : 297;

    const totalPages = pages.length;
    const footerBrand = isRtl
      ? `المعلّم الذكي · ${prep.lessonTitle || project.title}`
      : `SMART TEACHER AI · ${prep.lessonTitle || project.title}`;
    const wmConfig = options.watermark ?? loadSavedPdfWatermarkConfig();
    const wmText = resolvePdfWatermarkText(wmConfig, {
      schoolName: branding.schoolName || options.schoolName,
      teacherName: options.teacherName,
      lang,
    });
    const wmOverlayHtml = buildPdfWatermarkOverlayHtml(wmText, {
      strength: wmConfig.strength,
      fixedForPrint: false,
    });

    for (let pIdx = 0; pIdx < totalPages; pIdx++) {
      const plan = pages[pIdx];
      const pageEl = document.createElement('div');
      pageEl.className = 'lp-root';
      pageEl.style.position = 'relative';
      pageEl.style.width = `${pageW}px`;
      pageEl.style.height = `${pageH}px`;
      pageEl.style.padding = `${padY}px ${padX}px`;
      pageEl.style.display = 'flex';
      pageEl.style.flexDirection = 'column';
      pageEl.style.justifyContent = 'space-between';
      pageEl.style.background = '#FFFFFF';
      pageEl.style.overflow = 'hidden';

      const tableMarkup =
        plan.tableRows.length > 0 || plan.includeTotalRow
          ? `<table class="lp-prep-table">
              ${tableHeadHtml}
              <tbody>
                ${plan.tableRows.join('')}
                ${plan.includeTotalRow ? totalRowHtml : ''}
              </tbody>
            </table>`
          : '';

      const pageCounterText = isRtl
        ? `صفحة ${pIdx + 1} من ${totalPages}`
        : `Page ${pIdx + 1} of ${totalPages}`;
      const pageFooterHtml = buildCustomPrintFooterHtml(
        lang,
        branding,
        footerBrand,
        pageCounterText,
        options.teacherName?.trim() || prep.teacherName?.trim() || ''
      );

      pageEl.innerHTML = `
        ${wmOverlayHtml}
        <div>
          ${plan.blocksBeforeTable.join('')}
          ${tableMarkup}
          ${plan.blocksAfterTable.join('')}
        </div>
        ${pageFooterHtml}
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
        // Fallback if a cross-origin stylesheet blocks font rule inspection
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
        pdf.addPage('a4', isLandscape ? 'landscape' : 'portrait');
      }
      pdf.addImage(imgData, 'PNG', 0, 0, pdfW, pdfH, undefined, 'FAST');
    }

    const safeTitle = (prep.lessonTitle || project.title || 'lesson_plan')
      .replace(/[^\w\u0600-\u06FF-]+/g, '_')
      .slice(0, 60);
    pdf.save(`${safeTitle}_lesson_plan.pdf`);
  } finally {
    host.remove();
  }
}

/* ============================================================================
 * EXECUTIVE LESSON PLAN SUMMARY PDF (Clean A4 Portrait via jsPDF)
 * ========================================================================== */

export interface LessonSummaryPdfOptions {
  teacherName?: string;
  schoolName?: string;
  schoolLogoUrl?: string;
  includeWarmup?: boolean;
  includeConcepts?: boolean;
  includeStagesAndTimeline?: boolean;
  includeHomeworkAndNotes?: boolean;
  includeSignatureFooter?: boolean;
  watermark?: PdfWatermarkConfig;
  branding?: LessonPlanBrandingConfig;
}

export const DEFAULT_LESSON_SUMMARY_PDF_OPTIONS: LessonSummaryPdfOptions = {
  includeWarmup: true,
  includeConcepts: true,
  includeStagesAndTimeline: true,
  includeHomeworkAndNotes: true,
  includeSignatureFooter: true,
};

function getSummaryExtraStyles(lang: AppLanguage, branding?: LessonPlanBrandingConfig): string {
  const isRtl = lang === 'ar';
  const isInkSaver = branding?.printTheme === 'ink_saver';
  const docTemplate = getDocumentExportTemplate(branding?.exportTemplate);
  const isModern = !isInkSaver && docTemplate.family === 'modern';
  const c = docTemplate.colors;

  const primary = isInkSaver ? '#0F172A' : isModern ? `#${c.primary}` : branding?.brandColor || `#${c.primary}`;
  const secondary = isInkSaver ? '#0F172A' : `#${c.secondary}`;
  const kpiBg = isInkSaver ? '#FFFFFF' : `#${c.metaFill}`;
  const kpiBorder = isInkSaver ? '#94A3B8' : `#${c.tableBorder}`;
  const conceptBg = isInkSaver ? '#FFFFFF' : `#${c.rowAltFill}`;
  const conceptBorder = isInkSaver ? '#CBD5E1' : `#${c.cardBorder}`;
  const tagBg = isInkSaver ? '#FFFFFF' : `#${c.badgeBg}`;
  const tagBorder = isInkSaver ? '#64748B' : `#${c.badgeBorder}`;
  const tagText = isInkSaver ? '#0F172A' : `#${c.badgeText}`;
  const tableHeadBg = isInkSaver ? '#F1F5F9' : isModern ? `#${c.tableHeaderFill}` : primary;
  const tableHeadText = isInkSaver ? '#0F172A' : '#FFFFFF';
  const tableBorder = isInkSaver ? '#94A3B8' : `#${c.tableBorder}`;

  return `
    .ls-grid-kpi {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
      margin-bottom: 10px;
    }
    .ls-kpi {
      border: 1px solid ${kpiBorder};
      border-top: 3px solid ${secondary};
      border-radius: ${isModern ? '8px' : '6px'};
      background: ${kpiBg};
      padding: 6px 9px;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .ls-kpi-label {
      font-size: 9px;
      font-weight: 700;
      color: #64748B;
      margin-bottom: 2px;
    }
    .ls-kpi-val {
      font-size: 11px;
      font-weight: 800;
      color: ${primary};
    }
    .ls-overview-text {
      font-size: 11px;
      color: #1E293B;
      line-height: 1.65;
    }
    .ls-obj-list {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .ls-obj-item {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      padding: 5px 0;
      border-bottom: 1px solid #F1F5F9;
    }
    .ls-obj-item:last-child {
      border-bottom: 0;
      padding-bottom: 0;
    }
    .ls-obj-badge {
      flex-shrink: 0;
      min-width: 22px;
      height: 20px;
      border-radius: ${isModern ? '6px' : '4px'};
      background: ${isModern ? secondary : primary};
      color: #FFFFFF;
      font-family: 'IBM Plex Mono', monospace;
      font-size: 9.5px;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .ls-obj-body {
      flex: 1;
      min-width: 0;
    }
    .ls-obj-title {
      font-weight: 700;
      color: ${primary};
      font-size: 10.8px;
    }
    .ls-obj-meta {
      margin-top: 2px;
      font-size: 9.3px;
      color: #64748B;
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .ls-concept-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }
    .ls-concept-item {
      border: 1px solid ${conceptBorder};
      border-radius: ${isModern ? '8px' : '6px'};
      background: ${conceptBg};
      padding: 6px 8px;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .ls-concept-term {
      font-weight: 800;
      color: ${primary};
      font-size: 10.5px;
      margin-bottom: 2px;
    }
    .ls-concept-def {
      font-size: 9.8px;
      color: #334155;
      line-height: 1.45;
    }
    .ls-stage-table {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
    }
    .ls-stage-table th {
      background: ${tableHeadBg};
      color: ${tableHeadText};
      font-size: 10px;
      font-weight: 700;
      padding: 6px 7px;
      border: 1px solid ${isInkSaver ? '#0F172A' : `#${c.tableHeaderBorder}`};
      text-align: ${isRtl ? 'right' : 'left'};
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .ls-stage-table td {
      border: 1px solid ${tableBorder};
      padding: 6px 7px;
      font-size: 10px;
      vertical-align: top;
      color: #1E293B;
      word-wrap: break-word;
    }
    .ls-stage-table tr:nth-child(even) td {
      background: ${conceptBg};
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .ls-tag-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .ls-tag {
      border: 1px solid ${tagBorder};
      background: ${tagBg};
      color: ${tagText};
      border-radius: 4px;
      padding: 2px 7px;
      font-size: 9.5px;
      font-weight: 700;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
  `;
}

function buildLessonSummaryBlocks(
  project: LessonProject,
  lang: AppLanguage,
  options: LessonSummaryPdfOptions
): string[] {
  const isRtl = lang === 'ar';
  const prep = resolveOfficialPrepForm(project);
  const plan = project.lessonPlan;
  const analysis = project.analysis;
  const blocks: string[] = [];

  const branding = resolveEffectiveBranding(options.branding, options.schoolName);
  const schoolBrandStrip = buildSchoolBrandHeaderHtml(
    lang,
    branding,
    options.schoolName,
    options.schoolLogoUrl,
    prep.date?.trim()
  );
  const schoolLabel = (branding.schoolName || options.schoolName || '').trim();
  const teacherLabel = options.teacherName?.trim() || prep.teacherName?.trim() || '';
  const gradeText = [project.stage, prep.grade || project.grade].filter(Boolean).join(' · ') || '—';
  const dateText = prep.date?.trim() || new Date().toISOString().slice(0, 10);
  const totalMinutes = prep.rows.reduce((sum, r) => sum + (Number(r.minutes) || 0), 0) || project.durationMinutes;

  // 1. Header Banner + Metadata Strip
  blocks.push(`
    ${schoolBrandStrip}
    <div class="lp-banner">
      <div>
        <div class="lp-eyebrow">${escapeHtml(
          schoolLabel
            ? `${schoolLabel} · ${isRtl ? 'ملخص خطة الدرس' : 'LESSON PLAN SUMMARY'}`
            : isRtl
            ? 'المعلّم الذكي · ملخص خطة الدرس التنفيذي'
            : 'SMART TEACHER AI · LESSON PLAN SUMMARY'
        )}</div>
        <h1 class="lp-title">${escapeHtml(prep.lessonTitle || project.title)}</h1>
        <div class="lp-subtitle">${escapeHtml(
          [prep.subject || project.subject, gradeText, project.semester].filter(Boolean).join(' · ')
        )}</div>
      </div>
      <div class="lp-banner-right">
        <div class="lp-duration-box">
          <span class="lp-duration-label">${isRtl ? 'مدة الحصة' : 'Duration'}</span>
          <span class="lp-duration-val">${prep.durationMinutes || project.durationMinutes} ${isRtl ? 'دقيقة' : 'min'}</span>
        </div>
        <div class="lp-semester lp-mono">${escapeHtml(dateText)}</div>
      </div>
    </div>

    <div class="ls-grid-kpi">
      <div class="ls-kpi">
        <div class="ls-kpi-label">${isRtl ? 'المعلّم/ـة' : 'Teacher'}</div>
        <div class="ls-kpi-val">${escapeHtml(teacherLabel || '—')}</div>
      </div>
      <div class="ls-kpi">
        <div class="ls-kpi-label">${isRtl ? 'عدد الأهداف' : 'Objectives'}</div>
        <div class="ls-kpi-val lp-mono">${prep.rows.length || plan?.objectives?.length || 0}</div>
      </div>
      <div class="ls-kpi">
        <div class="ls-kpi-label">${isRtl ? 'مستوى التفكير' : 'Bloom Level'}</div>
        <div class="ls-kpi-val">${escapeHtml(prep.thinkingLevel || '—')}</div>
      </div>
      <div class="ls-kpi">
        <div class="ls-kpi-label">${isRtl ? 'إجمالي التوزيع الزمني' : 'Scheduled Time'}</div>
        <div class="ls-kpi-val lp-mono">${totalMinutes} ${isRtl ? 'دقيقة' : 'min'}</div>
      </div>
    </div>
  `);

  // 2. Executive Lesson Summary / Overview
  const overviewText =
    analysis?.summary?.trim() ||
    plan?.contentStages
      ?.map((s) => `${s.title}: ${s.summary}`)
      .filter(Boolean)
      .join('\n') ||
    '';
  const strategies = (plan?.strategies || []).map((s) => s.trim()).filter(Boolean);

  if (overviewText || strategies.length > 0) {
    blocks.push(`
      <div class="lp-card">
        <div class="lp-card-head">${isRtl ? 'الملخص التنفيذي للدرس وإستراتيجيات التدريس' : 'Executive Lesson Overview & Teaching Strategies'}</div>
        <div class="lp-card-body">
          ${overviewText ? `<div class="ls-overview-text">${formatMultilineHtml(overviewText)}</div>` : ''}
          ${
            strategies.length > 0
              ? `<div style="${overviewText ? 'margin-top:8px;padding-top:7px;border-top:1px solid #E2E8F0;' : ''}">
                   <div class="lp-sub-head">${isRtl ? 'إستراتيجيات التدريس المقترحة' : 'Teaching Strategies'}</div>
                   <div class="ls-tag-row">${strategies
                     .slice(0, 8)
                     .map((s) => `<span class="ls-tag">${escapeHtml(s)}</span>`)
                     .join('')}</div>
                 </div>`
              : ''
          }
        </div>
      </div>
    `);
  }

  // 3. Learning Objectives
  const objectiveItems =
    prep.rows.length > 0
      ? prep.rows.map((r) => ({
          text: r.objective,
          meta: [
            r.bloomLevel ? `${isRtl ? 'بلوم' : 'Bloom'}: ${r.bloomLevel}` : '',
            r.method ? `${isRtl ? 'الطريقة' : 'Method'}: ${r.method}` : '',
            r.minutes ? `${r.minutes} ${isRtl ? 'دقيقة' : 'min'}` : '',
          ].filter(Boolean),
        }))
      : (plan?.objectives || []).map((o) => ({
          text: o.text,
          meta: [o.domain, o.pageRef].filter(Boolean) as string[],
        }));

  if (objectiveItems.length > 0) {
    blocks.push(`
      <div class="lp-card">
        <div class="lp-card-head">${isRtl ? 'الأهداف التعليمية السلوكية' : 'Learning Objectives'}</div>
        <div class="lp-card-body">
          <ol class="ls-obj-list">
            ${objectiveItems
              .map(
                (item, idx) => `
              <li class="ls-obj-item">
                <span class="ls-obj-badge">${idx + 1}</span>
                <div class="ls-obj-body">
                  <div class="ls-obj-title">${escapeHtml(item.text)}</div>
                  ${
                    item.meta.length > 0
                      ? `<div class="ls-obj-meta">${item.meta.map((m) => `<span>${escapeHtml(m)}</span>`).join('')}</div>`
                      : ''
                  }
                </div>
              </li>`
              )
              .join('')}
          </ol>
        </div>
      </div>
    `);
  }

  // 4. Warm-Up & Prior Knowledge (optional)
  if (options.includeWarmup !== false) {
    const warmupBlock = buildWarmupHtml(project, lang);
    if (warmupBlock) blocks.push(warmupBlock);
  }

  // 5. Key Concepts & Definitions (optional)
  if (options.includeConcepts !== false) {
    const concepts = (analysis?.concepts || []).filter((c) => c?.term?.trim());
    if (concepts.length > 0) {
      blocks.push(`
        <div class="lp-card">
          <div class="lp-card-head">${isRtl ? 'المفاهيم والمصطلحات الأساسية' : 'Key Concepts & Terminology'}</div>
          <div class="lp-card-body">
            <div class="ls-concept-grid">
              ${concepts
                .slice(0, 8)
                .map(
                  (c) => `
                <div class="ls-concept-item">
                  <div class="ls-concept-term">${escapeHtml(c.term)}</div>
                  <div class="ls-concept-def">${escapeHtml(c.definition || '—')}</div>
                </div>`
                )
                .join('')}
            </div>
          </div>
        </div>
      `);
    }
  }

  // 6. Lesson Flow, Content Stages & Timing Summary (optional)
  if (options.includeStagesAndTimeline !== false) {
    const stages = (plan?.contentStages || []).filter((s) => s?.title?.trim());
    if (stages.length > 0) {
      blocks.push(`
        <div class="lp-card">
          <div class="lp-card-head">${isRtl ? 'محاور ومراحل عرض الدرس' : 'Lesson Content Stages'}</div>
          <div class="lp-card-body" style="padding:0;">
            <table class="ls-stage-table">
              <thead>
                <tr>
                  <th style="width:28%;">${isRtl ? 'المحور / المرحلة' : 'Stage'}</th>
                  <th style="width:42%;">${isRtl ? 'الملخص' : 'Summary'}</th>
                  <th style="width:30%;">${isRtl ? 'النقاط الرئيسة' : 'Key Points'}</th>
                </tr>
              </thead>
              <tbody>
                ${stages
                  .map(
                    (st, i) => `
                  <tr>
                    <td><strong>${i + 1}. ${escapeHtml(st.title)}</strong></td>
                    <td>${formatMultilineHtml(st.summary || '—')}</td>
                    <td>${
                      st.keyPoints && st.keyPoints.length > 0
                        ? `<ul class="lp-list">${st.keyPoints
                            .slice(0, 4)
                            .map((pt) => `<li>${escapeHtml(pt)}</li>`)
                            .join('')}</ul>`
                        : '—'
                    }</td>
                  </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>
      `);
    } else if (prep.rows.length > 0) {
      blocks.push(`
        <div class="lp-card">
          <div class="lp-card-head">${isRtl ? 'مراحل التنفيذ والتوزيع الزمني' : 'Instructional Sequence & Timing'}</div>
          <div class="lp-card-body" style="padding:0;">
            <table class="ls-stage-table">
              <thead>
                <tr>
                  <th style="width:28%;">${isRtl ? 'الهدف' : 'Objective'}</th>
                  <th style="width:40%;">${isRtl ? 'الأنشطة والخطوات' : 'Activities & Steps'}</th>
                  <th style="width:20%;">${isRtl ? 'التقويم' : 'Assessment'}</th>
                  <th style="width:12%;text-align:center;">${isRtl ? 'الوقت' : 'Time'}</th>
                </tr>
              </thead>
              <tbody>
                ${prep.rows
                  .map(
                    (r, i) => `
                  <tr>
                    <td><strong>${i + 1}. ${escapeHtml(r.objective)}</strong></td>
                    <td>${formatMultilineHtml(r.stepsAndActivities)}</td>
                    <td>${formatMultilineHtml(r.assessment)}</td>
                    <td style="text-align:center;" class="lp-mono"><strong>${r.minutes} ${isRtl ? 'د' : 'm'}</strong></td>
                  </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </div>
      `);
    }
  }

  // 7. Assessment Summary, Homework & Teacher Notes (optional)
  if (options.includeHomeworkAndNotes !== false) {
    const formative = (plan?.formativeAssessment || []).filter((s) => s && s.trim());
    const summative = (plan?.summativeAssessment || []).filter((s) => s && s.trim());
    const realLife = (plan?.realLifeApplications || []).filter((s) => s && s.trim());

    if (formative.length > 0 || summative.length > 0 || realLife.length > 0) {
      blocks.push(`
        <div class="lp-two-col lp-closing-grid">
          <div class="lp-card" style="margin-bottom:0;">
            <div class="lp-card-head">${isRtl ? 'التقويم البنائي والختامي' : 'Formative & Summative Assessment'}</div>
            <div class="lp-card-body lp-diff-stack">
              ${
                formative.length > 0
                  ? `<div><strong>${isRtl ? 'تقويم بنائي:' : 'Formative:'}</strong><ul class="lp-list" style="margin-top:3px;">${formative
                      .slice(0, 3)
                      .map((item) => `<li>${escapeHtml(item)}</li>`)
                      .join('')}</ul></div>`
                  : ''
              }
              ${
                summative.length > 0
                  ? `<div><strong>${isRtl ? 'تقويم ختامي:' : 'Summative:'}</strong><ul class="lp-list" style="margin-top:3px;">${summative
                      .slice(0, 3)
                      .map((item) => `<li>${escapeHtml(item)}</li>`)
                      .join('')}</ul></div>`
                  : ''
              }
            </div>
          </div>
          <div class="lp-card" style="margin-bottom:0;">
            <div class="lp-card-head">${isRtl ? 'الربط بالحياة العملية والواجب البيتي' : 'Real-Life Links & Homework'}</div>
            <div class="lp-card-body lp-diff-stack">
              ${
                realLife.length > 0
                  ? `<div><strong>${isRtl ? 'تطبيقات حياتية:' : 'Real-Life Links:'}</strong><ul class="lp-list" style="margin-top:3px;">${realLife
                      .slice(0, 2)
                      .map((item) => `<li>${escapeHtml(item)}</li>`)
                      .join('')}</ul></div>`
                  : ''
              }
              ${
                plan?.homework?.task?.trim()
                  ? `<div><strong>${isRtl ? 'الواجب البيتي:' : 'Homework:'}</strong> ${escapeHtml(plan.homework.task)}</div>`
                  : ''
              }
            </div>
          </div>
        </div>
      `);
    }

    blocks.push(buildHomeworkAndNotesHtml(project, lang));
  }

  // 8. Signature Footer (optional)
  if (options.includeSignatureFooter !== false) {
    blocks.push(buildSignatureFooterHtml(lang, options.teacherName));
  }

  return blocks;
}

/**
 * Builds standalone printable HTML for the clean Executive Lesson Plan Summary (A4 Portrait).
 */
export function buildLessonSummaryPrintHtml(
  project: LessonProject,
  lang: AppLanguage,
  options: LessonSummaryPdfOptions = DEFAULT_LESSON_SUMMARY_PDF_OPTIONS
): string {
  const isRtl = lang === 'ar';
  const prep = resolveOfficialPrepForm(project);
  const titleText = `${prep.lessonTitle || project.title} — ${isRtl ? 'ملخص خطة الدرس' : 'Lesson Plan Summary'}`;
  const branding = resolveEffectiveBranding(options.branding, options.schoolName);
  const blocks = buildLessonSummaryBlocks(project, lang, { ...options, branding });
  const wmConfig = options.watermark ?? loadSavedPdfWatermarkConfig();
  const wmText = resolvePdfWatermarkText(wmConfig, {
    schoolName: branding.schoolName || options.schoolName,
    teacherName: options.teacherName,
    lang,
  });
  const wmHtml = buildPdfWatermarkOverlayHtml(wmText, {
    strength: wmConfig.strength,
    fixedForPrint: true,
  });
  const footerFallback = isRtl
    ? `ملخص خطة الدرس · ${prep.lessonTitle || project.title}`
    : `Lesson Plan Summary · ${prep.lessonTitle || project.title}`;
  const summaryPageMargin = resolvePageMarginMm(branding);
  const customFooterHtml = buildCustomPrintFooterHtml(
    lang,
    branding,
    footerFallback,
    branding.showPageNumbers ? (isRtl ? 'نسخة مطبوعة معتمدة' : 'Print-Ready Copy') : undefined,
    options.teacherName?.trim() || prep.teacherName?.trim() || ''
  );

  return `<!DOCTYPE html>
<html lang="${lang}" dir="${isRtl ? 'rtl' : 'ltr'}">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(titleText)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@600;700;800&family=IBM+Plex+Mono:wght@500;600&family=Plus+Jakarta+Sans:wght@500;600;700&family=Tajawal:wght@400;500;700&display=swap" rel="stylesheet" />
  <style>
    @page {
      size: A4 portrait;
      margin: ${summaryPageMargin};
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #FFFFFF;
    }
    ${getScopedStyles(lang, 'portrait', branding)}
    ${getSummaryExtraStyles(lang, branding)}
  </style>
</head>
<body>
  <div class="lp-root" style="position:relative;">
    ${wmHtml}
    ${blocks.join('\n')}
    ${customFooterHtml}
  </div>
</body>
</html>`;
}

/**
 * Opens the browser print / Save-as-PDF dialog for the clean Lesson Plan Summary.
 */
export function printLessonSummaryPdf(
  project: LessonProject,
  lang: AppLanguage,
  options: LessonSummaryPdfOptions = DEFAULT_LESSON_SUMMARY_PDF_OPTIONS
): void {
  const html = buildLessonSummaryPrintHtml(project, lang, options);
  printHtmlViaHiddenIframe(html, { fontWaitMs: 1200, printDelayMs: 120, cleanupDelayMs: 1500 });
}

/**
 * Generates and downloads a clean, formatted A4 Portrait Lesson Plan Summary PDF via jsPDF,
 * preserving full Arabic RTL typography, Quranic diacritics, and automatic multi-page flow.
 */
export async function downloadLessonSummaryPdf(
  project: LessonProject,
  lang: AppLanguage,
  options: LessonSummaryPdfOptions = DEFAULT_LESSON_SUMMARY_PDF_OPTIONS
): Promise<void> {
  const isRtl = lang === 'ar';
  const prep = resolveOfficialPrepForm(project);

  // Exact 96dpi A4 Portrait canvas dimensions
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

  const branding = resolveEffectiveBranding(options.branding, options.schoolName);
  try {
    const styleEl = document.createElement('style');
    styleEl.textContent = `${getScopedStyles(lang, 'portrait', branding)}\n${getSummaryExtraStyles(lang, branding)}`;
    host.appendChild(styleEl);

    const blocks = buildLessonSummaryBlocks(project, lang, { ...options, branding });
    const measurer = document.createElement('div');
    measurer.className = 'lp-root';
    measurer.style.width = `${contentW}px`;
    host.appendChild(measurer);

    const measuredBlocks: { html: string; height: number }[] = blocks.map((html) => {
      const wrapper = document.createElement('div');
      wrapper.innerHTML = html;
      measurer.appendChild(wrapper);
      const height = Math.ceil(wrapper.getBoundingClientRect().height);
      wrapper.remove();
      return { html, height };
    });
    measurer.remove();

    // Paginate cleanly without splitting cards across page boundaries
    const pages: string[][] = [];
    let currentPage: string[] = [];
    let usedH = 0;

    for (const blk of measuredBlocks) {
      if (usedH + blk.height + 10 > maxBodyH && currentPage.length > 0) {
        pages.push(currentPage);
        currentPage = [];
        usedH = 0;
      }
      currentPage.push(blk.html);
      usedH += blk.height + 10;
    }
    if (currentPage.length > 0) {
      pages.push(currentPage);
    }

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
      title: `${prep.lessonTitle || project.title} — ${isRtl ? 'ملخص خطة الدرس' : 'Lesson Plan Summary'}`,
      subject: prep.subject || project.subject || '',
      author: options.teacherName?.trim() || 'Smart Teacher AI',
      creator: 'Smart Teacher AI',
    });

    const totalPages = pages.length;
    const footerBrand = isRtl
      ? `ملخص خطة الدرس · ${prep.lessonTitle || project.title}`
      : `Lesson Plan Summary · ${prep.lessonTitle || project.title}`;
    const wmConfig = options.watermark ?? loadSavedPdfWatermarkConfig();
    const wmText = resolvePdfWatermarkText(wmConfig, {
      schoolName: branding.schoolName || options.schoolName,
      teacherName: options.teacherName,
      lang,
    });
    const wmOverlayHtml = buildPdfWatermarkOverlayHtml(wmText, {
      strength: wmConfig.strength,
      fixedForPrint: false,
    });

    for (let pIdx = 0; pIdx < totalPages; pIdx++) {
      const pageEl = document.createElement('div');
      pageEl.className = 'lp-root';
      pageEl.style.position = 'relative';
      pageEl.style.width = `${pageW}px`;
      pageEl.style.height = `${pageH}px`;
      pageEl.style.padding = `${padY}px ${padX}px`;
      pageEl.style.display = 'flex';
      pageEl.style.flexDirection = 'column';
      pageEl.style.justifyContent = 'space-between';
      pageEl.style.background = '#FFFFFF';
      pageEl.style.overflow = 'hidden';

      const pageCounterText = isRtl
        ? `صفحة ${pIdx + 1} من ${totalPages}`
        : `Page ${pIdx + 1} of ${totalPages}`;
      const pageFooterHtml = buildCustomPrintFooterHtml(
        lang,
        branding,
        footerBrand,
        pageCounterText,
        options.teacherName?.trim() || prep.teacherName?.trim() || ''
      );

      pageEl.innerHTML = `
        ${wmOverlayHtml}
        <div>${pages[pIdx].join('')}</div>
        ${pageFooterHtml}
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

    const safeTitle = (prep.lessonTitle || project.title || 'lesson_summary')
      .replace(/[^\w\u0600-\u06FF-]+/g, '_')
      .slice(0, 60);
    pdf.save(`${safeTitle}_lesson_summary.pdf`);
  } finally {
    host.remove();
  }
}
