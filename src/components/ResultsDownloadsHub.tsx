import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardList,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderDown,
  Layers,
  Loader2,
  Palette,
  Presentation,
  QrCode,
  Search,
  Stamp,
  Trophy,
} from 'lucide-react';
import type { AppLanguage, LessonProject } from '../types/lesson';
import type { WorkspaceTab } from './ProjectWorkspace';
import {
  apiDownloadDocx,
  apiDownloadPptx,
  apiDownloadStudentWorksheetDocx,
} from '../services/apiClient';
import {
  exportQuestionsToCsv,
  exportQuestionsToExcel,
  flattenProjectQuestions,
} from '../services/questionBankExporter';
import { buildPublicShareUrl } from '../services/publicUrlService';
import { QuickZipExportSelector } from './QuickZipExportSelector';
import {
  loadSavedPdfWatermarkConfig,
  resolvePdfWatermarkText,
  savePdfWatermarkConfig,
  type PdfWatermarkConfig,
  type PdfWatermarkSource,
} from '../services/pdfWatermarkService';
import {
  DOCUMENT_EXPORT_TEMPLATES,
  loadSavedDocumentExportTemplate,
  saveDocumentExportTemplate,
  type DocumentExportTemplateId,
} from '../services/documentExportTemplates';
import { loadLessonPrintBranding } from '../services/lessonPlanBrandingService';

export interface ResultsDownloadsHubProps {
  projects: LessonProject[];
  singleProject?: LessonProject;
  lang: AppLanguage;
  teacherName: string;
  schoolName?: string;
  isOnline?: boolean;
  onOpenProject: (project: LessonProject, tab?: WorkspaceTab) => void;
  onOpenStudentTools?: () => void;
}

interface DownloadableItem {
  id: string;
  format: 'DOCX' | 'PDF' | 'PPTX' | 'HTML' | 'XLSX' | 'CSV' | 'PNG';
  titleAr: string;
  titleEn: string;
  descAr: string;
  descEn: string;
  metaAr?: string;
  metaEn?: string;
  ready: boolean;
  defaultChecked: boolean;
  icon: React.ComponentType<{ className?: string }>;
  editTab: WorkspaceTab;
  actionType?: 'student_tools';
  runDownload: () => Promise<void>;
}

