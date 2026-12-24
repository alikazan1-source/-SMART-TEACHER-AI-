import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookMarked,
  BookOpen,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  Clock,
  CloudUpload,
  Copy,
  CopyPlus,
  Download,
  FileCheck2,
  FileQuestion,
  FileSpreadsheet,
  FileText,
  Film,
  Flame,
  FolderDown,
  FolderTree,
  Gamepad2,
  GraduationCap,
  GripVertical,
  HardDriveDownload,
  Headphones,
  HeartHandshake,
  History,
  Layers,
  LayoutGrid,
  Loader2,
  Maximize2,
  MoreHorizontal,
  Network,
  Presentation,
  Printer,
  QrCode,
  RefreshCw,
  Save,
  Share2,
  ShieldCheck,
  Trash2,
  Trophy,
  Undo2,
  Users,
  X,
} from 'lucide-react';
import type {
  AppLanguage,
  LessonProject,
  ProjectAssetMeta,
  ProjectPresenceMember,
  ProjectRevision,
  QuestionBankItem,
  SharedSubmission,
} from '../types/lesson';
import { OfficialLessonPrepSheet } from './OfficialLessonPrepSheet';
import { QrShareCard } from './QrShareCard';
import { BloomDistributionChart } from './BloomDistributionChart';
import { GenerationErrorModal } from './GenerationErrorModal';
import { QuickZipExportSelector } from './QuickZipExportSelector';
import { PptxExportPaletteModal } from './PptxExportPaletteModal';
import { applyPaletteToProjectForPptx } from '../data/pptxPaletteArchetypes';
import { reportCloudAutoSaveState } from '../services/cloudSyncStatusBus';

const InteractiveLessonPlayer = lazy(() =>
  import('./InteractiveLessonPlayer').then((m) => ({ default: m.InteractiveLessonPlayer }))
);
const DesignStudioAndDeck = lazy(() =>
  import('./DesignStudioAndDeck').then((m) => ({ default: m.DesignStudioAndDeck }))
);
const ElectronicCompetitionStudio = lazy(() =>
  import('./ElectronicCompetitionStudio').then((m) => ({ default: m.ElectronicCompetitionStudio }))
);
const InteractiveGameHub = lazy(() =>
  import('./InteractiveGameHub').then((m) => ({ default: m.InteractiveGameHub }))
);
const EducationalReelStudio = lazy(() =>
  import('./EducationalReelStudio').then((m) => ({ default: m.EducationalReelStudio }))
);
const InteractiveMindMapAndFlashcards = lazy(() =>
  import('./InteractiveMindMapAndFlashcards').then((m) => ({
    default: m.InteractiveMindMapAndFlashcards,
  }))
);
const FlashcardReviewStudio = lazy(() =>
  import('./FlashcardReviewStudio').then((m) => ({
    default: m.FlashcardReviewStudio,
  }))
);
const ClassroomEngagementAndRoleplayStudio = lazy(() =>
  import('./ClassroomEngagementAndRoleplayStudio').then((m) => ({
    default: m.ClassroomEngagementAndRoleplayStudio,
  }))
);
const StudentWorksheetModal = lazy(() =>
  import('./StudentWorksheetModal').then((m) => ({ default: m.StudentWorksheetModal }))
);
const LessonPlanPdfModal = lazy(() =>
  import('./LessonPlanPdfModal').then((m) => ({ default: m.LessonPlanPdfModal }))
);
const ProfessionalPrintModal = lazy(() =>
  import('./ProfessionalPrintModal').then((m) => ({ default: m.ProfessionalPrintModal }))
);
const CollaborationPanelModal = lazy(() =>
  import('./CollaborationPanelModal').then((m) => ({ default: m.CollaborationPanelModal }))
);
const ExamBuilderModal = lazy(() =>
  import('./ExamBuilderModal').then((m) => ({ default: m.ExamBuilderModal }))
);
const DuplicateAdaptModal = lazy(() =>
  import('./DuplicateAdaptModal').then((m) => ({ default: m.DuplicateAdaptModal }))
);
const ResultsDownloadsHub = lazy(() =>
  import('./ResultsDownloadsHub').then((m) => ({ default: m.ResultsDownloadsHub }))
);
const LessonActivityLogPanel = lazy(() =>
  import('./LessonActivityLogPanel').then((m) => ({ default: m.LessonActivityLogPanel }))
);
const LessonAudioBriefingModal = lazy(() =>
  import('./LessonAudioBriefingModal').then((m) => ({ default: m.LessonAudioBriefingModal }))
);
const ClassroomDiagnosticsPanel = lazy(() =>
  import('./ClassroomDiagnosticsPanel').then((m) => ({ default: m.ClassroomDiagnosticsPanel }))
);
const LessonSmartAssistantChat = lazy(() =>
  import('./LessonSmartAssistantChat').then((m) => ({ default: m.LessonSmartAssistantChat }))
);
const StudentQrExportModal = lazy(() =>
  import('./StudentQrExportModal').then((m) => ({ default: m.StudentQrExportModal }))
);
const ClassroomLiveModeModal = lazy(() =>
  import('./ClassroomLiveModeModal').then((m) => ({ default: m.ClassroomLiveModeModal }))
);
const StudentAnalyticsRemedialPanel = lazy(() =>
  import('./StudentAnalyticsRemedialPanel').then((m) => ({
    default: m.StudentAnalyticsRemedialPanel,
  }))
);
const WorksheetVisionGraderModal = lazy(() =>
  import('./WorksheetVisionGraderModal').then((m) => ({
    default: m.WorksheetVisionGraderModal,
  }))
);
const DifferentiationAdapterModal = lazy(() =>
  import('./DifferentiationAdapterModal').then((m) => ({
    default: m.DifferentiationAdapterModal,
  }))
);
const ParentSummaryCardModal = lazy(() =>
  import('./ParentSummaryCardModal').then((m) => ({
    default: m.ParentSummaryCardModal,
  }))
);
const LmsScormExportModal = lazy(() =>
  import('./LmsScormExportModal').then((m) => ({
    default: m.LmsScormExportModal,
  }))
);
import { resolveOfficialPrepForm, stripAdaptedTitleSuffix } from '../utils/officialPrepHelper';
import { QuickExportPresetDropdown } from './QuickExportPresetDropdown';
import { ComfortableReadingToggle } from './ComfortableReadingToggle';
import {
  classifyError,
  dismissTeacherError,
  subscribeTeacherErrors,
  type ErrorCategory,
} from '../services/errorService';
import { CURRICULUM_STAGES, getGradesForStage, SEMESTERS_LIST } from '../data/curriculumTaxonomy';
import { apiBuildPptxBlob, apiDownloadPptx } from '../services/apiClient';
import { buildPublicShareUrl } from '../services/publicUrlService';
import { computeProjectModuleReadiness } from '../services/moduleReadiness';
import {
  BLOOM_LEVELS_META,
  BloomLevelKey,
  computeBloomDistribution,
  computeDifficultyDistribution,
  type DifficultyLevelKey,
  exportQuestionsToCsv,
  exportQuestionsToExcel,
  flattenProjectQuestions,
  getBloomLabel,
  getDifficultyLabel,
  normalizeBloomLevel,
  normalizeDifficultyLevel,
} from '../services/questionBankExporter';
import { DifficultyFilterBar } from './DifficultyFilterBar';
import { QuestionDifficultySelector } from './QuestionDifficultySelector';
import { EditorHistoryToolbar, type AutosaveVisualState } from './EditorHistoryToolbar';
import { ModuleQuickActionsMenu } from './ModuleQuickActionsMenu';
import { WorkspaceCompletionProgressBar } from './WorkspaceCompletionProgressBar';
import { WorkspaceStudentProgressWidget } from './WorkspaceStudentProgressWidget';
import { WorkspaceQuickNavBar } from './WorkspaceQuickNavBar';
import { useUndoableDraft } from '../hooks/useUndoableDraft';
import { syncOutputsFromApprovedLesson } from '../services/outputSync';
import {
  applyActivityUndo,
  clearLessonActivityLog,
  type LessonActivityEntry,
  loadLessonActivityLog,
  recordLessonActivityFromDiff,
} from '../services/lessonActivityLogService';
import {
  isLessonPinnedOffline,
  pinLessonForOffline,
  unpinLessonForOffline,
} from '../services/offlineStore';
import {
  archiveExportToFirebaseStorage,
  deleteProjectAsset,
  deleteSharedActivityResult,
  fetchProjectAssets,
  fetchProjectRevisions,
  fetchSharedActivityResults,
  setProjectArchiveStatus,
  subscribeSharedActivityResults,
  toggleProjectShareLink,
  updateProjectInCloud,
} from '../services/projectService';
import { queueProjectUpdateForSync } from '../services/syncOutboxService';
import { auth } from '../services/firebase';
import {
  generateEditClientId,
  removeProjectPresence,
  saveCollaborativeProjectEdit,
  subscribeProjectPresence,
  subscribeProjectRealtime,
  upsertProjectPresence,
} from '../services/collaborationService';
import {
  applyLessonDurationToProject,
  clampLessonDuration,
  LESSON_DURATION_PRESETS,
  MAX_LESSON_DURATION,
  MIN_LESSON_DURATION,
} from '../utils/lessonDurationHelper';
import { buildLessonFlashcards } from '../utils/flashcardDeckBuilder';

interface ProjectWorkspaceProps {
  project: LessonProject;
  allProjects?: LessonProject[];
  lang: AppLanguage;
  teacherName: string;
  currentUserUid?: string | null;
  schoolName?: string;
  schoolLogoUrl?: string;
  isDemoMode: boolean;
  isOnline: boolean;
  allowPublicSharing?: boolean;
  initialTab?: WorkspaceTab;
  comfortableReading?: boolean;
  onToggleComfortableReading?: () => void;
  onProjectSaved: (updated: LessonProject) => void;
  onProjectDuplicated?: (created: LessonProject) => void;
  onUploadAnotherFile?: () => void;
  onLeftCollaboration?: () => void;
  onBack: () => void;
}

export type WorkspaceTab = 'hub' | 'downloads' | 'plan' | 'assistant' | 'interactive' | 'presentation' | 'mindmap' | 'flashcards' | 'classroom-coach' | 'competition' | 'game' | 'reel' | 'questions' | 'audit' | 'history';

