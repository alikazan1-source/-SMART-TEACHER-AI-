import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckSquare,
  Download,
  FileCheck2,
  FileText,
  HelpCircle,
  Loader2,
  Printer,
  Square,
  Stamp,
  X,
} from 'lucide-react';
import type { AppLanguage, LessonProject } from '../types/lesson';
import {
  collectPrintableQuestions,
  DEFAULT_PROFESSIONAL_PRINT_OPTIONS,
  downloadProfessionalPdf,
  printProfessionalPdf,
  type ProfessionalPrintColorTheme,
  type ProfessionalPrintOptions,
  type ProfessionalPrintScope,
  type ProfessionalWritingSpaceDensity,
} from '../services/professionalPrintPdfExporter';
import {
  loadSavedPdfWatermarkConfig,
  resolvePdfWatermarkText,
  savePdfWatermarkConfig,
  type PdfWatermarkConfig,
  type PdfWatermarkSource,
  type PdfWatermarkStrength,
} from '../services/pdfWatermarkService';
import { resolveOfficialPrepForm } from '../utils/officialPrepHelper';

interface ProfessionalPrintModalProps {
  open: boolean;
  project: LessonProject;
  lang: AppLanguage;
  teacherName?: string;
  schoolName?: string;
  schoolLogoUrl?: string;
  onClose: () => void;
  onNotify?: (message: string) => void;
}