function pauseMs(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function downloadStudentQrPng(project: LessonProject): Promise<void> {
  if (!project.shareToken) return;
  const shareUrl = buildPublicShareUrl(`/?share=${encodeURIComponent(project.shareToken)}`);
  const dataUrl = await QRCode.toDataURL(shareUrl, {
    width: 600,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: { dark: '#0B1F3A', light: '#FFFFFF' },
  });
  const a = document.createElement('a');
  const safeTitle = (project.title || 'lesson')
    .replace(/[^a-zA-Z0-9\u0600-\u06FF_-]+/g, '_')
    .slice(0, 50);
  a.href = dataUrl;
  a.download = `${safeTitle}_QR.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function countReadyDeliverables(project: LessonProject): number {
  let count = 0;
  if (project.lessonPlan) count += 3; // Word plan + PDF plan + Student worksheet Word
  if ((project.presentation?.slides?.length || 0) > 0) count += 1; // PPTX
  if (project.interactiveLesson || project.lessonPlan) count += 1; // Offline HTML
  if ((project.questionBank?.length || 0) > 0) count += 2; // Excel + CSV
  if (project.electronicCompetition && (project.electronicCompetition.questions?.length || 0) > 0) {
    count += 2; // Competition HTML + Official PDF
  }
  if (project.isShared && project.shareToken) count += 1; // QR PNG
  return count;
}

export const ResultsDownloadsHub: React.FC<ResultsDownloadsHubProps> = ({
  projects,
  singleProject,
  lang,
  teacherName,
  schoolName = '',
  isOnline = true,
  onOpenProject,
  onOpenStudentTools,
}) => {
  const isRtl = lang === 'ar';
  const isSingleMode = Boolean(singleProject);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    singleProject?.id || projects[0]?.id || ''
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [pdfWatermark, setPdfWatermark] = useState<PdfWatermarkConfig>(() =>
    loadSavedPdfWatermarkConfig()
  );
  const [docTemplateId, setDocTemplateId] = useState<DocumentExportTemplateId>(() =>
    loadSavedDocumentExportTemplate()
  );
  const updateDocTemplate = (nextId: DocumentExportTemplateId) => {
    setDocTemplateId(nextId);
    saveDocumentExportTemplate(nextId);
  };
  const updatePdfWatermark = (patch: Partial<PdfWatermarkConfig>) => {
    setPdfWatermark((prev) => {
      const next: PdfWatermarkConfig = { ...prev, ...patch };
      savePdfWatermarkConfig(next);
      return next;
    });
  };
  const [downloadedIds, setDownloadedIds] = useState<Set<string>>(new Set());
  const [failedIds, setFailedIds] = useState<Map<string, string>>(new Map());
  const [batchProgress, setBatchProgress] = useState<{
    running: boolean;
    current: number;
    total: number;
    currentLabel: string;
  } | null>(null);
  const [statusNotice, setStatusNotice] = useState('');

  useEffect(() => {
    if (singleProject) {
      setSelectedProjectId(singleProject.id);
      return;
    }
    if (projects.length === 0) {
      setSelectedProjectId('');
      return;
    }
    if (!projects.some((p) => p.id === selectedProjectId)) {
      setSelectedProjectId(projects[0].id);
    }
  }, [singleProject, projects, selectedProjectId]);

  const activeProject = useMemo(() => {
    if (singleProject) return singleProject;
    return projects.find((p) => p.id === selectedProjectId) || projects[0] || null;
  }, [singleProject, projects, selectedProjectId]);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.subject.toLowerCase().includes(q) ||
        (p.grade || '').toLowerCase().includes(q)
    );
  }, [projects, searchQuery]);

  const deliverables = useMemo<DownloadableItem[]>(() => {
    if (!activeProject) return [];
    const slidesCount = activeProject.presentation?.slides?.length || 0;
    const questionsCount = activeProject.questionBank?.length || 0;
    const comp = activeProject.electronicCompetition;
    const compQuestionsCount = comp?.questions?.length || 0;
    const hasPlan = Boolean(activeProject.lessonPlan);
    const hasInteractive = Boolean(activeProject.interactiveLesson || activeProject.lessonPlan);
    const hasSharedQr = Boolean(activeProject.isShared && activeProject.shareToken);

    return [
      {
        id: 'plan_docx',
        format: 'DOCX',
        titleAr: 'خطة التحضير الرسمية (Word)',
        titleEn: 'Official Lesson Plan (Word)',
        descAr: 'ملف Microsoft Word قابل للتعديل والطباعة بالتنسيق الرسمي المعتمد.',
        descEn: 'Editable Microsoft Word lesson preparation sheet with official layout.',
        metaAr: `${activeProject.durationMinutes} دقيقة`,
        metaEn: `${activeProject.durationMinutes} min`,
        ready: hasPlan,
        defaultChecked: true,
        icon: FileText,
        editTab: 'plan',
        runDownload: async () => {
          await apiDownloadDocx(activeProject, {
            teacherName,
            schoolName,
            templateId: docTemplateId,
          });
        },
      },
      {
        id: 'plan_pdf',
        format: 'PDF',
        titleAr: 'خطة التحضير الرسمية (PDF)',
        titleEn: 'Official Lesson Plan (PDF)',
        descAr: 'نسخة PDF منسّقة للطباعة الفورية والأرشفة الرسمية دون تغيّر التنسيق.',
        descEn: 'Print-ready formatted A4 PDF preserving Arabic RTL layout.',
        metaAr: 'جاهز للطباعة A4',
        metaEn: 'Print-ready A4',
        ready: hasPlan,
        defaultChecked: true,
        icon: BookOpen,
        editTab: 'plan',
        runDownload: async () => {
          const branding = {
            ...loadLessonPrintBranding(schoolName),
            exportTemplate: docTemplateId,
            printTheme: 'branded' as const,
          };
          const { DEFAULT_LESSON_PLAN_PDF_OPTIONS, downloadLessonPlanPdf } = await import(
            '../services/lessonPlanPdfExporter'
          );
          await downloadLessonPlanPdf(activeProject, lang, {
            ...DEFAULT_LESSON_PLAN_PDF_OPTIONS,
            teacherName,
            schoolName,
            watermark: pdfWatermark,
            branding,
          });
        },
      },
      {
        id: 'summary_pdf',
        format: 'PDF',
        titleAr: 'ملخص خطة الدرس التنفيذي (PDF)',
        titleEn: 'Lesson Plan Summary (PDF)',
        descAr: 'ملخص منظّم (A4 عمودي) يجمع نظرة عامة والأهداف والمفاهيم ومراحل الدرس والتقويم.',
        descEn: 'Clean A4 Portrait summary with overview, objectives, key concepts, stages, and assessment.',
        metaAr: 'ملخص A4 عمودي',
        metaEn: 'A4 Portrait Summary',
        ready: hasPlan,
        defaultChecked: true,
        icon: FileText,
        editTab: 'plan',
        runDownload: async () => {
          const branding = {
            ...loadLessonPrintBranding(schoolName),
            exportTemplate: docTemplateId,
            printTheme: 'branded' as const,
          };
          const { DEFAULT_LESSON_SUMMARY_PDF_OPTIONS, downloadLessonSummaryPdf } = await import(
            '../services/lessonPlanPdfExporter'
          );
          await downloadLessonSummaryPdf(activeProject, lang, {
            ...DEFAULT_LESSON_SUMMARY_PDF_OPTIONS,
            teacherName,
            schoolName,
            watermark: pdfWatermark,
            branding,
          });
        },
      },
      {
        id: 'worksheet_docx',
        format: 'DOCX',
        titleAr: 'بطاقة نشاط الطالب (Word)',
        titleEn: 'Student Activity Worksheet (Word)',
        descAr: 'ورقة عمل للطلبة تتضمن التمهيد والأنشطة والتقويم والواجب بدون الإجابات النموذجية.',
        descEn: 'Printable student worksheet stripped of model answers.',
        metaAr: 'للطلاب',
        metaEn: 'Student copy',
        ready: hasPlan,
        defaultChecked: true,
        icon: ClipboardList,
        editTab: 'plan',
        runDownload: async () => {
          await apiDownloadStudentWorksheetDocx(activeProject, {
            includeWarmup: true,
            includeActivity: true,
            includeAssessment: true,
            includeHomework: true,
            templateId: docTemplateId,
            teacherName,
            schoolName,
          });
        },
      },
      {
        id: 'deck_pptx',
        format: 'PPTX',
        titleAr: 'العرض التقديمي (PowerPoint)',
        titleEn: 'Editable Presentation (PowerPoint)',
        descAr: 'ملف شرائح 16:9 قابل للتعديل بالكامل داخل Microsoft PowerPoint.',
        descEn: 'Native 16:9 editable PowerPoint slide deck.',
        metaAr: slidesCount > 0 ? `${slidesCount} شريحة` : undefined,
        metaEn: slidesCount > 0 ? `${slidesCount} slides` : undefined,
        ready: slidesCount > 0,
        defaultChecked: true,
        icon: Presentation,
        editTab: 'presentation',
        runDownload: async () => {
          await apiDownloadPptx(activeProject);
        },
      },
      {
        id: 'interactive_html',
        format: 'HTML',
        titleAr: 'الدرس التفاعلي المستقل (يعمل بلا إنترنت)',
        titleEn: 'Standalone Interactive Lesson (Offline)',
        descAr: 'ملف صفحة تفاعلية يعمل مباشرة في أي متصفح داخل الصف بدون الحاجة لإنترنت.',
        descEn: 'Self-contained browser lesson that runs completely offline.',
        metaAr: 'يعمل بلا إنترنت',
        metaEn: 'Offline-ready',
        ready: hasInteractive,
        defaultChecked: true,
        icon: Layers,
        editTab: 'interactive',
        runDownload: async () => {
          const { downloadStandaloneHtml } = await import('../services/htmlExporter');
          downloadStandaloneHtml(activeProject);
        },
      },
      {
        id: 'questions_xlsx',
        format: 'XLSX',
        titleAr: 'بنك الأسئلة وتوزيع بلوم (Excel)',
        titleEn: 'Question Bank & Bloom Matrix (Excel)',
        descAr: 'مصنف Excel من ورقتين يشمل جميع الأسئلة والإجابات وتحليل مستويات بلوم.',
        descEn: 'Multi-sheet Excel workbook with questions, answers, and Bloom breakdown.',
        metaAr: questionsCount > 0 ? `${questionsCount} سؤال` : undefined,
        metaEn: questionsCount > 0 ? `${questionsCount} questions` : undefined,
        ready: questionsCount > 0,
        defaultChecked: true,
        icon: FileSpreadsheet,
        editTab: 'questions',
        runDownload: async () => {
          await exportQuestionsToExcel(
            flattenProjectQuestions([activeProject]),
            lang,
            activeProject.title || 'question_bank'
          );
        },
      },
      {
        id: 'questions_csv',
        format: 'CSV',
        titleAr: 'بنك الأسئلة (جدول CSV)',
        titleEn: 'Question Bank (CSV Table)',
        descAr: 'ملف CSV بترميز عربي جاهز للاستيراد في نماذج الاختبارات أو جداول البيانات.',
        descEn: 'UTF-8 CSV file ready for spreadsheet or quiz import.',
        metaAr: questionsCount > 0 ? `${questionsCount} سؤال` : undefined,
        metaEn: questionsCount > 0 ? `${questionsCount} questions` : undefined,
        ready: questionsCount > 0,
        defaultChecked: false,
        icon: FileSpreadsheet,
        editTab: 'questions',
        runDownload: async () => {
          exportQuestionsToCsv(
            flattenProjectQuestions([activeProject]),
            lang,
            activeProject.title || 'question_bank'
          );
        },
      },
      {
        id: 'competition_html',
        format: 'HTML',
        titleAr: 'المسابقة الإلكترونية التفاعلية (HTML)',
        titleEn: 'Electronic Competition Arena (HTML)',
        descAr: 'ملف مسابقة صفية مستقلة تعمل بدون إنترنت مع مؤقت ونقاط وفرق.',
        descEn: 'Offline interactive classroom quiz competition file.',
        metaAr: compQuestionsCount > 0 ? `${compQuestionsCount} سؤال` : undefined,
        metaEn: compQuestionsCount > 0 ? `${compQuestionsCount} questions` : undefined,
        ready: compQuestionsCount > 0,
        defaultChecked: true,
        icon: Trophy,
        editTab: 'competition',
        runDownload: async () => {
          if (comp) {
            const { downloadStandaloneCompetitionHtml } = await import(
              '../services/competitionHtmlExporter'
            );
            downloadStandaloneCompetitionHtml(activeProject, comp);
          }
        },
      },
      {
        id: 'competition_pdf',
        format: 'PDF',
        titleAr: 'ورقة المسابقة / الاختبار الرسمي (PDF)',
        titleEn: 'Official Competition / Quiz Paper (PDF)',
        descAr: 'ورقة اختبار ومسابقة رسمية جاهزة للطباعة والتوزيع على الطلبة مع جدول العلامات.',
        descEn: 'Printable A4 official quiz paper with marks breakdown.',
        metaAr: compQuestionsCount > 0 ? `${compQuestionsCount} سؤال` : undefined,
        metaEn: compQuestionsCount > 0 ? `${compQuestionsCount} questions` : undefined,
        ready: compQuestionsCount > 0,
        defaultChecked: false,
        icon: Trophy,
        editTab: 'competition',
        runDownload: async () => {
          if (comp) {
            const { buildDefaultOfficialPdfOptions, downloadOfficialCompetitionPdf } = await import(
              '../services/competitionPdfExporter'
            );
            const opts = buildDefaultOfficialPdfOptions(activeProject, comp, lang, schoolName);
            await downloadOfficialCompetitionPdf(comp, lang, opts);
          }
        },
      },
      {
        id: 'student_qr_png',
        format: 'PNG',
        titleAr: 'رمز QR لوصول الطلاب (صورة PNG)',
        titleEn: 'Student Access QR Code (PNG)',
        descAr: 'صورة عالية الدقة لرمز QR المباشر للدرس لوضعه في الشرائح أو أوراق العمل.',
        descEn: 'High-resolution QR image linking students directly to this lesson.',
        metaAr: hasSharedQr ? 'الرابط مفعّل' : 'يلزم تفعيل الرابط',
        metaEn: hasSharedQr ? 'Link active' : 'Link required',
        ready: hasSharedQr,
        defaultChecked: true,
        icon: QrCode,
        editTab: 'history',
        actionType: 'student_tools',
        runDownload: async () => {
          await downloadStudentQrPng(activeProject);
        },
      },
    ];
  }, [activeProject, lang, teacherName, schoolName, docTemplateId]);

  const readyItems = useMemo(() => deliverables.filter((d) => d.ready), [deliverables]);

  // Reset checklist selection whenever active lesson changes
  useEffect(() => {
    const defaults = new Set(
      deliverables.filter((d) => d.ready && d.defaultChecked).map((d) => d.id)
    );
    setSelectedIds(defaults);
    setDownloadedIds(new Set());
    setFailedIds(new Map());
    setStatusNotice('');
  }, [activeProject?.id, deliverables.length]);

  const selectedReadyItems = useMemo(
    () => readyItems.filter((item) => selectedIds.has(item.id)),
    [readyItems, selectedIds]
  );

  const toggleItemSelection = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAllReady = () => {
    if (selectedReadyItems.length === readyItems.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(readyItems.map((i) => i.id)));
    }
  };

  const handleDownloadSingle = async (item: DownloadableItem) => {
    if (!item.ready || downloadingId || batchProgress?.running) return;
    setDownloadingId(item.id);
    setStatusNotice('');
    setFailedIds((prev) => {
      const next = new Map(prev);
      next.delete(item.id);
      return next;
    });
    try {
      await item.runDownload();
      setDownloadedIds((prev) => new Set(prev).add(item.id));
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذر تنزيل هذا الملف.'
          : 'Failed to download this file.';
      setFailedIds((prev) => new Map(prev).set(item.id, msg));
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDownloadAllSelected = async () => {
    if (selectedReadyItems.length === 0 || batchProgress?.running || downloadingId) return;
    setStatusNotice('');
    let succeeded = 0;
    let failed = 0;
    const total = selectedReadyItems.length;

    for (let i = 0; i < total; i++) {
      const item = selectedReadyItems[i];
      setBatchProgress({
        running: true,
        current: i + 1,
        total,
        currentLabel: isRtl ? item.titleAr : item.titleEn,
      });
      setDownloadingId(item.id);
      try {
        await item.runDownload();
        succeeded += 1;
        setDownloadedIds((prev) => new Set(prev).add(item.id));
        setFailedIds((prev) => {
          const next = new Map(prev);
          next.delete(item.id);
          return next;
        });
      } catch (err) {
        failed += 1;
        const msg =
          err instanceof Error
            ? err.message
            : isRtl
            ? 'تعذر التنزيل'
            : 'Download failed';
        setFailedIds((prev) => new Map(prev).set(item.id, msg));
      }
      if (i < total - 1) {
        // Gentle pause so browsers allow sequential multi-file downloads cleanly
        await pauseMs(500);
      }
    }

    setDownloadingId(null);
    setBatchProgress(null);
    if (failed === 0) {
      setStatusNotice(
        isRtl
          ? `تم تنزيل جميع الملفات المحددة بنجاح (${succeeded} ملفات).`
          : `Successfully downloaded all ${succeeded} selected files.`
      );
    } else {
      setStatusNotice(
        isRtl
          ? `تم تنزيل ${succeeded} من أصل ${total} ملفات، وتعذر تنزيل ${failed} ملف.`
          : `Downloaded ${succeeded} of ${total} files (${failed} failed).`
      );
    }
  };

  const totalReadyAcrossAllLessons = useMemo(
    () => projects.reduce((sum, p) => sum + countReadyDeliverables(p), 0),
    [projects]
  );

  return (
    <div className="space-y-6">
      {/* Page Header (standalone mode) */}
      {!isSingleMode && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 transition-colors">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <h1 className="text-xl sm:text-2xl font-extrabold text-[#0B1F3A] dark:text-white">
                {isRtl ? 'مركز النتائج والتنزيلات الشاملة' : 'Results & All-Downloads Center'}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-2xl leading-relaxed">
                {isRtl
                  ? 'جميع مخرجات دروسك في مكان واحد منظّم: خطة التحضير (Word وPDF)، بطاقة الطالب، عرض PowerPoint، الدرس التفاعلي، بنك الأسئلة، المسابقة، ورمز QR — مع إمكانية تنزيل جميع الملفات بضغطة واحدة.'
                  : 'All generated lesson outputs in one organized hub: Word & PDF plans, student worksheets, PowerPoint decks, offline interactive HTML, question banks, competitions, and QR cards — downloadable together in one click.'}
              </p>
            </div>

            <div className="flex items-center gap-6 shrink-0">
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isRtl ? 'الدروس' : 'Lessons'}
                </p>
                <p className="text-xl font-extrabold font-mono-num tabular-nums text-[#0B1F3A] dark:text-white">
                  {projects.length}
                </p>
              </div>
              <div className="h-8 w-px bg-slate-200 dark:bg-slate-800" aria-hidden="true" />
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isRtl ? 'ملفات جاهزة للتنزيل' : 'Ready Files'}
                </p>
                <p className="text-xl font-extrabold font-mono-num tabular-nums text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]">
                  {totalReadyAcrossAllLessons}
                </p>
              </div>
            </div>
          </div>
        </section>
      )}

      {!activeProject ? (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center space-y-3">
          <FolderDown className="w-10 h-10 text-slate-400 mx-auto" />
          <p className="text-sm font-bold text-[#0B1F3A] dark:text-white">
            {isRtl ? 'لا توجد نتائج جاهزة للتنزيل بعد' : 'No lesson outputs ready for download yet'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isRtl
              ? 'ارفع ملف درسك الأول من الصفحة الرئيسية وستظهر هنا جميع ملفاته الجاهزة للتنزيل دفعة واحدة.'
              : 'Upload your first lesson to see all downloadable files gathered here.'}
          </p>
        </section>
      ) : (
        <div className={isSingleMode ? '' : 'grid grid-cols-1 lg:grid-cols-12 gap-6 items-start'}>
          {/* Left Column: Lesson Selector (only in full-page mode) */}
          {!isSingleMode && (
            <section className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
              <div className="p-4 border-b border-slate-200 dark:border-slate-800">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={isRtl ? 'اختر درسًا لتنزيل ملفاته...' : 'Search lesson...'}
                    className="w-full ps-9 pe-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-950 text-xs text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[var(--brand-primary)]"
                  />
                </div>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[660px] overflow-y-auto">
                {filteredProjects.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    {isRtl ? 'لا توجد دروس مطابقة.' : 'No matching lessons.'}
                  </div>
                ) : (
                  filteredProjects.map((proj) => {
                    const isSelected = proj.id === activeProject.id;
                    const readyCount = countReadyDeliverables(proj);
                    return (
                      <button
                        key={proj.id}
                        type="button"
                        onClick={() => setSelectedProjectId(proj.id)}
                        className={`w-full text-start px-5 py-4 transition-colors flex items-start justify-between gap-3 ${
                          isSelected
                            ? 'bg-[var(--brand-accent-soft)]/55 dark:bg-slate-800/80'
                            : 'hover:bg-[#F7F9FC] dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100 truncate">
                            {proj.title}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {proj.subject}
                            {proj.grade ? ` · ${proj.grade}` : ''}
                          </p>
                        </div>
                        <span className="text-[11px] font-mono-num tabular-nums font-bold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)] shrink-0 pt-0.5">
                          {readyCount} {isRtl ? 'ملف' : 'files'}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </section>
          )}

          {/* Main Results & Batch Download Panel */}
          <div className={`${isSingleMode ? '' : 'lg:col-span-8'} space-y-6`}>
            <QuickZipExportSelector
              variant="panel"
              project={activeProject}
              lang={lang}
              teacherName={teacherName}
              schoolName={schoolName}
              isOnline={isOnline}
            />

            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            {/* Sticky/Top Action Header */}
            <div className="p-6 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 bg-[#FAFBFD] dark:bg-slate-950/40">
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-[11px] font-bold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]">
                  {activeProject.subject}
                  {activeProject.grade ? ` · ${activeProject.grade}` : ''}
                  {' · '}
                  <span className="font-mono-num tabular-nums">
                    {readyItems.length} {isRtl ? 'ملفات جاهزة' : 'files ready'}
                  </span>
                </p>
                <h2 className="text-lg font-extrabold text-[#0B1F3A] dark:text-white truncate">
                  {activeProject.title}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={handleSelectAllReady}
                  disabled={Boolean(batchProgress?.running) || readyItems.length === 0}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[var(--brand-accent-strong)] disabled:opacity-50 whitespace-nowrap"
                >
                  {selectedReadyItems.length === readyItems.length
                    ? isRtl
                      ? 'إلغاء تحديد الكل'
                      : 'Clear Selection'
                    : isRtl
                    ? `تحديد الكل (${readyItems.length})`
                    : `Select All (${readyItems.length})`}
                </button>

                <button
                  type="button"
                  disabled={
                    selectedReadyItems.length === 0 ||
                    Boolean(batchProgress?.running) ||
                    Boolean(downloadingId)
                  }
                  onClick={() => void handleDownloadAllSelected()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[var(--brand-primary)] text-white text-xs font-extrabold hover:bg-[var(--brand-primary-hover)] disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  {batchProgress?.running ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[var(--brand-accent)]" />
                  ) : (
                    <FolderDown className="w-4 h-4 text-[var(--brand-accent)]" />
                  )}
                  <span>
                    {batchProgress?.running
                      ? isRtl
                        ? `جارٍ تنزيل ${batchProgress.current} من ${batchProgress.total}...`
                        : `Downloading ${batchProgress.current} of ${batchProgress.total}...`
                      : isRtl
                      ? `تنزيل جميع الملفات المحددة (${selectedReadyItems.length})`
                      : `Download All Selected (${selectedReadyItems.length})`}
                  </span>
                </button>
              </div>
            </div>

            {/* Live Batch Progress Bar or Completion Notice */}
            {batchProgress?.running && (
              <div className="px-6 py-3.5 bg-[#F7F9FC] dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-[#0B1F3A] dark:text-slate-200">
                  <span className="truncate">
                    {isRtl ? 'الملف الحالي:' : 'Current file:'} {batchProgress.currentLabel}
                  </span>
                  <span className="font-mono-num tabular-nums">
                    {batchProgress.current} / {batchProgress.total}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[var(--brand-primary)] dark:bg-[var(--brand-accent)] transition-all duration-300"
                    style={{
                      width: `${Math.round((batchProgress.current / batchProgress.total) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {statusNotice && !batchProgress?.running && (
              <div className="px-6 py-3 bg-emerald-50 dark:bg-emerald-950/30 border-b border-emerald-200 dark:border-emerald-900 flex items-center gap-2 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{statusNotice}</span>
              </div>
            )}

            {/* Word & PDF Document Export Template Selector Bar */}
            <div className="px-6 py-3 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 font-bold text-[#0B1F3A] dark:text-slate-100 whitespace-nowrap">
                <Palette className="w-3.5 h-3.5 text-[#A58032] dark:text-[#E5C97B]" />
                <span>
                  {isRtl
                    ? 'قالب تصدير التحضير وأوراق العمل (Word و PDF):'
                    : 'Word & PDF Export Template (Plan & Worksheet):'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {DOCUMENT_EXPORT_TEMPLATES.map((tpl) => {
                  const selected = tpl.id === docTemplateId;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => updateDocTemplate(tpl.id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 ${
                        selected
                          ? 'border-[#0B1F3A] dark:border-[#C6A253] bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-slate-950'
                          : 'border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-[#C6A253]'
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

            {/* Compact PDF Watermark Export Setting Bar */}
            <div className="px-6 py-3 bg-[#FAFBFD] dark:bg-slate-950/50 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 cursor-pointer font-bold text-[#0B1F3A] dark:text-slate-100 select-none whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={pdfWatermark.enabled}
                    onChange={(e) => updatePdfWatermark({ enabled: e.target.checked })}
                    className="accent-[#0B1F3A] w-3.5 h-3.5 rounded"
                  />
                  <Stamp className="w-3.5 h-3.5 text-[#A58032]" />
                  <span>
                    {isRtl
                      ? 'تضمين علامة مائية على خطط الدروس (PDF)'
                      : 'Stamp Watermark on Lesson Plan PDFs'}
                  </span>
                </label>

                {pdfWatermark.enabled && (
                  <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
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
                        onClick={() => updatePdfWatermark({ source: item.id, customText: '' })}
                        className={`px-2.5 py-1 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                          pdfWatermark.source === item.id
                            ? 'bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-slate-950'
                            : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
                        }`}
                      >
                        {isRtl ? item.labelAr : item.labelEn}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {pdfWatermark.enabled && (
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate max-w-[280px]">
                  {isRtl ? 'نص الختم: ' : 'Stamp: '}
                  {resolvePdfWatermarkText(pdfWatermark, { schoolName, teacherName, lang })}
                </span>
              )}
            </div>

            {/* Deliverables Rows */}
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {deliverables.map((item) => {
                const Icon = item.icon;
                const isChecked = selectedIds.has(item.id);
                const isBusy = downloadingId === item.id;
                const isDone = downloadedIds.has(item.id);
                const errMsg = failedIds.get(item.id);

                return (
                  <div
                    key={item.id}
                    className={`group px-6 py-4 flex flex-wrap items-center justify-between gap-4 transition-[background-color,transform] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
                      item.ready
                        ? 'hover:bg-[#F7F9FC] dark:hover:bg-slate-800/50'
                        : 'bg-slate-50/60 dark:bg-slate-950/30 opacity-80'
                    }`}
                  >
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <input
                        type="checkbox"
                        checked={item.ready && isChecked}
                        disabled={!item.ready || Boolean(batchProgress?.running)}
                        onChange={() => toggleItemSelection(item.id)}
                        aria-label={isRtl ? item.titleAr : item.titleEn}
                        className="mt-1 w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-[var(--brand-primary)] cursor-pointer disabled:cursor-not-allowed shrink-0"
                      />

                      <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-[#0B1F3A] dark:text-[var(--brand-accent)] flex items-center justify-center shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-110 group-hover:-rotate-3 motion-reduce:transform-none">
                        <Icon className="w-4.5 h-4.5" />
                      </div>

                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <p className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100 group-hover:text-[var(--brand-primary)] dark:group-hover:text-[var(--brand-accent)] transition-colors duration-200">
                            {isRtl ? item.titleAr : item.titleEn}
                          </p>
                          <span className="text-[11px] font-mono-num font-bold text-slate-400 dark:text-slate-500">
                            {item.format}
                          </span>
                          {(isRtl ? item.metaAr : item.metaEn) && (
                            <>
                              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                                ·
                              </span>
                              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                {isRtl ? item.metaAr : item.metaEn}
                              </span>
                            </>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                          {isRtl ? item.descAr : item.descEn}
                        </p>
                        {errMsg && (
                          <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400 pt-0.5">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{errMsg}</span>
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {item.ready ? (
                        <>
                          {!isSingleMode && (
                            <button
                              type="button"
                              onClick={() => onOpenProject(activeProject, item.editTab)}
                              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white hover:border-[var(--brand-accent-strong)] transition-[color,border-color,transform] duration-150 active:scale-[0.98] whitespace-nowrap"
                              title={isRtl ? 'فتح وتعديل' : 'Open & Edit'}
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">{isRtl ? 'تعديل' : 'Edit'}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={Boolean(downloadingId) || Boolean(batchProgress?.running)}
                            onClick={() => void handleDownloadSingle(item)}
                            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-[background-color,border-color,transform] duration-150 hover:scale-[1.02] active:scale-[0.98] motion-reduce:transform-none whitespace-nowrap disabled:opacity-50 ${
                              isDone
                                ? 'border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100'
                                : 'bg-[var(--brand-primary)] text-white hover:bg-[var(--brand-primary-hover)]'
                            }`}
                          >
                            {isBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : isDone ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Download className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
                            )}
                            <span>
                              {isBusy
                                ? isRtl
                                  ? 'جارٍ التنزيل...'
                                  : 'Downloading...'
                                : isDone
                                ? isRtl
                                  ? 'تم التنزيل'
                                  : 'Downloaded'
                                : isRtl
                                ? 'تنزيل'
                                : 'Download'}
                            </span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            if (item.actionType === 'student_tools' && onOpenStudentTools) {
                              onOpenStudentTools();
                            } else {
                              onOpenProject(activeProject, item.editTab);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-xs font-bold text-[#0B1F3A] dark:text-slate-200 hover:border-[var(--brand-accent-strong)] whitespace-nowrap"
                        >
                          <ExternalLink className="w-3.5 h-3.5 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
                          <span>
                            {item.actionType === 'student_tools'
                              ? isRtl
                                ? 'تفعيل رمز QR'
                                : 'Enable QR'
                              : isRtl
                              ? 'إنشاء الآن'
                              : 'Create Now'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
          </div>
        </div>
      )}
    </div>
  );
};
