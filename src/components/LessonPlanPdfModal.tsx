import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  FileText,
  Image as ImageIcon,
  Loader2,
  Palette,
  Printer,
  RectangleHorizontal,
  RectangleVertical,
  RotateCcw,
  SlidersHorizontal,
  Stamp,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { AppLanguage, LessonProject } from '../types/lesson';
import {
  buildLessonPlanPrintHtml,
  buildLessonSummaryPrintHtml,
  DEFAULT_LESSON_PLAN_PDF_OPTIONS,
  downloadLessonPlanPdf,
  downloadLessonSummaryPdf,
  LessonPlanPdfOptions,
  printLessonPlanPdf,
  printLessonSummaryPdf,
} from '../services/lessonPlanPdfExporter';
import {
  loadSavedPdfWatermarkConfig,
  resolvePdfWatermarkText,
  savePdfWatermarkConfig,
  type PdfWatermarkConfig,
  type PdfWatermarkSource,
  type PdfWatermarkStrength,
} from '../services/pdfWatermarkService';
import {
  BRANDING_COLOR_PRESETS,
  DEFAULT_LESSON_PRINT_BRANDING,
  loadLessonPrintBranding,
  saveLessonPrintBranding,
  type LessonPlanBrandingConfig,
} from '../services/lessonPlanBrandingService';
import {
  DOCUMENT_EXPORT_TEMPLATES,
  getDocumentExportTemplate,
} from '../services/documentExportTemplates';
import { apiDownloadDocx } from '../services/apiClient';

type PdfDocumentMode = 'summary' | 'official';

interface LessonPlanPdfModalProps {
  open: boolean;
  project: LessonProject;
  lang: AppLanguage;
  teacherName?: string;
  schoolName?: string;
  schoolLogoUrl?: string;
  initialMode?: PdfDocumentMode;
  onClose: () => void;
  onNotify?: (msg: string) => void;
}

