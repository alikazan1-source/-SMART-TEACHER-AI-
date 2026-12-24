import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignRight,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  Download,
  FileText,
  Image as ImageIcon,
  LayoutTemplate,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  Printer,
  RectangleHorizontal,
  RectangleVertical,
  RotateCcw,
  SlidersHorizontal,
  Stamp,
  Trash2,
  Upload,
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
  type LessonPlanPdfOptions,
  printLessonPlanPdf,
  printLessonSummaryPdf,
} from '../services/lessonPlanPdfExporter';
import {
  BRANDING_COLOR_PRESETS,
  DEFAULT_LESSON_PRINT_BRANDING,
  loadLessonPrintBranding,
  saveLessonPrintBranding,
  type LessonPlanBrandingConfig,
  type PrintFooterAlignment,
  type PrintHeaderAlignment,
  type PrintPageMarginPreset,
} from '../services/lessonPlanBrandingService';
import {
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
} from '../services/documentExportTemplates';

type PrintDocumentMode = 'official' | 'summary';
type SettingsSectionTab = 'header' | 'footer' | 'layout';

interface LessonPlanPrintViewProps {
  project: LessonProject;
  lang: AppLanguage;
  teacherName?: string;
  schoolName?: string;
  schoolLogoUrl?: string;
  onExitPrintView: () => void;
  onNotify?: (message: string) => void;
}

