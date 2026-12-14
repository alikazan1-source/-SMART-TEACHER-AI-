import type { AppLanguage, LessonFolder, LessonProject } from '../types/lesson';
import { resolveLessonExecutiveSummary } from '../utils/lessonAudioScript';
import { computeProjectModuleReadiness } from './moduleReadiness';
import { getDocumentExportTemplate, type DocumentExportTemplateId } from './documentExportTemplates';
import {
  buildPdfWatermarkOverlayHtml,
  getPdfWatermarkStyles,
  resolvePdfWatermarkText,
  type PdfWatermarkConfig,
} from './pdfWatermarkService';
import { toArabicDigits } from './competitionPdfExporter';

export interface LessonSummariesReportOptions {
  projects: LessonProject[];
  folders?: LessonFolder[];
  lang: AppLanguage;
  teacherName?: string;
  schoolName?: string;
  schoolLogoUrl?: string;
  scopeLabel?: string;
  templateId?: DocumentExportTemplateId;
  includeOverviewTable?: boolean;
  includeReadiness?: boolean;
  watermark?: PdfWatermarkConfig;
}

function escapeHtml(text: string | number | undefined | null): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function formatNum(val: number, isRtl: boolean): string {
  const s = String(Math.max(0, Math.round(val)));
  return isRtl ? toArabicDigits(s) : s;
}

function getSafeLogoSrc(raw?: string): string | null {
  const candidate = (raw || '').trim();
  if (!candidate) return null;
  if (
    /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(candidate) ||
    /^(https:\/\/|\/assets\/)/i.test(candidate)
  ) {
    return candidate;
  }
  return null;
}

function getProjectSlidesCount(p: LessonProject): number {
  return p.presentation?.slides?.length ?? (p.isLightweightIndex ? p.indexSummary?.slidesCount || 0 : 0);
}

function getProjectQuestionsCount(p: LessonProject): number {
  return p.questionBank?.length ?? (p.isLightweightIndex ? p.indexSummary?.questionsCount || 0 : 0);
}

