import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calculator,
  Download,
  FileText,
  ImagePlus,
  Loader2,
  Printer,
  RotateCcw,
  Stamp,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AppLanguage,
  ElectronicCompetition,
  LessonProject,
} from '../types/lesson';
import {
  autoDistributeBareme,
  buildDefaultOfficialPdfOptions,
  buildOfficialCompetitionPrintHtml,
  CompetitionPdfVariant,
  computeTotalBaremeMarks,
  defaultSubBreakdownForQuestion,
  downloadOfficialCompetitionPdf,
  OFFICIAL_ASSOCIATION_LOGO_PATH,
  OfficialCompetitionPdfOptions,
  printOfficialCompetitionPdf,
} from '../services/competitionPdfExporter';
import { getQuestionTypeLabel } from '../services/competitionService';
import {
  loadSavedPdfWatermarkConfig,
  resolvePdfWatermarkText,
  savePdfWatermarkConfig,
  type PdfWatermarkConfig,
  type PdfWatermarkSource,
  type PdfWatermarkStrength,
} from '../services/pdfWatermarkService';

interface CompetitionPdfModalProps {
  open: boolean;
  project: LessonProject;
  competition: ElectronicCompetition;
  lang: AppLanguage;
  teacherName?: string;
  schoolName?: string;
  schoolLogoUrl?: string;
  onClose: () => void;
  onNotify?: (msg: string) => void;
}