export const ProjectWorkspace: React.FC<ProjectWorkspaceProps> = ({
  project: initialProject,
  allProjects,
  lang,
  teacherName,
  currentUserUid,
  schoolName = '',
  schoolLogoUrl = '',
  isDemoMode,
  isOnline,
  allowPublicSharing = true,
  initialTab = 'hub',
  comfortableReading = false,
  onToggleComfortableReading,
  onProjectSaved,
  onProjectDuplicated,
  onUploadAnotherFile,
  onLeftCollaboration,
  onBack,
}) => {
  const isRtl = lang === 'ar';
  const [project, setProject] = useState<LessonProject>(initialProject);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialTab);
  const [hubCategory, setHubCategory] = useState<'all' | 'teach' | 'engage' | 'audit'>('all');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');
  const [revisions, setRevisions] = useState<ProjectRevision[]>([]);
  const [loadingRevisions, setLoadingRevisions] = useState(false);
  const [sharingBusy, setSharingBusy] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [qFilter, setQFilter] = useState<'all' | QuestionBankItem['type']>('all');
  const [qBloomFilter, setQBloomFilter] = useState<'all' | BloomLevelKey>('all');
  const [qDifficultyFilter, setQDifficultyFilter] = useState<'all' | DifficultyLevelKey>('all');
  const [dragQuestionKey, setDragQuestionKey] = useState<string | null>(null);
  const [dragOverQuestionKey, setDragOverQuestionKey] = useState<string | null>(null);
  const touchQuestionDragRef = useRef<{ sourceKey: string; targetKey: string } | null>(null);
  const [isPinnedOffline, setIsPinnedOffline] = useState(false);
  const [pinBusy, setPinBusy] = useState(false);
  const [audioBriefingOpen, setAudioBriefingOpen] = useState(false);
  const [assets, setAssets] = useState<ProjectAssetMeta[]>([]);
  const [loadingAssets, setLoadingAssets] = useState(false);
  const [archivingKind, setArchivingKind] = useState<'pptx' | 'html' | null>(null);
  const [worksheetModalOpen, setWorksheetModalOpen] = useState(false);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [proPrintModalOpen, setProPrintModalOpen] = useState(false);
  const [pptxPaletteModalOpen, setPptxPaletteModalOpen] = useState(false);
  const [exportingPptxFromHeader, setExportingPptxFromHeader] = useState(false);
  const [collabModalOpen, setCollabModalOpen] = useState(false);
  const [activePresence, setActivePresence] = useState<ProjectPresenceMember[]>([]);
  const [remoteSyncNotice, setRemoteSyncNotice] = useState('');
  const [examBuilderOpen, setExamBuilderOpen] = useState(false);
  const [duplicateModalOpen, setDuplicateModalOpen] = useState(false);
  const [qrExportModalOpen, setQrExportModalOpen] = useState(false);
  const [classroomModeOpen, setClassroomModeOpen] = useState(false);
  const [visionGraderOpen, setVisionGraderOpen] = useState(false);
  const [differentiationOpen, setDifferentiationOpen] = useState(false);
  const [parentCardOpen, setParentCardOpen] = useState(false);
  const [lmsExportOpen, setLmsExportOpen] = useState(false);
  const [showTaxonomyEditor, setShowTaxonomyEditor] = useState(false);
  const [showDurationEditor, setShowDurationEditor] = useState(false);
  const [durationDraft, setDurationDraft] = useState<string>(String(initialProject.durationMinutes || 35));

  useEffect(() => {
    setDurationDraft(String(project.durationMinutes || 35));
  }, [project.durationMinutes]);
  const [competitionEntryMode, setCompetitionEntryMode] = useState<'studio' | 'bank_builder' | 'arena'>('studio');
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [hubOpenMenuId, setHubOpenMenuId] = useState<string | null>(null);
  const [autoSaving, setAutoSaving] = useState(false);
  const [lastAutoSavedAt, setLastAutoSavedAt] = useState<string>('');
  const [studentSubmissions, setStudentSubmissions] = useState<SharedSubmission[]>([]);
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);
  const [liveSubmissionsConnected, setLiveSubmissionsConnected] = useState(false);
  const [exportingResults, setExportingResults] = useState<'excel' | 'pdf' | null>(null);
  const [exportingSummaryPdf, setExportingSummaryPdf] = useState(false);
  const [summaryPdfToast, setSummaryPdfToast] = useState<{
    title: string;
    detail: string;
  } | null>(null);
  const summaryPdfToastTimerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (summaryPdfToastTimerRef.current) {
        window.clearTimeout(summaryPdfToastTimerRef.current);
      }
    };
  }, []);
  const [exportingDocx, setExportingDocx] = useState(false);
  const effectiveUid = currentUserUid ?? auth.currentUser?.uid ?? null;
  const isCollaborator = Boolean(effectiveUid && project.ownerId && effectiveUid !== project.ownerId);
  const isCollaborationLive = Boolean(
    !isDemoMode &&
      !project.isDemoSample &&
      effectiveUid &&
      project.ownerId &&
      project.ownerId !== 'demo' &&
      (project.collaborationEnabled || isCollaborator)
  );
  const lastWrittenEditIdRef = useRef<string>('');
  const lastAppliedRemoteEditIdRef = useRef<string>(initialProject.lastEditedBy?.editId || '');
  const dirtyRef = useRef<boolean>(false);
  dirtyRef.current = dirty;
  const [activityLog, setActivityLog] = useState<LessonActivityEntry[]>(() =>
    loadLessonActivityLog(initialProject.id)
  );
  const draftHistory = useUndoableDraft<LessonProject>(project, {
    scopeKey: project.id,
    maxDepth: 30,
    coalesceMs: 900,
    disabled: project.status === 'archived',
    recoveryStoragePrefix: 'smart_teacher_recovery_v1',
    onApplySnapshot: (restored, direction) => {
      setProject(restored);
      setDirty(true);
      setToast(
        direction === 'undo'
          ? isRtl
            ? 'تم التراجع عن آخر تعديل — سيُحفظ تلقائيًا خلال لحظات.'
            : 'Undid last edit — auto-saving shortly.'
          : isRtl
          ? 'تمت إعادة التعديل بنجاح — سيُحفظ تلقائيًا خلال لحظات.'
          : 'Redid edit — auto-saving shortly.'
      );
    },
  });

  const autosaveVisualState: AutosaveVisualState =
    isDemoMode || project.isDemoSample
      ? 'demo_local'
      : saving || autoSaving
      ? 'saving'
      : !isOnline && dirty
      ? 'offline_queued'
      : dirty
      ? 'dirty'
      : 'saved';
  const [generationErrorModal, setGenerationErrorModal] = useState<{
    open: boolean;
    title?: string;
    message?: string;
    code?: string;
    category?: ErrorCategory;
    extraTips?: string[];
    onRetry?: (() => void | Promise<void>) | null;
  } | null>(null);
  const workspaceMountedAtRef = useRef<number>(Date.now());
  const handledErrorIdsRef = useRef<Set<string>>(new Set());

  const openGenerationErrorModal = React.useCallback(
    (
      errorOrMessage: unknown,
      operation: string,
      onRetry?: (() => void | Promise<void>) | null
    ) => {
      const fb = classifyError(errorOrMessage, {
        operation,
        category: operation.startsWith('export:') ? 'export' : 'ai_generation',
        notifyUser: false,
      });
      setGenerationErrorModal({
        open: true,
        title: isRtl ? fb.titleAr : fb.titleEn,
        message: isRtl ? fb.messageAr : fb.messageEn,
        code: fb.code,
        category: fb.category,
        extraTips: isRtl ? fb.stepsAr : fb.stepsEn,
        onRetry: onRetry || null,
      });
    },
    [isRtl]
  );

  // Automatically surface actionable guidance modal whenever any AI generation / analysis / export
  // fails inside ProjectWorkspace or its child studios (slides, prep sheet, competition, games, reels).
  useEffect(() => {
    return subscribeTeacherErrors((notifications) => {
      const match = notifications.find((item) => {
        if (handledErrorIdsRef.current.has(item.id)) return false;
        if (item.timestamp < workspaceMountedAtRef.current - 500) return false;
        const isGenerationOrExport =
          item.operation.startsWith('ai:') ||
          item.operation.startsWith('export:') ||
          item.feedback.category === 'ai_generation' ||
          item.feedback.category === 'ai_analysis' ||
          item.feedback.category === 'quota' ||
          item.feedback.category === 'export';
        return isGenerationOrExport;
      });
      if (!match) return;
      handledErrorIdsRef.current.add(match.id);
      dismissTeacherError(match.id);
      setGenerationErrorModal({
        open: true,
        title: isRtl ? match.feedback.titleAr : match.feedback.titleEn,
        message: isRtl ? match.feedback.messageAr : match.feedback.messageEn,
        code: match.feedback.code,
        category: match.feedback.category,
        extraTips: isRtl ? match.feedback.stepsAr : match.feedback.stepsEn,
        onRetry: match.onRetry || null,
      });
    });
  }, [isRtl]);

  const handleChildNotify = React.useCallback(
    (msg: string) => {
      const lower = (msg || '').toLowerCase();
      const looksLikeGenerationFailure =
        msg.includes('تعذر') ||
        msg.includes('فشل') ||
        lower.includes('failed') ||
        lower.includes('could not generate') ||
        lower.includes('error');
      if (looksLikeGenerationFailure) {
        setGenerationErrorModal((current) => {
          if (current?.open) return current;
          const fb = classifyError(new Error(msg), {
            operation: 'ai:workspace-module',
            category: 'ai_generation',
            notifyUser: false,
          });
          return {
            open: true,
            title: isRtl ? fb.titleAr : fb.titleEn,
            message: msg,
            code: fb.code,
            category: fb.category,
            extraTips: isRtl ? fb.stepsAr : fb.stepsEn,
            onRetry: null,
          };
        });
        return;
      }
      setToast(msg);
    },
    [isRtl]
  );

  const handleDirectExportSummaryPdf = async () => {
    if (exportingSummaryPdf) return;
    setExportingSummaryPdf(true);
    try {
      const { DEFAULT_LESSON_SUMMARY_PDF_OPTIONS, downloadLessonSummaryPdf } = await import(
        '../services/lessonPlanPdfExporter'
      );
      const resolvedTeacher = (project.lessonPlan?.officialPrepForm?.teacherName || teacherName || '').trim();
      await downloadLessonSummaryPdf(project, lang, {
        ...DEFAULT_LESSON_SUMMARY_PDF_OPTIONS,
        teacherName: resolvedTeacher,
        schoolName,
      });
      setToast(
        isRtl
          ? 'تم إنشاء وتنزيل ملخص خطة الدرس بصيغة PDF بنجاح.'
          : 'Lesson plan summary exported as a formatted PDF.'
      );
      if (summaryPdfToastTimerRef.current) {
        window.clearTimeout(summaryPdfToastTimerRef.current);
      }
      setSummaryPdfToast({
        title: isRtl
          ? 'تم تصدير ملخص الدرس إلى PDF بنجاح'
          : 'Lesson Summary Exported to PDF',
        detail: isRtl
          ? `تم حفظ ملخص درس «${project.title}» بصيغة PDF في مجلد التنزيلات جاهزًا للطباعة أو المشاركة.`
          : `Saved the formatted PDF summary for "${project.title}" to your Downloads folder, ready to print or share.`,
      });
      summaryPdfToastTimerRef.current = window.setTimeout(() => {
        setSummaryPdfToast(null);
        summaryPdfToastTimerRef.current = null;
      }, 6500);
    } catch (err) {
      openGenerationErrorModal(err, 'export:summary-pdf', () => handleDirectExportSummaryPdf());
    } finally {
      setExportingSummaryPdf(false);
    }
  };

  const handleDirectExportDocx = async () => {
    if (exportingDocx || !project.lessonPlan) return;
    setExportingDocx(true);
    try {
      const { exportLessonPlanDocxDirect } = await import('../services/lessonPlanDocxExporter');
      const resolvedTeacher = (project.lessonPlan?.officialPrepForm?.teacherName || teacherName || '').trim();
      await exportLessonPlanDocxDirect(project, { teacherName: resolvedTeacher, schoolName });
      setToast(
        isRtl
          ? 'تم تصدير خطة الدرس المعتمدة مباشرة كملف Microsoft Word (.docx) منسّق وجاهز للطباعة.'
          : 'Finalized lesson plan exported directly as a formatted Microsoft Word (.docx) document.'
      );
    } catch (err) {
      openGenerationErrorModal(err, 'export:docx', () => handleDirectExportDocx());
    } finally {
      setExportingDocx(false);
    }
  };

  useEffect(() => {
    setProject(initialProject);
    setDirty(false);
    setQFilter('all');
    setQBloomFilter('all');
    setPdfModalOpen(false);
    setProPrintModalOpen(false);
    setCollabModalOpen(false);
    setWorksheetModalOpen(false);
    setExamBuilderOpen(false);
    setDuplicateModalOpen(false);
    setExportMenuOpen(false);
    setGenerationErrorModal(null);
    setToast('');
    setRemoteSyncNotice('');
    setLastAutoSavedAt('');
    lastWrittenEditIdRef.current = '';
    lastAppliedRemoteEditIdRef.current = initialProject.lastEditedBy?.editId || '';
    setActivityLog(loadLessonActivityLog(initialProject.id));
  }, [initialProject.id]);

  // Apply live remote updates AND seamless background hydration (lightweight index -> full lesson)
  useEffect(() => {
    if (initialProject.id !== project.id) return;

    const justHydratedFull = Boolean(project.isLightweightIndex && !initialProject.isLightweightIndex);
    if (justHydratedFull) {
      lastAppliedRemoteEditIdRef.current = initialProject.lastEditedBy?.editId || '';
      setProject(initialProject);
      setDirty(false);
      return;
    }

    const incomingEditId = initialProject.lastEditedBy?.editId || '';
    if (incomingEditId && incomingEditId === lastWrittenEditIdRef.current) return;

    const extractMs = (ts: unknown): number => {
      if (!ts) return 0;
      if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
        try {
          return (ts as { toMillis: () => number }).toMillis();
        } catch {
          return 0;
        }
      }
      if (typeof ts === 'object' && ts !== null && 'seconds' in ts && typeof (ts as { seconds: number }).seconds === 'number') {
        return (ts as { seconds: number }).seconds * 1000;
      }
      return 0;
    };

    const incomingMs = extractMs(initialProject.updatedAt);
    const currentMs = extractMs(project.updatedAt);
    const incomingRev = Number(initialProject.revisionCount || 0);
    const currentRev = Number(project.revisionCount || 0);
    const metaChanged =
      initialProject.status !== project.status ||
      initialProject.isShared !== project.isShared ||
      (initialProject.shareToken || '') !== (project.shareToken || '');
    const isNewer = incomingRev > currentRev || (incomingMs > 0 && incomingMs > currentMs) || metaChanged;
    if (!isNewer) return;

    if (dirtyRef.current && !metaChanged) {
      // Keep local unsaved edits intact if user is mid-keystroke; only merge admin status/sharing flags
      return;
    }

    if (incomingEditId) {
      lastAppliedRemoteEditIdRef.current = incomingEditId;
    }

    setProject((prev) =>
      dirtyRef.current
        ? {
            ...prev,
            status: initialProject.status,
            isShared: initialProject.isShared,
            shareToken: initialProject.shareToken,
          }
        : initialProject
    );

    const editedByOther = Boolean(
      initialProject.lastEditedBy?.uid &&
        effectiveUid &&
        initialProject.lastEditedBy.uid !== effectiveUid
    );
    if (editedByOther || metaChanged) {
      const editorLabel =
        initialProject.lastEditedBy?.displayName ||
        (isRtl ? 'إدارة المنصة' : 'Platform Admin');
      setRemoteSyncNotice(
        isRtl
          ? `تم تحديث الدرس تلقائيًا بأحدث تعديل من ${editorLabel}`
          : `Lesson automatically synced with latest update from ${editorLabel}`
      );
    }
  }, [initialProject, project.id, project.isLightweightIndex, project.updatedAt, project.revisionCount, project.status, project.isShared, project.shareToken, effectiveUid, isRtl]);

  // Real-time Firestore listener for collaborative lessons (owner & invited colleagues)
  useEffect(() => {
    if (!isCollaborationLive || !effectiveUid) {
      setActivePresence([]);
      return;
    }

    const unsubProject = subscribeProjectRealtime(
      project.id,
      (remote, meta) => {
        if (meta.hasPendingWrites) return;
        const incomingEditId = remote.lastEditedBy?.editId || '';
        const editedByOther = Boolean(
          remote.lastEditedBy &&
            remote.lastEditedBy.uid &&
            remote.lastEditedBy.uid !== effectiveUid
        );

        // Skip echoes from our own latest write
        if (incomingEditId && incomingEditId === lastWrittenEditIdRef.current) {
          return;
        }

        // If another colleague edited while we have no pending unsaved keystroke or newer edit arrived
        if (editedByOther && incomingEditId && incomingEditId !== lastAppliedRemoteEditIdRef.current) {
          lastAppliedRemoteEditIdRef.current = incomingEditId;
          setProject(remote);
          setDirty(false);
          onProjectSaved(remote);
          const editorName = remote.lastEditedBy?.displayName || (isRtl ? 'زميل' : 'Colleague');
          setRemoteSyncNotice(
            isRtl
              ? `تم تحديث الدرس الآن بواسطة ${editorName}`
              : `Lesson updated live by ${editorName}`
          );
          return;
        }

        // Always keep collaboration membership/status metadata fresh (e.g., colleague joined/left)
        setProject((prev) => {
          const prevUids = (prev.collaboratorUids || []).join(',');
          const nextUids = (remote.collaboratorUids || []).join(',');
          if (
            prev.collaborationEnabled === remote.collaborationEnabled &&
            prev.collabToken === remote.collabToken &&
            prevUids === nextUids
          ) {
            return prev;
          }
          if (!dirtyRef.current) {
            return remote;
          }
          return {
            ...prev,
            collaborationEnabled: remote.collaborationEnabled,
            collabToken: remote.collabToken,
            collaboratorUids: remote.collaboratorUids,
            collaborators: remote.collaborators,
          };
        });
      },
      () => {
        // Non-fatal: e.g., owner paused collaboration or revoked access
      }
    );

    const unsubPresence = subscribeProjectPresence(
      project.id,
      (members) => setActivePresence(members),
      () => setActivePresence([])
    );

    const isOwnerHere = project.ownerId === effectiveUid;
    void upsertProjectPresence(project.id, effectiveUid, teacherName, activeTab, isOwnerHere);
    const heartbeat = window.setInterval(() => {
      void upsertProjectPresence(project.id, effectiveUid, teacherName, activeTab, isOwnerHere);
    }, 45_000);

    return () => {
      unsubProject();
      unsubPresence();
      window.clearInterval(heartbeat);
      void removeProjectPresence(project.id, effectiveUid);
    };
  }, [isCollaborationLive, project.id, project.ownerId, effectiveUid, teacherName, isRtl]);

  // Update active tab in presence doc when navigating tabs during collaboration
  useEffect(() => {
    if (!isCollaborationLive || !effectiveUid) return;
    const isOwnerHere = project.ownerId === effectiveUid;
    void upsertProjectPresence(project.id, effectiveUid, teacherName, activeTab, isOwnerHere);
  }, [activeTab, isCollaborationLive, project.id, project.ownerId, effectiveUid, teacherName]);

  // Auto-clear transient remote sync notice after 5s
  useEffect(() => {
    if (!remoteSyncNotice) return;
    const t = window.setTimeout(() => setRemoteSyncNotice(''), 5000);
    return () => window.clearTimeout(t);
  }, [remoteSyncNotice]);

  // Warn browser tab close when unsaved edits exist
  useEffect(() => {
    if (!dirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [dirty]);

  // Debounced silent cloud auto-save (1.3s when collaborating live, 3.5s solo) with persistent mobile offline outbox fallback
  useEffect(() => {
    if (
      !dirty ||
      saving ||
      autoSaving ||
      isDemoMode ||
      project.isDemoSample ||
      project.isLightweightIndex ||
      project.status === 'archived' ||
      !project.ownerId ||
      project.ownerId === 'demo'
    ) {
      return;
    }
    const debounceMs = isCollaborationLive ? 1300 : 3500;
    const timer = window.setTimeout(async () => {
      // If teacher is currently offline on mobile, persist to offline outbox for automatic sync on reconnect
      if (!isOnline) {
        if (!isCollaborator) {
          queueProjectUpdateForSync(project.ownerId, project);
        }
        onProjectSaved(project);
        setDirty(false);
        return;
      }
      setAutoSaving(true);
      try {
        if (isCollaborationLive && effectiveUid) {
          const editId = generateEditClientId();
          lastWrittenEditIdRef.current = editId;
          const lastEditedBy = await saveCollaborativeProjectEdit(
            project,
            effectiveUid,
            teacherName,
            editId
          );
          const syncedProj: LessonProject = {
            ...project,
            revisionCount: (project.revisionCount || 1) + 1,
            lastEditedBy,
          };
          setProject(syncedProj);
          setDirty(false);
          onProjectSaved(syncedProj);
        } else {
          await updateProjectInCloud(project);
          setDirty(false);
          onProjectSaved(project);
        }
        draftHistory.clearLocalRecovery();
        setLastAutoSavedAt(
          new Date().toLocaleTimeString(isRtl ? 'ar-SA' : 'en-US', {
            hour: '2-digit',
            minute: '2-digit',
          })
        );
      } catch {
        // Queue in persistent outbox so mobile edits automatically synchronize when connection stabilizes
        if (!isCollaborator) {
          queueProjectUpdateForSync(project.ownerId, project);
        }
        onProjectSaved(project);
      } finally {
        setAutoSaving(false);
      }
    }, debounceMs);
    return () => window.clearTimeout(timer);
  }, [
    dirty,
    project,
    saving,
    autoSaving,
    isDemoMode,
    isOnline,
    isRtl,
    onProjectSaved,
    isCollaborationLive,
    isCollaborator,
    effectiveUid,
    teacherName,
  ]);

  // Broadcast live workspace auto-save status to the top navbar cloud sync indicator badge
  useEffect(() => {
    if (isDemoMode || project.isDemoSample) {
      reportCloudAutoSaveState({
        phase: 'demo',
        sourceLabelAr: project.title,
        sourceLabelEn: project.title,
      });
      return;
    }
    if (saving || autoSaving) {
      reportCloudAutoSaveState({
        phase: 'saving',
        sourceLabelAr: project.title,
        sourceLabelEn: project.title,
      });
    } else if (dirty) {
      reportCloudAutoSaveState({
        phase: isOnline ? 'pending' : 'offline',
        sourceLabelAr: project.title,
        sourceLabelEn: project.title,
      });
    } else {
      reportCloudAutoSaveState({
        phase: isOnline ? 'synced' : 'offline',
        ...(lastAutoSavedAt ? { lastSyncedAt: Date.now() } : {}),
        sourceLabelAr: project.title,
        sourceLabelEn: project.title,
      });
    }
  }, [
    saving,
    autoSaving,
    dirty,
    isOnline,
    isDemoMode,
    project.isDemoSample,
    project.title,
    lastAutoSavedAt,
  ]);

  useEffect(() => {
    return () => {
      reportCloudAutoSaveState({
        phase: isDemoMode ? 'demo' : navigator.onLine ? 'synced' : 'offline',
        sourceLabelAr: undefined,
        sourceLabelEn: undefined,
      });
    };
  }, [isDemoMode]);

  // Immediately flush unsaved edits to the persistent offline outbox when locking a phone screen or switching tabs
  useEffect(() => {
    if (
      !dirty ||
      isDemoMode ||
      project.isDemoSample ||
      project.isLightweightIndex ||
      project.status === 'archived' ||
      !project.ownerId ||
      project.ownerId === 'demo'
    ) {
      return;
    }
    const flushDirtyToOutbox = () => {
      queueProjectUpdateForSync(project.ownerId, project);
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushDirtyToOutbox();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', flushDirtyToOutbox);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', flushDirtyToOutbox);
    };
  }, [dirty, project, isDemoMode]);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab, initialProject.id]);

  useEffect(() => {
    const uidKey = project.ownerId || 'demo';
    isLessonPinnedOffline(uidKey, project.id)
      .then(setIsPinnedOffline)
      .catch(() => setIsPinnedOffline(false));
  }, [project.id, project.ownerId]);

  const loadStudentSubmissions = React.useCallback(async () => {
    if (!project.isShared || !project.shareToken || isDemoMode || isCollaborator) {
      setStudentSubmissions([]);
      return;
    }
    setLoadingSubmissions(true);
    try {
      const list = await fetchSharedActivityResults(project.shareToken);
      setStudentSubmissions(list);
    } catch {
      setStudentSubmissions([]);
    } finally {
      setLoadingSubmissions(false);
    }
  }, [project.isShared, project.shareToken, isDemoMode, isCollaborator]);

  // Real-time visibility-managed Firestore subscription to student task completions
  useEffect(() => {
    const canSubscribeLive = Boolean(
      project.isShared &&
        project.shareToken &&
        !isDemoMode &&
        !project.isDemoSample &&
        isOnline &&
        !isCollaborator &&
        effectiveUid
    );

    if (!canSubscribeLive || !project.shareToken) {
      setLiveSubmissionsConnected(false);
      if (!project.isShared || !project.shareToken) {
        setStudentSubmissions([]);
      }
      return;
    }

    setLoadingSubmissions(true);
    const unsubscribe = subscribeSharedActivityResults(
      project.shareToken,
      (list) => {
        setStudentSubmissions(list);
        setLoadingSubmissions(false);
        setLiveSubmissionsConnected(true);
      },
      () => {
        setLoadingSubmissions(false);
        setLiveSubmissionsConnected(false);
      }
    );

    return () => {
      setLiveSubmissionsConnected(false);
      unsubscribe();
    };
  }, [
    project.isShared,
    project.shareToken,
    project.isDemoSample,
    isDemoMode,
    isOnline,
    isCollaborator,
    effectiveUid,
  ]);

  useEffect(() => {
    if (activeTab === 'history' && !isDemoMode && project.ownerId && project.ownerId !== 'demo') {
      setLoadingRevisions(true);
      fetchProjectRevisions(project.id, project.ownerId)
        .then(setRevisions)
        .catch(() => setRevisions([]))
        .finally(() => setLoadingRevisions(false));

      setLoadingAssets(true);
      fetchProjectAssets(project.id, project.ownerId)
        .then(setAssets)
        .catch(() => setAssets([]))
        .finally(() => setLoadingAssets(false));

      if (!liveSubmissionsConnected) {
        void loadStudentSubmissions();
      }
    } else if (
      activeTab === 'downloads' &&
      !isDemoMode &&
      project.isShared &&
      project.shareToken &&
      !liveSubmissionsConnected
    ) {
      void loadStudentSubmissions();
    }
  }, [
    activeTab,
    isDemoMode,
    project.id,
    project.ownerId,
    project.isShared,
    project.shareToken,
    liveSubmissionsConnected,
    loadStudentSubmissions,
  ]);

  const handleToggleOfflinePin = async () => {
    const uidKey = project.ownerId || 'demo';
    setPinBusy(true);
    try {
      if (isPinnedOffline) {
        await unpinLessonForOffline(uidKey, project.id);
        setIsPinnedOffline(false);
        setToast(isRtl ? 'تمت إزالة الدرس من التخزين المحلي دون اتصال.' : 'Removed lesson from offline storage.');
      } else {
        await pinLessonForOffline(uidKey, project);
        setIsPinnedOffline(true);
        setToast(isRtl ? 'تم حفظ الدرس والنسخة التفاعلية محليًا للعمل دون اتصال (PWA).' : 'Lesson and interactive bundle pinned for offline PWA delivery.');
      }
    } catch {
      setToast(isRtl ? 'تعذر تحديث التخزين المحلي في هذا المتصفح.' : 'Unable to update local offline cache.');
    } finally {
      setPinBusy(false);
    }
  };

  const handleArchiveToCloudStorage = async (kind: 'pptx' | 'html') => {
    if (isDemoMode || !project.ownerId || project.ownerId === 'demo') {
      setToast(isRtl ? 'سجّل الدخول لحفظ الملفات في مساحتك الخاصة على Firebase Storage.' : 'Sign in to archive files in your private Firebase Storage.');
      return;
    }
    setArchivingKind(kind);
    setToast('');
    try {
      let blob: Blob;
      let fileName: string;
      const safeTitle = (project.title || 'lesson').replace(/[^\w\u0600-\u06FF-]+/g, '_').slice(0, 50);
      if (kind === 'pptx') {
        blob = await apiBuildPptxBlob(project);
        fileName = `${safeTitle}.pptx`;
      } else {
        const { buildStandaloneInteractiveHtml } = await import('../services/htmlExporter');
        const html = buildStandaloneInteractiveHtml(project);
        blob = new Blob([html], { type: 'text/html;charset=utf-8' });
        fileName = `${safeTitle}_interactive.html`;
      }
      const created = await archiveExportToFirebaseStorage(project.ownerId, project.id, kind, blob, fileName);
      setAssets((prev) => [created, ...prev]);
      setToast(
        isRtl
          ? `تم حفظ الملف (${fileName}) في مساحتك الخاصة على Firebase Storage ويمكن استعادته من أي جهاز.`
          : `Archived ${fileName} to your private Firebase Storage workspace.`
      );
    } catch (err) {
      openGenerationErrorModal(err, `export:archive-${kind}`, () => handleArchiveToCloudStorage(kind));
    } finally {
      setArchivingKind(null);
    }
  };

  const handleDeleteAsset = async (asset: ProjectAssetMeta) => {
    if (isDemoMode || !project.ownerId) return;
    try {
      await deleteProjectAsset(project.ownerId, project.id, asset.id, asset.storagePath);
      setAssets((prev) => prev.filter((a) => a.id !== asset.id));
      setToast(isRtl ? 'تم حذف الملف من التخزين السحابي.' : 'Deleted file from cloud storage.');
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleLocalChange = (updated: LessonProject, customLabel?: string) => {
    draftHistory.recordBeforeChange(project);
    draftHistory.persistLocalRecovery(updated);
    const nextLog = recordLessonActivityFromDiff(project, updated, customLabel);
    setActivityLog(nextLog);
    setProject(updated);
    setDirty(true);
  };

  const getQuestionKey = (q: QuestionBankItem, fullIdx: number) => q.id || `__q_${fullIdx}`;

  const reorderQuestionBankByKey = (sourceKey: string, targetKey: string) => {
    if (!sourceKey || !targetKey || sourceKey === targetKey) return;
    const bank = project.questionBank || [];
    const fromIdx = bank.findIndex((item, i) => getQuestionKey(item, i) === sourceKey);
    const toIdx = bank.findIndex((item, i) => getQuestionKey(item, i) === targetKey);
    if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return;
    const nextBank = [...bank];
    const [moved] = nextBank.splice(fromIdx, 1);
    nextBank.splice(toIdx, 0, moved);
    handleLocalChange(
      {
        ...project,
        questionBank: nextBank,
      },
      isRtl ? 'إعادة ترتيب أسئلة بنك الأسئلة' : 'Reordered Question Bank items'
    );
  };

  const handleUpdateQuestionBankDifficulty = (
    targetQuestion: QuestionBankItem,
    nextDifficulty: DifficultyLevelKey
  ) => {
    const bank = project.questionBank || [];
    const targetIdx = bank.findIndex(
      (item) =>
        item === targetQuestion ||
        (targetQuestion.id && item.id === targetQuestion.id) ||
        item.question === targetQuestion.question
    );
    if (targetIdx < 0) return;
    if (normalizeDifficultyLevel(bank[targetIdx].difficulty) === nextDifficulty) return;
    const nextBank = bank.map((item, i) =>
      i === targetIdx ? { ...item, difficulty: nextDifficulty } : item
    );
    handleLocalChange(
      {
        ...project,
        questionBank: nextBank,
      },
      isRtl
        ? `تحديث مستوى صعوبة السؤال (${getDifficultyLabel(nextDifficulty, lang)})`
        : `Updated question difficulty (${getDifficultyLabel(nextDifficulty, lang)})`
    );
  };

  const handleQuestionTouchPointerDown = (
    e: React.PointerEvent<HTMLSpanElement>,
    questionKey: string
  ) => {
    if (e.pointerType === 'mouse' || (project.questionBank || []).length < 2) return;
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors
    }
    touchQuestionDragRef.current = { sourceKey: questionKey, targetKey: questionKey };
    setDragQuestionKey(questionKey);
    setDragOverQuestionKey(questionKey);
  };

  const handleQuestionTouchPointerMove = (e: React.PointerEvent<HTMLSpanElement>) => {
    const active = touchQuestionDragRef.current;
    if (!active || e.pointerType === 'mouse') return;
    const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-question-drag-key]');
    if (!hit) return;
    const key = hit.getAttribute('data-question-drag-key');
    if (key && key !== active.targetKey) {
      active.targetKey = key;
      setDragOverQuestionKey(key);
    }
  };

  const handleQuestionTouchPointerEnd = (e: React.PointerEvent<HTMLSpanElement>) => {
    const active = touchQuestionDragRef.current;
    if (!active) return;
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore pointer release errors
      }
    }
    touchQuestionDragRef.current = null;
    if (active.sourceKey !== active.targetKey) {
      reorderQuestionBankByKey(active.sourceKey, active.targetKey);
    }
    setDragQuestionKey(null);
    setDragOverQuestionKey(null);
  };

  const handleRestoreRecoveryDraft = () => {
    if (!draftHistory.recoveryDraft?.data) return;
    draftHistory.recordBeforeChange(project, true);
    setProject(draftHistory.recoveryDraft.data);
    setDirty(true);
    draftHistory.clearLocalRecovery();
    setToast(
      isRtl
        ? 'تمت استعادة المسودة المحلية غير المحفوظة بنجاح.'
        : 'Restored unsaved local recovery draft.'
    );
  };

  const handleAppendTeacherNotes = (notes: string[]) => {
    const cleanedNew = notes.map((line) => line.trim()).filter(Boolean);
    if (cleanedNew.length === 0) return;
    const currentPrep = resolveOfficialPrepForm(project);
    const cleanedExisting = currentPrep.teacherNotes.map((line) => line.trim()).filter(Boolean);
    const nextPlan = project.lessonPlan
      ? {
          ...project.lessonPlan,
          officialPrepForm: {
            ...currentPrep,
            teacherNotes: [...cleanedExisting, ...cleanedNew],
          },
        }
      : {
          officialPrepForm: {
            ...currentPrep,
            teacherNotes: [...cleanedExisting, ...cleanedNew],
          },
          objectives: [],
          warmUp: { hook: '', minutes: 5, teacherPrompt: '', origin: 'ai_suggestion' as const },
          priorKnowledge: { questions: [], connectionNote: '' },
          contentStages: [],
          strategies: [],
          activities: [],
          realLifeApplications: [],
          criticalQuestions: [],
          formativeAssessment: [],
          summativeAssessment: [],
          homework: { optional: true, task: '', estimatedMinutes: 10 },
          timeline: [],
        };

    handleLocalChange(
      {
        ...project,
        lessonPlan: nextPlan,
      },
      isRtl ? 'إضافة ملاحظة إلى ملاحظات المعلم' : 'Added note to Teacher Notes'
    );
    setToast(
      isRtl
        ? 'تمت إضافة الملاحظة مباشرة إلى قسم «ملاحظات المعلم» في خطة الدرس.'
        : 'Note added directly to Teacher Notes in the Lesson Plan.'
    );
  };

  const handleUndoActivityEntry = (entryId: string) => {
    if (project.status === 'archived') {
      setToast(
        isRtl
          ? 'المشروع مؤرشف ومقفل؛ قم باستعادته من الأرشيف أولًا لإجراء التراجع.'
          : 'Project is archived and locked; unarchive it first to undo changes.'
      );
      return;
    }
    const result = applyActivityUndo(project, entryId);
    if (!result) return;
    setProject(result.restoredProject);
    setActivityLog(result.entries);
    setDirty(true);
    setToast(
      isRtl
        ? `تم التراجع عن «${result.revertedEntry.actionLabelAr}»؛ سيتم الحفظ السحابي تلقائيًا أو اضغط "حفظ التعديلات".`
        : `Reverted "${result.revertedEntry.actionLabelEn}"; changes will auto-save or click Save Changes.`
    );
  };

  const handleClearActivityLog = () => {
    const cleared = clearLessonActivityLog(project.id);
    setActivityLog(cleared);
    setToast(isRtl ? 'تم مسح سجل نشاط الدرس.' : 'Lesson activity log cleared.');
  };

  const handleSaveCloud = async (revisionLabel?: string) => {
    if (isDemoMode || project.isDemoSample) {
      setToast(isRtl ? 'التعديلات محفوظة محليًا للعرض التجريبي فقط؛ سجّل الدخول للحفظ السحابي الدائم.' : 'Demo edits stay local; sign in for cloud persistence.');
      setDirty(false);
      onProjectSaved(project);
      return;
    }
    setSaving(true);
    setToast('');
    try {
      if (isCollaborationLive && effectiveUid) {
        const editId = generateEditClientId();
        lastWrittenEditIdRef.current = editId;
        const lastEditedBy = await saveCollaborativeProjectEdit(
          project,
          effectiveUid,
          teacherName,
          editId
        );
        const synced: LessonProject = {
          ...project,
          revisionCount: (project.revisionCount || 1) + 1,
          lastEditedBy,
        };
        setProject(synced);
        setDirty(false);
        draftHistory.clearLocalRecovery();
        setLastAutoSavedAt(
          new Date().toLocaleTimeString(isRtl ? 'ar-SA' : 'en-US', {
            hour: '2-digit',
            minute: '2-digit',
          })
        );
        onProjectSaved(synced);
        setToast(
          isRtl
            ? 'تم حفظ ومزامنة التعديلات فورياً مع فريق العمل الجماعي.'
            : 'Changes saved and synced live with collaborators.'
        );
      } else {
        await updateProjectInCloud(project, revisionLabel || (isRtl ? 'تحديث محتوى الدرس' : 'Lesson content update'));
        setDirty(false);
        draftHistory.clearLocalRecovery();
        setLastAutoSavedAt(
          new Date().toLocaleTimeString(isRtl ? 'ar-SA' : 'en-US', {
            hour: '2-digit',
            minute: '2-digit',
          })
        );
        onProjectSaved(project);
        setToast(isRtl ? 'تم حفظ المشروع والنسخة الاحتياطية في السحابة بنجاح.' : 'Project and revision snapshot saved to cloud.');
      }
    } catch (err) {
      setToast(err instanceof Error ? err.message : isRtl ? 'تعذر الحفظ السحابي.' : 'Cloud save failed.');
    } finally {
      setSaving(false);
    }
  };

  // Ref for stable Ctrl+S / Cmd+S shortcut without stale closure
  const saveShortcutRef = useRef<() => void>(() => {});
  saveShortcutRef.current = () => {
    if (saving) return;
    if (!dirty) {
      setToast(
        isRtl
          ? 'جميع تعديلات الدرس محفوظة بالفعل.'
          : 'All lesson changes are already saved.'
      );
      return;
    }
    void handleSaveCloud();
  };

  const tabSwitchRef = useRef<(delta: -1 | 1) => void>(() => {});

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveShortcutRef.current();
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        e.preventDefault();
        const isNext = isRtl ? e.key === 'ArrowLeft' : e.key === 'ArrowRight';
        tabSwitchRef.current(isNext ? 1 : -1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isRtl]);

  const handleToggleShare = async () => {
    if (isDemoMode || project.isDemoSample) {
      setToast(isRtl ? 'سجّل الدخول لمشاركة مشاريعك الخاصة عبر روابط آمنة.' : 'Sign in to share your own projects.');
      return;
    }
    setSharingBusy(true);
    try {
      const enable = !project.isShared;
      const token = await toggleProjectShareLink(project, teacherName, enable);
      const updated: LessonProject = {
        ...project,
        isShared: enable,
        shareToken: token || project.shareToken,
      };
      setProject(updated);
      onProjectSaved(updated);
      setToast(
        enable
          ? isRtl
            ? 'تم إنشاء رابط مشاركة آمن للقراءة فقط دون كشف بياناتك الشخصية.'
            : 'Read-only secure share link created.'
          : isRtl
          ? 'تم إيقاف المشاركة وعاد المشروع خاصًا بالكامل.'
          : 'Sharing disabled; project is private again.'
      );
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Share error');
    } finally {
      setSharingBusy(false);
    }
  };

  const shareUrl =
    project.isShared && project.shareToken
      ? buildPublicShareUrl(`/?share=${encodeURIComponent(project.shareToken)}`)
      : '';

  const copyShareUrl = async () => {
    if (!shareUrl) return;
    await navigator.clipboard.writeText(shareUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const timelineTotal = (project.lessonPlan?.timeline || []).reduce((s, t) => s + (Number(t.minutes) || 0), 0);
  const officialPrepRows = project.lessonPlan?.officialPrepForm?.rows;
  const officialPrepTotal = officialPrepRows?.length
    ? officialPrepRows.reduce((s, r) => s + (Number(r.minutes) || 0), 0)
    : null;
  const effectivePlannedTotal = officialPrepTotal !== null ? officialPrepTotal : timelineTotal;
  const timingMatches = effectivePlannedTotal === project.durationMinutes;

  const projectQuestionsByType = (project.questionBank || []).filter(
    (q) => qFilter === 'all' || q.type === qFilter
  );
  const projectQuestionsBeforeDifficulty = projectQuestionsByType.filter(
    (q) => qBloomFilter === 'all' || normalizeBloomLevel(q.bloomLevel) === qBloomFilter
  );
  const projectDifficultyCounts = computeDifficultyDistribution(
    projectQuestionsBeforeDifficulty
  ).reduce(
    (acc, item) => {
      acc[item.key] = item.count;
      return acc;
    },
    { easy: 0, medium: 0, hard: 0 } as Record<DifficultyLevelKey, number>
  );
  const projectQuestionsBeforeBloom = projectQuestionsByType.filter(
    (q) =>
      qDifficultyFilter === 'all' ||
      normalizeDifficultyLevel(q.difficulty) === qDifficultyFilter
  );
  const projectBloomCounts = computeBloomDistribution(projectQuestionsBeforeBloom).reduce(
    (acc, item) => {
      acc[item.key] = item.count;
      return acc;
    },
    {
      remember: 0,
      understand: 0,
      apply: 0,
      analyze: 0,
      evaluate: 0,
      create: 0,
    } as Record<BloomLevelKey, number>
  );
  const filteredQuestions = projectQuestionsBeforeBloom.filter(
    (q) => qBloomFilter === 'all' || normalizeBloomLevel(q.bloomLevel) === qBloomFilter
  );
  const hasProjectQuestionFilters =
    qFilter !== 'all' || qBloomFilter !== 'all' || qDifficultyFilter !== 'all';

  const readinessSummary = computeProjectModuleReadiness(project, lang);

  const handleSafeBack = async () => {
    if (
      dirty &&
      !isDemoMode &&
      !project.isDemoSample &&
      isOnline &&
      project.status !== 'archived' &&
      project.ownerId &&
      project.ownerId !== 'demo'
    ) {
      try {
        await updateProjectInCloud(project);
        onProjectSaved(project);
      } catch {
        // Proceed back even if network hiccups
      }
    }
    onBack();
  };

  const flashcardDeckCount = useMemo(
    () => buildLessonFlashcards(project, lang).length,
    [project, lang]
  );

  const tabs: {
    id: WorkspaceTab;
    label: string;
    icon: React.ReactNode;
    iconBoxIdle: string;
    iconBoxActive: string;
    cardActive: string;
    cardIdle: string;
  }[] = [
    {
      id: 'downloads',
      label: isRtl ? 'النتائج والتنزيلات' : 'Results & Downloads',
      icon: <FolderDown className="w-4 h-4" />,
      iconBoxIdle: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300',
      iconBoxActive: 'bg-emerald-600 text-white shadow-xs',
      cardActive: 'bg-emerald-50 border-emerald-400 text-emerald-950 dark:bg-emerald-950/45 dark:border-emerald-500/70 dark:text-emerald-100 shadow-xs',
      cardIdle: 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-emerald-300 dark:hover:border-emerald-700 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/20',
    },
    {
      id: 'plan',
      label: isRtl ? 'نموذج التحضير المعتمد' : 'Official Prep Plan',
      icon: <BookOpen className="w-4 h-4" />,
      iconBoxIdle: 'bg-blue-100 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300',
      iconBoxActive: 'bg-blue-600 text-white shadow-xs',
      cardActive: 'bg-blue-50 border-blue-400 text-blue-950 dark:bg-blue-950/45 dark:border-blue-500/70 dark:text-blue-100 shadow-xs',
      cardIdle: 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-blue-300 dark:hover:border-blue-700 hover:bg-blue-50/40 dark:hover:bg-blue-950/20',
    },
    {
      id: 'assistant',
      label: isRtl ? 'مساعد الحصة الذكي' : 'Smart Assistant',
      icon: <Bot className="w-4 h-4" />,
      iconBoxIdle: 'bg-violet-100 text-violet-700 dark:bg-violet-950/70 dark:text-violet-300',
      iconBoxActive: 'bg-violet-600 text-white shadow-xs',
      cardActive: 'bg-violet-50 border-violet-400 text-violet-950 dark:bg-violet-950/45 dark:border-violet-500/70 dark:text-violet-100 shadow-xs',
      cardIdle: 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-violet-300 dark:hover:border-violet-700 hover:bg-violet-50/40 dark:hover:bg-violet-950/20',
    },
    {
      id: 'interactive',
      label: isRtl ? 'الدرس التفاعلي' : 'Interactive Lesson',
      icon: <Layers className="w-4 h-4" />,
      iconBoxIdle: 'bg-sky-100 text-sky-700 dark:bg-sky-950/70 dark:text-sky-300',
      iconBoxActive: 'bg-sky-600 text-white shadow-xs',
      cardActive: 'bg-sky-50 border-sky-400 text-sky-950 dark:bg-sky-950/45 dark:border-sky-500/70 dark:text-sky-100 shadow-xs',
      cardIdle: 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-sky-300 dark:hover:border-sky-700 hover:bg-sky-50/40 dark:hover:bg-sky-950/20',
    },
    {
      id: 'presentation',
      label: isRtl ? 'PowerPoint والتصميم' : 'PowerPoint & Studio',
      icon: <Presentation className="w-4 h-4" />,
      iconBoxIdle: 'bg-orange-100 text-orange-700 dark:bg-orange-950/70 dark:text-orange-300',
      iconBoxActive: 'bg-orange-600 text-white shadow-xs',
      cardActive: 'bg-orange-50 border-orange-400 text-orange-950 dark:bg-orange-950/45 dark:border-orange-500/70 dark:text-orange-100 shadow-xs',
      cardIdle: 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-orange-300 dark:hover:border-orange-700 hover:bg-orange-50/40 dark:hover:bg-orange-950/20',
    },
    {
      id: 'flashcards',
      label: isRtl ? 'بطاقات المراجعة السريعة' : 'Flashcard Review',
      icon: <BookMarked className="w-4 h-4" />,
      iconBoxIdle: 'bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300',
      iconBoxActive: 'bg-amber-500 text-white shadow-xs',
      cardActive: 'bg-amber-50 border-amber-400 text-amber-950 dark:bg-amber-950/45 dark:border-amber-500/70 dark:text-amber-100 shadow-xs',
      cardIdle: 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-amber-300 dark:hover:border-amber-700 hover:bg-amber-50/40 dark:hover:bg-amber-950/20',
    },
    {
      id: 'mindmap',
      label: isRtl ? 'الخريطة الذهنية والبطاقات' : 'Mind Map & Flashcards',
      icon: <Network className="w-4 h-4" />,
      iconBoxIdle: 'bg-teal-100 text-teal-700 dark:bg-teal-950/70 dark:text-teal-300',
      iconBoxActive: 'bg-teal-600 text-white shadow-xs',
      cardActive: 'bg-teal-50 border-teal-400 text-teal-950 dark:bg-teal-950/45 dark:border-teal-500/70 dark:text-teal-100 shadow-xs',
      cardIdle: 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-teal-300 dark:hover:border-teal-700 hover:bg-teal-50/40 dark:hover:bg-teal-950/20',
    },
    {
      id: 'classroom-coach',
      label: isRtl ? 'حماس الطلاب ومحاكاة الفصل' : 'Enthusiasm & Roleplay',
      icon: <Flame className="w-4 h-4" />,
      iconBoxIdle: 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300',
      iconBoxActive: 'bg-rose-600 text-white shadow-xs',
      cardActive: 'bg-rose-50 border-rose-400 text-rose-950 dark:bg-rose-950/45 dark:border-rose-500/70 dark:text-rose-100 shadow-xs',
      cardIdle: 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-rose-300 dark:hover:border-rose-700 hover:bg-rose-50/40 dark:hover:bg-rose-950/20',
    },
    {
      id: 'competition',
      label: isRtl ? 'المسابقة الإلكترونية' : 'Electronic Competition',
      icon: <Trophy className="w-4 h-4" />,
      iconBoxIdle: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-950/70 dark:text-yellow-300',
      iconBoxActive: 'bg-yellow-600 text-white shadow-xs',
      cardActive: 'bg-yellow-50 border-yellow-400 text-yellow-950 dark:bg-yellow-950/45 dark:border-yellow-500/70 dark:text-yellow-100 shadow-xs',
      cardIdle: 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-yellow-300 dark:hover:border-yellow-700 hover:bg-yellow-50/40 dark:hover:bg-yellow-950/20',
    },
    {
      id: 'game',
      label: isRtl ? 'مركز الألعاب التفاعلية' : 'Interactive Game Hub',
      icon: <Gamepad2 className="w-4 h-4" />,
      iconBoxIdle: 'bg-purple-100 text-purple-700 dark:bg-purple-950/70 dark:text-purple-300',
      iconBoxActive: 'bg-purple-600 text-white shadow-xs',
      cardActive: 'bg-purple-50 border-purple-400 text-purple-950 dark:bg-purple-950/45 dark:border-purple-500/70 dark:text-purple-100 shadow-xs',
      cardIdle: 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-purple-300 dark:hover:border-purple-700 hover:bg-purple-50/40 dark:hover:bg-purple-950/20',
    },
    {
      id: 'reel',
      label: isRtl ? 'فيديو ريلز تربوي' : 'Educational Reels',
      icon: <Film className="w-4 h-4" />,
      iconBoxIdle: 'bg-pink-100 text-pink-700 dark:bg-pink-950/70 dark:text-pink-300',
      iconBoxActive: 'bg-pink-600 text-white shadow-xs',
      cardActive: 'bg-pink-50 border-pink-400 text-pink-950 dark:bg-pink-950/45 dark:border-pink-500/70 dark:text-pink-100 shadow-xs',
      cardIdle: 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-pink-300 dark:hover:border-pink-700 hover:bg-pink-50/40 dark:hover:bg-pink-950/20',
    },
    {
      id: 'questions',
      label: isRtl ? 'بنك الأسئلة' : 'Question Bank',
      icon: <FileQuestion className="w-4 h-4" />,
      iconBoxIdle: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300',
      iconBoxActive: 'bg-indigo-600 text-white shadow-xs',
      cardActive: 'bg-indigo-50 border-indigo-400 text-indigo-950 dark:bg-indigo-950/45 dark:border-indigo-500/70 dark:text-indigo-100 shadow-xs',
      cardIdle: 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-indigo-300 dark:hover:border-indigo-700 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/20',
    },
    {
      id: 'audit',
      label: isRtl ? 'التحقق وجودة المصدر' : 'Quality Audit',
      icon: <ShieldCheck className="w-4 h-4" />,
      iconBoxIdle: 'bg-green-100 text-green-700 dark:bg-green-950/70 dark:text-green-300',
      iconBoxActive: 'bg-green-600 text-white shadow-xs',
      cardActive: 'bg-green-50 border-green-400 text-green-950 dark:bg-green-950/45 dark:border-green-500/70 dark:text-green-100 shadow-xs',
      cardIdle: 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-green-300 dark:hover:border-green-700 hover:bg-green-50/40 dark:hover:bg-green-950/20',
    },
    {
      id: 'history',
      label: isRtl ? 'سجل النشاط والنسخ' : 'Activity & Revisions',
      icon: <History className="w-4 h-4" />,
      iconBoxIdle: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-950/70 dark:text-cyan-300',
      iconBoxActive: 'bg-cyan-600 text-white shadow-xs',
      cardActive: 'bg-cyan-50 border-cyan-400 text-cyan-950 dark:bg-cyan-950/45 dark:border-cyan-500/70 dark:text-cyan-100 shadow-xs',
      cardIdle: 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-cyan-300 dark:hover:border-cyan-700 hover:bg-cyan-50/40 dark:hover:bg-cyan-950/20',
    },
  ];

  const latestUndoableActivity = activityLog.find((entry) => !entry.undone) || null;
  const activeActivityCount = activityLog.filter((entry) => !entry.undone).length;

  return (
    <div className="lesson-reading-surface space-y-4 sm:space-y-6">
      {/* Project Header & Export Actions — Responsive 2-Column Grid for Tablets & Desktop */}
      <div className="app-surface-card rounded-2xl p-3.5 sm:p-5 md:p-6 space-y-4 sm:space-y-5 no-print transition-colors">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 sm:gap-5 items-start">
          {/* Column 1: Lesson Identity, Breadcrumb & Quick Metadata Controls */}
          <div className="md:col-span-5 xl:col-span-5 space-y-2.5 min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <button
                type="button"
                onClick={() => void handleSafeBack()}
                className="font-semibold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)] hover:underline whitespace-nowrap shrink-0"
              >
                {isRtl ? 'المشاريع' : 'Projects'}
              </button>
              <span aria-hidden="true">/</span>
              <span className="font-medium text-slate-700 dark:text-slate-300">{project.subject}</span>
              {project.stage && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{project.stage}</span>
                </>
              )}
              {project.grade && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{project.grade}</span>
                </>
              )}
              {project.semester && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{project.semester}</span>
                </>
              )}
              {project.isDemoSample && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-bold text-amber-700 dark:text-amber-400">
                    {isRtl ? 'نموذج عرض تجريبي' : 'Demo Sample'}
                  </span>
                </>
              )}
            </div>

            <h1 className="text-xl lg:text-2xl font-extrabold text-[#0B1F3A] dark:text-white leading-snug text-balance">
              {stripAdaptedTitleSuffix(project.title)}
            </h1>

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => setShowDurationEditor((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-800 text-xs font-bold font-mono-num tabular-nums text-[#0B1F3A] dark:text-slate-200 hover:border-[var(--brand-accent-strong)] transition-colors whitespace-nowrap shrink-0"
                title={isRtl ? 'تعديل مدة الدرس المعتمدة وإعادة توزيع أوقات التحضير تلقائيًا' : 'Edit approved lesson duration and auto-recalculate timings'}
              >
                <Clock className="w-3.5 h-3.5 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
                <span>
                  {project.durationMinutes} {isRtl ? 'دقيقة' : 'min'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setShowTaxonomyEditor((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-800 text-xs font-semibold text-[#0B1F3A] dark:text-slate-200 hover:border-[var(--brand-accent-strong)] transition-colors whitespace-nowrap shrink-0"
              >
                <FolderTree className="w-3.5 h-3.5 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
                <span>{isRtl ? 'تصنيف الصف والفصل' : 'Stage & Term'}</span>
              </button>
            </div>

            {project.isLightweightIndex && (
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#A58032] dark:text-[#D8BA75] pt-0.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span>
                  {isRtl
                    ? 'جارٍ استكمال تحميل تفاصيل الدرس الكاملة...'
                    : 'Loading full lesson content...'}
                </span>
              </div>
            )}

            {(isCollaborationLive || remoteSyncNotice) && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs pt-0.5">
                {isCollaborationLive && (
                  <button
                    type="button"
                    onClick={() => setCollabModalOpen(true)}
                    className="inline-flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>
                      {isCollaborator
                        ? isRtl
                          ? 'تعديل جماعي مشترك مباشر'
                          : 'Live Co-Editing Session'
                        : isRtl
                        ? 'العمل الجماعي المباشر مفعّل'
                        : 'Live Collaboration Active'}
                    </span>
                    {activePresence.length > 0 && (
                      <span className="font-mono-num tabular-nums text-slate-600 dark:text-slate-300 font-semibold">
                        · {activePresence.length} {isRtl ? 'متصل الآن' : 'online'}
                      </span>
                    )}
                  </button>
                )}
                {remoteSyncNotice && (
                  <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                    · {remoteSyncNotice}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Column 2: Streamlined Primary Action Bar + Organized Tools Menu */}
          <div className="md:col-span-7 xl:col-span-7 flex flex-col gap-2.5 min-w-0 md:border-s md:border-slate-200/80 dark:md:border-slate-800 md:ps-5">
            {/* Primary Focused Actions — Balanced 2-Column Grid on Mobile, Wrapped Row on Tablet/Desktop */}
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 md:justify-end">
              <button
                type="button"
                onClick={() => void handleSaveCloud()}
                disabled={saving || autoSaving || !dirty}
                className={`w-full sm:w-auto inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 sm:px-3.5 py-2 rounded-xl sm:rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  dirty
                    ? 'bg-[var(--brand-primary)] text-white hover:bg-[var(--brand-primary-hover)]'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-not-allowed'
                }`}
              >
                {saving || autoSaving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span className="truncate">
                  {autoSaving
                    ? isRtl
                      ? 'حفظ تلقائي...'
                      : 'Auto-saving...'
                    : dirty
                    ? isRtl
                      ? 'حفظ التعديلات'
                      : 'Save Changes'
                    : lastAutoSavedAt
                    ? isRtl
                      ? `محفوظ (${lastAutoSavedAt})`
                      : `Saved (${lastAutoSavedAt})`
                    : isRtl
                    ? 'محفوظ'
                    : 'Saved'}
                </span>
              </button>

              {/* Live Classroom Delivery Mode */}
              <button
                type="button"
                onClick={() => setClassroomModeOpen(true)}
                title={
                  isRtl
                    ? 'تشغيل وضع الحصة الصفية المباشرة (الشرائح + المؤقت + QR + الاختيار العشوائي للطلاب)'
                    : 'Launch Live Classroom Mode (Slides + Timer + QR + Random Student Picker)'
                }
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 sm:px-3.5 py-2 rounded-xl sm:rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-extrabold transition-colors whitespace-nowrap shrink-0 shadow-xs"
              >
                <Maximize2 className="w-3.5 h-3.5 text-emerald-200" />
                <span>{isRtl ? 'وضع الحصة' : 'Classroom Mode'}</span>
              </button>

              {/* 1-Click Quick Export (PDF / Word .docx / PowerPoint .pptx) — full row span on mobile for crisp split-button ergonomics */}
              <div className="col-span-2 sm:col-span-1 w-full sm:w-auto">
                <QuickExportPresetDropdown
                  project={project}
                  lang={lang}
                  teacherName={teacherName}
                  schoolName={schoolName}
                  onUpdateProject={handleLocalChange}
                  onNotify={(msg) => setToast(msg)}
                  onExportError={(err, ctxKey, retry) => openGenerationErrorModal(err, ctxKey, retry)}
                />
              </div>

              {/* Professional Print */}
              <button
                type="button"
                onClick={() => setProPrintModalOpen(true)}
                title={
                  isRtl
                    ? 'طباعة احترافية A4 لخطة الدرس والأسئلة'
                    : 'Print-optimized A4 lesson plan & questions'
                }
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-2 rounded-xl sm:rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[#0B1F3A] dark:text-slate-100 text-xs font-bold hover:border-[var(--brand-accent-strong)] transition-colors whitespace-nowrap shrink-0"
              >
                <Printer className="w-3.5 h-3.5 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
                <span>{isRtl ? 'طباعة' : 'Print'}</span>
              </button>

              {/* Student QR */}
              <button
                type="button"
                onClick={() => setQrExportModalOpen(true)}
                title={
                  isRtl
                    ? 'توليد وتصدير رمز QR فوري للطلاب'
                    : 'Generate and export instant student QR code'
                }
                className={`w-full sm:w-auto inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-2 rounded-xl sm:rounded-lg border text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  project.isShared && project.shareToken
                    ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[#0B1F3A] dark:text-slate-100 hover:border-[#A58032]'
                }`}
              >
                <QrCode
                  className={`w-3.5 h-3.5 ${
                    project.isShared && project.shareToken
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]'
                  }`}
                />
                <span>{isRtl ? 'QR للطلاب' : 'Student QR'}</span>
              </button>

              {/* Consolidated Organized More Tools & Exports Dropdown (Mobile Bottom Sheet / Desktop Popover) */}
              <div className="relative col-span-2 sm:col-span-1 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setExportMenuOpen((prev) => !prev)}
                  aria-expanded={exportMenuOpen}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-0 px-3 py-2 rounded-xl sm:rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[var(--brand-accent-strong)] transition-colors whitespace-nowrap shrink-0"
                >
                  <MoreHorizontal className="w-4 h-4 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
                  <span>{isRtl ? 'أدوات وتصدير' : 'More Tools'}</span>
                  <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${exportMenuOpen ? 'rotate-180' : ''}`} />
                </button>

                {exportMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 bg-slate-950/35 sm:bg-transparent backdrop-blur-[1px] sm:backdrop-blur-none z-40 sm:z-20"
                      onClick={() => setExportMenuOpen(false)}
                      aria-hidden="true"
                    />
                    <div className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] max-h-[65dvh] sm:max-h-[75vh] sm:absolute sm:inset-auto sm:end-0 sm:mt-2 sm:w-72 overflow-y-auto rounded-2xl sm:rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl sm:shadow-xl py-2 z-50 sm:z-30 text-xs">
                      <div className="sm:hidden w-10 h-1 rounded-full bg-slate-200 dark:bg-slate-700 mx-auto mb-2" aria-hidden="true" />
                      <p className="px-3.5 py-1 text-[10px] font-extrabold text-slate-400 dark:text-slate-500">
                        {isRtl ? 'أدوات المعلم والحصة' : 'Classroom & Teacher Tools'}
                      </p>

                      <button
                        type="button"
                        onClick={() => {
                          setExportMenuOpen(false);
                          setActiveTab('assistant');
                        }}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-start font-semibold text-[#0B1F3A] dark:text-slate-200 hover:bg-[#F7F9FC] dark:hover:bg-slate-800"
                      >
                        <Bot className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                        <span>{isRtl ? 'مساعد الحصة الذكي' : 'Smart Lesson Assistant'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setExportMenuOpen(false);
                          setAudioBriefingOpen(true);
                        }}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-start font-semibold text-[#0B1F3A] dark:text-slate-200 hover:bg-[#F7F9FC] dark:hover:bg-slate-800"
                      >
                        <Headphones className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                        <span>{isRtl ? 'استماع للتحضير الصوتي (TTS)' : 'Audio Briefing (TTS)'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setExportMenuOpen(false);
                          setCollabModalOpen(true);
                        }}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-start font-semibold text-[#0B1F3A] dark:text-slate-200 hover:bg-[#F7F9FC] dark:hover:bg-slate-800"
                      >
                        <Users className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>
                          {isRtl ? 'العمل الجماعي المباشر' : 'Live Collaboration'}
                          {isCollaborationLive && activePresence.length > 0 ? ` (${activePresence.length})` : ''}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setExportMenuOpen(false);
                          setActiveTab('flashcards');
                        }}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-start font-semibold text-[#0B1F3A] dark:text-slate-200 hover:bg-[#F7F9FC] dark:hover:bg-slate-800"
                      >
                        <BookMarked className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        <span>
                          {isRtl ? `بطاقات المراجعة (${flashcardDeckCount})` : `Flashcard Review (${flashcardDeckCount})`}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setExportMenuOpen(false);
                          setActiveTab('history');
                        }}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-start font-semibold text-[#0B1F3A] dark:text-slate-200 hover:bg-[#F7F9FC] dark:hover:bg-slate-800"
                      >
                        <Activity className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                        <span>
                          {isRtl ? 'سجل النشاط والنسخ' : 'Activity Log & Versions'}
                          {activeActivityCount > 0 ? ` (${activeActivityCount})` : ''}
                        </span>
                      </button>

                      <div className="my-1.5 border-t border-slate-100 dark:border-slate-800" />
                      <p className="px-3.5 py-1 text-[10px] font-extrabold text-slate-400 dark:text-slate-500">
                        {isRtl ? 'خيارات التصدير والطباعة' : 'Export & Print Formats'}
                      </p>

                      <button
                        type="button"
                        onClick={() => {
                          setExportMenuOpen(false);
                          setActiveTab('downloads');
                        }}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-start font-semibold text-[#0B1F3A] dark:text-slate-200 hover:bg-[#F7F9FC] dark:hover:bg-slate-800"
                      >
                        <FolderDown className="w-3.5 h-3.5 text-[#0B1F3A] dark:text-[#E5C87B] shrink-0" />
                        <span>{isRtl ? 'مركز النتائج والتنزيلات والتحليلات' : 'Results, Analytics & Downloads'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={exportingDocx || !project.lessonPlan}
                        onClick={() => {
                          setExportMenuOpen(false);
                          void handleDirectExportDocx();
                        }}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-start font-semibold text-[#0B1F3A] dark:text-slate-200 hover:bg-[#F7F9FC] dark:hover:bg-slate-800 disabled:opacity-50"
                      >
                        <FileText className="w-3.5 h-3.5 text-[#2B579A] dark:text-blue-400 shrink-0" />
                        <span>{isRtl ? 'تصدير التحضير Word (.docx)' : 'Export Plan Word (.docx)'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={!project.presentation?.slides?.length}
                        onClick={() => {
                          setExportMenuOpen(false);
                          setPptxPaletteModalOpen(true);
                        }}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-start font-semibold text-[#0B1F3A] dark:text-slate-200 hover:bg-[#F7F9FC] dark:hover:bg-slate-800 disabled:opacity-50"
                      >
                        <Presentation className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span>{isRtl ? 'تحميل عرض PowerPoint (PPTX)' : 'Download PowerPoint (PPTX)'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={async () => {
                          setExportMenuOpen(false);
                          const { downloadStandaloneHtml } = await import('../services/htmlExporter');
                          downloadStandaloneHtml(project);
                        }}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-start font-semibold text-[#0B1F3A] dark:text-slate-200 hover:bg-[#F7F9FC] dark:hover:bg-slate-800"
                      >
                        <Layers className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                        <span>{isRtl ? 'تحميل الدرس التفاعلي (HTML)' : 'Download Interactive (HTML)'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={exportingSummaryPdf || !project.lessonPlan}
                        onClick={() => {
                          setExportMenuOpen(false);
                          void handleDirectExportSummaryPdf();
                        }}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-start font-semibold text-[#0B1F3A] dark:text-slate-200 hover:bg-[#F7F9FC] dark:hover:bg-slate-800 disabled:opacity-50"
                      >
                        <FileText className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                        <span>{isRtl ? 'تنزيل ملخص خطة الدرس (PDF)' : 'Export Lesson Summary (PDF)'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setExportMenuOpen(false);
                          setPdfModalOpen(true);
                        }}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-start font-semibold text-[#0B1F3A] dark:text-slate-200 hover:bg-[#F7F9FC] dark:hover:bg-slate-800"
                      >
                        <Printer className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        <span>{isRtl ? 'عرض الطباعة والهوية المدرسية' : 'Print View & School Branding'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setExportMenuOpen(false);
                          setWorksheetModalOpen(true);
                        }}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-start font-semibold text-[#0B1F3A] dark:text-slate-200 hover:bg-[#F7F9FC] dark:hover:bg-slate-800"
                      >
                        <ClipboardList className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>{isRtl ? 'بطاقة نشاط للطلبة' : 'Student Worksheet'}</span>
                      </button>

                      <div className="my-1.5 border-t border-slate-100 dark:border-slate-800" />
                      <p className="px-3.5 py-1 text-[10px] font-extrabold text-slate-400 dark:text-slate-500">
                        {isRtl ? 'إدارة الدرس' : 'Lesson Actions'}
                      </p>

                      {project.lessonPlan && (
                        <button
                          type="button"
                          onClick={() => {
                            setExportMenuOpen(false);
                            const synced = syncOutputsFromApprovedLesson(project);
                            handleLocalChange(synced);
                            setToast(
                              isRtl
                                ? 'تمت مزامنة عرض PowerPoint والدرس التفاعلي HTML من محتوى الخطة المعتمدة.'
                                : 'PowerPoint deck and Interactive HTML lesson synced from approved lesson plan.'
                            );
                          }}
                          className="w-full flex items-center gap-2.5 px-3.5 py-2 text-start font-semibold text-[#0B1F3A] dark:text-slate-200 hover:bg-[#F7F9FC] dark:hover:bg-slate-800"
                        >
                          <RefreshCw className="w-3.5 h-3.5 text-[#A58032] shrink-0" />
                          <span>{isRtl ? 'مزامنة المخرجات مع التحضير' : 'Sync Outputs from Plan'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setExportMenuOpen(false);
                          setDuplicateModalOpen(true);
                        }}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-start font-semibold text-[#0B1F3A] dark:text-slate-200 hover:bg-[#F7F9FC] dark:hover:bg-slate-800"
                      >
                        <CopyPlus className="w-3.5 h-3.5 text-[#A58032] shrink-0" />
                        <span>{isRtl ? 'استنساخ وتكييف الدرس' : 'Duplicate & Adapt'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={pinBusy}
                        onClick={() => {
                          setExportMenuOpen(false);
                          void handleToggleOfflinePin();
                        }}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2 text-start font-semibold text-[#0B1F3A] dark:text-slate-200 hover:bg-[#F7F9FC] dark:hover:bg-slate-800 disabled:opacity-50"
                      >
                        <HardDriveDownload className={`w-3.5 h-3.5 shrink-0 ${isPinnedOffline ? 'text-emerald-600' : 'text-slate-500'}`} />
                        <span>
                          {isPinnedOffline
                            ? isRtl
                              ? 'محفوظ للعمل دون اتصال ✓'
                              : 'Saved Offline ✓'
                            : isRtl
                            ? 'حفظ للعمل دون اتصال'
                            : 'Save Offline'}
                        </span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Quiet Compact Utility Strip (ZIP, Comfortable Reading, Hub return, Undo) */}
            <div className="flex flex-wrap items-center gap-2 md:justify-end">
              <QuickZipExportSelector
                variant="toolbar"
                project={project}
                lang={lang}
                teacherName={teacherName}
                schoolName={schoolName}
                isOnline={isOnline}
                onExportComplete={(res) => {
                  setToast(
                    isRtl
                      ? `تم تنزيل الحزمة المضغوطة (${res.fileName}) بنجاح — ${res.includedCount} ملفات.`
                      : `Downloaded ZIP archive (${res.fileName}) — ${res.includedCount} files.`
                  );
                  window.setTimeout(() => setToast(''), 4500);
                }}
                onExportError={(err) => openGenerationErrorModal(err, 'export:zip')}
              />

              {latestUndoableActivity && project.status !== 'archived' && (
                <button
                  type="button"
                  onClick={() => handleUndoActivityEntry(latestUndoableActivity.id)}
                  title={
                    isRtl
                      ? `تراجع عن: ${latestUndoableActivity.actionLabelAr}`
                      : `Undo: ${latestUndoableActivity.actionLabelEn}`
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700/70 bg-amber-50/80 dark:bg-amber-950/40 text-xs font-bold text-[#0B1F3A] dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-950/60 transition-colors whitespace-nowrap shrink-0"
                >
                  <Undo2 className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                  <span>{isRtl ? 'تراجع' : 'Undo'}</span>
                </button>
              )}

              {activeTab !== 'hub' && (
                <button
                  type="button"
                  onClick={() => setActiveTab('hub')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#C6A253]/70 bg-[var(--brand-accent-soft)] text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
                >
                  <LayoutGrid className="w-3.5 h-3.5 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
                  <span>{isRtl ? 'أيقونات الدرس' : 'Lesson Hub'}</span>
                </button>
              )}

              {onToggleComfortableReading && (
                <ComfortableReadingToggle
                  enabled={Boolean(comfortableReading)}
                  onToggle={onToggleComfortableReading}
                  lang={lang}
                  variant="workspace"
                />
              )}
            </div>
          </div>
        </div>

        {/* Dynamic Visual Progress Bar for Overall Lesson Module Completion */}
        <WorkspaceCompletionProgressBar
          readiness={readinessSummary}
          activeTab={activeTab}
          lang={lang}
          onSelectModule={(modId) => setActiveTab(modId)}
        />

        {/* Real-Time Interactive Student Task Completion Tracker */}
        <WorkspaceStudentProgressWidget
          project={project}
          submissions={studentSubmissions}
          lang={lang}
          isLiveConnected={liveSubmissionsConnected}
          loading={loadingSubmissions}
          isDemoMode={isDemoMode || Boolean(project.isDemoSample)}
          isOnline={isOnline}
          isCollaborator={isCollaborator}
          onOpenStudentQr={() => setQrExportModalOpen(true)}
          onOpenResultsHub={() => setActiveTab('downloads')}
          onOpenTaskStudio={(taskType) =>
            setActiveTab(taskType === 'competition' ? 'competition' : 'game')
          }
          onRefresh={() => void loadStudentSubmissions()}
        />

        {/* Inline Approved Lesson Duration Editor (auto-recalculates lesson plan timings) */}
        {showDurationEditor && (
          <div className="p-4 rounded-xl bg-[#F7F9FC] dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
                <span>
                  {isRtl
                    ? 'تصحيح مدة الدرس المعتمدة (إعادة احتساب تلقائية للتحضير)'
                    : 'Adjust Approved Lesson Duration (Auto-Recalculates Prep)'}
                </span>
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isRtl
                  ? 'عند تغيير المدة تُعاد جدولة دقائق كل خطوة داخل التحضير والجدول الزمني تلقائيًا لتطابق المجموع الجديد.'
                  : 'Changing the duration automatically rescales all lesson prep rows and timeline minutes to match.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap items-center gap-1">
                {LESSON_DURATION_PRESETS.map((min) => (
                  <button
                    key={min}
                    type="button"
                    onClick={() => {
                      const updated = applyLessonDurationToProject(project, min);
                      handleLocalChange(updated);
                      setDurationDraft(String(min));
                      setToast(
                        isRtl
                          ? `تم اعتماد مدة الدرس (${min} دقيقة) وإعادة احتساب أوقات التحضير تلقائيًا.`
                          : `Lesson duration updated to ${min} min with timings recalculated.`
                      );
                    }}
                    className={`px-2.5 py-1.5 min-h-[36px] rounded-lg text-xs font-bold font-mono-num tabular-nums border transition-colors ${
                      project.durationMinutes === min
                        ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-[var(--brand-accent-strong)]'
                    }`}
                  >
                    {min}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={MIN_LESSON_DURATION}
                  max={MAX_LESSON_DURATION}
                  value={durationDraft}
                  onChange={(e) => setDurationDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const next = clampLessonDuration(durationDraft, project.durationMinutes);
                      handleLocalChange(applyLessonDurationToProject(project, next));
                      setDurationDraft(String(next));
                      setToast(
                        isRtl
                          ? `تم اعتماد مدة الدرس (${next} دقيقة) وإعادة احتساب أوقات التحضير تلقائيًا.`
                          : `Lesson duration updated to ${next} min with timings recalculated.`
                      );
                    }
                  }}
                  className="w-20 px-2.5 py-1.5 min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono-num tabular-nums font-bold text-[#0B1F3A] dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => {
                    const next = clampLessonDuration(durationDraft, project.durationMinutes);
                    handleLocalChange(applyLessonDurationToProject(project, next));
                    setDurationDraft(String(next));
                    setToast(
                      isRtl
                        ? `تم اعتماد مدة الدرس (${next} دقيقة) وإعادة احتساب أوقات التحضير تلقائيًا.`
                        : `Lesson duration updated to ${next} min with timings recalculated.`
                    );
                  }}
                  className="px-3 py-1.5 min-h-[36px] rounded-lg bg-[var(--brand-primary)] text-white text-xs font-bold hover:bg-[var(--brand-primary-hover)] whitespace-nowrap"
                >
                  {isRtl ? 'تطبيق' : 'Apply'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Inline Stage / Grade / Semester Classifier */}
        {showTaxonomyEditor && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-xl bg-[#F7F9FC] dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                {isRtl ? 'المرحلة الدراسية' : 'Educational Stage'}
              </label>
              <select
                value={project.stage || ''}
                onChange={(e) => {
                  const nextStage = e.target.value;
                  const stageGrades = nextStage ? getGradesForStage(nextStage, isRtl) : [];
                  handleLocalChange({
                    ...project,
                    stage: nextStage,
                    grade:
                      !nextStage || stageGrades.includes(project.grade || '')
                        ? project.grade
                        : stageGrades[0] || '',
                  });
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100"
              >
                <option value="">{isRtl ? 'اختر المرحلة...' : 'Select stage...'}</option>
                {CURRICULUM_STAGES.map((st) => (
                  <option key={st.id} value={isRtl ? st.labelAr : st.labelEn}>
                    {isRtl ? st.labelAr : st.labelEn}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                {project.stage === 'التعليم الحوزوي' || project.stage === 'Hawza (Seminary)'
                  ? isRtl
                    ? 'المستوى الحوزوي'
                    : 'Hawza Level'
                  : isRtl
                  ? 'الصف الدراسي'
                  : 'Grade'}
              </label>
              <select
                value={project.grade || ''}
                onChange={(e) => handleLocalChange({ ...project, grade: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100"
              >
                <option value="">{isRtl ? 'اختر الصف / المستوى...' : 'Select grade / level...'}</option>
                {project.grade &&
                  !getGradesForStage(project.stage || '', isRtl).includes(project.grade) && (
                    <option value={project.grade}>{project.grade}</option>
                  )}
                {project.stage
                  ? getGradesForStage(project.stage, isRtl).map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))
                  : CURRICULUM_STAGES.map((st) => (
                      <optgroup key={st.id} label={isRtl ? st.labelAr : st.labelEn}>
                        {(isRtl ? st.gradesAr : st.gradesEn).map((g) => (
                          <option key={`${st.id}_${g}`} value={g}>
                            {g}
                          </option>
                        ))}
                      </optgroup>
                    ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                {isRtl ? 'الفصل الدراسي' : 'Semester'}
              </label>
              <select
                value={project.semester || ''}
                onChange={(e) => handleLocalChange({ ...project, semester: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100"
              >
                <option value="">{isRtl ? 'اختر الفصل الدراسي...' : 'Select semester...'}</option>
                {SEMESTERS_LIST.map((sem) => (
                  <option key={sem.id} value={isRtl ? sem.labelAr : sem.labelEn}>
                    {isRtl ? sem.labelAr : sem.labelEn}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Sleek Single-Row Scrollable Module Strip (reclaims vertical editing space) */}
        {activeTab !== 'hub' && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80">
            <div
              role="tablist"
              aria-label={isRtl ? 'أقسام الدرس' : 'Lesson modules'}
              className="flex items-center gap-1.5 overflow-x-auto no-scrollbar snap-x snap-mandatory pb-0.5"
            >
              {tabs.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveTab(tab.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`snap-start group inline-flex items-center gap-2 px-3 py-2 min-h-[44px] sm:min-h-[38px] rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 transition-all ${
                      isActive
                        ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)] shadow-sm'
                        : 'bg-slate-50/70 dark:bg-slate-800/60 border-slate-200/80 dark:border-slate-700/80 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 hover:text-[var(--brand-primary)] dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <span
                      className={`flex items-center justify-center shrink-0 transition-colors ${
                        isActive ? 'text-[var(--brand-accent)]' : 'text-slate-400 dark:text-slate-500 group-hover:text-[var(--brand-accent-strong)] dark:group-hover:text-[var(--brand-accent)]'
                      }`}
                    >
                      {tab.icon}
                    </span>
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Sync Alt+Arrow module stepping with tabs order */}
      {(() => {
        tabSwitchRef.current = (delta) => {
          if (activeTab === 'hub') {
            if (tabs.length > 0) setActiveTab(tabs[0].id);
            return;
          }
          const idx = tabs.findIndex((t) => t.id === activeTab);
          if (idx < 0) return;
          const nextIdx = idx + delta;
          if (nextIdx >= 0 && nextIdx < tabs.length) {
            setActiveTab(tabs[nextIdx].id);
          }
        };
        return null;
      })()}

      {/* Sticky Quick-Jump Module & Save Bar while working inside any lesson module */}
      <WorkspaceQuickNavBar
        lang={lang}
        activeTab={activeTab}
        tabs={tabs}
        dirty={dirty}
        saving={saving}
        autoSaving={autoSaving}
        onSelectTab={(tab) => setActiveTab(tab)}
        onSave={() => void handleSaveCloud()}
      />

      {toast && (
        <div className="px-4 py-3 rounded-xl bg-[var(--brand-accent-soft)] border border-[#C6A253]/40 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100 no-print">
          {toast}
        </div>
      )}

      {/* DEFAULT LANDING HUB: Calm Mineral-Tinted Cards with Category Filter & Live Readiness */}
      {activeTab === 'hub' && (
        <section className="space-y-4 sm:space-y-5">
          <div className="app-surface-card rounded-2xl p-4 sm:p-5 md:p-6 space-y-4 transition-colors">
            <div className="flex flex-wrap items-center justify-between gap-3.5 sm:gap-4">
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-[var(--brand-primary)] dark:text-white">
                  {isRtl ? 'مخرجات وأقسام هذا الدرس' : 'Lesson Modules & Outputs'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {isRtl
                    ? 'اختر القسم المطلوب للتحرير أو العرض، مع متابعة فورية لحالة جاهزية كل مكوّن.'
                    : 'Choose any module to view, edit, or present — with live readiness status.'}
                </p>
              </div>
              <div className="w-full sm:w-auto sm:min-w-[210px] space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-700 dark:text-slate-200">
                    {isRtl ? 'اكتمال مكونات الدرس' : 'Lesson Readiness'}
                  </span>
                  <span className="font-mono-num tabular-nums font-extrabold text-emerald-700 dark:text-emerald-400">
                    {readinessSummary.readyCount} / {readinessSummary.totalCount} ({readinessSummary.percent}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-l from-emerald-500 to-teal-600 transition-all duration-300"
                    style={{ width: `${readinessSummary.percent}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Instant Segmented Category Filter */}
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center gap-1.5 overflow-x-auto no-scrollbar snap-x snap-mandatory pb-0.5">
              {(
                [
                  { id: 'all', label: isRtl ? 'الكل' : 'All' },
                  { id: 'teach', label: isRtl ? 'التدريس والعرض' : 'Teaching & Decks' },
                  { id: 'engage', label: isRtl ? 'التفاعل والأسئلة' : 'Interactive & Quiz' },
                  { id: 'audit', label: isRtl ? 'التدقيق والسجل' : 'Audit & History' },
                ] as const
              ).map((cat) => {
                const isSelected = hubCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setHubCategory(cat.id)}
                    className={`snap-start min-h-[42px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 rounded-xl sm:rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-all ${
                      isSelected
                        ? 'bg-[var(--brand-primary)] text-white shadow-xs'
                        : 'bg-slate-100/80 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/70'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>

            {/* Smart Teacher Services & LMS Integration Quick Strip */}
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <button
                type="button"
                onClick={() => setVisionGraderOpen(true)}
                className="min-h-[48px] flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 hover:border-[var(--brand-accent-strong)] text-start transition-colors"
              >
                <span className="w-8 h-8 rounded-lg bg-[#0B1F3A] text-[#C6A253] flex items-center justify-center shrink-0">
                  <FileCheck2 className="w-4 h-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-extrabold text-[#0B1F3A] dark:text-white truncate">
                    {isRtl ? 'التصحيح الذكي للأوراق' : 'AI Worksheet Grader'}
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {isRtl ? 'تصحيح الأوراق المصوّرة بسلّم الدرس' : 'Grade photographed sheets'}
                  </span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => setDifferentiationOpen(true)}
                className="min-h-[48px] flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 hover:border-[var(--brand-accent-strong)] text-start transition-colors"
              >
                <span className="w-8 h-8 rounded-lg bg-teal-700 text-white flex items-center justify-center shrink-0">
                  <Layers className="w-4 h-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-extrabold text-[#0B1F3A] dark:text-white truncate">
                    {isRtl ? 'التمايز التربوي (3 مستويات)' : '3-Tier Differentiation'}
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {isRtl ? 'دعم ميسّر · قياسي · إثراء' : 'Support · Standard · Gifted'}
                  </span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => setParentCardOpen(true)}
                className="min-h-[48px] flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 hover:border-[var(--brand-accent-strong)] text-start transition-colors"
              >
                <span className="w-8 h-8 rounded-lg bg-emerald-700 text-white flex items-center justify-center shrink-0">
                  <HeartHandshake className="w-4 h-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-extrabold text-[#0B1F3A] dark:text-white truncate">
                    {isRtl ? 'بطاقة وليّ الأمر' : 'Parent Summary Card'}
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {isRtl ? 'ملخّص جاهز للواتساب والطباعة' : 'WhatsApp & printable digest'}
                  </span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => setLmsExportOpen(true)}
                className="min-h-[48px] flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 hover:border-[var(--brand-accent-strong)] text-start transition-colors"
              >
                <span className="w-8 h-8 rounded-lg bg-indigo-700 text-white flex items-center justify-center shrink-0">
                  <GraduationCap className="w-4 h-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-extrabold text-[#0B1F3A] dark:text-white truncate">
                    {isRtl ? 'تصدير SCORM والمنصات' : 'SCORM 1.2 & LMS'}
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {isRtl ? 'Moodle · Classroom · Teams' : 'Moodle · Classroom · Teams'}
                  </span>
                </span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {readinessSummary.modules
              .filter((mod) => {
                if (hubCategory === 'all') return true;
                if (hubCategory === 'teach') return ['plan', 'presentation', 'mindmap', 'reel'].includes(mod.id);
                if (hubCategory === 'engage') return ['interactive', 'classroom-coach', 'competition', 'game', 'questions'].includes(mod.id);
                return ['audit', 'history'].includes(mod.id);
              })
              .map((mod, idx) => {
                const visuals: Record<
                  string,
                  {
                    icon: React.ReactNode;
                    iconBg: string;
                    topBarBg: string;
                    accentText: string;
                    hoverBorder: string;
                    hoverSurfaceTint: string;
                  }
                > = {
                  plan: {
                    icon: <BookOpen className="w-5 h-5" />,
                    iconBg: 'bg-blue-50 text-blue-700 border-blue-200/80 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/60',
                    topBarBg: 'bg-blue-500/80',
                    accentText: 'text-blue-700 dark:text-blue-300',
                    hoverBorder: 'hover:border-blue-300 dark:hover:border-blue-700',
                    hoverSurfaceTint: 'from-blue-500/[0.045] via-transparent to-transparent dark:from-blue-400/[0.08]',
                  },
                  interactive: {
                    icon: <Layers className="w-5 h-5" />,
                    iconBg: 'bg-teal-50 text-teal-700 border-teal-200/80 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800/60',
                    topBarBg: 'bg-teal-500/80',
                    accentText: 'text-teal-700 dark:text-teal-300',
                    hoverBorder: 'hover:border-teal-300 dark:hover:border-teal-700',
                    hoverSurfaceTint: 'from-teal-500/[0.045] via-transparent to-transparent dark:from-teal-400/[0.08]',
                  },
                  presentation: {
                    icon: <Presentation className="w-5 h-5" />,
                    iconBg: 'bg-amber-50 text-amber-800 border-amber-200/80 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60',
                    topBarBg: 'bg-amber-500/80',
                    accentText: 'text-amber-800 dark:text-amber-300',
                    hoverBorder: 'hover:border-amber-300 dark:hover:border-amber-700',
                    hoverSurfaceTint: 'from-amber-500/[0.05] via-transparent to-transparent dark:from-amber-400/[0.08]',
                  },
                  mindmap: {
                    icon: <Network className="w-5 h-5" />,
                    iconBg: 'bg-cyan-50 text-cyan-700 border-cyan-200/80 dark:bg-cyan-950/60 dark:text-cyan-300 dark:border-cyan-800/60',
                    topBarBg: 'bg-cyan-500/80',
                    accentText: 'text-cyan-700 dark:text-cyan-300',
                    hoverBorder: 'hover:border-cyan-300 dark:hover:border-cyan-700',
                    hoverSurfaceTint: 'from-cyan-500/[0.045] via-transparent to-transparent dark:from-cyan-400/[0.08]',
                  },
                  'classroom-coach': {
                    icon: <Flame className="w-5 h-5" />,
                    iconBg: 'bg-orange-50 text-orange-700 border-orange-200/80 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800/60',
                    topBarBg: 'bg-orange-500/80',
                    accentText: 'text-orange-700 dark:text-orange-300',
                    hoverBorder: 'hover:border-orange-300 dark:hover:border-orange-700',
                    hoverSurfaceTint: 'from-orange-500/[0.045] via-transparent to-transparent dark:from-orange-400/[0.08]',
                  },
                  competition: {
                    icon: <Trophy className="w-5 h-5" />,
                    iconBg: 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60',
                    topBarBg: 'bg-emerald-500/80',
                    accentText: 'text-emerald-700 dark:text-emerald-300',
                    hoverBorder: 'hover:border-emerald-300 dark:hover:border-emerald-700',
                    hoverSurfaceTint: 'from-emerald-500/[0.045] via-transparent to-transparent dark:from-emerald-400/[0.08]',
                  },
                  game: {
                    icon: <Gamepad2 className="w-5 h-5" />,
                    iconBg: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200/80 dark:bg-fuchsia-950/60 dark:text-fuchsia-300 dark:border-fuchsia-800/60',
                    topBarBg: 'bg-fuchsia-500/80',
                    accentText: 'text-fuchsia-700 dark:text-fuchsia-300',
                    hoverBorder: 'hover:border-fuchsia-300 dark:hover:border-fuchsia-700',
                    hoverSurfaceTint: 'from-fuchsia-500/[0.045] via-transparent to-transparent dark:from-fuchsia-400/[0.08]',
                  },
                  reel: {
                    icon: <Film className="w-5 h-5" />,
                    iconBg: 'bg-indigo-50 text-indigo-700 border-indigo-200/80 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/60',
                    topBarBg: 'bg-indigo-500/80',
                    accentText: 'text-indigo-700 dark:text-indigo-300',
                    hoverBorder: 'hover:border-indigo-300 dark:hover:border-indigo-700',
                    hoverSurfaceTint: 'from-indigo-500/[0.045] via-transparent to-transparent dark:from-indigo-400/[0.08]',
                  },
                  questions: {
                    icon: <FileQuestion className="w-5 h-5" />,
                    iconBg: 'bg-violet-50 text-violet-700 border-violet-200/80 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800/60',
                    topBarBg: 'bg-violet-500/80',
                    accentText: 'text-violet-700 dark:text-violet-300',
                    hoverBorder: 'hover:border-violet-300 dark:hover:border-violet-700',
                    hoverSurfaceTint: 'from-violet-500/[0.045] via-transparent to-transparent dark:from-violet-400/[0.08]',
                  },
                  audit: {
                    icon: <ShieldCheck className="w-5 h-5" />,
                    iconBg: 'bg-rose-50 text-rose-700 border-rose-200/80 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/60',
                    topBarBg: 'bg-rose-500/80',
                    accentText: 'text-rose-700 dark:text-rose-300',
                    hoverBorder: 'hover:border-rose-300 dark:hover:border-rose-700',
                    hoverSurfaceTint: 'from-rose-500/[0.045] via-transparent to-transparent dark:from-rose-400/[0.08]',
                  },
                  history: {
                    icon: <History className="w-5 h-5" />,
                    iconBg: 'bg-sky-50 text-sky-700 border-sky-200/80 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/60',
                    topBarBg: 'bg-sky-500/80',
                    accentText: 'text-sky-700 dark:text-sky-300',
                    hoverBorder: 'hover:border-sky-300 dark:hover:border-sky-700',
                    hoverSurfaceTint: 'from-sky-500/[0.045] via-transparent to-transparent dark:from-sky-400/[0.08]',
                  },
                };
                const v = visuals[mod.id] || visuals.plan;
                const isCardMenuOpen = hubOpenMenuId === mod.id;
                return (
                  <div
                    key={mod.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setActiveTab(mod.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setActiveTab(mod.id);
                      }
                    }}
                    style={{ animationDelay: `${Math.min(idx, 10) * 30}ms` }}
                    className={`lesson-module-card lesson-module-card-enter app-surface-card group relative cursor-pointer text-start rounded-2xl p-5 flex flex-col justify-between gap-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-accent)]/60 ${
                      isCardMenuOpen ? 'z-30' : 'z-0'
                    } ${v.hoverBorder}`}
                  >
                    {/* Clipped subtle ambient tint, diagonal sheen sweep, and hairline accent on hover */}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 rounded-2xl overflow-hidden"
                    >
                      <span
                        className={`absolute inset-0 bg-gradient-to-br ${v.hoverSurfaceTint} opacity-0 group-hover:opacity-100 transition-opacity duration-250 ease-out motion-reduce:transition-none`}
                      />
                      <span className="lesson-module-sheen" />
                      <span
                        className={`absolute inset-x-0 top-0 h-0.5 ${v.topBarBg} scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] origin-center motion-reduce:transition-none`}
                      />
                    </span>

                    <div className="relative z-10 space-y-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div
                          className={`lesson-module-icon w-12 h-12 rounded-2xl border ${v.iconBg} flex items-center justify-center`}
                        >
                          {v.icon}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-bold whitespace-nowrap transition-transform duration-200 ease-out group-hover:scale-[1.03] motion-reduce:transform-none ${
                              mod.ready ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {mod.ready ? (
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <Clock className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>{mod.readyLabel}</span>
                          </span>
                          <ModuleQuickActionsMenu
                            project={project}
                            moduleId={mod.id}
                            lang={lang}
                            ready={mod.ready}
                            isOnline={isOnline}
                            teacherName={teacherName}
                            schoolName={schoolName}
                            onOpenModule={() => setActiveTab(mod.id)}
                            onNotify={(msg) => setToast(msg)}
                            onOpenChange={(opened) =>
                              setHubOpenMenuId((prev) =>
                                opened ? mod.id : prev === mod.id ? null : prev
                              )
                            }
                          />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <h3 className="text-[15px] font-extrabold text-[var(--brand-primary)] dark:text-slate-100 leading-snug group-hover:text-[var(--brand-primary)] dark:group-hover:text-[var(--brand-accent)] transition-colors duration-200">
                          {mod.title}
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{mod.subtitle}</p>
                      </div>
                    </div>

                    <div className="relative z-10 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2 text-xs">
                      <span className={`font-bold font-mono-num tabular-nums ${v.accentText}`}>{mod.metric}</span>
                      <span className="inline-flex items-center gap-1 font-bold text-slate-500 dark:text-slate-400 group-hover:text-[var(--brand-primary)] dark:group-hover:text-white transition-colors duration-200 whitespace-nowrap">
                        <span>{isRtl ? 'فتح' : 'Open'}</span>
                        {isRtl ? (
                          <ArrowLeft className="lesson-module-cta-arrow w-3.5 h-3.5" />
                        ) : (
                          <ArrowRight className="lesson-module-cta-arrow w-3.5 h-3.5" />
                        )}
                      </span>
                    </div>
                  </div>
                );
              })}
          </div>

          {/* Featured Study & Support Row: Pre-Quiz Flashcard Review + Smart Lesson Assistant */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
            <div
              role="button"
              tabIndex={0}
              onClick={() => setActiveTab('flashcards')}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setActiveTab('flashcards');
                }
              }}
              className={`lesson-module-card app-surface-card relative w-full h-full group text-start hover:border-[#14532D] dark:hover:border-emerald-500 rounded-2xl p-5 flex items-start justify-between gap-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 cursor-pointer ${
                hubOpenMenuId === 'flashcards' ? 'z-30' : 'z-0'
              }`}
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-2xl overflow-hidden"
              >
                <span
                  className="absolute inset-0 bg-gradient-to-br from-emerald-600/[0.05] via-transparent to-transparent dark:from-emerald-400/[0.08] opacity-0 group-hover:opacity-100 transition-opacity duration-250 ease-out motion-reduce:transition-none"
                />
                <span className="lesson-module-sheen" />
                <span
                  className="absolute inset-x-0 top-0 h-0.5 bg-[#14532D] dark:bg-emerald-500 scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] origin-center motion-reduce:transition-none"
                />
              </span>
              <div className="relative z-10 flex items-start gap-3.5 min-w-0">
                <div className="lesson-module-icon w-12 h-12 rounded-xl bg-[#14532D] text-[#E5C97B] flex items-center justify-center shrink-0 shadow-sm">
                  <BookMarked className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-extrabold text-[#0B1F3A] dark:text-white group-hover:text-[#14532D] dark:group-hover:text-emerald-300 transition-colors duration-200">
                    {isRtl
                      ? 'وضع المراجعة بالبطاقات التفاعلية قبل الاختبار'
                      : 'Interactive Pre-Quiz Flashcard Review'}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                    {isRtl
                      ? `بطاقات قلب تفاعلية ثلاثية الأبعاد وتدريب اختيار سريع لحفظ المصطلحات الإسلامية والشواهد والمفاهيم (${flashcardDeckCount} بطاقة جاهزة).`
                      : `3D flip flashcards, spaced-repetition mastery, and quick recall drills for key Islamic terms and concepts (${flashcardDeckCount} ready).`}
                  </p>
                </div>
              </div>
              <div className="relative z-10 flex items-center gap-2 shrink-0 self-center">
                <span className="inline-flex items-center gap-1 text-xs font-extrabold text-[#14532D] dark:text-emerald-400 whitespace-nowrap">
                  <span>{isRtl ? 'بدء المراجعة' : 'Start Review'}</span>
                  {isRtl ? (
                    <ArrowLeft className="lesson-module-cta-arrow w-3.5 h-3.5" />
                  ) : (
                    <ArrowRight className="lesson-module-cta-arrow w-3.5 h-3.5" />
                  )}
                </span>
                <ModuleQuickActionsMenu
                  project={project}
                  moduleId="flashcards"
                  lang={lang}
                  ready={flashcardDeckCount > 0}
                  isOnline={isOnline}
                  teacherName={teacherName}
                  schoolName={schoolName}
                  onOpenModule={() => setActiveTab('flashcards')}
                  onNotify={(msg) => setToast(msg)}
                  onOpenChange={(opened) =>
                    setHubOpenMenuId((prev) =>
                      opened ? 'flashcards' : prev === 'flashcards' ? null : prev
                    )
                  }
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('assistant')}
              className="lesson-module-card app-surface-card relative overflow-hidden w-full h-full group text-start hover:border-teal-500 dark:hover:border-teal-500 rounded-2xl p-5 flex items-start justify-between gap-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500/50 cursor-pointer"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-br from-teal-500/[0.05] via-transparent to-transparent dark:from-teal-400/[0.08] opacity-0 group-hover:opacity-100 transition-opacity duration-250 ease-out motion-reduce:transition-none"
              />
              <span aria-hidden="true" className="lesson-module-sheen" />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-teal-600 scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] origin-center motion-reduce:transition-none"
              />
              <div className="relative z-10 flex items-start gap-3.5 min-w-0">
                <div className="lesson-module-icon w-12 h-12 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0 shadow-sm">
                  <Bot className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-extrabold text-[#0B1F3A] dark:text-white group-hover:text-teal-700 dark:group-hover:text-teal-300 transition-colors duration-200">
                    {isRtl ? 'مساعد الحصة الذكي (Chatbot)' : 'Smart Lesson Assistant'}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                    {isRtl
                      ? 'اسأل المساعد عن مفاهيم الدرس وشواهده وأنشطته بالاستناد المباشر إلى ملفات الدرس المرفوعة وأدرج الإجابات في ملاحظات المعلم.'
                      : 'Ask grounded questions over your uploaded lesson files and insert insights straight into Teacher Notes.'}
                  </p>
                </div>
              </div>
              <span className="relative z-10 inline-flex items-center gap-1 text-xs font-bold text-teal-700 dark:text-teal-300 shrink-0 self-center whitespace-nowrap">
                <span>{isRtl ? 'فتح' : 'Open'}</span>
                {isRtl ? (
                  <ArrowLeft className="lesson-module-cta-arrow w-3.5 h-3.5" />
                ) : (
                  <ArrowRight className="lesson-module-cta-arrow w-3.5 h-3.5" />
                )}
              </span>
            </button>
          </div>

          <div
            onClick={() => setActiveTab('downloads')}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setActiveTab('downloads');
              }
            }}
            className="lesson-module-card app-surface-card group relative overflow-hidden hover:border-[var(--brand-accent-strong)] dark:hover:border-[var(--brand-accent)] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-accent)]/60 cursor-pointer"
          >
            <span aria-hidden="true" className="lesson-module-sheen" />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-[var(--brand-accent-strong)] dark:bg-[var(--brand-accent)] scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] origin-center motion-reduce:transition-none"
            />
            <div className="relative z-10 flex items-start gap-3.5">
              <div className="lesson-module-icon w-11 h-11 rounded-xl bg-[var(--brand-primary)] text-[var(--brand-accent)] flex items-center justify-center shrink-0 shadow-sm">
                <FolderDown className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-[#0B1F3A] dark:text-white group-hover:text-[var(--brand-primary)] dark:group-hover:text-[var(--brand-accent)] transition-colors duration-200">
                  {isRtl ? 'مركز النتائج وتنزيل جميع ملفات الدرس' : 'Results & Bulk Downloads Center'}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  {isRtl
                    ? 'استعرض كل المخرجات الجاهزة (Word و PDF و PowerPoint والدرس التفاعلي وبنك الأسئلة والمسابقة ورمز QR) ونزّلها دفعة واحدة.'
                    : 'View all generated deliverables (Word, PDF, PowerPoint, Offline HTML, Question Bank, Competition & QR) and download them together.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setActiveTab('downloads');
              }}
              className="relative z-10 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--brand-primary)] text-white text-xs font-bold hover:bg-[var(--brand-primary-hover)] transition-[background-color,transform] duration-150 group-hover:scale-[1.02] active:scale-[0.98] whitespace-nowrap"
            >
              <FolderDown className="w-4 h-4 text-[var(--brand-accent)]" />
              <span>{isRtl ? 'فتح قسم النتائج والتنزيلات' : 'Open Results & Downloads'}</span>
            </button>
          </div>
        </section>
      )}

      {/* DEDICATED RESULTS, STUDENT ANALYTICS & BULK DOWNLOADS TAB */}
      {activeTab === 'downloads' && (
        <div className="space-y-6">
          <Suspense
            fallback={
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 flex items-center justify-center gap-2.5 text-sm text-slate-600 dark:text-slate-300">
                <Loader2 className="w-4 h-4 animate-spin text-[#0B1F3A] dark:text-[#E5C87B]" />
                <span>{isRtl ? 'جارٍ تحميل مركز التنزيلات والتحليلات...' : 'Loading downloads & analytics...'}</span>
              </div>
            }
          >
            <StudentAnalyticsRemedialPanel
              project={project}
              submissions={studentSubmissions}
              loading={loadingSubmissions}
              lang={lang}
              isDemoMode={isDemoMode}
              onRefresh={() => void loadStudentSubmissions()}
              onAddRemedialQuestions={(newQuestions) => {
                handleLocalChange({
                  ...project,
                  questionBank: [...(project.questionBank || []), ...newQuestions],
                });
                setToast(
                  isRtl
                    ? `تمت إضافة ${newQuestions.length} أسئلة علاجية إلى بنك أسئلة الدرس بنجاح.`
                    : `Added ${newQuestions.length} remedial questions to the lesson Question Bank.`
                );
              }}
            />

            <ResultsDownloadsHub
              projects={[project]}
              singleProject={project}
              lang={lang}
              teacherName={teacherName}
              schoolName={schoolName}
              isOnline={isOnline}
              onOpenProject={(_proj, tab) => {
                if (tab) setActiveTab(tab);
              }}
            />
          </Suspense>
        </div>
      )}

      {/* TAB 1: Official Approved Lesson Preparation Form */}
      {activeTab === 'plan' && project.lessonPlan && (
        <div className="space-y-4">
          <EditorHistoryToolbar
            lang={lang}
            contextLabelAr="محرر خطة التحضير المعتمدة"
            contextLabelEn="Lesson Plan Editor"
            canUndo={draftHistory.canUndo}
            canRedo={draftHistory.canRedo}
            undoCount={draftHistory.undoCount}
            redoCount={draftHistory.redoCount}
            saveState={autosaveVisualState}
            lastSavedAt={lastAutoSavedAt}
            disabled={project.status === 'archived'}
            onUndo={() => draftHistory.undo()}
            onRedo={() => draftHistory.redo()}
            onSaveNow={() => void handleSaveCloud()}
            recoveryTimestamp={draftHistory.recoveryDraft?.savedAt || null}
            onRestoreRecovery={handleRestoreRecoveryDraft}
            onDismissRecovery={draftHistory.dismissRecoveryDraft}
          />
          <OfficialLessonPrepSheet
            project={project}
            allProjects={allProjects}
            lang={lang}
            teacherName={teacherName}
            schoolName={schoolName}
            schoolLogoUrl={schoolLogoUrl}
            isDemoMode={isDemoMode}
            isOnline={isOnline}
            onUpdateProject={handleLocalChange}
            onExportPdf={() => setPdfModalOpen(true)}
            onOpenAuditTab={() => setActiveTab('audit')}
            onNotify={handleChildNotify}
          />
        </div>
      )}

      <Suspense
        fallback={
          <div className="bg-white border border-slate-200 rounded-xl p-10 flex items-center justify-center gap-2.5 text-sm text-slate-600">
            <Loader2 className="w-4 h-4 animate-spin text-[#0B1F3A]" />
            <span>{isRtl ? 'جارٍ تحميل الأداة التفاعلية...' : 'Loading workspace module...'}</span>
          </div>
        }
      >
        {/* TAB 1b: Smart Lesson Knowledge Assistant Chatbot */}
        {activeTab === 'assistant' && (
          <LessonSmartAssistantChat
            project={project}
            lang={lang}
            onInsertTeacherNote={(notes) => handleAppendTeacherNotes(notes)}
          />
        )}

        {/* TAB 2: Interactive Browser Lesson */}
        {activeTab === 'interactive' && (
          <InteractiveLessonPlayer project={project} onUpdateProject={handleLocalChange} />
        )}

        {/* TAB 3: PowerPoint & Design Studio */}
        {activeTab === 'presentation' && (
          <div className="space-y-4">
            <EditorHistoryToolbar
              lang={lang}
              contextLabelAr="محرر العرض التقديمي والشرائح"
              contextLabelEn="Presentation Slides Editor"
              canUndo={draftHistory.canUndo}
              canRedo={draftHistory.canRedo}
              undoCount={draftHistory.undoCount}
              redoCount={draftHistory.redoCount}
              saveState={autosaveVisualState}
              lastSavedAt={lastAutoSavedAt}
              disabled={project.status === 'archived'}
              onUndo={() => draftHistory.undo()}
              onRedo={() => draftHistory.redo()}
              onSaveNow={() => void handleSaveCloud()}
              recoveryTimestamp={draftHistory.recoveryDraft?.savedAt || null}
              onRestoreRecovery={handleRestoreRecoveryDraft}
              onDismissRecovery={draftHistory.dismissRecoveryDraft}
            />
            <DesignStudioAndDeck
              project={project}
              isDemoMode={isDemoMode}
              isOnline={isOnline}
              schoolName={schoolName}
              schoolLogoUrl={schoolLogoUrl}
              teacherName={teacherName}
              onUpdateProject={handleLocalChange}
            />
          </div>
        )}

        {/* TAB 3a: Dedicated Pre-Quiz Interactive Flashcard Review Mode */}
        {activeTab === 'flashcards' && (
          <FlashcardReviewStudio
            project={project}
            lang={lang}
            schoolName={schoolName}
            onUpdateProject={handleLocalChange}
            onStartQuiz={() => setActiveTab('competition')}
            onNotify={handleChildNotify}
          />
        )}

        {/* TAB 3b: Interactive Mind Map & Study Flashcards */}
        {activeTab === 'mindmap' && (
          <InteractiveMindMapAndFlashcards
            project={project}
            lang={lang}
            schoolName={schoolName}
            onNotify={handleChildNotify}
          />
        )}

        {/* TAB 3c: Student Enthusiasm Estimator & Classroom Management Roleplay */}
        {activeTab === 'classroom-coach' && (
          <ClassroomEngagementAndRoleplayStudio
            project={project}
            lang={lang}
            isDemoMode={isDemoMode}
            isOnline={isOnline}
            onNavigateTab={(tab) => setActiveTab(tab)}
            onNotify={handleChildNotify}
          />
        )}

        {/* TAB 4: Electronic Competition Studio & Interactive Competition Builder */}
        {activeTab === 'competition' && (
          <ElectronicCompetitionStudio
            project={project}
            allProjects={allProjects}
            lang={lang}
            teacherName={teacherName}
            schoolName={schoolName}
            schoolLogoUrl={schoolLogoUrl}
            shareUrl={shareUrl}
            isDemoMode={isDemoMode}
            isOnline={isOnline}
            initialViewMode={competitionEntryMode}
            onUpdateProject={handleLocalChange}
            onNotify={handleChildNotify}
          />
        )}

        {/* TAB 4b: Interactive Game Hub (5 Age-Adapted Games including Mini Millionaire) */}
        {activeTab === 'game' && (
          <InteractiveGameHub
            project={project}
            lang={lang}
            isDemoMode={isDemoMode}
            isOnline={isOnline}
            shareUrl={shareUrl}
            onUpdateProject={handleLocalChange}
            onNotify={handleChildNotify}
          />
        )}

        {/* TAB 4c: Educational Reels Studio (9:16 Vertical Lesson Video + AI Voiceover) */}
        {activeTab === 'reel' && (
          <EducationalReelStudio
            project={project}
            lang={lang}
            isDemoMode={isDemoMode}
            isOnline={isOnline}
            schoolName={schoolName}
            schoolLogoUrl={schoolLogoUrl}
            teacherName={teacherName}
            onUpdateProject={handleLocalChange}
            onNotify={handleChildNotify}
          />
        )}
      </Suspense>

      {/* TAB 5: Question Bank */}
      {activeTab === 'questions' && (
        <div className="space-y-5">
          {/* Horizontal Bar Chart Summary of Bloom's Taxonomy Distribution */}
          <BloomDistributionChart
            questions={projectQuestionsBeforeBloom}
            lang={lang}
            selectedLevel={qBloomFilter}
            onSelectLevel={setQBloomFilter}
            compact
          />

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
              <div>
                <h2 className="text-base font-bold text-[#0B1F3A] dark:text-slate-100">
                  {isRtl ? 'بنك الأسئلة المصنّف حسب مستويات بلوم والصعوبة' : 'Bloom & Difficulty Categorized Question Bank'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono-num tabular-nums">
                  {isRtl
                    ? `عرض ${filteredQuestions.length} من أصل ${(project.questionBank || []).length} سؤال`
                    : `Showing ${filteredQuestions.length} of ${(project.questionBank || []).length} questions`}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {/* Bloom's Taxonomy Level Filter Dropdown */}
                <select
                  value={qBloomFilter}
                  onChange={(e) => setQBloomFilter(e.target.value as 'all' | BloomLevelKey)}
                  aria-label={isRtl ? 'تصفية حسب مستوى بلوم' : "Filter by Bloom's Taxonomy level"}
                  className="px-3 py-1.5 rounded-lg border border-[#C6A253]/60 bg-[#FFFDF8] dark:bg-slate-950 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#0B1F3A]"
                >
                  <option value="all">
                    {isRtl
                      ? `كل مستويات بلوم (${projectQuestionsBeforeBloom.length})`
                      : `All Bloom Levels (${projectQuestionsBeforeBloom.length})`}
                  </option>
                  {BLOOM_LEVELS_META.map((lvl) => (
                    <option key={lvl.key} value={lvl.key}>
                      {isRtl
                        ? `${lvl.labelAr} (${projectBloomCounts[lvl.key]})`
                        : `${lvl.labelEn} (${projectBloomCounts[lvl.key]})`}
                    </option>
                  ))}
                </select>

                {/* Question Type Filter */}
                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                  {(['all', 'mcq', 'true_false', 'fill_blank', 'short_answer'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setQFilter(f)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                        qFilter === f
                          ? 'bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-slate-100 shadow-sm'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {f === 'all'
                        ? isRtl
                          ? 'الكل'
                          : 'All'
                        : f === 'mcq'
                        ? isRtl
                          ? 'اختيار متعدد'
                          : 'MCQ'
                        : f === 'true_false'
                        ? isRtl
                          ? 'صح وخطأ'
                          : 'T/F'
                        : f === 'fill_blank'
                        ? isRtl
                          ? 'فراغ'
                          : 'Fill'
                        : isRtl
                        ? 'مقالي قصير'
                        : 'Short'}
                    </button>
                  ))}
                </div>

                {/* Project Question Bank Competition Builder, Exam Builder & CSV/Excel Export */}
                {(project.questionBank || []).length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setCompetitionEntryMode('bank_builder');
                        setActiveTab('competition');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-extrabold hover:bg-[#132C4E] whitespace-nowrap"
                    >
                      <Trophy className="w-3.5 h-3.5 text-[#E5C97B]" />
                      <span>{isRtl ? 'بناء مسابقة تفاعلية' : 'Build Competition'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setExamBuilderOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#C6A253] text-[#0B1F3A] text-xs font-extrabold hover:bg-[#D8BA75] whitespace-nowrap"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5" />
                      <span>{isRtl ? 'بناء اختبار PDF' : 'Build Exam'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={filteredQuestions.length === 0}
                      onClick={() => {
                        const scopedProject = hasProjectQuestionFilters
                          ? { ...project, questionBank: filteredQuestions }
                          : project;
                        const rows = flattenProjectQuestions([scopedProject]);
                        exportQuestionsToCsv(rows, lang, `${project.title}_questions`);
                        setToast(
                          isRtl
                            ? `تم تصدير ${rows.length} سؤالاً بصيغة CSV.`
                            : `Exported ${rows.length} questions to CSV.`
                        );
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5 text-[#A58032]" />
                      <span>CSV{hasProjectQuestionFilters ? ` (${filteredQuestions.length})` : ''}</span>
                    </button>
                    <button
                      type="button"
                      disabled={filteredQuestions.length === 0}
                      onClick={async () => {
                        const scopedProject = hasProjectQuestionFilters
                          ? { ...project, questionBank: filteredQuestions }
                          : project;
                        const rows = flattenProjectQuestions([scopedProject]);
                        await exportQuestionsToExcel(rows, lang, `${project.title}_questions`);
                        setToast(
                          isRtl
                            ? `تم تصدير ${rows.length} سؤالاً بصيغة Excel (.xlsx).`
                            : `Exported ${rows.length} questions to Excel (.xlsx).`
                        );
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132C4E] disabled:opacity-50 whitespace-nowrap"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-[#D8BA75]" />
                      <span>Excel{hasProjectQuestionFilters ? ` (${filteredQuestions.length})` : ''}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Differentiated Difficulty Level Filter Bar (Easy / Medium / Advanced) */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
              <DifficultyFilterBar
                value={qDifficultyFilter}
                onChange={setQDifficultyFilter}
                counts={projectDifficultyCounts}
                lang={lang}
              />
              {hasProjectQuestionFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setQFilter('all');
                    setQBloomFilter('all');
                    setQDifficultyFilter('all');
                  }}
                  className="text-xs font-bold text-[#A58032] hover:text-[#0B1F3A] dark:hover:text-white whitespace-nowrap"
                >
                  {isRtl ? 'إعادة ضبط جميع الفلاتر' : 'Reset All Filters'}
                </button>
              )}
            </div>

            {filteredQuestions.length === 0 ? (
              <div className="py-8 text-center space-y-2.5">
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {isRtl
                    ? 'لا توجد أسئلة مطابقة للتصفية المحددة حاليًا.'
                    : 'No questions match the selected filters.'}
                </p>
                {hasProjectQuestionFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setQFilter('all');
                      setQBloomFilter('all');
                      setQDifficultyFilter('all');
                    }}
                    className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    {isRtl ? 'إعادة عرض جميع الأسئلة' : 'Reset Filters'}
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredQuestions.length > 1 && (
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 px-1">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <GripVertical className="w-3.5 h-3.5 text-[#A58032]" />
                      {isRtl
                        ? 'اسحب أي سؤال من المقبض لإعادة ترتيبه أو استخدم أسهم الأعلى والأسفل'
                        : 'Drag any question by its handle to reorder, or use Up/Down arrows'}
                    </span>
                    <span className="font-mono font-bold text-[#A58032]">
                      {filteredQuestions.length} {isRtl ? 'سؤال' : 'items'}
                    </span>
                  </div>
                )}
                {filteredQuestions.map((q, idx) => {
                  const fullIdx = (project.questionBank || []).indexOf(q);
                  const qKey = getQuestionKey(q, fullIdx >= 0 ? fullIdx : idx);
                  const isDragging = dragQuestionKey === qKey;
                  const isDropTarget =
                    dragQuestionKey !== null && dragOverQuestionKey === qKey && dragQuestionKey !== qKey;

                  const moveVisibleBy = (dir: -1 | 1) => {
                    const targetFiltered = filteredQuestions[idx + dir];
                    if (!targetFiltered) return;
                    const targetFullIdx = (project.questionBank || []).indexOf(targetFiltered);
                    const targetKey = getQuestionKey(targetFiltered, targetFullIdx >= 0 ? targetFullIdx : idx + dir);
                    reorderQuestionBankByKey(qKey, targetKey);
                  };

                  return (
                    <div
                      key={qKey}
                      data-question-drag-key={qKey}
                      draggable={filteredQuestions.length > 1}
                      onDragStart={(e) => {
                        setDragQuestionKey(qKey);
                        setDragOverQuestionKey(qKey);
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', qKey);
                      }}
                      onDragOver={(e) => {
                        if (!dragQuestionKey) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        if (dragOverQuestionKey !== qKey) {
                          setDragOverQuestionKey(qKey);
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const src = dragQuestionKey || e.dataTransfer.getData('text/plain');
                        if (src && src !== qKey) {
                          reorderQuestionBankByKey(src, qKey);
                        }
                        setDragQuestionKey(null);
                        setDragOverQuestionKey(null);
                      }}
                      onDragEnd={() => {
                        setDragQuestionKey(null);
                        setDragOverQuestionKey(null);
                      }}
                      className={`p-3.5 sm:p-4 rounded-xl border transition-all space-y-2 ${
                        isDragging
                          ? 'opacity-50 scale-[0.99] border-dashed border-[#C6A253] bg-amber-50/30 dark:bg-amber-950/15'
                          : isDropTarget
                          ? 'border-[#C6A253] bg-amber-50/60 dark:bg-amber-950/25 ring-2 ring-[#C6A253]/70'
                          : 'border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/60 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <div className="flex items-center gap-2 min-w-0">
                          {filteredQuestions.length > 1 && (
                            <span
                              onPointerDown={(e) => handleQuestionTouchPointerDown(e, qKey)}
                              onPointerMove={handleQuestionTouchPointerMove}
                              onPointerUp={handleQuestionTouchPointerEnd}
                              onPointerCancel={handleQuestionTouchPointerEnd}
                              title={isRtl ? 'اسحب لإعادة ترتيب السؤال' : 'Drag to reorder question'}
                              aria-label={isRtl ? 'مقبض سحب السؤال' : 'Question drag handle'}
                              className="p-1 -ms-1 rounded text-slate-400 hover:text-[#A58032] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-grab active:cursor-grabbing touch-none shrink-0"
                            >
                              <GripVertical className="w-4 h-4" />
                            </span>
                          )}
                          <span className="truncate">
                            <strong className="text-[#0B1F3A] dark:text-slate-100">
                              {getBloomLabel(normalizeBloomLevel(q.bloomLevel), lang)}
                            </strong>{' '}
                            ·{' '}
                            {q.origin === 'source'
                              ? isRtl
                                ? 'من المصدر'
                                : 'Source'
                              : isRtl
                              ? 'مقترح ذكي'
                              : 'AI'}
                            {q.pageRef ? ` · ${q.pageRef}` : ''}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <QuestionDifficultySelector
                            value={q.difficulty}
                            onChange={(next) => handleUpdateQuestionBankDifficulty(q, next)}
                            lang={lang}
                            size="xs"
                          />
                          {filteredQuestions.length > 1 && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveVisibleBy(-1)}
                                title={isRtl ? 'تحريك السؤال للأعلى' : 'Move question up'}
                                aria-label={isRtl ? 'تحريك السؤال للأعلى' : 'Move question up'}
                                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-[#0B1F3A] dark:hover:text-white hover:border-[#C6A253] disabled:opacity-30 transition-colors"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === filteredQuestions.length - 1}
                                onClick={() => moveVisibleBy(1)}
                                title={isRtl ? 'تحريك السؤال للأسفل' : 'Move question down'}
                                aria-label={isRtl ? 'تحريك السؤال للأسفل' : 'Move question down'}
                                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-[#0B1F3A] dark:hover:text-white hover:border-[#C6A253] disabled:opacity-30 transition-colors"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                      <p className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
                        {idx + 1}. {q.question}
                      </p>
                      {q.options && q.options.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700 dark:text-slate-300 pt-1">
                          {q.options.map((opt, oi) => (
                            <div
                              key={oi}
                              className="px-3 py-1.5 rounded bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                            >
                              {opt}
                            </div>
                          ))}
                        </div>
                      )}
                      <p className="text-xs text-emerald-800 dark:text-emerald-300 font-semibold pt-1">
                        {isRtl ? 'الإجابة النموذجية: ' : 'Answer: '}
                        {q.answer}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{q.explanation}</p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: Quality Verification & Source Fidelity Audit */}
      {activeTab === 'audit' && (
        <div className="space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-bold text-[#0B1F3A]">
                  {isRtl ? 'تقرير تدقيق الجودة ومطابقة المصدر' : 'Quality Verification & Source Fidelity Audit'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isRtl
                    ? 'تمييز واضح بين محتوى المصدر الأصلي ومقترحات الذكاء الاصطناعي مع فحص التوقيت وسلامة المعلومات.'
                    : 'Clear separation of verified source content vs. AI pedagogical enrichments.'}
                </p>
              </div>
              <span className="text-xs font-mono-num font-bold text-[#A58032]">
                {project.qualityAudit?.checkedAt || ''}
              </span>
            </div>

            {project.qualityAudit && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="p-4 rounded-lg bg-[#F7F9FC] dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                    <p className="text-xs text-slate-500 dark:text-slate-400">{isRtl ? 'تطابق المصدر' : 'Source Alignment'}</p>
                    <p className="text-xl font-extrabold font-mono-num tabular-nums text-[#0B1F3A] dark:text-white mt-1">
                      {project.qualityAudit.sourceAlignmentScore}%
                    </p>
                  </div>
                  <div className="p-4 rounded-lg bg-[#F7F9FC] dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                    <p className="text-xs text-slate-500 dark:text-slate-400">{isRtl ? 'توازن التوقيت' : 'Timing Check'}</p>
                    <p className={`text-sm font-bold mt-2 ${timingMatches ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300'}`}>
                      {timingMatches
                        ? isRtl
                          ? `مطابق (${effectivePlannedTotal} د)`
                          : `Valid (${effectivePlannedTotal}m)`
                        : isRtl
                        ? `فارق زمني (${effectivePlannedTotal}/${project.durationMinutes})`
                        : `Mismatch (${effectivePlannedTotal}/${project.durationMinutes})`}
                    </p>
                    {!timingMatches && (
                      <button
                        type="button"
                        onClick={() => {
                          handleLocalChange(applyLessonDurationToProject(project, project.durationMinutes));
                          setToast(
                            isRtl
                              ? `تم ضبط أوقات التحضير تلقائيًا لتطابق ${project.durationMinutes} دقيقة.`
                              : `Auto-balanced timings to match ${project.durationMinutes} min.`
                          );
                        }}
                        className="mt-2 px-2.5 py-1 rounded bg-[var(--brand-primary)] text-white text-[11px] font-bold hover:bg-[var(--brand-primary-hover)]"
                      >
                        {isRtl ? 'ضبط تلقائي الآن' : 'Auto-Balance Now'}
                      </button>
                    )}
                  </div>
                  <div className="p-4 rounded-lg bg-[#F7F9FC] dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                    <p className="text-xs text-slate-500 dark:text-slate-400">{isRtl ? 'كثافة الشرائح' : 'Slide Density'}</p>
                    <p className="text-sm font-bold text-emerald-700 dark:text-emerald-300 mt-2">
                      {project.qualityAudit.slideDensityOk ? (isRtl ? 'مناسب وغير مزدحم' : 'Clean & Uncluttered') : isRtl ? 'يحتاج اختصار' : 'Dense'}
                    </p>
                  </div>
                  <div className="p-4 rounded-lg bg-[#F7F9FC] dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                    <p className="text-xs text-slate-500 dark:text-slate-400">{isRtl ? 'سلامة النصوص الدينية والعلمية' : 'Content Safety'}</p>
                    <p className="text-sm font-bold text-emerald-700 dark:text-emerald-300 mt-2">
                      {project.qualityAudit.religiousSafetyChecked ? (isRtl ? 'مفحوص وموثّق' : 'Checked') : '-'}
                    </p>
                  </div>
                </div>

                <p className="text-sm text-slate-700 leading-relaxed">{project.qualityAudit.accuracySummary}</p>

                {project.qualityAudit.religiousSafetyWarning && (
                  <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <span>{project.qualityAudit.religiousSafetyWarning}</span>
                  </div>
                )}

                {project.qualityAudit.issues?.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold text-[#0B1F3A]">{isRtl ? 'ملاحظات المراجعة للمعلم:' : 'Teacher Review Notes:'}</h3>
                    {project.qualityAudit.issues.map((issue, idx) => (
                      <div key={idx} className="p-3 rounded-lg bg-[#F7F9FC] border border-slate-200 text-xs flex items-start gap-2">
                        {issue.severity === 'warning' ? (
                          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        ) : (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        )}
                        <span>
                          <strong>{issue.area}: </strong>
                          {issue.message}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {project.analysis?.unreadablePagesReport && (
              <div className="pt-4 border-t border-slate-100 text-xs text-slate-600">
                <strong>{isRtl ? 'تقرير الصفحات غير المقروءة من الملف الأصلي: ' : 'Unreadable Pages Report: '}</strong>
                {project.analysis.unreadablePagesReport}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 6: Lesson Activity Log, Revisions & Secure Opt-In Sharing */}
      {activeTab === 'history' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Lesson Activity Log & 1-Click Undo */}
          <Suspense
            fallback={
              <div className="bg-white border border-slate-200 rounded-xl p-6 flex items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{isRtl ? 'جارٍ تحميل سجل التعديلات...' : 'Loading activity log...'}</span>
              </div>
            }
          >
            <LessonActivityLogPanel
              entries={activityLog}
              lang={lang}
              disabled={project.status === 'archived'}
              onUndoEntry={handleUndoActivityEntry}
              onClearLog={handleClearActivityLog}
            />
          </Suspense>

          {/* Opt-in Secure Share */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 transition-colors">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#0B1F3A]">
                {isRtl ? 'مشاركة المشروع عبر رابط آمن (اختياري)' : 'Optional Secure Share Link'}
              </h2>
              <Share2 className="w-4 h-4 text-[#A58032]" />
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {isRtl
                ? 'جميع مشاريعك خاصة بك افتراضيًا ولا يمكن لأي مستخدم آخر الوصول إليها. عند تفعيل المشاركة، يُنشأ رابط للقراءة فقط برمز غير قابل للتخمين دون كشف بريدك الإلكتروني.'
                : 'Projects are private by default. Enabling sharing creates a read-only link with an unguessable token and zero teacher PII.'}
            </p>

            <button
              type="button"
              disabled={sharingBusy || isDemoMode}
              onClick={() => void handleToggleShare()}
              className={`px-4 py-2.5 rounded-lg text-xs font-bold transition-colors ${
                project.isShared
                  ? 'border border-red-300 text-red-700 hover:bg-red-50'
                  : 'bg-[#0B1F3A] text-white hover:bg-[#132C4E]'
              } disabled:opacity-50`}
            >
              {sharingBusy
                ? isRtl
                  ? 'جارٍ التحديث...'
                  : 'Updating...'
                : project.isShared
                ? isRtl
                  ? 'إيقاف المشاركة وإعادة المشروع خاصًا'
                  : 'Disable Public Share Link'
                : isRtl
                ? 'تفعيل رابط المشاركة الآمن'
                : 'Generate Secure Share Link'}
            </button>

            {shareUrl && (
              <div className="space-y-3">
                <div className="p-3 rounded-lg bg-[#F7F9FC] border border-slate-200 flex items-center justify-between gap-2">
                  <code className="text-xs text-[#0B1F3A] truncate">{shareUrl}</code>
                  <button
                    type="button"
                    onClick={() => void copyShareUrl()}
                    className="flex items-center gap-1 px-3 py-1.5 rounded bg-white border border-slate-200 text-xs font-semibold shrink-0"
                  >
                    {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedLink ? (isRtl ? 'تم النسخ' : 'Copied') : isRtl ? 'نسخ' : 'Copy'}</span>
                  </button>
                </div>
                <QrShareCard url={shareUrl} title={project.title} lang={lang} />
              </div>
            )}

            {!isDemoMode && (
              <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
                <span className="text-xs text-slate-500">
                  {isRtl ? 'حالة المشروع:' : 'Project Status:'}{' '}
                  <strong>{project.status === 'archived' ? (isRtl ? 'مؤرشف' : 'Archived') : isRtl ? 'نشط وجاهز' : 'Ready'}</strong>
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    const nextArchived = project.status !== 'archived';
                    try {
                      await setProjectArchiveStatus(project.id, nextArchived);
                      const updated: LessonProject = { ...project, status: nextArchived ? 'archived' : 'ready' };
                      setProject(updated);
                      onProjectSaved(updated);
                      setToast(
                        nextArchived
                          ? isRtl
                            ? 'تمت أرشفة المشروع وقفل تعديلاته.'
                            : 'Project archived and locked.'
                          : isRtl
                          ? 'تمت استعادة المشروع إلى الحالة النشطة.'
                          : 'Project restored to active status.'
                      );
                    } catch (err) {
                      setToast(err instanceof Error ? err.message : 'Status update failed');
                    }
                  }}
                  className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#0B1F3A]"
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>{project.status === 'archived' ? (isRtl ? 'استعادة من الأرشيف' : 'Unarchive') : isRtl ? 'أرشفة المشروع' : 'Archive'}</span>
                </button>
              </div>
            )}
          </section>

          {/* Saved Version Snapshots */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#0B1F3A]">
                {isRtl ? 'سجل النسخ السابقة والاستعادة' : 'Version History & Restore'}
              </h2>
              <span className="text-xs font-mono-num text-slate-500">
                {isRtl ? `عدد النسخ: ${project.revisionCount}` : `Revisions: ${project.revisionCount}`}
              </span>
            </div>

            {loadingRevisions ? (
              <p className="text-xs text-slate-500">{isRtl ? 'جارٍ تحميل سجل النسخ...' : 'Loading revisions...'}</p>
            ) : revisions.length === 0 ? (
              <p className="text-xs text-slate-500">
                {isRtl
                  ? 'يُحفظ تلقائيًا إصدار سابق في السحابة قبل كل حفظ رئيسي لتتمكن من استعادته في أي وقت.'
                  : 'Previous snapshots are automatically stored in Firestore before every cloud save.'}
              </p>
            ) : (
              <div className="space-y-2.5">
                {revisions.map((rev) => (
                  <div
                    key={rev.id}
                    className="p-3 rounded-lg bg-[#F7F9FC] border border-slate-200 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-xs font-bold text-[#0B1F3A]">{rev.label}</p>
                      <p className="text-[11px] text-slate-500 font-mono-num">{rev.id}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        handleLocalChange(
                          {
                            ...project,
                            lessonPlan: rev.snapshot.lessonPlan || project.lessonPlan,
                            presentation: rev.snapshot.presentation || project.presentation,
                            interactiveLesson: rev.snapshot.interactiveLesson || project.interactiveLesson,
                            designConfig: rev.snapshot.designConfig || project.designConfig,
                            electronicCompetition: rev.snapshot.electronicCompetition || project.electronicCompetition,
                          },
                          isRtl ? `استعادة نسخة سحابية: ${rev.label}` : `Restored cloud snapshot: ${rev.label}`
                        );
                        setToast(isRtl ? 'تم استرجاع النسخة في المحرر؛ اضغط "حفظ التعديلات" لاعتمادها.' : 'Snapshot restored into editor; click Save Changes to apply.');
                      }}
                      className="px-3 py-1.5 rounded border border-slate-300 bg-white text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50"
                    >
                      {isRtl ? 'استعادة' : 'Restore'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Student Submissions Report (from Shared Games & Competitions) */}
          <section className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2.5">
                <Users className="w-5 h-5 text-[#A58032]" />
                <div>
                  <h2 className="text-base font-bold text-[#0B1F3A]">
                    {isRtl ? 'تقرير نتائج الطلبة (الألعاب والأنشطة المُشارَكة)' : 'Student Results Report (Shared Activities)'}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {isRtl
                      ? 'عندما يشارك الطلبة عبر رمز QR أو رابط الدرس ويرسلون نتائجهم، تظهر درجاتهم ودقتهم هنا فورًا.'
                      : 'Scores submitted by students via the shared QR link appear here automatically.'}
                  </p>
                </div>
              </div>
              {project.isShared && project.shareToken && !isDemoMode && (
                <div className="flex flex-wrap items-center gap-2">
                  {studentSubmissions.length > 0 && (
                    <>
                      <button
                        type="button"
                        disabled={exportingResults !== null}
                        onClick={async () => {
                          setExportingResults('excel');
                          try {
                            const { exportStudentResultsExcel } = await import(
                              '../services/studentResultsExporter'
                            );
                            await exportStudentResultsExcel(project, studentSubmissions, lang, {
                              teacherName,
                              schoolName,
                            });
                            setToast(
                              isRtl
                                ? 'تم تصدير كشف درجات الطلبة بصيغة Excel بنجاح.'
                                : 'Student gradebook exported to Excel.'
                            );
                          } catch {
                            setToast(
                              isRtl
                                ? 'تعذر تصدير ملف Excel. يرجى المحاولة مجددًا.'
                                : 'Could not export Excel gradebook.'
                            );
                          } finally {
                            setExportingResults(null);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-xs font-bold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/70 transition-colors whitespace-nowrap disabled:opacity-50"
                      >
                        {exportingResults === 'excel' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <FileSpreadsheet className="w-3.5 h-3.5" />
                        )}
                        <span>{isRtl ? 'تصدير Excel' : 'Export Excel'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={exportingResults !== null}
                        onClick={async () => {
                          setExportingResults('pdf');
                          try {
                            const { downloadStudentResultsPdf } = await import(
                              '../services/studentResultsExporter'
                            );
                            await downloadStudentResultsPdf(project, studentSubmissions, lang, {
                              teacherName,
                              schoolName,
                            });
                            setToast(
                              isRtl
                                ? 'تم تنزيل كشف نتائج الطلبة بصيغة PDF بنجاح.'
                                : 'Student results PDF downloaded.'
                            );
                          } catch {
                            setToast(
                              isRtl
                                ? 'تعذر إنشاء ملف PDF لنتائج الطلبة.'
                                : 'Could not export student results PDF.'
                            );
                          } finally {
                            setExportingResults(null);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#0B1F3A] text-xs font-bold text-white hover:bg-[#132C4E] transition-colors whitespace-nowrap disabled:opacity-50"
                      >
                        {exportingResults === 'pdf' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <FileText className="w-3.5 h-3.5 text-[#D8BA75]" />
                        )}
                        <span>{isRtl ? 'كشف PDF' : 'Export PDF'}</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    disabled={loadingSubmissions}
                    onClick={() => void loadStudentSubmissions()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-[#0B1F3A] hover:bg-slate-50 whitespace-nowrap"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 text-[#A58032] ${loadingSubmissions ? 'animate-spin' : ''}`} />
                    <span>{isRtl ? 'تحديث النتائج' : 'Refresh'}</span>
                  </button>
                </div>
              )}
            </div>

            {!project.isShared || !project.shareToken ? (
              <p className="text-xs text-slate-500">
                {isRtl
                  ? 'فعّل رابط المشاركة الآمن أعلاه ليتمكن الطلبة من الدخول عبر رمز QR وإرسال نتائجهم.'
                  : 'Enable the secure share link above so students can scan the QR code and submit results.'}
              </p>
            ) : loadingSubmissions ? (
              <p className="text-xs text-slate-500">{isRtl ? 'جارٍ تحميل نتائج الطلبة...' : 'Loading student results...'}</p>
            ) : studentSubmissions.length === 0 ? (
              <p className="text-xs text-slate-500">
                {isRtl
                  ? 'لم يرسل أي طالب نتيجته بعد عبر رابط هذا الدرس.'
                  : 'No student submissions received for this lesson yet.'}
              </p>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div className="p-3 rounded-lg bg-[#F7F9FC] border border-slate-200">
                    <p className="text-[11px] text-slate-500">{isRtl ? 'عدد المشاركات' : 'Submissions'}</p>
                    <p className="text-lg font-extrabold font-mono-num text-[#0B1F3A] mt-0.5">
                      {studentSubmissions.length}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-[#F7F9FC] border border-slate-200">
                    <p className="text-[11px] text-slate-500">{isRtl ? 'متوسط الدقة' : 'Avg Accuracy'}</p>
                    <p className="text-lg font-extrabold font-mono-num text-emerald-700 mt-0.5">
                      {Math.round(
                        studentSubmissions.reduce((s, r) => s + (r.accuracyPct || 0), 0) /
                          studentSubmissions.length
                      )}
                      %
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-[#F7F9FC] border border-slate-200 col-span-2 sm:col-span-1">
                    <p className="text-[11px] text-slate-500">{isRtl ? 'أعلى نتيجة' : 'Top Score'}</p>
                    <p className="text-lg font-extrabold font-mono-num text-[#A58032] mt-0.5">
                      {Math.max(...studentSubmissions.map((r) => r.score || 0))}
                    </p>
                  </div>
                </div>

                <Suspense fallback={null}>
                  <ClassroomDiagnosticsPanel
                    project={project}
                    submissions={studentSubmissions}
                    lang={lang}
                    onOpenFlashcards={() => setActiveTab('flashcards')}
                    onNotify={(msg) => setToast(msg)}
                  />
                </Suspense>

                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-xs text-start">
                    <thead className="bg-[#F7F9FC] text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-3 font-bold text-start">{isRtl ? 'اسم الطالب' : 'Student'}</th>
                        <th className="py-2.5 px-3 font-bold text-start">{isRtl ? 'النشاط' : 'Activity'}</th>
                        <th className="py-2.5 px-3 font-bold text-start">{isRtl ? 'النقاط' : 'Score'}</th>
                        <th className="py-2.5 px-3 font-bold text-start">{isRtl ? 'الدقة' : 'Accuracy'}</th>
                        <th className="py-2.5 px-3 font-bold text-start">{isRtl ? 'الزمن' : 'Time'}</th>
                        <th className="py-2.5 px-3 font-bold text-end">{isRtl ? 'إجراء' : 'Action'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {studentSubmissions.map((sub) => (
                        <tr key={sub.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3 font-bold text-[#0B1F3A]">{sub.studentName}</td>
                          <td className="py-2.5 px-3 text-slate-600">
                            {sub.activityTitle || (sub.activityType === 'game' ? (isRtl ? 'لعبة تفاعلية' : 'Game') : isRtl ? 'مسابقة' : 'Competition')}
                          </td>
                          <td className="py-2.5 px-3 font-mono-num font-bold text-[#0B1F3A]">
                            {sub.score}
                          </td>
                          <td className="py-2.5 px-3 font-mono-num font-bold text-emerald-700">
                            {sub.accuracyPct}%
                          </td>
                          <td className="py-2.5 px-3 font-mono-num text-slate-500">
                            {sub.elapsedSeconds}s
                          </td>
                          <td className="py-2.5 px-3 text-end">
                            <button
                              type="button"
                              onClick={async () => {
                                if (!project.shareToken) return;
                                try {
                                  await deleteSharedActivityResult(project.shareToken, sub.id);
                                  setStudentSubmissions((prev) => prev.filter((x) => x.id !== sub.id));
                                } catch {
                                  setToast(isRtl ? 'تعذر حذف النتيجة.' : 'Could not delete result.');
                                }
                              }}
                              className="p-1.5 rounded border border-slate-200 text-slate-400 hover:text-red-700 hover:border-red-200"
                              aria-label={isRtl ? 'حذف النتيجة' : 'Delete result'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>

          {/* Private Firebase Storage Files Archive */}
          <section className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-bold text-[#0B1F3A]">
                  {isRtl ? 'ملفات المشروع السحابية (Firebase Storage)' : 'Private Cloud Files (Firebase Storage)'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isRtl
                    ? 'مساحة تخزين معزولة لحسابك فقط لحفظ ملفات المصدر وعروض PPTX والدروس التفاعلية واستعادتها من أي جهاز.'
                    : 'Isolated per-teacher cloud storage for source files, PPTX decks, and interactive HTML lessons across devices.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isDemoMode || !isOnline || archivingKind !== null}
                  onClick={() => void handleArchiveToCloudStorage('pptx')}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#132C4E] disabled:opacity-50"
                >
                  {archivingKind === 'pptx' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D8BA75]" />
                  ) : (
                    <CloudUpload className="w-3.5 h-3.5 text-[#D8BA75]" />
                  )}
                  <span>{isRtl ? 'حفظ PPTX في السحابة' : 'Archive PPTX to Cloud'}</span>
                </button>
                <button
                  type="button"
                  disabled={isDemoMode || !isOnline || archivingKind !== null}
                  onClick={() => void handleArchiveToCloudStorage('html')}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-[#0B1F3A] text-xs font-semibold hover:bg-slate-50 disabled:opacity-50"
                >
                  {archivingKind === 'html' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#A58032]" />
                  ) : (
                    <CloudUpload className="w-3.5 h-3.5 text-[#A58032]" />
                  )}
                  <span>{isRtl ? 'حفظ HTML التفاعلي في السحابة' : 'Archive HTML to Cloud'}</span>
                </button>
              </div>
            </div>

            {isDemoMode ? (
              <p className="text-xs text-slate-500">
                {isRtl
                  ? 'سجّل الدخول بحساب المعلم لتفعيل المساحة الخاصة على Firebase Storage وحفظ المخرجات السحابية.'
                  : 'Sign in with your teacher account to enable private Firebase Storage archiving.'}
              </p>
            ) : loadingAssets ? (
              <p className="text-xs text-slate-500">{isRtl ? 'جارٍ تحميل الملفات السحابية...' : 'Loading cloud files...'}</p>
            ) : assets.length === 0 ? (
              <p className="text-xs text-slate-500">
                {isRtl
                  ? 'لا توجد ملفات مؤرشفة في السحابة بعد لهذا المشروع. استخدم الأزرار أعلاه لحفظ العرض أو الدرس التفاعلي في مساحتك الخاصة.'
                  : 'No archived cloud files for this project yet. Use the buttons above to store PPTX or HTML deliverables.'}
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {assets.map((asset) => (
                  <div
                    key={asset.id}
                    className="p-3.5 rounded-lg bg-[#F7F9FC] border border-slate-200 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#0B1F3A] truncate">{asset.fileName}</p>
                      <p className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                        {asset.kind.toUpperCase()} · {Math.max(1, Math.round(asset.sizeBytes / 1024))} KB
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {asset.downloadUrl && (
                        <a
                          href={asset.downloadUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1.5 rounded border border-slate-300 bg-white text-xs font-semibold text-[#0B1F3A] hover:bg-slate-50 flex items-center gap-1"
                        >
                          <Download className="w-3 h-3 text-[#A58032]" />
                          <span>{isRtl ? 'تنزيل' : 'Download'}</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleDeleteAsset(asset)}
                        className="p-1.5 rounded border border-slate-200 bg-white text-slate-500 hover:text-red-700 hover:border-red-200"
                        aria-label={isRtl ? 'حذف الملف' : 'Delete file'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      <Suspense fallback={null}>
        {worksheetModalOpen && (
          <StudentWorksheetModal
            open={worksheetModalOpen}
            project={project}
            lang={lang}
            teacherName={teacherName}
            schoolName={schoolName}
            onClose={() => setWorksheetModalOpen(false)}
            onNotify={handleChildNotify}
          />
        )}

        {pdfModalOpen && (
          <LessonPlanPdfModal
            open={pdfModalOpen}
            project={project}
            lang={lang}
            teacherName={teacherName}
            schoolName={schoolName}
            schoolLogoUrl={schoolLogoUrl}
            onClose={() => setPdfModalOpen(false)}
            onNotify={handleChildNotify}
          />
        )}

        {proPrintModalOpen && (
          <ProfessionalPrintModal
            open={proPrintModalOpen}
            project={project}
            lang={lang}
            teacherName={teacherName}
            schoolName={schoolName}
            schoolLogoUrl={schoolLogoUrl}
            onClose={() => setProPrintModalOpen(false)}
            onNotify={handleChildNotify}
          />
        )}

        {collabModalOpen && (
          <CollaborationPanelModal
            open={collabModalOpen}
            project={project}
            lang={lang}
            currentUserUid={effectiveUid}
            teacherName={teacherName}
            isDemoMode={isDemoMode}
            activePresence={activePresence}
            onClose={() => setCollabModalOpen(false)}
            onProjectUpdated={(updated) => {
              setProject(updated);
              onProjectSaved(updated);
            }}
            onLeftProject={() => {
              if (onLeftCollaboration) {
                onLeftCollaboration();
              } else {
                onBack();
              }
            }}
            onNotify={handleChildNotify}
          />
        )}

        {examBuilderOpen && (
          <ExamBuilderModal
            open={examBuilderOpen}
            projects={allProjects && allProjects.length > 0 ? allProjects : [project]}
            lang={lang}
            teacherName={teacherName}
            schoolName={schoolName}
            schoolLogoUrl={schoolLogoUrl}
            initialProjectId={project.id}
            onUpdateQuestionDifficulty={(projectId, questionId, questionText, nextDiff) => {
              if (projectId !== project.id) return;
              const match = (project.questionBank || []).find(
                (item) => (questionId && item.id === questionId) || item.question === questionText
              );
              if (match) handleUpdateQuestionBankDifficulty(match, nextDiff);
            }}
            onClose={() => setExamBuilderOpen(false)}
            onNotify={handleChildNotify}
          />
        )}

        {duplicateModalOpen && (
          <DuplicateAdaptModal
            isOpen={duplicateModalOpen}
            onClose={() => setDuplicateModalOpen(false)}
            sourceProject={project}
            language={lang}
            ownerId={project.ownerId || 'demo'}
            isDemoMode={isDemoMode}
            onCreated={(created) => {
              if (onProjectDuplicated) {
                onProjectDuplicated(created);
              } else {
                onProjectSaved(created);
              }
            }}
          />
        )}

        {qrExportModalOpen && (
          <StudentQrExportModal
            open={qrExportModalOpen}
            project={project}
            lang={lang}
            teacherDisplayName={teacherName}
            schoolName={schoolName}
            isDemoSession={isDemoMode}
            allowPublicSharing={allowPublicSharing}
            initialTarget={
              activeTab === 'competition' ||
              activeTab === 'game' ||
              activeTab === 'reel' ||
              activeTab === 'plan'
                ? activeTab
                : 'interactive'
            }
            onClose={() => setQrExportModalOpen(false)}
            onProjectUpdated={(updated) => {
              setProject(updated);
              onProjectSaved(updated);
            }}
          />
        )}

        {audioBriefingOpen && (
          <LessonAudioBriefingModal
            project={project}
            lang={lang}
            initialMode={activeTab === 'plan' ? 'prep_plan' : 'lesson_summary'}
            isDemoMode={isDemoMode}
            isOnline={isOnline}
            onClose={() => setAudioBriefingOpen(false)}
            onNotify={handleChildNotify}
          />
        )}

        {classroomModeOpen && (
          <ClassroomLiveModeModal
            open={classroomModeOpen}
            project={project}
            lang={lang}
            submissions={studentSubmissions}
            isDemoMode={isDemoMode}
            onClose={() => setClassroomModeOpen(false)}
            onLaunchModule={(tab) => setActiveTab(tab)}
          />
        )}

        {visionGraderOpen && (
          <WorksheetVisionGraderModal
            open={visionGraderOpen}
            project={project}
            lang={lang}
            onClose={() => setVisionGraderOpen(false)}
          />
        )}

        {differentiationOpen && (
          <DifferentiationAdapterModal
            open={differentiationOpen}
            project={project}
            lang={lang}
            onClose={() => setDifferentiationOpen(false)}
          />
        )}

        {parentCardOpen && (
          <ParentSummaryCardModal
            open={parentCardOpen}
            project={project}
            lang={lang}
            teacherName={teacherName}
            schoolName={schoolName}
            onClose={() => setParentCardOpen(false)}
          />
        )}

        {lmsExportOpen && (
          <LmsScormExportModal
            open={lmsExportOpen}
            project={project}
            lang={lang}
            teacherName={teacherName}
            schoolName={schoolName}
            onClose={() => setLmsExportOpen(false)}
          />
        )}
      </Suspense>

      {/* Mobile Floating Save Pill when unsaved edits exist — positioned cleanly above the bottom tab bar */}
      {dirty && (
        <button
          type="button"
          disabled={saving || autoSaving}
          onClick={() => void handleSaveCloud()}
          className="md:hidden fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] start-4 z-30 inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-[var(--brand-primary)] text-white text-xs font-extrabold shadow-xl border border-[#C6A253]/60 active:scale-95 transition-transform no-print"
        >
          {saving || autoSaving ? (
            <Loader2 className="w-4 h-4 animate-spin text-[var(--brand-accent)]" />
          ) : (
            <Save className="w-4 h-4 text-[var(--brand-accent)]" />
          )}
          <span>{saving || autoSaving ? (isRtl ? 'جارٍ الحفظ...' : 'Saving...') : isRtl ? 'حفظ التعديلات' : 'Save Changes'}</span>
        </button>
      )}

      {summaryPdfToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 sm:bottom-5 inset-x-4 sm:inset-x-auto sm:end-5 z-[70] max-w-md w-full bg-[#14532D] text-white border border-[#C6A253]/70 rounded-xl shadow-2xl px-4 py-3.5 flex items-start justify-between gap-3 no-print transition-all duration-200"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-[#E5C97B] shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs font-extrabold text-white leading-snug">
                {summaryPdfToast.title}
              </p>
              <p className="text-[11px] text-emerald-100 leading-relaxed">
                {summaryPdfToast.detail}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSummaryPdfToast(null)}
            aria-label={isRtl ? 'إغلاق الإشعار' : 'Dismiss notification'}
            className="p-1 rounded-md text-emerald-100 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <PptxExportPaletteModal
        open={pptxPaletteModalOpen}
        project={project}
        isRtl={isRtl}
        exporting={exportingPptxFromHeader}
        onClose={() => setPptxPaletteModalOpen(false)}
        onConfirmExport={async (palette, saveToDeck) => {
          setExportingPptxFromHeader(true);
          try {
            const exportProject = applyPaletteToProjectForPptx(project, palette, {
              schoolLogoDataUrl: schoolLogoUrl || project.designConfig.schoolLogoDataUrl,
              schoolNameOverride: project.designConfig.schoolNameOverride || schoolName,
              teacherNameOverride: project.designConfig.teacherNameOverride || teacherName,
            });
            if (saveToDeck) {
              handleLocalChange(
                exportProject,
                isRtl ? 'تحديث لوحة ألوان PowerPoint قبل التصدير' : 'Updated PowerPoint color palette before export'
              );
            }
            await apiDownloadPptx(exportProject);
            setPptxPaletteModalOpen(false);
            setToast(
              isRtl
                ? 'تم تصدير عرض PowerPoint (.pptx) بلوحة الألوان المختارة بنجاح.'
                : 'Exported PowerPoint (.pptx) with your selected color palette.'
            );
          } catch (err) {
            openGenerationErrorModal(err, 'export:pptx', async () => {
              const retryProject = applyPaletteToProjectForPptx(project, palette);
              await apiDownloadPptx(retryProject);
            });
          } finally {
            setExportingPptxFromHeader(false);
          }
        }}
      />

      <GenerationErrorModal
        open={Boolean(generationErrorModal?.open)}
        lang={lang}
        title={generationErrorModal?.title}
        message={generationErrorModal?.message}
        code={generationErrorModal?.code}
        category={generationErrorModal?.category}
        extraTips={generationErrorModal?.extraTips}
        onRetry={generationErrorModal?.onRetry}
        onUploadAnotherFile={onUploadAnotherFile || null}
        onClose={() => setGenerationErrorModal(null)}
      />
    </div>
  );
};