function buildReportStyles(templateId: DocumentExportTemplateId, isRtl: boolean): string {
  const tpl = getDocumentExportTemplate(templateId);
  const c = tpl.colors;
  const dir = isRtl ? 'rtl' : 'ltr';
  const fontStack = isRtl
    ? "'Cairo', 'Tajawal', 'Noto Naskh Arabic', 'Segoe UI', Tahoma, sans-serif"
    : "'Plus Jakarta Sans', 'Cairo', 'Segoe UI', sans-serif";

  return `
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #FFFFFF;
      color: #${c.textDark};
      font-family: ${fontStack};
      direction: ${dir};
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .sr-doc {
      width: 100%;
      color: #${c.textDark};
      font-size: 11.5px;
      line-height: 1.6;
    }
    .sr-cover-banner {
      background: ${c.bannerGradientCss};
      color: #${c.bannerText};
      border-radius: 10px;
      padding: 16px 20px;
      border-bottom: 3px solid #${c.secondary};
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      margin-bottom: 12px;
    }
    .sr-cover-eyebrow {
      font-size: 10px;
      font-weight: 700;
      color: #${c.bannerEyebrow};
      margin-bottom: 3px;
    }
    .sr-cover-title {
      font-size: 17px;
      font-weight: 800;
      margin: 0;
      line-height: 1.35;
    }
    .sr-cover-sub {
      font-size: 10.5px;
      color: #${c.bannerSubtext};
      margin-top: 4px;
    }
    .sr-cover-logo {
      width: 50px;
      height: 50px;
      border-radius: 8px;
      background: #FFFFFF;
      padding: 4px;
      object-fit: contain;
      flex-shrink: 0;
    }
    .sr-kpi-strip {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
      margin-bottom: 14px;
    }
    .sr-kpi-cell {
      background: #${c.metaFill};
      border: 1px solid #${c.tableBorder};
      border-radius: 8px;
      padding: 8px 10px;
      text-align: center;
    }
    .sr-kpi-label {
      font-size: 9.5px;
      font-weight: 700;
      color: #${c.textMuted};
    }
    .sr-kpi-val {
      font-size: 15px;
      font-weight: 800;
      color: #${c.primary};
      margin-top: 2px;
      font-variant-numeric: tabular-nums;
    }
    .sr-section-heading {
      font-size: 12px;
      font-weight: 800;
      color: #${c.primary};
      padding-bottom: 5px;
      margin: 0 0 8px 0;
      border-bottom: 1.5px solid #${c.secondary};
    }
    .sr-toc-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 14px;
      font-size: 10.5px;
    }
    .sr-toc-table th {
      background: #${c.tableHeaderFill};
      color: #FFFFFF;
      font-weight: 700;
      padding: 6px 8px;
      text-align: ${isRtl ? 'right' : 'left'};
      border: 1px solid #${c.tableHeaderBorder};
    }
    .sr-toc-table td {
      padding: 5.5px 8px;
      border: 1px solid #${c.tableBorder};
      vertical-align: top;
    }
    .sr-toc-table tbody tr:nth-child(even) {
      background: #${c.rowAltFill};
    }
    .sr-card {
      border: 1px solid #${c.cardBorder};
      border-radius: 9px;
      overflow: hidden;
      margin-bottom: 11px;
      page-break-inside: avoid;
      break-inside: avoid;
      background: #FFFFFF;
    }
    .sr-card-head {
      background: #${c.cardHeaderFill};
      color: #${c.cardHeaderText};
      padding: 8px 12px;
      border-bottom: 1px solid #${c.cardBorder};
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 10px;
    }
    .sr-card-title {
      font-size: 12.5px;
      font-weight: 800;
      margin: 0;
      color: #${c.primary};
    }
    .sr-card-meta {
      font-size: 9.8px;
      color: #${c.textMuted};
      margin-top: 2px;
    }
    .sr-card-index {
      font-size: 11px;
      font-weight: 800;
      color: #${c.accent};
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .sr-card-body {
      padding: 9px 12px;
    }
    .sr-headline {
      font-size: 11.5px;
      font-weight: 800;
      color: #${c.primaryDark};
      margin: 0 0 4px 0;
    }
    .sr-overview {
      font-size: 10.8px;
      color: #${c.textDark};
      margin: 0 0 7px 0;
      line-height: 1.6;
    }
    .sr-highlights {
      margin: 0 0 7px 0;
      padding: 0;
      list-style: none;
    }
    .sr-highlights li {
      font-size: 10.3px;
      color: #${c.textDark};
      padding: 2px 0;
      display: flex;
      align-items: baseline;
      gap: 6px;
    }
    .sr-bullet {
      color: #${c.secondary};
      font-weight: 800;
      flex-shrink: 0;
    }
    .sr-focus-row {
      background: #${c.metaSubFill};
      border: 1px solid #${c.tableBorder};
      border-radius: 6px;
      padding: 5.5px 9px;
      font-size: 10px;
      color: #${c.textMuted};
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 8px;
    }
    .sr-focus-row strong {
      color: #${c.primary};
    }
    .sr-footer {
      border-top: 1px solid #${c.tableBorder};
      padding-top: 6px;
      font-size: 9.5px;
      color: #${c.textMuted};
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    @media print {
      @page { size: A4 portrait; margin: 12mm; }
      .sr-card { page-break-inside: avoid; break-inside: avoid; }
    }
  `;
}

