import React, { useEffect, useMemo, useState } from 'react';
import { Check, ClipboardList, Download, Loader2, Palette, Printer, Stamp, X } from 'lucide-react';
import type { AppLanguage, LessonProject } from '../types/lesson';
import { apiDownloadStudentWorksheetDocx } from '../services/apiClient';
import { resolveOfficialPrepForm } from '../utils/officialPrepHelper';
import {
  buildPdfWatermarkOverlayHtml,
  getPdfWatermarkStyles,
  loadSavedPdfWatermarkConfig,
  resolvePdfWatermarkText,
  savePdfWatermarkConfig,
  type PdfWatermarkConfig,
  type PdfWatermarkSource,
  type PdfWatermarkStrength,
} from '../services/pdfWatermarkService';
import {
  DOCUMENT_EXPORT_TEMPLATES,
  getDocumentExportTemplate,
  loadSavedDocumentExportTemplate,
  saveDocumentExportTemplate,
  type DocumentExportTemplateId,
} from '../services/documentExportTemplates';

export interface StudentWorksheetOptions {
  includeWarmup: boolean;
  includeActivity: boolean;
  includeAssessment: boolean;
  includeHomework: boolean;
}

interface StudentWorksheetModalProps {
  open: boolean;
  project: LessonProject;
  lang: AppLanguage;
  teacherName?: string;
  schoolName?: string;
  onClose: () => void;
  onNotify?: (msg: string) => void;
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function extractStudentWorksheetData(project: LessonProject) {
  const prep = resolveOfficialPrepForm(project);

  // 1. Warm-up prompt (strictly without model answer)
  const warmupPrompt =
    project.lessonPlan?.warmUp?.hook?.trim() ||
    project.interactiveLesson?.openingScreen?.hookQuestion?.trim() ||
    project.lessonPlan?.priorKnowledge?.questions?.[0]?.trim() ||
    '';

  // 2. Classroom interactive activity (instructions only, NO expectedOutcome / NO answers)
  const activities = (project.lessonPlan?.activities || []).slice(0, 2).map((act) => ({
    title: act.title,
    mode: act.mode,
    minutes: act.minutes,
    instructions: act.instructions,
  }));

  const fillBlanks = (project.interactiveLesson?.fillBlankQuestions || [])
    .slice(0, 3)
    .map((fb) => fb.sentenceWithBlank);

  // 3. Closing assessment questions (strictly stripped of answers and explanations!)
  const questionItems: {
    type: 'mcq' | 'true_false' | 'short';
    prompt: string;
    options?: string[];
  }[] = [];

  (project.questionBank || []).slice(0, 5).forEach((q) => {
    if (q.type === 'mcq' && q.options && q.options.length > 0) {
      questionItems.push({ type: 'mcq', prompt: q.question, options: q.options });
    } else if (q.type === 'true_false') {
      questionItems.push({ type: 'true_false', prompt: q.question });
    } else {
      questionItems.push({ type: 'short', prompt: q.question });
    }
  });

  // Fallback if questionBank is empty
  if (questionItems.length === 0) {
    (project.interactiveLesson?.mcqQuestions || []).slice(0, 2).forEach((q) => {
      questionItems.push({ type: 'mcq', prompt: q.question, options: q.options });
    });
    (project.interactiveLesson?.trueFalseQuestions || []).slice(0, 2).forEach((q) => {
      questionItems.push({ type: 'true_false', prompt: q.statement });
    });
    (project.lessonPlan?.summativeAssessment || []).slice(0, 2).forEach((q) => {
      questionItems.push({ type: 'short', prompt: q });
    });
  }

  // 4. Reflective homework tasks
  const homeworkList =
    prep.homeworkActivities.filter((h) => h.trim().length > 0).length > 0
      ? prep.homeworkActivities.filter((h) => h.trim().length > 0).slice(0, 2)
      : project.lessonPlan?.homework?.task?.trim()
      ? [project.lessonPlan.homework.task.trim()]
      : [];

  return {
    title: prep.lessonTitle || project.title,
    subject: prep.subject || project.subject,
    grade: prep.grade || project.grade || '',
    semester: project.semester || '',
    warmupPrompt,
    activities,
    fillBlanks,
    questionItems: questionItems.slice(0, 5),
    homeworkList,
  };
}

export const StudentWorksheetModal: React.FC<StudentWorksheetModalProps> = ({
  open,
  project,
  lang,
  teacherName = '',
  schoolName = '',
  onClose,
  onNotify,
}) => {
  const isRtl = lang === 'ar';
  const [options, setOptions] = useState<StudentWorksheetOptions>({
    includeWarmup: true,
    includeActivity: true,
    includeAssessment: true,
    includeHomework: true,
  });
  const [watermark, setWatermark] = useState<PdfWatermarkConfig>(() =>
    loadSavedPdfWatermarkConfig()
  );
  const [templateId, setTemplateId] = useState<DocumentExportTemplateId>(() =>
    loadSavedDocumentExportTemplate()
  );
  const [downloadingWord, setDownloadingWord] = useState(false);

  const activeTemplate = useMemo(() => getDocumentExportTemplate(templateId), [templateId]);
  const isModernTemplate = activeTemplate.family === 'modern';
  const tplColors = activeTemplate.colors;

  const handleSelectTemplate = (nextId: DocumentExportTemplateId) => {
    setTemplateId(nextId);
    saveDocumentExportTemplate(nextId);
  };

  const updateWatermark = (patch: Partial<PdfWatermarkConfig>) => {
    setWatermark((prev) => {
      const next: PdfWatermarkConfig = { ...prev, ...patch };
      savePdfWatermarkConfig(next);
      return next;
    });
  };

  useEffect(() => {
    if (open) {
      setWatermark(loadSavedPdfWatermarkConfig());
      setTemplateId(loadSavedDocumentExportTemplate());
    }
  }, [open]);

  const data = useMemo(() => extractStudentWorksheetData(project), [project]);

  const resolvedWatermarkText = useMemo(
    () =>
      resolvePdfWatermarkText(watermark, {
        schoolName,
        teacherName,
        lang,
      }),
    [watermark, schoolName, teacherName, lang]
  );

  if (!open) return null;

  const handleDownloadWord = async () => {
    setDownloadingWord(true);
    try {
      await apiDownloadStudentWorksheetDocx(project, {
        ...options,
        templateId,
        teacherName,
        schoolName,
      });
      onNotify?.(
        isRtl
          ? `تم تنزيل بطاقة نشاط الطلبة بصيغة Word (.docx) بقالب «${activeTemplate.nameAr}» بدون إجابات.`
          : `Downloaded student activity worksheet (.docx) with "${activeTemplate.nameEn}" template.`
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذر إنشاء بطاقة النشاط بصيغة Word.'
          : 'Failed to generate student worksheet Word document.'
      );
    } finally {
      setDownloadingWord(false);
    }
  };

  // Print ONLY the student worksheet via a sandbox-safe hidden iframe (avoids window.open)
  const handlePrintPdf = () => {
    const dir = isRtl ? 'rtl' : 'ltr';
    const watermarkCss = resolvedWatermarkText ? getPdfWatermarkStyles(lang) : '';
    const watermarkHtml = resolvedWatermarkText
      ? buildPdfWatermarkOverlayHtml(resolvedWatermarkText, {
          strength: watermark.strength,
          fixedForPrint: true,
        })
      : '';
    const c = tplColors;
    const sec = c.worksheetSections;

    const html = `<!DOCTYPE html>
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="UTF-8" />
<title>${escapeHtml(data.title)} - ${isRtl ? 'بطاقة نشاط للطلبة' : 'Student Worksheet'}</title>
<style>
  @page { size: A4 portrait; margin: 14mm; }
  body { font-family: 'Cairo', 'Tajawal', Arial, sans-serif; color: #0F172A; margin: 0; line-height: 1.7; font-size: 13px; position: relative; }
  .sheet { max-width: 780px; margin: 0 auto; position: relative; z-index: 1; }
  .banner { background: ${c.bannerGradientCss}; color: #${c.bannerText}; padding: ${isModernTemplate ? '16px 20px' : '14px 18px'}; border-radius: ${isModernTemplate ? '14px' : '10px'}; border-bottom: 4px solid #${isModernTemplate ? c.accent : c.secondary}; display: flex; justify-content: space-between; align-items: center; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .banner h1 { margin: 0; font-size: 18px; }
  .banner p { margin: 2px 0 0; font-size: 12px; color: #${c.bannerSubtext}; }
  .student-meta { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin: 14px 0 18px; padding: 10px 14px; background: #${c.metaFill}; border: 1.5px solid #${c.metaBorder}; border-radius: ${isModernTemplate ? '10px' : '8px'}; font-size: 12px; font-weight: 700; color: #${c.primary}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .section { margin-bottom: 16px; border: 1px solid #${c.cardBorder}; border-radius: ${isModernTemplate ? '12px' : '8px'}; overflow: hidden; break-inside: avoid; background: rgba(255,255,255,0.95); }
  .section-head { background: #${c.cardHeaderFill}; padding: 8px 14px; font-weight: 800; color: #${c.cardHeaderText}; border-bottom: 1px solid #${c.cardBorder}; font-size: 13.5px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .section-0 { border-color: #${sec[0].border}; }
  .section-0 .section-head { background: ${isModernTemplate ? `#${sec[0].headBg}` : `#${c.cardHeaderFill}`}; color: ${isModernTemplate ? `#${sec[0].headText}` : `#${c.cardHeaderText}`}; border-bottom-color: #${sec[0].border}; }
  .section-0 .section-body { background: ${isModernTemplate ? `#${sec[0].softBg}` : '#FFFFFF'}; }
  .section-1 { border-color: #${sec[1].border}; }
  .section-1 .section-head { background: ${isModernTemplate ? `#${sec[1].headBg}` : `#${c.cardHeaderFill}`}; color: ${isModernTemplate ? `#${sec[1].headText}` : `#${c.cardHeaderText}`}; border-bottom-color: #${sec[1].border}; }
  .section-1 .section-body { background: ${isModernTemplate ? `#${sec[1].softBg}` : '#FFFFFF'}; }
  .section-2 { border-color: #${sec[2].border}; }
  .section-2 .section-head { background: ${isModernTemplate ? `#${sec[2].headBg}` : `#${c.cardHeaderFill}`}; color: ${isModernTemplate ? `#${sec[2].headText}` : `#${c.cardHeaderText}`}; border-bottom-color: #${sec[2].border}; }
  .section-2 .section-body { background: ${isModernTemplate ? `#${sec[2].softBg}` : '#FFFFFF'}; }
  .section-3 { border-color: #${sec[3].border}; }
  .section-3 .section-head { background: ${isModernTemplate ? `#${sec[3].headBg}` : `#${c.cardHeaderFill}`}; color: ${isModernTemplate ? `#${sec[3].headText}` : `#${c.cardHeaderText}`}; border-bottom-color: #${sec[3].border}; }
  .section-3 .section-body { background: ${isModernTemplate ? `#${sec[3].softBg}` : '#FFFFFF'}; }
  .section-body { padding: 12px 14px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .write-line { border-bottom: 1px dotted #94A3B8; height: 24px; margin-top: 6px; }
  .q-item { margin-bottom: 12px; padding-bottom: 10px; border-bottom: 1px dashed #E2E8F0; }
  .q-item:last-child { border-bottom: none; margin-bottom: 0; padding-bottom: 0; }
  .opts { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px 14px; margin-top: 6px; font-size: 12.5px; }
  .tf { margin-top: 6px; font-weight: 700; color: #334155; }
  ${watermarkCss}
</style>
</head>
<body>
${watermarkHtml}
<div class="sheet">
  <div class="banner">
    <div>
      ${schoolName ? `<div style="font-size:11px;font-weight:700;color:#${c.bannerEyebrow};margin-bottom:2px;">${escapeHtml(schoolName)}</div>` : ''}
      <h1>${isRtl ? 'بطاقة نشاط وتقويم للطلبة' : 'Student Activity Worksheet'}</h1>
      <p>${escapeHtml(data.subject)} · ${escapeHtml(data.title)}</p>
    </div>
    <div style="text-align: end; font-size: 12px;">
      <div>${escapeHtml(data.grade)}</div>
      <div style="color:#${c.bannerEyebrow}">${escapeHtml(data.semester)}</div>
    </div>
  </div>
  <div class="student-meta">
    <div>${isRtl ? 'اسم الطالب/ـة: ................................' : 'Student Name: ......................'}</div>
    <div>${isRtl ? 'الصف والشعبة: .....................' : 'Class / Section: .............'}</div>
    <div>${isRtl ? 'التاريخ: .... / .... / ........' : 'Date: .... / .... / ........'}</div>
  </div>
  ${
    options.includeWarmup && data.warmupPrompt
      ? `<div class="section section-0">
          <div class="section-head">${isRtl ? 'أولاً: التهيئة والتفكير المبدئي' : '1. Warm-Up Reflection'}</div>
          <div class="section-body">
            <p style="margin:0 0 8px;font-weight:700;">${escapeHtml(data.warmupPrompt)}</p>
            <div class="write-line"></div>
            <div class="write-line"></div>
          </div>
        </div>`
      : ''
  }
  ${
    options.includeActivity && (data.activities.length > 0 || data.fillBlanks.length > 0)
      ? `<div class="section section-1">
          <div class="section-head">${isRtl ? 'ثانياً: النشاط الصفي التفاعلي' : '2. Classroom Activity'}</div>
          <div class="section-body">
            ${data.activities
              .map(
                (a, idx) => `<div class="q-item">
                  <div style="font-weight:800;color:#${isModernTemplate ? sec[1].headBg : c.primary};">${idx + 1}. ${escapeHtml(a.title)} (${a.minutes} ${isRtl ? 'دقائق' : 'min'})</div>
                  <p style="margin:4px 0 8px;">${escapeHtml(a.instructions)}</p>
                  <div class="write-line"></div>
                  <div class="write-line"></div>
                </div>`
              )
              .join('')}
            ${
              data.fillBlanks.length > 0
                ? `<div style="margin-top:10px;">
                    <div style="font-weight:800;color:#${isModernTemplate ? sec[1].headBg : c.primary};margin-bottom:6px;">${isRtl ? 'أكمل الفراغات الآتية بما يناسبها:' : 'Fill in the blanks:'}</div>
                    ${data.fillBlanks
                      .map((s, idx) => `<p style="margin:6px 0;">${idx + 1}. ${escapeHtml(s)}</p>`)
                      .join('')}
                  </div>`
                : ''
            }
          </div>
        </div>`
      : ''
  }
  ${
    options.includeAssessment && data.questionItems.length > 0
      ? `<div class="section section-2">
          <div class="section-head">${isRtl ? 'ثالثاً: التقويم الختامي (اختبر فهمك)' : '3. Closing Assessment'}</div>
          <div class="section-body">
            ${data.questionItems
              .map((q, idx) => {
                if (q.type === 'mcq' && q.options) {
                  return `<div class="q-item">
                    <div style="font-weight:700;color:#${isModernTemplate ? sec[2].headBg : c.primary};">${idx + 1}. ${escapeHtml(q.prompt)}</div>
                    <div class="opts">${q.options.map((o) => `<div>☐ ${escapeHtml(o)}</div>`).join('')}</div>
                  </div>`;
                }
                if (q.type === 'true_false') {
                  return `<div class="q-item">
                    <div style="font-weight:700;color:#${isModernTemplate ? sec[2].headBg : c.primary};">${idx + 1}. ${escapeHtml(q.prompt)}</div>
                    <div class="tf">${isRtl ? '(   ) عبارة صحيحة &nbsp;&nbsp;&nbsp;&nbsp; (   ) عبارة خاطئة' : '(   ) True &nbsp;&nbsp;&nbsp;&nbsp; (   ) False'}</div>
                  </div>`;
                }
                return `<div class="q-item">
                  <div style="font-weight:700;color:#${isModernTemplate ? sec[2].headBg : c.primary};">${idx + 1}. ${escapeHtml(q.prompt)}</div>
                  <div class="write-line"></div>
                  <div class="write-line"></div>
                </div>`;
              })
              .join('')}
          </div>
        </div>`
      : ''
  }
  ${
    options.includeHomework && data.homeworkList.length > 0
      ? `<div class="section section-3">
          <div class="section-head">${isRtl ? 'رابعاً: النشاط البيتي التأملي' : '4. Reflective Homework'}</div>
          <div class="section-body">
            ${data.homeworkList.map((h, i) => `<p style="margin:4px 0;">${i + 1}. ${escapeHtml(h)}</p>`).join('')}
            <div class="write-line"></div>
          </div>
        </div>`
      : ''
  }
</div>
</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc || !iframe.contentWindow) {
      iframe.remove();
      return;
    }
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => iframe.remove(), 1200);
    }, 250);
  };

  const previewWatermarkOpacity =
    watermark.strength === 'bold'
      ? 'opacity-[0.14]'
      : watermark.strength === 'medium'
      ? 'opacity-[0.095]'
      : 'opacity-[0.06]';

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0B1F3A]/60 dark:bg-slate-950/80 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4 no-print"
      onClick={onClose}
    >
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[92vh] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Top Modal Header */}
        <div className="bg-[#0B1F3A] text-white px-5 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 shrink-0 border-b-2 border-[#C6A253]">
          <div className="flex items-center gap-3 min-w-0">
            <ClipboardList className="w-5 h-5 text-[#D8BA75] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold truncate">
                {isRtl ? 'بطاقة نشاط للطلبة (ورقة عمل جاهزة للطباعة بدون إجابات)' : 'Printable Student Activity Worksheet'}
              </h2>
              <p className="text-[11px] text-slate-300 mt-0.5 truncate">
                {isRtl
                  ? 'تتضمن التهيئة والنشاط الصفي والتقويم الختامي مع إخفاء جميع الإجابات النموذجية تلقائيًا.'
                  : 'Includes warm-up, classroom activity, and closing assessment with all model answers stripped.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={downloadingWord}
              onClick={() => void handleDownloadWord()}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#C6A253] text-[#0B1F3A] text-xs font-extrabold hover:bg-[#D8BA75] disabled:opacity-60 whitespace-nowrap"
            >
              {downloadingWord ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              <span>{isRtl ? 'تنزيل Word (.docx)' : 'Download Word'}</span>
            </button>
            <button
              type="button"
              onClick={handlePrintPdf}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/10 text-white text-xs font-bold hover:bg-white/20 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5 text-[#D8BA75]" />
              <span>{isRtl ? 'طباعة / حفظ PDF' : 'Print / Save PDF'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white"
              aria-label={isRtl ? 'إغلاق' : 'Close'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Section Toggles Bar */}
        <div className="px-5 sm:px-6 py-3 bg-[#F7F9FC] dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center gap-4 text-xs shrink-0">
          <span className="font-bold text-[#0B1F3A] dark:text-slate-100">{isRtl ? 'أقسام البطاقة:' : 'Include Sections:'}</span>
          {(
            [
              { key: 'includeWarmup', label: isRtl ? 'التهيئة والتفكير' : 'Warm-Up' },
              { key: 'includeActivity', label: isRtl ? 'النشاط التفاعلي' : 'Activity' },
              { key: 'includeAssessment', label: isRtl ? 'التقويم الختامي' : 'Assessment' },
              { key: 'includeHomework', label: isRtl ? 'النشاط البيتي' : 'Homework' },
            ] as { key: keyof StudentWorksheetOptions; label: string }[]
          ).map((item) => (
            <label key={item.key} className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
              <input
                type="checkbox"
                checked={options[item.key]}
                onChange={(e) => setOptions((prev) => ({ ...prev, [item.key]: e.target.checked }))}
                className="accent-[#0B1F3A] dark:accent-[#C6A253] rounded"
              />
              <span>{item.label}</span>
            </label>
          ))}
        </div>

        {/* Watermark Customization Bar */}
        <div className="px-5 sm:px-6 py-2.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex items-center gap-2 cursor-pointer font-extrabold text-[#0B1F3A] dark:text-slate-100 select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={watermark.enabled}
                onChange={(e) => updateWatermark({ enabled: e.target.checked })}
                className="accent-[#0B1F3A] dark:accent-[#C6A253] w-3.5 h-3.5 rounded"
              />
              <Stamp className="w-3.5 h-3.5 text-[#A58032] dark:text-[#E5C97B]" />
              <span>{isRtl ? 'علامة مائية عند الطباعة / PDF' : 'Print / PDF Watermark'}</span>
            </label>

            {watermark.enabled && (
              <>
                <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-800 p-0.5">
                  {(
                    [
                      { id: 'school', labelAr: 'اسم المدرسة', labelEn: 'School' },
                      { id: 'teacher', labelAr: 'اسم المعلم', labelEn: 'Teacher' },
                      { id: 'both', labelAr: 'الاثنان معًا', labelEn: 'Both' },
                    ] as { id: PdfWatermarkSource; labelAr: string; labelEn: string }[]
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => updateWatermark({ source: item.id, customText: '' })}
                      className={`px-2 py-1 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap ${
                        watermark.source === item.id && !(watermark.customText || '').trim()
                          ? 'bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-[#0B1F3A]'
                          : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
                      }`}
                    >
                      {isRtl ? item.labelAr : item.labelEn}
                    </button>
                  ))}
                </div>

                <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-800 p-0.5">
                  {(
                    [
                      { id: 'subtle', labelAr: 'خفيفة', labelEn: 'Light' },
                      { id: 'medium', labelAr: 'متوسطة', labelEn: 'Medium' },
                      { id: 'bold', labelAr: 'واضحة', labelEn: 'Strong' },
                    ] as { id: PdfWatermarkStrength; labelAr: string; labelEn: string }[]
                  ).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => updateWatermark({ strength: s.id })}
                      className={`px-2 py-1 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap ${
                        (watermark.strength || 'subtle') === s.id
                          ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-[#0B1F3A] dark:hover:text-white'
                      }`}
                    >
                      {isRtl ? s.labelAr : s.labelEn}
                    </button>
                  ))}
                </div>

                <input
                  type="text"
                  value={watermark.customText || ''}
                  onChange={(e) => updateWatermark({ customText: e.target.value.slice(0, 90) })}
                  placeholder={
                    resolvedWatermarkText ||
                    (isRtl ? 'نص مخصص اختياري...' : 'Optional custom text...')
                  }
                  className="w-44 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-800 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-[#C6A253]"
                />
              </>
            )}
          </div>
        </div>

        {/* Template Picker Bar (Official Classic vs Modern Colorful) */}
        <div className="px-5 sm:px-6 py-2.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2.5 text-xs shrink-0">
          <div className="flex items-center gap-1.5 font-extrabold text-[#0B1F3A] dark:text-slate-100 whitespace-nowrap">
            <Palette className="w-3.5 h-3.5 text-[#A58032] dark:text-[#E5C97B]" />
            <span>{isRtl ? 'قالب ورقة العمل (Word و PDF):' : 'Worksheet Template (Word & PDF):'}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {DOCUMENT_EXPORT_TEMPLATES.map((tpl) => {
              const selected = tpl.id === templateId;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => handleSelectTemplate(tpl.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 ${
                    selected
                      ? 'border-[#0B1F3A] dark:border-[#C6A253] bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-[#0B1F3A]'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-[#C6A253]'
                  }`}
                >
                  <span className="inline-flex items-center gap-0.5">
                    {tpl.previewSwatches.slice(0, 2).map((hex, i) => (
                      <span
                        key={i}
                        className="w-2.5 h-2.5 rounded-full border border-white/60"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </span>
                  <span>{isRtl ? tpl.shortNameAr : tpl.shortNameEn}</span>
                  {selected && <Check className="w-3 h-3" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Live A4 Student Worksheet Preview (Paper Sheet intentionally remains crisp white) */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-100 dark:bg-slate-950">
          <div className="relative max-w-3xl mx-auto bg-white text-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm p-6 sm:p-7 space-y-5 overflow-hidden">
            {resolvedWatermarkText && (
              <div
                aria-hidden="true"
                className={`pointer-events-none select-none absolute inset-0 flex items-center justify-center z-0 ${previewWatermarkOpacity}`}
              >
                <span className="-rotate-28 text-3xl sm:text-4xl font-extrabold text-[#0B1F3A] tracking-wide text-center px-6">
                  {resolvedWatermarkText}
                </span>
              </div>
            )}

            {/* Worksheet Banner */}
            <div
              className="relative z-10 text-white rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-3"
              style={{
                background: tplColors.bannerGradientCss,
                borderBottom: `4px solid #${isModernTemplate ? tplColors.accent : tplColors.secondary}`,
              }}
            >
              <div>
                {schoolName && (
                  <p className="text-[11px] font-bold mb-0.5" style={{ color: `#${tplColors.bannerEyebrow}` }}>
                    {schoolName}
                  </p>
                )}
                <h3 className="text-base font-extrabold">{isRtl ? 'بطاقة نشاط وتقويم للطلبة' : 'Student Activity Worksheet'}</h3>
                <p className="text-xs mt-0.5" style={{ color: `#${tplColors.bannerSubtext}` }}>
                  {data.subject} · {data.title}
                </p>
              </div>
              <div className="text-xs text-end">
                {data.grade && <p className="font-bold">{data.grade}</p>}
                {data.semester && <p style={{ color: `#${tplColors.bannerEyebrow}` }}>{data.semester}</p>}
              </div>
            </div>

            {/* Student Identification Row */}
            <div
              className="relative z-10 grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-lg text-xs font-bold"
              style={{
                backgroundColor: `#${tplColors.metaFill}`,
                border: `1.5px solid #${tplColors.metaBorder}`,
                color: `#${tplColors.primary}`,
              }}
            >
              <div>{isRtl ? 'اسم الطالب/ـة: .......................' : 'Student Name: .................'}</div>
              <div>{isRtl ? 'الصف والشعبة: ................' : 'Grade / Class: ............'}</div>
              <div>{isRtl ? 'التاريخ: .... / .... / ........' : 'Date: .... / .... / ........'}</div>
            </div>

            {/* 1. Warmup */}
            {options.includeWarmup && data.warmupPrompt && (
              <section
                className="relative z-10 rounded-lg overflow-hidden"
                style={{ border: `1px solid #${tplColors.worksheetSections[0].border}` }}
              >
                <div
                  className="px-4 py-2 text-xs font-extrabold"
                  style={{
                    backgroundColor: isModernTemplate
                      ? `#${tplColors.worksheetSections[0].headBg}`
                      : `#${tplColors.cardHeaderFill}`,
                    color: isModernTemplate
                      ? `#${tplColors.worksheetSections[0].headText}`
                      : `#${tplColors.cardHeaderText}`,
                    borderBottom: `1px solid #${tplColors.worksheetSections[0].border}`,
                  }}
                >
                  {isRtl ? 'أولاً: التهيئة والتفكير المبدئي' : '1. Warm-Up Reflection'}
                </div>
                <div
                  className="p-4 space-y-3"
                  style={{
                    backgroundColor: isModernTemplate ? `#${tplColors.worksheetSections[0].softBg}` : '#FFFFFF',
                  }}
                >
                  <p className="text-xs font-bold text-slate-800 leading-relaxed">{data.warmupPrompt}</p>
                  <div className="border-b border-dotted border-slate-400 h-5" />
                  <div className="border-b border-dotted border-slate-400 h-5" />
                </div>
              </section>
            )}

            {/* 2. Classroom Activity */}
            {options.includeActivity && (data.activities.length > 0 || data.fillBlanks.length > 0) && (
              <section
                className="relative z-10 rounded-lg overflow-hidden"
                style={{ border: `1px solid #${tplColors.worksheetSections[1].border}` }}
              >
                <div
                  className="px-4 py-2 text-xs font-extrabold"
                  style={{
                    backgroundColor: isModernTemplate
                      ? `#${tplColors.worksheetSections[1].headBg}`
                      : `#${tplColors.cardHeaderFill}`,
                    color: isModernTemplate
                      ? `#${tplColors.worksheetSections[1].headText}`
                      : `#${tplColors.cardHeaderText}`,
                    borderBottom: `1px solid #${tplColors.worksheetSections[1].border}`,
                  }}
                >
                  {isRtl ? 'ثانياً: النشاط الصفي التفاعلي' : '2. Classroom Activity'}
                </div>
                <div
                  className="p-4 space-y-4"
                  style={{
                    backgroundColor: isModernTemplate ? `#${tplColors.worksheetSections[1].softBg}` : '#FFFFFF',
                  }}
                >
                  {data.activities.map((act, idx) => (
                    <div key={idx} className="space-y-1.5">
                      <p
                        className="text-xs font-extrabold"
                        style={{ color: `#${isModernTemplate ? tplColors.worksheetSections[1].headBg : tplColors.primary}` }}
                      >
                        {idx + 1}. {act.title} ({act.minutes} {isRtl ? 'دقائق' : 'min'})
                      </p>
                      <p className="text-xs text-slate-700 leading-relaxed">{act.instructions}</p>
                      <div className="border-b border-dotted border-slate-400 h-5" />
                      <div className="border-b border-dotted border-slate-400 h-5" />
                    </div>
                  ))}
                  {data.fillBlanks.length > 0 && (
                    <div className="pt-2 border-t border-slate-200/70 space-y-2">
                      <p
                        className="text-xs font-extrabold"
                        style={{ color: `#${isModernTemplate ? tplColors.worksheetSections[1].headBg : tplColors.primary}` }}
                      >
                        {isRtl ? 'أكمل الفراغات الآتية بما يناسبها:' : 'Complete the following:'}
                      </p>
                      {data.fillBlanks.map((sentence, idx) => (
                        <p key={idx} className="text-xs text-slate-800 leading-relaxed">
                          {idx + 1}. {sentence}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* 3. Closing Assessment (Answers Completely Omitted) */}
            {options.includeAssessment && data.questionItems.length > 0 && (
              <section
                className="relative z-10 rounded-lg overflow-hidden"
                style={{ border: `1px solid #${tplColors.worksheetSections[2].border}` }}
              >
                <div
                  className="px-4 py-2 text-xs font-extrabold"
                  style={{
                    backgroundColor: isModernTemplate
                      ? `#${tplColors.worksheetSections[2].headBg}`
                      : `#${tplColors.cardHeaderFill}`,
                    color: isModernTemplate
                      ? `#${tplColors.worksheetSections[2].headText}`
                      : `#${tplColors.cardHeaderText}`,
                    borderBottom: `1px solid #${tplColors.worksheetSections[2].border}`,
                  }}
                >
                  {isRtl ? 'ثالثاً: التقويم الختامي (اختبر فهمك)' : '3. Closing Assessment'}
                </div>
                <div
                  className="p-4 divide-y divide-slate-200/70 space-y-3"
                  style={{
                    backgroundColor: isModernTemplate ? `#${tplColors.worksheetSections[2].softBg}` : '#FFFFFF',
                  }}
                >
                  {data.questionItems.map((q, idx) => (
                    <div key={idx} className={idx > 0 ? 'pt-3 space-y-2' : 'space-y-2'}>
                      <p
                        className="text-xs font-bold"
                        style={{ color: `#${isModernTemplate ? tplColors.worksheetSections[2].headBg : tplColors.primary}` }}
                      >
                        {idx + 1}. {q.prompt}
                      </p>
                      {q.type === 'mcq' && q.options ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700">
                          {q.options.map((opt, oi) => (
                            <div key={oi} className="flex items-center gap-2">
                              <span className="inline-block w-3.5 h-3.5 border border-slate-400 rounded-xs shrink-0" />
                              <span>{opt}</span>
                            </div>
                          ))}
                        </div>
                      ) : q.type === 'true_false' ? (
                        <p className="text-xs font-semibold text-slate-700">
                          {isRtl ? '(   ) عبارة صحيحة       (   ) عبارة خاطئة' : '(   ) True       (   ) False'}
                        </p>
                      ) : (
                        <>
                          <div className="border-b border-dotted border-slate-400 h-5" />
                          <div className="border-b border-dotted border-slate-400 h-5" />
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 4. Homework */}
            {options.includeHomework && data.homeworkList.length > 0 && (
              <section
                className="relative z-10 rounded-lg overflow-hidden"
                style={{ border: `1px solid #${tplColors.worksheetSections[3].border}` }}
              >
                <div
                  className="px-4 py-2 text-xs font-extrabold"
                  style={{
                    backgroundColor: isModernTemplate
                      ? `#${tplColors.worksheetSections[3].headBg}`
                      : `#${tplColors.cardHeaderFill}`,
                    color: isModernTemplate
                      ? `#${tplColors.worksheetSections[3].headText}`
                      : `#${tplColors.cardHeaderText}`,
                    borderBottom: `1px solid #${tplColors.worksheetSections[3].border}`,
                  }}
                >
                  {isRtl ? 'رابعاً: النشاط البيتي التأملي' : '4. Reflective Homework'}
                </div>
                <div
                  className="p-4 space-y-2"
                  style={{
                    backgroundColor: isModernTemplate ? `#${tplColors.worksheetSections[3].softBg}` : '#FFFFFF',
                  }}
                >
                  {data.homeworkList.map((h, i) => (
                    <p key={i} className="text-xs text-slate-800 leading-relaxed">
                      {i + 1}. {h}
                    </p>
                  ))}
                  <div className="border-b border-dotted border-slate-400 h-5" />
                </div>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
