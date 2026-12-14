import React, { lazy, Suspense, useEffect, useState } from 'react';
import {
  BookMarked,
  BookOpen,
  Calendar,
  ChevronDown,
  Clock,
  FileText,
  Headphones,
  Layers,
  Loader2,
  PenLine,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type {
  AppLanguage,
  LessonProject,
  OfficialLessonPrepForm,
  OfficialPrepTableRow,
} from '../types/lesson';
import { getTodayLocalIsoDate, resolveOfficialPrepForm } from '../utils/officialPrepHelper';
import {
  applyLessonDurationToProject,
  clampLessonDuration,
  LESSON_DURATION_PRESETS,
  MAX_LESSON_DURATION,
  MIN_LESSON_DURATION,
  rebalanceOfficialPrepRows,
  rebalanceTimelineBlocks,
} from '../utils/lessonDurationHelper';
import { apiRegenerateItem } from '../services/apiClient';
import {
  getDocumentExportTemplate,
  isModernDocumentExportTemplate,
  loadLastModernExportTemplate,
  loadSavedDocumentExportTemplate,
  saveDocumentExportTemplate,
  type DocumentExportTemplateId,
} from '../services/documentExportTemplates';
import { LessonTaskReminderBar } from './LessonTaskReminderBar';
import { extractLessonPlanKeyConcepts } from '../utils/flashcardDeckBuilder';

const IslamicReferenceDrawer = lazy(() =>
  import('./IslamicReferenceDrawer').then((m) => ({ default: m.IslamicReferenceDrawer }))
);
const LessonAudioBriefingModal = lazy(() =>
  import('./LessonAudioBriefingModal').then((m) => ({ default: m.LessonAudioBriefingModal }))
);
const LessonPlanPrintView = lazy(() =>
  import('./LessonPlanPrintView').then((m) => ({ default: m.LessonPlanPrintView }))
);
const FlashcardReviewStudio = lazy(() =>
  import('./FlashcardReviewStudio').then((m) => ({ default: m.FlashcardReviewStudio }))
);

interface OfficialLessonPrepSheetProps {
  project: LessonProject;
  allProjects?: LessonProject[];
  lang: AppLanguage;
  teacherName?: string;
  schoolName?: string;
  schoolLogoUrl?: string;
  isDemoMode?: boolean;
  isOnline?: boolean;
  onUpdateProject: (updated: LessonProject) => void;
  onExportPdf?: () => void;
  onOpenAuditTab?: () => void;
  onNotify?: (message: string) => void;
}

const BLOOM_LEVELS = ['التذكر', 'الفهم', 'التطبيق', 'التحليل', 'التقويم', 'الإبداع'];

export const OfficialLessonPrepSheet: React.FC<OfficialLessonPrepSheetProps> = ({
  project,
  allProjects,
  lang,
  teacherName,
  schoolName,
  schoolLogoUrl,
  isDemoMode = false,
  isOnline = true,
  onUpdateProject,
  onExportPdf,
  onOpenAuditTab,
  onNotify,
}) => {
  const isRtl = lang === 'ar';
  const prep = resolveOfficialPrepForm(project, teacherName);
  const resolvedTeacherName = (prep.teacherName ?? teacherName ?? '').trim();
  const [viewMode, setViewMode] = useState<'edit' | 'study' | 'print'>('edit');
  const extractedPlanConceptsCount = extractLessonPlanKeyConcepts(project, lang).length;
  const [downloadingDocx, setDownloadingDocx] = useState(false);
  const [regenRowId, setRegenRowId] = useState<string | null>(null);
  const [refDrawerOpen, setRefDrawerOpen] = useState(false);
  const [refTargetRowIdx, setRefTargetRowIdx] = useState<number>(0);
  const [audioModalOpen, setAudioModalOpen] = useState(false);
  const [durationDraft, setDurationDraft] = useState<string>(String(prep.durationMinutes));
  const [expandedMobileRows, setExpandedMobileRows] = useState<Record<number, boolean>>({ 0: true });
  const [exportTemplate, setExportTemplate] = useState<DocumentExportTemplateId>(() =>
    loadSavedDocumentExportTemplate()
  );

  const toggleMobileRow = (idx: number) => {
    setExpandedMobileRows((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const allMobileRowsExpanded =
    prep.rows.length > 0 && prep.rows.every((_, idx) => Boolean(expandedMobileRows[idx]));

  const handleToggleAllMobileRows = () => {
    if (allMobileRowsExpanded) {
      setExpandedMobileRows({});
    } else {
      const next: Record<number, boolean> = {};
      prep.rows.forEach((_, idx) => {
        next[idx] = true;
      });
      setExpandedMobileRows(next);
    }
  };

  const handleSelectExportFamily = (family: 'classic' | 'modern') => {
    const nextId: DocumentExportTemplateId =
      family === 'classic' ? 'official_classic' : loadLastModernExportTemplate();
    setExportTemplate(nextId);
    saveDocumentExportTemplate(nextId);
  };

  useEffect(() => {
    setDurationDraft(String(prep.durationMinutes));
  }, [prep.durationMinutes]);

  const totalMinutes = prep.rows.reduce((sum, r) => sum + (Number(r.minutes) || 0), 0);
  const timingMatches = totalMinutes === prep.durationMinutes;

  const commitPrep = (nextPrep: OfficialLessonPrepForm) => {
    if (!project.lessonPlan) return;
    onUpdateProject({
      ...project,
      durationMinutes: nextPrep.durationMinutes,
      lessonPlan: {
        ...project.lessonPlan,
        officialPrepForm: nextPrep,
      },
    });
  };

  const applyApprovedDuration = (rawMinutes: number) => {
    const nextDuration = clampLessonDuration(rawMinutes, prep.durationMinutes);
    setDurationDraft(String(nextDuration));
    const updated = applyLessonDurationToProject(project, nextDuration);
    onUpdateProject(updated);
    onNotify?.(
      isRtl
        ? `تم اعتماد مدة الدرس (${nextDuration} دقيقة) وإعادة احتساب أوقات جدول التحضير تلقائيًا.`
        : `Approved lesson duration set to ${nextDuration} min and preparation timings recalculated automatically.`
    );
  };

  const handleAutoRebalanceToApproved = () => {
    if (!project.lessonPlan) return;
    const target = clampLessonDuration(prep.durationMinutes);
    const rebalancedRows = rebalanceOfficialPrepRows(prep.rows, target);
    const nextTimeline = project.lessonPlan.timeline?.length
      ? rebalanceTimelineBlocks(project.lessonPlan.timeline, target)
      : project.lessonPlan.timeline;
    onUpdateProject({
      ...project,
      durationMinutes: target,
      lessonPlan: {
        ...project.lessonPlan,
        timeline: nextTimeline,
        officialPrepForm: {
          ...prep,
          durationMinutes: target,
          rows: rebalancedRows,
        },
      },
      ...(project.qualityAudit
        ? { qualityAudit: { ...project.qualityAudit, timingValid: true } }
        : {}),
    });
    onNotify?.(
      isRtl
        ? `تم توزيع أوقات التحضير تلقائيًا لتطابق ${target} دقيقة بدقة.`
        : `Automatically rebalanced preparation rows to match ${target} min.`
    );
  };

  const handleAdoptRowSumAsDuration = () => {
    if (!project.lessonPlan) return;
    const adopted = clampLessonDuration(totalMinutes, prep.durationMinutes);
    const alignedRows =
      adopted === totalMinutes ? prep.rows : rebalanceOfficialPrepRows(prep.rows, adopted);
    const nextTimeline = project.lessonPlan.timeline?.length
      ? rebalanceTimelineBlocks(project.lessonPlan.timeline, adopted)
      : project.lessonPlan.timeline;
    setDurationDraft(String(adopted));
    onUpdateProject({
      ...project,
      durationMinutes: adopted,
      lessonPlan: {
        ...project.lessonPlan,
        timeline: nextTimeline,
        officialPrepForm: {
          ...prep,
          durationMinutes: adopted,
          rows: alignedRows,
        },
      },
      ...(project.qualityAudit
        ? { qualityAudit: { ...project.qualityAudit, timingValid: true } }
        : {}),
    });
    onNotify?.(
      isRtl
        ? `تم اعتماد مجموع أوقات الجدول (${adopted} دقيقة) كمدة رسمية للدرس.`
        : `Adopted row total (${adopted} min) as the official lesson duration.`
    );
  };

  const updateRow = (idx: number, patch: Partial<OfficialPrepTableRow>) => {
    const nextRows = prep.rows.map((r, i) => (i === idx ? { ...r, ...patch } : r));
    commitPrep({ ...prep, rows: nextRows });
  };

  const addRow = () => {
    const nextRow: OfficialPrepTableRow = {
      id: `prep_row_${Date.now()}`,
      objective: '',
      bloomLevel: 'الفهم',
      method: 'الحوار والمناقشة',
      stepsAndActivities: '',
      examplesAndCitations: '',
      aidsAndDocuments: 'الكتاب المدرسي، السبورة',
      minutes: 5,
      assessment: '',
    };
    commitPrep({ ...prep, rows: [...prep.rows, nextRow] });
  };

  const removeRow = (idx: number) => {
    if (prep.rows.length <= 1) return;
    commitPrep({ ...prep, rows: prep.rows.filter((_, i) => i !== idx) });
  };

  const handleRegenRow = async (row: OfficialPrepTableRow, idx: number) => {
    if (isDemoMode || !isOnline) return;
    setRegenRowId(row.id || String(idx));
    try {
      const res = await apiRegenerateItem<OfficialPrepTableRow>({
        elementType: 'prep_row',
        currentItem: row,
        instruction: isRtl
          ? 'طوّر هذا الصف وفق البرومبت المعتمد: هدف سلوكي قابل للقياس متوائم مع مستوى بلوم، خطوات عملية بالنهج البنائي وتنويع وتمايز، استشهادات دقيقة من الكتاب المدرسي، وتقويم يقيس الهدف نفسه.'
          : 'Refine this preparation row with Bloom alignment, constructivist activities, differentiation, accurate citations, and aligned assessment.',
        lessonContext: {
          title: prep.lessonTitle || project.title,
          subject: prep.subject || project.subject,
          grade: prep.grade || project.grade,
          language: project.language,
          summary: project.analysis?.summary,
        },
      });
      updateRow(idx, { ...res.regeneratedItem, id: row.id });
      onNotify?.(isRtl ? `تم تحديث الصف رقم (${idx + 1}) وفق النموذج المعتمد.` : `Updated row #${idx + 1}.`);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : isRtl ? 'تعذر إعادة صياغة الصف.' : 'Failed to regenerate row.');
    } finally {
      setRegenRowId(null);
    }
  };

  const handleDownloadWord = async () => {
    setDownloadingDocx(true);
    try {
      const activeTpl = getDocumentExportTemplate(exportTemplate);
      const { exportLessonPlanDocxDirect } = await import('../services/lessonPlanDocxExporter');
      await exportLessonPlanDocxDirect(project, {
        teacherName: resolvedTeacherName,
        schoolName,
        templateId: exportTemplate,
      });
      onNotify?.(
        isRtl
          ? `تم إنشاء وتحميل ملف تحضير الدرس مباشرة بصيغة Word (.docx) بقالب «${activeTpl.nameAr}» وجاهزًا للطباعة.`
          : `Exported Microsoft Word (.docx) lesson plan directly using "${activeTpl.nameEn}" template.`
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
      setDownloadingDocx(false);
    }
  };

  const handleJumpToTarget = (target: 'meta' | 'rows' | 'closing' | 'schedule' | 'audit') => {
    if (target === 'audit') {
      onOpenAuditTab?.();
      return;
    }
    const elId =
      target === 'meta'
        ? 'official-prep-meta'
        : target === 'rows'
        ? 'official-prep-rows'
        : 'official-prep-closing';
    document.getElementById(elId)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  if (viewMode === 'study') {
    return (
      <Suspense
        fallback={
          <div className="flex items-center justify-center py-16 text-sm font-bold text-[#0B1F3A] dark:text-slate-200 gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-[#C6A253]" />
            <span>
              {isRtl
                ? 'جارٍ تجهيز بطاقات المفاهيم من خطة الدرس...'
                : 'Loading lesson-plan flashcard study mode...'}
            </span>
          </div>
        }
      >
        <FlashcardReviewStudio
          project={project}
          lang={lang}
          schoolName={schoolName}
          initialFilter={extractedPlanConceptsCount > 0 ? 'lesson_plan_concept' : 'all'}
          onExitStudyMode={() => setViewMode('edit')}
          onUpdateProject={onUpdateProject}
          onNotify={onNotify}
        />
      </Suspense>
    );
  }

  if (viewMode === 'print') {
    return (
      <Suspense
        fallback={
          <div className="flex items-center justify-center py-16 text-sm font-bold text-[#0B1F3A] dark:text-slate-200 gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-[#C6A253]" />
            <span>{isRtl ? 'جارٍ تجهيز معاينة الطباعة...' : 'Preparing print layout...'}</span>
          </div>
        }
      >
        <LessonPlanPrintView
          project={project}
          lang={lang}
          teacherName={resolvedTeacherName}
          schoolName={schoolName}
          schoolLogoUrl={schoolLogoUrl}
          onExitPrintView={() => setViewMode('edit')}
          onNotify={onNotify}
        />
      </Suspense>
    );
  }

  return (
    <div className="space-y-5">
      {/* Task Reminder & Educational Calendar Alert Bar */}
      <LessonTaskReminderBar
        project={project}
        allProjects={allProjects}
        lang={lang}
        onUpdateSchedule={(nextSchedule) =>
          onUpdateProject({
            ...project,
            scheduledSession: nextSchedule,
          })
        }
        onJumpToSection={handleJumpToTarget}
        onNotify={onNotify}
      />

      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-xs">
      {/* Official Sheet Header Banner */}
      <div className="bg-[#0B1F3A] text-white px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <BookOpen className="w-5 h-5 text-[#D8BA75] shrink-0" />
          <div>
            <h2 className="text-base font-extrabold">
              {isRtl ? 'نموذج تحضير الدرس المعتمد (النهج البنائي وتصنيف بلوم)' : 'Approved Official Lesson Preparation Form'}
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              {isRtl
                ? 'أهداف الدرس ← الطريقة ← الخطوات والأنشطة ← الأمثلة والقصص والاستشهادات ← الوسائل والمستندات ← الوقت ← التقويم'
                : 'Objectives → Method → Steps & Activities → Examples & Citations → Aids → Time → Assessment'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <div
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold font-mono-num ${
              timingMatches ? 'bg-emerald-900/50 text-emerald-200 border border-emerald-400/30' : 'bg-amber-900/50 text-amber-200 border border-amber-400/30'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>
              {totalMinutes} / {prep.durationMinutes} {isRtl ? 'دقيقة' : 'min'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setAudioModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#C6A253] text-[#0B1F3A] text-xs font-extrabold hover:bg-[#d5b365] transition-colors"
            title={isRtl ? 'تحويل خطة التحضير إلى ملف صوتي للاستماع أثناء التنقل' : 'Convert prep plan to downloadable TTS audio'}
          >
            <Headphones className="w-3.5 h-3.5" />
            <span>{isRtl ? 'تحضير صوتي (TTS)' : 'Audio Prep (TTS)'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setRefTargetRowIdx(0);
              setRefDrawerOpen(true);
            }}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 text-white text-xs font-semibold hover:bg-white/20 transition-colors"
          >
            <BookMarked className="w-3.5 h-3.5 text-[#D8BA75]" />
            <span>{isRtl ? 'مكتبة النصوص الشرعية' : 'Islamic References'}</span>
          </button>

          {/* Quick Document Export Template Toggle: Official Classic vs Modern Colorful */}
          <div
            role="group"
            aria-label={isRtl ? 'قالب تصدير Word و PDF' : 'Word & PDF Export Template'}
            className="inline-flex items-center p-0.5 rounded-lg bg-white/10 border border-white/15"
          >
            <button
              type="button"
              onClick={() => handleSelectExportFamily('classic')}
              className={`px-2.5 py-1.5 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 ${
                !isModernDocumentExportTemplate(exportTemplate)
                  ? 'bg-[#F8F3E6] text-[#0B1F3A] shadow-xs'
                  : 'text-slate-200 hover:text-white'
              }`}
            >
              {isRtl ? 'رسمي كلاسيكي' : 'Classic'}
            </button>
            <button
              type="button"
              onClick={() => handleSelectExportFamily('modern')}
              className={`px-2.5 py-1.5 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 ${
                isModernDocumentExportTemplate(exportTemplate)
                  ? 'bg-[#0F766E] text-white shadow-xs'
                  : 'text-slate-200 hover:text-white'
              }`}
            >
              {isRtl ? 'عصري ملوّن' : 'Modern Color'}
            </button>
          </div>

          <button
            type="button"
            disabled={downloadingDocx}
            onClick={() => void handleDownloadWord()}
            title={
              isRtl
                ? `تصدير خطة الدرس بصيغة Word (.docx) — ${getDocumentExportTemplate(exportTemplate).nameAr}`
                : `Export lesson plan as Word (.docx) — ${getDocumentExportTemplate(exportTemplate).nameEn}`
            }
            className="flex items-center gap-2 px-3.5 py-2 rounded-lg border-2 border-[#E5C87B]/85 bg-[#2B579A] hover:bg-[#1E4378] text-white text-xs font-extrabold disabled:opacity-60 transition-all shadow-sm ring-2 ring-[#C6A253]/25 whitespace-nowrap shrink-0"
          >
            {downloadingDocx ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5 text-[#F3DFA6]" />}
            <span>
              {downloadingDocx
                ? isRtl
                  ? 'جارٍ تصدير Word...'
                  : 'Exporting Word...'
                : isRtl
                ? 'تصدير Word'
                : 'Export Word'}
            </span>
            <span className="px-1.5 py-0.5 rounded bg-white/15 border border-white/25 text-[10px] font-mono font-extrabold tracking-wider uppercase text-[#F3DFA6]">
              .DOCX
            </span>
          </button>

          {/* Dedicated Mode Switcher: Edit Plan · Study Flashcards · Print & PDF */}
          <div
            role="group"
            aria-label={isRtl ? 'وضع عرض خطة الدرس' : 'Lesson Plan View Mode'}
            className="inline-flex items-center p-0.5 rounded-lg bg-white/10 border border-[#D8BA75]/45"
          >
            <button
              type="button"
              onClick={() => setViewMode('edit')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white text-[#0B1F3A] text-[11px] font-extrabold shadow-xs whitespace-nowrap shrink-0"
            >
              <PenLine className="w-3 h-3" />
              <span>{isRtl ? 'التحرير' : 'Edit'}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('study')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[#F3DFA6] hover:bg-white/15 text-[11px] font-extrabold transition-colors whitespace-nowrap shrink-0 tabular-nums"
              title={
                isRtl
                  ? 'وضع دراسة تفاعلي ببطاقات المفاهيم المستخلصة مباشرة من خطة الدرس'
                  : 'Interactive flashcard study mode using key concepts extracted from this lesson plan'
              }
            >
              <Layers className="w-3 h-3" />
              <span>
                {isRtl
                  ? `بطاقات المفاهيم${extractedPlanConceptsCount > 0 ? ` (${extractedPlanConceptsCount})` : ''}`
                  : `Study Cards${extractedPlanConceptsCount > 0 ? ` (${extractedPlanConceptsCount})` : ''}`}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('print')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[#F3DFA6] hover:bg-white/15 text-[11px] font-extrabold transition-colors whitespace-nowrap shrink-0"
              title={isRtl ? 'معاينة طباعة A4 مع تخصيص الترويسة والتذييل وتصدير PDF' : 'A4 print layout with custom header, footer, and PDF export'}
            >
              <Printer className="w-3 h-3" />
              <span>{isRtl ? 'الطباعة و PDF' : 'Print & PDF'}</span>
            </button>
          </div>

          {onExportPdf && (
            <button
              type="button"
              onClick={onExportPdf}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 text-white text-xs font-semibold hover:bg-white/20 transition-colors whitespace-nowrap"
              title={isRtl ? 'خيارات التصدير المتقدمة والعلامة المائية وملخص الدرس PDF' : 'Advanced PDF export options, watermark, and lesson summary'}
            >
              <FileText className="w-3.5 h-3.5 text-[#D8BA75]" />
              <span>{isRtl ? 'خيارات PDF متقدمة' : 'Advanced PDF'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Top Metadata Block (البيانات العلوية) */}
      <div id="official-prep-meta" className="p-5 bg-[#FFFDF8] border-b border-[#C6A253]/30 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-[#A58032] mb-1">
              {isRtl ? 'المادة' : 'Subject'}
            </label>
            <input
              type="text"
              value={prep.subject}
              onChange={(e) => commitPrep({ ...prep, subject: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#0B1F3A]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#A58032] mb-1">
              {isRtl ? 'عنوان الدرس' : 'Lesson Title'}
            </label>
            <input
              type="text"
              value={prep.lessonTitle}
              onChange={(e) => commitPrep({ ...prep, lessonTitle: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#0B1F3A]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#A58032] mb-1">
              {isRtl ? 'الصف' : 'Grade'}
            </label>
            <input
              type="text"
              value={prep.grade}
              onChange={(e) => commitPrep({ ...prep, grade: e.target.value })}
              placeholder={isRtl ? 'يُحدد وفق الصف الدراسي' : 'Grade'}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#0B1F3A]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="block text-[11px] font-bold text-[#A58032]">
                {isRtl ? 'التاريخ (قابل للتعديل)' : 'Date (Editable)'}
              </label>
              <button
                type="button"
                onClick={() => commitPrep({ ...prep, date: getTodayLocalIsoDate() })}
                className="text-[10px] font-bold text-[#0B1F3A] dark:text-[#E5C87B] hover:underline no-print"
              >
                {isRtl ? 'تاريخ اليوم' : 'Today'}
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={prep.date}
                onChange={(e) => commitPrep({ ...prep, date: e.target.value })}
                placeholder={getTodayLocalIsoDate()}
                className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-mono-num tabular-nums text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#0B1F3A]"
              />
              <label
                title={isRtl ? 'اختيار تاريخ من التقويم' : 'Pick date from calendar'}
                className="relative shrink-0 w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-center text-[#A58032] hover:border-[#0B1F3A] cursor-pointer no-print"
              >
                <Calendar className="w-4 h-4 pointer-events-none" />
                <input
                  type="date"
                  value={/^\d{4}-\d{2}-\d{2}$/.test(prep.date.trim()) ? prep.date.trim() : getTodayLocalIsoDate()}
                  onChange={(e) => {
                    if (e.target.value) {
                      commitPrep({ ...prep, date: e.target.value });
                    }
                  }}
                  aria-label={isRtl ? 'اختيار التاريخ من التقويم' : 'Pick date from calendar'}
                  className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                />
              </label>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-[#A58032] mb-1">
              {isRtl ? 'اسم المعلم / المعلمة (يظهر في التحضير المُصدَّر)' : 'Teacher Name (Shown in Exports)'}
            </label>
            <input
              type="text"
              value={prep.teacherName ?? teacherName ?? ''}
              onChange={(e) => commitPrep({ ...prep, teacherName: e.target.value })}
              placeholder={isRtl ? 'أدخل اسم المعلم...' : 'Enter teacher name...'}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#0B1F3A]"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
              {isRtl ? 'مستوى التفكير (تصنيف بلوم)' : 'Thinking Level (Bloom Taxonomy)'}
            </label>
            <input
              type="text"
              value={prep.thinkingLevel}
              onChange={(e) => commitPrep({ ...prep, thinkingLevel: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#0B1F3A]"
            />
          </div>
          <div className="space-y-2">
            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
              {isRtl ? 'مدة الدرس المعتمدة (تُحتسب تلقائيًا داخل الجدول)' : 'Approved Lesson Duration (Auto-Recalculates)'}
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={MIN_LESSON_DURATION}
                max={MAX_LESSON_DURATION}
                value={durationDraft}
                onChange={(e) => setDurationDraft(e.target.value)}
                onBlur={() => {
                  const parsed = Number(durationDraft);
                  if (Number.isFinite(parsed) && parsed >= MIN_LESSON_DURATION) {
                    if (Math.round(parsed) !== prep.durationMinutes) {
                      applyApprovedDuration(parsed);
                    } else {
                      setDurationDraft(String(prep.durationMinutes));
                    }
                  } else {
                    setDurationDraft(String(prep.durationMinutes));
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const parsed = Number(durationDraft);
                    if (Number.isFinite(parsed) && parsed > 0) {
                      applyApprovedDuration(parsed);
                    }
                  }
                }}
                className="w-24 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono-num tabular-nums font-bold text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#0B1F3A]"
              />
              <button
                type="button"
                onClick={() => applyApprovedDuration(Number(durationDraft) || prep.durationMinutes)}
                className="no-print px-3 py-2 rounded-lg bg-[#0B1F3A] text-white text-[11px] font-bold hover:bg-[#132C4E] transition-colors whitespace-nowrap"
              >
                {isRtl ? 'تطبيق وتوزيع' : 'Apply & Scale'}
              </button>
            </div>
            <div className="no-print flex flex-wrap items-center gap-1">
              {LESSON_DURATION_PRESETS.map((min) => (
                <button
                  key={min}
                  type="button"
                  onClick={() => applyApprovedDuration(min)}
                  className={`px-2 py-1 rounded text-[11px] font-mono-num tabular-nums font-bold border transition-colors ${
                    prep.durationMinutes === min
                      ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#C6A253]'
                  }`}
                >
                  {min}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Mandatory 7-Column Official Preparation Table (Mobile Cards on <md, Full Table on md+ & Print) */}
      <div id="official-prep-rows">
        {/* Mobile Collapsible Phase Cards (<md, hidden in print) */}
        <div className="md:hidden print:hidden p-4 space-y-3 bg-[#F7F9FC] dark:bg-slate-950/60">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
                {isRtl
                  ? `بطاقات خطوات التحضير (${prep.rows.length})`
                  : `Prep Phase Cards (${prep.rows.length})`}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isRtl
                  ? 'انقر على أي بطاقة لتعديل تفاصيلها دون تمرير أفقي'
                  : 'Tap any phase card to edit vertically'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleToggleAllMobileRows}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold text-[#0B1F3A] dark:text-slate-100"
            >
              {allMobileRowsExpanded
                ? isRtl
                  ? 'طي الكل'
                  : 'Collapse All'
                : isRtl
                ? 'فتح الكل'
                : 'Expand All'}
            </button>
          </div>

          <div className="space-y-2.5">
            {prep.rows.map((row, idx) => {
              const isOpen = Boolean(expandedMobileRows[idx]);
              return (
                <div
                  key={row.id || `mobile-row-${idx}`}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs"
                >
                  <button
                    type="button"
                    onClick={() => toggleMobileRow(idx)}
                    className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-start hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num text-[11px] font-extrabold text-[#A58032]">
                          #{idx + 1}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[#FFFDF8] dark:bg-slate-800 border border-[#C6A253]/40 text-[10px] font-bold text-[#0B1F3A] dark:text-slate-200">
                          {row.bloomLevel || BLOOM_LEVELS[0]}
                        </span>
                        <span className="font-mono-num tabular-nums text-[11px] font-bold text-slate-600 dark:text-slate-300">
                          {row.minutes} {isRtl ? 'د' : 'm'}
                        </span>
                      </div>
                      <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100 line-clamp-2">
                        {row.objective || (isRtl ? 'هدف تعليمي جديد...' : 'New lesson objective...')}
                      </p>
                    </div>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                        isOpen ? 'rotate-180 text-[#0B1F3A] dark:text-white' : ''
                      }`}
                    />
                  </button>

                  {isOpen && (
                    <div className="px-3.5 pb-4 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                      {/* Quick Row Controls: Bloom + Minutes + Actions */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
                        <div className="flex items-center gap-2">
                          <select
                            value={row.bloomLevel}
                            onChange={(e) => updateRow(idx, { bloomLevel: e.target.value })}
                            aria-label={isRtl ? 'مستوى بلوم' : 'Bloom Level'}
                            className="px-2 py-1 rounded-lg border border-[#C6A253]/50 bg-[#FFFDF8] dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100"
                          >
                            {!BLOOM_LEVELS.includes(row.bloomLevel) && row.bloomLevel && (
                              <option value={row.bloomLevel}>{row.bloomLevel}</option>
                            )}
                            {BLOOM_LEVELS.map((lvl) => (
                              <option key={lvl} value={lvl}>
                                {lvl}
                              </option>
                            ))}
                          </select>

                          <div className="inline-flex items-center gap-1">
                            <input
                              type="number"
                              min={1}
                              max={120}
                              value={row.minutes}
                              onChange={(e) =>
                                updateRow(idx, { minutes: Math.max(1, Number(e.target.value) || 1) })
                              }
                              aria-label={isRtl ? 'الوقت بالدقائق' : 'Minutes'}
                              className="w-14 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-center font-mono-num font-bold text-xs text-[#0B1F3A] dark:text-slate-100 bg-white dark:bg-slate-900"
                            />
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              {isRtl ? 'دقيقة' : 'min'}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setRefTargetRowIdx(idx);
                              setRefDrawerOpen(true);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#C6A253]/50 bg-[#FFFDF8] dark:bg-slate-800 text-[11px] font-bold text-[#A58032]"
                          >
                            <BookMarked className="w-3 h-3" />
                            <span>{isRtl ? '+ نص شرعي' : '+ Citation'}</span>
                          </button>

                          {!isDemoMode && isOnline && (
                            <button
                              type="button"
                              disabled={regenRowId === (row.id || String(idx))}
                              onClick={() => void handleRegenRow(row, idx)}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-[#0B1F3A] dark:hover:text-white disabled:opacity-50"
                              title={isRtl ? 'إعادة صياغة الصف' : 'Regenerate row'}
                            >
                              {regenRowId === (row.id || String(idx)) ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <RefreshCw className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}

                          {prep.rows.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeRow(idx)}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-red-600"
                              title={isRtl ? 'حذف الصف' : 'Remove row'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* 1. Objective */}
                      <label className="block space-y-1">
                        <span className="text-[11px] font-extrabold text-[#0B1F3A] dark:text-slate-200">
                          {isRtl ? 'أهداف الدرس' : 'Lesson Objective'}
                        </span>
                        <textarea
                          rows={3}
                          value={row.objective}
                          onChange={(e) => updateRow(idx, { objective: e.target.value })}
                          className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100 leading-relaxed focus:outline-none focus:border-[#0B1F3A] bg-white dark:bg-slate-950"
                        />
                      </label>

                      {/* 2. Method */}
                      <label className="block space-y-1">
                        <span className="text-[11px] font-extrabold text-[#0B1F3A] dark:text-slate-200">
                          {isRtl ? 'الطريقة' : 'Teaching Method'}
                        </span>
                        <textarea
                          rows={2}
                          value={row.method}
                          onChange={(e) => updateRow(idx, { method: e.target.value })}
                          className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 leading-relaxed focus:outline-none focus:border-[#0B1F3A] bg-white dark:bg-slate-950"
                        />
                      </label>

                      {/* 3. Steps & Activities */}
                      <label className="block space-y-1">
                        <span className="text-[11px] font-extrabold text-[#0B1F3A] dark:text-slate-200">
                          {isRtl ? 'الخطوات والأنشطة' : 'Steps & Activities'}
                        </span>
                        <textarea
                          rows={4}
                          value={row.stepsAndActivities}
                          onChange={(e) => updateRow(idx, { stepsAndActivities: e.target.value })}
                          className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 leading-relaxed focus:outline-none focus:border-[#0B1F3A] bg-white dark:bg-slate-950"
                        />
                      </label>

                      {/* 4. Examples & Citations */}
                      <label className="block space-y-1">
                        <span className="text-[11px] font-extrabold text-[#0B1F3A] dark:text-slate-200">
                          {isRtl ? 'الأمثلة والقصص والاستشهادات' : 'Examples, Stories & Citations'}
                        </span>
                        <textarea
                          rows={3}
                          value={row.examplesAndCitations}
                          onChange={(e) => updateRow(idx, { examplesAndCitations: e.target.value })}
                          className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 leading-relaxed focus:outline-none focus:border-[#0B1F3A] bg-white dark:bg-slate-950"
                        />
                      </label>

                      {/* 5. Aids & Documents */}
                      <label className="block space-y-1">
                        <span className="text-[11px] font-extrabold text-[#0B1F3A] dark:text-slate-200">
                          {isRtl ? 'الوسائل والمستندات' : 'Aids & Documents'}
                        </span>
                        <textarea
                          rows={2}
                          value={row.aidsAndDocuments}
                          onChange={(e) => updateRow(idx, { aidsAndDocuments: e.target.value })}
                          className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 leading-relaxed focus:outline-none focus:border-[#0B1F3A] bg-white dark:bg-slate-950"
                        />
                      </label>

                      {/* 6. Assessment */}
                      <label className="block space-y-1">
                        <span className="text-[11px] font-extrabold text-[#0B1F3A] dark:text-slate-200">
                          {isRtl ? 'التقويم' : 'Assessment'}
                        </span>
                        <textarea
                          rows={3}
                          value={row.assessment}
                          onChange={(e) => updateRow(idx, { assessment: e.target.value })}
                          className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 leading-relaxed focus:outline-none focus:border-[#0B1F3A] bg-white dark:bg-slate-950"
                        />
                      </label>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Mobile Total Time & Add Row Card */}
          <div className="rounded-xl border border-[#C6A253]/50 bg-[#F8F3E6] dark:bg-amber-950/30 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
                {isRtl ? 'مجموع أوقات التحضير' : 'Total Prep Time'}
              </span>
              <span
                className={`font-mono-num tabular-nums text-sm font-extrabold ${
                  timingMatches
                    ? 'text-emerald-800 dark:text-emerald-200'
                    : 'text-amber-700 dark:text-amber-300'
                }`}
              >
                {totalMinutes} / {prep.durationMinutes} {isRtl ? 'د' : 'm'}
              </span>
            </div>

            {!timingMatches && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleAutoRebalanceToApproved}
                  className="px-2.5 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-[11px] font-bold"
                >
                  {isRtl ? `توزيع على ${prep.durationMinutes} د` : `Balance to ${prep.durationMinutes}m`}
                </button>
                <button
                  type="button"
                  onClick={handleAdoptRowSumAsDuration}
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-[#C6A253] text-[#0B1F3A] dark:text-slate-100 text-[11px] font-bold"
                >
                  {isRtl ? `اعتماد ${totalMinutes} د` : `Use ${totalMinutes}m`}
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                const nextIdx = prep.rows.length;
                addRow();
                setExpandedMobileRows((prev) => ({ ...prev, [nextIdx]: true }));
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-[#C6A253] text-xs font-bold text-[#0B1F3A] dark:text-slate-100"
            >
              <Plus className="w-3.5 h-3.5 text-[#A58032]" />
              <span>{isRtl ? 'إضافة هدف / صف جديد' : 'Add New Objective Row'}</span>
            </button>
          </div>
        </div>

        {/* Desktop & Print 7-Column Official Table */}
        <div className="hidden md:block print:block overflow-x-auto">
        <table className="w-full text-xs border-collapse min-w-[1040px]">
          <thead>
            <tr className="bg-[#0B1F3A] text-white">
              <th className="p-3 text-start font-bold border border-[#1B3358] w-[16%]">
                {isRtl ? 'أهداف الدرس' : 'Lesson Objectives'}
              </th>
              <th className="p-3 text-start font-bold border border-[#1B3358] w-[11%]">
                {isRtl ? 'الطريقة' : 'Method'}
              </th>
              <th className="p-3 text-start font-bold border border-[#1B3358] w-[24%]">
                {isRtl ? 'الخطوات والأنشطة' : 'Steps & Activities'}
              </th>
              <th className="p-3 text-start font-bold border border-[#1B3358] w-[18%]">
                {isRtl ? 'الأمثلة والقصص والاستشهادات' : 'Examples, Stories & Citations'}
              </th>
              <th className="p-3 text-start font-bold border border-[#1B3358] w-[11%]">
                {isRtl ? 'الوسائل والمستندات' : 'Aids & Documents'}
              </th>
              <th className="p-3 text-center font-bold border border-[#1B3358] w-[6%]">
                {isRtl ? 'الوقت' : 'Time'}
              </th>
              <th className="p-3 text-start font-bold border border-[#1B3358] w-[14%]">
                {isRtl ? 'التقويم' : 'Assessment'}
              </th>
            </tr>
          </thead>
          <tbody>
            {prep.rows.map((row, idx) => (
              <tr key={row.id || idx} className={idx % 2 === 1 ? 'bg-[#F7F9FC]/70 align-top' : 'bg-white dark:bg-slate-900 align-top'}>
                {/* 1. أهداف الدرس */}
                <td className="p-2.5 border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono-num text-[11px] font-extrabold text-[#A58032]">
                      #{idx + 1}
                    </span>
                    <select
                      value={row.bloomLevel}
                      onChange={(e) => updateRow(idx, { bloomLevel: e.target.value })}
                      className="px-1.5 py-0.5 rounded border border-[#C6A253]/50 bg-[#FFFDF8] text-[10px] font-bold text-[#0B1F3A] dark:text-slate-100"
                      title={isRtl ? 'مستوى التفكير وفق تصنيف بلوم' : 'Bloom Taxonomy Level'}
                    >
                      {!BLOOM_LEVELS.includes(row.bloomLevel) && row.bloomLevel && (
                        <option value={row.bloomLevel}>{row.bloomLevel}</option>
                      )}
                      {BLOOM_LEVELS.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {lvl}
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-0.5 no-print">
                      {!isDemoMode && isOnline && (
                        <button
                          type="button"
                          disabled={regenRowId === (row.id || String(idx))}
                          onClick={() => void handleRegenRow(row, idx)}
                          className="text-slate-400 hover:text-[#0B1F3A] dark:hover:text-white p-0.5 disabled:opacity-50"
                          title={isRtl ? 'إعادة صياغة هذا الصف وفق البرومبت المعتمد' : 'Regenerate row'}
                        >
                          {regenRowId === (row.id || String(idx)) ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3 h-3" />
                          )}
                        </button>
                      )}
                      {prep.rows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeRow(idx)}
                          className="text-slate-300 hover:text-red-600 p-0.5"
                          title={isRtl ? 'حذف الصف' : 'Remove row'}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                  <textarea
                    rows={4}
                    value={row.objective}
                    onChange={(e) => updateRow(idx, { objective: e.target.value })}
                    className="w-full p-2 rounded border border-slate-200 dark:border-slate-800 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100 leading-relaxed focus:outline-none focus:border-[#0B1F3A] bg-white dark:bg-slate-900"
                  />
                </td>

                {/* 2. الطريقة */}
                <td className="p-2.5 border border-slate-200 dark:border-slate-800">
                  <textarea
                    rows={5}
                    value={row.method}
                    onChange={(e) => updateRow(idx, { method: e.target.value })}
                    className="w-full p-2 rounded border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 leading-relaxed focus:outline-none focus:border-[#0B1F3A] bg-white dark:bg-slate-900"
                  />
                </td>

                {/* 3. الخطوات والأنشطة */}
                <td className="p-2.5 border border-slate-200 dark:border-slate-800">
                  <textarea
                    rows={6}
                    value={row.stepsAndActivities}
                    onChange={(e) => updateRow(idx, { stepsAndActivities: e.target.value })}
                    className="w-full p-2 rounded border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 leading-relaxed focus:outline-none focus:border-[#0B1F3A] bg-white dark:bg-slate-900"
                  />
                </td>

                {/* 4. الأمثلة والقصص والاستشهادات */}
                <td className="p-2.5 border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="flex items-center justify-end no-print">
                    <button
                      type="button"
                      onClick={() => {
                        setRefTargetRowIdx(idx);
                        setRefDrawerOpen(true);
                      }}
                      className="inline-flex items-center gap-1 text-[10.5px] font-bold text-[#A58032] hover:text-[#0B1F3A] dark:hover:text-white"
                      title={isRtl ? 'إدراج آية قرآنية أو حديث شريف في هذا الصف' : 'Insert Quranic verse or Hadith'}
                    >
                      <BookMarked className="w-3 h-3" />
                      <span>{isRtl ? '+ نص شرعي' : '+ Citation'}</span>
                    </button>
                  </div>
                  <textarea
                    rows={5}
                    value={row.examplesAndCitations}
                    onChange={(e) => updateRow(idx, { examplesAndCitations: e.target.value })}
                    className="w-full p-2 rounded border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 leading-relaxed focus:outline-none focus:border-[#0B1F3A] bg-white dark:bg-slate-900"
                  />
                </td>

                {/* 5. الوسائل والمستندات */}
                <td className="p-2.5 border border-slate-200 dark:border-slate-800">
                  <textarea
                    rows={5}
                    value={row.aidsAndDocuments}
                    onChange={(e) => updateRow(idx, { aidsAndDocuments: e.target.value })}
                    className="w-full p-2 rounded border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 leading-relaxed focus:outline-none focus:border-[#0B1F3A] bg-white dark:bg-slate-900"
                  />
                </td>

                {/* 6. الوقت */}
                <td className="p-2.5 border border-slate-200 dark:border-slate-800 text-center align-middle">
                  <input
                    type="number"
                    min={1}
                    max={120}
                    value={row.minutes}
                    onChange={(e) => updateRow(idx, { minutes: Math.max(1, Number(e.target.value) || 1) })}
                    className="w-14 px-1.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-center font-mono-num font-bold text-[#0B1F3A] dark:text-slate-100 bg-white dark:bg-slate-900"
                  />
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">{isRtl ? 'دقيقة' : 'min'}</p>
                </td>

                {/* 7. التقويم */}
                <td className="p-2.5 border border-slate-200 dark:border-slate-800">
                  <textarea
                    rows={5}
                    value={row.assessment}
                    onChange={(e) => updateRow(idx, { assessment: e.target.value })}
                    className="w-full p-2 rounded border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 leading-relaxed focus:outline-none focus:border-[#0B1F3A] bg-white dark:bg-slate-900"
                  />
                </td>
              </tr>
            ))}

            {/* Total Time Summary Row */}
            <tr className="bg-[#F8F3E6] dark:bg-amber-950/30 font-bold text-[#0B1F3A] dark:text-slate-100">
              <td colSpan={5} className="px-4 py-3 border border-[#C6A253]/50 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>{isRtl ? 'مجموع أوقات جدول التحضير' : 'Total Preparation Table Time'}</span>
                  <button
                    type="button"
                    onClick={addRow}
                    className="no-print inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white dark:bg-slate-900 border border-[#C6A253] text-[11px] font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-[#FFFDF8]"
                  >
                    <Plus className="w-3 h-3 text-[#A58032]" />
                    <span>{isRtl ? 'إضافة هدف / صف' : 'Add Row'}</span>
                  </button>
                </div>
              </td>
              <td className="px-2 py-3 border border-[#C6A253]/50 text-center font-mono-num text-sm">
                <span className={timingMatches ? 'text-emerald-800 dark:text-emerald-200' : 'text-amber-700 dark:text-amber-300'}>
                  {totalMinutes} {isRtl ? 'د' : 'm'}
                </span>
              </td>
              <td className="px-3 py-3 border border-[#C6A253]/50 text-[11px]">
                {timingMatches ? (
                  <span className="text-emerald-800 dark:text-emerald-200">
                    {isRtl
                      ? `مطابق تمامًا (${prep.durationMinutes} دقيقة)`
                      : `Exact match (${prep.durationMinutes} min)`}
                  </span>
                ) : (
                  <div className="space-y-1.5">
                    <p className="text-amber-800 dark:text-amber-200">
                      {isRtl
                        ? `فارق عن المدة المعتمدة (${prep.durationMinutes} د)`
                        : `Differs from approved (${prep.durationMinutes}m)`}
                    </p>
                    <div className="no-print flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleAutoRebalanceToApproved}
                        className="px-2 py-1 rounded bg-[#0B1F3A] text-white text-[10px] font-bold hover:bg-[#132C4E] whitespace-nowrap"
                      >
                        {isRtl ? `توزيع على ${prep.durationMinutes} د` : `Balance to ${prep.durationMinutes}m`}
                      </button>
                      <button
                        type="button"
                        onClick={handleAdoptRowSumAsDuration}
                        className="px-2 py-1 rounded bg-white dark:bg-slate-900 border border-[#C6A253] text-[#0B1F3A] dark:text-slate-100 text-[10px] font-bold hover:bg-[#F8F3E6] dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        {isRtl ? `اعتماد ${totalMinutes} د` : `Use ${totalMinutes}m`}
                      </button>
                    </div>
                  </div>
                )}
              </td>
            </tr>
          </tbody>
        </table>
        </div>
      </div>

      {/* Mandatory Closing Fields: 1. الأنشطة البيتية  2. ملاحظات المعلم */}
      <div id="official-prep-closing" className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="p-5 space-y-2.5">
          <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100">
            {isRtl ? '1. الأنشطة البيتية' : '1. Homework Activities'}
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {isRtl
              ? 'مهام مرتبطة بأهداف الدرس توظف البحث والتأمل والتطبيق في الحياة اليومية (سطر لكل نشاط).'
              : 'Objective-aligned reflection, inquiry, and real-life application tasks (one per line).'}
          </p>
          <textarea
            rows={4}
            value={prep.homeworkActivities.join('\n')}
            onChange={(e) =>
              commitPrep({
                ...prep,
                homeworkActivities: e.target.value.split('\n'),
              })
            }
            className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 leading-relaxed focus:outline-none focus:border-[#0B1F3A]"
          />
        </div>

        <div id="official-prep-teacher-notes" className="p-5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100">
              {isRtl ? '2. ملاحظات المعلم' : '2. Teacher Notes'}
            </h3>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {isRtl
              ? 'توجيهات تنفيذية، جوانب الدعم والتمايز، المفاهيم التي تحتاج إلى توضيح، ومعالجة صعوبات التعلم المتوقعة.'
              : 'Implementation notes, differentiation support/enrichment, key clarifications, and learning difficulty mitigation.'}
          </p>
          <textarea
            rows={4}
            value={prep.teacherNotes.join('\n')}
            onChange={(e) =>
              commitPrep({
                ...prep,
                teacherNotes: e.target.value.split('\n'),
              })
            }
            className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200 leading-relaxed focus:outline-none focus:border-[#0B1F3A] transition-colors"
          />
        </div>
      </div>

      {/* Dedicated Finalized Lesson Plan Export Footer Bar */}
      <div className="m-4 p-4 rounded-xl border-2 border-[#2B579A] dark:border-blue-500/80 ring-2 ring-[#C6A253]/25 bg-gradient-to-l from-[#EEF4FC] via-[#F7F9FC] to-[#FFFDF7] dark:from-slate-900 dark:via-slate-800/90 dark:to-blue-950/30 flex flex-wrap items-center justify-between gap-4 shadow-xs no-print">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded border border-[#2B579A]/40 dark:border-blue-400/40 bg-[#2B579A]/10 dark:bg-blue-950/70 text-[10px] font-extrabold uppercase tracking-wider text-[#2B579A] dark:text-blue-300">
              <FileText className="w-3 h-3" />
              <span>{isRtl ? 'تصدير معتمد · DOCX' : 'OFFICIAL EXPORT · DOCX'}</span>
            </span>
            <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
              {isRtl ? 'هل انتهيت من مراجعة وتعديل خطة الدرس؟' : 'Ready to export your finalized lesson plan?'}
            </p>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-400">
            {isRtl
              ? 'صدّر الخطة المعتمدة مباشرة كملف Microsoft Word (.docx) منسّق بالجدول الرسمي وترويسة المدرسة وترقيم الصفحات.'
              : 'Export directly as a print-ready Microsoft Word (.docx) document with formatted tables, headers, and page numbers.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={downloadingDocx}
            onClick={() => void handleDownloadWord()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border-2 border-[#C6A253] dark:border-[#E5C87B] bg-[#2B579A] hover:bg-[#1E4378] text-white text-xs font-extrabold disabled:opacity-60 transition-all shadow-sm"
          >
            {downloadingDocx ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FileText className="w-4 h-4 text-[#F3DFA6]" />
            )}
            <span>
              {downloadingDocx
                ? isRtl
                  ? 'جارٍ إنشاء ملف Word...'
                  : 'Generating Word...'
                : isRtl
                ? 'تصدير خطة الدرس النهائية Word'
                : 'Export Finalized Plan as Word'}
            </span>
            <span className="px-1.5 py-0.5 rounded bg-white/15 border border-white/25 text-[10px] font-mono font-extrabold tracking-wider uppercase text-[#F3DFA6]">
              .DOCX
            </span>
          </button>
          <button
            type="button"
            onClick={() => (onExportPdf ? onExportPdf() : window.print())}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold transition-colors"
          >
            <Printer className="w-3.5 h-3.5 text-[#A58032]" />
            <span>{isRtl ? 'طباعة / PDF' : 'Print / PDF'}</span>
          </button>
        </div>
      </div>

      {refDrawerOpen && (
        <Suspense fallback={null}>
          <IslamicReferenceDrawer
            open={refDrawerOpen}
            isRtl={isRtl}
            targetLabel={
              isRtl
                ? `الهدف #${refTargetRowIdx + 1} · الأمثلة والاستشهادات`
                : `Row #${refTargetRowIdx + 1} · Examples & Citations`
            }
            onClose={() => setRefDrawerOpen(false)}
            onInsert={(formattedText) => {
              const targetRow = prep.rows[refTargetRowIdx];
              if (!targetRow) return;
              const existing = (targetRow.examplesAndCitations || '').trim();
              const nextValue = existing ? `${existing}\n${formattedText}` : formattedText;
              updateRow(refTargetRowIdx, { examplesAndCitations: nextValue });
              onNotify?.(
                isRtl
                  ? `تم إدراج النص الشرعي الموثّق في الهدف #${refTargetRowIdx + 1}.`
                  : `Inserted authenticated reference into row #${refTargetRowIdx + 1}.`
              );
            }}
          />
        </Suspense>
      )}
      {audioModalOpen && (
        <Suspense fallback={null}>
          <LessonAudioBriefingModal
            project={project}
            lang={lang}
            initialMode="prep_plan"
            isDemoMode={isDemoMode}
            isOnline={isOnline}
            onClose={() => setAudioModalOpen(false)}
            onNotify={onNotify}
          />
        </Suspense>
      )}
    </section>
    </div>
  );
};
