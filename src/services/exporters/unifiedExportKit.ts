import { enforceTwelverSalutation } from '../islamicSalutationGuard';
import type { AppLanguage, LessonProject } from '../../types/lesson';

export interface UnifiedExportBranding {
  lessonTitle: string;
  subject: string;
  stage?: string;
  grade?: string;
  semester?: string;
  teacherName: string;
  schoolName?: string;
  schoolLogoUrl?: string;
  language: AppLanguage;
  dateLabel: string;
}

/**
 * Sanitizes any Arabic/English lesson title into a cross-OS safe export filename stem.
 */
export function sanitizeExportFilename(raw: string, fallback = 'smart-teacher-lesson'): string {
  const cleaned = (raw || '')
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 72);
  return cleaned || fallback;
}

/**
 * Escapes untrusted text for safe insertion into HTML/XML documents (SCORM, printable sheets, etc.).
 */
export function escapeExportHtml(text: string | undefined | null): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Normalizes and enforces Twelver Shia editorial salutation on exported Arabic/English text.
 */
export function normalizeExportText(text: string | undefined | null): string {
  return enforceTwelverSalutation(String(text ?? '').trim());
}

/**
 * Builds consistent institutional header metadata shared across PDF, Word, SCORM, and print exporters.
 */
export function buildUnifiedExportBranding(params: {
  project: Pick<LessonProject, 'title' | 'subject' | 'stage' | 'grade' | 'semester' | 'language'>;
  teacherName?: string;
  schoolName?: string;
  schoolLogoUrl?: string;
}): UnifiedExportBranding {
  const lang: AppLanguage = params.project.language === 'en' ? 'en' : 'ar';
  const locale = lang === 'ar' ? 'ar-LB' : 'en-US';
  return {
    lessonTitle: normalizeExportText(params.project.title || (lang === 'ar' ? 'درس تعليمي' : 'Lesson')),
    subject: normalizeExportText(params.project.subject || ''),
    stage: params.project.stage ? normalizeExportText(params.project.stage) : undefined,
    grade: params.project.grade ? normalizeExportText(params.project.grade) : undefined,
    semester: params.project.semester ? normalizeExportText(params.project.semester) : undefined,
    teacherName: normalizeExportText(params.teacherName || (lang === 'ar' ? 'المعلّم' : 'Teacher')),
    schoolName: params.schoolName ? normalizeExportText(params.schoolName) : undefined,
    schoolLogoUrl:
      params.schoolLogoUrl &&
      (params.schoolLogoUrl.startsWith('data:image/') || params.schoolLogoUrl.startsWith('https://'))
        ? params.schoolLogoUrl
        : undefined,
    language: lang,
    dateLabel: new Date().toLocaleDateString(locale, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }),
  };
}

/**
 * Triggers a reliable client-side Blob download without leaving leaked object URLs.
 */
export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Renders a clean, unified RTL/LTR print-ready HTML document shell for differentiated sheets,
 * parent cards, grading reports, and LMS exports.
 */
export function buildUnifiedPrintableHtml(params: {
  title: string;
  lang: AppLanguage;
  bodyHtml: string;
  dyslexiaFriendly?: boolean;
}): string {
  const dir = params.lang === 'ar' ? 'rtl' : 'ltr';
  const lineHeight = params.dyslexiaFriendly ? '2.05' : '1.7';
  const letterSpacing = params.dyslexiaFriendly ? '0.03em' : 'normal';
  const fontSize = params.dyslexiaFriendly ? '16px' : '14px';

  return `<!DOCTYPE html>
<html lang="${params.lang}" dir="${dir}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeExportHtml(params.title)}</title>
  <style>
    @page { size: A4; margin: 16mm; }
    * { box-sizing: border-box; }
    body {
      font-family: 'Cairo', 'Tajawal', 'Segoe UI', Tahoma, Arial, sans-serif;
      color: #0B1F3A;
      background: #FFFFFF;
      margin: 0;
      padding: 20px;
      font-size: ${fontSize};
      line-height: ${lineHeight};
      letter-spacing: ${letterSpacing};
    }
    .sheet { max-width: 820px; margin: 0 auto; }
    .header {
      border-bottom: 2px solid #0B1F3A;
      padding-bottom: 12px;
      margin-bottom: 18px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
    }
    .header h1 { margin: 0; font-size: 20px; color: #0B1F3A; }
    .meta { font-size: 12px; color: #475569; margin-top: 4px; }
    .card {
      border: 1px solid #CBD5E1;
      border-radius: 10px;
      padding: 14px 16px;
      margin-bottom: 14px;
      background: #F8FAFC;
      page-break-inside: avoid;
    }
    .card h2 { margin: 0 0 8px 0; font-size: 15px; color: #0B1F3A; }
    ul, ol { margin: 6px 0; padding-inline-start: 20px; }
    li { margin-bottom: 5px; }
    .footer {
      margin-top: 24px;
      padding-top: 10px;
      border-top: 1px solid #E2E8F0;
      font-size: 11px;
      color: #64748B;
      display: flex;
      justify-content: space-between;
    }
    @media print {
      body { padding: 0; }
      .no-print { display: none !important; }
    }
  </style>
</head>
<body>
  <div class="sheet">${params.bodyHtml}</div>
</body>
</html>`;
}
