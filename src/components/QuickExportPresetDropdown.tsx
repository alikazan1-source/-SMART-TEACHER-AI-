import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Loader2,
  Presentation,
} from 'lucide-react';
import type { AppLanguage, LessonProject } from '../types/lesson';
import { ExportQuickPreviewModal } from './ExportQuickPreviewModal';

export type QuickExportPresetId = 'a4_pdf' | 'word_docx' | 'pptx_summary';

interface QuickExportPresetDropdownProps {
  project: LessonProject;
  lang: AppLanguage;
  teacherName?: string;
  schoolName?: string;
  onUpdateProject?: (updated: LessonProject, revisionLabel?: string) => void;
  onNotify?: (message: string) => void;
  onExportError?: (err: unknown, contextKey: string, retry: () => Promise<void>) => void;
}

const PRESET_STORAGE_KEY = 'smart_teacher_quick_export_preset';

function loadSavedPreset(): QuickExportPresetId {
  try {
    const raw = window.localStorage.getItem(PRESET_STORAGE_KEY);
    if (raw === 'a4_pdf' || raw === 'word_docx' || raw === 'pptx_summary') {
      return raw;
    }
  } catch {
    // Ignore storage read errors
  }
  return 'a4_pdf';
}

function savePreset(preset: QuickExportPresetId): void {
  try {
    window.localStorage.setItem(PRESET_STORAGE_KEY, preset);
  } catch {
    // Ignore storage write errors
  }
}