export const CompetitionPdfModal: React.FC<CompetitionPdfModalProps> = ({
  open,
  project,
  competition,
  lang,
  teacherName = '',
  schoolName = '',
  schoolLogoUrl = '',
  onClose,
  onNotify,
}) => {
  const isRtl = lang === 'ar';
  const [watermark, setWatermark] = useState<PdfWatermarkConfig>(() =>
    loadSavedPdfWatermarkConfig()
  );
  const [options, setOptions] = useState<OfficialCompetitionPdfOptions>(() => ({
    ...buildDefaultOfficialPdfOptions(project, competition, lang, schoolName),
    teacherName,
    secondarySchoolLogoUrl: schoolLogoUrl || '',
  }));
  const [activeSidebarTab, setActiveSidebarTab] = useState<'header' | 'bareme'>('header');
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [printingPdf, setPrintingPdf] = useState(false);
  const secondaryLogoInputRef = useRef<HTMLInputElement | null>(null);
  const primaryLogoInputRef = useRef<HTMLInputElement | null>(null);

  const updateWatermark = (patch: Partial<PdfWatermarkConfig>) => {
    setWatermark((prev) => {
      const next: PdfWatermarkConfig = { ...prev, ...patch };
      savePdfWatermarkConfig(next);
      return next;
    });
  };

  // Sync defaults when opening with a new competition or question list
  useEffect(() => {
    if (!open) return;
    setWatermark(loadSavedPdfWatermarkConfig());
    setOptions((prev) => {
      const defaults = buildDefaultOfficialPdfOptions(project, competition, lang, schoolName);
      // Preserve custom uploaded logos or edited school name across re-opens if same project
      const sameProject = prev.topicTitle === defaults.topicTitle;
      const mergedBareme = { ...defaults.baremeMap };
      if (sameProject) {
        (competition.questions || []).forEach((q) => {
          if (prev.baremeMap[q.id]) {
            mergedBareme[q.id] = prev.baremeMap[q.id];
          }
        });
      }
      return {
        ...defaults,
        teacherName: teacherName || prev.teacherName || '',
        associationName: prev.associationName || defaults.associationName,
        departmentName: prev.departmentName || defaults.departmentName,
        schoolName: prev.schoolName || defaults.schoolName,
        associationLogoUrl: prev.associationLogoUrl || defaults.associationLogoUrl,
        secondarySchoolLogoUrl: prev.secondarySchoolLogoUrl || schoolLogoUrl || '',
        baremeMap: mergedBareme,
      };
    });
  }, [open, project, competition, lang, teacherName, schoolName, schoolLogoUrl]);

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

  const effectiveOptions = useMemo<OfficialCompetitionPdfOptions>(
    () => ({
      ...options,
      teacherName: options.teacherName || teacherName,
      watermark,
    }),
    [options, teacherName, watermark]
  );

  const resolvedWatermarkText = useMemo(
    () =>
      resolvePdfWatermarkText(watermark, {
        schoolName: options.schoolName || options.associationName,
        teacherName: options.teacherName || teacherName,
        lang,
      }),
    [watermark, options.schoolName, options.associationName, options.teacherName, teacherName, lang]
  );

  const totalMarks = useMemo(
    () => computeTotalBaremeMarks(competition.questions || [], options.baremeMap),
    [competition.questions, options.baremeMap]
  );

  const previewHtml = useMemo(() => {
    if (!open) return '';
    return buildOfficialCompetitionPrintHtml(competition, lang, effectiveOptions);
  }, [open, competition, lang, effectiveOptions]);

  if (!open) return null;

  const handleAutoDistribute = (targetTotal: number) => {
    const nextBareme = autoDistributeBareme(
      competition.questions || [],
      targetTotal,
      isRtl
    );
    setOptions((prev) => ({
      ...prev,
      totalMarksTarget: targetTotal,
      baremeMap: nextBareme,
    }));
  };

  const handleLogoFileChange = (
    e: React.ChangeEvent<HTMLInputElement>,
    slot: 'primary' | 'secondary'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl) return;
      setOptions((prev) =>
        slot === 'primary'
          ? { ...prev, associationLogoUrl: dataUrl, showAssociationLogo: true }
          : { ...prev, secondarySchoolLogoUrl: dataUrl }
      );
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true);
    try {
      await downloadOfficialCompetitionPdf(competition, lang, effectiveOptions);
      onNotify?.(
        isRtl
          ? 'تم تصدير وتنزيل المسابقة الرسمية مع باريم العلامة بصيغة PDF بنجاح.'
          : 'Downloaded official competition PDF with Barème.'
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذر إنشاء ملف PDF؛ يمكنك استخدام زر «طباعة فورية» لحفظه كملف PDF.'
          : 'PDF generation failed; use Direct Print to save as PDF.'
      );
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handlePrint = async () => {
    setPrintingPdf(true);
    try {
      await printOfficialCompetitionPdf(competition, lang, effectiveOptions);
    } finally {
      setPrintingPdf(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0B1F3A]/65 dark:bg-slate-950/80 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4 no-print"
      onClick={() => {
        if (!downloadingPdf) onClose();
      }}
    >
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        role="dialog"
        aria-modal="true"
        aria-labelledby="competition-pdf-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-7xl h-[93vh] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Top Modal Header */}
        <div className="bg-[#14532D] text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0 border-b-2 border-[#C6A253]">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={options.associationLogoUrl || OFFICIAL_ASSOCIATION_LOGO_PATH}
              alt={options.associationName}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-lg bg-white p-0.5 object-contain shrink-0"
            />
            <div className="min-w-0">
              <h2
                id="competition-pdf-modal-title"
                className="text-sm sm:text-base font-extrabold truncate"
              >
                {isRtl
                  ? 'تصدير المسابقة الرسمية وباريم العلامة (PDF)'
                  : 'Export Official Competition & Barème (PDF)'}
              </h2>
              <p className="text-[11px] text-emerald-100 mt-0.5 truncate">
                {options.associationName} · {options.departmentName} ·{' '}
                <span className="font-mono-num">
                  {totalMarks} {isRtl ? 'علامة' : 'marks'}
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={printingPdf || downloadingPdf}
              onClick={() => void handlePrint()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/15 border border-white/25 text-white text-xs font-bold hover:bg-white/25 disabled:opacity-50 whitespace-nowrap"
            >
              {printingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Printer className="w-3.5 h-3.5 text-[#E5C97B]" />
              )}
              <span>{isRtl ? 'طباعة فورية' : 'Print'}</span>
            </button>

            <button
              type="button"
              disabled={downloadingPdf}
              onClick={() => void handleDownloadPdf()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#C6A253] text-[#0B1F3A] text-xs font-extrabold hover:bg-[#D8BA75] disabled:opacity-60 whitespace-nowrap"
            >
              {downloadingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>
                {downloadingPdf
                  ? isRtl
                    ? 'جارٍ إنشاء PDF...'
                    : 'Building PDF...'
                  : isRtl
                  ? 'تنزيل ملف PDF'
                  : 'Download PDF'}
              </span>
            </button>

            <button
              type="button"
              disabled={downloadingPdf}
              onClick={onClose}
              className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white"
              aria-label={isRtl ? 'إغلاق' : 'Close'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main Split Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Configuration & Barème Sidebar */}
          <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-e border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-900 flex flex-col min-h-0">
            {/* Version Selector */}
            <div className="p-4 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700 space-y-3">
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {(
                  [
                    { id: 'both', labelAr: 'النسختان معًا', labelEn: 'Both Copies' },
                    { id: 'student', labelAr: 'نسخة الطالب', labelEn: 'Student' },
                    { id: 'answer_key', labelAr: 'التصحيح والباريم', labelEn: 'Answer Key' },
                  ] as { id: CompetitionPdfVariant; labelAr: string; labelEn: string }[]
                ).map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setOptions((prev) => ({ ...prev, variant: v.id }))}
                    className={`px-2 py-1.5 rounded-md text-[11px] font-bold whitespace-nowrap transition-colors ${
                      options.variant === v.id
                        ? 'bg-[#14532D] text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-[#14532D] dark:hover:text-emerald-300'
                    }`}
                  >
                    {isRtl ? v.labelAr : v.labelEn}
                  </button>
                ))}
              </div>

              {/* Sidebar Sub-Tabs: Official Header vs Barème Editor */}
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setActiveSidebarTab('header')}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold border transition-colors whitespace-nowrap ${
                    activeSidebarTab === 'header'
                      ? 'border-[#14532D] dark:border-emerald-500 bg-[#EDF7F0] dark:bg-emerald-950/50 text-[#14532D] dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-[#14532D] dark:hover:text-emerald-300'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'الترويسة والشعار' : 'Header & Logo'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSidebarTab('bareme')}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold border transition-colors whitespace-nowrap ${
                    activeSidebarTab === 'bareme'
                      ? 'border-[#14532D] dark:border-emerald-500 bg-[#EDF7F0] dark:bg-emerald-950/50 text-[#14532D] dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-[#14532D] dark:hover:text-emerald-300'
                  }`}
                >
                  <Calculator className="w-3.5 h-3.5" />
                  <span>
                    {isRtl ? `باريم العلامة (${totalMarks})` : `Barème (${totalMarks})`}
                  </span>
                </button>
              </div>
            </div>

            {/* Scrollable Panel Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {activeSidebarTab === 'header' ? (
                <>
                  {/* Logos Card */}
                  <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 space-y-3">
                    <p className="text-xs font-extrabold text-[#14532D] dark:text-emerald-400">
                      {isRtl ? 'شعار الجهة والشعار المدرسي' : 'Official Logos'}
                    </p>

                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={options.associationLogoUrl || OFFICIAL_ASSOCIATION_LOGO_PATH}
                          alt={options.associationName}
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-lg border border-slate-200 dark:border-slate-600 bg-white p-1 object-contain shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100 truncate">
                            {isRtl ? 'شعار جمعية التعليم الديني' : 'Association Logo'}
                          </p>
                          <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={options.showAssociationLogo}
                              onChange={(e) =>
                                setOptions((prev) => ({
                                  ...prev,
                                  showAssociationLogo: e.target.checked,
                                }))
                              }
                              className="accent-[#14532D] dark:accent-emerald-500"
                            />
                            <span>{isRtl ? 'إظهار في الترويسة' : 'Show in header'}</span>
                          </label>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => primaryLogoInputRef.current?.click()}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
                        >
                          {isRtl ? 'تغيير' : 'Replace'}
                        </button>
                        {options.associationLogoUrl !== OFFICIAL_ASSOCIATION_LOGO_PATH && (
                          <button
                            type="button"
                            onClick={() =>
                              setOptions((prev) => ({
                                ...prev,
                                associationLogoUrl: OFFICIAL_ASSOCIATION_LOGO_PATH,
                                showAssociationLogo: true,
                              }))
                            }
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-slate-500 dark:text-slate-300 hover:text-[#14532D] dark:hover:text-emerald-300"
                            title={isRtl ? 'استعادة الشعار المعتمد' : 'Restore default logo'}
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <input
                        ref={primaryLogoInputRef}
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleLogoFileChange(e, 'primary')}
                        className="hidden"
                      />
                    </div>

                    {/* Optional Secondary School Logo */}
                    <div className="pt-2.5 border-t border-slate-100 dark:border-slate-700 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {options.secondarySchoolLogoUrl ? (
                          <img
                            src={options.secondarySchoolLogoUrl}
                            alt="School logo"
                            className="w-9 h-9 rounded border border-slate-200 dark:border-slate-600 object-contain bg-white p-0.5 shrink-0"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded border border-dashed border-slate-300 dark:border-slate-600 flex items-center justify-center text-slate-400 shrink-0">
                            <ImagePlus className="w-4 h-4" />
                          </div>
                        )}
                        <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate">
                          {isRtl ? 'شعار المدرسة (الجهة اليسرى - اختياري)' : 'School Logo (optional)'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => secondaryLogoInputRef.current?.click()}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-600 text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
                        >
                          {options.secondarySchoolLogoUrl
                            ? isRtl
                              ? 'تغيير'
                              : 'Change'
                            : isRtl
                            ? 'رفع شعار'
                            : 'Upload'}
                        </button>
                        {options.secondarySchoolLogoUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setOptions((prev) => ({ ...prev, secondarySchoolLogoUrl: '' }))
                            }
                            className="p-1 rounded text-slate-400 hover:text-red-500"
                            title={isRtl ? 'إزالة' : 'Remove'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <input
                        ref={secondaryLogoInputRef}
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleLogoFileChange(e, 'secondary')}
                        className="hidden"
                      />
                    </div>
                  </div>

                  {/* PDF Watermark Card */}
                  <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 space-y-2.5">
                    <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100 select-none">
                      <input
                        type="checkbox"
                        checked={watermark.enabled}
                        onChange={(e) => updateWatermark({ enabled: e.target.checked })}
                        className="accent-[#14532D] dark:accent-[#C6A253] w-3.5 h-3.5 rounded"
                      />
                      <Stamp className="w-3.5 h-3.5 text-[#A58032] dark:text-[#E5C97B]" />
                      <span>{isRtl ? 'علامة مائية على صفحات PDF' : 'Stamp PDF Watermark'}</span>
                    </label>

                    {watermark.enabled && (
                      <div className="space-y-2 pt-1">
                        <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#F7F9FC] dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                          {(
                            [
                              { id: 'school', labelAr: 'المدرسة', labelEn: 'School' },
                              { id: 'teacher', labelAr: 'المعلم', labelEn: 'Teacher' },
                              { id: 'both', labelAr: 'الاثنان', labelEn: 'Both' },
                            ] as { id: PdfWatermarkSource; labelAr: string; labelEn: string }[]
                          ).map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => updateWatermark({ source: item.id, customText: '' })}
                              className={`px-2 py-1 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap ${
                                watermark.source === item.id && !(watermark.customText || '').trim()
                                  ? 'bg-[#14532D] text-white'
                                  : 'text-slate-600 dark:text-slate-300 hover:text-[#14532D] dark:hover:text-emerald-300'
                              }`}
                            >
                              {isRtl ? item.labelAr : item.labelEn}
                            </button>
                          ))}
                        </div>

                        <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#F7F9FC] dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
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
                            (isRtl ? 'نص مخصص للعلامة المائية...' : 'Custom watermark text...')
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs text-[#0B1F3A] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-[#C6A253]"
                        />
                      </div>
                    )}
                  </div>

                  {/* Institutional Header Fields */}
                  <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 space-y-3">
                    <p className="text-xs font-extrabold text-[#14532D] dark:text-emerald-400">
                      {isRtl ? 'بيانات الترويسة الرسمية' : 'Official Header Details'}
                    </p>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        {isRtl ? 'الجهة / المؤسسة' : 'Association / Organization'}
                      </label>
                      <input
                        type="text"
                        value={options.associationName}
                        onChange={(e) =>
                          setOptions((prev) => ({ ...prev, associationName: e.target.value }))
                        }
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-bold text-[#14532D] dark:text-emerald-300 focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        {isRtl ? 'الدائرة / الفرع' : 'Department / Directorate'}
                      </label>
                      <input
                        type="text"
                        value={options.departmentName}
                        onChange={(e) =>
                          setOptions((prev) => ({ ...prev, departmentName: e.target.value }))
                        }
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        {isRtl ? 'اسم المدرسة / الثانوية (اختياري)' : 'School Name (Optional)'}
                      </label>
                      <input
                        type="text"
                        value={options.schoolName}
                        onChange={(e) =>
                          setOptions((prev) => ({ ...prev, schoolName: e.target.value }))
                        }
                        placeholder={isRtl ? 'مثال: ثانوية المهدي (عج) - الحدث' : 'e.g. School Name'}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs text-[#0B1F3A] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        {isRtl ? 'عنوان المسابقة (نسخة الطالب)' : 'Exam Title (Student)'}
                      </label>
                      <input
                        type="text"
                        value={options.examTitleStudent}
                        onChange={(e) =>
                          setOptions((prev) => ({ ...prev, examTitleStudent: e.target.value }))
                        }
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        {isRtl ? 'عنوان نسخة التصحيح والباريم' : 'Answer Key & Barème Title'}
                      </label>
                      <input
                        type="text"
                        value={options.examTitleAnswerKey}
                        onChange={(e) =>
                          setOptions((prev) => ({ ...prev, examTitleAnswerKey: e.target.value }))
                        }
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        {isRtl ? 'الموضوع' : 'Lesson Topic'}
                      </label>
                      <input
                        type="text"
                        value={options.topicTitle}
                        onChange={(e) =>
                          setOptions((prev) => ({ ...prev, topicTitle: e.target.value }))
                        }
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-bold text-[#14532D] dark:text-emerald-300 focus:outline-none focus:border-[#14532D] dark:focus:border-emerald-500"
                      />
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                          {isRtl ? 'الصف' : 'Grade'}
                        </label>
                        <input
                          type="text"
                          value={options.gradeLabel}
                          onChange={(e) =>
                            setOptions((prev) => ({ ...prev, gradeLabel: e.target.value }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                          {isRtl ? 'التاريخ' : 'Date'}
                        </label>
                        <input
                          type="text"
                          value={options.examDate}
                          onChange={(e) =>
                            setOptions((prev) => ({ ...prev, examDate: e.target.value }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 font-mono-num"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                          {isRtl ? 'المدّة (د)' : 'Min'}
                        </label>
                        <input
                          type="number"
                          min={5}
                          max={180}
                          value={options.durationMinutes}
                          onChange={(e) =>
                            setOptions((prev) => ({
                              ...prev,
                              durationMinutes: Math.max(5, Number(e.target.value) || 20),
                            }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 font-mono-num"
                        />
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                /* Barème Editor Tab */
                <div className="space-y-3.5">
                  <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-extrabold text-[#14532D] dark:text-emerald-400">
                        {isRtl ? 'توزيع باريم العلامة الكلّية' : 'Auto-Scale Total Barème'}
                      </p>
                      <span className="text-xs font-extrabold font-mono-num text-[#A61C1C] dark:text-rose-400">
                        {isRtl ? `المجموع: ${totalMarks}` : `Total: ${totalMarks}`}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-1.5">
                      {[10, 20, 30, 40].map((target) => (
                        <button
                          key={target}
                          type="button"
                          onClick={() => handleAutoDistribute(target)}
                          className={`min-h-[40px] sm:min-h-0 py-1.5 rounded-lg text-xs font-extrabold font-mono-num border transition-colors ${
                            totalMarks === target
                              ? 'bg-[#14532D] text-white border-[#14532D]'
                              : 'bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-slate-200 border-slate-200 dark:border-slate-600 hover:border-[#14532D] dark:hover:border-emerald-500'
                          }`}
                        >
                          / {target}
                        </button>
                      ))}
                    </div>

                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={options.showBaremeSummaryTable}
                        onChange={(e) =>
                          setOptions((prev) => ({
                            ...prev,
                            showBaremeSummaryTable: e.target.checked,
                          }))
                        }
                        className="accent-[#14532D] dark:accent-emerald-500"
                      />
                      <span>
                        {isRtl
                          ? 'إدراج جدول ملخّص باريم العلامة وتوزيع بلوم'
                          : 'Include Barème & Bloom Summary Table'}
                      </span>
                    </label>
                  </div>

                  {/* Per-Question Mark & Sub-Breakdown Controls */}
                  <div className="space-y-2.5">
                    {(competition.questions || []).map((q, idx) => {
                      const entry = options.baremeMap[q.id] || {
                        questionId: q.id,
                        marks: 2,
                        subBreakdown: defaultSubBreakdownForQuestion(q, 2, isRtl),
                      };
                      return (
                        <div
                          key={q.id}
                          className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-3 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <p className="text-[11px] font-semibold text-[#14532D] dark:text-emerald-400">
                                {idx + 1}. {getQuestionTypeLabel(q.type, lang)}
                              </p>
                              <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100 line-clamp-2 mt-0.5">
                                {q.prompt}
                              </p>
                            </div>
                            <div className="w-20 shrink-0">
                              <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 text-center">
                                {isRtl ? 'العلامة' : 'Marks'}
                              </label>
                              <input
                                type="number"
                                min={0.5}
                                max={20}
                                step={0.5}
                                value={entry.marks}
                                onChange={(e) => {
                                  const nextM = Math.max(0.5, Number(e.target.value) || 0.5);
                                  setOptions((prev) => ({
                                    ...prev,
                                    baremeMap: {
                                      ...prev.baremeMap,
                                      [q.id]: {
                                        questionId: q.id,
                                        marks: nextM,
                                        subBreakdown: defaultSubBreakdownForQuestion(
                                          q,
                                          nextM,
                                          isRtl
                                        ),
                                      },
                                    },
                                  }));
                                }}
                                className="w-full px-2 py-1 rounded border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-extrabold text-center font-mono-num text-[#A61C1C] dark:text-rose-400"
                              />
                            </div>
                          </div>
                          <input
                            type="text"
                            value={entry.subBreakdown || ''}
                            onChange={(e) =>
                              setOptions((prev) => ({
                                ...prev,
                                baremeMap: {
                                  ...prev.baremeMap,
                                  [q.id]: {
                                    ...entry,
                                    subBreakdown: e.target.value,
                                  },
                                },
                              }))
                            }
                            placeholder={
                              isRtl ? 'تفصيل الباريم (مثال: علامة للإشارة وعلامتان للتصحيح)' : 'Sub-mark breakdown...'
                            }
                            className="w-full px-2.5 py-1 rounded border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-[11px] text-slate-700 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </aside>

          {/* Live A4 Official Sheet Preview */}
          <main className="lg:col-span-8 bg-slate-200/80 dark:bg-slate-950 p-3 sm:p-5 overflow-hidden flex flex-col">
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 mb-2 px-1">
              <span className="font-bold text-[#14532D] dark:text-emerald-400">
                {isRtl
                  ? 'معاينة حيّة للنموذج الرسمي قبل التصدير (A4)'
                  : 'Live Official A4 Sheet Preview'}
              </span>
              <span className="font-mono-num">
                {options.variant === 'both'
                  ? isRtl
                    ? 'نسخة الطالب + أسس التصحيح والباريم'
                    : 'Student + Answer Key & Barème'
                  : options.variant === 'student'
                  ? isRtl
                    ? 'نسخة الطالب فقط'
                    : 'Student Copy Only'
                  : isRtl
                  ? 'أسس التصحيح والباريم فقط'
                  : 'Answer Key & Barème Only'}
              </span>
            </div>
            <div className="flex-1 min-h-0 rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-white shadow-inner">
              <iframe
                title={isRtl ? 'معاينة المسابقة الرسمية PDF' : 'Official Competition PDF Preview'}
                srcDoc={previewHtml}
                sandbox=""
                className="w-full h-full border-0 bg-white"
              />
            </div>
          </main>
        </div>
      </div>
    </div>
  );
};
