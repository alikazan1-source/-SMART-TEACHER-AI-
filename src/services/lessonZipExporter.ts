import type { AppLanguage, LessonProject } from '../types/lesson';
import {
  apiBuildDocxBlob,
  apiBuildPptxBlob,
  apiBuildStudentWorksheetDocxBlob,
} from './apiClient';
import { buildPublicShareUrl } from './publicUrlService';

export type ZipExportModuleId =
  | 'plan_docx'
  | 'plan_print_html'
  | 'plan_summary_html'
  | 'student_worksheet_docx'
  | 'presentation_pptx'
  | 'interactive_html'
  | 'mindmap_flashcards_html'
  | 'questions_xlsx'
  | 'questions_csv'
  | 'competition_html'
  | 'competition_exam_html'
  | 'game_reel_html'
  | 'quality_audit_html'
  | 'share_qr_png';

export type ExportZipPresetId =
  | 'complete_package'
  | 'classroom_ready'
  | 'student_handouts'
  | 'assessment_bank'
  | 'offline_archive';

export interface ZipExportPresetDefinition {
  id: ExportZipPresetId;
  titleAr: string;
  titleEn: string;
  descAr: string;
  descEn: string;
  modules: ZipExportModuleId[];
}

export interface ZipModuleDescriptor {
  id: ZipExportModuleId;
  format: 'DOCX' | 'PPTX' | 'HTML' | 'XLSX' | 'CSV' | 'PNG';
  labelAr: string;
  labelEn: string;
  requiresServer: boolean;
  ready: boolean;
}

export interface ZipExportProgress {
  completed: number;
  total: number;
  currentLabel: string;
  phase: 'collecting' | 'compressing' | 'done';
}

export interface ZipExportResult {
  fileName: string;
  includedCount: number;
  skippedItems: Array<{ id: ZipExportModuleId; label: string; reason: string }>;
  sizeBytes: number;
}

export const ZIP_EXPORT_PRESETS: ZipExportPresetDefinition[] = [
  {
    id: 'complete_package',
    titleAr: 'الحزمة الكاملة (جميع الوحدات)',
    titleEn: 'Complete Lesson Archive (All Modules)',
    descAr: 'كل مخرجات الدرس الجاهزة: التحضير Word، عرض PowerPoint، التفاعلي، الأسئلة، المسابقة، اللعبة، التقرير وQR.',
    descEn: 'Every ready lesson deliverable: Word plan, PowerPoint deck, interactive HTML, question bank, competition, game, audit & QR.',
    modules: [
      'plan_docx',
      'plan_print_html',
      'plan_summary_html',
      'student_worksheet_docx',
      'presentation_pptx',
      'interactive_html',
      'mindmap_flashcards_html',
      'questions_xlsx',
      'questions_csv',
      'competition_html',
      'competition_exam_html',
      'game_reel_html',
      'quality_audit_html',
      'share_qr_png',
    ],
  },
  {
    id: 'classroom_ready',
    titleAr: 'حقيبة الحصة الصفّية',
    titleEn: 'Classroom Teaching Pack',
    descAr: 'الملفات الأساسية لتقديم الحصة مباشرة: التحضير Word، PowerPoint، الدرس التفاعلي، وبطاقة نشاط الطلبة.',
    descEn: 'Core classroom delivery essentials: Word lesson plan, PowerPoint slides, offline interactive lesson & student worksheet.',
    modules: [
      'plan_docx',
      'presentation_pptx',
      'interactive_html',
      'student_worksheet_docx',
      'share_qr_png',
    ],
  },
  {
    id: 'student_handouts',
    titleAr: 'حزمة الطلبة والأنشطة',
    titleEn: 'Student Handouts & Activities',
    descAr: 'مخرجات موجّهة للطلبة فقط: بطاقة النشاط، الدرس التفاعلي، المسابقة، الخريطة الذهنية والبطاقات، ودليل اللعبة.',
    descEn: 'Student-facing deliverables only: activity worksheet, interactive lesson, competition, mind map & flashcards, and game guide.',
    modules: [
      'student_worksheet_docx',
      'interactive_html',
      'mindmap_flashcards_html',
      'competition_html',
      'game_reel_html',
      'share_qr_png',
    ],
  },
  {
    id: 'assessment_bank',
    titleAr: 'حزمة التقويم وبنك الأسئلة',
    titleEn: 'Assessment & Question Bank',
    descAr: 'بنك الأسئلة (Excel وCSV)، نموذج المسابقة الرسمي للطباعة، المسابقة التفاعلية، وملخص الدرس.',
    descEn: 'Question bank (Excel & CSV), printable official competition paper, interactive quiz arena & lesson summary.',
    modules: [
      'questions_xlsx',
      'questions_csv',
      'competition_exam_html',
      'competition_html',
      'plan_summary_html',
    ],
  },
  {
    id: 'offline_archive',
    titleAr: 'أرشيف فوري بدون إنترنت (HTML/Excel)',
    titleEn: 'Instant Offline Pack (HTML & Excel)',
    descAr: 'تصدير فوري 100% على جهازك دون انتظار الخادم — يعمل حتى بدون اتصال بالشبكة.',
    descEn: '100% local instant bundle with zero server round-trips — works even offline.',
    modules: [
      'plan_print_html',
      'plan_summary_html',
      'interactive_html',
      'mindmap_flashcards_html',
      'questions_xlsx',
      'questions_csv',
      'competition_html',
      'competition_exam_html',
      'game_reel_html',
      'quality_audit_html',
    ],
  },
];

