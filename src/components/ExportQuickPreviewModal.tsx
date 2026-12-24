import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  Layers,
  Loader2,
  Presentation,
  RotateCcw,
  Save,
  Sparkles,
  X,
} from 'lucide-react';
import type { AppLanguage, LessonProject } from '../types/lesson';
import type { QuickExportPresetId } from './QuickExportPresetDropdown';
import {
  extractCurrentDeckColors,
  resolvePptxExportPalette,
  type PptxPaletteArchetypeId,
  type PptxPaletteColors,
} from '../data/pptxPaletteArchetypes';
import { PptxPaletteArchetypeSelector } from './PptxPaletteArchetypeSelector';

interface ExportQuickPreviewModalProps {
  open: boolean;
  initialPreset: QuickExportPresetId;
  project: LessonProject;
  lang: AppLanguage;
  teacherName?: string;
  schoolName?: string;
  onClose: () => void;
  onUpdateProject?: (updated: LessonProject, revisionLabel?: string) => void;
  onNotify?: (message: string) => void;
  onExportError?: (err: unknown, contextKey: string, retry: () => Promise<void>) => void;
}

export const ExportQuickPreviewModal: React.FC<ExportQuickPreviewModalProps> = ({
  open,
  initialPreset,
  project,
  lang,
  teacherName = '',
  schoolName = '',
  onClose,
  onUpdateProject,
  onNotify,
  onExportError,
}) => {
  const isRtl = lang === 'ar';

  const [activePreset, setActivePreset] = useState<QuickExportPresetId>(initialPreset);
  const [draftTitle, setDraftTitle] = useState(project.title || '');
  const [draftSubject, setDraftSubject] = useState(project.subject || '');
  const [draftGrade, setDraftGrade] = useState(project.grade || '');
  const [draftTeacher, setDraftTeacher] = useState(
    (project.lessonPlan?.officialPrepForm?.teacherName || teacherName || '').trim()
  );
  const [draftSchool, setDraftSchool] = useState(schoolName.trim());
  const [draftDate, setDraftDate] = useState(
    project.lessonPlan?.officialPrepForm?.date || new Date().toISOString().slice(0, 10)
  );
  const [draftSlideTitles, setDraftSlideTitles] = useState<string[]>([]);
  const [selectedSlideIdx, setSelectedSlideIdx] = useState(0);
  const [selectedArchetypeId, setSelectedArchetypeId] = useState<PptxPaletteArchetypeId>('keep_current');
  const [customPalette, setCustomPalette] = useState<PptxPaletteColors>(() =>
    extractCurrentDeckColors(project.designConfig)
  );
  const [syncEditsToLesson, setSyncEditsToLesson] = useState(true);
  const [exporting, setExporting] = useState(false);

  const slides = project.presentation?.slides || [];

  // Re-initialize draft fields whenever modal opens
  useEffect(() => {
    if (!open) return;
    const hasPlan = Boolean(project.lessonPlan);
    const hasDeck = Boolean(project.presentation?.slides?.length);
    const resolvedInitial: QuickExportPresetId =
      initialPreset === 'pptx_summary' && !hasDeck && hasPlan
        ? 'a4_pdf'
        : (initialPreset === 'a4_pdf' || initialPreset === 'word_docx') && !hasPlan && hasDeck
        ? 'pptx_summary'
        : initialPreset;

    setActivePreset(resolvedInitial);
    setDraftTitle(project.lessonPlan?.officialPrepForm?.lessonTitle || project.title || '');
    setDraftSubject(project.lessonPlan?.officialPrepForm?.subject || project.subject || '');
    setDraftGrade(project.lessonPlan?.officialPrepForm?.grade || project.grade || '');
    setDraftTeacher((project.lessonPlan?.officialPrepForm?.teacherName || teacherName || '').trim());
    setDraftSchool(schoolName.trim());
    setDraftDate(project.lessonPlan?.officialPrepForm?.date || new Date().toISOString().slice(0, 10));
    setDraftSlideTitles((project.presentation?.slides || []).map((s) => s.title || ''));
    setSelectedSlideIdx(0);
    setSelectedArchetypeId('keep_current');
    setCustomPalette(extractCurrentDeckColors(project.designConfig));
    setExporting(false);
  }, [open, initialPreset, project, teacherName, schoolName]);

  // Close on Escape key
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !exporting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, exporting, onClose]);

  const hasEdits = useMemo(() => {
    const origTitle = project.lessonPlan?.officialPrepForm?.lessonTitle || project.title || '';
    const origSubject = project.lessonPlan?.officialPrepForm?.subject || project.subject || '';
    const origGrade = project.lessonPlan?.officialPrepForm?.grade || project.grade || '';
    const origTeacher = (project.lessonPlan?.officialPrepForm?.teacherName || teacherName || '').trim();
    const origDate = project.lessonPlan?.officialPrepForm?.date || '';
    if (
      draftTitle.trim() !== origTitle.trim() ||
      draftSubject.trim() !== origSubject.trim() ||
      draftGrade.trim() !== origGrade.trim() ||
      draftTeacher.trim() !== origTeacher.trim() ||
      (origDate && draftDate !== origDate)
    ) {
      return true;
    }
    if (selectedArchetypeId !== 'keep_current') {
      return true;
    }
    return slides.some((s, idx) => (draftSlideTitles[idx] ?? s.title) !== s.title);
  }, [
    draftTitle,
    draftSubject,
    draftGrade,
    draftTeacher,
    draftDate,
    draftSlideTitles,
    selectedArchetypeId,
    project,
    teacherName,
    slides,
  ]);

  const resolvedExportPalette = useMemo(
    () => resolvePptxExportPalette(selectedArchetypeId, project.designConfig, customPalette),
    [selectedArchetypeId, project.designConfig, customPalette]
  );

  const previewProject = useMemo<LessonProject>(() => {
    const cleanTitle = draftTitle.trim() || project.title;
    const cleanSubject = draftSubject.trim() || project.subject;
    const cleanGrade = draftGrade.trim() || project.grade;

    const updatedPlan = project.lessonPlan
      ? {
          ...project.lessonPlan,
          officialPrepForm: project.lessonPlan.officialPrepForm
            ? {
                ...project.lessonPlan.officialPrepForm,
                lessonTitle: cleanTitle,
                subject: cleanSubject,
                grade: cleanGrade,
                teacherName: draftTeacher.trim(),
                date: draftDate,
              }
            : undefined,
        }
      : project.lessonPlan;

    const updatedPresentation = project.presentation
      ? {
          ...project.presentation,
          slides: project.presentation.slides.map((slide, idx) => ({
            ...slide,
            title: (draftSlideTitles[idx] ?? slide.title).trim() || slide.title,
          })),
        }
      : project.presentation;

    return {
      ...project,
      title: cleanTitle,
      subject: cleanSubject,
      grade: cleanGrade,
      lessonPlan: updatedPlan,
      presentation: updatedPresentation,
      designConfig: {
        ...project.designConfig,
        primaryColor: resolvedExportPalette.primaryColor,
        accentColor: resolvedExportPalette.accentColor,
        backgroundColor: resolvedExportPalette.backgroundColor,
        textColor: resolvedExportPalette.textColor,
      },
    };
  }, [
    project,
    draftTitle,
    draftSubject,
    draftGrade,
    draftTeacher,
    draftDate,
    draftSlideTitles,
    resolvedExportPalette,
  ]);

  if (!open) return null;

  const hasPlan = Boolean(project.lessonPlan);
  const hasDeck = Boolean(previewProject.presentation?.slides?.length);

  const tabs: {
    id: QuickExportPresetId;
    labelAr: string;
    labelEn: string;
    badge: string;
    available: boolean;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'a4_pdf',
      labelAr: 'خطة التحضير PDF',
      labelEn: 'A4 PDF Plan',
      badge: 'A4 PDF',
      available: hasPlan,
      icon: <FileText className="w-4 h-4" />,
    },
    {
      id: 'word_docx',
      labelAr: 'مستند Word',
      labelEn: 'Word Document',
      badge: '.DOCX',
      available: hasPlan,
      icon: <FileSpreadsheet className="w-4 h-4" />,
    },
    {
      id: 'pptx_summary',
      labelAr: 'عرض PowerPoint',
      labelEn: 'PowerPoint Deck',
      badge: '.PPTX',
      available: hasDeck,
      icon: <Presentation className="w-4 h-4" />,
    },
  ];

  const handleResetDraft = () => {
    setDraftTitle(project.lessonPlan?.officialPrepForm?.lessonTitle || project.title || '');
    setDraftSubject(project.lessonPlan?.officialPrepForm?.subject || project.subject || '');
    setDraftGrade(project.lessonPlan?.officialPrepForm?.grade || project.grade || '');
    setDraftTeacher((project.lessonPlan?.officialPrepForm?.teacherName || teacherName || '').trim());
    setDraftSchool(schoolName.trim());
    setDraftDate(project.lessonPlan?.officialPrepForm?.date || new Date().toISOString().slice(0, 10));
    setDraftSlideTitles(slides.map((s) => s.title || ''));
    setSelectedArchetypeId('keep_current');
    setCustomPalette(extractCurrentDeckColors(project.designConfig));
  };

  const handleSaveEditsOnly = () => {
    if (!onUpdateProject || !hasEdits) return;
    onUpdateProject(
      previewProject,
      isRtl ? 'تحديث سريع لعناوين وبيانات الدرس قبل التصدير' : 'Quick pre-export title & metadata edits'
    );
    onNotify?.(
      isRtl ? 'تم حفظ تعديلات العناوين والبيانات في الدرس بنجاح.' : 'Saved quick title and metadata edits to lesson.'
    );
  };

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      if (syncEditsToLesson && hasEdits && onUpdateProject) {
        onUpdateProject(
          previewProject,
          isRtl ? 'تحديث العناوين قبل التصدير السريع' : 'Updated titles before quick export'
        );
      }

      if (activePreset === 'a4_pdf') {
        const { DEFAULT_LESSON_PLAN_PDF_OPTIONS, downloadLessonPlanPdf } = await import(
          '../services/lessonPlanPdfExporter'
        );
        await downloadLessonPlanPdf(previewProject, lang, {
          ...DEFAULT_LESSON_PLAN_PDF_OPTIONS,
          teacherName: draftTeacher.trim(),
          schoolName: draftSchool.trim(),
        });
        onNotify?.(
          isRtl
            ? 'تم تصدير خطة التحضير بصيغة A4 PDF بعد المعاينة بنجاح.'
            : 'Exported previewed A4 PDF lesson plan.'
        );
      } else if (activePreset === 'word_docx') {
        const { exportLessonPlanDocxDirect } = await import('../services/lessonPlanDocxExporter');
        await exportLessonPlanDocxDirect(previewProject, {
          teacherName: draftTeacher.trim(),
          schoolName: draftSchool.trim(),
        });
        onNotify?.(
          isRtl
            ? 'تم تصدير مستند Word (.docx) بعد المعاينة بنجاح.'
            : 'Exported previewed Word (.docx) document.'
        );
      } else {
        const { apiDownloadPptx } = await import('../services/apiClient');
        await apiDownloadPptx(previewProject);
        onNotify?.(
          isRtl
            ? 'تم تصدير عرض PowerPoint (.pptx) بعد المعاينة بنجاح.'
            : 'Exported previewed PowerPoint (.pptx) deck.'
        );
      }
      onClose();
    } catch (err) {
      if (onExportError) {
        onExportError(err, `quick-preview-export:${activePreset}`, handleExport);
      } else {
        onNotify?.(
          err instanceof Error
            ? err.message
            : isRtl
            ? 'تعذر إتمام التصدير، يرجى المحاولة مرة أخرى.'
            : 'Export failed. Please try again.'
        );
      }
    } finally {
      setExporting(false);
    }
  };

  const previewSlides = previewProject.presentation?.slides || [];
  const activeSlide = previewSlides[selectedSlideIdx] || previewSlides[0];
  const prepForm = previewProject.lessonPlan?.officialPrepForm;
  const prepRows = prepForm?.rows || [];
  const objectives = previewProject.lessonPlan?.objectives || [];
  const timelineBlocks = previewProject.lessonPlan?.timeline || [];
  const primaryColor = previewProject.designConfig?.primaryColor || '#0B1F3A';
  const secondaryColor = previewProject.designConfig?.accentColor || '#C6A253';
  const slideBgColor = previewProject.designConfig?.backgroundColor || '#F8FAFC';
  const slideTextColor = previewProject.designConfig?.textColor || '#0B1F3A';

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-slate-950/65 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isRtl ? 'معاينة سريعة للدرس قبل التصدير' : 'Quick Export Preview'}
      onClick={(e) => {
        if (e.target === e.currentTarget && !exporting) onClose();
      }}
    >
      <div className="w-full sm:max-w-5xl max-h-[94dvh] sm:max-h-[90vh] bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 bg-gradient-to-l from-[#0B1F3A] to-[#15345C] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-white/10 border border-[#C6A253]/50 flex items-center justify-center shrink-0">
              <Eye className="w-4.5 h-4.5 text-[#F3DFA6]" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold truncate">
                {isRtl ? 'معاينة سريعة للدرس قبل التصدير' : 'Quick Lesson Export Preview'}
              </h2>
              <p className="text-[11px] text-slate-300 truncate">
                {isRtl
                  ? 'راجع التنسيق وعدّل العناوين والبيانات بسرعة قبل تحميل ملف PDF أو Word أو PowerPoint'
                  : 'Inspect layout and tweak titles or metadata right before downloading PDF, Word, or PowerPoint'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={exporting}
            onClick={onClose}
            aria-label={isRtl ? 'إغلاق المعاينة' : 'Close preview'}
            className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors shrink-0 disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Format Tabs Bar */}
        <div className="px-4 sm:px-6 py-2.5 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {tabs.map((tab) => {
              const isActive = activePreset === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  disabled={!tab.available || exporting}
                  onClick={() => setActivePreset(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition-all whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed ${
                    isActive
                      ? 'bg-[#0B1F3A] text-white shadow-xs ring-1 ring-[#C6A253]'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-[#C6A253]'
                  }`}
                >
                  {tab.icon}
                  <span>{isRtl ? tab.labelAr : tab.labelEn}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                      isActive ? 'bg-white/15 text-[#F3DFA6]' : 'bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-300'
                    }`}
                  >
                    {tab.badge}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-[#A58032]" />
              {project.durationMinutes} {isRtl ? 'دقيقة' : 'min'}
            </span>
            <span>·</span>
            <span className="inline-flex items-center gap-1">
              <Layers className="w-3.5 h-3.5 text-[#A58032]" />
              {previewSlides.length} {isRtl ? 'شريحة' : 'slides'}
            </span>
          </div>
        </div>

        {/* Main Scrollable Content: Quick Edit Panel + Live Preview Pane */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Quick Metadata & Titles Editor */}
            <div className="lg:col-span-4 space-y-4 bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/80 dark:border-slate-700/80">
                <div className="flex items-center gap-1.5">
                  <Edit3 className="w-4 h-4 text-[#A58032]" />
                  <h3 className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
                    {isRtl ? 'تعديل سريع قبل التصدير' : 'Quick Pre-Export Edits'}
                  </h3>
                </div>
                {hasEdits && (
                  <button
                    type="button"
                    onClick={handleResetDraft}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-[#0B1F3A] dark:hover:text-white"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{isRtl ? 'تراجع' : 'Reset'}</span>
                  </button>
                )}
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {isRtl ? 'عنوان الدرس' : 'Lesson Title'}
                  </label>
                  <input
                    type="text"
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#C6A253]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      {isRtl ? 'المادة' : 'Subject'}
                    </label>
                    <input
                      type="text"
                      value={draftSubject}
                      onChange={(e) => setDraftSubject(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#C6A253]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      {isRtl ? 'الصف' : 'Grade'}
                    </label>
                    <input
                      type="text"
                      value={draftGrade}
                      onChange={(e) => setDraftGrade(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#C6A253]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      {isRtl ? 'اسم المعلم / المعلمة' : 'Teacher Name'}
                    </label>
                    <input
                      type="text"
                      value={draftTeacher}
                      onChange={(e) => setDraftTeacher(e.target.value)}
                      placeholder={isRtl ? 'يظهر في ترويسة التحضير' : 'Shown in document header'}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#C6A253]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      {isRtl ? 'اسم المدرسة' : 'School Name'}
                    </label>
                    <input
                      type="text"
                      value={draftSchool}
                      onChange={(e) => setDraftSchool(e.target.value)}
                      placeholder={isRtl ? 'اختياري في ترويسة PDF / Word' : 'Optional header school name'}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#C6A253]"
                    />
                  </div>
                </div>

                {activePreset !== 'pptx_summary' && (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      {isRtl ? 'تاريخ الحصة' : 'Lesson Date'}
                    </label>
                    <input
                      type="date"
                      value={draftDate}
                      onChange={(e) => setDraftDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#C6A253]"
                    />
                  </div>
                )}

                {/* Quick Slide Titles & Color Palette Archetype Editor when previewing PowerPoint */}
                {activePreset === 'pptx_summary' && previewSlides.length > 0 && (
                  <>
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-700">
                      <PptxPaletteArchetypeSelector
                        selectedId={selectedArchetypeId}
                        onSelectId={setSelectedArchetypeId}
                        currentDesign={project.designConfig}
                        customColors={customPalette}
                        onCustomColorsChange={setCustomPalette}
                        isRtl={isRtl}
                        compact
                      />
                    </div>

                    <div className="pt-2 border-t border-slate-200 dark:border-slate-700 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-extrabold text-[#0B1F3A] dark:text-slate-100">
                          {isRtl ? `عناوين الشرائح (${previewSlides.length})` : `Slide Titles (${previewSlides.length})`}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {isRtl ? 'انقر للمعاينة' : 'Click to preview'}
                        </span>
                      </div>
                      <div className="max-h-44 overflow-y-auto space-y-1.5 pe-1">
                        {previewSlides.map((s, idx) => (
                          <div
                            key={s.id || idx}
                            className={`flex items-center gap-1.5 p-1 rounded-lg border transition-colors ${
                              selectedSlideIdx === idx
                                ? 'border-[#C6A253] bg-amber-50/50 dark:bg-amber-950/20'
                                : 'border-transparent hover:bg-white dark:hover:bg-slate-900/60'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => setSelectedSlideIdx(idx)}
                              className="w-6 h-6 rounded bg-[#0B1F3A] text-[#F3DFA6] text-[10px] font-mono font-bold shrink-0"
                            >
                              {idx + 1}
                            </button>
                            <input
                              type="text"
                              value={draftSlideTitles[idx] ?? s.title}
                              onFocus={() => setSelectedSlideIdx(idx)}
                              onChange={(e) => {
                                const val = e.target.value;
                                setDraftSlideTitles((prev) => {
                                  const next = [...prev];
                                  next[idx] = val;
                                  return next;
                                });
                              }}
                              className="flex-1 min-w-0 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-[#C6A253]"
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                {onUpdateProject && (
                  <label className="flex items-start gap-2 pt-2 border-t border-slate-200 dark:border-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={syncEditsToLesson}
                      onChange={(e) => setSyncEditsToLesson(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-[#0B1F3A] focus:ring-[#C6A253]"
                    />
                    <span className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                      {isRtl
                        ? 'حفظ تعديلات العناوين والبيانات في مشروع الدرس تلقائيًا عند التصدير'
                        : 'Save title & metadata edits back to the lesson project when exporting'}
                    </span>
                  </label>
                )}
              </div>
            </div>

            {/* Live Visual Preview Pane */}
            <div className="lg:col-span-8 space-y-3">
              {activePreset === 'pptx_summary' ? (
                /* PowerPoint Live 16:9 Preview */
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-extrabold text-[#0B1F3A] dark:text-slate-100 flex items-center gap-1.5">
                      <Presentation className="w-4 h-4 text-orange-600" />
                      {isRtl
                        ? `معاينة الشريحة ${selectedSlideIdx + 1} من ${previewSlides.length}`
                        : `Slide ${selectedSlideIdx + 1} of ${previewSlides.length} Preview`}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isRtl ? 'نسبة عرض 16:9 مطابقة لـ PowerPoint' : '16:9 PowerPoint Aspect'}
                    </span>
                  </div>

                  {activeSlide ? (
                    <div
                      className="relative aspect-[16/9] w-full rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 shadow-lg flex flex-col justify-between p-5 sm:p-7"
                      style={{
                        background:
                          activeSlide.layout === 'cover' || selectedSlideIdx === 0
                            ? `linear-gradient(135deg, ${primaryColor}, ${primaryColor}DD)`
                            : slideBgColor,
                        color:
                          activeSlide.layout === 'cover' || selectedSlideIdx === 0
                            ? '#FFFFFF'
                            : slideTextColor,
                      }}
                    >
                      {/* Top Accent Bar */}
                      <div
                        className="absolute inset-x-0 top-0 h-1.5"
                        style={{ backgroundColor: secondaryColor }}
                      />

                      {/* Slide Header */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <span
                            className="inline-block px-2 py-0.5 rounded text-[10px] font-extrabold uppercase tracking-wide"
                            style={{
                              backgroundColor:
                                activeSlide.layout === 'cover' || selectedSlideIdx === 0
                                  ? 'rgba(255,255,255,0.14)'
                                  : `${primaryColor}14`,
                              color:
                                activeSlide.layout === 'cover' || selectedSlideIdx === 0
                                  ? '#F3DFA6'
                                  : primaryColor,
                            }}
                          >
                            {draftSubject || project.subject} · {draftGrade || project.grade}
                          </span>
                          <h4 className="text-base sm:text-xl font-extrabold leading-snug line-clamp-2">
                            {activeSlide.title}
                          </h4>
                          {activeSlide.subtitle && (
                            <p className="text-xs sm:text-sm opacity-80 line-clamp-2">{activeSlide.subtitle}</p>
                          )}
                        </div>
                        <span
                          className="px-2 py-1 rounded-lg text-[11px] font-mono font-bold shrink-0"
                          style={{
                            backgroundColor:
                              activeSlide.layout === 'cover' || selectedSlideIdx === 0
                                ? 'rgba(255,255,255,0.12)'
                                : '#FFFFFF',
                            border: '1px solid rgba(198,162,83,0.45)',
                            color:
                              activeSlide.layout === 'cover' || selectedSlideIdx === 0
                                ? '#F3DFA6'
                                : primaryColor,
                          }}
                        >
                          {selectedSlideIdx + 1 < 10 ? `0${selectedSlideIdx + 1}` : selectedSlideIdx + 1}
                        </span>
                      </div>

                      {/* Slide Body */}
                      <div className="my-3 flex-1 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center overflow-hidden">
                        <div
                          className={
                            activeSlide.imageDataUrl || activeSlide.imageUrl
                              ? 'sm:col-span-7 space-y-1.5 overflow-hidden'
                              : 'sm:col-span-12 space-y-1.5 overflow-hidden'
                          }
                        >
                          {activeSlide.quoteCard?.text && (
                            <div
                              className="p-2.5 rounded-lg border-s-4 text-xs font-bold leading-relaxed"
                              style={{
                                borderColor: secondaryColor,
                                backgroundColor:
                                  activeSlide.layout === 'cover' || selectedSlideIdx === 0
                                    ? 'rgba(255,255,255,0.1)'
                                    : '#FFFFFF',
                              }}
                            >
                              «{activeSlide.quoteCard.text}»
                            </div>
                          )}
                          {(activeSlide.bullets || []).slice(0, 4).map((b, bi) => (
                            <div key={bi} className="flex items-start gap-2 text-xs sm:text-[13px] leading-snug">
                              <span
                                className="w-1.5 h-1.5 rounded-full mt-1.5 shrink-0"
                                style={{ backgroundColor: secondaryColor }}
                              />
                              <span className="line-clamp-2">{b}</span>
                            </div>
                          ))}
                        </div>

                        {(activeSlide.imageDataUrl || activeSlide.imageUrl) && (
                          <div className="sm:col-span-5 h-full max-h-36 sm:max-h-44 rounded-lg overflow-hidden bg-white/80 border border-slate-200/70 flex items-center justify-center p-1">
                            <img
                              src={activeSlide.imageDataUrl || activeSlide.imageUrl}
                              alt={activeSlide.title}
                              className="max-h-full max-w-full object-contain rounded"
                            />
                          </div>
                        )}
                      </div>

                      {/* Slide Footer */}
                      <div className="pt-2 border-t border-current/15 flex items-center justify-between text-[10px] opacity-75">
                        <span className="truncate">{draftTitle || project.title}</span>
                        <span className="truncate">{draftTeacher || draftSchool}</span>
                      </div>
                    </div>
                  ) : (
                    <div className="p-8 rounded-xl border border-dashed border-slate-300 text-center text-xs text-slate-500">
                      {isRtl ? 'لا توجد شرائح في هذا الدرس بعد.' : 'No presentation slides available yet.'}
                    </div>
                  )}

                  {/* Miniature Slide Strip */}
                  {previewSlides.length > 1 && (
                    <div className="flex items-center gap-2 overflow-x-auto pb-1">
                      {previewSlides.map((s, idx) => (
                        <button
                          key={s.id || idx}
                          type="button"
                          onClick={() => setSelectedSlideIdx(idx)}
                          className={`w-36 shrink-0 p-2 rounded-lg border text-start transition-all ${
                            idx === selectedSlideIdx
                              ? 'border-[#C6A253] bg-amber-50/70 dark:bg-amber-950/30 ring-1 ring-[#C6A253]'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <span className="text-[10px] font-mono font-bold text-[#A58032]">
                              {idx + 1 < 10 ? `0${idx + 1}` : idx + 1}
                            </span>
                            <span className="text-[9px] text-slate-400 truncate">{s.layout}</span>
                          </div>
                          <p className="text-[11px] font-bold text-[#0B1F3A] dark:text-slate-100 line-clamp-2">
                            {s.title}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                /* A4 PDF & Word (.docx) Document Sheet Preview */
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-extrabold text-[#0B1F3A] dark:text-slate-100 flex items-center gap-1.5">
                      {activePreset === 'a4_pdf' ? (
                        <FileText className="w-4 h-4 text-rose-600" />
                      ) : (
                        <FileSpreadsheet className="w-4 h-4 text-blue-600" />
                      )}
                      {activePreset === 'a4_pdf'
                        ? isRtl
                          ? 'معاينة صفحة التحضير (A4 PDF للطباعة)'
                          : 'A4 PDF Print Sheet Preview'
                        : isRtl
                        ? 'معاينة مستند Word (.docx) القابل للتعديل'
                        : 'Editable Word (.docx) Preview'}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[10px] font-bold flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" />
                      {isRtl ? 'مطابق للتصدير النهائي' : 'Matches Final Export'}
                    </span>
                  </div>

                  {/* Miniature A4 Paper Card */}
                  <div className="bg-white text-slate-900 rounded-xl border border-slate-300 shadow-md p-5 sm:p-6 space-y-4">
                    {/* Official Top Header */}
                    <div className="pb-3 border-b-2 border-[#0B1F3A] flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-0.5">
                        <p className="text-[10px] font-extrabold text-[#A58032] uppercase tracking-wider">
                          {draftSchool || (isRtl ? 'خطة تحضير درس يومية معتمدة' : 'Official Daily Lesson Plan')}
                        </p>
                        <h3 className="text-base sm:text-lg font-extrabold text-[#0B1F3A]">
                          {draftTitle || project.title}
                        </h3>
                      </div>
                      <div className="text-[11px] text-slate-600 space-y-0.5 text-end">
                        {draftTeacher && (
                          <p className="font-bold text-[#0B1F3A]">
                            {isRtl ? 'المعلم: ' : 'Teacher: '}
                            {draftTeacher}
                          </p>
                        )}
                        <p>
                          {draftSubject} · {draftGrade} · {project.durationMinutes} {isRtl ? 'دقيقة' : 'min'}
                        </p>
                        {draftDate && <p className="font-mono text-[10px] text-slate-500">{draftDate}</p>}
                      </div>
                    </div>

                    {/* Objectives Summary */}
                    {objectives.length > 0 && (
                      <div className="space-y-1.5">
                        <h4 className="text-xs font-extrabold text-[#0B1F3A] flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-[#C6A253]" />
                          {isRtl ? `الأهداف التعليمية (${objectives.length})` : `Learning Objectives (${objectives.length})`}
                        </h4>
                        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-slate-700">
                          {objectives.slice(0, 6).map((obj, idx) => (
                            <li
                              key={obj.id || idx}
                              className="flex items-start gap-1.5 bg-slate-50 border border-slate-200/80 rounded-lg px-2.5 py-1.5"
                            >
                              <span className="font-mono font-bold text-[#A58032]">{idx + 1}.</span>
                              <span className="line-clamp-2">{obj.text}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Official Prep Rows or Timeline Table Preview */}
                    <div className="space-y-1.5">
                      <h4 className="text-xs font-extrabold text-[#0B1F3A]">
                        {isRtl
                          ? `جدول خطة التحضير (${prepRows.length || timelineBlocks.length} محاور)`
                          : `Lesson Preparation Table (${prepRows.length || timelineBlocks.length} sections)`}
                      </h4>
                      <div className="overflow-x-auto rounded-lg border border-slate-200">
                        <table className="w-full text-[11px] border-collapse">
                          <thead>
                            <tr className="bg-[#0B1F3A] text-white">
                              <th className="px-2.5 py-1.5 text-start font-bold">
                                {isRtl ? 'الهدف / المرحلة' : 'Objective / Phase'}
                              </th>
                              <th className="px-2.5 py-1.5 text-start font-bold">
                                {isRtl ? 'الاستراتيجية والأنشطة' : 'Method & Activities'}
                              </th>
                              <th className="px-2 py-1.5 text-center font-bold w-16">
                                {isRtl ? 'الزمن' : 'Time'}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {prepRows.length > 0
                              ? prepRows.slice(0, 5).map((row, rIdx) => (
                                  <tr key={row.id || rIdx} className={rIdx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                                    <td className="px-2.5 py-1.5 font-semibold text-[#0B1F3A] align-top">
                                      <p className="line-clamp-2">{row.objective}</p>
                                    </td>
                                    <td className="px-2.5 py-1.5 text-slate-600 align-top">
                                      <p className="line-clamp-2">
                                        {[row.method, row.stepsAndActivities].filter(Boolean).join(' — ')}
                                      </p>
                                    </td>
                                    <td className="px-2 py-1.5 text-center font-mono font-bold text-[#A58032] align-top">
                                      {row.minutes} {isRtl ? 'د' : 'm'}
                                    </td>
                                  </tr>
                                ))
                              : timelineBlocks.slice(0, 5).map((block, bIdx) => (
                                  <tr key={block.id || bIdx} className={bIdx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                                    <td className="px-2.5 py-1.5 font-semibold text-[#0B1F3A] align-top">
                                      {block.phase}
                                    </td>
                                    <td className="px-2.5 py-1.5 text-slate-600 align-top">
                                      <p className="line-clamp-2">
                                        {[block.strategy, block.teacherRole].filter(Boolean).join(' — ')}
                                      </p>
                                    </td>
                                    <td className="px-2 py-1.5 text-center font-mono font-bold text-[#A58032] align-top">
                                      {block.minutes} {isRtl ? 'د' : 'm'}
                                    </td>
                                  </tr>
                                ))}
                          </tbody>
                        </table>
                      </div>
                      {(prepRows.length > 5 || timelineBlocks.length > 5) && (
                        <p className="text-[10px] text-slate-400">
                          {isRtl
                            ? '+ باقي الصفوف والأنشطة والتقويم والواجب ستظهر بالكامل في الملف المُصدَّر.'
                            : '+ Remaining rows, assessment, and homework are fully included in the exported file.'}
                        </p>
                      )}
                    </div>

                    {/* Homework / Notes Footer */}
                    {(previewProject.lessonPlan?.homework?.task || (prepForm?.homeworkActivities?.length ?? 0) > 0) && (
                      <div className="pt-2 border-t border-slate-200 text-[11px] text-slate-600 flex items-start gap-2">
                        <span className="font-extrabold text-[#0B1F3A] shrink-0">
                          {isRtl ? 'الواجب المنزلي:' : 'Homework:'}
                        </span>
                        <span className="line-clamp-2">
                          {prepForm?.homeworkActivities?.[0] || previewProject.lessonPlan?.homework?.task}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Sticky Action Footer */}
        <div className="px-4 sm:px-6 py-3 bg-slate-50 dark:bg-slate-950/80 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-2 text-xs">
            {hasEdits ? (
              <span className="inline-flex items-center gap-1 text-[#A58032] dark:text-[#E5C87B] font-bold">
                <Check className="w-3.5 h-3.5" />
                {isRtl ? 'توجد تعديلات جاهزة للتطبيق والتصدير' : 'Edits ready to apply & export'}
              </span>
            ) : (
              <span className="text-slate-500 dark:text-slate-400">
                {isRtl ? 'جاهز للتصدير الفوري' : 'Ready for instant export'}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onUpdateProject && hasEdits && (
              <button
                type="button"
                disabled={exporting}
                onClick={handleSaveEditsOnly}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[#C6A253] disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5 text-[#A58032]" />
                <span>{isRtl ? 'حفظ التعديلات فقط' : 'Save Edits Only'}</span>
              </button>
            )}

            <button
              type="button"
              disabled={exporting}
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50"
            >
              {isRtl ? 'إغلاق' : 'Close'}
            </button>

            <button
              type="button"
              disabled={exporting || (activePreset === 'pptx_summary' ? !hasDeck : !hasPlan)}
              onClick={() => void handleExport()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-l from-[#0B1F3A] to-[#173B6B] hover:from-[#132E54] hover:to-[#1D4882] text-white text-xs font-extrabold border border-[#C6A253]/80 shadow-sm disabled:opacity-50"
            >
              {exporting ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#F3DFA6]" />
              ) : (
                <Download className="w-4 h-4 text-[#F3DFA6]" />
              )}
              <span>
                {exporting
                  ? isRtl
                    ? 'جارٍ التصدير...'
                    : 'Exporting...'
                  : activePreset === 'a4_pdf'
                  ? isRtl
                    ? 'تصدير A4 PDF الآن'
                    : 'Export A4 PDF Now'
                  : activePreset === 'word_docx'
                  ? isRtl
                    ? 'تصدير Word (.docx) الآن'
                    : 'Export Word (.docx) Now'
                  : isRtl
                  ? 'تصدير PowerPoint (.pptx) الآن'
                  : 'Export PowerPoint (.pptx) Now'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