function buildCoverAndKpisHtml(options: LessonSummariesReportOptions): string {
  const { projects, lang, teacherName, schoolName, schoolLogoUrl, scopeLabel } = options;
  const isRtl = lang === 'ar';
  const logoSrc = getSafeLogoSrc(schoolLogoUrl);
  const now = new Date();
  const dateLabel = isRtl
    ? `${toArabicDigits(now.getDate())} / ${toArabicDigits(now.getMonth() + 1)} / ${toArabicDigits(now.getFullYear())}`
    : now.toISOString().slice(0, 10);

  const totalSlides = projects.reduce((sum, p) => sum + getProjectSlidesCount(p), 0);
  const totalQuestions = projects.reduce((sum, p) => sum + getProjectQuestionsCount(p), 0);
  const subjectsSet = new Set(projects.map((p) => (p.subject || '').trim()).filter(Boolean));

  const metaParts: string[] = [];
  if (schoolName?.trim()) metaParts.push(schoolName.trim());
  if (teacherName?.trim()) {
    metaParts.push(`${isRtl ? 'المعلّم:' : 'Teacher:'} ${teacherName.trim()}`);
  }
  if (scopeLabel?.trim()) metaParts.push(scopeLabel.trim());
  metaParts.push(`${isRtl ? 'تاريخ التقرير:' : 'Report Date:'} ${dateLabel}`);

  return `
    <div class="sr-cover-banner">
      <div style="min-width:0; flex:1;">
        <div class="sr-cover-eyebrow">
          ${escapeHtml(
            isRtl
              ? 'ملف تقارير المعلّم · تجميع الملخصات التنفيذية للدروس'
              : 'Teacher Portfolio Report · Combined Lesson Executive Summaries'
          )}
        </div>
        <h1 class="sr-cover-title">
          ${escapeHtml(
            isRtl ? 'التقرير الشامل لملخصات الدروس المحضّرة' : 'Combined Teacher Lesson Summaries Report'
          )}
        </h1>
        <div class="sr-cover-sub">${escapeHtml(metaParts.join(' · '))}</div>
      </div>
      ${
        logoSrc
          ? `<img src="${escapeHtml(logoSrc)}" alt="School Logo" referrerpolicy="no-referrer" class="sr-cover-logo" />`
          : ''
      }
    </div>

    <div class="sr-kpi-strip">
      <div class="sr-kpi-cell">
        <div class="sr-kpi-label">${isRtl ? 'إجمالي الدروس' : 'Total Lessons'}</div>
        <div class="sr-kpi-val">${formatNum(projects.length, isRtl)}</div>
      </div>
      <div class="sr-kpi-cell">
        <div class="sr-kpi-label">${isRtl ? 'المواد المشمولة' : 'Subjects'}</div>
        <div class="sr-kpi-val">${formatNum(subjectsSet.size || 1, isRtl)}</div>
      </div>
      <div class="sr-kpi-cell">
        <div class="sr-kpi-label">${isRtl ? 'شرائح العروض' : 'Total Slides'}</div>
        <div class="sr-kpi-val">${formatNum(totalSlides, isRtl)}</div>
      </div>
      <div class="sr-kpi-cell">
        <div class="sr-kpi-label">${isRtl ? 'بنك الأسئلة' : 'Question Bank'}</div>
        <div class="sr-kpi-val">${formatNum(totalQuestions, isRtl)}</div>
      </div>
    </div>
  `;
}

