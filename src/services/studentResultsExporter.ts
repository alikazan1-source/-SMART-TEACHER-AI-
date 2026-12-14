import type { AppLanguage, LessonProject, SharedSubmission } from '../types/lesson';

function escapeHtml(raw: string | undefined | null): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Prevents spreadsheet formula injection when exporting student-entered strings to Excel.
 */
function sanitizeSpreadsheetCell(value: string | undefined | null): string {
  const str = String(value ?? '').trim();
  if (!str) return '';
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function buildSafeFileBase(title: string | undefined, fallback: string): string {
  const cleaned = (title || fallback)
    .replace(/[^a-zA-Z0-9\u0600-\u06FF_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  return cleaned || fallback;
}

function formatSubmissionDate(createdAt: unknown, isRtl: boolean): string {
  let millis = 0;
  if (
    typeof createdAt === 'object' &&
    createdAt !== null &&
    'toMillis' in createdAt &&
    typeof (createdAt as { toMillis: () => number }).toMillis === 'function'
  ) {
    millis = (createdAt as { toMillis: () => number }).toMillis();
  } else if (
    typeof createdAt === 'object' &&
    createdAt !== null &&
    'seconds' in createdAt &&
    typeof (createdAt as { seconds: number }).seconds === 'number'
  ) {
    millis = (createdAt as { seconds: number }).seconds * 1000;
  } else if (typeof createdAt === 'string') {
    const parsed = Date.parse(createdAt);
    if (!Number.isNaN(parsed)) millis = parsed;
  }
  if (!millis) return '—';
  try {
    return new Date(millis).toLocaleString(isRtl ? 'ar-SA' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

function formatDurationSeconds(seconds: number | undefined, isRtl: boolean): string {
  const sec = Math.max(0, Math.round(Number(seconds) || 0));
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  if (mins === 0) return isRtl ? `${rem} ث` : `${rem}s`;
  return isRtl ? `${mins} د ${rem} ث` : `${mins}m ${rem}s`;
}

function computeSummary(submissions: SharedSubmission[]) {
  const count = submissions.length;
  const avgAccuracy =
    count > 0
      ? Math.round(submissions.reduce((sum, r) => sum + (Number(r.accuracyPct) || 0), 0) / count)
      : 0;
  const topScore =
    count > 0 ? Math.max(...submissions.map((r) => Number(r.score) || 0)) : 0;
  const avgScore =
    count > 0
      ? Math.round(submissions.reduce((sum, r) => sum + (Number(r.score) || 0), 0) / count)
      : 0;
  return { count, avgAccuracy, topScore, avgScore };
}

export async function exportStudentResultsExcel(
  project: LessonProject,
  submissions: SharedSubmission[],
  lang: AppLanguage,
  meta?: { teacherName?: string; schoolName?: string }
): Promise<void> {
  const { downloadSafeXlsx } = await import('./safeXlsxBuilder');
  const isRtl = lang === 'ar';
  const summary = computeSummary(submissions);
  const exportDate = new Date().toLocaleDateString(isRtl ? 'ar-SA' : 'en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const rows: (string | number)[][] = [
    [isRtl ? 'كشف درجات ومشاركات الطلبة' : 'Student Results Gradebook'],
    [
      isRtl ? 'عنوان الدرس:' : 'Lesson Title:',
      sanitizeSpreadsheetCell(project.title),
      isRtl ? 'المادة:' : 'Subject:',
      sanitizeSpreadsheetCell(project.subject),
    ],
    [
      isRtl ? 'الصف:' : 'Grade:',
      sanitizeSpreadsheetCell(project.grade || project.stage || '—'),
      isRtl ? 'المعلّم:' : 'Teacher:',
      sanitizeSpreadsheetCell(meta?.teacherName || '—'),
    ],
    [
      isRtl ? 'المدرسة:' : 'School:',
      sanitizeSpreadsheetCell(meta?.schoolName || '—'),
      isRtl ? 'تاريخ التصدير:' : 'Export Date:',
      exportDate,
    ],
    [],
    [
      isRtl ? 'عدد المشاركات' : 'Total Submissions',
      summary.count,
      isRtl ? 'متوسط الدقة (%)' : 'Average Accuracy (%)',
      `${summary.avgAccuracy}%`,
      isRtl ? 'أعلى نتيجة' : 'Top Score',
      summary.topScore,
    ],
    [],
    isRtl
      ? ['#', 'اسم الطالب', 'النشاط', 'النوع', 'النقاط', 'الدقة (%)', 'الزمن', 'تاريخ التسليم']
      : ['#', 'Student Name', 'Activity', 'Type', 'Score', 'Accuracy (%)', 'Time', 'Submitted At'],
  ];

  submissions.forEach((sub, idx) => {
    const typeLabel =
      sub.activityType === 'game'
        ? isRtl
          ? 'لعبة تعليمية'
          : 'Educational Game'
        : isRtl
        ? 'مسابقة تفاعلية'
        : 'Competition';
    rows.push([
      idx + 1,
      sanitizeSpreadsheetCell(sub.studentName),
      sanitizeSpreadsheetCell(sub.activityTitle || typeLabel),
      typeLabel,
      Number(sub.score) || 0,
      Number(sub.accuracyPct) || 0,
      formatDurationSeconds(sub.elapsedSeconds, isRtl),
      formatSubmissionDate(sub.createdAt, isRtl),
    ]);
  });

  const sheetName = isRtl ? 'نتائج الطلبة' : 'Student Results';
  const fileBase = buildSafeFileBase(project.title, 'student_results');
  await downloadSafeXlsx(
    [
      {
        name: sheetName,
        rows,
        colWidths: [6, 24, 28, 16, 11, 13, 14, 22],
        rtl: isRtl,
        headerRowIndex: 7,
      },
    ],
    `${fileBase}_results.xlsx`
  );
}

function buildPageHtml(params: {
  project: LessonProject;
  submissionsChunk: SharedSubmission[];
  startIndex: number;
  pageNumber: number;
  totalPages: number;
  isFirstPage: boolean;
  isRtl: boolean;
  summary: ReturnType<typeof computeSummary>;
  teacherName?: string;
  schoolName?: string;
  exportDate: string;
}): string {
  const {
    project,
    submissionsChunk,
    startIndex,
    pageNumber,
    totalPages,
    isFirstPage,
    isRtl,
    summary,
    teacherName,
    schoolName,
    exportDate,
  } = params;

  const dir = isRtl ? 'rtl' : 'ltr';
  const align = isRtl ? 'right' : 'left';
  const fontFamily = isRtl
    ? "'IBM Plex Sans Arabic', 'Cairo', 'Tajawal', sans-serif"
    : "'Plus Jakarta Sans', 'Cairo', sans-serif";

  const rowsHtml = submissionsChunk
    .map((sub, idx) => {
      const rowNum = startIndex + idx + 1;
      const typeLabel =
        sub.activityType === 'game'
          ? isRtl
            ? 'لعبة تعليمية'
            : 'Game'
          : isRtl
          ? 'مسابقة'
          : 'Competition';
      const acc = Math.max(0, Math.min(100, Math.round(Number(sub.accuracyPct) || 0)));
      const accColor = acc >= 80 ? '#145032' : acc >= 55 ? '#9A6700' : '#B42318';
      const stripe = idx % 2 === 1 ? '#F8FAF9' : '#FFFFFF';
      return `
        <tr style="background:${stripe};border-bottom:1px solid #E2E8F0;">
          <td style="padding:8px 10px;text-align:center;font-weight:700;color:#475569;">${rowNum}</td>
          <td style="padding:8px 10px;text-align:${align};font-weight:700;color:#0B1F3A;">${escapeHtml(sub.studentName)}</td>
          <td style="padding:8px 10px;text-align:${align};color:#334155;">${escapeHtml(sub.activityTitle || typeLabel)}</td>
          <td style="padding:8px 10px;text-align:center;color:#475569;">${escapeHtml(typeLabel)}</td>
          <td style="padding:8px 10px;text-align:center;font-weight:800;color:#0B1F3A;">${Number(sub.score) || 0}</td>
          <td style="padding:8px 10px;text-align:center;font-weight:800;color:${accColor};">${acc}%</td>
          <td style="padding:8px 10px;text-align:center;color:#475569;">${escapeHtml(formatDurationSeconds(sub.elapsedSeconds, isRtl))}</td>
        </tr>
      `;
    })
    .join('');

  const headerBlock = isFirstPage
    ? `
      <div style="border:2px solid #1B5E3F;border-radius:12px;overflow:hidden;margin-bottom:16px;">
        <div style="background:linear-gradient(135deg,#145032 0%,#1B5E3F 100%);color:#FFFFFF;padding:16px 20px;display:flex;justify-content:space-between;align-items:center;gap:12px;">
          <div>
            <div style="font-size:11px;font-weight:700;color:#E2C275;letter-spacing:0.3px;">
              ${escapeHtml(schoolName || (isRtl ? 'كشف نتائج الطلبة الرسمي' : 'Official Student Gradebook'))}
            </div>
            <div style="font-size:20px;font-weight:800;margin-top:4px;">
              ${isRtl ? 'تقرير درجات ومشاركات الطلبة' : 'Student Scores & Participation Report'}
            </div>
          </div>
          <div style="text-align:${isRtl ? 'left' : 'right'};font-size:11px;line-height:1.6;color:#E2F2EA;">
            <div><strong>${isRtl ? 'التاريخ:' : 'Date:'}</strong> ${escapeHtml(exportDate)}</div>
            ${teacherName ? `<div><strong>${isRtl ? 'المعلّم:' : 'Teacher:'}</strong> ${escapeHtml(teacherName)}</div>` : ''}
          </div>
        </div>
        <div style="background:#F4F9F6;padding:10px 20px;display:flex;flex-wrap:wrap;gap:18px;font-size:12px;color:#0B1F3A;border-top:1px solid #C6DFD2;">
          <div><strong style="color:#145032;">${isRtl ? 'الدرس:' : 'Lesson:'}</strong> ${escapeHtml(project.title)}</div>
          <div><strong style="color:#145032;">${isRtl ? 'المادة:' : 'Subject:'}</strong> ${escapeHtml(project.subject)}</div>
          ${project.grade || project.stage ? `<div><strong style="color:#145032;">${isRtl ? 'الصف:' : 'Grade:'}</strong> ${escapeHtml(project.grade || project.stage)}</div>` : ''}
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:16px;">
        <div style="background:#F7F9FC;border:1px solid #DCE4EE;border-radius:10px;padding:10px 12px;text-align:center;">
          <div style="font-size:11px;color:#64748B;font-weight:600;">${isRtl ? 'عدد المشاركات' : 'Submissions'}</div>
          <div style="font-size:20px;font-weight:800;color:#0B1F3A;margin-top:2px;">${summary.count}</div>
        </div>
        <div style="background:#ECF7F1;border:1px solid #C3E3D2;border-radius:10px;padding:10px 12px;text-align:center;">
          <div style="font-size:11px;color:#145032;font-weight:600;">${isRtl ? 'متوسط الدقة' : 'Avg Accuracy'}</div>
          <div style="font-size:20px;font-weight:800;color:#145032;margin-top:2px;">${summary.avgAccuracy}%</div>
        </div>
        <div style="background:#FCF8EE;border:1px solid #EAD7A3;border-radius:10px;padding:10px 12px;text-align:center;">
          <div style="font-size:11px;color:#8D6B22;font-weight:600;">${isRtl ? 'أعلى نتيجة' : 'Top Score'}</div>
          <div style="font-size:20px;font-weight:800;color:#8D6B22;margin-top:2px;">${summary.topScore}</div>
        </div>
        <div style="background:#F7F9FC;border:1px solid #DCE4EE;border-radius:10px;padding:10px 12px;text-align:center;">
          <div style="font-size:11px;color:#64748B;font-weight:600;">${isRtl ? 'متوسط النقاط' : 'Avg Score'}</div>
          <div style="font-size:20px;font-weight:800;color:#0B1F3A;margin-top:2px;">${summary.avgScore}</div>
        </div>
      </div>
    `
    : `
      <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #1B5E3F;padding-bottom:8px;margin-bottom:14px;">
        <div style="font-size:13px;font-weight:800;color:#145032;">
          ${isRtl ? 'تابع كشف نتائج الطلبة — ' : 'Continued: Student Results — '}${escapeHtml(project.title)}
        </div>
        <div style="font-size:11px;color:#64748B;">${escapeHtml(exportDate)}</div>
      </div>
    `;

  return `
    <div dir="${dir}" style="width:794px;min-height:1123px;box-sizing:border-box;padding:34px 36px;background:#FFFFFF;color:#0B1F3A;font-family:${fontFamily};display:flex;flex-direction:column;justify-content:space-between;">
      <div>
        ${headerBlock}
        <table style="width:100%;border-collapse:collapse;font-size:12px;border:1px solid #CBD5E1;border-radius:8px;overflow:hidden;">
          <thead>
            <tr style="background:#1B5E3F;color:#FFFFFF;">
              <th style="padding:9px 8px;text-align:center;width:40px;font-weight:700;">#</th>
              <th style="padding:9px 10px;text-align:${align};font-weight:700;">${isRtl ? 'اسم الطالب' : 'Student Name'}</th>
              <th style="padding:9px 10px;text-align:${align};font-weight:700;">${isRtl ? 'النشاط' : 'Activity'}</th>
              <th style="padding:9px 8px;text-align:center;width:95px;font-weight:700;">${isRtl ? 'النوع' : 'Type'}</th>
              <th style="padding:9px 8px;text-align:center;width:72px;font-weight:700;">${isRtl ? 'النقاط' : 'Score'}</th>
              <th style="padding:9px 8px;text-align:center;width:72px;font-weight:700;">${isRtl ? 'الدقة' : 'Accuracy'}</th>
              <th style="padding:9px 8px;text-align:center;width:76px;font-weight:700;">${isRtl ? 'الزمن' : 'Time'}</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </div>

      <div style="margin-top:20px;padding-top:10px;border-top:1px solid #E2E8F0;display:flex;justify-content:space-between;align-items:center;font-size:11px;color:#64748B;">
        <div>${isRtl ? 'المعلّم الذكي — كشف نتائج الطلبة' : 'Smart Teacher AI — Student Results Report'}</div>
        <div>${isRtl ? `صفحة ${pageNumber} من ${totalPages}` : `Page ${pageNumber} of ${totalPages}`}</div>
      </div>
    </div>
  `;
}

export async function downloadStudentResultsPdf(
  project: LessonProject,
  submissions: SharedSubmission[],
  lang: AppLanguage,
  meta?: { teacherName?: string; schoolName?: string }
): Promise<void> {
  const [{ toCanvas }, { jsPDF }] = await Promise.all([
    import('html-to-image'),
    import('jspdf'),
  ]);

  const isRtl = lang === 'ar';
  const summary = computeSummary(submissions);
  const exportDate = new Date().toLocaleDateString(isRtl ? 'ar-SA' : 'en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  // Paginate cleanly: 18 rows on page 1 (with banner + KPIs), 26 rows on subsequent pages
  const chunks: { items: SharedSubmission[]; startIndex: number }[] = [];
  if (submissions.length === 0) {
    chunks.push({ items: [], startIndex: 0 });
  } else {
    const firstLimit = 18;
    const nextLimit = 26;
    chunks.push({ items: submissions.slice(0, firstLimit), startIndex: 0 });
    let offset = firstLimit;
    while (offset < submissions.length) {
      chunks.push({ items: submissions.slice(offset, offset + nextLimit), startIndex: offset });
      offset += nextLimit;
    }
  }

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-10000px';
  host.style.top = '0';
  host.style.zIndex = '-1';
  host.style.pointerEvents = 'none';
  document.body.appendChild(host);

  try {
    if (document.fonts && typeof document.fonts.ready?.then === 'function') {
      await document.fonts.ready.catch(() => {});
    }

    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();

    for (let i = 0; i < chunks.length; i++) {
      host.innerHTML = buildPageHtml({
        project,
        submissionsChunk: chunks[i].items,
        startIndex: chunks[i].startIndex,
        pageNumber: i + 1,
        totalPages: chunks.length,
        isFirstPage: i === 0,
        isRtl,
        summary,
        teacherName: meta?.teacherName,
        schoolName: meta?.schoolName,
        exportDate,
      });

      const pageEl = host.firstElementChild as HTMLElement;
      const canvas = await toCanvas(pageEl, {
        pixelRatio: 2,
        backgroundColor: '#FFFFFF',
        cacheBust: false,
      });
      const imgData = canvas.toDataURL('image/jpeg', 0.92);
      if (i > 0) pdf.addPage();
      pdf.addImage(imgData, 'JPEG', 0, 0, pageW, pageH, undefined, 'FAST');
    }

    const fileBase = buildSafeFileBase(project.title, 'student_results');
    pdf.save(`${fileBase}_results.pdf`);
  } finally {
    host.remove();
  }
}
