import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Printer,
  Stamp,
  X,
} from 'lucide-react';
import type { AppLanguage, LessonFolder, LessonProject } from '../types/lesson';
import {
  DOCUMENT_EXPORT_TEMPLATES,
  loadSavedDocumentExportTemplate,
  saveDocumentExportTemplate,
  type DocumentExportTemplateId,
} from '../services/documentExportTemplates';
import {
  buildLessonSummariesReportHtml,
  downloadLessonSummariesPdfReport,
  printLessonSummariesReport,
  type LessonSummariesPdfExportResult,
} from '../services/lessonSummariesReportExporter';
import {
  loadSavedPdfWatermarkConfig,
  savePdfWatermarkConfig,
  type PdfWatermarkConfig,
} from '../services/pdfWatermarkService';

interface LessonSummariesPdfModalProps {
  open: boolean;
  allProjects: LessonProject[];
  filteredProjects: LessonProject[];
  folders: LessonFolder[];
  activeFilterLabel?: string;
  lang: AppLanguage;
  teacherName?: string;
  schoolName?: string;
  schoolLogoUrl?: string;
  onExportSuccess?: (result: LessonSummariesPdfExportResult) => void;
  onClose: () => void;
}

export const LessonSummariesPdfModal: React.FC<LessonSummariesPdfModalProps> = ({
  open,
  allProjects,
  filteredProjects,
  folders,
  activeFilterLabel,
  lang,
  teacherName = '',
  schoolName = '',
  schoolLogoUrl = '',
  onExportSuccess,
  onClose,
}) => {
  const isRtl = lang === 'ar';
  const hasNarrowedFilter =
    filteredProjects.length > 0 && filteredProjects.length < allProjects.length;

  const [scope, setScope] = useState<'all' | 'filtered'>(hasNarrowedFilter ? 'filtered' : 'all');
  const [templateId, setTemplateId] = useState<DocumentExportTemplateId>(() =>
    loadSavedDocumentExportTemplate()
  );
  const [includeOverviewTable, setIncludeOverviewTable] = useState(true);
  const [includeReadiness, setIncludeReadiness] = useState(true);
  const [watermark, setWatermark] = useState<PdfWatermarkConfig>(() =>
    loadSavedPdfWatermarkConfig()
  );
  const [busyAction, setBusyAction] = useState<'pdf' | 'print' | null>(null);
  const [doneNotice, setDoneNotice] = useState('');
  const [localToast, setLocalToast] = useState<LessonSummariesPdfExportResult | null>(null);

  useEffect(() => {
    if (!open) return;
    setScope(hasNarrowedFilter ? 'filtered' : 'all');
    setTemplateId(loadSavedDocumentExportTemplate());
    setWatermark(loadSavedPdfWatermarkConfig());
    setDoneNotice('');
    setLocalToast(null);
  }, [open, hasNarrowedFilter]);

  useEffect(() => {
    if (!localToast) return;
    const timer = window.setTimeout(() => setLocalToast(null), 6500);
    return () => window.clearTimeout(timer);
  }, [localToast]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busyAction) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busyAction, onClose]);

  const targetProjects = useMemo(
    () => (scope === 'filtered' && hasNarrowedFilter ? filteredProjects : allProjects),
    [scope, hasNarrowedFilter, filteredProjects, allProjects]
  );

  const scopeLabel = useMemo(() => {
    if (scope === 'filtered' && hasNarrowedFilter) {
      return (
        activeFilterLabel ||
        (isRtl
          ? `الدروس المعروضة حاليًا (${filteredProjects.length})`
          : `Filtered Lessons (${filteredProjects.length})`)
      );
    }
    return isRtl
      ? `جميع دروس المعلّم (${allProjects.length})`
      : `All Teacher Lessons (${allProjects.length})`;
  }, [scope, hasNarrowedFilter, activeFilterLabel, filteredProjects.length, allProjects.length, isRtl]);

  const reportOptions = useMemo(
    () => ({
      projects: targetProjects,
      folders,
      lang,
      teacherName,
      schoolName,
      schoolLogoUrl,
      scopeLabel,
      templateId,
      includeOverviewTable,
      includeReadiness,
      watermark,
    }),
    [
      targetProjects,
      folders,
      lang,
      teacherName,
      schoolName,
      schoolLogoUrl,
      scopeLabel,
      templateId,
      includeOverviewTable,
      includeReadiness,
      watermark,
    ]
  );

  const previewHtml = useMemo(() => {
    if (!open || targetProjects.length === 0) return '';
    return buildLessonSummariesReportHtml(reportOptions);
  }, [open, targetProjects.length, reportOptions]);

  if (!open) return null;

  const handleTemplateSelect = (id: DocumentExportTemplateId) => {
    setTemplateId(id);
    saveDocumentExportTemplate(id);
  };

  const toggleWatermark = (enabled: boolean) => {
    const next = { ...watermark, enabled };
    setWatermark(next);
    savePdfWatermarkConfig(next);
  };

  const handleDownloadPdf = async () => {
    if (targetProjects.length === 0 || busyAction) return;
    setBusyAction('pdf');
    setDoneNotice('');
    try {
      const result = await downloadLessonSummariesPdfReport(reportOptions);
      if (result) {
        setDoneNotice(
          isRtl
            ? `تم تنزيل تقرير ملخصات ${result.lessonsCount} درسًا (${result.pageCount} صفحات) بصيغة PDF بنجاح.`
            : `Downloaded PDF report for ${result.lessonsCount} lessons (${result.pageCount} pages).`
        );
        if (onExportSuccess) {
          onExportSuccess(result);
        } else {
          setLocalToast(result);
        }
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handlePrint = () => {
    if (targetProjects.length === 0 || busyAction) return;
    setBusyAction('print');
    try {
      printLessonSummariesReport(reportOptions);
    } finally {
      window.setTimeout(() => setBusyAction(null), 500);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0B1F3A]/65 dark:bg-slate-950/80 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4 no-print"
      onClick={() => {
        if (!busyAction) onClose();
      }}
    >
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        role="dialog"
        aria-modal="true"
        aria-labelledby="summaries-pdf-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-6xl h-[90vh] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Modal Header */}
        <div className="bg-[#0B1F3A] text-white px-5 py-3.5 border-b-2 border-[#C6A253] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4 text-[#E5C97B]" />
            </div>
            <div className="min-w-0">
              <h2 id="summaries-pdf-title" className="text-sm sm:text-base font-extrabold truncate">
                {isRtl
                  ? 'تقرير ملخصات الدروس الشامل (PDF)'
                  : 'Combined Lesson Summaries Report (PDF)'}
              </h2>
              <p className="text-[11px] text-slate-300 mt-0.5 truncate font-mono-num tabular-nums">
                {scopeLabel}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={targetProjects.length === 0 || busyAction !== null}
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/10 border border-white/20 text-white text-xs font-bold hover:bg-white/20 disabled:opacity-50 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5 text-[#E5C97B]" />
              <span>{isRtl ? 'طباعة' : 'Print'}</span>
            </button>

            <button
              type="button"
              disabled={targetProjects.length === 0 || busyAction !== null}
              onClick={() => void handleDownloadPdf()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#C6A253] text-[#0B1F3A] text-xs font-extrabold hover:bg-[#D8BA75] disabled:opacity-50 whitespace-nowrap"
            >
              {busyAction === 'pdf' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>
                {busyAction === 'pdf'
                  ? isRtl
                    ? 'جارٍ تجهيز PDF...'
                    : 'Building PDF...'
                  : isRtl
                  ? 'تنزيل التقرير PDF'
                  : 'Download PDF Report'}
              </span>
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={onClose}
              aria-label={isRtl ? 'إغلاق' : 'Close'}
              className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white disabled:opacity-50"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Two-Pane Body */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0 overflow-hidden">
          {/* Controls Column */}
          <div className="lg:col-span-4 border-e border-slate-200 dark:border-slate-800 bg-[#FAFBFD] dark:bg-slate-900 p-4 sm:p-5 overflow-y-auto space-y-5 text-xs">
            {doneNotice && (
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 flex items-center gap-2 font-semibold">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{doneNotice}</span>
              </div>
            )}

            {/* Scope Selector */}
            <div className="space-y-2">
              <p className="font-extrabold text-[#0B1F3A] dark:text-slate-100">
                {isRtl ? 'نطاق الدروس المشمولة' : 'Lessons Included'}
              </p>
              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => setScope('all')}
                  className={`text-start px-3.5 py-2.5 rounded-lg border transition-colors ${
                    scope === 'all'
                      ? 'border-[#0B1F3A] dark:border-[#C6A253] bg-white dark:bg-slate-800 text-[#0B1F3A] dark:text-white font-bold'
                      : 'border-slate-200 dark:border-slate-700 bg-white/70 dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span>{isRtl ? 'جميع دروس المعلّم' : 'All Teacher Lessons'}</span>
                    <span className="font-mono-num tabular-nums text-[11px] font-extrabold text-[#A58032] dark:text-[#D8BA75]">
                      {allProjects.length}
                    </span>
                  </div>
                </button>

                {hasNarrowedFilter && (
                  <button
                    type="button"
                    onClick={() => setScope('filtered')}
                    className={`text-start px-3.5 py-2.5 rounded-lg border transition-colors ${
                      scope === 'filtered'
                        ? 'border-[#0B1F3A] dark:border-[#C6A253] bg-white dark:bg-slate-800 text-[#0B1F3A] dark:text-white font-bold'
                        : 'border-slate-200 dark:border-slate-700 bg-white/70 dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate">
                        {activeFilterLabel ||
                          (isRtl ? 'الدروس المصفّاة حاليًا' : 'Currently Filtered Lessons')}
                      </span>
                      <span className="font-mono-num tabular-nums text-[11px] font-extrabold text-[#A58032] dark:text-[#D8BA75]">
                        {filteredProjects.length}
                      </span>
                    </div>
                  </button>
                )}
              </div>
            </div>

            {/* Template Style */}
            <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <p className="font-extrabold text-[#0B1F3A] dark:text-slate-100">
                {isRtl ? 'قالب التقرير الاحترافي' : 'Report Visual Template'}
              </p>
              <div className="grid grid-cols-1 gap-2">
                {DOCUMENT_EXPORT_TEMPLATES.map((tpl) => {
                  const active = templateId === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => handleTemplateSelect(tpl.id)}
                      className={`text-start px-3 py-2.5 rounded-lg border transition-colors flex items-center justify-between gap-2 ${
                        active
                          ? 'border-[#0B1F3A] dark:border-[#C6A253] bg-white dark:bg-slate-800 text-[#0B1F3A] dark:text-white font-bold'
                          : 'border-slate-200 dark:border-slate-700 bg-white/60 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-slate-300'
                      }`}
                    >
                      <span className="truncate">{isRtl ? tpl.nameAr : tpl.nameEn}</span>
                      <span className="flex items-center gap-1 shrink-0" aria-hidden="true">
                        {tpl.previewSwatches.map((hex, i) => (
                          <span
                            key={i}
                            className="w-3 h-3 rounded-sm border border-black/10"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Content Options */}
            <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              <p className="font-extrabold text-[#0B1F3A] dark:text-slate-100">
                {isRtl ? 'عناصر التقرير' : 'Report Sections'}
              </p>

              <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200 font-medium">
                <input
                  type="checkbox"
                  checked={includeOverviewTable}
                  onChange={(e) => setIncludeOverviewTable(e.target.checked)}
                  className="accent-[#0B1F3A] dark:accent-[#C6A253]"
                />
                <span>
                  {isRtl
                    ? 'تضمين جدول فهرس الدروس في بداية التقرير'
                    : 'Include Overview Index Table at top'}
                </span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200 font-medium">
                <input
                  type="checkbox"
                  checked={includeReadiness}
                  onChange={(e) => setIncludeReadiness(e.target.checked)}
                  className="accent-[#0B1F3A] dark:accent-[#C6A253]"
                />
                <span>
                  {isRtl
                    ? 'عرض مؤشر الجاهزية وعدد الشرائح والأسئلة لكل درس'
                    : 'Show readiness & slides/questions count per lesson'}
                </span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200 font-medium">
                <input
                  type="checkbox"
                  checked={watermark.enabled}
                  onChange={(e) => toggleWatermark(e.target.checked)}
                  className="accent-[#0B1F3A] dark:accent-[#C6A253]"
                />
                <Stamp className="w-3.5 h-3.5 text-[#A58032] shrink-0" />
                <span>
                  {isRtl ? 'إضافة علامة مائية باسم المدرسة/المعلّم' : 'Include school/teacher watermark'}
                </span>
              </label>
            </div>
          </div>

          {/* Live A4 Preview Pane */}
          <div className="lg:col-span-8 bg-slate-200/80 dark:bg-slate-950 p-3 sm:p-5 overflow-auto flex justify-center">
            {targetProjects.length === 0 ? (
              <div className="my-auto text-center text-xs text-slate-500 dark:text-slate-400">
                {isRtl ? 'لا توجد دروس متاحة للتصدير.' : 'No lessons available to export.'}
              </div>
            ) : (
              <div className="w-full max-w-[800px] bg-white border border-slate-300 dark:border-slate-700 rounded-lg shadow-lg overflow-hidden flex flex-col min-h-[600px]">
                <iframe
                  title={isRtl ? 'معاينة تقرير ملخصات الدروس' : 'Lesson Summaries PDF Preview'}
                  srcDoc={previewHtml}
                  sandbox=""
                  className="w-full flex-1 border-0 bg-white"
                  style={{ minHeight: '620px' }}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {localToast && (
        <div
          dir={isRtl ? 'rtl' : 'ltr'}
          role="status"
          aria-live="polite"
          onClick={(e) => e.stopPropagation()}
          className="fixed bottom-5 inset-x-4 sm:inset-x-auto sm:end-5 z-[70] max-w-md w-full bg-[#14532D] text-white border border-[#C6A253]/70 rounded-xl shadow-2xl px-4 py-3.5 flex items-start justify-between gap-3 no-print"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-[#E5C97B] shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs font-extrabold text-white leading-snug">
                {isRtl
                  ? 'تم تصدير تقرير ملخصات الدروس إلى PDF بنجاح'
                  : 'Lesson Summaries Exported to PDF'}
              </p>
              <p className="text-[11px] text-emerald-100 leading-relaxed">
                {isRtl
                  ? `شمل التقرير ${localToast.lessonsCount} درسًا (${localToast.pageCount} صفحات) — حُفظ باسم ${localToast.filename} في مجلد التنزيلات.`
                  : `Included ${localToast.lessonsCount} lessons (${localToast.pageCount} pages) — saved as ${localToast.filename} in your Downloads folder.`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLocalToast(null)}
            aria-label={isRtl ? 'إغلاق الإشعار' : 'Dismiss notification'}
            className="p-1 rounded-md text-emerald-100 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