function buildOverviewTableHtml(
  projects: LessonProject[],
  folderMap: Map<string, string>,
  lang: AppLanguage
): string {
  const isRtl = lang === 'ar';
  const rows = projects
    .map((proj, idx) => {
      const folderName = proj.folderId ? folderMap.get(proj.folderId) || '' : '';
      const slides = getProjectSlidesCount(proj);
      const qs = getProjectQuestionsCount(proj);
      const readiness = computeProjectModuleReadiness(proj, lang);
      return `
        <tr>
          <td style="text-align:center; font-weight:700;">${formatNum(idx + 1, isRtl)}</td>
          <td style="font-weight:700;">${escapeHtml(proj.title)}</td>
          <td>${escapeHtml([proj.subject, proj.grade].filter(Boolean).join(' · '))}</td>
          <td>${escapeHtml(folderName || proj.semester || '—')}</td>
          <td style="text-align:center;">${formatNum(slides, isRtl)} / ${formatNum(qs, isRtl)}</td>
          <td style="text-align:center; font-weight:700;">${formatNum(readiness.readyCount, isRtl)}/${formatNum(readiness.totalCount, isRtl)}</td>
        </tr>
      `;
    })
    .join('');

  return `
    <div class="sr-toc-block">
      <h2 class="sr-section-heading">
        ${isRtl ? 'فهرس الدروس المشمولة في التقرير' : 'Index of Included Lessons'}
      </h2>
      <table class="sr-toc-table">
        <thead>
          <tr>
            <th style="width:6%; text-align:center;">#</th>
            <th style="width:32%;">${isRtl ? 'عنوان الدرس' : 'Lesson Title'}</th>
            <th style="width:22%;">${isRtl ? 'المادة والصف' : 'Subject & Grade'}</th>
            <th style="width:18%;">${isRtl ? 'المجلد / الفصل' : 'Folder / Term'}</th>
            <th style="width:12%; text-align:center;">${isRtl ? 'شرائح / أسئلة' : 'Slides / Qs'}</th>
            <th style="width:10%; text-align:center;">${isRtl ? 'الجاهزية' : 'Ready'}</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
}

function buildLessonSummaryCardHtml(
  proj: LessonProject,
  index: number,
  folderMap: Map<string, string>,
  lang: AppLanguage,
  includeReadiness: boolean
): string {
  const isRtl = lang === 'ar';
  const { summary } = resolveLessonExecutiveSummary(proj, lang);
  const folderName = proj.folderId ? folderMap.get(proj.folderId) || '' : '';
  const metaParts = [
    proj.subject,
    proj.grade,
    proj.semester,
    folderName ? `${isRtl ? 'المجلد:' : 'Folder:'} ${folderName}` : '',
    `${formatNum(proj.durationMinutes || 45, isRtl)} ${isRtl ? 'دقيقة' : 'min'}`,
  ].filter(Boolean);

  const slides = getProjectSlidesCount(proj);
  const qs = getProjectQuestionsCount(proj);
  const readiness = includeReadiness ? computeProjectModuleReadiness(proj, lang) : null;

  const highlightsHtml =
    summary.keyHighlights.length > 0
      ? `<ul class="sr-highlights">
          ${summary.keyHighlights
            .slice(0, 4)
            .map(
              (h: string) => `<li><span class="sr-bullet">▪</span><span>${escapeHtml(h)}</span></li>`
            )
            .join('')}
        </ul>`
      : '';

  return `
    <article class="sr-card">
      <div class="sr-card-head">
        <div style="min-width:0; flex:1;">
          <h3 class="sr-card-title">${escapeHtml(proj.title)}</h3>
          <div class="sr-card-meta">${escapeHtml(metaParts.join(' · '))}</div>
        </div>
        <span class="sr-card-index">${isRtl ? `الدرس ${toArabicDigits(index + 1)}` : `Lesson ${index + 1}`}</span>
      </div>
      <div class="sr-card-body">
        <p class="sr-headline">${escapeHtml(summary.headline)}</p>
        <p class="sr-overview">${escapeHtml(summary.overview)}</p>
        ${highlightsHtml}
        <div class="sr-focus-row">
          <span>
            <strong>${isRtl ? 'التركيز الصفي:' : 'Classroom Focus:'}</strong>
            ${escapeHtml(summary.teachingFocus || (isRtl ? 'تعليم تفاعلي وتقويم مستمر' : 'Interactive delivery & formative checks'))}
          </span>
          ${
            readiness
              ? `<span>
                  <strong>${isRtl ? 'المحتوى الجاهز:' : 'Ready Assets:'}</strong>
                  ${formatNum(readiness.readyCount, isRtl)}/${formatNum(readiness.totalCount, isRtl)} ·
                  ${formatNum(slides, isRtl)} ${isRtl ? 'شريحة' : 'slides'} ·
                  ${formatNum(qs, isRtl)} ${isRtl ? 'سؤال' : 'Qs'}
                </span>`
              : ''
          }
        </div>
      </div>
    </article>
  `;
}

/**
 * Generates a standalone, print-ready A4 HTML document containing all selected teacher lesson summaries.
 */
export function buildLessonSummariesReportHtml(options: LessonSummariesReportOptions): string {
  const {
    projects,
    folders = [],
    lang,
    templateId = 'official_classic',
    includeOverviewTable = true,
    includeReadiness = true,
    watermark,
    schoolName,
    teacherName,
  } = options;
  const isRtl = lang === 'ar';
  const folderMap = new Map(folders.map((f) => [f.id, f.name]));

  const watermarkText = resolvePdfWatermarkText(watermark, {
    schoolName,
    teacherName,
    lang,
  });
  const watermarkHtml = watermarkText
    ? buildPdfWatermarkOverlayHtml(watermarkText, {
        strength: watermark?.strength || 'subtle',
        fixedForPrint: true,
      })
    : '';

  const coverHtml = buildCoverAndKpisHtml(options);
  const tocHtml = includeOverviewTable ? buildOverviewTableHtml(projects, folderMap, lang) : '';
  const cardsHeading = `<h2 class="sr-section-heading">${
    isRtl ? 'الملخصات التنفيذية التفصيلية للدروس' : 'Detailed Lesson Executive Summaries'
  }</h2>`;
  const cardsHtml = projects
    .map((p, i) => buildLessonSummaryCardHtml(p, i, folderMap, lang, includeReadiness))
    .join('');

  return `<!DOCTYPE html>
<html lang="${isRtl ? 'ar' : 'en'}" dir="${isRtl ? 'rtl' : 'ltr'}">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(isRtl ? 'تقرير ملخصات الدروس' : 'Lesson Summaries Report')}</title>
  <style>
    ${buildReportStyles(templateId, isRtl)}
    ${getPdfWatermarkStyles(lang)}
  </style>
