import type { AppLanguage, LessonProject, TeacherProfile } from '../types/lesson';
import {
  loadCrossLessonChangelog,
  type CrossLessonChangelogItem,
  type LessonActivityComponentKey,
} from './lessonActivityLogService';
import { computeProjectModuleReadiness } from './moduleReadiness';
import { toArabicDigits } from './competitionPdfExporter';
import {
  escapePrintHtml,
  isSafePrintImageUrl,
  printHtmlViaHiddenIframe,
  sanitizeExportFilename,
} from './pdfPrintCore';

export type ActivityReportPeriod = 'all' | '30d' | '7d';

export interface ActivityReportPdfOptions {
  projects: LessonProject[];
  teacher?: Partial<TeacherProfile> | null;
  lang: AppLanguage;
  period?: ActivityReportPeriod;
  changelogOverride?: CrossLessonChangelogItem[];
  generatedAt?: Date;
}

export interface ActivityCategoryMetric {
  id: string;
  labelAr: string;
  labelEn: string;
  count: number;
  lessonsCovered: number;
  coveragePercent: number;
}

export interface ActivityLessonSummaryRow {
  id: string;
  title: string;
  subject: string;
  grade: string;
  classroomActivitiesCount: number;
  interactiveCount: number;
  hasCompetition: boolean;
  hasGame: boolean;
  hasReel: boolean;
  slidesCount: number;
  questionsCount: number;
  readinessPercent: number;
  scheduledDate: string;
  updatedAtLabel: string;
}

export interface ActivityReportDataset {
  generatedAt: Date;
  period: ActivityReportPeriod;
  periodLabel: string;
  totalLessons: number;
  totalInteractiveDeliverables: number;
  totalClassroomActivities: number;
  totalSlides: number;
  totalQuestions: number;
  totalScheduledSessions: number;
  totalActivityEvents: number;
  teacherActionsCount: number;
  aiActionsCount: number;
  averageReadinessPercent: number;
  categoryMetrics: ActivityCategoryMetric[];
  lessonRows: ActivityLessonSummaryRow[];
  recentEvents: CrossLessonChangelogItem[];
}

export interface ActivityReportPdfExportResult {
  fileName: string;
  lessonsCount: number;
  eventsCount: number;
  pageCount: number;
}

function formatNum(value: number, isRtl: boolean): string {
  const safe = String(Math.max(0, Math.round(Number.isFinite(value) ? value : 0)));
  return isRtl ? toArabicDigits(safe) : safe;
}

function parseTimestampMs(raw: unknown): number {
  if (!raw) return 0;
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? 0 : raw.getTime();
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof raw === 'object' && raw !== null) {
    const obj = raw as { toMillis?: () => number; toDate?: () => Date; seconds?: number };
    if (typeof obj.toMillis === 'function') {
      try {
        return obj.toMillis();
      } catch {
        return 0;
      }
    }
    if (typeof obj.toDate === 'function') {
      try {
        return obj.toDate().getTime();
      } catch {
        return 0;
      }
    }
    if (typeof obj.seconds === 'number') {
      return obj.seconds * 1000;
    }
  }
  return 0;
}

function formatShortDate(raw: unknown, lang: AppLanguage): string {
  const ms = parseTimestampMs(raw);
  if (!ms) return '—';
  try {
    return new Date(ms).toLocaleDateString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-US', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  } catch {
    return new Date(ms).toISOString().slice(0, 10);
  }
}