export const LessonPlanPrintView: React.FC<LessonPlanPrintViewProps> = ({
  project,
  lang,
  teacherName = '',
  schoolName = '',
  schoolLogoUrl = '',
  onExitPrintView,
  onNotify,
}) => {
  const isRtl = lang === 'ar';
  const [docMode, setDocMode] = useState<PrintDocumentMode>('official');
  const [activeSettingsTab, setActiveSettingsTab] = useState<SettingsSectionTab>('header');
  const [showControlsPanel, setShowControlsPanel] = useState(true);
  const [previewZoom, setPreviewZoom] = useState<number>(100);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [downloadingDocx, setDownloadingDocx] = useState(false);

  const [branding, setBranding] = useState<LessonPlanBrandingConfig>(() =>
    loadLessonPrintBranding(schoolName)
  );
  const [watermark, setWatermark] = useState<PdfWatermarkConfig>(() =>
    loadSavedPdfWatermarkConfig()
  );
  const [options, setOptions] = useState<LessonPlanPdfOptions>(() => ({
    ...DEFAULT_LESSON_PLAN_PDF_OPTIONS,
    teacherName: project.lessonPlan?.officialPrepForm?.teacherName?.trim() || teacherName || '',
    schoolName,
    schoolLogoUrl,
  }));
  const [includeConcepts, setIncludeConcepts] = useState(true);
  const [includeStages, setIncludeStages] = useState(true);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const prepTeacher = project.lessonPlan?.officialPrepForm?.teacherName?.trim() || '';
    setOptions((prev) => ({
      ...prev,
      teacherName: prepTeacher || teacherName || prev.teacherName || '',
      schoolName,
      schoolLogoUrl,
    }));
  }, [teacherName, schoolName, schoolLogoUrl, project.lessonPlan?.officialPrepForm?.teacherName]);

  const updateBranding = (patch: Partial<LessonPlanBrandingConfig>) => {
    setBranding((prev) => {
      const next: LessonPlanBrandingConfig = { ...prev, ...patch };
      saveLessonPrintBranding(next);
      return next;
    });
  };

  const updateWatermark = (patch: Partial<PdfWatermarkConfig>) => {
    setWatermark((prev) => {
      const next: PdfWatermarkConfig = { ...prev, ...patch };
      savePdfWatermarkConfig(next);
      return next;
    });
  };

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
  const activeLogoPreview = branding.customLogoDataUrl || schoolLogoUrl || '';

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
    return docMode === 'summary'
      ? buildLessonSummaryPrintHtml(project, lang, summaryOptions)
      : buildLessonPlanPrintHtml(project, lang, effectivePlanOptions);
  }, [docMode, project, lang, effectivePlanOptions, summaryOptions]);

  const handlePrintNow = () => {
    if (docMode === 'summary') {
      printLessonSummaryPdf(project, lang, summaryOptions);
    } else {
      printLessonPlanPdf(project, lang, effectivePlanOptions);
    }
    onNotify?.(
      isRtl
        ? 'تم فتح نافذة الطباعة المباشرة بالترويسة والتذييل المخصّصَين.'
        : 'Opened direct print dialog with your custom header and footer.'
    );
  };

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true);
    try {
      if (docMode === 'summary') {
        await downloadLessonSummaryPdf(project, lang, summaryOptions);
      } else {
        await downloadLessonPlanPdf(project, lang, effectivePlanOptions);
      }
      onNotify?.(
        isRtl
          ? 'تم تنزيل نسخة خطة الدرس المهيّأة للطباعة بصيغة PDF بنجاح.'
          : 'Downloaded print-optimized lesson plan PDF.'
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذر إنشاء ملف PDF؛ يمكنك استخدام زر الطباعة المباشرة.'
          : 'Could not generate PDF; use Print Now to save as PDF.'
      );
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleDownloadWord = async () => {
    setDownloadingDocx(true);
    try {
      const activeTpl = getDocumentExportTemplate(branding.exportTemplate);
      const { exportLessonPlanDocxDirect } = await import('../services/lessonPlanDocxExporter');
      await exportLessonPlanDocxDirect(project, {
        teacherName: options.teacherName,
        schoolName: effectiveSchoolName,
        templateId: branding.exportTemplate,
      });
      onNotify?.(
        isRtl
          ? `تم تنزيل ملف Word (.docx) بقالب «${activeTpl.nameAr}» بنجاح.`
          : `Exported Word (.docx) using "${activeTpl.nameEn}" template.`
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذر إنشاء ملف Word (.docx).'
          : 'Failed to export Word (.docx).'
      );
    } finally {
      setDownloadingDocx(false);
    }
  };

  const footerPresets = isRtl
    ? [
        'وثيقة تحضير رسمية · تُحفظ في ملف الإشراف التربوي',
        'إعداد قسم التربية الدينية · نسخة معتمدة للتدريس الصفي',
        'للاستخدام التربوي الداخلي · جميع الحقوق محفوظة للمدرسة',
      ]
    : [
        'Official Lesson Preparation · Academic Supervision Archive',
        'Prepared for Classroom Instruction · Approved Curriculum Copy',
        'Internal Academic Use Only · School Curriculum Office',
      ];

  const marginLabel =
    branding.marginPreset === 'compact'
      ? isRtl
        ? 'هوامش مضغوطة (7mm)'
        : 'Compact (7mm)'
      : branding.marginPreset === 'wide'
      ? isRtl
        ? 'هوامش واسعة (14mm)'
        : 'Wide (14mm)'
      : isRtl
      ? 'هوامش قياسية (10mm)'
      : 'Standard (10mm)';

  return (
    <section
      dir={isRtl ? 'rtl' : 'ltr'}
      className="app-surface-card rounded-2xl overflow-hidden flex flex-col"
    >
      {/* Top Dedicated Print Workspace Toolbar */}
      <div className="bg-[var(--brand-primary)] text-white px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#C6A253] no-print">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onExitPrintView}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition-colors whitespace-nowrap shrink-0"
          >
            {isRtl ? <ArrowRight className="w-3.5 h-3.5 text-[#D8BA75]" /> : <ArrowLeft className="w-3.5 h-3.5 text-[#D8BA75]" />}
            <span>{isRtl ? 'العودة للتحرير' : 'Back to Editor'}</span>
          </button>

          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-extrabold truncate flex items-center gap-2">
              <Printer className="w-4 h-4 text-[#D8BA75] shrink-0" />
              <span className="truncate">
                {isRtl ? 'عرض الطباعة المخصّص لخطة الدرس' : 'Print-Optimized Lesson Plan View'}
              </span>
            </h2>
            <p className="hidden md:block text-[11px] text-slate-300 truncate mt-0.5">
              {isRtl
                ? 'معاينة A4 فورية بترويسة وتذييل قابلَين للتخصيص الكامل مع تحكّم في الهوامش ونمط الحبر.'
                : 'Live A4 print studio with customizable headers, footers, page margins, and ink-saver layout.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Toggle Controls Panel */}
          <button
            type="button"
            onClick={() => setShowControlsPanel((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition-colors whitespace-nowrap"
          >
            {showControlsPanel ? (
              <PanelLeftClose className="w-3.5 h-3.5 text-[#D8BA75]" />
            ) : (
              <PanelLeftOpen className="w-3.5 h-3.5 text-[#D8BA75]" />
            )}
            <span>
              {showControlsPanel
                ? isRtl
                  ? 'إخفاء الخيارات'
                  : 'Hide Options'
                : isRtl
                ? 'تخصيص الترويسة والتذييل'
                : 'Header & Footer'}
            </span>
          </button>

          {/* Zoom Controls */}
          <div className="hidden sm:inline-flex items-center gap-1 bg-white/10 rounded-xl px-2 py-1 text-xs">
            <button
              type="button"
              onClick={() => setPreviewZoom((z) => Math.max(75, z - 10))}
              aria-label={isRtl ? 'تصغير المعاينة' : 'Zoom out'}
              className="p-1 rounded-lg hover:bg-white/15 transition-colors"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono-num font-bold min-w-[40px] text-center">{previewZoom}%</span>
            <button
              type="button"
              onClick={() => setPreviewZoom((z) => Math.min(125, z + 10))}
              aria-label={isRtl ? 'تكبير المعاينة' : 'Zoom in'}
              className="p-1 rounded-lg hover:bg-white/15 transition-colors"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            disabled={downloadingDocx || downloadingPdf}
            onClick={() => void handleDownloadWord()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#2B579A] hover:bg-[#1E4378] text-white border border-white/15 text-xs font-bold disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            {downloadingDocx ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F3DFA6]" />
            ) : (
              <FileText className="w-3.5 h-3.5 text-[#F3DFA6]" />
            )}
            <span>{isRtl ? 'Word' : 'Word'}</span>
          </button>

          <button
            type="button"
            disabled={downloadingPdf || downloadingDocx}
            onClick={() => void handleDownloadPdf()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            {downloadingPdf ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D8BA75]" />
            ) : (
              <Download className="w-3.5 h-3.5 text-[#D8BA75]" />
            )}
            <span>{isRtl ? 'تنزيل PDF' : 'Save PDF'}</span>
          </button>

          <button
            type="button"
            disabled={downloadingPdf}
            onClick={handlePrintNow}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#C6A253] hover:bg-[#D8BA75] text-[#0B1F3A] text-xs font-extrabold shadow-xs disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{isRtl ? 'طباعة الآن' : 'Print Now'}</span>
          </button>
        </div>
      </div>

      {/* Quick Format & Ink Bar */}
      <div className="px-4 sm:px-6 py-2.5 bg-slate-50/90 dark:bg-slate-900/90 border-b border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs no-print">
        <div className="flex flex-wrap items-center gap-2">
          {/* Document Format Switch */}
          <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-200/70 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setDocMode('official')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
                docMode === 'official'
                  ? 'bg-white dark:bg-slate-700 text-[var(--brand-primary)] dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {isRtl ? 'جدول التحضير الرسمي' : 'Official 7-Column'}
            </button>
            <button
              type="button"
              onClick={() => setDocMode('summary')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
                docMode === 'summary'
                  ? 'bg-white dark:bg-slate-700 text-[var(--brand-primary)] dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {isRtl ? 'ملخص الدرس التنفيذي' : 'Executive Summary'}
            </button>
          </div>

          {/* Orientation Toggle (Official Mode) */}
          {docMode === 'official' && (
            <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-200/70 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setOptions((prev) => ({ ...prev, orientation: 'landscape' }))}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
                  options.orientation === 'landscape'
                    ? 'bg-white dark:bg-slate-700 text-[var(--brand-primary)] dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <RectangleHorizontal className="w-3.5 h-3.5" />
                <span>{isRtl ? 'أفقي A4' : 'Landscape'}</span>
              </button>
              <button
                type="button"
                onClick={() => setOptions((prev) => ({ ...prev, orientation: 'portrait' }))}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
                  options.orientation === 'portrait'
                    ? 'bg-white dark:bg-slate-700 text-[var(--brand-primary)] dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <RectangleVertical className="w-3.5 h-3.5" />
                <span>{isRtl ? 'عمودي A4' : 'Portrait'}</span>
              </button>
            </div>
          )}

          {/* Ink Mode Toggle */}
          <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-200/70 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => updateBranding({ printTheme: 'branded' })}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
                branding.printTheme === 'branded'
                  ? 'bg-white dark:bg-slate-700 text-[var(--brand-primary)] dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {isRtl ? 'ألوان رسمية' : 'Full Color'}
            </button>
            <button
              type="button"
              onClick={() => updateBranding({ printTheme: 'ink_saver' })}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
                branding.printTheme === 'ink_saver'
                  ? 'bg-white dark:bg-slate-700 text-[var(--brand-primary)] dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {isRtl ? 'توفير الحبر B&W' : 'Ink-Saver B&W'}
            </button>
          </div>
        </div>

        {/* Clean zero-pill page specification readout */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 font-semibold">
          <span className="font-mono-num">
            {docMode === 'official' && options.orientation === 'landscape'
              ? isRtl
                ? 'A4 أفقي'
                : 'A4 Landscape'
              : isRtl
              ? 'A4 عمودي'
              : 'A4 Portrait'}
          </span>
          <span aria-hidden="true">·</span>
          <span>{marginLabel}</span>
          <span aria-hidden="true">·</span>
          <span>
            {branding.showCustomHeader
              ? isRtl
                ? 'ترويسة مفعّلة'
                : 'Header On'
              : isRtl
              ? 'بدون ترويسة'
              : 'Header Off'}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {branding.showCustomFooter || branding.showPageNumbers
              ? isRtl
                ? 'تذييل مفعّل'
                : 'Footer On'
              : isRtl
              ? 'بدون تذييل'
              : 'Footer Off'}
          </span>
        </div>
      </div>

      {/* Main Split Body: Customization Panel + Live A4 Paper Canvas */}
      <div className="flex flex-col lg:flex-row min-h-[760px]">
        {showControlsPanel && (
          <aside className="w-full lg:w-[350px] shrink-0 border-b lg:border-b-0 lg:border-e border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#0D1626] flex flex-col no-print">
            {/* 3 Focused Tabs: Header | Footer | Layout */}
            <div className="p-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111A2C]">
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                {(
                  [
                    { id: 'header', labelAr: 'الترويسة', labelEn: 'Header', icon: Building2 },
                    { id: 'footer', labelAr: 'التذييل', labelEn: 'Footer', icon: LayoutTemplate },
                    { id: 'layout', labelAr: 'التخطيط', labelEn: 'Layout', icon: SlidersHorizontal },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = activeSettingsTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveSettingsTab(tab.id)}
                      className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
                        active
                          ? 'bg-[var(--brand-primary)] text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-[var(--brand-primary)] dark:hover:text-white'
                      }`}
                    >
                      <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#D8BA75]' : 'text-slate-400'}`} />
                      <span>{isRtl ? tab.labelAr : tab.labelEn}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Active Panel Body */}
            <div className="p-4 space-y-4 text-xs overflow-y-auto max-h-[680px]">
              {activeSettingsTab === 'header' && (
                <>
                  <label className="flex items-center justify-between gap-2 p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 cursor-pointer select-none">
                    <div>
                      <span className="font-extrabold text-[var(--brand-primary)] dark:text-white block">
                        {isRtl ? 'إظهار الترويسة المخصّصة (Header)' : 'Show Custom Print Header'}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isRtl ? 'اسم المدرسة، القسم، الشعار، والتاريخ أعلى الصفحة' : 'School name, department, logo & date at top'}
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={branding.showCustomHeader}
                      onChange={(e) => updateBranding({ showCustomHeader: e.target.checked })}
                      className="accent-[var(--brand-primary)] dark:accent-[#C6A253] w-4 h-4 rounded shrink-0"
                    />
                  </label>

                  {branding.showCustomHeader && (
                    <div className="space-y-3">
                      {/* Header Alignment Picker */}
                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                          {isRtl ? 'تنسيق ومحاذاة الترويسة' : 'Header Alignment Style'}
                        </label>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(
                            [
                              { id: 'split', labelAr: 'موزّع رسمي', labelEn: 'Split', icon: AlignJustify },
                              { id: 'center', labelAr: 'متوسّط', labelEn: 'Centered', icon: AlignCenter },
                              { id: 'start', labelAr: 'مُدمج', labelEn: 'Compact', icon: AlignRight },
                            ] as Array<{ id: PrintHeaderAlignment; labelAr: string; labelEn: string; icon: typeof AlignJustify }>
                          ).map((align) => {
                            const Icon = align.icon;
                            const isSelected = (branding.headerAlignment || 'split') === align.id;
                            return (
                              <button
                                key={align.id}
                                type="button"
                                onClick={() => updateBranding({ headerAlignment: align.id })}
                                className={`flex items-center justify-center gap-1 py-2 px-2 rounded-xl border text-[11px] font-bold transition-colors ${
                                  isSelected
                                    ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[#C6A253]'
                                }`}
                              >
                                <Icon className="w-3.5 h-3.5 shrink-0" />
                                <span>{isRtl ? align.labelAr : align.labelEn}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                          {isRtl ? 'اسم المدرسة / المؤسسة التربوية' : 'School / Institution Name'}
                        </label>
                        <input
                          type="text"
                          value={branding.schoolName}
                          onChange={(e) => updateBranding({ schoolName: e.target.value })}
                          placeholder={isRtl ? 'مثال: ثانوية المصطفى النموذجية' : 'e.g. Al-Mustafa Academy'}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-[var(--brand-primary)] dark:text-slate-100"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                            {isRtl ? 'القسم / الدائرة' : 'Department'}
                          </label>
                          <input
                            type="text"
                            value={branding.departmentName}
                            onChange={(e) => updateBranding({ departmentName: e.target.value })}
                            placeholder={isRtl ? 'قسم التربية الدينية' : 'Curriculum Dept.'}
                            className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-[var(--brand-primary)] dark:text-slate-100"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                            {isRtl ? 'العام الدراسي' : 'Academic Year'}
                          </label>
                          <input
                            type="text"
                            value={branding.academicYear}
                            onChange={(e) => updateBranding({ academicYear: e.target.value })}
                            placeholder="2025 / 2026"
                            className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono-num text-[var(--brand-primary)] dark:text-slate-100"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                          {isRtl ? 'عبارة أو شعار الترويسة (اختياري)' : 'Custom Header Tagline (Optional)'}
                        </label>
                        <input
                          type="text"
                          value={branding.headerTagline}
                          onChange={(e) => updateBranding({ headerTagline: e.target.value })}
                          placeholder={isRtl ? 'مثال: بسم الله الرحمن الرحيم · نحو تعليم متميّز' : 'e.g. Excellence in Academic Instruction'}
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-[var(--brand-primary)] dark:text-slate-100"
                        />
                      </div>

                      <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 cursor-pointer select-none">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">
                          {isRtl ? 'إظهار تاريخ الدرس في الترويسة' : 'Show Date Badge in Header'}
                        </span>
                        <input
                          type="checkbox"
                          checked={branding.showDateInHeader !== false}
                          onChange={(e) => updateBranding({ showDateInHeader: e.target.checked })}
                          className="accent-[var(--brand-primary)] dark:accent-[#C6A253] w-4 h-4 rounded"
                        />
                      </label>

                      {/* School Logo Upload */}
                      <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <label className="inline-flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={branding.showSchoolLogo}
                              onChange={(e) => updateBranding({ showSchoolLogo: e.target.checked })}
                              className="accent-[var(--brand-primary)] dark:accent-[#C6A253]"
                            />
                            <ImageIcon className="w-3.5 h-3.5 text-[var(--brand-accent-strong)] dark:text-[#E5C97B]" />
                            <span>{isRtl ? 'شعار المدرسة' : 'School Logo'}</span>
                          </label>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => logoInputRef.current?.click()}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-[var(--brand-primary)] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
                            >
                              <Upload className="w-3 h-3" />
                              <span>{isRtl ? 'رفع' : 'Upload'}</span>
                            </button>
                            {branding.customLogoDataUrl && (
                              <button
                                type="button"
                                onClick={() => updateBranding({ customLogoDataUrl: undefined })}
                                aria-label={isRtl ? 'إزالة الشعار' : 'Remove logo'}
                                className="p-1 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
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
                              alt="School logo"
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 object-contain rounded-lg border border-slate-200 dark:border-slate-700 bg-white p-0.5"
                            />
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              {isRtl ? 'الشعار مفعّل في ترويسة الطباعة' : 'Logo active in header'}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Template & Brand Color */}
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                    <p className="font-extrabold text-[var(--brand-primary)] dark:text-slate-100">
                      {isRtl ? 'القالب البصري ولون الهوية' : 'Visual Template & Accent Color'}
                    </p>
                    <div className="grid grid-cols-1 gap-1.5">
                      {DOCUMENT_EXPORT_TEMPLATES.map((tpl) => {
                        const isSelected = branding.exportTemplate === tpl.id;
                        return (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() => updateBranding({ exportTemplate: tpl.id, printTheme: 'branded' })}
                            className={`w-full p-2.5 rounded-xl border text-start transition-colors flex items-center justify-between gap-2 ${
                              isSelected
                                ? 'border-[var(--brand-primary)] dark:border-[#C6A253] bg-white dark:bg-slate-900 ring-1 ring-[#C6A253]/40'
                                : 'border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/50 hover:border-[#C6A253]'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="font-bold text-[var(--brand-primary)] dark:text-white truncate">
                                  {isRtl ? tpl.nameAr : tpl.nameEn}
                                </span>
                                {isSelected && <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />}
                              </div>
                              <p className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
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

                    {branding.printTheme === 'branded' && branding.exportTemplate === 'official_classic' && (
                      <div className="flex items-center gap-2 pt-1">
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          {isRtl ? 'اللون الأساسي:' : 'Primary Color:'}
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
                </>
              )}

              {activeSettingsTab === 'footer' && (
                <>
                  <label className="flex items-center justify-between gap-2 p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 cursor-pointer select-none">
                    <div>
                      <span className="font-extrabold text-[var(--brand-primary)] dark:text-white block">
                        {isRtl ? 'إظهار التذييل المخصّص (Footer)' : 'Show Custom Print Footer'}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isRtl ? 'نص توثيقي أسفل كل صفحة مطبوعة' : 'Document note at the bottom of printed pages'}
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={branding.showCustomFooter}
                      onChange={(e) => updateBranding({ showCustomFooter: e.target.checked })}
                      className="accent-[var(--brand-primary)] dark:accent-[#C6A253] w-4 h-4 rounded shrink-0"
                    />
                  </label>

                  {branding.showCustomFooter && (
                    <div className="space-y-2.5">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                          {isRtl ? 'نص التذييل المخصّص' : 'Custom Footer Text'}
                        </label>
                        <textarea
                          rows={2}
                          value={branding.footerText}
                          onChange={(e) => updateBranding({ footerText: e.target.value })}
                          placeholder={
                            isRtl
                              ? 'مثال: وثيقة تحضير رسمية · تُحفظ في ملف الإشراف التربوي'
                              : 'e.g. Official Lesson Plan · School Academic Office'
                          }
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-[var(--brand-primary)] dark:text-slate-100 resize-none"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <span className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          {isRtl ? 'عبارات تذييل جاهزة (اختر للتعبئة السريعة):' : 'Quick Footer Presets:'}
                        </span>
                        <div className="flex flex-col gap-1.5">
                          {footerPresets.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => updateBranding({ footerText: preset })}
                              className="w-full text-start px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-[#C6A253] text-[11px] text-slate-600 dark:text-slate-300 transition-colors"
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Footer Alignment */}
                  <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      {isRtl ? 'محاذاة التذييل' : 'Footer Alignment'}
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { id: 'split', labelAr: 'موزّع على الطرفين', labelEn: 'Split Ends', icon: AlignJustify },
                          { id: 'center', labelAr: 'متوسّط في المنتصف', labelEn: 'Centered', icon: AlignCenter },
                        ] as Array<{ id: PrintFooterAlignment; labelAr: string; labelEn: string; icon: typeof AlignJustify }>
                      ).map((align) => {
                        const Icon = align.icon;
                        const isSelected = (branding.footerAlignment || 'split') === align.id;
                        return (
                          <button
                            key={align.id}
                            type="button"
                            onClick={() => updateBranding({ footerAlignment: align.id })}
                            className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl border text-[11px] font-bold transition-colors ${
                              isSelected
                                ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[#C6A253]'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5 shrink-0" />
                            <span>{isRtl ? align.labelAr : align.labelEn}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Footer Metadata Toggles */}
                  <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <p className="font-extrabold text-[var(--brand-primary)] dark:text-slate-100">
                      {isRtl ? 'عناصر إضافية في التذييل' : 'Additional Footer Metadata'}
                    </p>

                    <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 cursor-pointer select-none">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {isRtl ? 'إظهار ترقيم الصفحات' : 'Show Page Numbers'}
                      </span>
                      <input
                        type="checkbox"
                        checked={branding.showPageNumbers}
                        onChange={(e) => updateBranding({ showPageNumbers: e.target.checked })}
                        className="accent-[var(--brand-primary)] dark:accent-[#C6A253] w-4 h-4 rounded"
                      />
                    </label>

                    <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 cursor-pointer select-none">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {isRtl ? 'إظهار اسم المعلم في التذييل' : 'Include Teacher Name in Footer'}
                      </span>
                      <input
                        type="checkbox"
                        checked={branding.showTeacherInFooter === true}
                        onChange={(e) => updateBranding({ showTeacherInFooter: e.target.checked })}
                        className="accent-[var(--brand-primary)] dark:accent-[#C6A253] w-4 h-4 rounded"
                      />
                    </label>

                    <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 cursor-pointer select-none">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {isRtl ? 'إظهار تاريخ الطباعة في التذييل' : 'Include Print Date Timestamp'}
                      </span>
                      <input
                        type="checkbox"
                        checked={branding.showPrintDateInFooter === true}
                        onChange={(e) => updateBranding({ showPrintDateInFooter: e.target.checked })}
                        className="accent-[var(--brand-primary)] dark:accent-[#C6A253] w-4 h-4 rounded"
                      />
                    </label>

                    <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 cursor-pointer select-none">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {isRtl ? 'خانات التوقيع والاعتماد المدرسي' : 'Official Approval Signature Block'}
                      </span>
                      <input
                        type="checkbox"
                        checked={options.includeSignatureFooter}
                        onChange={(e) =>
                          setOptions((prev) => ({ ...prev, includeSignatureFooter: e.target.checked }))
                        }
                        className="accent-[var(--brand-primary)] dark:accent-[#C6A253] w-4 h-4 rounded"
                      />
                    </label>
                  </div>
                </>
              )}

              {activeSettingsTab === 'layout' && (
                <>
                  {/* Page Margin Preset */}
                  <div className="space-y-1.5">
                    <label className="block font-extrabold text-[var(--brand-primary)] dark:text-slate-100">
                      {isRtl ? 'هوامش صفحة الطباعة A4' : 'A4 Print Page Margins'}
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'compact', labelAr: 'مضغوط 7mm', labelEn: 'Compact' },
                          { id: 'standard', labelAr: 'قياسي 10mm', labelEn: 'Standard' },
                          { id: 'wide', labelAr: 'واسع 14mm', labelEn: 'Wide' },
                        ] as Array<{ id: PrintPageMarginPreset; labelAr: string; labelEn: string }>
                      ).map((m) => {
                        const active = (branding.marginPreset || 'standard') === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => updateBranding({ marginPreset: m.id })}
                            className={`py-2 px-2 rounded-xl border text-[11px] font-bold transition-colors ${
                              active
                                ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[#C6A253]'
                            }`}
                          >
                            {isRtl ? m.labelAr : m.labelEn}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Teacher Name Override */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      {isRtl ? 'اسم المعلّم/ـة على الورقة' : 'Teacher Name on Document'}
                    </label>
                    <input
                      type="text"
                      value={options.teacherName || ''}
                      onChange={(e) => setOptions((prev) => ({ ...prev, teacherName: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-[var(--brand-primary)] dark:text-slate-100"
                    />
                  </div>

                  {/* Included Sections */}
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                    <p className="font-extrabold text-[var(--brand-primary)] dark:text-slate-100">
                      {isRtl ? 'الأقسام المضمّنة في النسخة المطبوعة' : 'Included Print Sections'}
                    </p>

                    <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={options.includeWarmup}
                        onChange={(e) => setOptions((prev) => ({ ...prev, includeWarmup: e.target.checked }))}
                        className="accent-[var(--brand-primary)] dark:accent-[#C6A253]"
                      />
                      <span>{isRtl ? 'التهيئة والتمهيد والمعرفة السابقة' : 'Warm-Up & Prior Knowledge'}</span>
                    </label>

                    {docMode === 'summary' ? (
                      <>
                        <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700 dark:text-slate-200">
                          <input
                            type="checkbox"
                            checked={includeConcepts}
                            onChange={(e) => setIncludeConcepts(e.target.checked)}
                            className="accent-[var(--brand-primary)] dark:accent-[#C6A253]"
                          />
                          <span>{isRtl ? 'المفاهيم والمصطلحات الأساسية' : 'Key Concepts'}</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700 dark:text-slate-200">
                          <input
                            type="checkbox"
                            checked={includeStages}
                            onChange={(e) => setIncludeStages(e.target.checked)}
                            className="accent-[var(--brand-primary)] dark:accent-[#C6A253]"
                          />
                          <span>{isRtl ? 'مراحل تنفيذ الدرس والزمن' : 'Content Stages & Timeline'}</span>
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
                          className="accent-[var(--brand-primary)] dark:accent-[#C6A253]"
                        />
                        <span>{isRtl ? 'الإستراتيجيات والتمايز والإغلاق' : 'Strategies, Differentiation & Closure'}</span>
                      </label>
                    )}

                    <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={options.includeHomeworkAndNotes}
                        onChange={(e) =>
                          setOptions((prev) => ({ ...prev, includeHomeworkAndNotes: e.target.checked }))
                        }
                        className="accent-[var(--brand-primary)] dark:accent-[#C6A253]"
                      />
                      <span>{isRtl ? 'الأنشطة البيتية وملاحظات المعلم' : 'Homework & Teacher Notes'}</span>
                    </label>
                  </div>

                  {/* Watermark Controls */}
                  <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                    <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
                      <span className="inline-flex items-center gap-1.5 font-extrabold text-[var(--brand-primary)] dark:text-slate-100">
                        <Stamp className="w-3.5 h-3.5 text-[var(--brand-accent-strong)] dark:text-[#E5C97B]" />
                        <span>{isRtl ? 'علامة مائية على الصفحات' : 'Page Watermark'}</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={watermark.enabled}
                        onChange={(e) => updateWatermark({ enabled: e.target.checked })}
                        className="accent-[var(--brand-primary)] dark:accent-[#C6A253] w-4 h-4 rounded"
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
                            ] as Array<{ id: PdfWatermarkSource; labelAr: string; labelEn: string }>
                          ).map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => updateWatermark({ source: item.id, customText: '' })}
                              className={`py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                                watermark.source === item.id && !(watermark.customText || '').trim()
                                  ? 'bg-[var(--brand-primary)] text-white'
                                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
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
                            ] as Array<{ id: PdfWatermarkStrength; labelAr: string; labelEn: string }>
                          ).map((s) => (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => updateWatermark({ strength: s.id })}
                              className={`py-1 rounded-lg text-[11px] font-bold transition-colors ${
                                (watermark.strength || 'subtle') === s.id
                                  ? 'bg-slate-200 dark:bg-slate-700 text-[var(--brand-primary)] dark:text-white'
                                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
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
                          className="w-full px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-[var(--brand-primary)] dark:text-slate-100"
                        />
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* Reset Branding & Header/Footer Defaults */}
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() =>
                    updateBranding({
                      ...DEFAULT_LESSON_PRINT_BRANDING,
                      schoolName,
                    })
                  }
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'إعادة تعيين خيارات الطباعة للافتراضي' : 'Reset Header, Footer & Layout'}</span>
                </button>
              </div>
            </div>
          </aside>
        )}

        {/* Live Print-Optimized A4 Paper Stage */}
        <div className="flex-1 overflow-auto bg-slate-200/75 dark:bg-[#080E1A] p-4 sm:p-6 lg:p-8 flex justify-center items-start">
          <div
            className={`bg-white shadow-2xl shadow-slate-900/15 dark:shadow-black/50 border border-slate-300/90 dark:border-slate-700 rounded-md overflow-hidden transition-all duration-200 w-full ${
              docMode === 'official' && options.orientation === 'landscape'
                ? 'max-w-[1060px]'
                : 'max-w-[790px]'
            } min-h-[720px] flex flex-col origin-top`}
            style={
              previewZoom !== 100
                ? { transform: `scale(${previewZoom / 100})`, marginBottom: `${Math.max(0, (previewZoom - 100) * 6)}px` }
                : undefined
            }
          >
            <iframe
              title={isRtl ? 'معاينة عرض الطباعة المخصّص لخطة الدرس' : 'Print-Optimized Lesson Plan Preview'}
              srcDoc={previewHtml}
              sandbox=""
              className="w-full flex-1 border-0 bg-white"
              style={{ minHeight: '760px' }}
            />
          </div>
        </div>
      </div>
    </section>
  );
};