</head>
<body>
  <div class="sr-doc" style="position:relative; padding:18px 20px;">
    ${watermarkHtml}
    <div style="position:relative; z-index:1;">
      ${coverHtml}
      ${tocHtml}
      ${cardsHeading}
      ${cardsHtml}
    </div>
  </div>
</body>
</html>`;
}

function createEl(html: string): HTMLElement {
  const wrap = document.createElement('div');
  wrap.innerHTML = html.trim();
  return wrap.firstElementChild as HTMLElement;
}

export interface LessonSummariesPdfExportResult {
  filename: string;
  lessonsCount: number;
  pageCount: number;
}

/**
 * Exports all selected teacher lesson summaries as a crisp, paginated A4 PDF report
 * with zero mid-card cuts and full Arabic RTL font rendering.
 */
export async function downloadLessonSummariesPdfReport(
  options: LessonSummariesReportOptions
): Promise<LessonSummariesPdfExportResult | null> {
  const {
    projects,
    folders = [],
    lang,
    templateId = 'official_classic',
    includeOverviewTable = true,
    includeReadiness = true,
    watermark,
    schoolName,
    teacherName,
  } = options;
  if (projects.length === 0) return null;

  const isRtl = lang === 'ar';
  const folderMap = new Map(folders.map((f) => [f.id, f.name]));

  const [{ jsPDF }, { toPng }] = await Promise.all([
    import('jspdf'),
    import('html-to-image'),
  ]);
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const pageW = 794;
  const pageH = 1123;
  const padX = 34;
  const padY = 30;
  const footerH = 30;
  const maxBodyH = pageH - padY * 2 - footerH - 8;

  const watermarkText = resolvePdfWatermarkText(watermark, {
    schoolName,
    teacherName,
    lang,
  });
  const watermarkOverlayHtml = watermarkText
    ? buildPdfWatermarkOverlayHtml(watermarkText, {
        strength: watermark?.strength || 'subtle',
      })
    : '';

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-10000px';
  host.style.top = '0';
  host.style.width = `${pageW}px`;
  host.style.background = '#FFFFFF';
  host.style.zIndex = '-1';
  host.setAttribute('dir', isRtl ? 'rtl' : 'ltr');

  const styleEl = document.createElement('style');
  styleEl.textContent = `${buildReportStyles(templateId, isRtl)}\n${getPdfWatermarkStyles(lang)}`;
  host.appendChild(styleEl);
  document.body.appendChild(host);

  try {
    const probe = document.createElement('div');
    probe.className = 'sr-doc';
    probe.style.width = `${pageW - padX * 2}px`;
    probe.style.position = 'relative';
    host.appendChild(probe);

    const pagesHtml: string[] = [];
    const commitPage = () => {
      if (probe.innerHTML.trim()) {
        pagesHtml.push(probe.innerHTML);
        probe.innerHTML = '';
      }
    };

    const appendBlock = (html: string) => {
      const el = createEl(html);
      probe.appendChild(el);
      if (probe.children.length > 1 && probe.scrollHeight > maxBodyH) {
        el.remove();
        commitPage();
        probe.appendChild(el);
      }
    };

    // Cover + KPIs
    appendBlock(`<div>${buildCoverAndKpisHtml(options)}</div>`);

    // Overview Index Table (split rows across pages cleanly if there are many lessons)
    if (includeOverviewTable && projects.length > 0) {
      const chunkSize = 14;
      for (let start = 0; start < projects.length; start += chunkSize) {
        const slice = projects.slice(start, start + chunkSize);
        const rowsHtml = slice
          .map((proj, offset) => {
            const idx = start + offset;
            const folderName = proj.folderId ? folderMap.get(proj.folderId) || '' : '';
            const slides = getProjectSlidesCount(proj);
            const qs = getProjectQuestionsCount(proj);
            const readiness = computeProjectModuleReadiness(proj, lang);
            return `
              <tr>
                <td style="text-align:center; font-weight:700;">${formatNum(idx + 1, isRtl)}</td>
                <td style="font-weight:700;">${escapeHtml(proj.title)}</td>
                <td>${escapeHtml([proj.subject, proj.grade].filter(Boolean).join(' · '))}</td>
                <td>${escapeHtml(folderName || proj.semester || '—')}</td>
                <td style="text-align:center;">${formatNum(slides, isRtl)} / ${formatNum(qs, isRtl)}</td>
                <td style="text-align:center; font-weight:700;">${formatNum(readiness.readyCount, isRtl)}/${formatNum(readiness.totalCount, isRtl)}</td>
              </tr>
            `;
          })
          .join('');
        const tableBlock = `
          <div>
            ${
              start === 0
                ? `<h2 class="sr-section-heading">${
                    isRtl ? 'فهرس الدروس المشمولة في التقرير' : 'Index of Included Lessons'
                  }</h2>`
                : ''
            }
            <table class="sr-toc-table">
              <thead>
                <tr>
                  <th style="width:6%; text-align:center;">#</th>
                  <th style="width:32%;">${isRtl ? 'عنوان الدرس' : 'Lesson Title'}</th>
                  <th style="width:22%;">${isRtl ? 'المادة والصف' : 'Subject & Grade'}</th>
                  <th style="width:18%;">${isRtl ? 'المجلد / الفصل' : 'Folder / Term'}</th>
                  <th style="width:12%; text-align:center;">${isRtl ? 'شرائح / أسئلة' : 'Slides / Qs'}</th>
                  <th style="width:10%; text-align:center;">${isRtl ? 'الجاهزية' : 'Ready'}</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        `;
        appendBlock(tableBlock);
      }
    }

    // Section heading + individual summary cards
    appendBlock(
      `<h2 class="sr-section-heading">${
        isRtl ? 'الملخصات التنفيذية التفصيلية للدروس' : 'Detailed Lesson Executive Summaries'
      }</h2>`
    );

    for (let i = 0; i < projects.length; i += 1) {
      appendBlock(buildLessonSummaryCardHtml(projects[i], i, folderMap, lang, includeReadiness));
    }

    commitPage();
    probe.remove();

    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const footerBrand =
      schoolName?.trim() ||
      (isRtl ? 'المعلّم الذكي – تقرير ملخصات الدروس' : 'Smart Teacher AI – Lesson Summaries');

    for (let pIdx = 0; pIdx < pagesHtml.length; pIdx += 1) {
      const pageEl = document.createElement('div');
      pageEl.className = 'sr-doc';
      pageEl.style.width = `${pageW}px`;
      pageEl.style.height = `${pageH}px`;
      pageEl.style.padding = `${padY}px ${padX}px`;
      pageEl.style.display = 'flex';
      pageEl.style.flexDirection = 'column';
      pageEl.style.justifyContent = 'space-between';
      pageEl.style.position = 'relative';
      pageEl.style.background = '#FFFFFF';
      pageEl.style.overflow = 'hidden';
      pageEl.setAttribute('dir', isRtl ? 'rtl' : 'ltr');

      const pageCounter = isRtl
        ? `صفحة ${toArabicDigits(pIdx + 1)} من ${toArabicDigits(pagesHtml.length)}`
        : `Page ${pIdx + 1} of ${pagesHtml.length}`;

      pageEl.innerHTML = `
        ${watermarkOverlayHtml}
        <div style="position:relative; z-index:1;">${pagesHtml[pIdx]}</div>
        <div class="sr-footer" style="position:relative; z-index:1;">
          <span>${escapeHtml(footerBrand)}</span>
          <span>${escapeHtml(teacherName?.trim() || '')}</span>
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

      if (pIdx > 0) pdf.addPage('a4', 'portrait');
      pdf.addImage(imgData, 'PNG', 0, 0, 210, 297, undefined, 'FAST');
    }

    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = isRtl
      ? `تقرير_ملخصات_الدروس_${dateStamp}.pdf`
      : `teacher_lesson_summaries_${dateStamp}.pdf`;
    pdf.save(filename);
    return {
      filename,
      lessonsCount: projects.length,
      pageCount: pagesHtml.length,
    };
  } finally {
    host.remove();
  }
}

export function printLessonSummariesReport(options: LessonSummariesReportOptions): void {
  const html = buildLessonSummariesReportHtml(options);
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc) {
    iframe.remove();
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  window.setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      window.setTimeout(() => iframe.remove(), 1200);
    }
  }, 350);
}