export const ProfessionalPrintModal: React.FC<ProfessionalPrintModalProps> = ({
  open,
  project,
  lang,
  teacherName,
  schoolName,
  schoolLogoUrl,
  onClose,
  onNotify,
}) => {
  const isRtl = lang === 'ar';
  const [options, setOptions] = useState<ProfessionalPrintOptions>({
    ...DEFAULT_PROFESSIONAL_PRINT_OPTIONS,
    teacherName,
    schoolName,
    schoolLogoUrl,
  });
  const [watermark, setWatermark] = useState<PdfWatermarkConfig>(() =>
    loadSavedPdfWatermarkConfig()
  );
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (open) {
      setWatermark(loadSavedPdfWatermarkConfig());
    }
  }, [open]);

  const updateWatermark = (patch: Partial<PdfWatermarkConfig>) => {
    setWatermark((prev) => {
      const next: PdfWatermarkConfig = { ...prev, ...patch };
      savePdfWatermarkConfig(next);
      return next;
    });
  };

  const prep = useMemo(() => resolveOfficialPrepForm(project), [project]);
  const questions = useMemo(() => collectPrintableQuestions(project, lang), [project, lang]);

  const resolvedWatermarkText = useMemo(
    () =>
      resolvePdfWatermarkText(watermark, {
        schoolName: schoolName || options.schoolName,
        teacherName: teacherName || options.teacherName,
        lang,
      }),
    [watermark, schoolName, teacherName, options.schoolName, options.teacherName, lang]
  );

  if (!open) return null;

  const effectiveOptions: ProfessionalPrintOptions = {
    ...options,
    teacherName: teacherName || options.teacherName,
    schoolName: schoolName || options.schoolName,
    schoolLogoUrl: schoolLogoUrl || options.schoolLogoUrl,
    watermark,
  };

  const handleDownloadPdf = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const { totalPages } = await downloadProfessionalPdf(project, lang, effectiveOptions);
      onNotify?.(
        isRtl
          ? `تم إنشاء وتنزيل نسخة الطباعة الاحترافية (${totalPages} صفحات A4) مع مساحات الكتابة بنجاح.`
          : `Downloaded professional print PDF (${totalPages} A4 pages) with lined writing spaces.`
      );
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      onNotify?.(
        isRtl
          ? `تعذر إنشاء ملف PDF الاحترافي${msg ? `: ${msg}` : '.'}`
          : `Could not generate professional print PDF${msg ? `: ${msg}` : '.'}`
      );
    } finally {
      setDownloading(false);
    }
  };

  const handleDirectPrint = () => {
    printProfessionalPdf(project, lang, effectiveOptions);
    onNotify?.(
      isRtl
        ? 'تم فتح نافذة الطباعة الاحترافية (A4) بألوان واضحة ومساحات كتابة مخصصة.'
        : 'Opened A4 professional print dialog with crisp colors and writing spaces.'
    );
  };

  const scopeOptions: {
    id: ProfessionalPrintScope;
    titleAr: string;
    titleEn: string;
    descAr: string;
    descEn: string;
  }[] = [
    {
      id: 'both',
      titleAr: 'خطة الدرس + ورقة الأسئلة معاً',
      titleEn: 'Lesson Plan + Questions Together',
      descAr: 'ملف متكامل يشمل خطة التحضير بمساحات ملاحظات المعلم، تليها ورقة الأسئلة بمساحات إجابة مسطّرة.',
      descEn: 'Complete pack: lesson plan with teacher note spaces followed by student questions with ruled answer lines.',
    },
    {
      id: 'plan_only',
      titleAr: 'خطة الدرس فقط',
      titleEn: 'Lesson Plan Only',
      descAr: 'جدول التحضير والأهداف والواجب مع مساحات فارغة مسطّرة لملاحظات المعلم والتأمل بعد الحصة.',
      descEn: 'Objectives, prep steps, and homework with dedicated lined spaces for teacher observations and reflection.',
    },
    {
      id: 'questions_only',
      titleAr: 'ورقة الأسئلة فقط',
      titleEn: 'Questions Worksheet Only',
      descAr: 'ورقة تقويم جاهزة للتصوير مع بيانات الطالب ومساحات إجابة مسطّرة لكل سؤال.',
      descEn: 'Photocopy-ready student assessment sheet with header fields and ruled answer spaces per question.',
    },
  ];

  const colorOptions: { id: ProfessionalPrintColorTheme; labelAr: string; labelEn: string }[] = [
    { id: 'clear_color', labelAr: 'ألوان واضحة للطباعة (كحلي وذهبي هادئ)', labelEn: 'Clear Print Colors (Navy & Gold)' },
    { id: 'ink_saver_bw', labelAr: 'توفير الحبر (أبيض وأسود عالي التباين)', labelEn: 'Ink-Saver High-Contrast B&W' },
  ];

  const densityOptions: { id: ProfessionalWritingSpaceDensity; labelAr: string; labelEn: string }[] = [
    { id: 'standard', labelAr: 'مساحات كتابة قياسية (3 أسطر)', labelEn: 'Standard Writing Lines (3 lines)' },
    { id: 'spacious', labelAr: 'مساحات كتابة موسّعة (5 أسطر)', labelEn: 'Spacious Writing Lines (5 lines)' },
  ];

  const toggleOption = (key: 'includeTeacherNotesSpace' | 'includeAnswerKeyPage' | 'includeSignatureFooter') => {
    setOptions((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      dir={isRtl ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-labelledby="pro-print-modal-title"
    >
      <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <Printer className="w-3.5 h-3.5 text-[#0B1F3A] dark:text-[#D8BA75]" />
              <span>{isRtl ? 'إعداد نسخة PDF جاهزة للطباعة A4' : 'A4 Print-Ready PDF Studio'}</span>
            </div>
            <h2
              id="pro-print-modal-title"
              className="mt-1 text-lg font-extrabold text-[#0B1F3A] dark:text-white"
            >
              {isRtl ? 'طباعة احترافية — خطة الدرس والأسئلة' : 'Professional Print — Lesson Plan & Questions'}
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              {isRtl
                ? 'تصميم عالي التباين موفّر للحبر، يخصّص مساحات فارغة مسطّرة لملاحظات المعلم وإجابات الطلاب.'
                : 'High-contrast, ink-friendly layout with ruled writing spaces for teacher notes and student answers.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
            aria-label={isRtl ? 'إغلاق' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5">
          {/* Document Summary Strip (Zero-pill clean typography) */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 dark:text-slate-300 pb-4 border-b border-slate-200 dark:border-slate-800">
            <span className="inline-flex items-center gap-1.5 font-bold text-[#0B1F3A] dark:text-white">
              <FileText className="w-3.5 h-3.5 text-[#9A6F1E] dark:text-[#D8BA75]" />
              <span>{project.title}</span>
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {isRtl ? `${prep.rows.length} عناصر في خطة التحضير` : `${prep.rows.length} prep plan rows`}
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1 tabular-nums">
              <HelpCircle className="w-3.5 h-3.5 text-slate-400" />
              {isRtl ? `${questions.length} سؤال جاهز للطباعة` : `${questions.length} printable questions`}
            </span>
          </div>

          {/* 1. Scope Selector */}
          <div className="space-y-2.5">
            <label className="block text-xs font-extrabold text-[#0B1F3A] dark:text-slate-200">
              {isRtl ? '1. محتوى النسخة المطبوعة' : '1. Document Content Scope'}
            </label>
            <div className="grid grid-cols-1 gap-2">
              {scopeOptions.map((item) => {
                const active = options.scope === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setOptions((prev) => ({ ...prev, scope: item.id }))}
                    className={`w-full text-start px-4 py-3 rounded-xl border transition-colors ${
                      active
                        ? 'border-[#0B1F3A] dark:border-[#D8BA75] bg-slate-50 dark:bg-slate-800/80'
                        : 'border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 hover:bg-slate-50/60 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#0B1F3A] dark:text-white">
                        {isRtl ? item.titleAr : item.titleEn}
                      </span>
                      <span
                        className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          active
                            ? 'border-[#0B1F3A] dark:border-[#D8BA75]'
                            : 'border-slate-300 dark:border-slate-600'
                        }`}
                      >
                        {active && (
                          <span className="w-2 h-2 rounded-full bg-[#0B1F3A] dark:bg-[#D8BA75]" />
                        )}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      {isRtl ? item.descAr : item.descEn}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Color Theme & Writing Space Density */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="block text-xs font-extrabold text-[#0B1F3A] dark:text-slate-200">
                {isRtl ? '2. ألوان الطباعة' : '2. Print Color Mode'}
              </label>
              <div className="space-y-1.5">
                {colorOptions.map((c) => {
                  const active = options.colorTheme === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setOptions((prev) => ({ ...prev, colorTheme: c.id }))}
                      className={`w-full text-start px-3.5 py-2.5 rounded-lg border text-xs font-semibold transition-colors ${
                        active
                          ? 'border-[#0B1F3A] dark:border-[#D8BA75] bg-slate-100/80 dark:bg-slate-800 text-[#0B1F3A] dark:text-white'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      {isRtl ? c.labelAr : c.labelEn}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-extrabold text-[#0B1F3A] dark:text-slate-200">
                {isRtl ? '3. حجم مساحات الكتابة الفارغة' : '3. Blank Writing Space Size'}
              </label>
              <div className="space-y-1.5">
                {densityOptions.map((d) => {
                  const active = options.writingSpaceDensity === d.id;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setOptions((prev) => ({ ...prev, writingSpaceDensity: d.id }))}
                      className={`w-full text-start px-3.5 py-2.5 rounded-lg border text-xs font-semibold transition-colors ${
                        active
                          ? 'border-[#0B1F3A] dark:border-[#D8BA75] bg-slate-100/80 dark:bg-slate-800 text-[#0B1F3A] dark:text-white'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      {isRtl ? d.labelAr : d.labelEn}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 3. Additional Print Options */}
          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <label className="block text-xs font-extrabold text-[#0B1F3A] dark:text-slate-200">
              {isRtl ? '4. خيارات التنسيق الإضافية' : '4. Additional Print Options'}
            </label>
            <div className="space-y-2">
              {(options.scope === 'both' || options.scope === 'plan_only') && (
                <button
                  type="button"
                  onClick={() => toggleOption('includeTeacherNotesSpace')}
                  className="w-full flex items-center gap-2.5 text-start text-xs font-medium text-slate-700 dark:text-slate-200 py-1.5"
                >
                  {options.includeTeacherNotesSpace ? (
                    <CheckSquare className="w-4 h-4 text-[#0B1F3A] dark:text-[#D8BA75] shrink-0" />
                  ) : (
                    <Square className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                  <span>
                    {isRtl
                      ? 'تضمين مربعات فارغة مسطّرة لملاحظات المعلم الصفية والتأمل بعد الحصة'
                      : 'Include lined writing boxes for classroom observations and post-lesson reflection'}
                  </span>
                </button>
              )}

              {(options.scope === 'both' || options.scope === 'questions_only') && questions.length > 0 && (
                <button
                  type="button"
                  onClick={() => toggleOption('includeAnswerKeyPage')}
                  className="w-full flex items-center gap-2.5 text-start text-xs font-medium text-slate-700 dark:text-slate-200 py-1.5"
                >
                  {options.includeAnswerKeyPage ? (
                    <CheckSquare className="w-4 h-4 text-[#0B1F3A] dark:text-[#D8BA75] shrink-0" />
                  ) : (
                    <Square className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                  <span>
                    {isRtl
                      ? 'إضافة صفحة مستقلة لنموذج الإجابة الإرشادي (نسخة المعلم فقط)'
                      : 'Append a separate Model Answer Key page (teacher copy only)'}
                  </span>
                </button>
              )}

              {(options.scope === 'both' || options.scope === 'plan_only') && (
                <button
                  type="button"
                  onClick={() => toggleOption('includeSignatureFooter')}
                  className="w-full flex items-center gap-2.5 text-start text-xs font-medium text-slate-700 dark:text-slate-200 py-1.5"
                >
                  {options.includeSignatureFooter ? (
                    <CheckSquare className="w-4 h-4 text-[#0B1F3A] dark:text-[#D8BA75] shrink-0" />
                  ) : (
                    <Square className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                  <span>
                    {isRtl
                      ? 'تضمين خانات التوقيع والاعتماد (المعلم · المشرف · مدير المدرسة)'
                      : 'Include official approval & signature footer'}
                  </span>
                </button>
              )}

              {/* Watermark Customization Toggle */}
              <div className="pt-2 mt-1 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <button
                  type="button"
                  onClick={() => updateWatermark({ enabled: !watermark.enabled })}
                  className="w-full flex items-center gap-2.5 text-start text-xs font-bold text-[#0B1F3A] dark:text-slate-100 py-1"
                >
                  {watermark.enabled ? (
                    <CheckSquare className="w-4 h-4 text-[#0B1F3A] dark:text-[#D8BA75] shrink-0" />
                  ) : (
                    <Square className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                  <Stamp className="w-3.5 h-3.5 text-[#A58032] shrink-0" />
                  <span>
                    {isRtl
                      ? 'ختم علامة مائية باسم المدرسة أو المعلم على صفحات PDF'
                      : 'Stamp school name or teacher name watermark on PDF pages'}
                  </span>
                </button>

                {watermark.enabled && (
                  <div className="ps-6 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 p-0.5">
                        {(
                          [
                            { id: 'school', labelAr: 'اسم المدرسة', labelEn: 'School Name' },
                            { id: 'teacher', labelAr: 'اسم المعلم', labelEn: 'Teacher Name' },
                            { id: 'both', labelAr: 'المدرسة + المعلم', labelEn: 'Both' },
                          ] as { id: PdfWatermarkSource; labelAr: string; labelEn: string }[]
                        ).map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => updateWatermark({ source: item.id, customText: '' })}
                            className={`px-2.5 py-1 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                              watermark.source === item.id && !(watermark.customText || '').trim()
                                ? 'bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-slate-950'
                                : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
                            }`}
                          >
                            {isRtl ? item.labelAr : item.labelEn}
                          </button>
                        ))}
                      </div>

                      <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 p-0.5">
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
                                ? 'bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-white shadow-xs'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {isRtl ? s.labelAr : s.labelEn}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={watermark.customText || ''}
                        onChange={(e) => updateWatermark({ customText: e.target.value.slice(0, 90) })}
                        placeholder={
                          resolvedWatermarkText ||
                          (isRtl ? 'نص مخصص اختياري للختم...' : 'Optional custom watermark text...')
                        }
                        className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#A58032]"
                      />
                      {resolvedWatermarkText && (
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[220px]">
                          {isRtl ? `الختم: ${resolvedWatermarkText}` : `Stamp: ${resolvedWatermarkText}`}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            {isRtl ? 'إلغاء' : 'Cancel'}
          </button>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleDirectPrint}
              disabled={downloading}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Printer className="w-4 h-4 text-[#0B1F3A] dark:text-[#D8BA75]" />
              <span>{isRtl ? 'طباعة مباشرة (A4)' : 'Print Directly (A4)'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleDownloadPdf()}
              disabled={downloading}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-slate-950 text-xs font-extrabold hover:opacity-95 disabled:opacity-60 transition-opacity whitespace-nowrap"
            >
              {downloading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{isRtl ? 'جارٍ تجهيز PDF للطباعة...' : 'Generating Print PDF...'}</span>
                </>
              ) : (
                <>
                  <FileCheck2 className="w-4 h-4" />
                  <span>{isRtl ? 'تنزيل PDF للطباعة الاحترافية' : 'Download Print-Ready PDF'}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