export const LessonPlanPdfModal: React.FC<LessonPlanPdfModalProps> = ({
  open,
  project,
  lang,
  teacherName,
  schoolName = '',
  schoolLogoUrl = '',
  initialMode = 'official',
  onClose,
  onNotify,
}) => {
  const isRtl = lang === 'ar';
  const [mode, setMode] = useState<PdfDocumentMode>(initialMode);
  const [watermark, setWatermark] = useState<PdfWatermarkConfig>(() =>
    loadSavedPdfWatermarkConfig()
  );
  const [branding, setBranding] = useState<LessonPlanBrandingConfig>(() =>
    loadLessonPrintBranding(schoolName)
  );
  const [options, setOptions] = useState<LessonPlanPdfOptions>({
    ...DEFAULT_LESSON_PLAN_PDF_OPTIONS,
    teacherName: teacherName || '',
    schoolName,
    schoolLogoUrl,
  });
  const [includeConcepts, setIncludeConcepts] = useState(true);
  const [includeStages, setIncludeStages] = useState(true);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [downloadingWord, setDownloadingWord] = useState(false);
  const [showSidebarMobile, setShowSidebarMobile] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<'branding' | 'layout'>('branding');
  const [previewZoom, setPreviewZoom] = useState<number>(100);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const updateWatermark = (patch: Partial<PdfWatermarkConfig>) => {
    setWatermark((prev) => {
      const next: PdfWatermarkConfig = { ...prev, ...patch };
      savePdfWatermarkConfig(next);
      return next;
    });
  };

  const updateBranding = (patch: Partial<LessonPlanBrandingConfig>) => {
    setBranding((prev) => {
      const next: LessonPlanBrandingConfig = { ...prev, ...patch };
      saveLessonPrintBranding(next);
      return next;
    });
  };

  useEffect(() => {
    setMode(initialMode);
    if (open) {
      setWatermark(loadSavedPdfWatermarkConfig());
      setBranding(loadLessonPrintBranding(schoolName));
    }
  }, [initialMode, open, schoolName]);

  useEffect(() => {
    const prepTeacher = project.lessonPlan?.officialPrepForm?.teacherName?.trim() || '';
    setOptions((prev) => ({
      ...prev,
      teacherName: prepTeacher || teacherName || prev.teacherName || '',
      schoolName,
      schoolLogoUrl,
    }));
  }, [teacherName, schoolName, schoolLogoUrl, project.lessonPlan?.officialPrepForm?.teacherName]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !downloadingPdf) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, downloadingPdf, onClose]);

  const handleUploadCustomLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
      onNotify?.(
        isRtl
          ? 'يرجى اختيار شعار بصيغة PNG أو JPG أو WEBP.'
          : 'Please choose a PNG, JPG, or WEBP logo image.'
      );
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      onNotify?.(
        isRtl
          ? 'حجم الشعار كبير جدًا (الحد الأقصى 2 ميجابايت) للحفاظ عليه كما هو دون تعديل.'
          : 'Logo file is too large (max 2 MB) to keep unchanged.'
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
        updateBranding({ customLogoDataUrl: reader.result, showSchoolLogo: true });
      }
    };
    reader.readAsDataURL(file);
  };

  const effectiveSchoolName = branding.schoolName.trim() || schoolName;

  const effectivePlanOptions = useMemo<LessonPlanPdfOptions>(
    () => ({
      ...options,
      schoolName: effectiveSchoolName,
      schoolLogoUrl,
      watermark,
      branding,
    }),
    [options, effectiveSchoolName, schoolLogoUrl, watermark, branding]
  );

  const summaryOptions = useMemo(
    () => ({
      teacherName: options.teacherName,
      schoolName: effectiveSchoolName,
      schoolLogoUrl,
      includeWarmup: options.includeWarmup,
      includeConcepts,
      includeStagesAndTimeline: includeStages,
      includeHomeworkAndNotes: options.includeHomeworkAndNotes,
      includeSignatureFooter: options.includeSignatureFooter,
      watermark,
      branding,
    }),
    [options, effectiveSchoolName, schoolLogoUrl, includeConcepts, includeStages, watermark, branding]
  );

  const resolvedWatermarkPreview = useMemo(
    () =>
      resolvePdfWatermarkText(watermark, {
        schoolName: effectiveSchoolName,
        teacherName: options.teacherName,
        lang,
      }),
    [watermark, effectiveSchoolName, options.teacherName, lang]
  );

  const previewHtml = useMemo(() => {
    if (!open) return '';
    return mode === 'summary'
      ? buildLessonSummaryPrintHtml(project, lang, summaryOptions)
      : buildLessonPlanPrintHtml(project, lang, effectivePlanOptions);
  }, [open, mode, project, lang, effectivePlanOptions, summaryOptions]);

  if (!open) return null;

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true);
    try {
      if (mode === 'summary') {
        await downloadLessonSummaryPdf(project, lang, summaryOptions);
        onNotify?.(
          isRtl
            ? 'تم إنشاء وتنزيل ملخص خطة الدرس بهوية المدرسة بصيغة PDF بنجاح.'
            : 'Downloaded branded lesson plan summary PDF.'
        );
      } else {
        await downloadLessonPlanPdf(project, lang, effectivePlanOptions);
        onNotify?.(
          isRtl
            ? 'تم إنشاء وتنزيل خطة تحضير الدرس بهوية المدرسة بصيغة PDF جاهزة للطباعة.'
            : 'Downloaded branded, print-ready lesson plan PDF.'
        );
      }
    } catch (err) {
      onNotify?.(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذر إنشاء ملف PDF؛ يمكنك استخدام خيار الطباعة المباشرة لحفظه كـ PDF.'
          : 'Failed to generate PDF file. You can use Direct Print to save as PDF.'
      );
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handlePrint = () => {
    if (mode === 'summary') {
      printLessonSummaryPdf(project, lang, summaryOptions);
    } else {
      printLessonPlanPdf(project, lang, effectivePlanOptions);
    }
  };

  const handleDownloadWord = async () => {
    setDownloadingWord(true);
    try {
      const activeTpl = getDocumentExportTemplate(branding.exportTemplate);
      await apiDownloadDocx(project, {
        teacherName: options.teacherName,
        schoolName: effectiveSchoolName,
        templateId: branding.exportTemplate,
      });
      onNotify?.(
        isRtl
          ? `تم تنزيل ملف Word (.docx) بقالب «${activeTpl.nameAr}» بنجاح.`
          : `Downloaded Word (.docx) with "${activeTpl.nameEn}" template.`
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذر إنشاء ملف Word (.docx).'
          : 'Failed to generate Word (.docx) file.'
      );
    } finally {
      setDownloadingWord(false);
    }
  };

  const activeLogoPreview = branding.customLogoDataUrl || schoolLogoUrl || '';

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0B1F3A]/70 dark:bg-slate-950/85 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4 no-print"
      onClick={() => {
        if (!downloadingPdf) onClose();
      }}
    >
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        role="dialog"
        aria-modal="true"
        aria-labelledby="lesson-plan-pdf-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-7xl h-[94vh] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Top Print Studio Bar */}
        <div className="bg-[#0B1F3A] text-white px-3.5 sm:px-6 py-3 sm:py-3.5 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 shrink-0 border-b-2 border-[#C6A253]">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <Printer className="w-5 h-5 text-[#D8BA75] shrink-0" />
            <div className="min-w-0">
              <h2 id="lesson-plan-pdf-modal-title" className="text-xs sm:text-base font-extrabold truncate">
                {isRtl
                  ? 'عرض الطباعة الاحترافي والهوية المدرسية'
                  : 'Print-Optimized Lesson Plan & School Branding'}
              </h2>
              <p className="hidden sm:block text-[11px] text-slate-300 mt-0.5 truncate">
                {isRtl
                  ? 'خصّص ترويسة وتذييل المدرسة وشعارها ونمط الحبر، ثم اطبع مباشرة أو نزّل ملف A4 PDF.'
                  : 'Customize school header, footer, logo, and ink-saver layout before printing or downloading A4 PDF.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Zoom Controls (Desktop) */}
            <div className="hidden md:inline-flex items-center gap-1 bg-white/10 rounded-lg px-2 py-1 text-xs">
              <button
                type="button"
                onClick={() => setPreviewZoom((z) => Math.max(75, z - 10))}
                aria-label={isRtl ? 'تصغير المعاينة' : 'Zoom out'}
                className="p-1 rounded hover:bg-white/15 transition-colors"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono-num font-bold min-w-[40px] text-center">{previewZoom}%</span>
              <button
                type="button"
                onClick={() => setPreviewZoom((z) => Math.min(125, z + 10))}
                aria-label={isRtl ? 'تكبير المعاينة' : 'Zoom in'}
                className="p-1 rounded hover:bg-white/15 transition-colors"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              disabled={downloadingPdf}
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-lg bg-white/15 text-white text-xs font-bold hover:bg-white/25 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5 text-[#D8BA75]" />
              <span>{isRtl ? 'طباعة' : 'Print'}</span>
            </button>

            <button
              type="button"
              disabled={downloadingWord || downloadingPdf}
              onClick={() => void handleDownloadWord()}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 rounded-lg bg-[#2B579A] text-white border border-white/20 text-xs font-bold hover:bg-[#1E4378] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              {downloadingWord ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F3DFA6]" />
              ) : (
                <FileText className="w-3.5 h-3.5 text-[#F3DFA6]" />
              )}
              <span>{isRtl ? 'تنزيل Word' : 'Word .docx'}</span>
            </button>

            <button
              type="button"
              disabled={downloadingPdf || downloadingWord}
              onClick={() => void handleDownloadPdf()}
              className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-lg bg-[#C6A253] text-[#0B1F3A] text-xs font-extrabold hover:bg-[#D8BA75] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              {downloadingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>
                {downloadingPdf
                  ? isRtl
                    ? 'جارٍ التصدير...'
                    : 'Exporting...'
                  : isRtl
                  ? 'تنزيل PDF'
                  : 'Download PDF'}
              </span>
            </button>

            <button
              type="button"
              disabled={downloadingPdf}
              onClick={onClose}
              className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white disabled:opacity-50"
              aria-label={isRtl ? 'إغلاق' : 'Close'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mobile Settings Drawer Toggle */}
        <button
          type="button"
          onClick={() => setShowSidebarMobile((v) => !v)}
          className="lg:hidden px-4 py-3 bg-[#F7F9FC] dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 shrink-0"
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#A58032] dark:text-[#E5C97B] shrink-0" />
            <span className="truncate">
              {isRtl ? 'تخصيص ترويسة وتذييل المدرسة وخيارات الطباعة' : 'School Header/Footer & Print Options'}
            </span>
          </span>
          {showSidebarMobile ? <ChevronUp className="w-4 h-4 shrink-0" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
        </button>

        {/* Main Split Studio: Left/Start Branding & Print Controls + Right/End Live A4 Paper View */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* Customization Sidebar */}
          <aside
            className={`${
              showSidebarMobile ? 'block max-h-[50vh] lg:max-h-none' : 'hidden'
            } lg:flex lg:flex-col w-full lg:w-[340px] shrink-0 border-b lg:border-b-0 lg:border-e border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-900 overflow-y-auto`}
          >
            {/* Sidebar Sub-Tabs */}
            <div className="p-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sticky top-0 z-10">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setSidebarTab('branding')}
                  className={`flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                    sidebarTab === 'branding'
                      ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5 text-[#A58032] dark:text-[#E5C97B]" />
                  <span>{isRtl ? 'ترويسة وتذييل المدرسة' : 'School Branding'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarTab('layout')}
                  className={`flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                    sidebarTab === 'layout'
                      ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 text-[#A58032] dark:text-[#E5C97B]" />
                  <span>{isRtl ? 'التخطيط والأقسام' : 'Layout & Sections'}</span>
                </button>
              </div>
            </div>

            <div className="p-4 space-y-4 text-xs">
              {sidebarTab === 'branding' ? (
                <>
                  {/* Document Export Template Picker (Official Classic vs Modern Colorful) */}
                  <div className="space-y-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                    <label className="flex items-center gap-1.5 font-extrabold text-[#0B1F3A] dark:text-slate-100">
                      <Palette className="w-3.5 h-3.5 text-[#A58032] dark:text-[#E5C97B]" />
                      <span>{isRtl ? 'قالب تصدير Word و PDF' : 'Word & PDF Export Template'}</span>
                    </label>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      {isRtl
                        ? 'اختر بين القالب الرسمي الكلاسيكي أو قالب عصري ملوّن؛ يُطبّق فورًا على الطباعة وملف PDF وملف Word.'
                        : 'Switch between Official Classic and Modern Colorful templates for both PDF and Word (.docx).'}
                    </p>
                    <div className="grid grid-cols-1 gap-1.5">
                      {DOCUMENT_EXPORT_TEMPLATES.map((tpl) => {
                        const isSelected = branding.exportTemplate === tpl.id;
                        return (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() =>
                              updateBranding({
                                exportTemplate: tpl.id,
                                printTheme: 'branded',
                              })
                            }
                            className={`w-full p-2.5 rounded-xl border text-start transition-colors flex items-center justify-between gap-2.5 ${
                              isSelected
                                ? 'border-[#0B1F3A] dark:border-[#C6A253] bg-white dark:bg-slate-800 ring-1 ring-[#C6A253]/50'
                                : 'border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-800/50 hover:border-[#C6A253]'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="font-bold text-[#0B1F3A] dark:text-white truncate">
                                  {isRtl ? tpl.nameAr : tpl.nameEn}
                                </span>
                                {isSelected && (
                                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                )}
                              </div>
                              <p className="text-[10.5px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
                                {isRtl ? tpl.descAr : tpl.descEn}
                              </p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {tpl.previewSwatches.map((hex, si) => (
                                <span
                                  key={si}
                                  className="w-3.5 h-3.5 rounded-full border border-slate-300 dark:border-slate-600"
                                  style={{ backgroundColor: hex }}
                                />
                              ))}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Print Color Theme (Branded vs Ink Saver) */}
                  <div className="space-y-2">
                    <label className="block font-extrabold text-[#0B1F3A] dark:text-slate-100">
                      {isRtl ? 'نمط الحبر للطباعة' : 'Print Ink Mode'}
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateBranding({ printTheme: 'branded' })}
                        className={`py-2 px-2.5 rounded-lg border text-xs font-bold transition-colors whitespace-nowrap ${
                          branding.printTheme === 'branded'
                            ? 'bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-[#0B1F3A] border-[#0B1F3A] dark:border-[#C6A253]'
                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {isRtl ? 'طباعة ملوّنة' : 'Full Color'}
                      </button>
                      <button
                        type="button"
                        onClick={() => updateBranding({ printTheme: 'ink_saver' })}
                        className={`py-2 px-2.5 rounded-lg border text-xs font-bold transition-colors whitespace-nowrap ${
                          branding.printTheme === 'ink_saver'
                            ? 'bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-[#0B1F3A] border-[#0B1F3A] dark:border-[#C6A253]'
                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {isRtl ? 'توفير الحبر (أبيض/أسود)' : 'Ink-Saver B&W'}
                      </button>
                    </div>

                    {branding.printTheme === 'branded' && branding.exportTemplate === 'official_classic' && (
                      <div className="flex items-center gap-2 pt-1">
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          {isRtl ? 'لون الكلاسيكي:' : 'Classic Color:'}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {BRANDING_COLOR_PRESETS.map((preset) => (
                            <button
                              key={preset.hex}
                              type="button"
                              title={isRtl ? preset.labelAr : preset.labelEn}
                              onClick={() => updateBranding({ brandColor: preset.hex })}
                              className={`w-6 h-6 rounded-full border-2 transition-transform ${
                                branding.brandColor === preset.hex
                                  ? 'scale-110 border-[#C6A253] ring-2 ring-[#C6A253]/40'
                                  : 'border-white dark:border-slate-700'
                              }`}
                              style={{ backgroundColor: preset.hex }}
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Custom Header Options */}
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                    <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
                      <span className="font-extrabold text-[#0B1F3A] dark:text-slate-100">
                        {isRtl ? 'ترويسة المدرسة المخصّصة (Header)' : 'Custom School Header'}
                      </span>
                      <input
                        type="checkbox"
                        checked={branding.showCustomHeader}
                        onChange={(e) => updateBranding({ showCustomHeader: e.target.checked })}
                        className="accent-[#0B1F3A] dark:accent-[#C6A253] w-4 h-4 rounded"
                      />
                    </label>

                    {branding.showCustomHeader && (
                      <div className="space-y-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                            {isRtl ? 'اسم المدرسة / المؤسسة التربوية' : 'School / Institution Name'}
                          </label>
                          <input
                            type="text"
                            value={branding.schoolName}
                            onChange={(e) => updateBranding({ schoolName: e.target.value })}
                            placeholder={isRtl ? 'مثال: ثانوية المصطفى النموذجية' : 'e.g. Al-Mustafa Academy'}
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-[#0B1F3A] dark:text-slate-100"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                              {isRtl ? 'القسم / الدائرة' : 'Department'}
                            </label>
                            <input
                              type="text"
                              value={branding.departmentName}
                              onChange={(e) => updateBranding({ departmentName: e.target.value })}
                              placeholder={isRtl ? 'قسم التربية الدينية' : 'Science Dept.'}
                              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-[#0B1F3A] dark:text-slate-100"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                              {isRtl ? 'العام الدراسي' : 'Academic Year'}
                            </label>
                            <input
                              type="text"
                              value={branding.academicYear}
                              onChange={(e) => updateBranding({ academicYear: e.target.value })}
                              placeholder="2025 / 2026"
                              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono-num text-[#0B1F3A] dark:text-slate-100"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                            {isRtl ? 'شعار أو عبارة الترويسة (اختياري)' : 'Header Tagline (Optional)'}
                          </label>
                          <input
                            type="text"
                            value={branding.headerTagline}
                            onChange={(e) => updateBranding({ headerTagline: e.target.value })}
                            placeholder={isRtl ? 'مثال: نحو تعليم متميّز وقيم راسخة' : 'e.g. Excellence in Learning'}
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-[#0B1F3A] dark:text-slate-100"
                          />
                        </div>

                        {/* School Logo Controls */}
                        <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={branding.showSchoolLogo}
                                onChange={(e) => updateBranding({ showSchoolLogo: e.target.checked })}
                                className="accent-[#0B1F3A] dark:accent-[#C6A253]"
                              />
                              <ImageIcon className="w-3.5 h-3.5 text-[#A58032] dark:text-[#E5C97B]" />
                              <span>{isRtl ? 'إظهار شعار المدرسة' : 'Show School Logo'}</span>
                            </label>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => logoInputRef.current?.click()}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-600 text-[11px] font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
                              >
                                <Upload className="w-3 h-3" />
                                <span>{isRtl ? 'رفع شعار' : 'Upload'}</span>
                              </button>
                              {branding.customLogoDataUrl && (
                                <button
                                  type="button"
                                  onClick={() => updateBranding({ customLogoDataUrl: undefined })}
                                  aria-label={isRtl ? 'حذف الشعار' : 'Remove logo'}
                                  className="p-1 rounded text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                            <input
                              ref={logoInputRef}
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              onChange={handleUploadCustomLogo}
                              className="hidden"
                            />
                          </div>
                          {activeLogoPreview && branding.showSchoolLogo && (
                            <div className="flex items-center gap-2 pt-1">
                              <img
                                src={activeLogoPreview}
                                alt="School logo preview"
                                referrerPolicy="no-referrer"
                                className="w-9 h-9 object-contain rounded border border-slate-200 dark:border-slate-600 bg-white p-0.5"
                              />
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                {isRtl ? 'شعار المدرسة جاهز للطباعة في الترويسة' : 'Logo active in print header'}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Custom Footer Options */}
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                    <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
                      <span className="font-extrabold text-[#0B1F3A] dark:text-slate-100">
                        {isRtl ? 'تذييل الصفحة المخصّص (Footer)' : 'Custom Print Footer'}
                      </span>
                      <input
                        type="checkbox"
                        checked={branding.showCustomFooter}
                        onChange={(e) => updateBranding({ showCustomFooter: e.target.checked })}
                        className="accent-[#0B1F3A] dark:accent-[#C6A253] w-4 h-4 rounded"
                      />
                    </label>

                    {branding.showCustomFooter && (
                      <input
                        type="text"
                        value={branding.footerText}
                        onChange={(e) => updateBranding({ footerText: e.target.value })}
                        placeholder={
                          isRtl
                            ? 'مثال: وثيقة تحضير رسمية · تُحفظ في ملف الإشراف التربوي'
                            : 'e.g. Official Lesson Plan · School Academic Office'
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-[#0B1F3A] dark:text-slate-100"
                      />
                    )}

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateBranding({ footerAlignment: 'split' })}
                        className={`py-1.5 px-2 rounded-lg border text-[11px] font-bold transition-colors ${
                          (branding.footerAlignment || 'split') === 'split'
                            ? 'bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-[#0B1F3A] border-[#0B1F3A] dark:border-[#C6A253]'
                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {isRtl ? 'تذييل موزّع' : 'Split Footer'}
                      </button>
                      <button
                        type="button"
                        onClick={() => updateBranding({ footerAlignment: 'center' })}
                        className={`py-1.5 px-2 rounded-lg border text-[11px] font-bold transition-colors ${
                          branding.footerAlignment === 'center'
                            ? 'bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-[#0B1F3A] border-[#0B1F3A] dark:border-[#C6A253]'
                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {isRtl ? 'تذييل متوسّط' : 'Centered Footer'}
                      </button>
                    </div>

                    <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {isRtl ? 'إظهار ترقيم الصفحات في التذييل' : 'Show Page Numbers in Footer'}
                      </span>
                      <input
                        type="checkbox"
                        checked={branding.showPageNumbers}
                        onChange={(e) => updateBranding({ showPageNumbers: e.target.checked })}
                        className="accent-[#0B1F3A] dark:accent-[#C6A253] w-4 h-4 rounded"
                      />
                    </label>

                    <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {isRtl ? 'إظهار اسم المعلم في التذييل' : 'Include Teacher Name in Footer'}
                      </span>
                      <input
                        type="checkbox"
                        checked={branding.showTeacherInFooter === true}
                        onChange={(e) => updateBranding({ showTeacherInFooter: e.target.checked })}
                        className="accent-[#0B1F3A] dark:accent-[#C6A253] w-4 h-4 rounded"
                      />
                    </label>

                    <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {isRtl ? 'إظهار تاريخ الطباعة في التذييل' : 'Include Print Date in Footer'}
                      </span>
                      <input
                        type="checkbox"
                        checked={branding.showPrintDateInFooter === true}
                        onChange={(e) => updateBranding({ showPrintDateInFooter: e.target.checked })}
                        className="accent-[#0B1F3A] dark:accent-[#C6A253] w-4 h-4 rounded"
                      />
                    </label>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      updateBranding({
                        ...DEFAULT_LESSON_PRINT_BRANDING,
                        schoolName,
                      })
                    }
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{isRtl ? 'إعادة تعيين هوية الطباعة للافتراضي' : 'Reset Branding Defaults'}</span>
                  </button>
                </>
              ) : (
                <>
                  {/* Document Mode */}
                  <div className="space-y-2">
                    <label className="block font-extrabold text-[#0B1F3A] dark:text-slate-100">
                      {isRtl ? 'نوع الوثيقة المطبوعة' : 'Document Layout Type'}
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setMode('official')}
                        className={`py-2 px-2.5 rounded-lg border text-xs font-bold transition-colors whitespace-nowrap ${
                          mode === 'official'
                            ? 'bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-[#0B1F3A] border-[#0B1F3A] dark:border-[#C6A253]'
                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {isRtl ? 'جدول التحضير الرسمي' : 'Official 7-Col'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setMode('summary')}
                        className={`py-2 px-2.5 rounded-lg border text-xs font-bold transition-colors whitespace-nowrap ${
                          mode === 'summary'
                            ? 'bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-[#0B1F3A] border-[#0B1F3A] dark:border-[#C6A253]'
                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {isRtl ? 'ملخص الدرس التنفيذي' : 'Lesson Summary'}
                      </button>
                    </div>
                  </div>

                  {/* Orientation */}
                  {mode === 'official' && (
                    <div className="space-y-2">
                      <label className="block font-extrabold text-[#0B1F3A] dark:text-slate-100">
                        {isRtl ? 'اتجاه ورقة A4' : 'A4 Page Orientation'}
                      </label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setOptions((prev) => ({ ...prev, orientation: 'landscape' }))}
                          className={`inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg border text-xs font-bold transition-colors whitespace-nowrap ${
                            options.orientation === 'landscape'
                              ? 'bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-[#0B1F3A] border-[#0B1F3A] dark:border-[#C6A253]'
                              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          <RectangleHorizontal className="w-3.5 h-3.5" />
                          <span>{isRtl ? 'A4 أفقي' : 'Landscape'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setOptions((prev) => ({ ...prev, orientation: 'portrait' }))}
                          className={`inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg border text-xs font-bold transition-colors whitespace-nowrap ${
                            options.orientation === 'portrait'
                              ? 'bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-[#0B1F3A] border-[#0B1F3A] dark:border-[#C6A253]'
                              : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          <RectangleVertical className="w-3.5 h-3.5" />
                          <span>{isRtl ? 'A4 عمودي' : 'Portrait'}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Teacher Name Override */}
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {isRtl ? 'اسم المعلم/ـة على الورقة' : 'Teacher Name on Document'}
                    </label>
                    <input
                      type="text"
                      value={options.teacherName || ''}
                      onChange={(e) => setOptions((prev) => ({ ...prev, teacherName: e.target.value }))}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-[#0B1F3A] dark:text-slate-100"
                    />
                  </div>

                  {/* Section Toggles */}
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                    <p className="font-extrabold text-[#0B1F3A] dark:text-slate-100">
                      {isRtl ? 'الأقسام المضمّنة في الطباعة' : 'Included Print Sections'}
                    </p>
                    <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={options.includeWarmup}
                        onChange={(e) => setOptions((prev) => ({ ...prev, includeWarmup: e.target.checked }))}
                        className="accent-[#0B1F3A] dark:accent-[#C6A253]"
                      />
                      <span>{isRtl ? 'التهيئة والتمهيد' : 'Warm-Up & Prior Knowledge'}</span>
                    </label>

                    {mode === 'summary' ? (
                      <>
                        <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700 dark:text-slate-200">
                          <input
                            type="checkbox"
                            checked={includeConcepts}
                            onChange={(e) => setIncludeConcepts(e.target.checked)}
                            className="accent-[#0B1F3A] dark:accent-[#C6A253]"
                          />
                          <span>{isRtl ? 'المفاهيم والمصطلحات الأساسية' : 'Key Concepts'}</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700 dark:text-slate-200">
                          <input
                            type="checkbox"
                            checked={includeStages}
                            onChange={(e) => setIncludeStages(e.target.checked)}
                            className="accent-[#0B1F3A] dark:accent-[#C6A253]"
                          />
                          <span>{isRtl ? 'مراحل تنفيذ الدرس' : 'Content Stages'}</span>
                        </label>
                      </>
                    ) : (
                      <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700 dark:text-slate-200">
                        <input
                          type="checkbox"
                          checked={options.includeDifferentiationAndClosure}
                          onChange={(e) =>
                            setOptions((prev) => ({
                              ...prev,
                              includeDifferentiationAndClosure: e.target.checked,
                            }))
                          }
                          className="accent-[#0B1F3A] dark:accent-[#C6A253]"
                        />
                        <span>{isRtl ? 'الإستراتيجيات والتفكير الناقد' : 'Strategies & Closure'}</span>
                      </label>
                    )}

                    <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={options.includeHomeworkAndNotes}
                        onChange={(e) =>
                          setOptions((prev) => ({ ...prev, includeHomeworkAndNotes: e.target.checked }))
                        }
                        className="accent-[#0B1F3A] dark:accent-[#C6A253]"
                      />
                      <span>{isRtl ? 'الأنشطة البيتية وملاحظات المعلم' : 'Homework & Teacher Notes'}</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={options.includeSignatureFooter}
                        onChange={(e) =>
                          setOptions((prev) => ({ ...prev, includeSignatureFooter: e.target.checked }))
                        }
                        className="accent-[#0B1F3A] dark:accent-[#C6A253]"
                      />
                      <span>{isRtl ? 'خانة التوقيع والاعتماد المدرسي' : 'Official Signature Block'}</span>
                    </label>
                  </div>

                  {/* Watermark Controls */}
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                    <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
                      <span className="inline-flex items-center gap-1.5 font-extrabold text-[#0B1F3A] dark:text-slate-100">
                        <Stamp className="w-3.5 h-3.5 text-[#A58032] dark:text-[#E5C97B]" />
                        <span>{isRtl ? 'علامة مائية على الصفحات' : 'PDF Page Watermark'}</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={watermark.enabled}
                        onChange={(e) => updateWatermark({ enabled: e.target.checked })}
                        className="accent-[#0B1F3A] dark:accent-[#C6A253] w-4 h-4 rounded"
                      />
                    </label>

                    {watermark.enabled && (
                      <div className="space-y-2">
                        <div className="grid grid-cols-3 gap-1">
                          {(
                            [
                              { id: 'school', labelAr: 'المدرسة', labelEn: 'School' },
                              { id: 'teacher', labelAr: 'المعلم', labelEn: 'Teacher' },
                              { id: 'both', labelAr: 'كلاهما', labelEn: 'Both' },
                            ] as { id: PdfWatermarkSource; labelAr: string; labelEn: string }[]
                          ).map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => updateWatermark({ source: item.id, customText: '' })}
                              className={`py-1.5 rounded-md text-[11px] font-bold transition-colors ${
                                watermark.source === item.id && !(watermark.customText || '').trim()
                                  ? 'bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-[#0B1F3A]'
                                  : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {isRtl ? item.labelAr : item.labelEn}
                            </button>
                          ))}
                        </div>
                        <div className="grid grid-cols-3 gap-1">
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
                              className={`py-1 rounded-md text-[11px] font-bold transition-colors ${
                                (watermark.strength || 'subtle') === s.id
                                  ? 'bg-slate-200 dark:bg-slate-700 text-[#0B1F3A] dark:text-white'
                                  : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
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
                            resolvedWatermarkPreview ||
                            (isRtl ? 'نص مخصص للعلامة المائية...' : 'Custom watermark text...')
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-[#0B1F3A] dark:text-slate-100"
                        />
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </aside>

          {/* Live WYSIWYG A4 Paper Canvas */}
          <div className="flex-1 overflow-auto bg-slate-200/85 dark:bg-slate-950 p-3 sm:p-6 flex justify-center items-start">
            <div
              className={`bg-white shadow-xl border border-slate-300 dark:border-slate-700 rounded-md overflow-hidden transition-all duration-200 w-full ${
                mode === 'official' && options.orientation === 'landscape'
                  ? 'max-w-[1040px]'
                  : 'max-w-[780px]'
              } min-h-[680px] flex flex-col origin-top`}
              style={
                previewZoom !== 100
                  ? { transform: `scale(${previewZoom / 100})`, marginBottom: `${(previewZoom - 100) * 6}px` }
                  : undefined
              }
            >
              <iframe
                title={isRtl ? 'معاينة عرض الطباعة لخطة الدرس' : 'Print-Optimized Lesson Plan Preview'}
                srcDoc={previewHtml}
                sandbox=""
                className="w-full flex-1 border-0 bg-white"
                style={{ minHeight: '720px' }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