function formatDateTime(iso: string, lang: AppLanguage): string {
  const ms = parseTimestampMs(iso);
  if (!ms) return '—';
  try {
    return new Date(ms).toLocaleString(lang === 'ar' ? 'ar-SA-u-nu-latn' : 'en-US', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
  }
}

function resolvePeriodLabel(period: ActivityReportPeriod, lang: AppLanguage): string {
  if (period === '7d') return lang === 'ar' ? 'آخر 7 أيام' : 'Last 7 Days';
  if (period === '30d') return lang === 'ar' ? 'آخر 30 يومًا' : 'Last 30 Days';
  return lang === 'ar' ? 'كامل السجل والأنشطة' : 'All-Time Activities';
}

function resolveComponentLabel(component: LessonActivityComponentKey, lang: AppLanguage): string {
  const map: Record<LessonActivityComponentKey, { ar: string; en: string }> = {
    plan: { ar: 'خطة التحضير', en: 'Lesson Plan' },
    questions: { ar: 'بنك الأسئلة', en: 'Question Bank' },
    presentation: { ar: 'العرض التقديمي', en: 'Presentation' },
    interactive: { ar: 'الدرس التفاعلي', en: 'Interactive Lesson' },
    competition: { ar: 'المسابقة الإلكترونية', en: 'Competition' },
    game: { ar: 'الألعاب التعليمية', en: 'Educational Game' },
    reel: { ar: 'فيديو الريلز', en: 'Educational Reel' },
    metadata: { ar: 'التصنيف والصف', en: 'Grade & Metadata' },
    schedule: { ar: 'التقويم والجدولة', en: 'Calendar Schedule' },
    summary: { ar: 'الملخص التنفيذي', en: 'Executive Summary' },
    sync: { ar: 'المزامنة الذكية', en: 'Smart Sync' },
    restore: { ar: 'استعادة نسخة', en: 'Restore' },
  };
  const found = map[component];
  return found ? (lang === 'ar' ? found.ar : found.en) : component;
}

/**
 * Pure deterministic aggregator for dashboard activity reports.
 */
export function buildActivityReportData(options: ActivityReportPdfOptions): ActivityReportDataset {
  const { projects, lang } = options;
  const period: ActivityReportPeriod = options.period || 'all';
  const generatedAt = options.generatedAt || new Date();
  const cutoffMs =
    period === '7d'
      ? generatedAt.getTime() - 7 * 24 * 60 * 60 * 1000
      : period === '30d'
      ? generatedAt.getTime() - 30 * 24 * 60 * 60 * 1000
      : 0;

  const activeProjects = projects.filter((p) => p.status !== 'archived');
  const scopedProjects =
    cutoffMs > 0
      ? activeProjects.filter((p) => {
          const ts = Math.max(parseTimestampMs(p.updatedAt), parseTimestampMs(p.createdAt));
          return ts === 0 || ts >= cutoffMs;
        })
      : activeProjects;

  const effectiveProjects = scopedProjects.length > 0 ? scopedProjects : activeProjects;

  const rawEvents =
    options.changelogOverride !== undefined
      ? options.changelogOverride
      : loadCrossLessonChangelog(effectiveProjects);

  const filteredEvents =
    cutoffMs > 0
      ? rawEvents.filter((ev) => parseTimestampMs(ev.createdAt) >= cutoffMs)
      : rawEvents;

  let totalClassroomActivities = 0;
  let lessonsWithClassroomActivities = 0;
  let interactiveLessonsCount = 0;
  let competitionsCount = 0;
  let gamesCount = 0;
  let reelsCount = 0;
  let scheduledSessionsCount = 0;
  let totalSlides = 0;
  let totalQuestions = 0;
  let readinessSum = 0;

  const lessonRows: ActivityLessonSummaryRow[] = effectiveProjects.map((project) => {
    const classroomCount = project.lessonPlan?.activities?.length || 0;
    const hasInteractive = Boolean(
      project.interactiveLesson || project.indexSummary?.hasInteractive
    );
    const hasCompetition = Boolean(
      project.electronicCompetition || project.indexSummary?.hasCompetition
    );
    const hasGame = Boolean(project.educationalGame || project.indexSummary?.hasGame);
    const hasReel = Boolean(project.educationalReel || project.indexSummary?.hasReel);
    const slidesCount =
      project.presentation?.slides?.length ??
      (project.isLightweightIndex ? project.indexSummary?.slidesCount || 0 : 0);
    const questionsCount =
      project.questionBank?.length ??
      (project.isLightweightIndex ? project.indexSummary?.questionsCount || 0 : 0);
    const readiness = computeProjectModuleReadiness(project, lang);
    const readinessPercent =
      readiness.totalCount > 0
        ? Math.round((readiness.readyCount / readiness.totalCount) * 100)
        : 0;

    totalClassroomActivities += classroomCount;
    if (classroomCount > 0) lessonsWithClassroomActivities += 1;
    if (hasInteractive) interactiveLessonsCount += 1;
    if (hasCompetition) competitionsCount += 1;
    if (hasGame) gamesCount += 1;
    if (hasReel) reelsCount += 1;
    if (project.scheduledSession?.date) scheduledSessionsCount += 1;
    totalSlides += slidesCount;
    totalQuestions += questionsCount;
    readinessSum += readinessPercent;

    return {
      id: project.id,
      title: project.title || (lang === 'ar' ? 'درس بدون عنوان' : 'Untitled Lesson'),
      subject: project.subject || '—',
      grade: project.grade || (lang === 'ar' ? 'غير محدد' : 'Unspecified'),
      classroomActivitiesCount: classroomCount,
      interactiveCount: Number(hasInteractive),
      hasCompetition,
      hasGame,
      hasReel,
      slidesCount,
      questionsCount,
      readinessPercent,
      scheduledDate: project.scheduledSession?.date || '—',
      updatedAtLabel: formatShortDate(project.updatedAt || project.createdAt, lang),
    };
  });

  const denom = Math.max(effectiveProjects.length, 1);
  const pct = (n: number) => Math.min(100, Math.round((n / denom) * 100));

  const categoryMetrics: ActivityCategoryMetric[] = [
    {
      id: 'interactive',
      labelAr: 'الدروس والأنشطة التفاعلية',
      labelEn: 'Interactive Lessons & Activities',
      count: interactiveLessonsCount,
      lessonsCovered: interactiveLessonsCount,
      coveragePercent: pct(interactiveLessonsCount),
    },
    {
      id: 'competition',
      labelAr: 'المسابقات الإلكترونية الصفّية',
      labelEn: 'Electronic Classroom Competitions',
      count: competitionsCount,
      lessonsCovered: competitionsCount,
      coveragePercent: pct(competitionsCount),
    },
    {
      id: 'game',
      labelAr: 'الألعاب التعليمية التفاعلية',
      labelEn: 'Interactive Educational Games',
      count: gamesCount,
      lessonsCovered: gamesCount,
      coveragePercent: pct(gamesCount),
    },
    {
      id: 'reel',
      labelAr: 'مقاطع الريلز التربوية',
      labelEn: 'Educational Video Reels',
      count: reelsCount,
      lessonsCovered: reelsCount,
      coveragePercent: pct(reelsCount),
    },
    {
      id: 'classroom',
      labelAr: 'الأنشطة الصفّية في الخطط',
      labelEn: 'Lesson Plan Classroom Activities',
      count: totalClassroomActivities,
      lessonsCovered: lessonsWithClassroomActivities,
      coveragePercent: pct(lessonsWithClassroomActivities),
    },
    {
      id: 'schedule',
      labelAr: 'الحصص والأنشطة المجدولة',
      labelEn: 'Scheduled Calendar Sessions',
      count: scheduledSessionsCount,
      lessonsCovered: scheduledSessionsCount,
      coveragePercent: pct(scheduledSessionsCount),
    },
  ];

  const teacherActionsCount = filteredEvents.filter((e) => e.resolvedActor === 'teacher').length;
  const aiActionsCount = filteredEvents.filter((e) => e.resolvedActor === 'ai').length;
  const totalInteractiveDeliverables =
    interactiveLessonsCount + competitionsCount + gamesCount + reelsCount;

  return {
    generatedAt,
    period,
    periodLabel: resolvePeriodLabel(period, lang),
    totalLessons: effectiveProjects.length,
    totalInteractiveDeliverables,
    totalClassroomActivities,
    totalSlides,
    totalQuestions,
    totalScheduledSessions: scheduledSessionsCount,
    totalActivityEvents: filteredEvents.length,
    teacherActionsCount,
    aiActionsCount,
    averageReadinessPercent:
      effectiveProjects.length > 0 ? Math.round(readinessSum / effectiveProjects.length) : 0,
    categoryMetrics,
    lessonRows,
    recentEvents: filteredEvents.slice(0, 45),
  };
}

function buildReportCss(isRtl: boolean): string {
  const dir = isRtl ? 'rtl' : 'ltr';
  const align = isRtl ? 'right' : 'left';
  const fontStack = isRtl
    ? "'Cairo', 'Tajawal', 'Noto Naskh Arabic', 'Segoe UI', Tahoma, sans-serif"
    : "'Plus Jakarta Sans', 'Cairo', 'Segoe UI', sans-serif";

  return `
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #FFFFFF;
      color: #0F172A;
      font-family: ${fontStack};
      direction: ${dir};
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .ar-doc {
      width: 100%;
      color: #0F172A;
      font-size: 11px;
      line-height: 1.55;
    }
    .ar-banner {
      background: linear-gradient(135deg, #0B1F3A 0%, #132E52 100%);
      color: #FFFFFF;
      border-radius: 10px;
      padding: 16px 20px;
      border-bottom: 3px solid #C6A253;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      margin-bottom: 12px;
    }
    .ar-eyebrow {
      font-size: 9.5px;
      font-weight: 700;
      color: #E5C67E;
      margin-bottom: 3px;
    }
    .ar-title {
      font-size: 17px;
      font-weight: 800;
      margin: 0;
      line-height: 1.3;
    }
    .ar-subtitle {
      font-size: 10px;
      color: #CBD5E1;
      margin-top: 4px;
    }
    .ar-logo {
      width: 48px;
      height: 48px;
      border-radius: 8px;
      background: #FFFFFF;
      padding: 4px;
      object-fit: contain;
      flex-shrink: 0;
    }
    .ar-meta-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 7px;
      margin-bottom: 12px;
      background: #FAF5E8;
      border: 1px solid #DFC78B;
      border-radius: 8px;
      padding: 9px 12px;
    }
    .ar-meta-item {
      font-size: 10px;
    }
    .ar-meta-key {
      color: #64748B;
      font-weight: 700;
      display: block;
      font-size: 9px;
    }
    .ar-meta-val {
      color: #0B1F3A;
      font-weight: 800;
    }
    .ar-kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
      margin-bottom: 14px;
    }
    .ar-kpi-card {
      background: #F8FAFC;
      border: 1px solid #CBD5E1;
      border-top: 3px solid #0B1F3A;
      border-radius: 8px;
      padding: 9px 10px;
      text-align: center;
    }
    .ar-kpi-card.gold {
      border-top-color: #C6A253;
    }
    .ar-kpi-card.emerald {
      border-top-color: #047857;
    }
    .ar-kpi-val {
      font-size: 16px;
      font-weight: 800;
      color: #0B1F3A;
      font-variant-numeric: tabular-nums;
    }
    .ar-kpi-label {
      font-size: 9px;
      font-weight: 700;
      color: #475569;
      margin-top: 2px;
    }
    .ar-section-title {
      font-size: 12px;
      font-weight: 800;
      color: #0B1F3A;
      margin: 0 0 8px 0;
      padding-bottom: 4px;
      border-bottom: 1.5px solid #C6A253;
    }
    .ar-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 14px;
      font-size: 10px;
    }
    .ar-table th {
      background: #0B1F3A;
      color: #FFFFFF;
      font-weight: 700;
      padding: 6px 7px;
      text-align: ${align};
      border: 1px solid #1E3A5F;
    }
    .ar-table td {
      padding: 5.5px 7px;
      border: 1px solid #CBD5E1;
      vertical-align: top;
      color: #1E293B;
    }
    .ar-table tbody tr:nth-child(even) {
      background: #F8FAFC;
    }
    .ar-bar-track {
      width: 100%;
      height: 6px;
      background: #E2E8F0;
      border-radius: 999px;
      overflow: hidden;
      margin-top: 3px;
    }
    .ar-bar-fill {
      height: 100%;
      background: #047857;
      border-radius: 999px;
    }
    .ar-badge {
      display: inline-block;
      padding: 1.5px 6px;
      border-radius: 4px;
      font-size: 8.5px;
      font-weight: 700;
      white-space: nowrap;
    }
    .ar-badge.teacher {
      background: #E0F2FE;
      color: #0369A1;
    }
    .ar-badge.ai {
      background: #FEF3C7;
      color: #92400E;
    }
    .ar-badge.ok {
      background: #DCFCE7;
      color: #166534;
    }
    .ar-badge.muted {
      background: #F1F5F9;
      color: #64748B;
    }
    .ar-empty {
      padding: 12px;
      text-align: center;
      color: #64748B;
      background: #F8FAFC;
      border: 1px dashed #CBD5E1;
      border-radius: 8px;
      margin-bottom: 12px;
      font-size: 10.5px;
    }
    .ar-footer {
      border-top: 1px solid #CBD5E1;
      padding-top: 6px;
      margin-top: 8px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 9px;
      color: #64748B;
    }
    @media print {
      @page { size: A4 portrait; margin: 12mm; }
      tr { break-inside: avoid; page-break-inside: avoid; }
    }
  `;
}

function buildCoverAndMetricsBlock(
  data: ActivityReportDataset,
  teacher: Partial<TeacherProfile> | null | undefined,
  lang: AppLanguage
): string {
  const isRtl = lang === 'ar';
  const teacherName = (teacher?.displayName || '').trim() || (isRtl ? 'المعلّم' : 'Teacher');
  const schoolName = (teacher?.schoolName || '').trim() || (isRtl ? 'منصة المعلّم الذكي' : 'Smart Teacher Platform');
  const specialty = (teacher?.specialty || '').trim() || (isRtl ? 'التربية والتعليم' : 'Education');
  const fileNo = (teacher?.fileNumber || '').trim() || '—';
  const dateLabel = formatShortDate(data.generatedAt, lang);
  const logoHtml = isSafePrintImageUrl(teacher?.schoolLogoDataUrl)
    ? `<img src="${escapePrintHtml(teacher?.schoolLogoDataUrl)}" alt="" class="ar-logo" />`
    : '';

  return `
    <div>
      <div class="ar-banner">
        <div>
          <div class="ar-eyebrow">${escapePrintHtml(schoolName)} · ${escapePrintHtml(data.periodLabel)}</div>
          <h1 class="ar-title">${escapePrintHtml(
            isRtl ? 'تقرير الأنشطة والإنجاز التعليمي الشامل' : 'Comprehensive Teaching Activity Report'
          )}</h1>
          <div class="ar-subtitle">${escapePrintHtml(
            isRtl
              ? `إعداد: ${teacherName} • تاريخ الإصدار: ${dateLabel}`
              : `Prepared by: ${teacherName} • Generated: ${dateLabel}`
          )}</div>
        </div>
        ${logoHtml}
      </div>

      <div class="ar-meta-grid">
        <div class="ar-meta-item">
          <span class="ar-meta-key">${isRtl ? 'اسم المعلم' : 'Teacher Name'}</span>
          <span class="ar-meta-val">${escapePrintHtml(teacherName)}</span>
        </div>
        <div class="ar-meta-item">
          <span class="ar-meta-key">${isRtl ? 'التخصص / القسم' : 'Specialty'}</span>
          <span class="ar-meta-val">${escapePrintHtml(specialty)}</span>
        </div>
        <div class="ar-meta-item">
          <span class="ar-meta-key">${isRtl ? 'الرقم الوظيفي / الملف' : 'Staff / File No.'}</span>
          <span class="ar-meta-val">${escapePrintHtml(fileNo)}</span>
        </div>
      </div>

      <div class="ar-kpi-grid">
        <div class="ar-kpi-card">
          <div class="ar-kpi-val">${formatNum(data.totalLessons, isRtl)}</div>
          <div class="ar-kpi-label">${isRtl ? 'الدروس المشمولة' : 'Lessons Covered'}</div>
        </div>
        <div class="ar-kpi-card emerald">
          <div class="ar-kpi-val">${formatNum(data.totalInteractiveDeliverables, isRtl)}</div>
          <div class="ar-kpi-label">${isRtl ? 'الأنشطة والمسابقات والألعاب' : 'Interactive Deliverables'}</div>
        </div>
        <div class="ar-kpi-card gold">
          <div class="ar-kpi-val">${formatNum(data.totalActivityEvents, isRtl)}</div>
          <div class="ar-kpi-label">${isRtl ? 'أحداث سجل النشاط' : 'Activity Log Events'}</div>
        </div>
        <div class="ar-kpi-card">
          <div class="ar-kpi-val">${formatNum(data.averageReadinessPercent, isRtl)}%</div>
          <div class="ar-kpi-label">${isRtl ? 'متوسط جاهزية الحقائب' : 'Avg. Package Readiness'}</div>
        </div>
      </div>
    </div>
  `;
}

function buildCategoriesBlock(data: ActivityReportDataset, lang: AppLanguage): string {
  const isRtl = lang === 'ar';
  const rows = data.categoryMetrics
    .map(
      (cat) => `
      <tr>
        <td style="font-weight:700;">${escapePrintHtml(isRtl ? cat.labelAr : cat.labelEn)}</td>
        <td style="text-align:center; font-weight:800;">${formatNum(cat.count, isRtl)}</td>
        <td style="text-align:center;">${formatNum(cat.lessonsCovered, isRtl)} / ${formatNum(data.totalLessons, isRtl)}</td>
        <td>
          <div style="display:flex; justify-content:space-between; font-size:9px; font-weight:700;">
            <span>${formatNum(cat.coveragePercent, isRtl)}%</span>
          </div>
          <div class="ar-bar-track">
            <div class="ar-bar-fill" style="width:${cat.coveragePercent}%;"></div>
          </div>
        </td>
      </tr>
    `
    )
    .join('');

  return `
    <div>
      <h2 class="ar-section-title">${
        isRtl
          ? '1. ملخص توزيع الأنشطة التعليمية والتفاعلية'
          : '1. Educational & Interactive Activities Breakdown'
      }</h2>
      <table class="ar-table">
        <thead>
          <tr>
            <th style="width:40%;">${isRtl ? 'نوع النشاط / المخرج' : 'Activity Category'}</th>
            <th style="width:16%; text-align:center;">${isRtl ? 'العدد الإجمالي' : 'Total Count'}</th>
            <th style="width:20%; text-align:center;">${isRtl ? 'الدروس المغطاة' : 'Lessons Covered'}</th>
            <th style="width:24%;">${isRtl ? 'نسبة التغطية' : 'Coverage Rate'}</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
}

function buildLessonActivityTableChunks(
  data: ActivityReportDataset,
  lang: AppLanguage,
  chunkSize = 12
): string[] {
  const isRtl = lang === 'ar';
  if (data.lessonRows.length === 0) {
    return [
      `<div>
        <h2 class="ar-section-title">${
          isRtl ? '2. سجل أنشطة الدروس والتنفيذ' : '2. Lesson Activities & Readiness Matrix'
        }</h2>
        <div class="ar-empty">${
          isRtl ? 'لا توجد دروس مسجّلة ضمن النطاق الزمني المحدد.' : 'No lessons recorded in this period.'
        }</div>
      </div>`,
    ];
  }

  const chunks: string[] = [];
  for (let start = 0; start < data.lessonRows.length; start += chunkSize) {
    const slice = data.lessonRows.slice(start, start + chunkSize);
    const rowsHtml = slice
      .map((row, offset) => {
        const badges: string[] = [];
        if (row.interactiveCount > 0) badges.push(isRtl ? 'تفاعلي' : 'Interactive');
        if (row.hasCompetition) badges.push(isRtl ? 'مسابقة' : 'Quiz');
        if (row.hasGame) badges.push(isRtl ? 'لعبة' : 'Game');
        if (row.hasReel) badges.push(isRtl ? 'ريلز' : 'Reel');
        if (row.classroomActivitiesCount > 0) {
          badges.push(
            isRtl
              ? `${toArabicDigits(row.classroomActivitiesCount)} نشاط صفّي`
              : `${row.classroomActivitiesCount} class act.`
          );
        }

        const badgeHtml =
          badges.length > 0
            ? badges
                .map((b) => `<span class="ar-badge ok" style="margin:1px;">${escapePrintHtml(b)}</span>`)
                .join(' ')
            : `<span class="ar-badge muted">${isRtl ? 'تحضير أساسي' : 'Core prep'}</span>`;

        return `
          <tr>
            <td style="text-align:center; font-weight:700;">${formatNum(start + offset + 1, isRtl)}</td>
            <td style="font-weight:700;">${escapePrintHtml(row.title)}</td>
            <td>${escapePrintHtml(`${row.subject} · ${row.grade}`)}</td>
            <td>${badgeHtml}</td>
            <td style="text-align:center;">${formatNum(row.slidesCount, isRtl)} / ${formatNum(row.questionsCount, isRtl)}</td>
            <td style="text-align:center; font-weight:700;">${formatNum(row.readinessPercent, isRtl)}%</td>
            <td style="text-align:center;">${escapePrintHtml(row.updatedAtLabel)}</td>
          </tr>
        `;
      })
      .join('');

    chunks.push(`
      <div>
        ${
          start === 0
            ? `<h2 class="ar-section-title">${
                isRtl ? '2. سجل أنشطة الدروس والجاهزية' : '2. Lesson Activities & Readiness Matrix'
              }</h2>`
            : ''
        }
        <table class="ar-table">
          <thead>
            <tr>
              <th style="width:5%; text-align:center;">#</th>
              <th style="width:24%;">${isRtl ? 'عنوان الدرس' : 'Lesson'}</th>
              <th style="width:18%;">${isRtl ? 'المادة والصف' : 'Subject & Grade'}</th>
              <th style="width:25%;">${isRtl ? 'الأنشطة الجاهزة' : 'Ready Activities'}</th>
              <th style="width:10%; text-align:center;">${isRtl ? 'شرائح/أسئلة' : 'Slides/Qs'}</th>
              <th style="width:8%; text-align:center;">${isRtl ? 'الجاهزية' : 'Ready'}</th>
              <th style="width:10%; text-align:center;">${isRtl ? 'التحديث' : 'Updated'}</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `);
  }
  return chunks;
}

function buildChangelogChunks(
  data: ActivityReportDataset,
  lang: AppLanguage,
  chunkSize = 14
): string[] {
  const isRtl = lang === 'ar';
  if (data.recentEvents.length === 0) {
    return [
      `<div>
        <h2 class="ar-section-title">${
          isRtl ? '3. السجل الزمني لنشاط المعلّم والتعديلات' : '3. Chronological Activity & Edit Log'
        }</h2>
        <div class="ar-empty">${
          isRtl
            ? 'لم تُسجّل تعديلات تفصيلية إضافية ضمن هذه الفترة بعد.'
            : 'No detailed edit activity events recorded in this timeframe yet.'
        }</div>
      </div>`,
    ];
  }

  const chunks: string[] = [];
  for (let start = 0; start < data.recentEvents.length; start += chunkSize) {
    const slice = data.recentEvents.slice(start, start + chunkSize);
    const rowsHtml = slice
      .map((ev) => {
        const actorLabel =
          ev.resolvedActor === 'ai'
            ? isRtl
              ? 'الذكاء الاصطناعي'
              : 'AI Assist'
            : isRtl
            ? 'المعلّم'
            : 'Teacher';
        const actorClass = ev.resolvedActor === 'ai' ? 'ai' : 'teacher';
        const actionLabel = isRtl ? ev.actionLabelAr : ev.actionLabelEn || ev.actionLabelAr;
        const detail = isRtl ? ev.detailsAr || '' : ev.detailsEn || ev.detailsAr || '';
        const compLabel = resolveComponentLabel(ev.component, lang);
        return `
          <tr>
            <td style="white-space:nowrap; font-size:9px;">${escapePrintHtml(
              formatDateTime(ev.createdAt, lang)
            )}</td>
            <td style="text-align:center;">
              <span class="ar-badge ${actorClass}">${escapePrintHtml(actorLabel)}</span>
            </td>
            <td style="font-weight:700;">${escapePrintHtml(ev.resolvedProjectTitle)}</td>
            <td>${escapePrintHtml(compLabel)}</td>
            <td>
              <div style="font-weight:700;">${escapePrintHtml(actionLabel)}</div>
              ${detail ? `<div style="font-size:9px; color:#64748B;">${escapePrintHtml(detail)}</div>` : ''}
            </td>
          </tr>
        `;
      })
      .join('');

    chunks.push(`
      <div>
        ${
          start === 0
            ? `<h2 class="ar-section-title">${
                isRtl
                  ? `3. السجل الزمني لنشاط المعلّم والتعديلات (${toArabicDigits(data.teacherActionsCount)} معلّم · ${toArabicDigits(data.aiActionsCount)} ذكاء اصطناعي)`
                  : `3. Chronological Activity Log (${data.teacherActionsCount} teacher · ${data.aiActionsCount} AI)`
              }</h2>`
            : ''
        }
        <table class="ar-table">
          <thead>
            <tr>
              <th style="width:16%;">${isRtl ? 'التاريخ والوقت' : 'Date & Time'}</th>
              <th style="width:12%; text-align:center;">${isRtl ? 'المُنفّذ' : 'Actor'}</th>
              <th style="width:22%;">${isRtl ? 'الدرس' : 'Lesson'}</th>
              <th style="width:15%;">${isRtl ? 'المكوّن' : 'Module'}</th>
              <th style="width:35%;">${isRtl ? 'تفاصيل النشاط' : 'Activity Details'}</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `);
  }
  return chunks;
}

/**
 * Builds a complete, self-contained HTML document for the Activity Report PDF.
 * Safe in both browser and Node/Vitest environments.
 */
export function buildActivityReportHtml(options: ActivityReportPdfOptions): string {
  const isRtl = options.lang === 'ar';
  const data = buildActivityReportData(options);
  const teacherName = (options.teacher?.displayName || '').trim() || (isRtl ? 'المعلّم' : 'Teacher');
  const schoolName = (options.teacher?.schoolName || '').trim() || (isRtl ? 'المعلّم الذكي' : 'Smart Teacher');
  const docTitle = isRtl ? 'تقرير الأنشطة التعليمية' : 'Teaching Activity Report';

  const bodyBlocks = [
    buildCoverAndMetricsBlock(data, options.teacher, options.lang),
    buildCategoriesBlock(data, options.lang),
    ...buildLessonActivityTableChunks(data, options.lang, 100),
    ...buildChangelogChunks(data, options.lang, 100),
  ].join('\n');

  return `<!DOCTYPE html>
<html lang="${isRtl ? 'ar' : 'en'}" dir="${isRtl ? 'rtl' : 'ltr'}">
<head>
  <meta charset="UTF-8" />
  <title>${escapePrintHtml(docTitle)}</title>
  <style>${buildReportCss(isRtl)}</style>
</head>
<body>
  <div class="ar-doc" style="padding:18px;">
    ${bodyBlocks}
    <div class="ar-footer">
      <span>${escapePrintHtml(schoolName)}</span>
      <span>${escapePrintHtml(teacherName)}</span>
      <span>${escapePrintHtml(formatShortDate(data.generatedAt, options.lang))}</span>
    </div>
  </div>
</body>
</html>`;
}

function createBlockEl(html: string): HTMLElement {
  const wrapper = document.createElement('div');
  wrapper.innerHTML = html.trim();
  return (wrapper.firstElementChild as HTMLElement) || wrapper;
}

/**
 * Generates and directly downloads a paginated, high-resolution A4 PDF file
 * with full Arabic RTL shaping directly from the main dashboard.
 */
export async function downloadActivityReportPdf(
  options: ActivityReportPdfOptions
): Promise<ActivityReportPdfExportResult> {
  const isRtl = options.lang === 'ar';
  const data = buildActivityReportData(options);
  const teacherName = (options.teacher?.displayName || '').trim();
  const schoolName = (options.teacher?.schoolName || '').trim();

  const [{ jsPDF }, { toPng }] = await Promise.all([
    import('jspdf'),
    import('html-to-image'),
  ]);

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const pageW = 794;
  const pageH = 1123;
  const padX = 32;
  const padY = 28;
  const footerH = 28;
  const maxBodyH = pageH - padY * 2 - footerH - 8;

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-10000px';
  host.style.top = '0';
  host.style.width = `${pageW}px`;
  host.style.background = '#FFFFFF';
  host.style.zIndex = '-1';
  host.setAttribute('dir', isRtl ? 'rtl' : 'ltr');

  const styleEl = document.createElement('style');
  styleEl.textContent = buildReportCss(isRtl);
  host.appendChild(styleEl);
  document.body.appendChild(host);

  try {
    const probe = document.createElement('div');
    probe.className = 'ar-doc';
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
      const el = createBlockEl(html);
      probe.appendChild(el);
      if (probe.children.length > 1 && probe.scrollHeight > maxBodyH) {
        el.remove();
        commitPage();
        probe.appendChild(el);
      }
    };

    appendBlock(buildCoverAndMetricsBlock(data, options.teacher, options.lang));
    appendBlock(buildCategoriesBlock(data, options.lang));
    for (const chunk of buildLessonActivityTableChunks(data, options.lang, 11)) {
      appendBlock(chunk);
    }
    for (const chunk of buildChangelogChunks(data, options.lang, 13)) {
      appendBlock(chunk);
    }

    commitPage();
    probe.remove();

    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const footerBrand =
      schoolName || (isRtl ? 'المعلّم الذكي – تقرير الأنشطة' : 'Smart Teacher – Activity Report');

    for (let pIdx = 0; pIdx < pagesHtml.length; pIdx += 1) {
      const pageEl = document.createElement('div');
      pageEl.className = 'ar-doc';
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
        <div>${pagesHtml[pIdx]}</div>
        <div class="ar-footer">
          <span>${escapePrintHtml(footerBrand)}</span>
          <span>${escapePrintHtml(teacherName)}</span>
          <span>${escapePrintHtml(pageCounter)}</span>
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

    const dateStamp = data.generatedAt.toISOString().slice(0, 10);
    const rawName = isRtl
      ? `تقرير_الأنشطة_${teacherName || 'المعلم'}_${dateStamp}`
      : `Activity_Report_${teacherName || 'Teacher'}_${dateStamp}`;
    const fileName = sanitizeExportFilename(rawName, `activity_report_${dateStamp}`, 'pdf');
    pdf.save(fileName);

    return {
      fileName,
      lessonsCount: data.totalLessons,
      eventsCount: data.totalActivityEvents,
      pageCount: pagesHtml.length,
    };
  } finally {
    host.remove();
  }
}

/**
 * Fallback / direct print-to-PDF dialog using the sandbox-safe hidden iframe.
 */
export function printActivityReportPdf(options: ActivityReportPdfOptions): void {
  const html = buildActivityReportHtml(options);
  printHtmlViaHiddenIframe(html, { fontWaitMs: 900, printDelayMs: 180 });
}
