import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calculator,
  CheckCircle2,
  Download,
  FileText,
  ImagePlus,
  Loader2,
  RotateCcw,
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
  computeTotalBaremeMarks,
  defaultSubBreakdownForQuestion,
  formatMarksAr,
  OFFICIAL_ASSOCIATION_LOGO_PATH,
  type CompetitionPdfVariant,
} from '../services/competitionPdfExporter';
import {
  downloadOfficialCompetitionWord,
  type OfficialCompetitionWordOptions,
} from '../services/competitionWordExporter';
import { COMPETITION_BLOOM_LABELS, getQuestionTypeLabel } from '../services/competitionService';
import { enforceTwelverSalutation } from '../services/islamicSalutationGuard';

interface CompetitionWordModalProps {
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

export const CompetitionWordModal: React.FC<CompetitionWordModalProps> = ({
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

  const buildInitialOptions = (): OfficialCompetitionWordOptions => {
    const base = buildDefaultOfficialPdfOptions(project, competition, lang, schoolName);
    return {
      ...base,
      teacherName,
      secondarySchoolLogoUrl: schoolLogoUrl || '',
      templateId: 'official_classic',
      includeTeacherNotesBox: true,
      includePedagogicalFeedback: true,
      includePageFooter: true,
      customInstructions: '',
    };
  };

  const [options, setOptions] = useState<OfficialCompetitionWordOptions>(buildInitialOptions);
  const [activeSidebarTab, setActiveSidebarTab] = useState<'header' | 'bareme'>('header');
  const [downloadingWord, setDownloadingWord] = useState(false);
  const primaryLogoInputRef = useRef<HTMLInputElement | null>(null);
  const secondaryLogoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setOptions((prev) => {
      const defaults = buildDefaultOfficialPdfOptions(project, competition, lang, schoolName);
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
        ...prev,
        ...defaults,
        teacherName: teacherName || prev.teacherName || '',
        associationName: prev.associationName || defaults.associationName,
        departmentName: prev.departmentName || defaults.departmentName,
        schoolName: prev.schoolName || defaults.schoolName,
        associationLogoUrl: prev.associationLogoUrl || defaults.associationLogoUrl,
        secondarySchoolLogoUrl: prev.secondarySchoolLogoUrl || schoolLogoUrl || '',
        baremeMap: mergedBareme,
        templateId: 'official_classic',
      };
    });
  }, [open, project, competition, lang, teacherName, schoolName, schoolLogoUrl]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !downloadingWord) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, downloadingWord, onClose]);

  const questions = competition.questions || [];
  const totalMarks = useMemo(
    () => computeTotalBaremeMarks(questions, options.baremeMap),
    [questions, options.baremeMap]
  );

  // Live 1:1 Official PDF Sheet Preview (identical visual layout to the exported Word .docx)
  const previewHtml = useMemo(() => {
    if (!open) return '';
    return buildOfficialCompetitionPrintHtml(competition, lang, options);
  }, [open, competition, lang, options]);

  if (!open) return null;

  const handleAutoDistribute = (targetTotal: number) => {
    const nextBareme = autoDistributeBareme(questions, targetTotal, isRtl);
    setOptions((prev) => ({
      ...prev,
      totalMarksTarget: targetTotal,
      baremeMap: nextBareme,
    }));
  };

  /** Keeps teacher-uploaded logo verbatim without resizing or re-encoding */
  const handleLogoFileChange = (
    e: React.ChangeEvent<HTMLInputElement>,
    slot: 'primary' | 'secondary'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl.startsWith('data:image/')) return;
      setOptions((prev) =>
        slot === 'primary'
          ? { ...prev, associationLogoUrl: dataUrl, showAssociationLogo: true }
          : { ...prev, secondarySchoolLogoUrl: dataUrl }
      );
    };
    reader.readAsDataURL(file);
  };

  const handleDownloadWord = async (overrideVariant?: CompetitionPdfVariant) => {
    setDownloadingWord(true);
    try {
      const finalOptions: OfficialCompetitionWordOptions = overrideVariant
        ? { ...options, variant: overrideVariant }
        : options;
      await downloadOfficialCompetitionWord(competition, lang, finalOptions);
      onNotify?.(
        isRtl
          ? 'تم تصدير وتنزيل ملف المسابقة الرسمية والباريم بصيغة Word (.docx) مطابقًا تمامًا لنموذج PDF وقابلًا للتعديل.'
          : 'Downloaded editable Official Competition & Barème Word (.docx) matching the PDF layout.'
      );
    } catch (err) {
      onNotify?.(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذر إنشاء ملف Word (.docx) حاليًا.'
          : 'Failed to generate Word (.docx) file.'
      );
    } finally {
      setDownloadingWord(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0B1F3A]/65 dark:bg-slate-950/80 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4 no-print"
      onClick={() => {
        if (!downloadingWord) onClose();
      }}
    >
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        role="dialog"
        aria-modal="true"
        aria-labelledby="competition-word-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-7xl h-[93vh] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Top Modal Header — Forest Green matching Official PDF Sheet */}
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
                id="competition-word-modal-title"
                className="text-sm sm:text-base font-extrabold truncate"
              >
                {isRtl
                  ? 'تصدير المسابقة الرسمية والباريم بصيغة Word (.docx) قابلة للتعديل'
                  : 'Export Editable Official Competition & Barème (Word .docx)'}
              </h2>
              <p className="text-[11px] text-emerald-100 mt-0.5 truncate tabular-nums">
                {options.associationName} · {options.departmentName} · {questions.length}{' '}
                {isRtl ? 'سؤالًا' : 'questions'} · {totalMarks} {isRtl ? 'علامة' : 'marks'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={downloadingWord || questions.length === 0}
              onClick={() => void handleDownloadWord()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#C6A253] text-[#0B1F3A] text-xs font-extrabold hover:bg-[#D8BA75] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
            >
              {downloadingWord ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>
                {downloadingWord
                  ? isRtl
                    ? 'جارٍ إنشاء ملف Word...'
                    : 'Generating Word...'
                  : isRtl
                  ? 'تنزيل ملف Word (.docx)'
                  : 'Download Word (.docx)'}
              </span>
            </button>

            <button
              type="button"
              disabled={downloadingWord}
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
            {/* Variant + Sub-Tab Controls */}
            <div className="p-4 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700 space-y-3">
              {/* Variant Selector */}
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {(
                  [
                    { id: 'both', labelAr: 'النسختان معًا', labelEn: 'Both Copies' },
                    { id: 'student', labelAr: 'نسخة الطالب', labelEn: 'Student Only' },
                    { id: 'answer_key', labelAr: 'التصحيح والباريم', labelEn: 'Barème & Key' },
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

              {/* Sidebar Sub-Tabs */}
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
                  <span>{isRtl ? 'الترويسة والإعدادات' : 'Header & Options'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSidebarTab('bareme')}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold border transition-colors whitespace-nowrap tabular-nums ${
                    activeSidebarTab === 'bareme'
                      ? 'border-[#14532D] dark:border-emerald-500 bg-[#EDF7F0] dark:bg-emerald-950/50 text-[#14532D] dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-[#14532D] dark:hover:text-emerald-300'
                  }`}
                >
                  <Calculator className="w-3.5 h-3.5" />
                  <span>{isRtl ? `باريم العلامة (${totalMarks})` : `Barème (${totalMarks})`}</span>
                </button>
              </div>
            </div>

            {/* Scrollable Sidebar Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {activeSidebarTab === 'header' ? (
                <>
                  {/* Unified Official PDF-Parity Template Notice */}
                  <div className="bg-[#EDF7F0] dark:bg-emerald-950/40 border border-[#B7D2C3] dark:border-emerald-800/70 rounded-xl p-3 flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-[#14532D] dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-[#14532D] dark:text-emerald-300">
                        {isRtl
                          ? 'النموذج الرسمي الموحّد (مطابق لتصدير PDF)'
                          : 'Unified Official Template (Matches PDF 1:1)'}
                      </p>
                      <p className="text-[11px] text-[#1E3A2A] dark:text-emerald-200/80 mt-0.5 leading-relaxed">
                        {isRtl
                          ? 'يُصدَّر ملف Word بنفس ترويسة وجداول وألوان نموذج PDF الرسمي مع قابلية التعديل الكامل لجميع النصوص وعلامات الباريم.'
                          : 'Exported with the exact header, tables, palette, and Barème structure of the Official PDF sheet, fully editable in Word.'}
                      </p>
                    </div>
                  </div>

                  {/* Logos Section */}
                  <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 space-y-3">
                    <p className="text-xs font-extrabold text-[#14532D] dark:text-emerald-400">
                      {isRtl ? 'شعار الجهة والشعار المدرسي' : 'Institutional & School Logos'}
                    </p>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={options.associationLogoUrl || OFFICIAL_ASSOCIATION_LOGO_PATH}
                          alt={options.associationName}
                          referrerPolicy="no-referrer"
                          className="w-11 h-11 rounded-lg border border-slate-200 dark:border-slate-600 bg-white p-1 object-contain shrink-0"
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
                            <span>{isRtl ? 'تضمين في ملف Word' : 'Embed in Word'}</span>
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
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-slate-500 hover:text-[#14532D] dark:hover:text-emerald-300"
                            title={isRtl ? 'استعادة الشعار المعتمد' : 'Restore default logo'}
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-slate-100 dark:border-slate-700 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {options.secondarySchoolLogoUrl ? (
                          <img
                            src={options.secondarySchoolLogoUrl}
                            alt={options.schoolName || 'School Logo'}
                            referrerPolicy="no-referrer"
                            className="w-11 h-11 rounded-lg border border-slate-200 dark:border-slate-600 bg-white p-1 object-contain shrink-0"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 flex items-center justify-center text-slate-400 shrink-0">
                            <ImagePlus className="w-4 h-4" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100 truncate">
                            {isRtl ? 'شعار المدرسة (اختياري)' : 'School Logo (Optional)'}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {isRtl ? 'يُحفظ كما ترفعه تمامًا' : 'Kept verbatim as uploaded'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => secondaryLogoInputRef.current?.click()}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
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
                            className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
                            aria-label={isRtl ? 'حذف الشعار' : 'Remove logo'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <input
                      ref={primaryLogoInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/gif"
                      className="hidden"
                      onChange={(e) => handleLogoFileChange(e, 'primary')}
                    />
                    <input
                      ref={secondaryLogoInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/gif"
                      className="hidden"
                      onChange={(e) => handleLogoFileChange(e, 'secondary')}
                    />
                  </div>

                  {/* Institutional Header Fields */}
                  <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 space-y-2.5">
                    <p className="text-xs font-extrabold text-[#14532D] dark:text-emerald-400">
                      {isRtl ? 'بيانات الترويسة الرسمية' : 'Official Header Details'}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                          {isRtl ? 'الجهة / الجمعية' : 'Institution'}
                        </label>
                        <input
                          type="text"
                          value={options.associationName}
                          onChange={(e) =>
                            setOptions((prev) => ({ ...prev, associationName: e.target.value }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-bold text-[#14532D] dark:text-emerald-300 focus:outline-none focus:border-[#14532D]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                          {isRtl ? 'الدائرة / الفرع' : 'Department'}
                        </label>
                        <input
                          type="text"
                          value={options.departmentName}
                          onChange={(e) =>
                            setOptions((prev) => ({ ...prev, departmentName: e.target.value }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#14532D]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                          {isRtl ? 'اسم المدرسة' : 'School Name'}
                        </label>
                        <input
                          type="text"
                          value={options.schoolName}
                          onChange={(e) =>
                            setOptions((prev) => ({ ...prev, schoolName: e.target.value }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#14532D]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                          {isRtl ? 'اسم المعلّم' : 'Teacher Name'}
                        </label>
                        <input
                          type="text"
                          value={options.teacherName || ''}
                          onChange={(e) =>
                            setOptions((prev) => ({ ...prev, teacherName: e.target.value }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#14532D]"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                          {isRtl ? 'الموضوع' : 'Lesson Topic'}
                        </label>
                        <input
                          type="text"
                          value={options.topicTitle}
                          onChange={(e) =>
                            setOptions((prev) => ({ ...prev, topicTitle: e.target.value }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-bold text-[#14532D] dark:text-emerald-300 focus:outline-none focus:border-[#14532D]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                          {isRtl ? 'عنوان نسخة الطالب' : 'Student Copy Title'}
                        </label>
                        <input
                          type="text"
                          value={options.examTitleStudent}
                          onChange={(e) =>
                            setOptions((prev) => ({ ...prev, examTitleStudent: e.target.value }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#14532D]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                          {isRtl ? 'عنوان نسخة الباريم' : 'Answer Key Title'}
                        </label>
                        <input
                          type="text"
                          value={options.examTitleAnswerKey}
                          onChange={(e) =>
                            setOptions((prev) => ({ ...prev, examTitleAnswerKey: e.target.value }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#14532D]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                          {isRtl ? 'الصف / المرحلة' : 'Grade'}
                        </label>
                        <input
                          type="text"
                          value={options.gradeLabel}
                          onChange={(e) =>
                            setOptions((prev) => ({ ...prev, gradeLabel: e.target.value }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#14532D]"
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
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono-num text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#14532D]"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                          {isRtl ? 'المدّة (دقيقة)' : 'Duration (min)'}
                        </label>
                        <input
                          type="number"
                          min={5}
                          max={240}
                          value={options.durationMinutes}
                          onChange={(e) =>
                            setOptions((prev) => ({
                              ...prev,
                              durationMinutes: Math.max(5, Number(e.target.value) || 45),
                            }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono-num text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#14532D]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        {isRtl
                          ? 'ملاحظة / تعليمات إضافية لورقة Word (اختياري)'
                          : 'Optional Word Note / Instructions'}
                      </label>
                      <textarea
                        rows={2}
                        value={options.customInstructions || ''}
                        onChange={(e) =>
                          setOptions((prev) => ({ ...prev, customInstructions: e.target.value }))
                        }
                        placeholder={
                          isRtl
                            ? 'اتركه فارغًا للمطابقة التامة مع ورقة PDF، أو أضف تعليمات خاصة لملف Word...'
                            : 'Leave blank for exact PDF parity, or add custom instructions...'
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-[#0B1F3A] dark:text-slate-100 placeholder:text-slate-400"
                      />
                    </div>
                  </div>

                  {/* Word Options Toggles */}
                  <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 space-y-2">
                    <p className="text-xs font-extrabold text-[#14532D] dark:text-emerald-400">
                      {isRtl ? 'خيارات مستند Word القابل للتعديل' : 'Editable Word Options'}
                    </p>
                    <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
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
                          ? 'تضمين جدول الباريم الرسمي ومستويات بلوم ومصفوفة الاعتماد'
                          : 'Include Official Barème, Bloom & Accreditation Tables'}
                      </span>
                    </label>
                    <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={options.includePedagogicalFeedback}
                        onChange={(e) =>
                          setOptions((prev) => ({
                            ...prev,
                            includePedagogicalFeedback: e.target.checked,
                          }))
                        }
                        className="accent-[#14532D] dark:accent-emerald-500"
                      />
                      <span>
                        {isRtl
                          ? 'تضمين التوضيح التربوي والتغذية الراجعة في نسخة الباريم'
                          : 'Include Pedagogical Feedback in Answer Key'}
                      </span>
                    </label>
                    <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={options.includeTeacherNotesBox}
                        onChange={(e) =>
                          setOptions((prev) => ({
                            ...prev,
                            includeTeacherNotesBox: e.target.checked,
                          }))
                        }
                        className="accent-[#14532D] dark:accent-emerald-500"
                      />
                      <span>
                        {isRtl
                          ? 'تضمين خانة توقيع المعلّم ووليّ الأمر وملاحظات التصحيح'
                          : 'Include Teacher/Parent Signature & Notes Box'}
                      </span>
                    </label>
                    <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={options.includePageFooter}
                        onChange={(e) =>
                          setOptions((prev) => ({
                            ...prev,
                            includePageFooter: e.target.checked,
                          }))
                        }
                        className="accent-[#14532D] dark:accent-emerald-500"
                      />
                      <span>
                        {isRtl ? 'تضمين تذييل الصفحة الرسمي' : 'Include Official Page Footer'}
                      </span>
                    </label>
                  </div>
                </>
              ) : (
                /* BAREME EDITOR TAB */
                <div className="space-y-3">
                  <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-extrabold text-[#14532D] dark:text-emerald-400">
                        {isRtl ? 'التوزيع التلقائي للعلامة الكلّية' : 'Auto-Distribute Total Marks'}
                      </p>
                      <span className="text-xs font-extrabold font-mono-num text-[#A61C1C] dark:text-rose-400">
                        {isRtl ? `المجموع: ${formatMarksAr(totalMarks)}` : `Total: ${totalMarks} pts`}
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {[10, 20, 30, 50, 100].map((target) => (
                        <button
                          key={target}
                          type="button"
                          onClick={() => handleAutoDistribute(target)}
                          className={`py-1.5 rounded-lg border text-xs font-extrabold font-mono-num transition-colors ${
                            totalMarks === target
                              ? 'border-[#14532D] bg-[#14532D] text-white'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-slate-200 hover:border-[#14532D] dark:hover:border-emerald-500'
                          }`}
                        >
                          /{target}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {questions.map((q, idx) => {
                      const entry = options.baremeMap[q.id] || {
                        questionId: q.id,
                        marks: 1,
                        subBreakdown: defaultSubBreakdownForQuestion(q, 1, isRtl),
                      };
                      return (
                        <div
                          key={q.id}
                          className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl p-3 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-[#0B1F3A] dark:text-white line-clamp-2">
                                {idx + 1}. {enforceTwelverSalutation(q.prompt)}
                              </p>
                              <p className="text-[11px] text-[#14532D] dark:text-emerald-400 mt-0.5">
                                {getQuestionTypeLabel(q.type, lang)} ·{' '}
                                {COMPETITION_BLOOM_LABELS[q.bloomLevel]?.[isRtl ? 'ar' : 'en'] ||
                                  q.bloomLevel}
                              </p>
                            </div>
                            <input
                              type="number"
                              step={0.5}
                              min={0.5}
                              max={50}
                              value={entry.marks}
                              onChange={(e) => {
                                const nextMarks = Math.max(0.5, Number(e.target.value) || 0.5);
                                setOptions((prev) => ({
                                  ...prev,
                                  baremeMap: {
                                    ...prev.baremeMap,
                                    [q.id]: {
                                      questionId: q.id,
                                      marks: nextMarks,
                                      subBreakdown: defaultSubBreakdownForQuestion(
                                        q,
                                        nextMarks,
                                        isRtl
                                      ),
                                    },
                                  },
                                }));
                              }}
                              className="w-20 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-950 text-xs font-extrabold font-mono-num text-center text-[#A61C1C] dark:text-rose-400 shrink-0"
                            />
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
                              isRtl ? 'تفصيل الباريم ومعيار التصحيح...' : 'Sub-breakdown rubric...'
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px] text-slate-700 dark:text-slate-200"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </aside>

          {/* Live A4 Official Sheet Preview — Exact 1:1 Match with PDF & Exported .docx */}
          <main className="lg:col-span-8 bg-slate-200/80 dark:bg-slate-950 p-3 sm:p-5 overflow-hidden flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300 mb-2 px-1">
              <span className="font-bold text-[#14532D] dark:text-emerald-400">
                {isRtl
                  ? 'معاينة حيّة للنموذج الرسمي المطابق تمامًا لتصدير PDF (قابل للتعديل في Word)'
                  : 'Live Official Sheet Preview — Matches PDF Layout 1:1 (Editable in Word)'}
              </span>
              <span className="font-mono-num font-bold text-[#14532D] dark:text-emerald-400">
                .DOCX · A4 ·{' '}
                {options.variant === 'both'
                  ? isRtl
                    ? 'نسخة الطالب + التصحيح والباريم'
                    : 'Student + Answer Key & Barème'
                  : options.variant === 'student'
                  ? isRtl
                    ? 'نسخة الطالب فقط'
                    : 'Student Copy Only'
                  : isRtl
                  ? 'التصحيح والباريم فقط'
                  : 'Answer Key & Barème Only'}
              </span>
            </div>
            <div className="flex-1 min-h-0 rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-white shadow-inner">
              <iframe
                title={
                  isRtl
                    ? 'معاينة المسابقة الرسمية Word المطابقة لنموذج PDF'
                    : 'Official Competition Word Preview'
                }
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