export const QuickExportPresetDropdown: React.FC<QuickExportPresetDropdownProps> = ({
  project,
  lang,
  teacherName = '',
  schoolName = '',
  onUpdateProject,
  onNotify,
  onExportError,
}) => {
  const isRtl = lang === 'ar';
  const [open, setOpen] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState<QuickExportPresetId>(() => loadSavedPreset());
  const [busyPreset, setBusyPreset] = useState<QuickExportPresetId | null>(null);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [previewInitialPreset, setPreviewInitialPreset] = useState<QuickExportPresetId>(() => loadSavedPreset());
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const resolvedTeacher = (
    project.lessonPlan?.officialPrepForm?.teacherName ||
    teacherName ||
    ''
  ).trim();

  const presets: {
    id: QuickExportPresetId;
    shortBadge: string;
    labelAr: string;
    labelEn: string;
    descAr: string;
    descEn: string;
    available: boolean;
    icon: React.ReactNode;
    iconBg: string;
    badgeCls: string;
  }[] = [
    {
      id: 'a4_pdf',
      shortBadge: 'A4 PDF',
      labelAr: 'خطة التحضير (A4 PDF)',
      labelEn: 'A4 PDF Lesson Plan',
      descAr: 'نسخة A4 منسّقة وجاهزة للطباعة والتسليم فورًا',
      descEn: 'Formatted print-ready A4 PDF lesson preparation',
      available: Boolean(project.lessonPlan),
      icon: <FileText className="w-4 h-4" />,
      iconBg: 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300',
      badgeCls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70',
    },
    {
      id: 'word_docx',
      shortBadge: '.DOCX',
      labelAr: 'مستند Word (.docx)',
      labelEn: 'Word Document (.docx)',
      descAr: 'ملف Microsoft Word قابل للتعديل مع جدول التحضير الكامل',
      descEn: 'Editable Microsoft Word document with full prep table',
      available: Boolean(project.lessonPlan),
      icon: <FileSpreadsheet className="w-4 h-4" />,
      iconBg: 'bg-blue-100 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300',
      badgeCls: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/70',
    },
    {
      id: 'pptx_summary',
      shortBadge: '.PPTX',
      labelAr: 'ملخص PowerPoint (.pptx)',
      labelEn: 'PowerPoint Summary (.pptx)',
      descAr: 'شرائح العرض التقديمي الملخّصة للدرس جاهزة للصف',
      descEn: 'Classroom-ready PowerPoint lesson summary slides',
      available: Boolean(project.presentation?.slides?.length),
      icon: <Presentation className="w-4 h-4" />,
      iconBg: 'bg-orange-100 text-orange-700 dark:bg-orange-950/70 dark:text-orange-300',
      badgeCls: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800/70',
    },
  ];

  const activePresetMeta =
    presets.find((p) => p.id === selectedPreset && p.available) ||
    presets.find((p) => p.available) ||
    presets[0];

  const runExport = async (presetId: QuickExportPresetId) => {
    if (busyPreset) return;
    setSelectedPreset(presetId);
    savePreset(presetId);
    setOpen(false);
    setBusyPreset(presetId);

    try {
      if (presetId === 'a4_pdf') {
        const { DEFAULT_LESSON_PLAN_PDF_OPTIONS, downloadLessonPlanPdf } = await import(
          '../services/lessonPlanPdfExporter'
        );
        await downloadLessonPlanPdf(project, lang, {
          ...DEFAULT_LESSON_PLAN_PDF_OPTIONS,
          teacherName: resolvedTeacher,
          schoolName,
        });
        onNotify?.(
          isRtl
            ? 'تم تصدير خطة التحضير مباشرة بصيغة A4 PDF جاهزة للطباعة.'
            : 'Exported print-ready A4 PDF lesson plan.'
        );
      } else if (presetId === 'word_docx') {
        const { exportLessonPlanDocxDirect } = await import('../services/lessonPlanDocxExporter');
        await exportLessonPlanDocxDirect(project, {
          teacherName: resolvedTeacher,
          schoolName,
        });
        onNotify?.(
          isRtl
            ? 'تم تصدير مستند Word (.docx) المنسّق بنجاح.'
            : 'Exported formatted Microsoft Word (.docx) document.'
        );
      } else {
        const { apiDownloadPptx } = await import('../services/apiClient');
        await apiDownloadPptx(project);
        onNotify?.(
          isRtl
            ? 'تم تصدير عرض PowerPoint الملخّص (.pptx) بنجاح.'
            : 'Exported PowerPoint summary presentation (.pptx).'
        );
      }
    } catch (err) {
      if (onExportError) {
        onExportError(err, `quick-export:${presetId}`, () => runExport(presetId));
      } else {
        onNotify?.(
          err instanceof Error
            ? err.message
            : isRtl
            ? 'تعذر إتمام التصدير السريع، يرجى المحاولة مرة أخرى.'
            : 'Quick export failed. Please try again.'
        );
      }
    } finally {
      setBusyPreset(null);
    }
  };

  const isBusy = busyPreset !== null;

  const openPreview = (presetId: QuickExportPresetId) => {
    setPreviewInitialPreset(presetId);
    setSelectedPreset(presetId);
    savePreset(presetId);
    setOpen(false);
    setPreviewModalOpen(true);
  };

  return (
    <div ref={containerRef} className="relative flex sm:inline-flex w-full sm:w-auto shrink-0">
      <div className="flex sm:inline-flex w-full sm:w-auto items-stretch rounded-xl sm:rounded-lg border border-[#C6A253]/80 dark:border-[#E5C87B]/70 bg-gradient-to-l from-[#0B1F3A] to-[#15345C] dark:from-[#162D50] dark:to-[#0F2341] text-white shadow-xs transition-all duration-200 hover:shadow-md hover:border-[#E5C87B]">
        {/* Primary Instant Export Trigger for Selected Preset */}
        <button
          type="button"
          disabled={isBusy || !activePresetMeta.available}
          onClick={() => void runExport(activePresetMeta.id)}
          title={
            isRtl
              ? `تصدير فوري بصيغة ${activePresetMeta.labelAr}`
              : `Instant export as ${activePresetMeta.labelEn}`
          }
          className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-2 text-xs font-extrabold whitespace-nowrap hover:bg-white/10 transition-colors rounded-s-xl sm:rounded-s-lg disabled:opacity-50"
        >
          {isBusy ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F3DFA6]" />
          ) : (
            <Download className="w-3.5 h-3.5 text-[#F3DFA6]" />
          )}
          <span>
            {isBusy
              ? isRtl
                ? 'جارٍ التصدير...'
                : 'Exporting...'
              : isRtl
              ? 'تصدير سريع'
              : 'Quick Export'}
          </span>
          <span className="px-1.5 py-0.5 rounded bg-white/15 border border-white/20 text-[10px] font-mono font-extrabold tracking-wide text-[#F3DFA6]">
            {activePresetMeta.shortBadge}
          </span>
        </button>

        {/* Quick Preview Before Export Trigger */}
        <button
          type="button"
          disabled={isBusy || !activePresetMeta.available}
          onClick={() => openPreview(activePresetMeta.id)}
          title={
            isRtl
              ? 'معاينة سريعة للدرس وتعديل العناوين قبل التصدير (PDF / Word / PowerPoint)'
              : 'Quick preview & edit titles before export (PDF / Word / PowerPoint)'
          }
          aria-label={isRtl ? 'معاينة سريعة قبل التصدير' : 'Quick preview before export'}
          className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 px-2.5 sm:px-2 py-2 border-s border-white/15 hover:bg-white/15 transition-colors disabled:opacity-50"
        >
          <Eye className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#F3DFA6]" />
        </button>

        {/* Preset Selector Chevron */}
        <button
          type="button"
          disabled={isBusy}
          onClick={() => setOpen((prev) => !prev)}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={isRtl ? 'اختيار صيغة التصدير السريع' : 'Choose quick export format'}
          className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 px-2.5 sm:px-2 py-2 border-s border-white/15 hover:bg-white/15 transition-colors rounded-e-xl sm:rounded-e-lg disabled:opacity-50"
        >
          <ChevronDown
            className={`w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#F3DFA6] transition-transform duration-200 ${
              open ? 'rotate-180' : ''
            }`}
          />
        </button>
      </div>

      {/* Dropdown Preset Menu (Bottom Sheet on Mobile, Popover on Desktop) */}
      {open && (
        <>
          <div
            className="sm:hidden fixed inset-0 bg-slate-950/40 backdrop-blur-[1px] z-40"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div
            role="menu"
            dir={isRtl ? 'rtl' : 'ltr'}
            className={`fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] sm:absolute sm:inset-auto sm:top-full sm:mt-2 z-50 sm:w-88 rounded-2xl sm:rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl sm:shadow-xl shadow-slate-900/20 dark:shadow-black/50 p-2.5 sm:p-2 space-y-1 ${
              isRtl ? 'sm:left-0' : 'sm:right-0'
            }`}
          >
            <div className="sm:hidden w-10 h-1 rounded-full bg-slate-200 dark:bg-slate-700 mx-auto mb-1.5" aria-hidden="true" />
            <div className="px-2.5 py-1.5 flex items-center justify-between border-b border-slate-100 dark:border-slate-800 mb-1">
              <span className="text-[11px] font-extrabold text-[#0B1F3A] dark:text-slate-100">
                {isRtl ? 'قوالب التصدير السريع الفوري' : 'Quick Export Format Presets'}
              </span>
              <span className="text-[10px] font-semibold text-slate-400 dark:text-slate-500">
                {isRtl ? 'تصدير أو معاينة' : 'Export or preview'}
              </span>
            </div>

          {presets.map((preset) => {
            const isSelected = activePresetMeta.id === preset.id;
            return (
              <div
                key={preset.id}
                className={`group w-full flex items-center gap-1.5 rounded-lg p-1 transition-all duration-150 ${
                  isSelected
                    ? 'bg-slate-50 dark:bg-slate-800/90 ring-1 ring-[#C6A253]/60'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                <button
                  type="button"
                  role="menuitem"
                  disabled={!preset.available || isBusy}
                  onClick={() => void runExport(preset.id)}
                  className="flex-1 min-w-0 flex items-start gap-2.5 p-1.5 text-start disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <span
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 ${preset.iconBg}`}
                  >
                    {preset.icon}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100 truncate">
                        {isRtl ? preset.labelAr : preset.labelEn}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[9.5px] font-mono font-extrabold shrink-0 ${preset.badgeCls}`}
                      >
                        {preset.shortBadge}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
                      {preset.available
                        ? isRtl
                          ? preset.descAr
                          : preset.descEn
                        : isRtl
                        ? 'يتطلب إنشاء هذا القسم أولًا'
                        : 'Generate this module first'}
                    </p>
                  </div>
                  {isSelected && (
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-1" />
                  )}
                </button>
                <button
                  type="button"
                  disabled={!preset.available || isBusy}
                  onClick={() => openPreview(preset.id)}
                  title={isRtl ? 'معاينة وتعديل سريع قبل التصدير' : 'Quick preview before export'}
                  aria-label={isRtl ? `معاينة ${preset.labelAr}` : `Preview ${preset.labelEn}`}
                  className="p-2 rounded-lg text-slate-500 hover:text-[#0B1F3A] dark:hover:text-[#F3DFA6] hover:bg-slate-200/70 dark:hover:bg-slate-700/70 transition-colors shrink-0 disabled:opacity-35"
                >
                  <Eye className="w-4 h-4" />
                </button>
              </div>
            );
          })}

            <div className="pt-1.5 mt-1 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                disabled={isBusy || !activePresetMeta.available}
                onClick={() => openPreview(activePresetMeta.id)}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#FDF8EC] dark:bg-amber-950/30 border border-[#E8D5A3] dark:border-amber-800/60 text-xs font-extrabold text-[#0B1F3A] dark:text-[#F3DFA6] hover:bg-[#F8ECCE] dark:hover:bg-amber-950/50 transition-colors disabled:opacity-45"
              >
                <Eye className="w-3.5 h-3.5 text-[#A58032] dark:text-[#F3DFA6]" />
                <span>
                  {isRtl ? 'معاينة وتعديل سريع قبل التصدير' : 'Quick Preview & Edit Before Export'}
                </span>
              </button>
            </div>
          </div>
        </>
      )}

      {/* Unified Quick Export Preview Modal (PDF / Word / PowerPoint) */}
      <ExportQuickPreviewModal
        open={previewModalOpen}
        initialPreset={previewInitialPreset}
        project={project}
        lang={lang}
        teacherName={resolvedTeacher}
        schoolName={schoolName}
        onClose={() => setPreviewModalOpen(false)}
        onUpdateProject={onUpdateProject}
        onNotify={onNotify}
        onExportError={onExportError}
      />
    </div>
  );
};