function escapeHtml(raw: string | undefined | null): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeFileSegment(raw: string, fallback = 'lesson'): string {
  const cleaned = (raw || '')
    .trim()
    .replace(/[^\w\u0600-\u06FF-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 56);
  return cleaned || fallback;
}

export function getAvailableZipModules(project: LessonProject): ZipModuleDescriptor[] {
  const hasPlan = Boolean(project.lessonPlan);
  const hasSlides = (project.presentation?.slides?.length || 0) > 0;
  const hasInteractive = Boolean(project.interactiveLesson || project.lessonPlan);
  const hasMindmapOrFlashcards = Boolean(
    (project.interactiveLesson?.conceptMap?.branches?.length || 0) > 0 ||
      (project.interactiveLesson?.flashcards?.length || 0) > 0
  );
  const hasQuestions = (project.questionBank?.length || 0) > 0;
  const hasCompetition = Boolean(
    project.electronicCompetition && (project.electronicCompetition.questions?.length || 0) > 0
  );
  const hasGameOrReel = Boolean(project.educationalGame || project.educationalReel);
  const hasAudit = Boolean(project.qualityAudit);
  const hasShareQr = Boolean(project.isShared && project.shareToken);

  return [
    {
      id: 'plan_docx',
      format: 'DOCX',
      labelAr: 'خطة التحضير الرسمية (Word)',
      labelEn: 'Official Lesson Plan (Word)',
      requiresServer: true,
      ready: hasPlan,
    },
    {
      id: 'student_worksheet_docx',
      format: 'DOCX',
      labelAr: 'بطاقة نشاط الطلبة (Word)',
      labelEn: 'Student Activity Worksheet (Word)',
      requiresServer: true,
      ready: hasPlan,
    },
    {
      id: 'plan_print_html',
      format: 'HTML',
      labelAr: 'خطة التحضير للطباعة (HTML/PDF)',
      labelEn: 'Printable Lesson Plan (HTML)',
      requiresServer: false,
      ready: hasPlan,
    },
    {
      id: 'plan_summary_html',
      format: 'HTML',
      labelAr: 'ملخص خطة الدرس (HTML)',
      labelEn: 'Lesson Summary Sheet (HTML)',
      requiresServer: false,
      ready: hasPlan,
    },
    {
      id: 'presentation_pptx',
      format: 'PPTX',
      labelAr: 'العرض التقديمي (PowerPoint)',
      labelEn: 'Presentation Deck (PowerPoint)',
      requiresServer: true,
      ready: hasSlides,
    },
    {
      id: 'interactive_html',
      format: 'HTML',
      labelAr: 'الدرس التفاعلي بدون إنترنت (HTML)',
      labelEn: 'Offline Interactive Lesson (HTML)',
      requiresServer: false,
      ready: hasInteractive,
    },
    {
      id: 'mindmap_flashcards_html',
      format: 'HTML',
      labelAr: 'الخريطة الذهنية وبطاقات المراجعة (HTML)',
      labelEn: 'Mind Map & Flashcards (HTML)',
      requiresServer: false,
      ready: hasMindmapOrFlashcards,
    },
    {
      id: 'questions_xlsx',
      format: 'XLSX',
      labelAr: 'بنك الأسئلة وتوزيع بلوم (Excel)',
      labelEn: 'Question Bank & Bloom Summary (Excel)',
      requiresServer: false,
      ready: hasQuestions,
    },
    {
      id: 'questions_csv',
      format: 'CSV',
      labelAr: 'بنك الأسئلة الجدولي (CSV)',
      labelEn: 'Question Bank Table (CSV)',
      requiresServer: false,
      ready: hasQuestions,
    },
    {
      id: 'competition_html',
      format: 'HTML',
      labelAr: 'المسابقة الإلكترونية التفاعلية (HTML)',
      labelEn: 'Interactive Competition Arena (HTML)',
      requiresServer: false,
      ready: hasCompetition,
    },
    {
      id: 'competition_exam_html',
      format: 'HTML',
      labelAr: 'نموذج المسابقة الرسمي للطباعة (HTML)',
      labelEn: 'Official Printable Competition Sheet (HTML)',
      requiresServer: false,
      ready: hasCompetition,
    },
    {
      id: 'game_reel_html',
      format: 'HTML',
      labelAr: 'دليل اللعبة التعليمية وسيناريو الريلز (HTML)',
      labelEn: 'Educational Game & Reel Storyboard (HTML)',
      requiresServer: false,
      ready: hasGameOrReel,
    },
    {
      id: 'quality_audit_html',
      format: 'HTML',
      labelAr: 'تقرير التدقيق والجودة التربوية (HTML)',
      labelEn: 'Pedagogical Quality Audit Report (HTML)',
      requiresServer: false,
      ready: hasAudit,
    },
    {
      id: 'share_qr_png',
      format: 'PNG',
      labelAr: 'رمز QR لمشاركة الطلبة (PNG)',
      labelEn: 'Student Share QR Code (PNG)',
      requiresServer: false,
      ready: hasShareQr,
    },
  ];
}

export function resolveReadyModulesForPreset(
  project: LessonProject,
  presetId: ExportZipPresetId
): ZipExportModuleId[] {
  const preset =
    ZIP_EXPORT_PRESETS.find((p) => p.id === presetId) || ZIP_EXPORT_PRESETS[0];
  const readySet = new Set(
    getAvailableZipModules(project)
      .filter((m) => m.ready)
      .map((m) => m.id)
  );
  return preset.modules.filter((id) => readySet.has(id));
}

function buildStandaloneHtmlShell(params: {
  title: string;
  subtitle: string;
  lang: AppLanguage;
  bodyHtml: string;
}): string {
  const isRtl = params.lang === 'ar';
  return `<!DOCTYPE html>
<html lang="${isRtl ? 'ar' : 'en'}" dir="${isRtl ? 'rtl' : 'ltr'}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(params.title)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 32px 20px;
      background: #F7F9FC;
      color: #0B1F3A;
      font-family: ${isRtl ? "'Cairo', 'Tajawal', 'Segoe UI', Tahoma, sans-serif" : "'Plus Jakarta Sans', 'Segoe UI', system-ui, sans-serif"};
      line-height: 1.7;
    }
    .page {
      max-width: 960px;
      margin: 0 auto;
      background: #FFFFFF;
      border: 1px solid #E2E8F0;
      border-radius: 16px;
      overflow: hidden;
      box-shadow: 0 6px 24px rgba(11, 31, 58, 0.06);
    }
    header {
      background: #0B1F3A;
      color: #FFFFFF;
      padding: 28px 32px;
      border-bottom: 3px solid #D8BA75;
    }
    header h1 { margin: 0 0 6px; font-size: 24px; line-height: 1.35; }
    header p { margin: 0; font-size: 13px; color: #CBD5E1; }
    main { padding: 28px 32px; }
    h2 {
      font-size: 17px;
      margin: 24px 0 12px;
      padding-bottom: 6px;
      border-bottom: 1px solid #E2E8F0;
      color: #0B1F3A;
    }
    h2:first-child { margin-top: 0; }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
      gap: 14px;
    }
    .card {
      border: 1px solid #E2E8F0;
      border-radius: 12px;
      padding: 16px;
      background: #F8FAFC;
    }
    .card h3 { margin: 0 0 8px; font-size: 14px; color: #0B1F3A; }
    .card p, .card li { font-size: 13px; color: #334155; }
    ul { margin: 8px 0 0; padding-inline-start: 20px; }
    .meta-row {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      font-size: 12px;
      color: #64748B;
      margin-bottom: 16px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
      margin-top: 10px;
    }
    th, td {
      border: 1px solid #E2E8F0;
      padding: 10px 12px;
      text-align: start;
      vertical-align: top;
    }
    th { background: #F1F5F9; font-weight: 700; }
    a { color: #0B1F3A; font-weight: 700; text-decoration: none; }
    a:hover { text-decoration: underline; }
    @media print {
      body { background: #FFFFFF; padding: 0; }
      .page { box-shadow: none; border: none; border-radius: 0; }
    }
  </style>
</head>
<body>
  <div class="page">
    <header>
      <h1>${escapeHtml(params.title)}</h1>
      <p>${escapeHtml(params.subtitle)}</p>
    </header>
    <main>${params.bodyHtml}</main>
  </div>
</body>
</html>`;
}

function buildMindMapAndFlashcardsHtml(project: LessonProject, lang: AppLanguage): string {
  const isRtl = lang === 'ar';
  const conceptMap = project.interactiveLesson?.conceptMap;
  const flashcards = project.interactiveLesson?.flashcards || [];

  const branchesHtml = conceptMap?.branches?.length
    ? `<h2>${isRtl ? 'الخريطة الذهنية للمفاهيم' : 'Concept Mind Map'}</h2>
       <p><strong>${isRtl ? 'المفهوم المحوري:' : 'Core Concept:'}</strong> ${escapeHtml(conceptMap.centerNode || project.title)}</p>
       <div class="grid">
         ${conceptMap.branches
           .map(
             (b) => `<div class="card">
               <h3>${escapeHtml(b.title)}</h3>
               <ul>${(b.children || []).map((c) => `<li>${escapeHtml(c)}</li>`).join('')}</ul>
             </div>`
           )
           .join('')}
       </div>`
    : '';

  const cardsHtml = flashcards.length
    ? `<h2>${isRtl ? `بطاقات المراجعة السريعة (${flashcards.length})` : `Study Flashcards (${flashcards.length})`}</h2>
       <div class="grid">
         ${flashcards
           .map(
             (fc, idx) => `<div class="card">
               <h3>${idx + 1}. ${escapeHtml(fc.front)}</h3>
               <p>${escapeHtml(fc.back)}</p>
             </div>`
           )
           .join('')}
       </div>`
    : '';

  return buildStandaloneHtmlShell({
    title: `${project.title} — ${isRtl ? 'الخريطة الذهنية والبطاقات' : 'Mind Map & Flashcards'}`,
    subtitle: `${project.subject}${project.grade ? ` · ${project.grade}` : ''}`,
    lang,
    bodyHtml: branchesHtml + cardsHtml,
  });
}

function buildGameAndReelHtml(project: LessonProject, lang: AppLanguage): string {
  const isRtl = lang === 'ar';
  const parts: string[] = [];

  if (project.educationalGame) {
    const g = project.educationalGame;
    const itemLines: string[] = [];
    if (g.memoryPairs?.length) {
      g.memoryPairs.forEach((pair, i) => {
        itemLines.push(`<li><strong>${i + 1}. ${escapeHtml(pair.cardA)}</strong> — ${escapeHtml(pair.cardB)}</li>`);
      });
    }
    if (g.sortItems?.length) {
      g.sortItems.forEach((item, i) => {
        const bucket = g.sortBuckets?.[item.bucketIndex]?.label || String(item.bucketIndex + 1);
        itemLines.push(`<li><strong>${i + 1}. ${escapeHtml(item.text)}</strong> → ${escapeHtml(bucket)}</li>`);
      });
    }
    if (g.pathStations?.length) {
      g.pathStations.forEach((st, i) => {
        itemLines.push(`<li><strong>${i + 1}. ${escapeHtml(st.challenge || st.title)}</strong> — ${escapeHtml(st.options[st.correctIndex] || '')}</li>`);
      });
    }
    if (g.wordPuzzles?.length) {
      g.wordPuzzles.forEach((wp, i) => {
        itemLines.push(`<li><strong>${i + 1}. ${escapeHtml(wp.clue)}</strong> — ${escapeHtml(wp.answerWord)}</li>`);
      });
    }
    if (g.millionaireQuestions?.length) {
      g.millionaireQuestions.forEach((mq, i) => {
        itemLines.push(`<li><strong>${i + 1}. ${escapeHtml(mq.question)}</strong> — ${escapeHtml(mq.options[mq.correctIndex] || '')}</li>`);
      });
    }

    parts.push(`
      <h2>${isRtl ? 'اللعبة التعليمية التفاعلية' : 'Interactive Educational Game'}</h2>
      <div class="card">
        <h3>${escapeHtml(g.title)}</h3>
        <p>${escapeHtml(g.subtitle)}</p>
        ${g.teacherNotes ? `<p><strong>${isRtl ? 'ملاحظات المعلم:' : 'Teacher Notes:'}</strong> ${escapeHtml(g.teacherNotes)}</p>` : ''}
        ${itemLines.length ? `<ul>${itemLines.join('')}</ul>` : ''}
      </div>
    `);
  }

  if (project.educationalReel) {
    const r = project.educationalReel;
    parts.push(`
      <h2>${isRtl ? 'سيناريو الفيديو القصير (الريلز التعليمي)' : 'Educational Reel Storyboard'}</h2>
      <p><strong>${escapeHtml(r.title)}</strong> — ${escapeHtml(r.subtitle)}</p>
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>${isRtl ? 'العنوان' : 'Headline'}</th>
            <th>${isRtl ? 'النص المعروض' : 'On-Screen Caption'}</th>
            <th>${isRtl ? 'التعليق الصوتي' : 'Voiceover Narration'}</th>
            <th>${isRtl ? 'المدة' : 'Duration'}</th>
          </tr>
        </thead>
        <tbody>
          ${(r.scenes || [])
            .map(
              (sc, i) => `<tr>
                <td>${i + 1}</td>
                <td><strong>${escapeHtml(sc.headline)}</strong></td>
                <td>${escapeHtml(sc.caption)}</td>
                <td>${escapeHtml(sc.narration)}</td>
                <td>${sc.durationSeconds}s</td>
              </tr>`
            )
            .join('')}
        </tbody>
      </table>
      ${r.socialCaption ? `<p style="margin-top:14px;"><strong>${isRtl ? 'الوصف المقترح:' : 'Caption:'}</strong> ${escapeHtml(r.socialCaption)}</p>` : ''}
    `);
  }

  return buildStandaloneHtmlShell({
    title: `${project.title} — ${isRtl ? 'دليل اللعبة التعليمية والريلز' : 'Game & Reel Guide'}`,
    subtitle: `${project.subject}${project.grade ? ` · ${project.grade}` : ''}`,
    lang,
    bodyHtml: parts.join(''),
  });
}

function buildQualityAuditHtml(project: LessonProject, lang: AppLanguage): string {
  const isRtl = lang === 'ar';
  const audit = project.qualityAudit;
  if (!audit) return '';

  const issuesHtml = audit.issues?.length
    ? `<h2>${isRtl ? 'ملاحظات وتوصيات التحسين' : 'Review Notes & Recommendations'}</h2>
       <ul>
         ${audit.issues
           .map(
             (iss) =>
               `<li><strong>[${escapeHtml(iss.area)}]</strong> ${escapeHtml(iss.message)}</li>`
           )
           .join('')}
       </ul>`
    : `<p>${isRtl ? 'لم تُرصد ملاحظات حرجة؛ الحزمة متوافقة مع معايير الجودة التربوية.' : 'No critical issues detected; lesson package meets pedagogical quality standards.'}</p>`;

  const bodyHtml = `
    <div class="grid">
      <div class="card">
        <h3>${isRtl ? 'نسبة الالتزام بالمصدر' : 'Source Alignment Score'}</h3>
        <p style="font-size:24px;font-weight:800;margin:0;">${Math.round(audit.sourceAlignmentScore || 0)}%</p>
      </div>
      <div class="card">
        <h3>${isRtl ? 'توازن التوقيت الصفي' : 'Class Timing Balance'}</h3>
        <p>${audit.timingValid ? (isRtl ? 'متوازن' : 'Balanced') : isRtl ? 'يحتاج مراجعة' : 'Needs Review'} (${audit.totalPlannedMinutes || project.durationMinutes} ${isRtl ? 'دقيقة' : 'min'})</p>
      </div>
      <div class="card">
        <h3>${isRtl ? 'التحقق الشرعي واللغوي' : 'Religious & Language Review'}</h3>
        <p>${audit.religiousSafetyChecked ? (isRtl ? 'مفحوص' : 'Checked') : isRtl ? 'قيد المراجعة' : 'Pending'} · ${audit.languageCheckPassed ? (isRtl ? 'لغة سليمة' : 'Language OK') : isRtl ? 'مراجعة لغوية' : 'Check Language'}</p>
      </div>
    </div>
    <h2>${isRtl ? 'ملخص الدقة التربوية' : 'Pedagogical Accuracy Summary'}</h2>
    <p>${escapeHtml(audit.accuracySummary)}</p>
    ${audit.religiousSafetyWarning ? `<div class="card"><h3>${isRtl ? 'تنبيه شرعي' : 'Religious Note'}</h3><p>${escapeHtml(audit.religiousSafetyWarning)}</p></div>` : ''}
    ${issuesHtml}
  `;

  return buildStandaloneHtmlShell({
    title: `${project.title} — ${isRtl ? 'تقرير الجودة التربوية' : 'Pedagogical Quality Audit'}`,
    subtitle: `${project.subject}${project.grade ? ` · ${project.grade}` : ''}`,
    lang,
    bodyHtml,
  });
}

function buildArchiveManifestHtml(params: {
  project: LessonProject;
  lang: AppLanguage;
  presetLabel: string;
  teacherName: string;
  schoolName: string;
  includedFiles: Array<{ path: string; label: string; format: string }>;
  skippedItems: Array<{ label: string; reason: string }>;
}): string {
  const isRtl = params.lang === 'ar';
  const rowsHtml = params.includedFiles
    .map(
      (f, i) => `<tr>
        <td>${i + 1}</td>
        <td><strong>${escapeHtml(f.label)}</strong></td>
        <td>${escapeHtml(f.format)}</td>
        <td><a href="./${escapeHtml(f.path)}">${escapeHtml(f.path)}</a></td>
      </tr>`
    )
    .join('');

  const skippedHtml = params.skippedItems.length
    ? `<h2>${isRtl ? 'ملفات لم تُدرج' : 'Skipped Items'}</h2>
       <ul>
         ${params.skippedItems
           .map((s) => `<li><strong>${escapeHtml(s.label)}:</strong> ${escapeHtml(s.reason)}</li>`)
           .join('')}
       </ul>`
    : '';

  const bodyHtml = `
    <div class="meta-row">
      <span><strong>${isRtl ? 'المادة:' : 'Subject:'}</strong> ${escapeHtml(params.project.subject)}</span>
      ${params.project.grade ? `<span>· <strong>${isRtl ? 'الصف:' : 'Grade:'}</strong> ${escapeHtml(params.project.grade)}</span>` : ''}
      ${params.teacherName ? `<span>· <strong>${isRtl ? 'المعلم:' : 'Teacher:'}</strong> ${escapeHtml(params.teacherName)}</span>` : ''}
      ${params.schoolName ? `<span>· <strong>${isRtl ? 'المدرسة:' : 'School:'}</strong> ${escapeHtml(params.schoolName)}</span>` : ''}
      <span>· <strong>${isRtl ? 'النموذج:' : 'Preset:'}</strong> ${escapeHtml(params.presetLabel)}</span>
    </div>
    <h2>${isRtl ? `الملفات المضمّنة في هذه الحزمة (${params.includedFiles.length})` : `Included Files (${params.includedFiles.length})`}</h2>
    <table>
      <thead>
        <tr>
          <th>#</th>
          <th>${isRtl ? 'الوحدة' : 'Module'}</th>
          <th>${isRtl ? 'الصيغة' : 'Format'}</th>
          <th>${isRtl ? 'المسار داخل الحزمة' : 'Archive Path'}</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    ${skippedHtml}
  `;

  return buildStandaloneHtmlShell({
    title: `${params.project.title} — ${isRtl ? 'فهرس حزمة الدرس' : 'Lesson Archive Index'}`,
    subtitle: isRtl
      ? 'تم التصدير دفعة واحدة عبر منصة المعلّم الذكي'
      : 'Batch exported via SMART TEACHER AI',
    lang: params.lang,
    bodyHtml,
  });
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function exportLessonModulesAsZip(params: {
  project: LessonProject;
  lang: AppLanguage;
  presetId: ExportZipPresetId;
  selectedModules: ZipExportModuleId[];
  teacherName?: string;
  schoolName?: string;
  onProgress?: (progress: ZipExportProgress) => void;
}): Promise<ZipExportResult> {
  const {
    project,
    lang,
    presetId,
    selectedModules,
    teacherName = '',
    schoolName = '',
    onProgress,
  } = params;
  const isRtl = lang === 'ar';
  const catalog = getAvailableZipModules(project);
  const catalogMap = new Map(catalog.map((c) => [c.id, c]));

  const readySelected = selectedModules.filter((id) => catalogMap.get(id)?.ready);
  if (readySelected.length === 0) {
    throw new Error(
      isRtl
        ? 'لا توجد وحدات جاهزة للتصدير ضمن التحديد الحالي.'
        : 'No ready lesson modules match the current export selection.'
    );
  }

  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const safeBase = sanitizeFileSegment(project.title, 'lesson');
  const includedFiles: Array<{ path: string; label: string; format: string }> = [];
  const skippedItems: Array<{ id: ZipExportModuleId; label: string; reason: string }> = [];
  const total = readySelected.length;

  const folders = isRtl
    ? {
        plan: '01_خطة_الدرس',
        slides: '02_العرض_التقديمي',
        interactive: '03_الدرس_التفاعلي',
        questions: '04_بنك_الأسئلة',
        competition: '05_المسابقة_والألعاب',
        audit: '06_الجودة_والمشاركة',
      }
    : {
        plan: '01_Lesson_Plan',
        slides: '02_Presentation',
        interactive: '03_Interactive_Lesson',
        questions: '04_Question_Bank',
        competition: '05_Competition_And_Games',
        audit: '06_Audit_And_Share',
      };

  for (let i = 0; i < readySelected.length; i += 1) {
    const modId = readySelected[i];
    const meta = catalogMap.get(modId)!;
    const label = isRtl ? meta.labelAr : meta.labelEn;

    onProgress?.({
      completed: i,
      total,
      currentLabel: label,
      phase: 'collecting',
    });

    try {
      if (modId === 'plan_docx') {
        const blob = await apiBuildDocxBlob(project);
        const filePath = `${folders.plan}/${safeBase}_${isRtl ? 'تحضير_الدرس' : 'Lesson_Plan'}.docx`;
        zip.file(filePath, blob);
        includedFiles.push({ path: filePath, label, format: 'DOCX' });
      } else if (modId === 'student_worksheet_docx') {
        const blob = await apiBuildStudentWorksheetDocxBlob(project);
        const filePath = `${folders.plan}/${safeBase}_${isRtl ? 'بطاقة_نشاط_الطلبة' : 'Student_Worksheet'}.docx`;
        zip.file(filePath, blob);
        includedFiles.push({ path: filePath, label, format: 'DOCX' });
      } else if (modId === 'plan_print_html') {
        const { buildLessonPlanPrintHtml, DEFAULT_LESSON_PLAN_PDF_OPTIONS } = await import(
          './lessonPlanPdfExporter'
        );
        const html = buildLessonPlanPrintHtml(project, lang, {
          ...DEFAULT_LESSON_PLAN_PDF_OPTIONS,
          teacherName,
          schoolName,
        });
        const filePath = `${folders.plan}/${safeBase}_${isRtl ? 'خطة_الدرس_للطباعة' : 'Lesson_Plan_Print'}.html`;
        zip.file(filePath, html);
        includedFiles.push({ path: filePath, label, format: 'HTML' });
      } else if (modId === 'plan_summary_html') {
        const { buildLessonSummaryPrintHtml, DEFAULT_LESSON_SUMMARY_PDF_OPTIONS } = await import(
          './lessonPlanPdfExporter'
        );
        const html = buildLessonSummaryPrintHtml(project, lang, {
          ...DEFAULT_LESSON_SUMMARY_PDF_OPTIONS,
          teacherName,
          schoolName,
        });
        const filePath = `${folders.plan}/${safeBase}_${isRtl ? 'ملخص_الدرس' : 'Lesson_Summary'}.html`;
        zip.file(filePath, html);
        includedFiles.push({ path: filePath, label, format: 'HTML' });
      } else if (modId === 'presentation_pptx') {
        const blob = await apiBuildPptxBlob(project);
        const filePath = `${folders.slides}/${safeBase}_${isRtl ? 'العرض_التقديمي' : 'Presentation'}.pptx`;
        zip.file(filePath, blob);
        includedFiles.push({ path: filePath, label, format: 'PPTX' });
      } else if (modId === 'interactive_html') {
        const { buildStandaloneInteractiveHtml } = await import('./htmlExporter');
        const html = buildStandaloneInteractiveHtml(project);
        const filePath = `${folders.interactive}/${safeBase}_${isRtl ? 'الدرس_التفاعلي' : 'Interactive_Lesson'}.html`;
        zip.file(filePath, html);
        includedFiles.push({ path: filePath, label, format: 'HTML' });
      } else if (modId === 'mindmap_flashcards_html') {
        const html = buildMindMapAndFlashcardsHtml(project, lang);
        const filePath = `${folders.interactive}/${safeBase}_${isRtl ? 'الخريطة_الذهنية_والبطاقات' : 'MindMap_Flashcards'}.html`;
        zip.file(filePath, html);
        includedFiles.push({ path: filePath, label, format: 'HTML' });
      } else if (modId === 'questions_xlsx') {
        const { buildQuestionsExcelBytes, flattenProjectQuestions } = await import(
          './questionBankExporter'
        );
        const flattened = flattenProjectQuestions([project]);
        const bytes = await buildQuestionsExcelBytes(flattened, lang);
        const filePath = `${folders.questions}/${safeBase}_${isRtl ? 'بنك_الأسئلة' : 'Question_Bank'}.xlsx`;
        zip.file(filePath, bytes);
        includedFiles.push({ path: filePath, label, format: 'XLSX' });
      } else if (modId === 'questions_csv') {
        const { buildQuestionsCsvString, flattenProjectQuestions } = await import(
          './questionBankExporter'
        );
        const flattened = flattenProjectQuestions([project]);
        const csv = buildQuestionsCsvString(flattened, lang);
        const filePath = `${folders.questions}/${safeBase}_${isRtl ? 'بنك_الأسئلة' : 'Question_Bank'}.csv`;
        zip.file(filePath, csv);
        includedFiles.push({ path: filePath, label, format: 'CSV' });
      } else if (modId === 'competition_html' && project.electronicCompetition) {
        const { buildStandaloneCompetitionHtml } = await import('./competitionHtmlExporter');
        const html = buildStandaloneCompetitionHtml(project, project.electronicCompetition);
        const filePath = `${folders.competition}/${safeBase}_${isRtl ? 'المسابقة_التفاعلية' : 'Interactive_Competition'}.html`;
        zip.file(filePath, html);
        includedFiles.push({ path: filePath, label, format: 'HTML' });
      } else if (modId === 'competition_exam_html' && project.electronicCompetition) {
        const { buildDefaultOfficialPdfOptions, buildOfficialCompetitionPrintHtml } = await import(
          './competitionPdfExporter'
        );
        const opts = {
          ...buildDefaultOfficialPdfOptions(
            project,
            project.electronicCompetition,
            lang,
            schoolName
          ),
          teacherName,
        };
        const html = buildOfficialCompetitionPrintHtml(project.electronicCompetition, lang, opts);
        const filePath = `${folders.competition}/${safeBase}_${isRtl ? 'نموذج_المسابقة_الرسمي' : 'Official_Competition_Sheet'}.html`;
        zip.file(filePath, html);
        includedFiles.push({ path: filePath, label, format: 'HTML' });
      } else if (modId === 'game_reel_html') {
        const html = buildGameAndReelHtml(project, lang);
        const filePath = `${folders.competition}/${safeBase}_${isRtl ? 'اللعبة_والريلز' : 'Game_And_Reel'}.html`;
        zip.file(filePath, html);
        includedFiles.push({ path: filePath, label, format: 'HTML' });
      } else if (modId === 'quality_audit_html' && project.qualityAudit) {
        const html = buildQualityAuditHtml(project, lang);
        const filePath = `${folders.audit}/${safeBase}_${isRtl ? 'تقرير_الجودة_التربوية' : 'Quality_Audit'}.html`;
        zip.file(filePath, html);
        includedFiles.push({ path: filePath, label, format: 'HTML' });
      } else if (modId === 'share_qr_png' && project.shareToken) {
        const shareUrl = buildPublicShareUrl(`/?share=${encodeURIComponent(project.shareToken)}`);
        const { default: QRCode } = await import('qrcode');
        const dataUrl = await QRCode.toDataURL(shareUrl, {
          width: 600,
          margin: 2,
          errorCorrectionLevel: 'M',
          color: { dark: '#0B1F3A', light: '#FFFFFF' },
        });
        const filePath = `${folders.audit}/${safeBase}_QR.png`;
        zip.file(filePath, dataUrlToUint8Array(dataUrl));
        includedFiles.push({ path: filePath, label, format: 'PNG' });
      }
    } catch (err) {
      const reason =
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذر توليد هذا الملف حاليًا.'
          : 'Unable to generate this file right now.';
      skippedItems.push({ id: modId, label, reason });
    }
  }

  if (includedFiles.length === 0) {
    throw new Error(
      isRtl
        ? 'تعذر تجهيز ملفات الحزمة. تحقق من الاتصال بالشبكة أو جرّب نموذج «أرشيف فوري بدون إنترنت».'
        : 'Could not package the selected files. Check your connection or try the Instant Offline Pack preset.'
    );
  }

  const presetDef = ZIP_EXPORT_PRESETS.find((p) => p.id === presetId);
  const presetLabel = presetDef
    ? isRtl
      ? presetDef.titleAr
      : presetDef.titleEn
    : isRtl
    ? 'حزمة مخصصة'
    : 'Custom Pack';

  const manifestFileName = isRtl ? '00_فهرس_الحزمة.html' : '00_Archive_Index.html';
  zip.file(
    manifestFileName,
    buildArchiveManifestHtml({
      project,
      lang,
      presetLabel,
      teacherName,
      schoolName,
      includedFiles,
      skippedItems,
    })
  );

  onProgress?.({
    completed: total,
    total,
    currentLabel: isRtl ? 'جارٍ ضغط أرشيف ZIP...' : 'Compressing ZIP archive...',
    phase: 'compressing',
  });

  const zipBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const dateStamp = new Date().toISOString().slice(0, 10);
  const presetSlug = presetId === 'complete_package' ? (isRtl ? 'الحزمة_الكاملة' : 'Full_Archive') : presetId;
  const fileName = `${safeBase}_${presetSlug}_${dateStamp}.zip`;

  const url = URL.createObjectURL(zipBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);

  onProgress?.({
    completed: total,
    total,
    currentLabel: fileName,
    phase: 'done',
  });

  return {
    fileName,
    includedCount: includedFiles.length,
    skippedItems,
    sizeBytes: zipBlob.size,
  };
}
