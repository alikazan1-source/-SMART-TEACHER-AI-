import React, { lazy, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import heroShiaTeacherImg from './assets/images/hero_shia_teacher_1796387615792.jpg';
import { onAuthStateChanged, sendEmailVerification, signOut, User } from 'firebase/auth';
import {
  Archive,
  Award,
  BookOpen,
  BookOpenCheck,
  CalendarDays,
  Camera,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  CopyPlus,
  FileDown,
  FileSpreadsheet,
  FileUp,
  Folder,
  FolderDown,
  FolderKanban,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  LayoutDashboard,
  LayoutGrid,
  List,
  Loader2,
  LogOut,
  Menu,
  MessageSquare,
  Mic,
  Moon,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Settings,
  Share2,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  Square,
  Sun,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { auth } from './services/firebase';
import {
  createProjectInCloud,
  deleteProjectFromCloud,
  ensureTeacherProfile,
  fetchFullLessonProjectById,
  fetchMoreTeacherProjectIndex,
  fetchTeacherProjectsTotalCount,
  loadProjectsOfflineCache,
  loadProjectsOfflineCacheAsync,
  mergeIndexWithHydratedProjects,
  mergeProjectPages,
  PROJECTS_PAGE_SIZE,
  saveProjectsOfflineCache,
  subscribeTeacherProfile,
  subscribeTeacherProjectIndex,
  syncTeacherProjectIndexPaged,
  toggleProjectShareLink,
  updateProjectFolderInCloud,
  updateProjectInCloud,
  updateProjectScheduleInCloud,
  updateTeacherProfile,
  type ProjectPageCursor,
  type ProjectPageDirection,
} from './services/projectService';
import {
  joinCollaborationByToken,
  subscribeCollaboratedProjects,
} from './services/collaborationService';
import {
  apiGenerateCompetition,
  apiGenerateEducationalGame,
  apiGenerateEducationalReel,
  apiGenerateExecutiveSummary,
  apiGeneratePresentation,
} from './services/apiClient';
import {
  createTeacherFolder,
  deleteTeacherFolder,
  fetchTeacherFolders,
  getFolderColorMeta,
  subscribeTeacherFolders,
  updateTeacherFolder,
} from './services/folderService';
import {
  computeLessonCompletenessTasks,
  evaluateScheduleProximity,
} from './services/taskReminderService';
import {
  checkIsAdmin,
  DEFAULT_PLATFORM_SETTINGS,
  fetchOwnTeacherDirectoryEntry,
  fetchPlatformSettings,
  subscribeOwnAdminStatus,
  subscribeOwnTeacherDirectoryEntry,
  subscribePlatformSettings,
} from './services/adminService';
import {
  AppearanceSettings,
  applyAppearanceToDocument,
  loadAppearanceSettings,
  normalizeAppearanceSettings,
  saveAppearanceSettings,
} from './services/appearanceService';
import { computeProjectModuleReadiness, type LessonModuleId } from './services/moduleReadiness';
import { computeTeacherGamification } from './services/gamificationService';
import {
  captureIncomingReferralFromUrl,
  claimPendingReferralRedemption,
  INVITES_UPDATED_EVENT,
  subscribeColleagueInvitations,
} from './services/colleagueInviteService';
import { loadTeacherReferenceData } from './services/referenceService';
import {
  PUBLIC_URL_UPDATED_EVENT,
  saveCustomPublicAppUrl,
} from './services/publicUrlService';
import {
  installGlobalErrorHandlers,
  trackProjectLoadFailure,
} from './services/errorService';
import {
  flushSyncOutbox,
  queueProfilePatchForSync,
  queueProjectFolderForSync,
  queueProjectScheduleForSync,
  queueProjectUpdateForSync,
  SYNC_CONFLICT_EVENT,
  type SyncConflictDetail,
} from './services/syncOutboxService';
import {
  recordExplicitLessonChange,
  recordLessonActivityFromDiff,
} from './services/lessonActivityLogService';
import type {
  AppLanguage,
  DesignConfig,
  LessonFolder,
  LessonFolderColor,
  LessonProject,
  LessonScheduleMeta,
  PlatformSettings,
  ProjectStatus,
  RequestedLessonOutput,
  TeacherDirectoryEntry,
  TeacherProfile,
} from './types/lesson';
import { DEMO_SAMPLE_PROJECT, DESIGN_TEMPLATES } from './data/templates';
import {
  CURRICULUM_STAGES,
  getGradesForStage,
  inferStageId,
  normalizeSemesterKey,
  SEMESTERS_LIST,
  StageDefinition,
} from './data/curriculumTaxonomy';
import { t } from './i18n/translations';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GlobalErrorFeedbackBanner } from './components/GlobalErrorFeedbackBanner';
import { ConnectivityMonitor } from './components/ConnectivityMonitor';
import { AppBrandLogo } from './components/AppBrandLogo';
import { SiteAccountBanner } from './components/SiteAccountBanner';
import { SiteAppearanceDrawer } from './components/SiteAppearanceDrawer';
import { NavbarAutoSaveBadge } from './components/NavbarAutoSaveBadge';
import { reportCloudAutoSaveState } from './services/cloudSyncStatusBus';
import { GroupMessagesHeaderButton } from './components/GroupMessagesHeaderButton';
import { AdminBroadcastNotifier } from './components/AdminBroadcastNotifier';
import { OfflineBanner, PWAInstallButton, PWAUpdateBanner } from './components/PWAControls';
import type {
  AuthMode,
  PortalRoleTab,
  TeacherLoginMeta,
} from './components/AuthPortal';
import type { WorkspaceTab } from './components/ProjectWorkspace';
import { DailyAiUsageWidget } from './components/DailyAiUsageWidget';
import { LessonLibraryRowCard } from './components/LessonLibraryRowCard';
import {
  getAdaptiveLibraryBatchSize,
  getProjectSearchHaystack,
  isDataSaverOrSlowConnection,
  sliceGroupedProjectsByLimit,
} from './utils/libraryPerformance';
import {
  SMART_FOLDER_ALL,
  SMART_FOLDER_INCOMPLETE,
  SMART_FOLDER_UNFILED,
  SMART_FOLDER_UPCOMING,
  SmartLessonFoldersBar,
} from './components/SmartLessonFoldersBar';
import { HomeModuleCardsGrid } from './components/HomeModuleCardsGrid';
import { LessonExecutiveSummaryBlock } from './components/LessonExecutiveSummaryBlock';
import { DashboardHeaderStatsWidget } from './components/DashboardHeaderStatsWidget';
import { HeaderLessonBreadcrumb } from './components/HeaderLessonBreadcrumb';
import { ScrollToTopButton } from './components/ScrollToTopButton';
import { stripAdaptedTitleSuffix } from './utils/officialPrepHelper';
import {
  createWorkspaceOpenGuard,
  resolveInstantWorkspaceProject,
} from './utils/workspaceNavigationHelper';

import {
  clearSitePresence,
  PRESENCE_HEARTBEAT_MS,
  upsertSitePresence,
} from './services/sitePresenceService';
import { syncRecentCommunityLesson } from './services/recentLessonsService';
import {
  formatSiteLastUpdated,
  LATEST_SITE_UPDATES,
  SITE_LAST_UPDATED_ISO,
} from './utils/siteUpdateInfo';
import {
  extractFirestoreMillis,
  formatTimestamp,
  hasCompletedOnboardingTour,
  markOnboardingTourCompleted,
  parseHashRoute,
  PENDING_LOGIN_META_KEY,
  sectionToHash,
  SIDEBAR_COLLAPSED_STORAGE_KEY,
  type NavSection,
  type TopRoute,
} from './services/appRouteUtils';
import { AppSidebarNav } from './components/AppSidebarNav';
import { AppMobileBottomNav } from './components/AppMobileBottomNav';

const OnboardingTour = lazy(() =>
  import('./components/OnboardingTour').then((m) => ({ default: m.OnboardingTour }))
);
const DuplicateAdaptModal = lazy(() =>
  import('./components/DuplicateAdaptModal').then((m) => ({ default: m.DuplicateAdaptModal }))
);
const ActivityOverviewWidget = lazy(() =>
  import('./components/ActivityOverviewWidget').then((m) => ({
    default: m.ActivityOverviewWidget,
  }))
);
const TeacherInteractiveCalendar = lazy(() =>
  import('./components/TeacherInteractiveCalendar').then((m) => ({
    default: m.TeacherInteractiveCalendar,
  }))
);
const QuickShareLessonModal = lazy(() =>
  import('./components/QuickShareLessonModal').then((m) => ({
    default: m.QuickShareLessonModal,
  }))
);

const NewProjectWizard = lazy(() =>
  import('./components/NewProjectWizard').then((m) => ({ default: m.NewProjectWizard }))
);
const loadProjectWorkspaceModule = () =>
  import('./components/ProjectWorkspace').then((m) => ({ default: m.ProjectWorkspace }));
let projectWorkspacePreloadPromise: Promise<unknown> | null = null;
const preloadProjectWorkspace = () => {
  if (!projectWorkspacePreloadPromise) {
    projectWorkspacePreloadPromise = loadProjectWorkspaceModule().catch(() => {
      projectWorkspacePreloadPromise = null;
    });
  }
  return projectWorkspacePreloadPromise;
};
const ProjectWorkspace = lazy(loadProjectWorkspaceModule);
const AccountSettingsView = lazy(() =>
  import('./components/AccountSettingsView').then((m) => ({ default: m.AccountSettingsView }))
);
const SharedLessonView = lazy(() =>
  import('./components/SharedLessonView').then((m) => ({ default: m.SharedLessonView }))
);
const AdminDashboard = lazy(() =>
  import('./components/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);
const TeacherMessagesInboxBanner = lazy(() =>
  import('./components/TeacherMessagesInboxBanner').then((m) => ({
    default: m.TeacherMessagesInboxBanner,
  }))
);
const GroupMessagesCenter = lazy(() =>
  import('./components/GroupMessagesCenter').then((m) => ({
    default: m.GroupMessagesCenter,
  }))
);
const QuestionBankHub = lazy(() =>
  import('./components/QuestionBankHub').then((m) => ({ default: m.QuestionBankHub }))
);
const LessonSummariesPdfModal = lazy(() =>
  import('./components/LessonSummariesPdfModal').then((m) => ({
    default: m.LessonSummariesPdfModal,
  }))
);
const StudentToolsView = lazy(() =>
  import('./components/StudentToolsView').then((m) => ({ default: m.StudentToolsView }))
);
const ResultsDownloadsHub = lazy(() =>
  import('./components/ResultsDownloadsHub').then((m) => ({ default: m.ResultsDownloadsHub }))
);
const ExecutedProjectsHub = lazy(() =>
  import('./components/ExecutedProjectsHub').then((m) => ({ default: m.ExecutedProjectsHub }))
);
const InviteColleaguesView = lazy(() =>
  import('./components/InviteColleaguesView').then((m) => ({ default: m.InviteColleaguesView }))
);
const SmartLessonBankArchive = lazy(() =>
  import('./components/SmartLessonBankArchive').then((m) => ({
    default: m.SmartLessonBankArchive,
  }))
);
const LessonAudioBriefingModal = lazy(() =>
  import('./components/LessonAudioBriefingModal').then((m) => ({
    default: m.LessonAudioBriefingModal,
  }))
);
const BulkQrBadgesModal = lazy(() =>
  import('./components/BulkQrBadgesModal').then((m) => ({
    default: m.BulkQrBadgesModal,
  }))
);
import { LessonLibraryBulkBar } from './components/LessonLibraryBulkBar';
import { HeroQuickNotesWidget } from './components/HeroQuickNotesWidget';
const ExecutedLessonsAnalyticsModal = lazy(() =>
  import('./components/ExecutedLessonsAnalyticsModal').then((m) => ({
    default: m.ExecutedLessonsAnalyticsModal,
  }))
);
const GlobalQuickSearchModal = lazy(() =>
  import('./components/GlobalQuickSearchModal').then((m) => ({
    default: m.GlobalQuickSearchModal,
  }))
);
const StudentQrExportModal = lazy(() =>
  import('./components/StudentQrExportModal').then((m) => ({
    default: m.StudentQrExportModal,
  }))
);
const HomePage = lazy(() =>
  import('./components/HomePage').then((m) => ({ default: m.HomePage }))
);
const AuthPortal = lazy(() =>
  import('./components/AuthPortal').then((m) => ({ default: m.AuthPortal }))
);
const PresentationTemplatePicker = lazy(() =>
  import('./components/PresentationTemplatePicker').then((m) => ({
    default: m.PresentationTemplatePicker,
  }))
);
const RecentTeacherLessonsFeed = lazy(() =>
  import('./components/RecentTeacherLessonsFeed').then((m) => ({
    default: m.RecentTeacherLessonsFeed,
  }))
);
const VoiceToLessonModal = lazy(() =>
  import('./components/VoiceToLessonModal').then((m) => ({
    default: m.VoiceToLessonModal,
  }))
);
const ApprovedCurriculumModal = lazy(() =>
  import('./components/ApprovedCurriculumModal').then((m) => ({
    default: m.ApprovedCurriculumModal,
  }))
);

const LazyFallback: React.FC<{ isRtl?: boolean }> = ({ isRtl = true }) => (
  <div className="min-h-[320px] flex items-center justify-center p-8">
    <div className="flex items-center gap-2.5 text-xs font-bold text-[#0B1F3A] dark:text-slate-200">
      <Loader2 className="w-4 h-4 animate-spin text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
      <span>{isRtl ? 'جارٍ تحميل القسم...' : 'Loading workspace...'}</span>
    </div>
  </div>
);

// Hash routing and Firestore timestamp utilities are imported from ./services/appRouteUtils

function SmartTeacherPlatform({
  lang,
  setLang,
}: {
  lang: AppLanguage;
  setLang: React.Dispatch<React.SetStateAction<AppLanguage>>;
}) {
  const isOnline = useOnlineStatus();
  const initialParsed = useMemo(() => parseHashRoute(), []);

  const [appearance, setAppearance] = useState<AppearanceSettings>(() => loadAppearanceSettings());
  const [appearanceDrawerOpen, setAppearanceDrawerOpen] = useState(false);
  const [, setInviteGamificationTick] = useState(0);
  const [projectsReloadTick, setProjectsReloadTick] = useState(0);
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    return installGlobalErrorHandlers();
  }, []);

  useEffect(() => {
    const onInvitesUpdated = () => setInviteGamificationTick((t) => t + 1);
    window.addEventListener(INVITES_UPDATED_EVENT, onInvitesUpdated);
    return () => window.removeEventListener(INVITES_UPDATED_EVENT, onInvitesUpdated);
  }, []);
  const [authReady, setAuthReady] = useState(false);
  const [demoMode, setDemoMode] = useState(initialParsed.route === 'app');

  const [topRoute, setTopRoute] = useState<TopRoute>(initialParsed.route);
  const [section, setSection] = useState<NavSection>(initialParsed.section);

  const [profile, setProfile] = useState<TeacherProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [ownDirectoryEntry, setOwnDirectoryEntry] = useState<TeacherDirectoryEntry | null>(null);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>(DEFAULT_PLATFORM_SETTINGS);
  const [accessCheckReady, setAccessCheckReady] = useState(true);
  const [workspaceSyncPhase, setWorkspaceSyncPhase] = useState<'idle' | 'syncing' | 'ready'>('idle');
  const [syncProgress, setSyncProgress] = useState<{
    profile: boolean;
    settings: boolean;
    projects: boolean;
  }>({ profile: false, settings: false, projects: false });
  const authSyncSeqRef = useRef<number>(0);
  const [projects, setProjects] = useState<LessonProject[]>(
    initialParsed.route === 'app' ? [DEMO_SAMPLE_PROJECT] : []
  );
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [loadingMoreProjects, setLoadingMoreProjects] = useState(false);
  const [hasMoreProjects, setHasMoreProjects] = useState(false);
  const [totalCloudProjectsCount, setTotalCloudProjectsCount] = useState<number | null>(null);
  const projectsCursorRef = useRef<ProjectPageCursor>(null);
  const projectsDirectionRef = useRef<ProjectPageDirection>('desc');
  const extraPagesLoadedRef = useRef<boolean>(false);
  const recentlyCreatedProjectIdsRef = useRef<Map<string, number>>(new Map());
  const projectsCountRef = useRef<number>(projects.length);
  projectsCountRef.current = projects.length;
  const userUid = user?.uid ?? null;
  const userEmail = user?.email ?? null;
  const [syncingCloud, setSyncingCloud] = useState(false);
  const [syncSuccessFlash, setSyncSuccessFlash] = useState(false);
  const lastMobileAutoSyncAtRef = useRef<number>(0);
  const [emailVerifiedFlag, setEmailVerifiedFlag] = useState(false);
  const [verifyBannerBusy, setVerifyBannerBusy] = useState(false);
  const [verifyBannerNote, setVerifyBannerNote] = useState('');
  const profileHydratedRef = useRef<boolean>(false);
  const lastSyncedAppearanceJsonRef = useRef<string>('');
  const lastSyncedLangRef = useRef<AppLanguage | null>(null);
  const lastSyncedPublicUrlRef = useRef<string | null>(null);
  const lastVerifyPollAtRef = useRef<number>(0);

  const [activeProject, setActiveProject] = useState<LessonProject | null>(null);
  const [hydratingProjectId, setHydratingProjectId] = useState<string | null>(null);
  const [hydratingProjectTitle, setHydratingProjectTitle] = useState<string>('');
  const hydratingInFlightRef = useRef<Map<string, Promise<LessonProject>>>(new Map());
  const workspaceOpenGuardRef = useRef(createWorkspaceOpenGuard());
  const [focusedHomeProjectId, setFocusedHomeProjectId] = useState<string>('');
  const [homeGenerating, setHomeGenerating] = useState<boolean>(false);
  const [homeGeneratingModuleId, setHomeGeneratingModuleId] = useState<LessonModuleId | null>(null);
  const [homeGeneratingLabel, setHomeGeneratingLabel] = useState<string>('');
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('hub');
  const [selectedTemplate, setSelectedTemplate] = useState<{
    nameAr: string;
    nameEn: string;
    config: DesignConfig;
  } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ProjectStatus>('all');
  const [stageFilter, setStageFilter] = useState<'all' | StageDefinition['id']>('all');
  const [gradeFilter, setGradeFilter] = useState<string>('all');
  const [semesterFilter, setSemesterFilter] = useState<'all' | 'first' | 'second' | 'third'>('all');
  const [groupByGrade, setGroupByGrade] = useState<boolean>(false);
  const [showHomeFilters, setShowHomeFilters] = useState<boolean>(false);
  const [lessonFolders, setLessonFolders] = useState<LessonFolder[]>([]);
  const [folderFilter, setFolderFilter] = useState<string>(SMART_FOLDER_ALL);
  const [folderBusy, setFolderBusy] = useState<boolean>(false);
  const [folderNotice, setFolderNotice] = useState<string>('');
  const [wizardInitialMode, setWizardInitialMode] = useState<'quick' | 'detailed'>('quick');
  const [pendingUploadFiles, setPendingUploadFiles] = useState<File[]>([]);
  const [pendingInitialNotes, setPendingInitialNotes] = useState<string>('');
  const [heroQuickNotes, setHeroQuickNotes] = useState<string>(() => {
    try {
      return localStorage.getItem('smart_teacher_hero_quick_notes_v1') || '';
    } catch {
      return '';
    }
  });
  const handleHeroQuickNotesChange = (next: string) => {
    setHeroQuickNotes(next);
    try {
      if (next) {
        localStorage.setItem('smart_teacher_hero_quick_notes_v1', next);
      } else {
        localStorage.removeItem('smart_teacher_hero_quick_notes_v1');
      }
    } catch {
      // Ignore storage quota or private-mode restrictions
    }
  };
  const [pendingRequestedOutputs, setPendingRequestedOutputs] = useState<RequestedLessonOutput[] | undefined>(undefined);
  const [homeDragOver, setHomeDragOver] = useState(false);
  const [showLatestUpdates, setShowLatestUpdates] = useState(false);
  const homeFileInputRef = useRef<HTMLInputElement | null>(null);
  const homeGalleryInputRef = useRef<HTMLInputElement | null>(null);
  const homeCameraInputRef = useRef<HTMLInputElement | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage restrictions
      }
      return next;
    });
  };
  const [showOnboardingTour, setShowOnboardingTour] = useState(false);
  const [adaptSourceProject, setAdaptSourceProject] = useState<LessonProject | null>(null);
  const [shareModalProjectId, setShareModalProjectId] = useState<string | null>(null);
  const [qrExportProjectId, setQrExportProjectId] = useState<string | null>(null);
  const [audioBriefingProjectId, setAudioBriefingProjectId] = useState<string | null>(null);
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [summariesPdfModalOpen, setSummariesPdfModalOpen] = useState(false);
  const [summariesPdfOverrideProjects, setSummariesPdfOverrideProjects] = useState<LessonProject[] | null>(null);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [exportingActivityPdf, setExportingActivityPdf] = useState(false);
  const [activityReportPeriod, setActivityReportPeriod] = useState<'all' | '30d' | '7d'>('all');
  const [bulkSelectMode, setBulkSelectMode] = useState(false);
  const [selectedLibraryIds, setSelectedLibraryIds] = useState<Record<string, boolean>>({});
  const [bulkActionBusy, setBulkActionBusy] = useState<string | null>(null);
  const [bulkStatusMessage, setBulkStatusMessage] = useState<string | null>(null);
  const [bulkQrModalOpen, setBulkQrModalOpen] = useState(false);
  const [analyticsModalOpen, setAnalyticsModalOpen] = useState(false);
  const [voicePrepOpen, setVoicePrepOpen] = useState(false);
  const [approvedCurriculumOpen, setApprovedCurriculumOpen] = useState(false);
  const [showAdvancedDashboard, setShowAdvancedDashboard] = useState(false);
  const libraryBatchSize = useMemo(() => getAdaptiveLibraryBatchSize(), []);
  const [libraryRenderLimit, setLibraryRenderLimit] = useState<number>(() => getAdaptiveLibraryBatchSize());
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [, startLibraryTransition] = useTransition();
  const libraryRevealSentinelRef = useRef<HTMLDivElement | null>(null);
  const [generatingSummaryProjectId, setGeneratingSummaryProjectId] = useState<string | null>(null);

  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);
  const roleIntentRef = useRef<PortalRoleTab>('teacher');
  const pendingLoginMetaRef = useRef<TeacherLoginMeta | null>(null);
  const [roleNotice, setRoleNotice] = useState('');
  const [liveAdminUpdateToast, setLiveAdminUpdateToast] = useState<{
    id: number;
    title: string;
    detail?: string;
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);
  const [announcementHighlightPulse, setAnnouncementHighlightPulse] = useState(false);
  const activeSectionRef = useRef<NavSection>(section);
  activeSectionRef.current = section;
  const activeProjectRef = useRef<LessonProject | null>(activeProject);
  activeProjectRef.current = activeProject;
  const liveToastTimerRef = useRef<number | null>(null);

  const pushLiveAdminUpdateToast = (toast: {
    title: string;
    detail?: string;
    actionLabel?: string;
    onAction?: () => void;
  }) => {
    if (liveToastTimerRef.current) {
      window.clearTimeout(liveToastTimerRef.current);
    }
    setLiveAdminUpdateToast({ id: Date.now(), ...toast });
    liveToastTimerRef.current = window.setTimeout(() => {
      setLiveAdminUpdateToast(null);
      liveToastTimerRef.current = null;
    }, 7500);
  };
  const [exportConfirmToast, setExportConfirmToast] = useState<{
    id: number;
    title: string;
    detail: string;
  } | null>(null);
  const exportToastTimerRef = useRef<number | null>(null);

  const pushExportConfirmToast = (title: string, detail: string) => {
    if (exportToastTimerRef.current) {
      window.clearTimeout(exportToastTimerRef.current);
    }
    setExportConfirmToast({ id: Date.now(), title, detail });
    exportToastTimerRef.current = window.setTimeout(() => {
      setExportConfirmToast(null);
      exportToastTimerRef.current = null;
    }, 6500);
  };

  useEffect(() => {
    return () => {
      if (exportToastTimerRef.current) {
        window.clearTimeout(exportToastTimerRef.current);
      }
    };
  }, []);
  const [sharedToken, setSharedToken] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('share');
  });
  const [pendingCollabToken, setPendingCollabToken] = useState<string | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const token = (params.get('collab') || '').trim();
      if (token) {
        sessionStorage.setItem('smart_teacher_pending_collab_v1', token);
        return token;
      }
      return sessionStorage.getItem('smart_teacher_pending_collab_v1');
    } catch {
      return null;
    }
  });
  const [collaboratedProjects, setCollaboratedProjects] = useState<LessonProject[]>([]);
  const [collabJoinNotice, setCollabJoinNotice] = useState<{
    type: 'info' | 'success' | 'error';
    text: string;
  } | null>(null);
  const [incomingInviteCode] = useState<string | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const ref = (params.get('ref') || params.get('invite') || '').trim();
      if (ref) {
        sessionStorage.setItem('smart_teacher_incoming_ref_v1', ref);
        return ref;
      }
      return sessionStorage.getItem('smart_teacher_incoming_ref_v1');
    } catch {
      return null;
    }
  });

  const navigateToHash = (hash: string) => {
    if (window.location.hash !== hash) {
      window.location.hash = hash;
    }
    const parsed = parseHashRoute();
    setTopRoute(parsed.route);
    if (parsed.route === 'app') {
      workspaceOpenGuardRef.current.cancel();
      setSection(parsed.section);
      setActiveProject(null);
      if (!user) {
        setDemoMode(true);
        setProjects((prev) => (prev.length > 0 ? prev : [DEMO_SAMPLE_PROJECT]));
      }
    }
    setMobileMenuOpen(false);
  };

  // Sync browser Back/Forward hash navigation
  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseHashRoute();
      setTopRoute(parsed.route);
      if (parsed.route === 'app') {
        workspaceOpenGuardRef.current.cancel();
        setSection(parsed.section);
        setActiveProject(null);
        if (!auth.currentUser) {
          setDemoMode(true);
          setProjects((prev) => (prev.length > 0 ? prev : [DEMO_SAMPLE_PROJECT]));
        }
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Warm the ProjectWorkspace lazy bundle during browser idle time so first click opens at 0ms
  useEffect(() => {
    if (topRoute !== 'app' || activeProject) return;
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof win.requestIdleCallback === 'function') {
      const idleId = win.requestIdleCallback(() => {
        void preloadProjectWorkspace();
      }, { timeout: 1800 });
      return () => {
        win.cancelIdleCallback?.(idleId);
      };
    }
    const timer = window.setTimeout(() => {
      void preloadProjectWorkspace();
    }, 900);
    return () => window.clearTimeout(timer);
  }, [topRoute, activeProject]);

  // Sync HTML dir & lang attributes
  useEffect(() => {
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
  }, [lang]);

  // Apply & persist Dark Mode, Platform Colors, Font Models, and Font Scale
  useEffect(() => {
    applyAppearanceToDocument(appearance);
    saveAppearanceSettings(appearance);
  }, [appearance]);

  // Listen to Firebase Auth state and synchronize profile, platform settings, and projects
  // before initializing the authenticated dashboard.
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      const syncSeq = ++authSyncSeqRef.current;
      setUser(fbUser);
      setEmailVerifiedFlag(Boolean(fbUser?.emailVerified));
      setAuthReady(true);

      if (fbUser) {
        setDemoMode(false);
        setAccessCheckReady(false);
        setWorkspaceSyncPhase('syncing');
        setSyncProgress({ profile: false, settings: false, projects: false });

        // Immediately hydrate from local offline cache as an instant baseline
        const cachedSync = loadProjectsOfflineCache(fbUser.uid);
        if (cachedSync.length > 0) setProjects(cachedSync);

        let pendingMeta: TeacherLoginMeta | null = pendingLoginMetaRef.current;
        if (!pendingMeta) {
          try {
            const raw = sessionStorage.getItem(PENDING_LOGIN_META_KEY);
            if (raw) pendingMeta = JSON.parse(raw) as TeacherLoginMeta;
          } catch {
            pendingMeta = null;
          }
        }

        let resolvedAdminFlag = false;
        let resolvedPreferredLang: AppLanguage = 'ar';

        const profileSyncTask = ensureTeacherProfile(
          fbUser,
          pendingMeta
            ? { displayName: pendingMeta.fullName, fileNumber: pendingMeta.fileNumber }
            : undefined
        )
          .then((prof) => {
            if (authSyncSeqRef.current !== syncSeq) return;
            if (pendingMeta) {
              try {
                sessionStorage.removeItem(PENDING_LOGIN_META_KEY);
              } catch {
                // ignore
              }
            }
            if (prof) {
              setProfile(prof);
              if (prof.preferredLanguage) {
                resolvedPreferredLang = prof.preferredLanguage;
                lastSyncedLangRef.current = prof.preferredLanguage;
                setLang(prof.preferredLanguage);
              }
              if (prof.appearance) {
                const normalized = normalizeAppearanceSettings(prof.appearance);
                lastSyncedAppearanceJsonRef.current = JSON.stringify(normalized);
                setAppearance(normalized);
              }
              if (prof.onboardingCompleted) {
                markOnboardingTourCompleted(fbUser.uid);
              }
              if (typeof prof.customPublicUrl === 'string') {
                lastSyncedPublicUrlRef.current = prof.customPublicUrl;
                if (prof.customPublicUrl) {
                  saveCustomPublicAppUrl(prof.customPublicUrl, { silent: true });
                }
              }
              profileHydratedRef.current = true;
            }
          })
          .catch((err) => {
            console.warn('Profile bootstrap sync fallback:', err);
          })
          .finally(() => {
            if (authSyncSeqRef.current === syncSeq) {
              setSyncProgress((prev) => ({ ...prev, profile: true }));
            }
          });

        const settingsSyncTask = Promise.all([
          checkIsAdmin(fbUser),
          fbUser.email ? fetchOwnTeacherDirectoryEntry(fbUser.email) : Promise.resolve(null),
          fetchPlatformSettings(),
        ])
          .then(([adminFlag, dirEntry, settingsDoc]) => {
            if (authSyncSeqRef.current !== syncSeq) return;
            resolvedAdminFlag = adminFlag;
            setIsAdmin(adminFlag);
            setOwnDirectoryEntry(dirEntry);
            setPlatformSettings(settingsDoc);
          })
          .catch((err) => {
            console.warn('Platform settings bootstrap sync fallback:', err);
          })
          .finally(() => {
            if (authSyncSeqRef.current === syncSeq) {
              setSyncProgress((prev) => ({ ...prev, settings: true }));
            }
          });

        const projectsSyncTask = (async () => {
          try {
            const [paged, folders] = await Promise.all([
              syncTeacherProjectIndexPaged(fbUser.uid, PROJECTS_PAGE_SIZE, 'desc', { silent: true }),
              fetchTeacherFolders(fbUser.uid, false, resolvedPreferredLang).catch(() => []),
            ]);
            if (authSyncSeqRef.current !== syncSeq) return;
            projectsDirectionRef.current = paged.direction;
            projectsCursorRef.current = paged.lastDoc;
            extraPagesLoadedRef.current = false;
            setHasMoreProjects(paged.hasMore);
            setTotalCloudProjectsCount(
              paged.totalCount !== null ? paged.totalCount : paged.hasMore ? null : paged.items.length
            );
            setProjects((prev) => mergeIndexWithHydratedProjects(paged.items, prev));
            setLessonFolders(folders);
            setLoadingProjects(false);
          } catch {
            // Fall back cleanly to IndexedDB offline cache when offline or unverified
            const idbItems = await loadProjectsOfflineCacheAsync(fbUser.uid).catch(() => []);
            if (authSyncSeqRef.current !== syncSeq) return;
            if (idbItems.length > 0) {
              setProjects(idbItems);
            }
            setLoadingProjects(false);
          } finally {
            if (authSyncSeqRef.current === syncSeq) {
              setSyncProgress((prev) => ({ ...prev, projects: true }));
            }
          }
        })();

        // Wait for all three core sync tasks (profile, platform settings, projects)
        // with a safe 12s ceiling so slow mobile networks never trap the teacher.
        let bootstrapTimer: ReturnType<typeof setTimeout> | undefined;
        try {
          await Promise.race([
            Promise.all([profileSyncTask, settingsSyncTask, projectsSyncTask]),
            new Promise<'timeout'>((resolve) => {
              bootstrapTimer = setTimeout(() => resolve('timeout'), 12_000);
            }),
          ]);
        } finally {
          if (bootstrapTimer) clearTimeout(bootstrapTimer);
        }

        if (authSyncSeqRef.current !== syncSeq) return;

        // Route signed-in users cleanly from auth screens to Admin Panel or Teacher Dashboard
        const current = parseHashRoute();
        const intendedRole = roleIntentRef.current;
        if (current.route === 'login' || current.route === 'register' || current.route === 'reset') {
          if (intendedRole === 'admin' && resolvedAdminFlag) {
            window.location.hash = '#/admin';
            setTopRoute('app');
            setSection('admin');
            setRoleNotice('');
          } else {
            window.location.hash = '#/dashboard';
            setTopRoute('app');
            setSection('dashboard');
            if (intendedRole === 'admin' && !resolvedAdminFlag) {
              setRoleNotice('هذا الحساب مسجّل بصلاحية معلّم؛ تم توجيهك إلى مساحة عمل المعلّم.');
            } else {
              setRoleNotice('');
            }
          }
        }

        setAccessCheckReady(true);
        setWorkspaceSyncPhase('ready');
      } else {
        setProfile(null);
        setIsAdmin(false);
        setOwnDirectoryEntry(null);
        setAccessCheckReady(true);
        setWorkspaceSyncPhase('idle');
        setSyncProgress({ profile: false, settings: false, projects: false });
        setRoleNotice('');
        profileHydratedRef.current = false;
        lastSyncedAppearanceJsonRef.current = '';
        lastSyncedLangRef.current = null;
        lastSyncedPublicUrlRef.current = null;
        projectsCursorRef.current = null;
        extraPagesLoadedRef.current = false;
        setHasMoreProjects(false);
        setTotalCloudProjectsCount(null);
        setProjects((prev) => (prev.some((p) => p.isDemoSample) ? prev : []));
      }
    });
    return () => unsub();
  }, []);

  // Subscribe to the latest page of teacher's private Cloud Firestore projects ONLY after initial
  // login synchronization completes so the dashboard never flashes empty state or duplicates reads.
  useEffect(() => {
    if (!authReady || !userUid || workspaceSyncPhase !== 'ready') return;
    let cancelled = false;
    if (projectsReloadTick > 0) {
      setLoadingProjects(true);
    }

    fetchTeacherProjectsTotalCount(userUid)
      .then((count) => {
        if (!cancelled && count !== null) {
          setTotalCloudProjectsCount(count);
        }
      })
      .catch(() => {});

    const unsub = subscribeTeacherProjectIndex(
      userUid,
      (items, meta) => {
        projectsDirectionRef.current = meta.direction;
        const nowMs = Date.now();
        const incomingIdSet = new Set(items.map((p) => p.id));
        const protectedIds = new Set<string>();
        recentlyCreatedProjectIdsRef.current.forEach((createdAtMs, id) => {
          if (incomingIdSet.has(id) || nowMs - createdAtMs > 120_000) {
            recentlyCreatedProjectIdsRef.current.delete(id);
          } else {
            protectedIds.add(id);
          }
        });

        if (!extraPagesLoadedRef.current) {
          projectsCursorRef.current = meta.lastDoc;
          setHasMoreProjects(meta.hasMore);
          setProjects((prev) => {
            const merged = mergeIndexWithHydratedProjects(items, prev, protectedIds);
            saveProjectsOfflineCache(userUid, merged);
            return merged;
          });
          setTotalCloudProjectsCount((prev) =>
            prev === null
              ? meta.hasMore
                ? null
                : items.length + protectedIds.size
              : Math.max(prev, items.length + protectedIds.size)
          );
        } else {
          setProjects((prev) => {
            const hydratedIncoming = mergeIndexWithHydratedProjects(items, prev, protectedIds);
            const merged = mergeProjectPages(hydratedIncoming, prev);
            saveProjectsOfflineCache(userUid, merged);
            return merged;
          });
        }
        // Keep currently open full project synchronized without ever downgrading it to a lightweight stub
        setActiveProject((current) => {
          if (!current) return current;
          const match = items.find((p) => p.id === current.id);
          if (!match) {
            if (
              current.isDemoSample ||
              protectedIds.has(current.id) ||
              (current.ownerId && current.ownerId !== userUid)
            ) {
              return current;
            }
            if (!meta.hasMore && !extraPagesLoadedRef.current) {
              pushLiveAdminUpdateToast({
                title:
                  lang === 'ar'
                    ? 'تم تحديث القائمة تلقائيًا من إدارة المنصة'
                    : 'Lesson list synced automatically from Admin Panel',
                detail:
                  lang === 'ar'
                    ? `تمت إزالة الدرس «${current.title}» من السحابة.`
                    : `The lesson "${current.title}" was removed from the cloud.`,
              });
              return null;
            }
            return current;
          }
          const incomingRev = Number(match.revisionCount || 0);
          const currentRev = Number(current.revisionCount || 0);
          const incomingMs = extractFirestoreMillis(match.updatedAt);
          const currentMs = extractFirestoreMillis(current.updatedAt);
          const contentChangedExternally =
            incomingRev > currentRev || (incomingMs > 0 && incomingMs > currentMs + 2_000);
          const metaChanged =
            match.status !== current.status ||
            match.isShared !== current.isShared ||
            (match.shareToken || '') !== (current.shareToken || '') ||
            (match.folderId || '') !== (current.folderId || '');

          if (contentChangedExternally && match.isLightweightIndex) {
            // Re-fetch full project in background so open workspace receives cross-device/admin edits
            void fetchFullLessonProjectById(match.id, userUid, match)
              .then((freshFull) => {
                if (!freshFull) return;
                setProjects((prev) => prev.map((p) => (p.id === freshFull.id ? freshFull : p)));
                setActiveProject((openCurr) => (openCurr?.id === freshFull.id ? freshFull : openCurr));
              })
              .catch(() => {});
          }

          if (metaChanged) {
            return {
              ...current,
              status: match.status,
              isShared: match.isShared,
              shareToken: match.shareToken,
              folderId: match.folderId,
              scheduledSession: match.scheduledSession ?? current.scheduledSession,
            };
          }
          return current;
        });
        setLoadingProjects(false);
      },
      (err) => {
        setLoadingProjects(false);
        trackProjectLoadFailure('load-library', err, {
          onRetry: () => setProjectsReloadTick((v) => v + 1),
        });
      },
      PROJECTS_PAGE_SIZE
    );
    return () => {
      cancelled = true;
      unsub();
    };
  }, [authReady, userUid, workspaceSyncPhase, projectsReloadTick]);

  // Live subscription to lessons shared with this teacher for real-time collaborative editing
  useEffect(() => {
    if (!authReady || !userUid || workspaceSyncPhase !== 'ready') {
      setCollaboratedProjects([]);
      return;
    }
    const unsub = subscribeCollaboratedProjects(
      userUid,
      (items) => {
        setCollaboratedProjects(items);
      },
      () => {
        // Non-fatal if teacher has no collaborated projects or rules deny
      }
    );
    return unsub;
  }, [authReady, userUid, workspaceSyncPhase]);

  // If a guest arrives via a private ?collab=<token> link, direct them straight to sign-in
  useEffect(() => {
    if (!authReady || userUid || !pendingCollabToken) return;
    if (topRoute === 'home' || topRoute === 'app') {
      setTopRoute('login');
    }
  }, [authReady, userUid, pendingCollabToken, topRoute]);

  // Automatically redeem ?collab=<token> once authenticated and synced
  useEffect(() => {
    if (!authReady || !userUid || workspaceSyncPhase !== 'ready' || !pendingCollabToken) return;
    let active = true;
    const tokenToJoin = pendingCollabToken;
    const isArabic = lang === 'ar';

    setCollabJoinNotice({
      type: 'info',
      text: isArabic
        ? 'جارٍ الانضمام إلى جلسة العمل الجماعي وفتح الدرس المشترك...'
        : 'Joining real-time collaborative lesson...',
    });

    const displayName =
      ownDirectoryEntry?.fullName ||
      profile?.displayName ||
      user?.displayName ||
      user?.email?.split('@')[0] ||
      (isArabic ? 'زميل معلم' : 'Colleague Teacher');

    joinCollaborationByToken(tokenToJoin, userUid, displayName)
      .then((result) => {
        if (!active) return;
        try {
          sessionStorage.removeItem('smart_teacher_pending_collab_v1');
        } catch {
          // Ignore storage error
        }
        setPendingCollabToken(null);
        if (window.location.search.includes('collab=')) {
          window.history.replaceState({}, '', '/#/dashboard');
        }
        setTopRoute('app');
        setSection('dashboard');
        setWorkspaceTab('hub');
        setActiveProject(result.project);
        setCollabJoinNotice({
          type: 'success',
          text:
            result.status === 'owner'
              ? isArabic
                ? `تم فتح درسك «${result.project.title}» في وضع العمل الجماعي.`
                : `Opened your lesson "${result.project.title}" in collaborative mode.`
              : isArabic
              ? `تم الانضمام بنجاح إلى درس «${result.project.title}» للتعديل المشترك المباشر مع ${result.invite.ownerName}.`
              : `Joined "${result.project.title}" for live co-editing with ${result.invite.ownerName}.`,
        });
      })
      .catch((err) => {
        if (!active) return;
        try {
          sessionStorage.removeItem('smart_teacher_pending_collab_v1');
        } catch {
          // Ignore storage error
        }
        setPendingCollabToken(null);
        if (window.location.search.includes('collab=')) {
          window.history.replaceState({}, '', '/#/dashboard');
        }
        const rawMsg = err instanceof Error ? err.message : '';
        const friendly =
          rawMsg === 'INVITE_NOT_FOUND'
            ? isArabic
              ? 'رابط العمل الجماعي غير صالح أو تم تجديده بواسطة صاحب الدرس.'
              : 'This collaboration link is invalid or has been regenerated by the lesson owner.'
            : rawMsg === 'INVITE_INACTIVE'
            ? isArabic
              ? 'تم إيقاف العمل الجماعي لهذا الدرس حالياً من قِبل صاحبه.'
              : 'Real-time collaboration is currently paused by the lesson owner.'
            : isArabic
            ? 'تعذر الانضمام إلى جلسة العمل الجماعي؛ تأكد من توثيق بريدك الإلكتروني وصحة الرابط.'
            : 'Could not join collaborative session; ensure your email is verified and the link is active.';
        setCollabJoinNotice({ type: 'error', text: friendly });
      });

    return () => {
      active = false;
    };
  }, [authReady, userUid, workspaceSyncPhase, pendingCollabToken, lang, ownDirectoryEntry, profile, user]);

  // Automatic full-app live sync upon email sign-in (stable per UID to avoid listener churn):
  // 1) Profile, language, appearance theme/font, onboarding state & custom URL
  // 2) Colleague invitations & Ambassador badge progress
  useEffect(() => {
    if (!authReady || !userUid) return;

    const unsubProfile = subscribeTeacherProfile(userUid, (remoteProf) => {
      setProfile(remoteProf);
      if (remoteProf.preferredLanguage && remoteProf.preferredLanguage !== lastSyncedLangRef.current) {
        lastSyncedLangRef.current = remoteProf.preferredLanguage;
        setLang(remoteProf.preferredLanguage);
      }
      if (remoteProf.appearance) {
        const normalized = normalizeAppearanceSettings(remoteProf.appearance);
        const serialized = JSON.stringify(normalized);
        if (serialized !== lastSyncedAppearanceJsonRef.current) {
          lastSyncedAppearanceJsonRef.current = serialized;
          setAppearance(normalized);
        }
      }
      if (remoteProf.onboardingCompleted) {
        markOnboardingTourCompleted(userUid);
        setShowOnboardingTour(false);
      }
      if (typeof remoteProf.customPublicUrl === 'string' && remoteProf.customPublicUrl !== lastSyncedPublicUrlRef.current) {
        lastSyncedPublicUrlRef.current = remoteProf.customPublicUrl;
        if (remoteProf.customPublicUrl) {
          saveCustomPublicAppUrl(remoteProf.customPublicUrl, { silent: true });
        }
      }
      profileHydratedRef.current = true;
    });

    const unsubInvites = subscribeColleagueInvitations(userUid);
    captureIncomingReferralFromUrl();
    void claimPendingReferralRedemption(userUid, auth.currentUser?.displayName || undefined);

    return () => {
      unsubProfile();
      unsubInvites();
    };
  }, [authReady, userUid]);

  // Real-time zero-refresh sync for all Admin Platform updates:
  // 1) Global Platform Settings (announcements, platform name, sharing policy, access restriction, defaults)
  // 2) Teacher's own official Directory record (activation/suspension, plan tier, file number, full name)
  // 3) Co-Admin role grants & revocations
  useEffect(() => {
    if (!authReady || !userUid) return;

    let settingsHydrated = false;
    let prevSettingsSig = '';
    let prevNoticeText = '';

    const unsubSettings = subscribePlatformSettings((nextSettings, meta) => {
      setPlatformSettings(nextSettings);
      const nextSig = JSON.stringify({
        platformName: nextSettings.platformName,
        restrictLoginToRegisteredTeachers: nextSettings.restrictLoginToRegisteredTeachers,
        allowPublicSharing: nextSettings.allowPublicSharing,
        defaultDurationMinutes: nextSettings.defaultDurationMinutes,
        maxSlidesLimit: nextSettings.maxSlidesLimit,
        maintenanceNotice: (nextSettings.maintenanceNotice || '').trim(),
      });
      const nextNotice = (nextSettings.maintenanceNotice || '').trim();

      if (!settingsHydrated) {
        settingsHydrated = true;
        prevSettingsSig = nextSig;
        prevNoticeText = nextNotice;
        return;
      }

      if (nextSig === prevSettingsSig) return;
      const noticeChanged = nextNotice !== prevNoticeText;
      prevSettingsSig = nextSig;
      prevNoticeText = nextNotice;

      // Skip toast if the current user just saved policies themselves on the Admin tab
      const isSelfAdminEdit =
        meta.hasPendingWrites ||
        (nextSettings.updatedByUid === userUid && activeSectionRef.current === 'admin');
      if (isSelfAdminEdit) return;

      if (noticeChanged && nextNotice) {
        setAnnouncementHighlightPulse(true);
        window.setTimeout(() => setAnnouncementHighlightPulse(false), 3200);
        pushLiveAdminUpdateToast({
          title:
            lang === 'ar'
              ? 'تعميم إداري جديد — تم تطبيقه تلقائيًا'
              : 'New Platform Announcement — Applied Live',
          detail: nextNotice.slice(0, 140),
        });
      } else {
        pushLiveAdminUpdateToast({
          title:
            lang === 'ar'
              ? 'تم تحديث إعدادات المنصة تلقائيًا من لوحة المدير'
              : 'Platform settings updated live by Admin',
          detail:
            lang === 'ar'
              ? 'تم تطبيق آخر التحديثات فورًا دون الحاجة لإعادة تحميل الصفحة.'
              : 'Latest platform policies are active immediately without refreshing.',
        });
      }
    });

    let dirHydrated = false;
    let prevDirSig = '';
    let prevDirStatus: string | null = null;

    const unsubDirectory =
      userEmail && emailVerifiedFlag
        ? subscribeOwnTeacherDirectoryEntry(userEmail, (nextEntry) => {
          setOwnDirectoryEntry(nextEntry);
          const nextSig = nextEntry
            ? JSON.stringify({
                fullName: nextEntry.fullName,
                fileNumber: nextEntry.fileNumber,
                department: nextEntry.department || '',
                schoolName: nextEntry.schoolName || '',
                status: nextEntry.status,
                planTier: nextEntry.planTier,
              })
            : 'null';
          const nextStatus = nextEntry?.status || null;

          if (!dirHydrated) {
            dirHydrated = true;
            prevDirSig = nextSig;
            prevDirStatus = nextStatus;
            return;
          }

          if (nextSig === prevDirSig) return;
          const becameActive = prevDirStatus !== 'active' && nextStatus === 'active';
          prevDirSig = nextSig;
          prevDirStatus = nextStatus;

          if (activeSectionRef.current === 'admin') return;

          if (becameActive) {
            pushLiveAdminUpdateToast({
              title:
                lang === 'ar'
                  ? 'تم تفعيل حسابك تلقائيًا من إدارة المنصة'
                  : 'Your teacher account was activated live',
              detail:
                lang === 'ar'
                  ? 'تم فتح مساحة العمل تلقائيًا بأحدث الصلاحيات.'
                  : 'Your workspace is now active with updated permissions.',
            });
          } else if (nextEntry && nextEntry.status === 'active') {
            pushLiveAdminUpdateToast({
              title:
                lang === 'ar'
                  ? 'تم تحديث بيانات ملفك الوظيفي تلقائيًا'
                  : 'Your teacher profile was updated live by Admin',
              detail:
                lang === 'ar'
                  ? `تم تطبيق التعديل الأخير من لوحة المدير (ملف #${nextEntry.fileNumber}).`
                  : `Latest admin update applied automatically (File #${nextEntry.fileNumber}).`,
            });
          }
        })
      : () => {};

    let adminHydrated = false;
    let prevAdminFlag: boolean | null = null;

    const unsubAdmin = subscribeOwnAdminStatus(userUid, userEmail, emailVerifiedFlag, (nextIsAdmin) => {
      setIsAdmin(nextIsAdmin);
      if (!adminHydrated) {
        adminHydrated = true;
        prevAdminFlag = nextIsAdmin;
        return;
      }
      if (nextIsAdmin === prevAdminFlag) return;
      prevAdminFlag = nextIsAdmin;

      if (nextIsAdmin) {
        pushLiveAdminUpdateToast({
          title:
            lang === 'ar'
              ? 'تم منحك صلاحية مدير مساعد تلقائيًا'
              : 'Co-Admin access granted live',
          detail:
            lang === 'ar'
              ? 'أصبحت لوحة تحكم المدير متاحة لك الآن فورًا.'
              : 'The Platform Admin Dashboard is now available immediately.',
          actionLabel: lang === 'ar' ? 'فتح لوحة المدير' : 'Open Admin Panel',
          onAction: () => {
            setLiveAdminUpdateToast(null);
            navigateToHash('#/admin');
          },
        });
      } else if (activeSectionRef.current === 'admin') {
        navigateToHash('#/dashboard');
        pushLiveAdminUpdateToast({
          title:
            lang === 'ar'
              ? 'تم تحديث صلاحيات حسابك تلقائيًا'
              : 'Your account permissions were updated',
          detail:
            lang === 'ar'
              ? 'تم توجيهك تلقائيًا إلى لوحة المعلّم الرئيسية.'
              : 'Redirected automatically to the Teacher Dashboard.',
        });
      }
    });

    return () => {
      unsubSettings();
      unsubDirectory();
      unsubAdmin();
    };
  }, [authReady, userUid, userEmail, emailVerifiedFlag, lang]);

  // Load personal Islamic references & favorite bookmarks once verified (without recreating onSnapshot streams)
  useEffect(() => {
    if (!authReady || !userUid || !emailVerifiedFlag) return;
    void loadTeacherReferenceData(userUid);
  }, [authReady, userUid, emailVerifiedFlag]);

  // Automatically sync appearance theme/font changes to cloud (debounced >= 1.2s, with offline outbox fallback)
  useEffect(() => {
    if (!authReady || !user || !emailVerifiedFlag || !profileHydratedRef.current) return;
    const serialized = JSON.stringify(appearance);
    if (serialized === lastSyncedAppearanceJsonRef.current) return;
    reportCloudAutoSaveState({
      phase: typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'pending',
    });
    const timer = window.setTimeout(() => {
      lastSyncedAppearanceJsonRef.current = serialized;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        queueProfilePatchForSync(user.uid, { appearance });
        reportCloudAutoSaveState({ phase: 'offline' });
        return;
      }
      reportCloudAutoSaveState({ phase: 'saving' });
      void updateTeacherProfile(user.uid, { appearance })
        .then(() => {
          reportCloudAutoSaveState({ phase: 'synced', lastSyncedAt: Date.now() });
        })
        .catch(() => {
          queueProfilePatchForSync(user.uid, { appearance });
          reportCloudAutoSaveState({ phase: 'queued' });
        });
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [authReady, user, emailVerifiedFlag, appearance]);

  // Automatically sync interface language changes to cloud across devices
  useEffect(() => {
    if (!authReady || !user || !emailVerifiedFlag || !profileHydratedRef.current) return;
    if (lang === lastSyncedLangRef.current) return;
    const timer = window.setTimeout(() => {
      lastSyncedLangRef.current = lang;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        queueProfilePatchForSync(user.uid, { preferredLanguage: lang });
        return;
      }
      void updateTeacherProfile(user.uid, { preferredLanguage: lang }).catch(() => {
        queueProfilePatchForSync(user.uid, { preferredLanguage: lang });
      });
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [authReady, user, emailVerifiedFlag, lang]);

  // Automatically sync custom public sharing URL changes to cloud across devices
  useEffect(() => {
    if (!authReady || !user || !emailVerifiedFlag) return;
    const handlePublicUrlChange = (event: Event) => {
      const nextUrl = (event as CustomEvent<{ url?: string }>).detail?.url ?? '';
      if (nextUrl === lastSyncedPublicUrlRef.current) return;
      lastSyncedPublicUrlRef.current = nextUrl;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        queueProfilePatchForSync(user.uid, { customPublicUrl: nextUrl });
        return;
      }
      void updateTeacherProfile(user.uid, { customPublicUrl: nextUrl }).catch(() => {
        queueProfilePatchForSync(user.uid, { customPublicUrl: nextUrl });
      });
    };
    window.addEventListener(PUBLIC_URL_UPDATED_EVENT, handlePublicUrlChange);
    return () => window.removeEventListener(PUBLIC_URL_UPDATED_EVENT, handlePublicUrlChange);
  }, [authReady, user, emailVerifiedFlag]);

  // Automatic mobile cross-device & reconnect synchronization:
  // Flushes queued offline edits, refreshes profile/settings/projects/folders, and detects
  // email verification whenever the teacher unlocks their phone, returns from another app,
  // restores from mobile bfcache (pageshow), or regains mobile data/Wi-Fi (online).
  useEffect(() => {
    if (!authReady || !userUid) return;
    const uid = userUid;

    // Immediately flush any previously queued offline edits once authenticated & online
    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      void flushSyncOutbox(uid);
    }

    const triggerMobileAutoSync = async (forceRefresh: boolean) => {
      if (document.visibilityState === 'hidden') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      void flushSyncOutbox(uid);

      // Refresh email verification state if still pending
      if (!emailVerifiedFlag && auth.currentUser) {
        const nowVerify = Date.now();
        if (forceRefresh || nowVerify - lastVerifyPollAtRef.current >= 15_000) {
          lastVerifyPollAtRef.current = nowVerify;
          try {
            await auth.currentUser.reload();
            if (auth.currentUser.emailVerified) {
              await auth.currentUser.getIdToken(true);
              setEmailVerifiedFlag(true);
              setVerifyBannerNote('');
              const freshProfile = await ensureTeacherProfile(auth.currentUser).catch(() => null);
              if (freshProfile) setProfile(freshProfile);
              setProjectsReloadTick((v) => v + 1);
            }
          } catch {
            // Ignore transient offline reload checks
          }
        }
      }

      // Live onSnapshot listeners already synchronize projects, folders, settings, and directory.
      // Only run a lightweight reconnect sync when the device actually transitions back online
      // (throttled to at most once every 5 minutes) to preserve Firestore free-tier daily read quotas.
      if (!forceRefresh) {
        return;
      }
      const now = Date.now();
      if (now - lastMobileAutoSyncAtRef.current < 5 * 60 * 1000) {
        return;
      }
      lastMobileAutoSyncAtRef.current = now;

      try {
        const [settingsDoc, dirEntry] = await Promise.all([
          fetchPlatformSettings().catch(() => null),
          userEmail ? fetchOwnTeacherDirectoryEntry(userEmail).catch(() => null) : Promise.resolve(null),
        ]);
        if (settingsDoc) setPlatformSettings(settingsDoc);
        if (dirEntry !== undefined && userEmail) setOwnDirectoryEntry(dirEntry);
      } catch {
        // Silent background sync keeps mobile UX uninterrupted
      }
    };

    const onOnline = () => void triggerMobileAutoSync(true);
    const onWake = () => void triggerMobileAutoSync(false);
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        void triggerMobileAutoSync(true);
      }
    };

    const onSyncConflict = (event: Event) => {
      const detail = (event as CustomEvent<SyncConflictDetail>).detail;
      if (!detail || detail.uid !== uid) return;
      pushLiveAdminUpdateToast({
        title:
          lang === 'ar'
            ? 'تنبيه تعارض تعديل تعاوني'
            : 'Collaborative Revision Conflict',
        detail:
          lang === 'ar'
            ? `تم اكتشاف تعديل أحدث على درس «${detail.projectTitle}» (النسخة ${detail.cloudRevision}). تم إيقاف الكتابة التلقائية حفاظاً على التعديلات؛ يرجى إعادة فتح الدرس للمراجعة.`
            : `Newer collaborative revision detected on "${detail.projectTitle}" (rev ${detail.cloudRevision}). Automatic overwrite paused to protect changes.`,
      });
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('focus', onWake);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener(SYNC_CONFLICT_EVENT, onSyncConflict);
    document.addEventListener('visibilitychange', onWake);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('focus', onWake);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener(SYNC_CONFLICT_EVENT, onSyncConflict);
      document.removeEventListener('visibilitychange', onWake);
    };
  }, [authReady, userUid, userEmail, emailVerifiedFlag]);

  // Automatically launch the onboarding tour once upon first-time login onto the dashboard
  useEffect(() => {
    const isBlocked =
      Boolean(user) &&
      !isAdmin &&
      accessCheckReady &&
      (ownDirectoryEntry?.status === 'suspended' ||
        profile?.accountStatus === 'suspended' ||
        (platformSettings.restrictLoginToRegisteredTeachers && !ownDirectoryEntry));

    if (
      !authReady ||
      !accessCheckReady ||
      isBlocked ||
      !user ||
      topRoute !== 'app' ||
      section !== 'dashboard' ||
      activeProject
    ) {
      return;
    }

    if (profile?.onboardingCompleted || hasCompletedOnboardingTour(user.uid)) return;

    const timer = window.setTimeout(() => {
      setShowOnboardingTour(true);
    }, 450);

    return () => window.clearTimeout(timer);
  }, [
    authReady,
    accessCheckReady,
    user,
    isAdmin,
    ownDirectoryEntry,
    profile?.accountStatus,
    profile?.onboardingCompleted,
    platformSettings.restrictLoginToRegisteredTeachers,
    topRoute,
    section,
    activeProject,
  ]);

  // Real-time Cloud Firestore sync for authenticated teacher smart lesson folders (stable per UID)
  useEffect(() => {
    if (!authReady || !userUid) return;
    const unsub = subscribeTeacherFolders(
      userUid,
      (items) => setLessonFolders(items),
      () => {
        // Local cache fallback handled inside subscribeTeacherFolders
      }
    );
    return () => unsub();
  }, [authReady, userUid]);

  // Demo mode local folders (re-localized on language change without touching Firestore listeners)
  useEffect(() => {
    if (!authReady || userUid) return;
    let active = true;
    fetchTeacherFolders('demo', true, lang)
      .then((items) => {
        if (active) setLessonFolders(items);
      })
      .catch(() => {
        if (active) setLessonFolders([]);
      });
    return () => {
      active = false;
    };
  }, [authReady, userUid, lang]);

  // Real-time site online presence heartbeat so the platform admin can see currently online teachers by email
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || !user.email || !isOnline) return;
    const uid = user.uid;
    const email = user.email;
    const displayName =
      ownDirectoryEntry?.fullName ||
      profile?.displayName ||
      user.displayName ||
      email.split('@')[0] ||
      'معلم';
    const role: 'teacher' | 'admin' = isAdmin ? 'admin' : 'teacher';
    const schoolName = ownDirectoryEntry?.schoolName || profile?.schoolName || '';
    const currentSection = activeProject ? 'workspace' : section;
    const activeLessonTitle = activeProject?.title || '';

    const publishPresence = (status: 'online' | 'away') => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      void upsertSitePresence({
        uid,
        email,
        displayName,
        role,
        schoolName,
        currentSection,
        activeLessonTitle,
        status,
      });
    };

    const isHiddenNow = typeof document !== 'undefined' && document.hidden;
    publishPresence(isHiddenNow ? 'away' : 'online');

    // Only pulse heartbeat while the tab is actively visible — saves thousands of background Firestore writes
    const heartbeatId = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      publishPresence('online');
    }, PRESENCE_HEARTBEAT_MS);

    const onVisibilityChange = () => {
      publishPresence(document.hidden ? 'away' : 'online');
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(heartbeatId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [
    authReady,
    user,
    isOnline,
    isAdmin,
    ownDirectoryEntry?.fullName,
    ownDirectoryEntry?.schoolName,
    profile?.displayName,
    profile?.schoolName,
    section,
    activeProject?.id,
    activeProject?.title,
  ]);

  // Gentle backfill of up to 3 latest ready lessons into /recentLessons at most once every 24h per user
  // (persisted in localStorage so page reloads never burn repeated Firestore read/write units).
  const recentShowcaseBackfilledUidRef = useRef<string | null>(null);
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || !isOnline || projects.length === 0) return;
    if (recentShowcaseBackfilledUidRef.current === user.uid) return;
    recentShowcaseBackfilledUidRef.current = user.uid;

    const backfillKey = `smart_teacher_recent_backfill_v1_${user.uid}`;
    try {
      const lastMs = Number(window.localStorage.getItem(backfillKey) || '0');
      if (Number.isFinite(lastMs) && Date.now() - lastMs < 24 * 60 * 60 * 1000) {
        return;
      }
      window.localStorage.setItem(backfillKey, String(Date.now()));
    } catch {
      // Proceed once in memory if localStorage is unavailable
    }

    const authorName =
      ownDirectoryEntry?.fullName ||
      profile?.displayName ||
      user.displayName ||
      'معلم مشارك';
    const authorSchool = ownDirectoryEntry?.schoolName || profile?.schoolName || '';

    const eligible = projects
      .filter(
        (p) =>
          p.ownerId === user.uid &&
          !p.isDemoSample &&
          p.status !== 'archived' &&
          (p.lessonPlan || (p.presentation?.slides?.length || 0) > 0 || p.interactiveLesson)
      )
      .slice(0, 3);

    for (const proj of eligible) {
      void syncRecentCommunityLesson(proj, {
        displayName: authorName,
        schoolName: authorSchool,
      });
    }
  }, [
    authReady,
    user,
    isOnline,
    projects,
    ownDirectoryEntry?.fullName,
    ownDirectoryEntry?.schoolName,
    profile?.displayName,
    profile?.schoolName,
  ]);

  const availableGrades = useMemo(() => {
    const isArabic = lang === 'ar';
    const baseGrades =
      stageFilter === 'all'
        ? CURRICULUM_STAGES.flatMap((st) => (isArabic ? st.gradesAr : st.gradesEn))
        : getGradesForStage(stageFilter, isArabic);
    const set = new Set<string>(baseGrades);
    projects.forEach((p) => {
      if (
        p.grade?.trim() &&
        (stageFilter === 'all' || inferStageId(p.stage, p.grade) === stageFilter)
      ) {
        set.add(p.grade.trim());
      }
    });
    return Array.from(set);
  }, [projects, stageFilter, lang]);

  const stageCounts = useMemo(() => {
    const counts: Record<'all' | StageDefinition['id'], number> = {
      all: projects.length,
      primary: 0,
      middle: 0,
      high: 0,
      hawza: 0,
    };
    projects.forEach((p) => {
      const sid = inferStageId(p.stage, p.grade);
      if (sid !== 'other') counts[sid] += 1;
    });
    return counts;
  }, [projects]);

  const folderById = useMemo(() => {
    const map = new Map<string, LessonFolder>();
    lessonFolders.forEach((f) => map.set(f.id, f));
    return map;
  }, [lessonFolders]);

  const visibleProjects = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    return projects.filter((p) => {
      const matchesStatus = statusFilter === 'all' || p.status === statusFilter;
      const matchesStage = stageFilter === 'all' || inferStageId(p.stage, p.grade) === stageFilter;
      const matchesGrade = gradeFilter === 'all' || (p.grade || '').trim() === gradeFilter;
      const matchesSemester =
        semesterFilter === 'all' || normalizeSemesterKey(p.semester) === semesterFilter;

      let matchesFolder = true;
      if (folderFilter === SMART_FOLDER_UNFILED) {
        matchesFolder = !p.folderId || !folderById.has(p.folderId);
      } else if (folderFilter === SMART_FOLDER_INCOMPLETE) {
        matchesFolder = computeLessonCompletenessTasks(p, lang).completionPercent < 100;
      } else if (folderFilter === SMART_FOLDER_UPCOMING) {
        matchesFolder = Boolean(p.scheduledSession?.date);
      } else if (folderFilter !== SMART_FOLDER_ALL) {
        matchesFolder = p.folderId === folderFilter;
      }

      const matchesSearch = !q || getProjectSearchHaystack(p).includes(q);
      return (
        matchesStatus &&
        matchesStage &&
        matchesGrade &&
        matchesSemester &&
        matchesFolder &&
        matchesSearch
      );
    });
  }, [
    projects,
    folderById,
    folderFilter,
    deferredSearchQuery,
    statusFilter,
    stageFilter,
    gradeFilter,
    semesterFilter,
    lang,
  ]);

  const groupedByGrade = useMemo(() => {
    const map = new Map<string, LessonProject[]>();
    visibleProjects.forEach((p) => {
      const key = p.grade?.trim() || (lang === 'ar' ? 'دروس غير مصنّفة بصف' : 'Unassigned Grade');
      const list = map.get(key) || [];
      list.push(p);
      map.set(key, list);
    });
    return Array.from(map.entries());
  }, [visibleProjects, lang]);

  const slicedGroupedByGrade = useMemo(
    () => sliceGroupedProjectsByLimit(groupedByGrade, libraryRenderLimit),
    [groupedByGrade, libraryRenderLimit]
  );

  // Reset rendered DOM slice cleanly whenever search/filter/view changes to keep low-end phones snappy
  useEffect(() => {
    setLibraryRenderLimit(libraryBatchSize);
  }, [
    libraryBatchSize,
    deferredSearchQuery,
    statusFilter,
    stageFilter,
    gradeFilter,
    semesterFilter,
    folderFilter,
    groupByGrade,
  ]);

  // Smoothly reveal next already-loaded local batch on scroll (0 extra Firestore reads)
  const hasMoreLocalLessonsToReveal = visibleProjects.length > libraryRenderLimit;
  useEffect(() => {
    if (!hasMoreLocalLessonsToReveal) return;
    const node = libraryRevealSentinelRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          startLibraryTransition(() => {
            setLibraryRenderLimit((prev) => prev + libraryBatchSize);
          });
        }
      },
      { rootMargin: '280px 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMoreLocalLessonsToReveal, libraryBatchSize, groupByGrade, section]);

  const libraryRowHandlersRef = useRef<{
    prefetch: (p: LessonProject) => void;
    toggleSelect: (id: string) => void;
    openProject: (p: LessonProject, tab: WorkspaceTab) => void;
    generateSummary: (p: LessonProject) => void;
    openAudio: (p: LessonProject) => void;
    assignFolder: (p: LessonProject, folderId: string) => void;
    openQr: (p: LessonProject) => void;
    openShare: (p: LessonProject) => void;
    openAdapt: (p: LessonProject) => void;
    confirmDelete: (p: LessonProject) => void;
  } | null>(null);

  const stableLibraryPrefetch = useCallback((p: LessonProject) => {
    libraryRowHandlersRef.current?.prefetch(p);
  }, []);
  const stableLibraryToggleSelect = useCallback((id: string) => {
    libraryRowHandlersRef.current?.toggleSelect(id);
  }, []);
  const stableLibraryOpenProject = useCallback((p: LessonProject, tab: WorkspaceTab) => {
    libraryRowHandlersRef.current?.openProject(p, tab);
  }, []);
  const stableLibraryGenerateSummary = useCallback((p: LessonProject) => {
    libraryRowHandlersRef.current?.generateSummary(p);
  }, []);
  const stableLibraryOpenAudio = useCallback((p: LessonProject) => {
    libraryRowHandlersRef.current?.openAudio(p);
  }, []);
  const stableLibraryAssignFolder = useCallback((p: LessonProject, folderId: string) => {
    libraryRowHandlersRef.current?.assignFolder(p, folderId);
  }, []);
  const stableLibraryOpenQr = useCallback((p: LessonProject) => {
    libraryRowHandlersRef.current?.openQr(p);
  }, []);
  const stableLibraryOpenShare = useCallback((p: LessonProject) => {
    libraryRowHandlersRef.current?.openShare(p);
  }, []);
  const stableLibraryOpenAdapt = useCallback((p: LessonProject) => {
    libraryRowHandlersRef.current?.openAdapt(p);
  }, []);
  const stableLibraryConfirmDelete = useCallback((p: LessonProject) => {
    libraryRowHandlersRef.current?.confirmDelete(p);
  }, []);

  const selectedLibraryProjects = useMemo(
    () => visibleProjects.filter((p) => Boolean(selectedLibraryIds[p.id])),
    [visibleProjects, selectedLibraryIds]
  );

  // Shared public read-only route (?share=TOKEN)
  if (sharedToken) {
    return (
      <Suspense fallback={<LazyFallback isRtl={lang === 'ar'} />}>
        <SharedLessonView
          shareToken={sharedToken}
          onExit={() => {
            window.history.replaceState({}, '', '/');
            setSharedToken(null);
          }}
        />
      </Suspense>
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F7F9FC] dark:bg-slate-950 flex items-center justify-center px-4">
        <div className="flex flex-col items-center text-center space-y-4">
          <AppBrandLogo lang={lang} variant="splash" />
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">جارٍ تهيئة المنصة...</p>
        </div>
      </div>
    );
  }

  // Dedicated Home Page (#/)
  if (topRoute === 'home') {
    return (
      <>
        <OfflineBanner lang={lang} />
        <PWAUpdateBanner lang={lang} />
        <Suspense fallback={<LazyFallback isRtl={lang === 'ar'} />}>
          <HomePage
            lang={lang}
            isAuthenticated={Boolean(user)}
            onToggleLang={() => setLang((prev) => (prev === 'ar' ? 'en' : 'ar'))}
            onGoSignIn={() => navigateToHash('#/login')}
            onGoSignUp={() => navigateToHash('#/register')}
            onGoDashboard={() => navigateToHash('#/dashboard')}
            onGoTemplates={() => navigateToHash('#/templates')}
          />
        </Suspense>
      </>
    );
  }

  // Pre-dashboard synchronization gate: ensure profile, platform settings, and projects are
  // synchronized before initializing the dashboard after sign-in.
  if (user && (!accessCheckReady || workspaceSyncPhase === 'syncing')) {
    const syncIsRtl = lang === 'ar';
    const syncItems = [
      {
        key: 'profile',
        done: syncProgress.profile,
        label: syncIsRtl ? 'الملف الشخصي وتفضيلات المعلم' : 'Teacher profile & preferences',
      },
      {
        key: 'settings',
        done: syncProgress.settings,
        label: syncIsRtl ? 'إعدادات المنصة والصلاحيات' : 'Platform settings & permissions',
      },
      {
        key: 'projects',
        done: syncProgress.projects,
        label: syncIsRtl ? 'مكتبة الدروس والمجلدات' : 'Lessons library & folders',
      },
    ];
    return (
      <div className="min-h-screen bg-[#F7F9FC] dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-sm w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-7 text-center space-y-5 shadow-xs">
          <div className="w-12 h-12 rounded-xl bg-[#0B1F3A] text-[#D8BA75] flex items-center justify-center mx-auto">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-base font-extrabold text-[#0B1F3A] dark:text-white">
              {syncIsRtl ? 'جارٍ مزامنة مساحة عملك...' : 'Synchronizing your workspace...'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {syncIsRtl
                ? 'نُجهّز ملفك الشخصي ومشاريعك وإعدادات المنصة قبل فتح لوحة التحكم.'
                : 'Preparing your profile, projects, and platform settings before opening the dashboard.'}
            </p>
          </div>
          <div className="space-y-2 text-start pt-1">
            {syncItems.map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-3 px-3.5 py-2 rounded-lg bg-[#F7F9FC] dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 text-xs"
              >
                <span className="font-semibold text-slate-700 dark:text-slate-200">{item.label}</span>
                {item.done ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <Loader2 className="w-3.5 h-3.5 text-[#A58032] animate-spin shrink-0" />
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // Dedicated Sign In / Sign Up / Reset Password Portal (Default Entry Route #/, #/login, #/register, #/reset)
  if (topRoute === 'login' || topRoute === 'register' || topRoute === 'reset') {
    const authMode: AuthMode =
      topRoute === 'register' ? 'signup' : topRoute === 'reset' ? 'reset' : 'signin';
    return (
      <>
        <OfflineBanner lang={lang} />
        <PWAUpdateBanner lang={lang} />
        {pendingCollabToken && (
          <div
            dir={lang === 'ar' ? 'rtl' : 'ltr'}
            className="bg-emerald-900 text-white px-4 py-3 text-center text-xs font-bold flex items-center justify-center gap-2"
          >
            <Users className="w-4 h-4 text-emerald-300 shrink-0" />
            <span>
              {lang === 'ar'
                ? 'لديك دعوة للعمل الجماعي على درس مشترك — سجّل الدخول للانضمام فوراً والبدء بالتعديل المباشر.'
                : 'You have been invited to co-edit a lesson live — sign in to join immediately.'}
            </span>
          </div>
        )}
        <Suspense fallback={<LazyFallback isRtl={lang === 'ar'} />}>
          <AuthPortal
            lang={lang}
            initialMode={authMode}
            incomingInviteCode={incomingInviteCode}
            onModeChange={(next) => {
              navigateToHash(next === 'signup' ? '#/register' : next === 'reset' ? '#/reset' : '#/login');
            }}
            onRoleIntent={(r) => {
              roleIntentRef.current = r;
            }}
            onTeacherLoginMeta={(meta) => {
              pendingLoginMetaRef.current = meta;
            }}
            onViewOverview={() => navigateToHash('#/about')}
            onToggleLang={() => setLang((prev) => (prev === 'ar' ? 'en' : 'ar'))}
            onEnterDemo={() => navigateToHash('#/dashboard')}
          />
        </Suspense>
      </>
    );
  }

  const copy = t(lang);
  const isRtl = lang === 'ar';
  const isDemoSession = !user && demoMode;

  const effectiveFileNumber =
    ownDirectoryEntry?.fileNumber || profile?.fileNumber || pendingLoginMetaRef.current?.fileNumber || '';
  const effectiveProfile: TeacherProfile = profile
    ? {
        ...profile,
        displayName: ownDirectoryEntry?.fullName || profile.displayName,
        fileNumber: effectiveFileNumber || undefined,
        role: isAdmin ? 'admin' : profile.role,
        planTier: ownDirectoryEntry?.planTier || profile.planTier,
        accountStatus: ownDirectoryEntry?.status || profile.accountStatus || 'active',
      }
    : {
        uid: user?.uid || 'demo',
        displayName: ownDirectoryEntry?.fullName || user?.displayName || (isRtl ? 'معلم (وضع العرض)' : 'Teacher (Demo)'),
        email: user?.email || 'demo@smartteacher.ai',
        fileNumber: effectiveFileNumber || undefined,
        preferredLanguage: lang,
        defaultDuration: platformSettings.defaultDurationMinutes || 35,
        role: isAdmin ? 'admin' : 'teacher',
        accountStatus: ownDirectoryEntry?.status || 'active',
        planTier: ownDirectoryEntry?.planTier || 'starter',
        aiGenerationsCount: 0,
      };

  // Enforce Admin Access Policy (Suspended or Restricted-to-Directory Teachers)
  const isAccountSuspended =
    Boolean(user) &&
    !isAdmin &&
    accessCheckReady &&
    (ownDirectoryEntry?.status === 'suspended' || profile?.accountStatus === 'suspended');

  const isRestrictedUnregistered =
    Boolean(user) &&
    !isAdmin &&
    accessCheckReady &&
    platformSettings.restrictLoginToRegisteredTeachers &&
    !ownDirectoryEntry;

  if (isAccountSuspended || isRestrictedUnregistered) {
    return (
      <div className="min-h-screen bg-[#F7F9FC] flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-5">
          <div className="w-12 h-12 rounded-xl bg-[#0B1F3A] text-[#D8BA75] flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-extrabold text-[#0B1F3A]">
              {isAccountSuspended
                ? isRtl
                  ? 'تم إيقاف هذا الحساب مؤقتًا'
                  : 'Account Temporarily Suspended'
                : isRtl
                ? 'حسابك بانتظار الاعتماد في دليل المعلمين'
                : 'Account Pending Admin Directory Registration'}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {isAccountSuspended
                ? isRtl
                  ? 'تم إيقاف صلاحية الدخول لهذا الحساب من قِبل مدير المنصة. يرجى التواصل مع الإدارة لإعادة التفعيل.'
                  : 'Access for this account has been suspended by the platform administrator.'
                : isRtl
                ? 'الدخول مقيّد حاليًا للمعلمين المسجلين في دليل الإدارة فقط. يرجى تزويد مدير المنصة ببريدك الإلكتروني لإصدار رقم ملفك وتفعيل حسابك.'
                : 'Workspace access is currently restricted to directory-registered teachers. Please share your email with the administrator to assign your teacher file number.'}
            </p>
            <p className="text-xs font-mono-num text-[#0B1F3A] bg-[#F7F9FC] border border-slate-200 rounded-lg py-2 px-3 inline-block">
              {user?.email}
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={async () => {
                await signOut(auth);
                navigateToHash('#/');
              }}
              className="px-5 py-2.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132C4E]"
            >
              {copy.auth.signOut}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const allQuestionsCount = projects.reduce(
    (sum, p) =>
      sum +
      (p.questionBank?.length ??
        (p.isLightweightIndex ? p.indexSummary?.questionsCount || 0 : 0)),
    0
  );
  const totalSlidesCount = projects.reduce(
    (sum, p) =>
      sum +
      (p.presentation?.slides?.length ??
        (p.isLightweightIndex ? p.indexSummary?.slidesCount || 0 : 0)),
    0
  );
  const completedPresentationsCount = projects.filter(
    (p) =>
      (p.presentation?.slides?.length ??
        (p.isLightweightIndex ? p.indexSummary?.slidesCount || 0 : 0)) > 0
  ).length;

  const focusedHomeProject =
    projects.find((p) => p.id === focusedHomeProjectId) || projects[0] || null;
  const focusedHomeReadiness = focusedHomeProject
    ? computeProjectModuleReadiness(focusedHomeProject, lang)
    : null;

  /**
   * Hydrates a lightweight index entry into a full LessonProject on demand (with 0-read IndexedDB hit
   * when previously opened), coalescing concurrent calls for the same project ID.
   */
  const ensureFullProjectLoaded = async (proj: LessonProject): Promise<LessonProject> => {
    if (!proj.isLightweightIndex || isDemoSession || proj.isDemoSample || !user) {
      return proj;
    }
    const existingInState = projects.find((p) => p.id === proj.id);
    if (existingInState && !existingInState.isLightweightIndex) {
      return existingInState;
    }
    const inFlight = hydratingInFlightRef.current.get(proj.id);
    if (inFlight) return inFlight;

    const promise = (async () => {
      setHydratingProjectId(proj.id);
      setHydratingProjectTitle(proj.title);
      try {
        const full = await fetchFullLessonProjectById(proj.id, user.uid, proj);
        if (full) {
          setProjects((prev) => prev.map((p) => (p.id === full.id ? full : p)));
          return full;
        }
        return proj;
      } finally {
        hydratingInFlightRef.current.delete(proj.id);
        setHydratingProjectId((curr) => (curr === proj.id ? null : curr));
      }
    })();

    hydratingInFlightRef.current.set(proj.id, promise);
    return promise;
  };

  /**
   * Hydrates a batch of lightweight index entries with bounded concurrency (4 at a time),
   * reusing 0-read IndexedDB cache whenever previously opened.
   */
  const hydrateProjectsBatch = async (targets: LessonProject[]): Promise<LessonProject[]> => {
    const results: LessonProject[] = [];
    const chunkSize = 4;
    for (let i = 0; i < targets.length; i += chunkSize) {
      const slice = targets.slice(i, i + chunkSize);
      const settled = await Promise.all(
        slice.map((proj) => ensureFullProjectLoaded(proj).catch(() => proj))
      );
      results.push(...settled);
    }
    return results;
  };

  const prefetchProjectForWorkspace = (proj?: LessonProject | null) => {
    if (isDataSaverOrSlowConnection()) return;
    void preloadProjectWorkspace();
    if (!proj || !proj.isLightweightIndex || isDemoSession || proj.isDemoSample || !user) {
      return;
    }
    if (hydratingInFlightRef.current.has(proj.id)) return;
    void ensureFullProjectLoaded(proj).catch(() => {});
  };

  const openProject = (
    proj: LessonProject,
    tab: WorkspaceTab = 'hub',
    fallbackFullProject?: LessonProject | null
  ) => {
    void preloadProjectWorkspace();
    const openToken = workspaceOpenGuardRef.current.begin(proj.id);
    const { instantProject, needsBackgroundHydration } = resolveInstantWorkspaceProject(
      proj,
      projects,
      fallbackFullProject
    );

    // Synchronously transition active project, focused state, and target tab in one render frame (0ms lag)
    setFocusedHomeProjectId(instantProject.id);
    setWorkspaceTab(tab);
    setMobileMenuOpen(false);
    setQuickSearchOpen(false);
    setActiveProject(instantProject);

    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }

    if (!needsBackgroundHydration || isDemoSession || proj.isDemoSample || !user) {
      return;
    }

    void ensureFullProjectLoaded(proj)
      .then((fullProj) => {
        if (!workspaceOpenGuardRef.current.isCurrent(openToken, proj.id)) return;
        const resolved =
          fullProj.isLightweightIndex && fallbackFullProject && !fallbackFullProject.isLightweightIndex
            ? fallbackFullProject
            : fullProj;
        setActiveProject(resolved);
      })
      .catch(() => {
        // Keep the immediately opened project intact if cloud hydration transiently fails
      });
  };

  const openShareModalForProject = (proj: LessonProject) => {
    void ensureFullProjectLoaded(proj)
      .then((fullProj) => setShareModalProjectId(fullProj.id))
      .catch(() => {});
  };

  const openQrModalForProject = (proj: LessonProject) => {
    void ensureFullProjectLoaded(proj)
      .then((fullProj) => setQrExportProjectId(fullProj.id))
      .catch(() => {});
  };

  const openAudioBriefingForProject = (proj: LessonProject) => {
    void ensureFullProjectLoaded(proj)
      .then((fullProj) => setAudioBriefingProjectId(fullProj.id))
      .catch(() => {});
  };

  const openAdaptModalForProject = (proj: LessonProject) => {
    void ensureFullProjectLoaded(proj)
      .then((fullProj) => setAdaptSourceProject(fullProj))
      .catch(() => {});
  };

  const generateHomeModuleOnce = async (
    proj: LessonProject,
    moduleId: LessonModuleId
  ): Promise<LessonProject> => {
    const lessonLang = proj.language || lang;
    const summary =
      proj.analysis?.summary ||
      proj.lessonPlan?.warmUp?.hook ||
      proj.title;
    const objectives = (proj.lessonPlan?.objectives || [])
      .map((o) => o.text)
      .filter(Boolean);
    const keyConcepts = (proj.analysis?.concepts || [])
      .map((c) => c.term)
      .filter(Boolean);

    if (moduleId === 'presentation') {
      const form = {
        title: proj.title,
        subject: proj.subject || (lessonLang === 'ar' ? 'التربية الإسلامية' : 'Islamic Studies'),
        stage: proj.stage || '',
        grade: proj.grade || '',
        semester: proj.semester || '',
        durationMinutes: proj.durationMinutes || 35,
        studentLevel: proj.studentLevel || 'medium',
        language: lessonLang,
        lessonType: proj.lessonType || 'conceptual',
        requestedSlides: Math.max(8, proj.presentation?.slides?.length || 10),
        interactivityLevel: 'medium',
        teachingStyle: 'interactive',
      };
      const fallbackAnalysis = proj.analysis || {
        suggestedTitle: proj.title,
        suggestedSubject: form.subject,
        suggestedStage: form.stage,
        suggestedGrade: form.grade,
        suggestedLessonType: form.lessonType,
        isReligiousSubject: true,
        summary,
        pageCountEstimate: 1,
        unreadablePages: [],
        unreadablePagesReport: '',
        mainIdeas: [],
        concepts: [],
        examples: [],
        sourceQuestions: [],
        quotes: [],
        suggestedObjectives: objectives,
        sourceVerificationNote: '',
      };
      const res = await apiGeneratePresentation(form, fallbackAnalysis);
      return { ...proj, presentation: res.presentation };
    }

    if (moduleId === 'competition') {
      const res = await apiGenerateCompetition({
        title: proj.title,
        subject: proj.subject || '',
        stage: proj.stage,
        grade: proj.grade,
        language: lessonLang,
        studentLevel: proj.studentLevel,
        format: 'quiz_arena',
        playMode: 'teams',
        questionCount: 8,
        selectedTypes: ['single_choice', 'true_false_justify', 'case_scenario'],
        assessmentFocus: 'balanced',
        defaultTimePerQuestion: 25,
        enableSpeedBonus: true,
        enableLifelines: true,
        teamNames: lessonLang === 'ar' ? ['فريق النور', 'فريق المعرفة'] : ['Team Alpha', 'Team Beta'],
        lessonSummary: summary,
        objectives,
        keyConcepts,
      });
      return { ...proj, electronicCompetition: res.competition };
    }

    if (moduleId === 'game') {
      const res = await apiGenerateEducationalGame({
        title: proj.title,
        subject: proj.subject || '',
        stage: proj.stage,
        grade: proj.grade,
        language: lessonLang,
        ageGroup: 'upper_primary',
        difficulty: 'medium',
        gameType: 'mini_millionaire',
        itemCount: 8,
        enableTimer: true,
        timePerTurnSeconds: 25,
        enableLives: true,
        enableHints: true,
        lessonSummary: summary,
        objectives,
        keyConcepts,
      });
      return {
        ...proj,
        educationalGame: res.game,
      };
    }

    if (moduleId === 'reel') {
      const lessonStages = (proj.lessonPlan?.timeline || []).slice(0, 5).map((st) => ({
        title: st.phase,
        summary: st.teacherRole || st.studentRole || st.phase,
      }));
      const res = await apiGenerateEducationalReel({
        title: proj.title,
        subject: proj.subject || '',
        stage: proj.stage,
        grade: proj.grade,
        language: lessonLang,
        tone: 'storytelling',
        visualTheme: 'royal_navy',
        voiceName: 'Kore',
        sceneCount: 5,
        lessonSummary: summary,
        objectives,
        keyConcepts,
        lessonStages,
      });
      return { ...proj, educationalReel: res.reel };
    }

    return proj;
  };

  const persistHomeGeneratedProject = async (updated: LessonProject) => {
    setProjects((prev) => {
      const next = prev.map((p) => (p.id === updated.id ? updated : p));
      if (user) saveProjectsOfflineCache(user.uid, next);
      return next;
    });
    if (!isDemoSession && !updated.isDemoSample && user && updated.ownerId && updated.ownerId !== 'demo') {
      if (isOnline) {
        try {
          await updateProjectInCloud(updated);
        } catch {
          queueProjectUpdateForSync(updated.ownerId, updated);
        }
      } else {
        queueProjectUpdateForSync(updated.ownerId, updated);
      }
    }
  };

  const getModuleActionLabel = (modId: LessonModuleId): string => {
    const arMap: Record<LessonModuleId, string> = {
      plan: 'خطة التحضير المعتمدة',
      interactive: 'الدرس التفاعلي',
      presentation: 'عرض PowerPoint التقديمي',
      mindmap: 'الخريطة الذهنية والبطاقات',
      'classroom-coach': 'حماس الطلاب ومحاكاة الفصل',
      competition: 'المسابقة الإلكترونية',
      game: 'الألعاب التعليمية التفاعلية',
      reel: 'فيديو الريلز التربوي',
      questions: 'بنك الأسئلة',
      audit: 'تدقيق الجودة',
      history: 'المشاركة وسجل النشاط',
    };
    const enMap: Record<LessonModuleId, string> = {
      plan: 'Official Lesson Plan',
      interactive: 'Interactive Lesson',
      presentation: 'PowerPoint Presentation',
      mindmap: 'Mind Map & Flashcards',
      'classroom-coach': 'Enthusiasm & Classroom Roleplay',
      competition: 'Electronic Competition',
      game: 'Educational Game',
      reel: 'Educational Reel',
      questions: 'Question Bank',
      audit: 'Quality Audit',
      history: 'Sharing & Activity Log',
    };
    return isRtl ? arMap[modId] : enMap[modId];
  };

  const handleGenerateModuleFromHome = async (
    proj: LessonProject,
    moduleId: LessonModuleId
  ) => {
    if (homeGenerating) return;
    if (isDemoSession || !isOnline) {
      openProject(proj, moduleId);
      return;
    }
    setHomeGenerating(true);
    setHomeGeneratingModuleId(moduleId);
    setHomeGeneratingLabel(
      isRtl
        ? `يتم الآن توليد ${getModuleActionLabel(moduleId)} بالذكاء الاصطناعي...`
        : `Generating ${getModuleActionLabel(moduleId)} with AI...`
    );
    try {
      const fullProj = await ensureFullProjectLoaded(proj);
      const updated = await generateHomeModuleOnce(fullProj, moduleId);
      recordLessonActivityFromDiff(
        fullProj,
        updated,
        `توليد ${getModuleActionLabel(moduleId)} بالذكاء الاصطناعي`,
        'ai'
      );
      await persistHomeGeneratedProject(updated);
    } catch {
      // Failure is tracked and surfaced via GlobalErrorFeedbackBanner
    } finally {
      setHomeGenerating(false);
      setHomeGeneratingModuleId(null);
      setHomeGeneratingLabel('');
    }
  };

  const handleGenerateAllMissingFromHome = async (
    proj: LessonProject,
    missingModuleIds: LessonModuleId[]
  ) => {
    if (homeGenerating || missingModuleIds.length === 0) return;
    if (isDemoSession || !isOnline) {
      openProject(proj, missingModuleIds[0]);
      return;
    }
    setHomeGenerating(true);
    try {
      let workingProject = await ensureFullProjectLoaded(proj);
      for (let i = 0; i < missingModuleIds.length; i += 1) {
        const modId = missingModuleIds[i];
        setHomeGeneratingModuleId(modId);
        setHomeGeneratingLabel(
          isRtl
            ? `جارٍ توليد ${getModuleActionLabel(modId)} (${i + 1} من ${missingModuleIds.length})...`
            : `Generating ${getModuleActionLabel(modId)} (${i + 1} of ${missingModuleIds.length})...`
        );
        try {
          const prevWorking = workingProject;
          workingProject = await generateHomeModuleOnce(workingProject, modId);
          recordLessonActivityFromDiff(
            prevWorking,
            workingProject,
            `توليد ${getModuleActionLabel(modId)} بالذكاء الاصطناعي`,
            'ai'
          );
          await persistHomeGeneratedProject(workingProject);
        } catch {
          // Continue remaining modules or let GlobalErrorFeedbackBanner display the failure
          break;
        }
      }
    } finally {
      setHomeGenerating(false);
      setHomeGeneratingModuleId(null);
      setHomeGeneratingLabel('');
    }
  };

  const handleHomeFileSelect = async (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0) return;
    const rawFiles = Array.isArray(fileList) ? fileList : Array.from(fileList);
    // Materialize mobile content:// handles into RAM immediately before navigating to the wizard
    const picked = await Promise.all(
      rawFiles
        .slice(0, 10)
        .map(async (f) => {
          try {
            const buf = await f.arrayBuffer();
            if (buf.byteLength === 0) return f;
            return new File([buf], f.name || `lesson_${Date.now()}.jpg`, {
              type: f.type || 'application/octet-stream',
              lastModified: f.lastModified || Date.now(),
            });
          } catch {
            return f;
          }
        })
    );
    setPendingUploadFiles(picked);
    if (heroQuickNotes.trim()) {
      setPendingInitialNotes(heroQuickNotes.trim());
    }
    setWizardInitialMode('quick');
    navigateToHash(sectionToHash('new'));
  };

  const handleDeleteProject = async (proj: LessonProject) => {
    if (isDemoSession || proj.isDemoSample) return;
    setConfirmDeleteId(null);
    await deleteProjectFromCloud(proj);
    setProjects((prev) => {
      const next = prev.filter((p) => p.id !== proj.id);
      if (user) saveProjectsOfflineCache(user.uid, next);
      return next;
    });
    setTotalCloudProjectsCount((prev) => (prev !== null ? Math.max(0, prev - 1) : prev));
    if (activeProject?.id === proj.id) setActiveProject(null);
  };

  const handleLoadMoreProjects = async () => {
    if (!user || isDemoSession || loadingMoreProjects || !hasMoreProjects || !projectsCursorRef.current) {
      return;
    }
    setLoadingMoreProjects(true);
    try {
      const page = await fetchMoreTeacherProjectIndex(
        user.uid,
        projectsCursorRef.current,
        PROJECTS_PAGE_SIZE,
        projectsDirectionRef.current
      );
      projectsDirectionRef.current = page.direction;
      extraPagesLoadedRef.current = true;
      projectsCursorRef.current = page.lastDoc;
      setHasMoreProjects(page.hasMore);
      setProjects((prev) => {
        const hydratedPage = mergeIndexWithHydratedProjects(page.items, prev);
        const merged = mergeProjectPages(hydratedPage, prev);
        saveProjectsOfflineCache(user.uid, merged);
        if (totalCloudProjectsCount !== null && merged.length >= totalCloudProjectsCount) {
          setHasMoreProjects(false);
        }
        return merged;
      });
    } catch {
      // Failure is logged and surfaced to the teacher via errorService
    } finally {
      setLoadingMoreProjects(false);
    }
  };

  const effectiveProjectsCount =
    totalCloudProjectsCount !== null
      ? Math.max(totalCloudProjectsCount, projects.length)
      : projects.length;

  const handleCreateFolder = async (input: {
    name: string;
    color: LessonFolderColor;
    description?: string;
  }) => {
    setFolderBusy(true);
    try {
      const created = await createTeacherFolder(effectiveProfile.uid, input, isDemoSession);
      setLessonFolders((prev) => [created, ...prev.filter((f) => f.id !== created.id)]);
      setFolderFilter(created.id);
      setFolderNotice(
        isRtl ? `تم إنشاء المجلد «${created.name}» بنجاح.` : `Folder “${created.name}” created.`
      );
    } finally {
      setFolderBusy(false);
    }
  };

  const handleUpdateFolder = async (
    folderId: string,
    patch: { name: string; color: LessonFolderColor; description?: string }
  ) => {
    setFolderBusy(true);
    try {
      await updateTeacherFolder(effectiveProfile.uid, folderId, patch, isDemoSession);
      setLessonFolders((prev) =>
        prev.map((f) =>
          f.id === folderId
            ? { ...f, name: patch.name.trim(), color: patch.color, description: patch.description?.trim() }
            : f
        )
      );
      setFolderNotice(isRtl ? 'تم تحديث بيانات المجلد.' : 'Folder updated.');
    } finally {
      setFolderBusy(false);
    }
  };

  const handleDeleteFolder = async (folderId: string) => {
    setFolderBusy(true);
    try {
      await deleteTeacherFolder(effectiveProfile.uid, folderId, isDemoSession);
      setLessonFolders((prev) => prev.filter((f) => f.id !== folderId));
      const affected = projects.filter((p) => p.folderId === folderId);
      setProjects((prev) =>
        prev.map((p) => (p.folderId === folderId ? { ...p, folderId: '' } : p))
      );
      if (folderFilter === folderId) setFolderFilter(SMART_FOLDER_ALL);
      if (!isDemoSession && user && affected.length > 0) {
        await Promise.all(
          affected
            .filter((p) => !p.isDemoSample)
            .map((p) => updateProjectFolderInCloud(p.id, '').catch(() => {}))
        );
      }
      setFolderNotice(
        isRtl
          ? 'تم حذف المجلد وبقيت الدروس محفوظة في قائمتك.'
          : 'Folder deleted. Your lessons remain safely in your library.'
      );
    } finally {
      setFolderBusy(false);
    }
  };

  const handleAssignProjectFolder = async (proj: LessonProject, nextFolderId: string) => {
    setProjects((prev) =>
      prev.map((p) => (p.id === proj.id ? { ...p, folderId: nextFolderId } : p))
    );
    if (activeProject?.id === proj.id) {
      setActiveProject((prev) => (prev ? { ...prev, folderId: nextFolderId } : prev));
    }
    if (!isDemoSession && user && !proj.isDemoSample) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        queueProjectFolderForSync(user.uid, proj.id, nextFolderId);
        return;
      }
      try {
        await updateProjectFolderInCloud(proj.id, nextFolderId, user.uid);
      } catch {
        queueProjectFolderForSync(user.uid, proj.id, nextFolderId);
      }
    }
  };

  const toggleLibraryProjectSelection = (projectId: string) => {
    setSelectedLibraryIds((prev) => {
      const next = { ...prev };
      if (next[projectId]) {
        delete next[projectId];
      } else {
        next[projectId] = true;
      }
      return next;
    });
  };

  const handleSelectAllVisibleLibrary = () => {
    const next: Record<string, boolean> = {};
    visibleProjects.forEach((p) => {
      next[p.id] = true;
    });
    setSelectedLibraryIds(next);
  };

  const handleClearLibrarySelection = () => {
    setSelectedLibraryIds({});
    setBulkStatusMessage(null);
  };

  const handleExitBulkMode = () => {
    setBulkSelectMode(false);
    setSelectedLibraryIds({});
    setBulkStatusMessage(null);
  };

  const handleExportCurrentLessonsExcel = async (
    targetList?: LessonProject[],
    explicitFilterLabel?: string
  ) => {
    const listToExport = targetList ?? visibleProjects;
    if (listToExport.length === 0 || exportingExcel) return;
    setExportingExcel(true);
    try {
      let filterLabel = explicitFilterLabel;
      if (!filterLabel && !targetList) {
        const parts: string[] = [];
        if (stageFilter !== 'all') {
          const st = CURRICULUM_STAGES.find((s) => s.id === stageFilter);
          if (st) parts.push(isRtl ? st.labelAr : st.labelEn);
        }
        if (gradeFilter !== 'all') parts.push(gradeFilter);
        if (semesterFilter !== 'all') {
          const sem = SEMESTERS_LIST.find((s) => s.id === semesterFilter);
          if (sem) parts.push(isRtl ? sem.labelAr : sem.labelEn);
        }
        if (statusFilter !== 'all') parts.push(statusFilter);
        if (folderFilter !== SMART_FOLDER_ALL) {
          const folder = lessonFolders.find((f) => f.id === folderFilter);
          if (folder?.name) parts.push(folder.name);
        }
        if (searchQuery.trim()) parts.push(`"${searchQuery.trim()}"`);
        if (parts.length > 0) {
          filterLabel = isRtl
            ? `تصفية نشطة: ${parts.join(' • ')}`
            : `Active filters: ${parts.join(' • ')}`;
        }
      }

      const { exportLessonsListToExcel } = await import('./services/lessonsExcelExporter');
      const result = await exportLessonsListToExcel({
        projects: listToExport,
        teacher: effectiveProfile,
        lang,
        filterLabel,
      });

      pushExportConfirmToast(
        isRtl ? 'تم تصدير جدول Excel المنسّق بنجاح' : 'Formatted Excel Export Complete',
        isRtl
          ? `تم تنزيل ${result.fileName} (${result.rowCount} درس عبر ${result.gradeGroupsCount} صف/مجموعة مع تفاصيل المعلم).`
          : `Downloaded ${result.fileName} (${result.rowCount} lessons across ${result.gradeGroupsCount} grade group(s) with teacher details).`
      );
    } catch (err) {
      console.error('Excel export failed:', err);
      pushExportConfirmToast(
        isRtl ? 'تعذّر تصدير ملف Excel' : 'Excel Export Failed',
        isRtl
          ? 'حدث خطأ أثناء إنشاء جدول البيانات. يُرجى المحاولة مجددًا.'
          : 'An error occurred while generating the spreadsheet. Please try again.'
      );
    } finally {
      setExportingExcel(false);
    }
  };

  const handleExportActivityReportPdf = async (
    periodOverride?: 'all' | '30d' | '7d'
  ) => {
    const selectedPeriod = periodOverride ?? activityReportPeriod;
    const allDashboardProjects = [
      ...projects,
      ...collaboratedProjects.filter((cp) => !projects.some((p) => p.id === cp.id)),
    ];
    if (allDashboardProjects.length === 0 || exportingActivityPdf) return;
    setExportingActivityPdf(true);
    try {
      const mod = await import('./services/activityReportPdfExporter');
      try {
        const result = await mod.downloadActivityReportPdf({
          projects: allDashboardProjects,
          teacher: effectiveProfile,
          lang,
          period: selectedPeriod,
        });
        pushExportConfirmToast(
          isRtl ? 'تم تصدير تقرير الأنشطة (PDF) بنجاح' : 'Activity Report PDF Exported',
          isRtl
            ? `تم تنزيل ${result.fileName} (${result.lessonsCount} درس · ${result.eventsCount} حدث نشاط · ${result.pageCount} صفحة).`
            : `Downloaded ${result.fileName} (${result.lessonsCount} lessons · ${result.eventsCount} activity events · ${result.pageCount} page(s)).`
        );
      } catch (renderErr) {
        console.warn('Direct PDF canvas render fallback to print dialog:', renderErr);
        mod.printActivityReportPdf({
          projects: allDashboardProjects,
          teacher: effectiveProfile,
          lang,
          period: selectedPeriod,
        });
        pushExportConfirmToast(
          isRtl ? 'تم فتح نافذة حفظ تقرير الأنشطة (PDF)' : 'Activity Report Print-to-PDF Ready',
          isRtl
            ? 'اختر «حفظ بتنسيق PDF» من نافذة الطباعة لحفظ التقرير المنسّق.'
            : 'Choose "Save as PDF" in the print dialog to save the formatted report.'
        );
      }
    } catch (err) {
      console.error('Activity report PDF export failed:', err);
      pushExportConfirmToast(
        isRtl ? 'تعذّر تصدير تقرير الأنشطة (PDF)' : 'Activity Report PDF Export Failed',
        isRtl
          ? 'حدث خطأ أثناء تجهيز ملف PDF. يُرجى المحاولة مجددًا.'
          : 'An error occurred while preparing the PDF report. Please try again.'
      );
    } finally {
      setExportingActivityPdf(false);
    }
  };

  const handleBulkMoveToFolder = async (targetFolderId: string) => {
    if (selectedLibraryProjects.length === 0) return;
    setBulkActionBusy('folder');
    setBulkStatusMessage(null);
    try {
      for (const proj of selectedLibraryProjects) {
        await handleAssignProjectFolder(proj, targetFolderId);
      }
      const folderName =
        lessonFolders.find((f) => f.id === targetFolderId)?.name ||
        (isRtl ? 'بدون مجلد' : 'Unfiled');
      setBulkStatusMessage(
        isRtl
          ? `تم نقل ${selectedLibraryProjects.length} درس إلى «${folderName}».`
          : `Moved ${selectedLibraryProjects.length} lesson(s) to “${folderName}”.`
      );
    } finally {
      setBulkActionBusy(null);
    }
  };

  const handleBulkToggleShareLinks = async (enable: boolean) => {
    if (isDemoSession || !platformSettings.allowPublicSharing) return;
    const targets = selectedLibraryProjects.filter((p) => !p.isDemoSample);
    if (targets.length === 0) return;
    setBulkActionBusy(enable ? 'share-on' : 'share-off');
    setBulkStatusMessage(null);
    let updatedCount = 0;
    try {
      for (const proj of targets) {
        try {
          const fullProj =
            !proj.lessonPlan && !proj.interactiveLesson
              ? (await fetchFullLessonProjectById(proj.id).catch(() => null)) || proj
              : proj;
          const token = await toggleProjectShareLink(
            fullProj,
            effectiveProfile.displayName,
            enable
          );
          const updatedProj: LessonProject = {
            ...fullProj,
            isShared: enable && Boolean(token),
            shareToken: token || fullProj.shareToken,
          };
          setProjects((prev) => prev.map((p) => (p.id === updatedProj.id ? updatedProj : p)));
          if (activeProject?.id === updatedProj.id) {
            setActiveProject(updatedProj);
          }
          updatedCount += 1;
        } catch {
          // Continue remaining lessons safely
        }
      }
      setBulkStatusMessage(
        enable
          ? isRtl
            ? `تم تفعيل روابط الطلاب لـ ${updatedCount} درس.`
            : `Enabled student links for ${updatedCount} lesson(s).`
          : isRtl
          ? `تم إيقاف الروابط العامة لـ ${updatedCount} درس.`
          : `Disabled public links for ${updatedCount} lesson(s).`
      );
    } finally {
      setBulkActionBusy(null);
    }
  };

  const handleBulkDeleteSelected = async () => {
    if (isDemoSession) return;
    const targets = selectedLibraryProjects.filter((p) => !p.isDemoSample);
    if (targets.length === 0) return;
    setBulkActionBusy('delete');
    setBulkStatusMessage(null);
    try {
      for (const proj of targets) {
        await handleDeleteProject(proj);
      }
      setSelectedLibraryIds({});
      setBulkStatusMessage(
        isRtl
          ? `تم حذف ${targets.length} درس من المكتبة.`
          : `Deleted ${targets.length} lesson(s) from library.`
      );
    } finally {
      setBulkActionBusy(null);
    }
  };

  const handleSmartAutoClassify = async () => {
    setFolderBusy(true);
    try {
      const currentFolders = [...lessonFolders];
      const validIds = new Set(currentFolders.map((f) => f.id));
      const unfiledProjects = projects.filter((p) => !p.folderId || !validIds.has(p.folderId));

      if (unfiledProjects.length === 0) {
        setFolderNotice(
          isRtl
            ? 'جميع دروسك مصنّفة بالفعل داخل مجلداتها المخصصة!'
            : 'All your lessons are already organized inside folders!'
        );
        return;
      }

      const reviewLabel = isRtl ? 'دروس للمراجعة' : 'Lessons for Review';
      const monthOneLabel = isRtl ? 'دروس الشهر الأول' : 'Month 1 Lessons';

      const findOrCreateFolder = async (
        name: string,
        color: LessonFolderColor,
        description: string
      ): Promise<LessonFolder> => {
        const existing = currentFolders.find(
          (f) => f.name.trim().toLowerCase() === name.trim().toLowerCase()
        );
        if (existing) return existing;
        const created = await createTeacherFolder(
          effectiveProfile.uid,
          { name, color, description },
          isDemoSession
        );
        currentFolders.unshift(created);
        return created;
      };

      const assignments: Array<{ project: LessonProject; targetFolderId: string }> = [];
      for (const proj of unfiledProjects) {
        const { completionPercent } = computeLessonCompletenessTasks(proj, lang);
        const pendingVerificationCount =
          (proj.analysis?.quotes || []).filter((q) => q.requiresTeacherReview).length +
          (proj.analysis?.unreadablePages || []).length;
        const needsReview = completionPercent < 100 || pendingVerificationCount > 0;
        if (needsReview) {
          const revFolder = await findOrCreateFolder(
            reviewLabel,
            'rose',
            isRtl
              ? 'دروس تحتاج استكمالًا أو مراجعة قبل الحصة'
              : 'Lessons requiring completion or review before class'
          );
          assignments.push({ project: proj, targetFolderId: revFolder.id });
        } else {
          const m1Folder = await findOrCreateFolder(
            monthOneLabel,
            'navy',
            isRtl
              ? 'دروس مكتملة ومنظّمة للشهر الدراسي الأول'
              : 'Completed lessons organized for Month 1'
          );
          assignments.push({ project: proj, targetFolderId: m1Folder.id });
        }
      }

      setLessonFolders(currentFolders);
      const assignmentMap = new Map(assignments.map((a) => [a.project.id, a.targetFolderId]));
      setProjects((prev) =>
        prev.map((p) =>
          assignmentMap.has(p.id) ? { ...p, folderId: assignmentMap.get(p.id) || '' } : p
        )
      );

      if (!isDemoSession && user) {
        await Promise.all(
          assignments
            .filter((a) => !a.project.isDemoSample)
            .map((a) => updateProjectFolderInCloud(a.project.id, a.targetFolderId, user.uid).catch(() => {}))
        );
      }

      setFolderNotice(
        isRtl
          ? `تم تصنيف ${assignments.length} درس ذكيًا وتوزيعها تلقائيًا على المجلدات المناسبة.`
          : `Smart-classified ${assignments.length} unfiled lesson(s) into matching folders.`
      );
    } finally {
      setFolderBusy(false);
    }
  };

  const handleScheduleLessonFromCalendar = async (
    proj: LessonProject,
    nextSchedule: LessonScheduleMeta | undefined
  ) => {
    const normalized: LessonScheduleMeta | undefined =
      nextSchedule && nextSchedule.date ? nextSchedule : undefined;
    recordExplicitLessonChange({
      project: proj,
      component: 'schedule',
      actor: 'teacher',
      actionLabelAr: normalized
        ? 'تحديد موعد الحصة في تقويم المعلم'
        : 'إزالة موعد الحصة من تقويم المعلم',
      actionLabelEn: normalized
        ? 'Scheduled lesson on Teacher Calendar'
        : 'Removed lesson from Teacher Calendar',
      detailsAr: normalized
        ? `الموعد: ${normalized.date}${normalized.time ? ` · ${normalized.time}` : ''}`
        : 'أصبحت الحصة غير مجدولة',
      detailsEn: normalized
        ? `Scheduled: ${normalized.date}${normalized.time ? ` · ${normalized.time}` : ''}`
        : 'Lesson is now unscheduled',
      beforeState: { scheduledSession: proj.scheduledSession },
    });
    setProjects((prev) => {
      const next = prev.map((p) => (p.id === proj.id ? { ...p, scheduledSession: normalized } : p));
      if (user) saveProjectsOfflineCache(user.uid, next);
      return next;
    });
    if (activeProject?.id === proj.id) {
      setActiveProject((prev) => (prev ? { ...prev, scheduledSession: normalized } : prev));
    }
    if (!isDemoSession && user && !proj.isDemoSample) {
      const payload = normalized || { date: '', time: '' };
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        queueProjectScheduleForSync(user.uid, proj.id, payload);
        return;
      }
      try {
        await updateProjectScheduleInCloud(proj.id, payload, user.uid);
      } catch {
        queueProjectScheduleForSync(user.uid, proj.id, payload);
      }
    }
  };

  const handleBatchScheduleLessonsFromCalendar = async (
    updates: Array<{ project: LessonProject; nextSchedule: LessonScheduleMeta | undefined }>
  ) => {
    if (!updates.length) return;
    const scheduleMap = new Map<string, LessonScheduleMeta | undefined>();
    updates.forEach(({ project: proj, nextSchedule }) => {
      const normalized: LessonScheduleMeta | undefined =
        nextSchedule && nextSchedule.date ? nextSchedule : undefined;
      scheduleMap.set(proj.id, normalized);
      recordExplicitLessonChange({
        project: proj,
        component: 'schedule',
        actor: 'ai',
        actionLabelAr: normalized
          ? 'جدولة تلقائية عبر المخطط السنوي الذكي'
          : 'تراجع عن جدولة المخطط السنوي الذكي',
        actionLabelEn: normalized
          ? 'Auto-scheduled via Smart Annual Planner'
          : 'Reverted Smart Annual Planner schedule',
        detailsAr: normalized
          ? `تاريخ الحصة: ${normalized.date}${normalized.time ? ` · ${normalized.time}` : ''}`
          : 'إعادة الحصة إلى حالة غير مجدولة',
        detailsEn: normalized
          ? `Assigned date: ${normalized.date}${normalized.time ? ` · ${normalized.time}` : ''}`
          : 'Reverted to unscheduled',
        beforeState: { scheduledSession: proj.scheduledSession },
      });
    });

    setProjects((prev) => {
      const next = prev.map((p) =>
        scheduleMap.has(p.id) ? { ...p, scheduledSession: scheduleMap.get(p.id) } : p
      );
      if (user) saveProjectsOfflineCache(user.uid, next);
      return next;
    });
    if (activeProject && scheduleMap.has(activeProject.id)) {
      const nextActiveSchedule = scheduleMap.get(activeProject.id);
      setActiveProject((prev) =>
        prev ? { ...prev, scheduledSession: nextActiveSchedule } : prev
      );
    }

    if (!isDemoSession && user) {
      await Promise.all(
        updates
          .filter(({ project: proj }) => !proj.isDemoSample)
          .map(async ({ project: proj }) => {
            const normalized = scheduleMap.get(proj.id);
            const payload = normalized || { date: '', time: '' };
            if (typeof navigator !== 'undefined' && navigator.onLine === false) {
              queueProjectScheduleForSync(user.uid, proj.id, payload);
              return;
            }
            try {
              await updateProjectScheduleInCloud(proj.id, payload, user.uid);
            } catch {
              queueProjectScheduleForSync(user.uid, proj.id, payload);
            }
          })
      );
    }
  };

  const handlePartialRollbackFromSettings = async (restoredProject: LessonProject) => {
    const previousProject = projects.find((p) => p.id === restoredProject.id);
    const updatedWithTimestamp: LessonProject = {
      ...restoredProject,
      updatedAt: new Date().toISOString(),
    };

    setProjects((prev) => {
      const next = prev.map((p) => (p.id === updatedWithTimestamp.id ? updatedWithTimestamp : p));
      if (user) saveProjectsOfflineCache(user.uid, next);
      return next;
    });
    if (activeProject?.id === updatedWithTimestamp.id) {
      setActiveProject(updatedWithTimestamp);
    }

    if (!isDemoSession && user && !updatedWithTimestamp.isDemoSample) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        queueProjectUpdateForSync(user.uid, updatedWithTimestamp);
        return;
      }
      try {
        await updateProjectInCloud(updatedWithTimestamp, 'Partial Rollback from Settings');
        const scheduleChanged =
          JSON.stringify(previousProject?.scheduledSession || null) !==
          JSON.stringify(updatedWithTimestamp.scheduledSession || null);
        if (scheduleChanged) {
          await updateProjectScheduleInCloud(
            updatedWithTimestamp.id,
            updatedWithTimestamp.scheduledSession || { date: '', time: '' }
          );
        }
      } catch {
        queueProjectUpdateForSync(user.uid, updatedWithTimestamp);
      }
    }
  };

  const shareModalProject = shareModalProjectId
    ? projects.find((p) => p.id === shareModalProjectId) || null
    : null;

  const qrExportProject = qrExportProjectId
    ? projects.find((p) => p.id === qrExportProjectId) || null
    : null;

  const audioBriefingProject = audioBriefingProjectId
    ? projects.find((p) => p.id === audioBriefingProjectId) || null
    : null;

  const handleGenerateExecutiveSummaryForProject = async (rawProj: LessonProject) => {
    if (generatingSummaryProjectId || isDemoSession || !isOnline) return;
    setGeneratingSummaryProjectId(rawProj.id);
    try {
      const proj = await ensureFullProjectLoaded(rawProj);
      const objectives = [
        ...(proj.analysis?.extractedObjectives || []).map((o) => o.text),
        ...(proj.lessonPlan?.objectives || []).map((o) => o.text),
      ]
        .filter(Boolean)
        .slice(0, 8);
      const mainIdeas = (proj.analysis?.mainIdeas || [])
        .map((m) => `${m.title}: ${m.details}`)
        .filter(Boolean)
        .slice(0, 8);
      const concepts = (proj.analysis?.concepts || [])
        .map((c) => `${c.term}: ${c.definition}`)
        .filter(Boolean)
        .slice(0, 10);
      const quotes = (proj.analysis?.quotes || [])
        .map((q) => q.text)
        .filter(Boolean)
        .slice(0, 5);

      const res = await apiGenerateExecutiveSummary({
        title: proj.title,
        subject: proj.subject,
        grade: proj.grade || undefined,
        durationMinutes: proj.durationMinutes,
        language: proj.language || lang,
        summary: proj.analysis?.summary || undefined,
        objectives,
        mainIdeas,
        concepts,
        quotes,
      });

      const baseAnalysis = proj.analysis || {
        suggestedTitle: proj.title,
        suggestedSubject: proj.subject,
        suggestedStage: proj.stage || '',
        suggestedGrade: proj.grade || '',
        suggestedLessonType: proj.lessonType || '',
        isReligiousSubject: false,
        summary: res.executiveSummary.overview,
        pageCountEstimate: proj.sourceFile?.pageCount || 1,
        unreadablePages: [],
        unreadablePagesReport: '',
        mainIdeas: [],
        concepts: [],
        examples: [],
        sourceQuestions: [],
        quotes: [],
        suggestedObjectives: objectives,
        sourceVerificationNote: '',
      };

      const updated: LessonProject = {
        ...proj,
        analysis: {
          ...baseAnalysis,
          executiveSummary: res.executiveSummary,
        },
        updatedAt: new Date().toISOString(),
      };

      recordExplicitLessonChange({
        project: proj,
        component: 'summary',
        actor: 'ai',
        actionLabelAr: 'توليد الملخص التنفيذي الذكي بالذكاء الاصطناعي',
        actionLabelEn: 'Generated Smart Executive Summary with AI',
        detailsAr: res.executiveSummary.headline,
        detailsEn: res.executiveSummary.headline,
        beforeState: { executiveSummary: proj.analysis?.executiveSummary },
      });

      setProjects((prev) => {
        const next = prev.map((p) => (p.id === updated.id ? updated : p));
        if (user) saveProjectsOfflineCache(user.uid, next);
        return next;
      });
      if (activeProject?.id === updated.id) {
        setActiveProject(updated);
      }

      if (!proj.isDemoSample && user && updated.ownerId && updated.ownerId !== 'demo') {
        try {
          await updateProjectInCloud(updated);
        } catch {
          queueProjectUpdateForSync(updated.ownerId, updated);
        }
      }
    } catch {
      // Errors are surfaced cleanly by GlobalErrorFeedbackBanner via trackAiGenerationFailure
    } finally {
      setGeneratingSummaryProjectId(null);
    }
  };

  const teacherGamification = computeTeacherGamification(
    projects,
    effectiveProfile,
    lessonFolders.length
  );

  // Organized, grouped primary navigation for effortless browsing
  const navGroups: Array<{
    id: string;
    label: string;
    items: { id: NavSection; label: string; icon: React.ReactNode; badge?: number }[];
  }> = [
    {
      id: 'teaching',
      label: isRtl ? 'التدريس والتحضير' : 'Teaching & Prep',
      items: [
        { id: 'dashboard', label: isRtl ? 'الرئيسية' : 'Home', icon: <LayoutDashboard className="w-4 h-4" /> },
        { id: 'new', label: isRtl ? 'رفع درس جديد (PDF)' : 'Upload Lesson (PDF)', icon: <FileUp className="w-4 h-4" /> },
        {
          id: 'executed-projects',
          label: isRtl ? 'المشاريع المنفذة' : 'Executed Projects',
          icon: <FolderKanban className="w-4 h-4" />,
          badge: effectiveProjectsCount + collaboratedProjects.length,
        },
        { id: 'lesson-bank', label: isRtl ? 'بنك الحصص والبحث بالآية' : 'Smart Lesson Bank', icon: <Archive className="w-4 h-4" /> },
        { id: 'downloads', label: isRtl ? 'النتائج والتنزيلات' : 'Results & Downloads', icon: <FolderDown className="w-4 h-4" /> },
      ],
    },
    {
      id: 'classroom',
      label: isRtl ? 'الفصل والطلاب' : 'Classroom & Tools',
      items: [
        { id: 'student-tools', label: isRtl ? 'أدوات الطلاب (QR)' : 'Student Tools (QR)', icon: <QrCode className="w-4 h-4" /> },
        { id: 'calendar', label: isRtl ? 'تقويم المعلم والمخطط السنوي' : 'Calendar & Planner', icon: <CalendarDays className="w-4 h-4" /> },
        { id: 'templates', label: isRtl ? 'قوالب العروض' : 'Templates', icon: <Palette className="w-4 h-4" /> },
      ],
    },
    {
      id: 'account',
      label: isRtl ? 'التواصل والحساب' : 'Team & Account',
      items: [
        { id: 'messages', label: isRtl ? 'الرسائل الجماعية' : 'Group Messages', icon: <MessageSquare className="w-4 h-4" /> },
        { id: 'invite', label: isRtl ? 'دعوة الزملاء' : 'Invite Colleagues', icon: <UserPlus className="w-4 h-4" /> },
        { id: 'settings', label: isRtl ? 'الملف والأوسمة والإعدادات' : 'Profile & Settings', icon: <Settings className="w-4 h-4" /> },
        ...(isAdmin
          ? [{ id: 'admin' as NavSection, label: isRtl ? 'إدارة المنصة' : 'Admin Panel', icon: <Shield className="w-4 h-4" /> }]
          : []),
      ],
    },
  ];
  const navItems = navGroups.flatMap((g) => g.items);
  const recentQuickLessons = projects.filter((p) => p.status !== 'archived').slice(0, 3);

  const handleNavClick = (id: NavSection) => {
    if (id === 'new') {
      setPendingUploadFiles([]);
      setPendingInitialNotes('');
      setPendingRequestedOutputs(undefined);
      setWizardInitialMode('quick');
    }
    navigateToHash(sectionToHash(id));
  };

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[var(--canvas)] text-[#0B1F3A] dark:text-slate-100 flex flex-col transition-colors">
      <OfflineBanner lang={lang} />
      <PWAUpdateBanner lang={lang} />

      {platformSettings.maintenanceNotice?.trim() && !isDemoSession && (
        <div
          className={`bg-[var(--brand-primary)] text-white border-b border-[var(--brand-accent)]/40 px-4 py-2 text-xs flex items-center justify-center gap-2 no-print transition-all duration-300 ${
            announcementHighlightPulse ? 'ring-2 ring-[var(--brand-accent)] bg-[#132C4E]' : ''
          }`}
        >
          <Shield className="w-3.5 h-3.5 text-[var(--brand-accent)] shrink-0" />
          <span className="font-medium">{platformSettings.maintenanceNotice}</span>
        </div>
      )}

      {liveAdminUpdateToast && !isDemoSession && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-4 inset-x-4 sm:inset-x-auto sm:start-1/2 sm:-translate-x-1/2 z-[60] max-w-md w-full bg-[#0B1F3A] text-white border border-[#D8BA75]/50 rounded-xl shadow-2xl px-4 py-3 flex items-start justify-between gap-3 no-print transition-all duration-200"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <RefreshCw className="w-4 h-4 text-[#D8BA75] shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs font-extrabold text-white leading-snug">
                {liveAdminUpdateToast.title}
              </p>
              {liveAdminUpdateToast.detail && (
                <p className="text-[11px] text-slate-300 leading-relaxed line-clamp-2">
                  {liveAdminUpdateToast.detail}
                </p>
              )}
              {liveAdminUpdateToast.actionLabel && liveAdminUpdateToast.onAction && (
                <button
                  type="button"
                  onClick={liveAdminUpdateToast.onAction}
                  className="mt-1.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#D8BA75] text-[#0B1F3A] text-[11px] font-extrabold hover:opacity-95 transition-opacity"
                >
                  {liveAdminUpdateToast.actionLabel}
                </button>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLiveAdminUpdateToast(null)}
            aria-label={isRtl ? 'إغلاق الإشعار' : 'Dismiss'}
            className="p-1 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {exportConfirmToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 sm:bottom-5 inset-x-4 sm:inset-x-auto sm:end-5 z-[70] max-w-md w-full bg-[#14532D] text-white border border-[#C6A253]/70 rounded-xl shadow-2xl px-4 py-3.5 flex items-start justify-between gap-3 no-print transition-all duration-200"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-[#E5C97B] shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs font-extrabold text-white leading-snug">
                {exportConfirmToast.title}
              </p>
              <p className="text-[11px] text-emerald-100 leading-relaxed">
                {exportConfirmToast.detail}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setExportConfirmToast(null)}
            aria-label={isRtl ? 'إغلاق الإشعار' : 'Dismiss notification'}
            className="p-1 rounded-md text-emerald-100 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {isDemoSession && (
        <div className="bg-[var(--brand-accent-soft)] border-b border-[#C6A253]/40 px-4 py-2 text-xs text-[#0B1F3A] dark:text-slate-100 flex flex-wrap items-center justify-between gap-3 no-print">
          <span className="font-semibold">{copy.auth.demoBanner}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigateToHash('#/register')}
              className="px-3 py-1 rounded-md border border-[var(--brand-primary)] dark:border-[var(--brand-accent)] text-[#0B1F3A] dark:text-white font-bold hover:bg-black/5 dark:hover:bg-white/10"
            >
              {copy.auth.signUp}
            </button>
            <button
              type="button"
              onClick={() => navigateToHash('#/login')}
              className="px-3 py-1 rounded-md bg-[var(--brand-primary)] text-white font-bold hover:bg-[var(--brand-primary-hover)]"
            >
              {copy.auth.signIn}
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 flex min-h-0 w-full max-w-full">
        <AppSidebarNav
          lang={lang}
          isRtl={isRtl}
          mobileMenuOpen={mobileMenuOpen}
          sidebarCollapsed={sidebarCollapsed}
          section={section}
          activeProjectId={activeProject?.id || null}
          navGroups={navGroups}
          recentQuickLessons={recentQuickLessons}
          darkMode={appearance.mode === 'dark'}
          isDemoSession={isDemoSession}
          authActionLabel={isDemoSession ? copy.auth.signIn : copy.auth.signOut}
          onCloseMobileMenu={() => setMobileMenuOpen(false)}
          onToggleSidebarCollapsed={toggleSidebarCollapsed}
          onNavClick={handleNavClick}
          onOpenRecentProject={(proj) => {
            setMobileMenuOpen(false);
            void openProject(proj, 'hub');
          }}
          onToggleLanguage={() => setLang((prev) => (prev === 'ar' ? 'en' : 'ar'))}
          onToggleThemeMode={() =>
            setAppearance((prev) => ({
              ...prev,
              mode: prev.mode === 'dark' ? 'light' : 'dark',
            }))
          }
          onStartTour={() => {
            setActiveProject(null);
            setSection('dashboard');
            if (window.location.hash !== '#/dashboard') {
              window.location.hash = '#/dashboard';
            }
            setMobileMenuOpen(false);
            window.setTimeout(() => setShowOnboardingTour(true), 80);
          }}
          onSignOutOrSignIn={async () => {
            setShowOnboardingTour(false);
            setActiveProject(null);
            setDemoMode(false);
            if (isDemoSession) {
              navigateToHash('#/login');
            } else {
              if (user?.uid) {
                void clearSitePresence(user.uid);
              }
              await signOut(auth);
              navigateToHash('#/login');
            }
          }}
        />

        {/* Main Workspace Canvas */}
        <div className="flex-1 flex flex-col min-w-0 w-full max-w-full">
          {/* Organized Primary Site Banner: Identity, Level/Badges/XP, Daily Allowance, AI Agent & Reading Mode */}
          <SiteAccountBanner
            profile={effectiveProfile}
            isAdmin={isAdmin}
            isDemoSession={isDemoSession}
            projects={projects}
            lang={lang}
            appearance={appearance}
            gamification={teacherGamification}
            comfortableReading={Boolean(appearance.comfortableReading)}
            onToggleComfortableReading={() =>
              setAppearance((prev) => ({
                ...prev,
                comfortableReading: !prev.comfortableReading,
              }))
            }
            onOpenAppearance={() => setAppearanceDrawerOpen(true)}
            onGoHome={() => handleNavClick('dashboard')}
            onOpenSettings={() => handleNavClick('settings')}
            onOpenAllowanceDetails={() => {
              handleNavClick('dashboard');
              window.setTimeout(() => {
                document
                  .getElementById('teacher-daily-allowance')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }, 120);
            }}
          />

          {/* Top Contextual Header — Clean, airy glass bar with single unmistakable primary CTA */}
          <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#0D1626]/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/90 px-2.5 sm:px-6 py-2 sm:py-3 flex items-center justify-between gap-1.5 sm:gap-5 no-print transition-colors">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden inline-flex items-center justify-center min-h-[44px] min-w-[44px] p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[#0B1F3A] dark:text-slate-100 shrink-0 active:scale-95 transition-transform"
                aria-label="Open menu"
              >
                <Menu className="w-4 h-4" />
              </button>
              <HeaderLessonBreadcrumb
                lang={lang}
                activeProject={activeProject}
                projects={projects}
                sectionLabel={
                  section === 'presentations'
                    ? copy.nav.presentations
                    : section === 'interactive'
                    ? copy.nav.interactive
                    : section === 'questions'
                    ? copy.nav.questionBank
                    : navItems.find((n) => n.id === section)?.label || copy.nav.dashboard
                }
                isDashboardHome={!activeProject && section === 'dashboard'}
                onGoHome={() => handleNavClick('dashboard')}
                onSelectProject={(proj) => {
                  void openProject(proj, 'hub');
                }}
              />
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setQuickSearchOpen(true)}
                title={isRtl ? 'بحث سريع في الدروس والأسئلة (Ctrl+K)' : 'Quick Search (Ctrl+K)'}
                aria-label={isRtl ? 'بحث سريع' : 'Quick Search'}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 px-2.5 sm:px-3 py-1.5 rounded-xl border border-slate-200/90 dark:border-slate-700/80 bg-[#F4F6FA] dark:bg-slate-800/75 text-slate-600 dark:text-slate-300 hover:border-[#C6A253] hover:bg-white dark:hover:bg-slate-800 hover:text-[#0B1F3A] dark:hover:text-white active:scale-95 transition-all whitespace-nowrap shrink-0"
              >
                <Search className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#9E782B] dark:text-[#D8BA75]" />
                <span className="hidden lg:inline text-xs font-semibold">
                  {isRtl ? 'بحث سريع...' : 'Quick Search...'}
                </span>
                <kbd className="hidden xl:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-400">
                  Ctrl+K
                </kbd>
              </button>
              <DashboardHeaderStatsWidget
                lang={lang}
                totalLessons={effectiveProjectsCount}
                completedPresentations={completedPresentationsCount}
                totalQuestions={allQuestionsCount}
                onNavigate={(target) => handleNavClick(target)}
              />
              <div className="hidden sm:inline-flex">
                <ConnectivityMonitor lang={lang} />
              </div>
              <GroupMessagesHeaderButton
                uid={effectiveProfile.uid}
                isDemoSession={isDemoSession || !emailVerifiedFlag}
                active={!activeProject && section === 'messages'}
                lang={lang}
                onOpen={() => handleNavClick('messages')}
              />
              <NavbarAutoSaveBadge
                uid={effectiveProfile.uid}
                lang={lang}
                isOnline={isOnline}
                isDemoSession={isDemoSession}
                syncingCloud={syncingCloud}
                syncSuccessFlash={syncSuccessFlash}
                onManualSync={
                  !isDemoSession && user && isOnline
                    ? async () => {
                        setSyncingCloud(true);
                        reportCloudAutoSaveState({ phase: 'saving' });
                        try {
                          await flushSyncOutbox(user.uid);
                          const [synced, freshFolders, freshSettings, freshProfile] = await Promise.all([
                            syncTeacherProjectIndexPaged(
                              user.uid,
                              Math.max(PROJECTS_PAGE_SIZE, projects.length),
                              projectsDirectionRef.current
                            ),
                            fetchTeacherFolders(user.uid, false, lang).catch(() => null),
                            fetchPlatformSettings().catch(() => null),
                            ensureTeacherProfile(user).catch(() => null),
                          ]);
                          projectsDirectionRef.current = synced.direction;
                          projectsCursorRef.current = synced.lastDoc;
                          extraPagesLoadedRef.current = synced.items.length > PROJECTS_PAGE_SIZE;
                          setHasMoreProjects(synced.hasMore);
                          setTotalCloudProjectsCount(synced.totalCount);
                          setProjects((prev) => mergeIndexWithHydratedProjects(synced.items, prev));
                          if (freshFolders) setLessonFolders(freshFolders);
                          if (freshSettings) setPlatformSettings(freshSettings);
                          if (freshProfile) setProfile(freshProfile);
                          lastMobileAutoSyncAtRef.current = Date.now();
                          reportCloudAutoSaveState({ phase: 'synced', lastSyncedAt: Date.now() });
                          setSyncSuccessFlash(true);
                          window.setTimeout(() => setSyncSuccessFlash(false), 2200);
                        } catch {
                          reportCloudAutoSaveState({ phase: 'error' });
                        } finally {
                          setSyncingCloud(false);
                        }
                      }
                    : undefined
                }
              />
              <button
                type="button"
                data-tour="header-new"
                onClick={() => handleNavClick('new')}
                aria-label={copy.nav.newProject}
                className="hidden sm:flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--brand-primary)] text-white text-xs font-bold hover:bg-[var(--brand-primary-hover)] shadow-xs hover:shadow-sm active:scale-[0.98] transition-all whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
                <span>{copy.nav.newProject}</span>
              </button>
            </div>
          </header>

          <AppMobileBottomNav
            isRtl={isRtl}
            hasActiveProject={Boolean(activeProject)}
            section={section}
            mobileMenuOpen={mobileMenuOpen}
            onNavClick={handleNavClick}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
          />

          {/* Content Viewport — extra bottom clearance on mobile so content clears the fixed bottom bar + iOS home bar */}
          <main className="flex-1 px-3 pt-3 pb-[calc(5.75rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-6 lg:p-8 max-w-7xl w-full min-w-0 mx-auto">
            {!isDemoSession && user && !emailVerifiedFlag && (
              <div className="mb-5 px-4 py-3 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-300 dark:border-amber-800 text-xs text-amber-950 dark:text-amber-100 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <p className="font-extrabold">
                    {isRtl
                      ? 'بريدك الإلكتروني غير مُفعّل بعد — فعّله لتفعيل الحفظ والمزامنة السحابية لمشاريعك'
                      : 'Your email is not verified yet — verify it to enable cloud saving & sync'}
                  </p>
                  <p className="text-[11px] text-amber-800 dark:text-amber-300">
                    {verifyBannerNote ||
                      (isRtl
                        ? 'افتح رسالة التفعيل المرسلة إلى بريدك الإلكتروني ثم اضغط «تحقق الآن».'
                        : 'Open the verification email sent to your inbox, then click "Check Now".')}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={verifyBannerBusy}
                    onClick={async () => {
                      if (!auth.currentUser) return;
                      setVerifyBannerBusy(true);
                      setVerifyBannerNote('');
                      try {
                        await sendEmailVerification(auth.currentUser);
                        setVerifyBannerNote(
                          isRtl
                            ? 'تم إرسال رابط تفعيل جديد إلى بريدك الإلكتروني.'
                            : 'A fresh verification link has been sent to your email.'
                        );
                      } catch {
                        setVerifyBannerNote(
                          isRtl
                            ? 'تعذر إعادة الإرسال حاليًا (ربما أُرسل مؤخرًا). افحص صندوق الوارد أو الرسائل غير المرغوب فيها.'
                            : 'Could not resend right now. Please check your inbox or spam folder.'
                        );
                      } finally {
                        setVerifyBannerBusy(false);
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg border border-amber-400 dark:border-amber-700 bg-white dark:bg-slate-900 text-amber-950 dark:text-amber-100 font-bold hover:bg-amber-100/60 dark:hover:bg-amber-900/40 disabled:opacity-50"
                  >
                    {isRtl ? 'إعادة إرسال الرابط' : 'Resend Link'}
                  </button>
                  <button
                    type="button"
                    disabled={verifyBannerBusy}
                    onClick={async () => {
                      if (!auth.currentUser) return;
                      setVerifyBannerBusy(true);
                      try {
                        await auth.currentUser.reload();
                        const verified = Boolean(auth.currentUser.emailVerified);
                        setEmailVerifiedFlag(verified);
                        if (verified) {
                          await auth.currentUser.getIdToken(true);
                          setVerifyBannerNote('');
                          const freshProf = await ensureTeacherProfile(auth.currentUser).catch(() => null);
                          if (freshProf) setProfile(freshProf);
                          setProjectsReloadTick((v) => v + 1);
                        } else {
                          setVerifyBannerNote(
                            isRtl
                              ? 'لم يتم تأكيد الرابط بعد. افتح الرابط في بريدك ثم أعد المحاولة.'
                              : 'Email is still unverified. Open the link in your inbox and try again.'
                          );
                        }
                      } catch {
                        setVerifyBannerNote(
                          isRtl ? 'تعذر تحديث حالة التفعيل حاليًا.' : 'Could not refresh verification status.'
                        );
                      } finally {
                        setVerifyBannerBusy(false);
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white font-bold hover:bg-[#132C4E] disabled:opacity-50"
                  >
                    {isRtl ? 'تحقق الآن' : 'Check Now'}
                  </button>
                </div>
              </div>
            )}
            {roleNotice && (
              <div className="mb-5 px-4 py-3 rounded-xl bg-[var(--brand-accent-soft)] border border-[#C6A253]/50 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100 flex items-center justify-between gap-3">
                <span>{roleNotice}</span>
                <button
                  type="button"
                  onClick={() => setRoleNotice('')}
                  className="text-slate-500 hover:text-[#0B1F3A] dark:text-slate-400 dark:hover:text-white"
                  aria-label="Dismiss"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
            {collabJoinNotice && (
              <div
                className={`mb-4 rounded-xl border px-4 py-3 text-xs font-semibold flex items-center justify-between gap-3 ${
                  collabJoinNotice.type === 'error'
                    ? 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
                    : collabJoinNotice.type === 'success'
                    ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                    : 'border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Users className="w-4 h-4 shrink-0" />
                  <span>{collabJoinNotice.text}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setCollabJoinNotice(null)}
                  className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10"
                  aria-label="Dismiss"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            {hydratingProjectId && !activeProject && (
              <div className="mb-4 rounded-xl border border-[#C6A253]/40 bg-white dark:bg-slate-900 px-4 py-3 flex items-center gap-3 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100">
                <Loader2 className="w-4 h-4 animate-spin text-[#A58032] dark:text-[#D8BA75] shrink-0" />
                <span className="truncate">
                  {isRtl
                    ? `جارٍ فتح محتوى الدرس الكامل: «${hydratingProjectTitle}»...`
                    : `Loading full lesson workspace: "${hydratingProjectTitle}"...`}
                </span>
              </div>
            )}
            {activeProject ? (
              <Suspense fallback={<LazyFallback isRtl={isRtl} />}>
                <ProjectWorkspace
                  project={activeProject}
                  allProjects={projects}
                  lang={lang}
                  teacherName={effectiveProfile.displayName}
                  currentUserUid={userUid}
                  schoolName={effectiveProfile.schoolName}
                  schoolLogoUrl={effectiveProfile.schoolLogoDataUrl}
                  isDemoMode={isDemoSession}
                  isOnline={isOnline}
                  allowPublicSharing={platformSettings.allowPublicSharing}
                  initialTab={workspaceTab}
                  comfortableReading={Boolean(appearance.comfortableReading)}
                  onToggleComfortableReading={() =>
                    setAppearance((prev) => ({
                      ...prev,
                      comfortableReading: !prev.comfortableReading,
                    }))
                  }
                  onProjectSaved={(updated) => {
                    setActiveProject(updated);
                    setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
                    setCollaboratedProjects((prev) =>
                      prev.map((p) => (p.id === updated.id ? updated : p))
                    );
                  }}
                  onProjectDuplicated={(created) => {
                    recentlyCreatedProjectIdsRef.current.set(created.id, Date.now());
                    setFocusedHomeProjectId(created.id);
                    setProjects((prev) => {
                      const next = [created, ...prev.filter((p) => p.id !== created.id)];
                      if (user?.uid) saveProjectsOfflineCache(user.uid, next);
                      return next;
                    });
                    setTotalCloudProjectsCount((prev) => (prev !== null ? prev + 1 : prev));
                    openProject(created, 'hub');
                  }}
                  onUploadAnotherFile={() => {
                    workspaceOpenGuardRef.current.cancel();
                    setActiveProject(null);
                    setWizardInitialMode('quick');
                    navigateToHash(sectionToHash('new'));
                  }}
                  onLeftCollaboration={() => {
                    workspaceOpenGuardRef.current.cancel();
                    setCollaboratedProjects((prev) =>
                      prev.filter((p) => p.id !== activeProject.id)
                    );
                    setActiveProject(null);
                  }}
                  onBack={() => {
                    workspaceOpenGuardRef.current.cancel();
                    setActiveProject(null);
                  }}
                />
              </Suspense>
            ) : section === 'new' ? (
              <Suspense fallback={<LazyFallback isRtl={isRtl} />}>
                <NewProjectWizard
                  key={`${wizardInitialMode}_${(pendingRequestedOutputs || []).join(',')}_${pendingUploadFiles.map((f) => `${f.name}_${f.size}`).join('_')}`}
                  lang={lang}
                  userId={effectiveProfile.uid}
                  aiUsageCount={effectiveProfile.aiGenerationsCount || 0}
                  isDemoMode={isDemoSession}
                  isOnline={isOnline}
                  defaultDuration={effectiveProfile.defaultDuration || 35}
                  onSaveDefaultDuration={async (minutes) => {
                    const safeMin = Math.min(240, Math.max(10, Math.round(minutes)));
                    setProfile((prev) => (prev ? { ...prev, defaultDuration: safeMin } : prev));
                    if (user && !isDemoSession) {
                      if (isOnline && user.emailVerified) {
                        try {
                          await updateTeacherProfile(user.uid, { defaultDuration: safeMin });
                        } catch {
                          queueProfilePatchForSync(user.uid, { defaultDuration: safeMin });
                        }
                      } else {
                        queueProfilePatchForSync(user.uid, { defaultDuration: safeMin });
                      }
                    }
                  }}
                  initialDesignConfig={selectedTemplate?.config}
                  initialTemplateName={
                    selectedTemplate ? (isRtl ? selectedTemplate.nameAr : selectedTemplate.nameEn) : undefined
                  }
                  initialMode={wizardInitialMode}
                  initialFiles={pendingUploadFiles}
                  initialRawNotes={pendingInitialNotes}
                  initialRequestedOutputs={pendingRequestedOutputs}
                  onClearTemplate={() => setSelectedTemplate(null)}
                  onProjectCreated={(created, initialTab) => {
                    recentlyCreatedProjectIdsRef.current.set(created.id, Date.now());
                    setSelectedTemplate(null);
                    setPendingUploadFiles([]);
                    setPendingInitialNotes('');
                    setPendingRequestedOutputs(undefined);
                    setWizardInitialMode('quick');
                    setFocusedHomeProjectId(created.id);
                    setProjects((prev) => {
                      const next = [created, ...prev.filter((p) => p.id !== created.id)];
                      if (user?.uid) saveProjectsOfflineCache(user.uid, next);
                      return next;
                    });
                    setTotalCloudProjectsCount((prev) => (prev !== null ? prev + 1 : prev));
                    openProject(created, initialTab || 'hub');
                  }}
                  onCancel={() => {
                    setPendingUploadFiles([]);
                    setPendingInitialNotes('');
                    setPendingRequestedOutputs(undefined);
                    setWizardInitialMode('quick');
                    handleNavClick('dashboard');
                  }}
                />
              </Suspense>
            ) : section === 'admin' ? (
              isAdmin && user ? (
                <Suspense fallback={<LazyFallback isRtl={isRtl} />}>
                  <AdminDashboard
                    lang={lang}
                    adminUid={user.uid}
                    adminEmail={user.email || ''}
                    adminName={effectiveProfile.displayName}
                    platformSettings={platformSettings}
                    onPlatformSettingsUpdated={setPlatformSettings}
                    onOpenProject={(proj, tab) => openProject(proj, tab || 'hub')}
                  />
                </Suspense>
              ) : (
                <div className="max-w-lg mx-auto bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4">
                  <ShieldAlert className="w-8 h-8 text-amber-700 mx-auto" />
                  <h2 className="text-lg font-extrabold text-[#0B1F3A]">
                    {isRtl ? 'هذه الصفحة مخصصة لمدير المنصة فقط' : 'Administrator Access Required'}
                  </h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {isRtl
                      ? 'يرجى تسجيل الدخول بحساب المدير المعتمد للوصول إلى إدارة ملفات المعلمين والتحكم الكامل بالمشروع.'
                      : 'Please sign in with an authorized administrator account to access the admin control panel.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => handleNavClick('dashboard')}
                    className="px-5 py-2.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132C4E]"
                  >
                    {isRtl ? 'العودة إلى لوحة التحكم' : 'Back to Dashboard'}
                  </button>
                </div>
              )
            ) : section === 'settings' ? (
              <Suspense fallback={<LazyFallback isRtl={isRtl} />}>
                <AccountSettingsView
                  profile={effectiveProfile}
                  projects={projects}
                  foldersCount={lessonFolders.length}
                  projectsCount={effectiveProjectsCount}
                  lang={lang}
                  isDemoMode={isDemoSession}
                  emailVerified={emailVerifiedFlag}
                  appearance={appearance}
                  onAppearanceChange={setAppearance}
                  onProfileUpdated={setProfile}
                  onProjectsSynced={(fresh) => {
                    setProjects(fresh);
                    setTotalCloudProjectsCount((prev) =>
                      prev !== null ? Math.max(prev, fresh.length) : fresh.length
                    );
                  }}
                  onEmailVerificationRefreshed={setEmailVerifiedFlag}
                  onProjectPartiallyReverted={handlePartialRollbackFromSettings}
                  onOpenProject={(proj) => openProject(proj, 'hub')}
                  onChangeLang={setLang}
                  onAccountDeleted={() => {
                    setUser(null);
                    setProfile(null);
                    setProjects([]);
                    navigateToHash('#/');
                  }}
                />
              </Suspense>
            ) : section === 'templates' ? (
              <div className="space-y-6">
                <div>
                  <h1 className="text-2xl font-extrabold text-[#0B1F3A] dark:text-white">
                    {isRtl ? 'نماذج وقوالب العروض التقديمية المتنوعة (14 نموذجًا)' : 'Distinct Presentation Templates (14 Models)'}
                  </h1>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {isRtl
                      ? 'كل نموذج يملك غلافًا وتخطيط شرائح وهوية بصرية مختلفة كليًا لملفات PowerPoint والدروس التفاعلية، مع تنويع تلقائي لعدم تكرار نفس التصميم.'
                      : 'Every model provides a distinct cover layout, slide architecture, and color palette for native PPTX decks with automatic variety.'}
                  </p>
                </div>

                <Suspense fallback={<LazyFallback isRtl={isRtl} />}>
                  <PresentationTemplatePicker
                    selectedTemplateId={selectedTemplate?.config.templateId || DESIGN_TEMPLATES[0].id}
                    isRtl={isRtl}
                    mode="gallery"
                    onSelectTemplate={(tpl) => {
                      setSelectedTemplate({
                        nameAr: tpl.nameAr,
                        nameEn: tpl.nameEn,
                        config: tpl.config,
                      });
                      handleNavClick('new');
                    }}
                  />
                </Suspense>
              </div>
            ) : section === 'questions' ? (
              <Suspense fallback={<LazyFallback isRtl={isRtl} />}>
                <QuestionBankHub
                  projects={projects}
                  folders={lessonFolders}
                  lang={lang}
                  teacherName={effectiveProfile.displayName}
                  schoolName={effectiveProfile.schoolName}
                  schoolLogoUrl={effectiveProfile.schoolLogoDataUrl}
                  onHydrateProjects={hydrateProjectsBatch}
                  onUpdateQuestionDifficulty={(projectId, questionId, questionText, nextDiff) => {
                    const target = projects.find((p) => p.id === projectId);
                    if (!target) return;
                    const bank = target.questionBank || [];
                    const idx = bank.findIndex(
                      (q) => (questionId && q.id === questionId) || q.question === questionText
                    );
                    if (idx < 0 || bank[idx].difficulty === nextDiff) return;
                    const updatedProject: LessonProject = {
                      ...target,
                      questionBank: bank.map((q, i) =>
                        i === idx ? { ...q, difficulty: nextDiff } : q
                      ),
                      updatedAt: new Date().toISOString(),
                    };
                    void persistHomeGeneratedProject(updatedProject);
                  }}
                  onNavigateTab={(tab) => handleNavClick(tab)}
                  onCreateNewProject={() => handleNavClick('new')}
                  onOpenProjectQuestions={(proj) => openProject(proj, 'questions')}
                />
              </Suspense>
            ) : section === 'downloads' ? (
              <Suspense fallback={<LazyFallback isRtl={isRtl} />}>
                <ResultsDownloadsHub
                  projects={projects}
                  lang={lang}
                  teacherName={effectiveProfile.displayName}
                  schoolName={effectiveProfile.schoolName}
                  onOpenProject={(proj, tab) => openProject(proj, tab || 'hub')}
                  onOpenStudentTools={() => handleNavClick('student-tools')}
                />
              </Suspense>
            ) : section === 'student-tools' ? (
              <Suspense fallback={<LazyFallback isRtl={isRtl} />}>
                <StudentToolsView
                  projects={projects}
                  lang={lang}
                  teacherDisplayName={effectiveProfile.displayName}
                  schoolName={effectiveProfile.schoolName}
                  isDemoSession={isDemoSession}
                  allowPublicSharing={platformSettings.allowPublicSharing}
                  onProjectUpdated={(updated) => {
                    setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
                  }}
                  onOpenProject={(proj, tab) => openProject(proj, tab || 'hub')}
                  onGoSignIn={() => navigateToHash('#/login')}
                />
              </Suspense>
            ) : section === 'messages' ? (
              <Suspense fallback={<LazyFallback isRtl={isRtl} />}>
                <GroupMessagesCenter
                  uid={effectiveProfile.uid}
                  displayName={effectiveProfile.displayName}
                  schoolName={effectiveProfile.schoolName}
                  isAdmin={isAdmin}
                  emailVerified={emailVerifiedFlag}
                  isDemoSession={isDemoSession}
                  lang={lang}
                  onOpenAdminEmailMessaging={
                    isAdmin ? () => handleNavClick('admin') : undefined
                  }
                />
              </Suspense>
            ) : section === 'invite' ? (
              <Suspense fallback={<LazyFallback isRtl={isRtl} />}>
                <InviteColleaguesView
                  lang={lang}
                  teacherName={effectiveProfile.displayName}
                  schoolName={effectiveProfile.schoolName}
                />
              </Suspense>
            ) : section === 'calendar' ? (
              <div className="space-y-6">
                <Suspense fallback={<LazyFallback isRtl={isRtl} />}>
                  <TeacherInteractiveCalendar
                    projects={projects}
                    lang={lang}
                    onScheduleLesson={handleScheduleLessonFromCalendar}
                    onBatchScheduleLessons={handleBatchScheduleLessonsFromCalendar}
                    onOpenLessonPlan={(proj) => openProject(proj, 'plan')}
                  />
                </Suspense>
              </div>
            ) : section === 'lesson-bank' ? (
              <Suspense fallback={<LazyFallback isRtl={isRtl} />}>
                <SmartLessonBankArchive
                  projects={projects}
                  lang={lang}
                  onOpenProject={(proj, tab) => openProject(proj, tab || 'hub')}
                  onStartNewLessonWithNotes={(notesText) => {
                    setPendingUploadFiles([]);
                    setPendingInitialNotes(notesText);
                    setWizardInitialMode('detailed');
                    navigateToHash('#/new-project');
                  }}
                />
              </Suspense>
            ) : (
              /* Dashboard, Library, Presentations, and Interactive Lessons Views */
              <div className="space-y-6 sm:space-y-8">
                {/* Mobile & Tablet Compact Summary Stats Strip */}
                {section === 'dashboard' && (
                  <DashboardHeaderStatsWidget
                    variant="strip"
                    lang={lang}
                    totalLessons={effectiveProjectsCount}
                    completedPresentations={completedPresentationsCount}
                    totalQuestions={allQuestionsCount}
                    onNavigate={(target) => handleNavClick(target)}
                  />
                )}
                {/* Simplified Home Page Direct PDF Upload Hero */}
                {section === 'dashboard' && (
                  <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
                    {/* Direct PDF Dropzone right on Home Page */}
                    <div className="hero-upload-card-enter lg:col-span-8 app-surface-card rounded-2xl p-4 sm:p-7 flex flex-col justify-between gap-4 sm:gap-5 transition-colors min-w-0">
                      <div className="space-y-2 sm:space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                          <p className="text-xs font-bold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]">
                            {isRtl ? `أهلًا بك، ${effectiveProfile.displayName}` : `Welcome back, ${effectiveProfile.displayName}`}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                            <span>{isRtl ? 'آخر تحديث:' : 'Updated:'}</span>
                            <time dateTime={SITE_LAST_UPDATED_ISO} className="font-mono-num">
                              {formatSiteLastUpdated(lang)}
                            </time>
                            <span aria-hidden="true">·</span>
                            <button
                              type="button"
                              onClick={() => setShowLatestUpdates((prev) => !prev)}
                              className="font-bold text-[#0B1F3A] dark:text-[var(--brand-accent)] hover:underline whitespace-nowrap"
                            >
                              {showLatestUpdates
                                ? isRtl
                                  ? 'إخفاء'
                                  : 'Hide'
                                : isRtl
                                ? 'ما الجديد؟'
                                : "What's new"}
                            </button>
                          </div>
                        </div>

                        {showLatestUpdates && (
                          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-[#F4F6FA] dark:bg-slate-950/60 px-3.5 sm:px-4 py-3 space-y-1.5">
                            <p className="text-xs font-bold text-[#0B1F3A] dark:text-white">
                              {isRtl ? 'أبرز التحديثات الأخيرة في المنصة' : 'Latest Platform Updates'}
                            </p>
                            <ol className="space-y-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                              {LATEST_SITE_UPDATES.map((note, idx) => (
                                <li key={note.id} className="flex items-start gap-2">
                                  <span className="font-mono-num font-bold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)] shrink-0">
                                    0{idx + 1}.
                                  </span>
                                  <span>{isRtl ? note.ar : note.en}</span>
                                </li>
                              ))}
                            </ol>
                          </div>
                        )}

                        <h1 className="text-lg sm:text-[1.6rem] font-extrabold text-[#0B1F3A] dark:text-white leading-snug">
                          {isRtl
                            ? 'ابدأ تحضير درسك القادم بسهولة ووضوح'
                            : 'Start Preparing Your Next Lesson Effortlessly'}
                        </h1>
                        <p className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
                          {isRtl
                            ? 'ارفع ملف الدرس أو صوّر صفحات الكتاب ليجهز لك التحضير الرسمي، العرض التقديمي، الأنشطة التفاعلية، وبنك الأسئلة في مساحة واحدة منظّمة.'
                            : 'Upload a lesson file or textbook pages to generate your official plan, slide deck, interactive activities, and question bank in one calm workspace.'}
                        </p>
                      </div>

                      <input
                        ref={homeFileInputRef}
                        type="file"
                        accept="application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/*,text/plain,.pdf,.docx,.png,.jpg,.jpeg,.jfif,.webp,.heic,.heif,.gif,.bmp,.avif,.txt,.md"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          const picked = e.target.files ? Array.from(e.target.files) : [];
                          e.target.value = '';
                          void handleHomeFileSelect(picked);
                        }}
                      />
                      <input
                        ref={homeGalleryInputRef}
                        type="file"
                        accept="image/*"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          const picked = e.target.files ? Array.from(e.target.files) : [];
                          e.target.value = '';
                          void handleHomeFileSelect(picked);
                        }}
                      />
                      <input
                        ref={homeCameraInputRef}
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                        onChange={(e) => {
                          const picked = e.target.files ? Array.from(e.target.files) : [];
                          e.target.value = '';
                          void handleHomeFileSelect(picked);
                        }}
                      />

                      <div
                        data-tour="quick-prep"
                        data-drag-over={homeDragOver ? 'true' : undefined}
                        role="button"
                        tabIndex={0}
                        onClick={() => homeFileInputRef.current?.click()}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            homeFileInputRef.current?.click();
                          }
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          setHomeDragOver(true);
                        }}
                        onDragLeave={() => setHomeDragOver(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setHomeDragOver(false);
                          void handleHomeFileSelect(e.dataTransfer.files);
                        }}
                        className={`hero-upload-dropzone group rounded-2xl border-2 border-dashed p-4 sm:p-6 text-center cursor-pointer transition-all duration-200 flex flex-col items-center justify-center gap-2.5 sm:gap-3 ${
                          homeDragOver
                            ? 'border-[var(--brand-accent-strong)] bg-[var(--brand-accent-soft)] scale-[1.005]'
                            : 'border-slate-300/90 dark:border-slate-700 bg-[#F8FAFD] dark:bg-slate-950/50 hover:border-[#C6A253] hover:bg-[#FCFBF7] dark:hover:bg-slate-900/90'
                        }`}
                      >
                        <div className="hero-upload-icon-pulse w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-[var(--brand-primary)] text-[var(--brand-accent)] flex items-center justify-center shadow-sm">
                          <Upload className="w-5 h-5 transition-transform duration-300 group-hover:-translate-y-0.5 motion-reduce:transition-none" />
                        </div>
                        <div className="space-y-1">
                          <p className="text-[13.5px] sm:text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100">
                            {isRtl
                              ? 'انقر لاختيار ملف الدرس (PDF أو Word) أو اسحب الصفحات هنا'
                              : 'Tap to pick a lesson file (PDF/Word) or drag pages here'}
                          </p>
                          <p className="text-[11px] sm:text-[11.5px] text-slate-500 dark:text-slate-400">
                            {isRtl
                              ? 'PDF · Word (.docx) · صور صفحات الكتاب (JPG / PNG / HEIC) · حتى 20MB'
                              : 'Supports PDF, Word (.docx), and textbook photos (JPG / PNG / HEIC) up to 20MB'}
                          </p>
                        </div>
                      </div>

                      {/* Flexible 1-tap upload shortcuts (Photo Gallery + Direct Camera) */}
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => homeCameraInputRef.current?.click()}
                          className="flex items-center justify-center gap-2 px-3 sm:px-3.5 py-3 sm:py-2.5 min-h-[48px] sm:min-h-[44px] rounded-xl bg-[#FAF5E8]/80 dark:bg-slate-800/80 border border-[#C6A253]/55 text-[#0B1F3A] dark:text-slate-100 text-xs font-extrabold hover:border-[#C6A253] hover:bg-[#FAF5E8] dark:hover:bg-slate-800 active:scale-[0.98] transition-all touch-manipulation cursor-pointer"
                        >
                          <Camera className="w-4 h-4 text-[#9E782B] dark:text-[#D8BA75] shrink-0" />
                          <span className="truncate">{isRtl ? 'تصوير الكتاب' : 'Take Photo'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => homeGalleryInputRef.current?.click()}
                          className="flex items-center justify-center gap-2 px-3 sm:px-3.5 py-3 sm:py-2.5 min-h-[48px] sm:min-h-[44px] rounded-xl bg-[#F4F6FA] dark:bg-slate-800/80 border border-slate-200/90 dark:border-slate-700 text-[#0B1F3A] dark:text-slate-100 text-xs font-extrabold hover:border-[#C6A253] hover:bg-white dark:hover:bg-slate-800 active:scale-[0.98] transition-all touch-manipulation cursor-pointer"
                        >
                          <ImageIcon className="w-4 h-4 text-[var(--brand-primary)] dark:text-[var(--brand-accent)] shrink-0" />
                          <span className="truncate">{isRtl ? 'معرض الصور (10)' : 'Gallery (up to 10)'}</span>
                        </button>
                      </div>

                      {/* Quick-Notes Notepad Widget for Immediate Lesson Thoughts */}
                      <HeroQuickNotesWidget
                        lang={lang}
                        value={heroQuickNotes}
                        onChange={handleHeroQuickNotesChange}
                        onStartLessonFromNotes={(notesText) => {
                          setPendingUploadFiles([]);
                          setPendingInitialNotes(notesText);
                          setWizardInitialMode('detailed');
                          navigateToHash(sectionToHash('new'));
                        }}
                      />

                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-xs">
                        <span className="text-slate-500 dark:text-slate-400">
                          {isRtl ? 'تفضّل لصق النص يدويًا أو تخصيص كل الإعدادات؟' : 'Prefer pasting text or custom settings?'}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setPendingUploadFiles([]);
                            if (heroQuickNotes.trim()) {
                              setPendingInitialNotes(heroQuickNotes.trim());
                            }
                            setWizardInitialMode('detailed');
                            navigateToHash(sectionToHash('new'));
                          }}
                          className="w-full sm:w-auto inline-flex items-center justify-center min-h-[44px] sm:min-h-0 px-4 sm:px-0 py-2.5 sm:py-0 rounded-xl sm:rounded-none border border-slate-200 dark:border-slate-700 sm:border-0 bg-slate-50 dark:bg-slate-800/70 sm:bg-transparent font-extrabold text-[#0B1F3A] dark:text-[var(--brand-accent)] sm:hover:underline active:scale-[0.98] transition-all whitespace-nowrap touch-manipulation cursor-pointer"
                        >
                          {isRtl ? 'فتح الإعداد المفصّل ←' : 'Open Detailed Setup →'}
                        </button>
                      </div>
                    </div>

                    {/* Calm Summary & Quick Resume Card */}
                    <div className="lg:col-span-4 bg-gradient-to-br from-[var(--brand-primary)] via-[#10294B] to-[#08172D] text-white rounded-2xl p-4 sm:p-6 flex flex-col justify-between gap-4 sm:gap-5 relative overflow-hidden shadow-md">
                      <img
                        src={heroShiaTeacherImg}
                        alt={copy.brandFull}
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 w-full h-full object-cover object-top opacity-12 pointer-events-none"
                      />
                      <div className="relative z-10 space-y-2.5 sm:space-y-3">
                        <p className="text-[11px] font-bold text-[var(--brand-accent)] tracking-wide">
                          {isRtl ? 'ملخص مكتبتك التعليمية' : 'Your Teaching Library'}
                        </p>
                        <div className="grid grid-cols-3 gap-2 sm:gap-2.5 text-center">
                          <div className="bg-white/[0.07] backdrop-blur-[2px] rounded-xl p-2.5 sm:p-3 border border-white/10">
                            <p className="text-xl sm:text-2xl font-extrabold font-mono-num tabular-nums text-white">{effectiveProjectsCount}</p>
                            <p className="text-[11px] text-slate-300 mt-0.5">{isRtl ? 'الدروس' : 'Lessons'}</p>
                          </div>
                          <div className="bg-white/[0.07] backdrop-blur-[2px] rounded-xl p-2.5 sm:p-3 border border-white/10">
                            <p className="text-xl sm:text-2xl font-extrabold font-mono-num tabular-nums text-white">{totalSlidesCount}</p>
                            <p className="text-[11px] text-slate-300 mt-0.5">{isRtl ? 'الشرائح' : 'Slides'}</p>
                          </div>
                          <div className="bg-white/[0.07] backdrop-blur-[2px] rounded-xl p-2.5 sm:p-3 border border-white/10">
                            <p className="text-xl sm:text-2xl font-extrabold font-mono-num tabular-nums text-[var(--brand-accent)]">{allQuestionsCount}</p>
                            <p className="text-[11px] text-slate-300 mt-0.5">{isRtl ? 'الأسئلة' : 'Questions'}</p>
                          </div>
                        </div>
                      </div>

                      {projects[0] ? (
                        <div className="relative z-10 space-y-3 pt-3.5 sm:pt-4 border-t border-white/12">
                          <div>
                            <p className="text-[11px] font-semibold text-[var(--brand-accent)]">
                              {isRtl ? 'متابعة آخر درس مفتوح' : 'Continue Latest Lesson'}
                            </p>
                            <p className="text-sm font-bold text-white truncate mt-1">{projects[0].title}</p>
                            <p className="text-[11px] text-slate-300/90 truncate mt-0.5">
                              {[projects[0].subject, projects[0].grade].filter(Boolean).join(' · ')}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => openProject(projects[0], 'hub')}
                            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 sm:py-2.5 min-h-[48px] sm:min-h-[44px] rounded-xl bg-[var(--brand-accent)] text-[#0B1F3A] text-xs sm:text-[13px] font-extrabold hover:bg-[#E4C987] active:scale-[0.98] transition-all whitespace-nowrap shadow-xs touch-manipulation cursor-pointer"
                          >
                            <LayoutGrid className="w-4 h-4 shrink-0" />
                            <span>{isRtl ? 'فتح بوابة آخر درس' : 'Open Latest Lesson Hub'}</span>
                          </button>
                        </div>
                      ) : (
                        <div className="relative z-10 pt-4 border-t border-white/12 text-xs text-slate-300 leading-relaxed">
                          {isRtl
                            ? 'ابدأ برفع أول درس PDF وستُحفظ جميع دروسك ومخرجاتك هنا تلقائيًا.'
                            : 'Upload your first PDF lesson and all deliverables will appear here.'}
                        </div>
                      )}
                    </div>
                  </section>
                )}

                {/* Fast Teacher Launch Strip: Voice-to-Lesson Prep, Approved Curriculum & Direct Activity Report PDF */}
                {section === 'dashboard' && (
                  <section className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-3.5">
                    <button
                      type="button"
                      onClick={() => setVoicePrepOpen(true)}
                      className="min-h-[76px] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 sm:px-5 py-4 flex items-center justify-between gap-3 text-start hover:border-[var(--brand-accent-strong)] active:scale-[0.99] transition-all touch-manipulation cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-11 h-11 rounded-xl bg-[#0B1F3A] text-[#C6A253] flex items-center justify-center shrink-0">
                          <Mic className="w-5 h-5" />
                        </span>
                        <div className="min-w-0">
                          <h2 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white leading-snug">
                            {isRtl ? 'التحضير الصوتي السريع' : 'Voice-to-Lesson Quick Prep'}
                          </h2>
                          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 sm:truncate mt-0.5 leading-relaxed">
                            {isRtl
                              ? 'أملِ فكرة درسك بصوتك وحوّلها فوراً لمسودة نشطة'
                              : 'Dictate your lesson ideas into a structured draft'}
                          </p>
                        </div>
                      </div>
                      <span className="px-2.5 py-1.5 rounded-lg bg-[#FAF5E8] dark:bg-slate-800 text-xs font-extrabold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)] shrink-0 whitespace-nowrap">
                        {isRtl ? 'ابدأ الإملاء' : 'Start'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setApprovedCurriculumOpen(true)}
                      className="min-h-[76px] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 sm:px-5 py-4 flex items-center justify-between gap-3 text-start hover:border-[var(--brand-accent-strong)] active:scale-[0.99] transition-all touch-manipulation cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-11 h-11 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
                          <BookOpenCheck className="w-5 h-5" />
                        </span>
                        <div className="min-w-0">
                          <h2 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white leading-snug">
                            {isRtl ? 'مكتبة المناهج المعتمدة إشرافياً' : 'Approved Curriculum Library'}
                          </h2>
                          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 sm:truncate mt-0.5 leading-relaxed">
                            {isRtl
                              ? 'تصفّح الدروس النموذجية واستنسخها بنقرة واحدة'
                              : 'Browse supervisor-approved lessons & clone in 1 click'}
                          </p>
                        </div>
                      </div>
                      <span className="px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-xs font-extrabold text-emerald-700 dark:text-emerald-400 shrink-0 whitespace-nowrap">
                        {isRtl ? 'استعراض' : 'Explore'}
                      </span>
                    </button>

                    <div className="min-h-[76px] rounded-2xl border border-[#C6A253]/55 dark:border-[#C6A253]/40 bg-gradient-to-br from-[#FFFDF7] to-white dark:from-slate-900 dark:to-slate-900 px-4 sm:px-5 py-4 sm:py-3.5 flex flex-col justify-between gap-3 sm:gap-2.5">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-11 h-11 sm:w-10 sm:h-10 rounded-xl bg-[#9E782B] text-white flex items-center justify-center shrink-0 shadow-xs">
                            {exportingActivityPdf ? (
                              <Loader2 className="w-5 h-5 animate-spin" />
                            ) : (
                              <FileDown className="w-5 h-5" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <h2 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white leading-snug">
                              {isRtl ? 'تقرير الأنشطة (PDF)' : 'Activity Report (PDF)'}
                            </h2>
                            <p className="text-xs sm:text-[11.5px] text-slate-500 dark:text-slate-400 line-clamp-2 sm:truncate mt-0.5 leading-relaxed">
                              {isRtl
                                ? 'تصدير مباشر للأنشطة التفاعلية وسجل العمل'
                                : 'Direct PDF export of activities & edit log'}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={(projects.length === 0 && collaboratedProjects.length === 0) || exportingActivityPdf}
                          onClick={() => void handleExportActivityReportPdf()}
                          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 sm:gap-1.5 px-4 sm:px-3 py-2.5 sm:py-2 min-h-[44px] sm:min-h-[38px] rounded-xl bg-[#0B1F3A] text-white text-xs font-extrabold hover:bg-[#132E52] active:scale-[0.98] transition-all whitespace-nowrap shrink-0 touch-manipulation cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          {exportingActivityPdf ? (
                            <Loader2 className="w-4 h-4 sm:w-3.5 sm:h-3.5 animate-spin text-[#E5C67E]" />
                          ) : (
                            <FileDown className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#E5C67E]" />
                          )}
                          <span>
                            {exportingActivityPdf
                              ? isRtl
                                ? 'جارٍ التصدير...'
                                : 'Exporting...'
                              : isRtl
                              ? 'تصدير PDF'
                              : 'Export PDF'}
                          </span>
                        </button>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          {isRtl ? 'النطاق الزمني:' : 'Timeframe:'}
                        </span>
                        <div className="grid grid-cols-3 sm:inline-flex items-center gap-1.5 sm:gap-1 w-full sm:w-auto">
                          {(
                            [
                              { id: 'all', ar: 'الكل', en: 'All' },
                              { id: '30d', ar: '30 يومًا', en: '30d' },
                              { id: '7d', ar: '7 أيام', en: '7d' },
                            ] as const
                          ).map((opt) => {
                            const active = activityReportPeriod === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setActivityReportPeriod(opt.id)}
                                className={`min-h-[38px] sm:min-h-0 px-2.5 sm:px-2 py-1.5 sm:py-0.5 rounded-lg sm:rounded-md text-xs sm:text-[11px] font-bold active:scale-[0.97] transition-all touch-manipulation cursor-pointer ${
                                  active
                                    ? 'bg-[#FAF5E8] dark:bg-[#C6A253]/20 text-[#0B1F3A] dark:text-[#E5C67E] border border-[#C6A253]/70'
                                    : 'bg-slate-50 dark:bg-slate-800/50 sm:bg-transparent text-slate-600 dark:text-slate-400 hover:text-[#0B1F3A] dark:hover:text-slate-200 border border-slate-200/70 dark:border-slate-700/60 sm:border-transparent'
                                }`}
                              >
                                {isRtl ? opt.ar : opt.en}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </section>
                )}

                {/* Admin Platform Updates & Private Messages Inbox for Participating Teachers */}
                {section === 'dashboard' && !isDemoSession && user && emailVerifiedFlag && (
                  <Suspense fallback={null}>
                    <TeacherMessagesInboxBanner
                      uid={user.uid}
                      lang={lang}
                      isDemoSession={isDemoSession}
                      onOpenMessagesCenter={() => handleNavClick('messages')}
                    />
                  </Suspense>
                )}

                {/* Home Page: Upgraded Module Cards with Micro-Animations & Quick Content Previews */}
                {section === 'dashboard' && focusedHomeProject && focusedHomeReadiness && (
                  <HomeModuleCardsGrid
                    lang={lang}
                    focusedProject={focusedHomeProject}
                    projects={projects}
                    readiness={focusedHomeReadiness}
                    isGenerating={homeGenerating}
                    generatingModuleId={homeGeneratingModuleId}
                    generatingLabel={homeGeneratingLabel}
                    canDirectGenerate={!isDemoSession && isOnline}
                    isOnline={isOnline}
                    teacherName={effectiveProfile.displayName}
                    schoolName={effectiveProfile.schoolName || ''}
                    onSelectFocusedProject={setFocusedHomeProjectId}
                    onOpenModule={(proj, modId) => openProject(proj, modId)}
                    onEnsureFullProject={async (proj) => {
                      const hydrated = await hydrateProjectsBatch([proj]);
                      return hydrated[0] || proj;
                    }}
                    onNotify={(msg) => pushLiveAdminUpdateToast({ title: msg })}
                    onGenerateModule={handleGenerateModuleFromHome}
                    onGenerateAllMissing={handleGenerateAllMissingFromHome}
                  />
                )}

                {/* Progressive Disclosure Toggle for Secondary Studios, Calendar, Community Feed & Analytics */}
                {section === 'dashboard' && (
                  <div className="space-y-5">
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 sm:px-5 py-4 sm:py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                          {isRtl
                            ? 'الاستوديوهات المتقدمة والتقويم ومجتمع المعلّمين والتحليلات'
                            : 'Advanced Studios, Calendar, Community Feed & Analytics'}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                          {isRtl
                            ? 'أظهر أو أخفِ الأدوات المساندة للحفاظ على واجهة بداية هادئة وسريعة.'
                            : 'Expand or collapse secondary widgets to keep your dashboard calm and focused.'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowAdvancedDashboard((v) => !v)}
                        className="w-full sm:w-auto min-h-[46px] sm:min-h-[40px] inline-flex items-center justify-center gap-2 sm:gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-extrabold text-[#0B1F3A] dark:text-white hover:border-[var(--brand-accent-strong)] active:scale-[0.98] transition-all whitespace-nowrap shrink-0 touch-manipulation cursor-pointer"
                      >
                        {showAdvancedDashboard ? (
                          <>
                            <ChevronUp className="w-4 h-4 shrink-0" />
                            <span>{isRtl ? 'إخفاء الأدوات المتقدمة' : 'Hide Advanced Tools'}</span>
                          </>
                        ) : (
                          <>
                            <ChevronDown className="w-4 h-4 shrink-0" />
                            <span>{isRtl ? 'عرض الأدوات والتقويم والتحليلات' : 'Show Tools & Analytics'}</span>
                          </>
                        )}
                      </button>
                    </div>

                    {showAdvancedDashboard && (
                      <div className="space-y-5">
                        {/* Visual Daily AI Usage Meter & Remaining Lessons by Plan Tier */}
                        <DailyAiUsageWidget
                          uid={effectiveProfile.uid}
                          planTier={effectiveProfile.planTier}
                          totalHistoricalGenerations={effectiveProfile.aiGenerationsCount || 0}
                          projects={projects}
                          lang={lang}
                          isDemoMode={isDemoSession}
                          onStartNewLesson={() => handleNavClick('new')}
                          onOpenSettings={() => handleNavClick('settings')}
                        />

                        {/* Latest 3 Lessons Produced by Teachers Across the Platform */}
                        <Suspense fallback={null}>
                          <RecentTeacherLessonsFeed
                            lang={lang}
                            currentUid={user?.uid || null}
                            isAdmin={isAdmin}
                            isDemoSession={isDemoSession}
                            fallbackProjects={projects}
                            onOpenOwnProject={(projId, previewProj) => {
                              const match =
                                projects.find((p) => p.id === projId) ||
                                collaboratedProjects.find((p) => p.id === projId);
                              if (match) {
                                openProject(match, 'hub', previewProj);
                                return;
                              }

                              recentlyCreatedProjectIdsRef.current.set(projId, Date.now());
                              const openToken = workspaceOpenGuardRef.current.begin(projId);
                              void preloadProjectWorkspace();
                              setWorkspaceTab('hub');
                              setFocusedHomeProjectId(projId);
                              setMobileMenuOpen(false);
                              setQuickSearchOpen(false);
                              setActiveProject(previewProj);
                              if (typeof window !== 'undefined') {
                                window.scrollTo({ top: 0, behavior: 'auto' });
                              }
                              if (!user || isDemoSession) {
                                return;
                              }
                              void fetchFullLessonProjectById(projId, previewProj.ownerId || user.uid)
                                .then((fullProj) => {
                                  if (!fullProj) return;
                                  if (fullProj.ownerId === user.uid) {
                                    setProjects((prev) =>
                                      prev.some((p) => p.id === fullProj.id)
                                        ? prev.map((p) => (p.id === fullProj.id ? fullProj : p))
                                        : [fullProj, ...prev]
                                    );
                                  }
                                  if (!workspaceOpenGuardRef.current.isCurrent(openToken, projId)) return;
                                  setActiveProject(fullProj);
                                })
                                .catch(() => {
                                  // Keep already-opened preview project intact
                                });
                            }}
                            onCloneLesson={(previewProj) => {
                              setAdaptSourceProject(previewProj);
                            }}
                          />
                        </Suspense>

                        {/* Interactive Drag-and-Drop Teacher Calendar Synced with Task Reminder */}
                        <Suspense fallback={null}>
                          <TeacherInteractiveCalendar
                            projects={projects}
                            lang={lang}
                            onScheduleLesson={handleScheduleLessonFromCalendar}
                            onBatchScheduleLessons={handleBatchScheduleLessonsFromCalendar}
                            onOpenLessonPlan={(proj) => openProject(proj, 'plan')}
                          />
                        </Suspense>

                        {/* Dashboard Monthly Activity Overview Charts */}
                        <Suspense fallback={null}>
                          <ActivityOverviewWidget
                            projects={projects}
                            lang={lang}
                            onStartNewLesson={() => handleNavClick('new')}
                            onOpenDetailedAnalytics={() => setAnalyticsModalOpen(true)}
                          />
                        </Suspense>
                      </div>
                    )}
                  </div>
                )}

                {/* Dashboard Gateway Card to Moved Executed Projects Hub */}
                {section === 'dashboard' && (
                  <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 flex flex-wrap items-center justify-between gap-4 transition-colors">
                    <div className="flex items-start gap-3 sm:gap-3.5 min-w-0">
                      <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-[#0B1F3A] text-[#D8BA75] flex items-center justify-center shrink-0">
                        <FolderKanban className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h2 className="text-sm sm:text-base font-extrabold text-[#0B1F3A] dark:text-white flex flex-wrap items-center gap-2">
                          <span>{isRtl ? 'كل الدروس والمشاريع المنفذة' : 'All Executed Lessons & Projects'}</span>
                          <span className="px-2 py-0.5 rounded-md bg-[#F8F3E6] dark:bg-slate-800 text-xs font-mono-num font-bold text-[#0B1F3A] dark:text-[#D8BA75]">
                            {effectiveProjectsCount + collaboratedProjects.length}
                          </span>
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xl leading-relaxed">
                          {isRtl
                            ? 'تم نقل جميع دروسك المحضّرة ودروس العمل الجماعي والمجلدات والتصنيفات (خطط الدروس، العروض، المسابقات، الاختبارات، الألعاب) إلى خانة «المشاريع المنفذة» لتنظيم أسهل ووصول أسرع.'
                            : 'All your prepared lessons, collaborative projects, folders, and categorized deliverables are now organized inside the Executed Projects section.'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleNavClick('executed-projects')}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] sm:min-h-0 rounded-xl bg-[var(--brand-primary)] text-white text-xs sm:text-sm font-extrabold hover:bg-[var(--brand-primary-hover)] active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer shrink-0"
                    >
                      <FolderKanban className="w-4 h-4 text-[var(--brand-accent)]" />
                      <span>{isRtl ? 'فتح خانة المشاريع المنفذة' : 'Open Executed Projects'}</span>
                    </button>
                  </section>
                )}

                {/* All Executed Lessons + Collaborative Lessons (Moved into Executed Projects / Filtered Views) */}
                {section !== 'dashboard' && (() => {
                  const executedLessonsManagement = (
                    <>
                      {/* Shared Collaborative Lessons (Real-Time Co-Editing with Colleagues) */}
                      {collaboratedProjects.length > 0 && (
                        <section className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900/70 rounded-xl overflow-hidden transition-colors">
                          <div className="px-6 py-4 border-b border-emerald-100 dark:border-emerald-900/50 flex flex-wrap items-center justify-between gap-2 bg-emerald-50/40 dark:bg-emerald-950/20">
                            <div>
                              <h2 className="text-base font-bold text-[#0B1F3A] dark:text-white flex items-center gap-2">
                                <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                                <span>{isRtl ? 'دروس العمل الجماعي المشتركة معي' : 'Shared Collaborative Lessons'}</span>
                              </h2>
                              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                {isRtl
                                  ? 'دروس انضممت إليها مع زملائك للتعديل المباشر في الوقت الفعلي عبر Firestore.'
                                  : 'Lessons you joined with colleagues for real-time collaborative editing via Firestore.'}
                              </p>
                            </div>
                            <span className="text-xs font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                              {isRtl ? `${collaboratedProjects.length} درس مشترك` : `${collaboratedProjects.length} shared`}
                            </span>
                          </div>
                          <div className="p-3 sm:p-4 space-y-2.5 bg-emerald-50/20 dark:bg-slate-950/30">
                            {collaboratedProjects.map((cProj) => (
                              <div
                                key={cProj.id}
                                onMouseEnter={() => prefetchProjectForWorkspace(cProj)}
                                className="lesson-library-card-row group rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-white dark:bg-slate-900/90 hover:border-emerald-400 dark:hover:border-emerald-600 px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-4"
                              >
                                <div className="min-w-0">
                                  <div className="text-sm font-extrabold text-[#0B1F3A] dark:text-white truncate">
                                    {cProj.title}
                                  </div>
                                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                                    <span>{cProj.subject}</span>
                                    {cProj.grade && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span>{cProj.grade}</span>
                                      </>
                                    )}
                                    <span aria-hidden="true">·</span>
                                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                      {isRtl ? 'عمل جماعي مباشر' : 'Live Co-Editing'}
                                    </span>
                                    {cProj.lastEditedBy?.displayName && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span>
                                          {isRtl ? 'آخر تعديل:' : 'Last edit:'} {cProj.lastEditedBy.displayName}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onPointerDown={() => prefetchProjectForWorkspace(cProj)}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openProject(cProj, 'hub');
                                  }}
                                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  <Users className="w-3.5 h-3.5" />
                                  <span>{isRtl ? 'فتح في مساحة العمل' : 'Open in Workspace'}</span>
                                </button>
                              </div>
                            ))}
                          </div>
                        </section>
                      )}

                      {/* Calm Projects List (All Executed Lessons) */}
                      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden transition-colors">
                        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3">
                          <div>
                            <h2 className="text-base font-bold text-[#0B1F3A] dark:text-white">
                              {section === 'presentations'
                                ? copy.nav.presentations
                                : section === 'interactive'
                                ? copy.nav.interactive
                                : isRtl
                                ? 'كل الدروس المنفذة'
                                : 'All Executed Lessons'}
                            </h2>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              {isRtl
                                ? 'انقر على أي درس لفتحه فورًا في مساحة العمل مع جميع مكوناته وأدوات المجلدات والتصدير والمشاركة.'
                                : 'Click any executed lesson to open it immediately in the workspace with folders, exports, and sharing.'}
                            </p>
                          </div>

                    <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 w-full sm:w-auto">
                      <div className="relative w-full sm:w-56">
                        <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder={isRtl ? 'بحث في الدروس...' : 'Search lessons...'}
                          className="w-full min-h-[44px] sm:min-h-0 ps-9 pe-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[var(--brand-primary)]"
                        />
                      </div>

                      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0 sm:flex-wrap sm:overflow-visible">
                      <button
                        type="button"
                        disabled={projects.length === 0}
                        onClick={() => setSummariesPdfModalOpen(true)}
                        className="inline-flex items-center gap-1.5 min-h-[42px] sm:min-h-0 px-3 py-2 rounded-lg border border-emerald-300 dark:border-emerald-700/80 bg-[#EDF7F0] dark:bg-emerald-950/40 text-[#14532D] dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-xs font-bold transition-colors whitespace-nowrap shrink-0 disabled:opacity-45"
                      >
                        <FileDown className="w-3.5 h-3.5" />
                        <span>
                          {isRtl ? 'تصدير ملخصات الدروس (PDF)' : 'Export Summaries PDF'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={visibleProjects.length === 0 || exportingExcel}
                        onClick={() => void handleExportCurrentLessonsExcel()}
                        title={
                          isRtl
                            ? 'تصدير قائمة الدروس الحالية بالكامل في ملف Excel (.xlsx) منسّق مع تفاصيل المعلم والصف وورقة ملخص الصفوف'
                            : 'Export the entire current lessons list as a formatted Excel (.xlsx) spreadsheet with teacher and grade details'
                        }
                        className="inline-flex items-center gap-1.5 min-h-[42px] sm:min-h-0 px-3 py-2 rounded-lg border border-teal-300 dark:border-teal-700/80 bg-teal-50/90 dark:bg-teal-950/40 text-teal-900 dark:text-teal-200 hover:bg-teal-100 dark:hover:bg-teal-900/50 text-xs font-bold transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
                      >
                        {exportingExcel ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <FileSpreadsheet className="w-3.5 h-3.5 text-teal-700 dark:text-teal-300" />
                        )}
                        <span>
                          {exportingExcel
                            ? isRtl
                              ? 'جارٍ تصدير Excel...'
                              : 'Exporting Excel...'
                            : isRtl
                            ? `تصدير Excel (${visibleProjects.length})`
                            : `Export Excel (${visibleProjects.length})`}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleNavClick('lesson-bank')}
                        className="inline-flex items-center gap-1.5 min-h-[42px] sm:min-h-0 px-3 py-2 rounded-lg border border-cyan-200 dark:border-cyan-800/70 bg-cyan-50/70 dark:bg-cyan-950/30 text-cyan-800 dark:text-cyan-300 hover:bg-cyan-100/80 dark:hover:bg-cyan-900/40 text-xs font-bold transition-colors whitespace-nowrap shrink-0"
                      >
                        <Archive className="w-3.5 h-3.5" />
                        <span>{isRtl ? 'بحث بالشاهد أو الآية' : 'Search by Quote/Verse'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={visibleProjects.length === 0}
                        onClick={() => {
                          setBulkSelectMode((prev) => {
                            const next = !prev;
                            if (!next) {
                              setSelectedLibraryIds({});
                              setBulkStatusMessage(null);
                            }
                            return next;
                          });
                        }}
                        className={`inline-flex items-center gap-1.5 min-h-[42px] sm:min-h-0 px-3 py-2 rounded-lg border text-xs font-bold transition-colors whitespace-nowrap shrink-0 disabled:opacity-45 ${
                          bulkSelectMode
                            ? 'border-[#0B1F3A] bg-[#0B1F3A] text-white'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-[var(--brand-accent-strong)]'
                        }`}
                      >
                        <CheckSquare className={`w-3.5 h-3.5 ${bulkSelectMode ? 'text-[#E5C67E]' : 'text-[var(--brand-accent-strong)]'}`} />
                        <span>
                          {bulkSelectMode
                            ? isRtl
                              ? `محدد (${selectedLibraryProjects.length})`
                              : `Selected (${selectedLibraryProjects.length})`
                            : isRtl
                            ? 'تحديد متعدد'
                            : 'Select Multiple'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowHomeFilters((prev) => !prev)}
                        className={`inline-flex items-center gap-1.5 min-h-[42px] sm:min-h-0 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          showHomeFilters || stageFilter !== 'all' || gradeFilter !== 'all' || semesterFilter !== 'all' || groupByGrade
                            ? 'border-[var(--brand-accent-strong)] bg-[var(--brand-accent-soft)] text-[#0B1F3A] dark:text-white'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                        }`}
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
                        <span>{isRtl ? 'تصفية وترتيب' : 'Filter'}</span>
                        <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${showHomeFilters ? 'rotate-180' : ''}`} />
                      </button>
                      </div>
                    </div>
                  </div>

                  {/* Multi-select Bulk Actions Bar */}
                  {bulkSelectMode && (
                    <LessonLibraryBulkBar
                      lang={lang}
                      selectedProjects={selectedLibraryProjects}
                      totalVisibleCount={visibleProjects.length}
                      folders={lessonFolders}
                      isDemoSession={isDemoSession}
                      allowPublicSharing={platformSettings.allowPublicSharing}
                      busyAction={bulkActionBusy}
                      statusMessage={bulkStatusMessage}
                      onSelectAllVisible={handleSelectAllVisibleLibrary}
                      onClearSelection={handleClearLibrarySelection}
                      onExitBulkMode={handleExitBulkMode}
                      onMoveToFolder={handleBulkMoveToFolder}
                      onBulkToggleShare={handleBulkToggleShareLinks}
                      onOpenBulkQrBadges={() => setBulkQrModalOpen(true)}
                      onExportSelectedSummariesPdf={() => {
                        setSummariesPdfOverrideProjects(selectedLibraryProjects);
                        setSummariesPdfModalOpen(true);
                      }}
                      onBulkDelete={handleBulkDeleteSelected}
                    />
                  )}

                  {/* Smart Lesson Folders & Auto-Classification Bar */}
                  <SmartLessonFoldersBar
                    lang={lang}
                    folders={lessonFolders}
                    projects={projects}
                    selectedFolderId={folderFilter}
                    onSelectFolder={setFolderFilter}
                    onCreateFolder={handleCreateFolder}
                    onUpdateFolder={handleUpdateFolder}
                    onDeleteFolder={handleDeleteFolder}
                    onSmartAutoClassify={handleSmartAutoClassify}
                    busy={folderBusy}
                    notice={folderNotice}
                    onDismissNotice={() => setFolderNotice('')}
                  />

                  {/* Collapsible Stage / Grade / Semester Filter Strip */}
                  {(showHomeFilters ||
                    stageFilter !== 'all' ||
                    gradeFilter !== 'all' ||
                    semesterFilter !== 'all' ||
                    groupByGrade) && (
                    <div className="px-6 py-3 bg-[#F7F9FC] dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setStageFilter('all');
                            setGradeFilter('all');
                          }}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                            stageFilter === 'all'
                              ? 'bg-[var(--brand-primary)] text-white'
                              : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[var(--brand-accent-strong)]'
                          }`}
                        >
                          <Folder className={`w-3.5 h-3.5 ${stageFilter === 'all' ? 'text-[var(--brand-accent)]' : 'text-[var(--brand-accent-strong)]'}`} />
                          <span>{isRtl ? 'كل المراحل' : 'All Stages'}</span>
                          <span className="font-mono-num text-[11px] opacity-80">({stageCounts.all})</span>
                        </button>

                        {CURRICULUM_STAGES.map((st) => {
                          const active = stageFilter === st.id;
                          return (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() => {
                                setStageFilter(st.id);
                                setGradeFilter('all');
                              }}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                                active
                                  ? 'bg-[var(--brand-primary)] text-white'
                                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[var(--brand-accent-strong)]'
                              }`}
                            >
                              <span>{isRtl ? st.labelAr.replace('المرحلة ', '') : st.labelEn}</span>
                              <span className="font-mono-num text-[11px] opacity-75">({stageCounts[st.id]})</span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={gradeFilter}
                          onChange={(e) => setGradeFilter(e.target.value)}
                          aria-label={isRtl ? 'تصفية حسب الصف الدراسي' : 'Filter by grade'}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200"
                        >
                          <option value="all">{isRtl ? 'كل الصفوف' : 'All Grades'}</option>
                          {availableGrades.map((g) => (
                            <option key={g} value={g}>
                              {g}
                            </option>
                          ))}
                        </select>

                        <select
                          value={semesterFilter}
                          onChange={(e) => setSemesterFilter(e.target.value as 'all' | 'first' | 'second' | 'third')}
                          aria-label={isRtl ? 'تصفية حسب الفصل الدراسي' : 'Filter by semester'}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200"
                        >
                          <option value="all">{isRtl ? 'كل الفصول' : 'All Terms'}</option>
                          {SEMESTERS_LIST.map((sem) => (
                            <option key={sem.id} value={sem.id}>
                              {isRtl ? sem.labelAr : sem.labelEn}
                            </option>
                          ))}
                        </select>

                        <div className="flex items-center p-0.5 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
                          <button
                            type="button"
                            onClick={() => startLibraryTransition(() => setGroupByGrade(false))}
                            className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold transition-colors ${
                              !groupByGrade ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
                            }`}
                            title={isRtl ? 'عرض قائمة' : 'List View'}
                          >
                            <List className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">{isRtl ? 'قائمة' : 'List'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => startLibraryTransition(() => setGroupByGrade(true))}
                            className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold transition-colors ${
                              groupByGrade ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
                            }`}
                            title={isRtl ? 'تجميع حسب الصف' : 'Group by Grade'}
                          >
                            <Folder className="w-3.5 h-3.5 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
                            <span className="hidden sm:inline">{isRtl ? 'مجلدات الصفوف' : 'Grade Folders'}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {(() => {
                    libraryRowHandlersRef.current = {
                      prefetch: prefetchProjectForWorkspace,
                      toggleSelect: toggleLibraryProjectSelection,
                      openProject,
                      generateSummary: (p) => void handleGenerateExecutiveSummaryForProject(p),
                      openAudio: openAudioBriefingForProject,
                      assignFolder: (p, fid) => void handleAssignProjectFolder(p, fid),
                      openQr: openQrModalForProject,
                      openShare: openShareModalForProject,
                      openAdapt: openAdaptModalForProject,
                      confirmDelete: (p) => void handleDeleteProject(p),
                    };
                    const rowTargetTab: WorkspaceTab =
                      section === 'presentations'
                        ? 'presentation'
                        : section === 'interactive'
                        ? 'interactive'
                        : 'hub';

                    if (loadingProjects) {
                      return (
                        <div className="p-8 space-y-3">
                          {[1, 2, 3].map((n) => (
                            <div key={n} className="h-12 bg-slate-100 dark:bg-slate-800 rounded-lg animate-pulse" />
                          ))}
                        </div>
                      );
                    }

                    if (visibleProjects.length === 0) {
                      return (
                        <div className="p-12 text-center space-y-4">
                          <BookOpen className="w-8 h-8 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)] mx-auto" />
                          <div>
                            <p className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
                              {isRtl ? 'لا توجد مشاريع مطابقة بعد' : 'No matching projects yet'}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                              {isRtl
                                ? 'ابدأ برفع ملف درس PDF أو صور صفحات الكتاب لتحويلها إلى حصة تعليمية متكاملة.'
                                : 'Upload a lesson PDF or images to build your first complete lesson package.'}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleNavClick('new')}
                            className="px-5 py-2.5 rounded-lg bg-[var(--brand-primary)] text-white text-xs font-bold hover:bg-[var(--brand-primary-hover)]"
                          >
                            {copy.nav.newProject}
                          </button>
                        </div>
                      );
                    }

                    if (groupByGrade) {
                      return (
                        <div className="divide-y divide-slate-200 dark:divide-slate-800">
                          {slicedGroupedByGrade.groups.map(({ groupKey, totalCount, items }) => (
                            <div key={groupKey}>
                              <div className="px-6 py-2.5 bg-[#FFFDF8] dark:bg-slate-950/60 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                  <FolderOpen className="w-4 h-4 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
                                  <span className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
                                    {groupKey}
                                  </span>
                                </div>
                                <span className="text-[11px] font-mono-num font-bold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]">
                                  {items.length < totalCount
                                    ? `${items.length} / ${totalCount}`
                                    : totalCount}{' '}
                                  {isRtl ? 'دروس' : 'lessons'}
                                </span>
                              </div>
                              <div className="p-3 sm:p-4 space-y-2.5 bg-[#F8FAFD]/60 dark:bg-slate-950/35">
                                {items.map((proj) => (
                                  <LessonLibraryRowCard
                                    key={proj.id}
                                    project={proj}
                                    lang={lang}
                                    minutesLabel={copy.common.minutes}
                                    deleteLabel={copy.common.delete}
                                    targetTab={rowTargetTab}
                                    assignedFolder={proj.folderId ? folderById.get(proj.folderId) : undefined}
                                    lessonFolders={lessonFolders}
                                    bulkSelectMode={bulkSelectMode}
                                    isSelected={Boolean(selectedLibraryIds[proj.id])}
                                    isFocused={focusedHomeProjectId === proj.id}
                                    isGeneratingSummary={generatingSummaryProjectId === proj.id}
                                    canGenerateAiSummary={!isDemoSession && isOnline && !proj.isDemoSample}
                                    showGrade={false}
                                    showDeleteAction={false}
                                    isConfirmingDelete={false}
                                    onPrefetch={stableLibraryPrefetch}
                                    onToggleSelect={stableLibraryToggleSelect}
                                    onOpenProject={stableLibraryOpenProject}
                                    onGenerateAiSummary={stableLibraryGenerateSummary}
                                    onOpenAudioBriefing={stableLibraryOpenAudio}
                                    onAssignFolder={stableLibraryAssignFolder}
                                    onOpenQr={stableLibraryOpenQr}
                                    onOpenShare={stableLibraryOpenShare}
                                    onOpenAdapt={stableLibraryOpenAdapt}
                                    onRequestDelete={setConfirmDeleteId}
                                    onConfirmDelete={stableLibraryConfirmDelete}
                                  />
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      );
                    }

                    return (
                      <div className="p-3 sm:p-4 space-y-2.5 bg-[#F8FAFD]/60 dark:bg-slate-950/35">
                        {visibleProjects.slice(0, libraryRenderLimit).map((proj) => (
                          <LessonLibraryRowCard
                            key={proj.id}
                            project={proj}
                            lang={lang}
                            minutesLabel={copy.common.minutes}
                            deleteLabel={copy.common.delete}
                            targetTab={rowTargetTab}
                            assignedFolder={proj.folderId ? folderById.get(proj.folderId) : undefined}
                            lessonFolders={lessonFolders}
                            bulkSelectMode={bulkSelectMode}
                            isSelected={Boolean(selectedLibraryIds[proj.id])}
                            isFocused={focusedHomeProjectId === proj.id}
                            isGeneratingSummary={generatingSummaryProjectId === proj.id}
                            canGenerateAiSummary={!isDemoSession && isOnline && !proj.isDemoSample}
                            showGrade={true}
                            showDeleteAction={!isDemoSession && !proj.isDemoSample}
                            isConfirmingDelete={confirmDeleteId === proj.id}
                            onPrefetch={stableLibraryPrefetch}
                            onToggleSelect={stableLibraryToggleSelect}
                            onOpenProject={stableLibraryOpenProject}
                            onGenerateAiSummary={stableLibraryGenerateSummary}
                            onOpenAudioBriefing={stableLibraryOpenAudio}
                            onAssignFolder={stableLibraryAssignFolder}
                            onOpenQr={stableLibraryOpenQr}
                            onOpenShare={stableLibraryOpenShare}
                            onOpenAdapt={stableLibraryOpenAdapt}
                            onRequestDelete={setConfirmDeleteId}
                            onConfirmDelete={stableLibraryConfirmDelete}
                          />
                        ))}
                      </div>
                    );
                  })()}

                  {/* Progressive local reveal sentinel + manual reveal button (0 Firestore reads) */}
                  {hasMoreLocalLessonsToReveal && (
                    <div
                      ref={libraryRevealSentinelRef}
                      className="px-6 py-3 border-t border-slate-100 dark:border-slate-800 bg-[#FAFBFD] dark:bg-slate-950/30 flex flex-wrap items-center justify-center gap-3"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          startLibraryTransition(() =>
                            setLibraryRenderLimit((n) => n + libraryBatchSize)
                          )
                        }
                        className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-white hover:border-[var(--brand-accent-strong)] transition-colors cursor-pointer"
                      >
                        <ChevronDown className="w-3.5 h-3.5 text-[var(--brand-accent-strong)]" />
                        <span>
                          {isRtl
                            ? `عرض المزيد من الدروس المحمّلة (${visibleProjects.length - libraryRenderLimit} متبقٍ)`
                            : `Show More Loaded Lessons (${visibleProjects.length - libraryRenderLimit} left)`}
                        </span>
                      </button>
                    </div>
                  )}

                  {!isDemoSession && user && (hasMoreProjects || projects.length > PROJECTS_PAGE_SIZE) && (
                    <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-[#FAFBFD] dark:bg-slate-950/40 flex flex-wrap items-center justify-between gap-3">
                      <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                        {isRtl
                          ? `تم تحميل ${projects.length} من أصل ${effectiveProjectsCount} درسًا — مكتبة دروس غير محدودة (موفّرة للباقة المجانية)`
                          : `Loaded ${projects.length} of ${effectiveProjectsCount} lessons — Unlimited library (Free-Tier optimized)`}
                      </p>
                      {hasMoreProjects && (
                        <button
                          type="button"
                          disabled={loadingMoreProjects}
                          onClick={() => void handleLoadMoreProjects()}
                          className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--brand-primary)] text-white text-xs font-bold hover:bg-[var(--brand-primary-hover)] disabled:opacity-60 transition-colors whitespace-nowrap"
                        >
                          {loadingMoreProjects ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
                          )}
                          <span>
                            {loadingMoreProjects
                              ? isRtl
                                ? 'جارٍ تحميل المزيد...'
                                : 'Loading more...'
                              : isRtl
                              ? `تحميل المزيد (+${PROJECTS_PAGE_SIZE} درس)`
                              : `Load More (+${PROJECTS_PAGE_SIZE} lessons)`}
                          </span>
                        </button>
                      )}
                    </div>
                  )}
                </section>
                    </>
                  );

                  if (section === 'executed-projects' || section === 'library') {
                    return (
                      <Suspense fallback={<LazyFallback isRtl={isRtl} />}>
                        <ExecutedProjectsHub
                          projects={projects}
                          collaboratedProjects={collaboratedProjects}
                          totalLessonsCount={effectiveProjectsCount + collaboratedProjects.length}
                          hasMoreProjects={Boolean(!isDemoSession && user && hasMoreProjects)}
                          loadingMoreProjects={loadingMoreProjects}
                          onLoadMoreProjects={() => void handleLoadMoreProjects()}
                          lang={lang}
                          activeProjectId={focusedHomeProjectId}
                          onPrefetchProject={prefetchProjectForWorkspace}
                          onOpenProject={(proj, tab) => openProject(proj, tab || 'hub')}
                          onCreateProjectWithOutputs={(outputs) => {
                            setPendingUploadFiles([]);
                            setPendingInitialNotes('');
                            setPendingRequestedOutputs(outputs);
                            setWizardInitialMode('quick');
                            navigateToHash('#/new-project');
                          }}
                          onOpenAnalytics={() => setAnalyticsModalOpen(true)}
                          onExportExcel={(list, label) => void handleExportCurrentLessonsExcel(list, label)}
                          exportingExcel={exportingExcel}
                          allLessonsSection={executedLessonsManagement}
                        />
                      </Suspense>
                    );
                  }

                  return executedLessonsManagement;
                })()}

                {section === 'dashboard' && (
                  <footer className="pt-2 pb-1 border-t border-slate-200/80 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>
                      {isRtl
                        ? 'المعلّم الذكي – SMART TEACHER AI'
                        : 'SMART TEACHER AI'}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span>{isRtl ? 'آخر تحديث للموقع:' : 'Last site update:'}</span>
                      <time dateTime={SITE_LAST_UPDATED_ISO} className="font-mono-num font-semibold text-slate-600 dark:text-slate-300">
                        {formatSiteLastUpdated(lang)}
                      </time>
                    </div>
                  </footer>
                )}
              </div>
            )}
          </main>
        </div>
      </div>

      {showOnboardingTour && (
        <Suspense fallback={null}>
          <OnboardingTour
            isOpen={showOnboardingTour}
            lang={lang}
            onRequestMobileMenu={setMobileMenuOpen}
            onClose={() => {
              if (user) {
                markOnboardingTourCompleted(user.uid);
                if (emailVerifiedFlag) {
                  void updateTeacherProfile(user.uid, { onboardingCompleted: true }).catch(() => {});
                }
              }
              setShowOnboardingTour(false);
            }}
          />
        </Suspense>
      )}

      {adaptSourceProject && (
        <Suspense fallback={null}>
          <DuplicateAdaptModal
            isOpen={Boolean(adaptSourceProject)}
            onClose={() => setAdaptSourceProject(null)}
            sourceProject={adaptSourceProject}
            language={lang}
            ownerId={user ? user.uid : 'demo'}
            isDemoMode={isDemoSession}
            onCreated={(created) => {
              setProjects((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
              setAdaptSourceProject(null);
              openProject(created, 'hub');
            }}
          />
        </Suspense>
      )}

      {shareModalProject && (
        <Suspense fallback={null}>
          <QuickShareLessonModal
            project={shareModalProject}
            lang={lang}
            teacherDisplayName={effectiveProfile.displayName}
            isDemoSession={isDemoSession}
            allowPublicSharing={platformSettings.allowPublicSharing}
            onClose={() => setShareModalProjectId(null)}
            onProjectUpdated={(updated) => {
              setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
              if (activeProject?.id === updated.id) setActiveProject(updated);
            }}
            onOpenFullShareTab={(proj) => openProject(proj, 'history')}
            onOpenQrExportModal={(proj) => setQrExportProjectId(proj.id)}
            onGoSignIn={() => navigateToHash('#/login')}
          />
        </Suspense>
      )}

      {qrExportProject && (
        <Suspense fallback={null}>
          <StudentQrExportModal
            open={Boolean(qrExportProject)}
            project={qrExportProject}
            lang={lang}
            teacherDisplayName={effectiveProfile.displayName}
            schoolName={effectiveProfile.schoolName}
            isDemoSession={isDemoSession}
            allowPublicSharing={platformSettings.allowPublicSharing}
            onClose={() => setQrExportProjectId(null)}
            onProjectUpdated={(updated) => {
              setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
              if (activeProject?.id === updated.id) setActiveProject(updated);
            }}
            onGoSignIn={() => navigateToHash('#/login')}
          />
        </Suspense>
      )}

      {audioBriefingProject && (
        <Suspense fallback={null}>
          <LessonAudioBriefingModal
            project={audioBriefingProject}
            lang={lang}
            initialMode="prep_plan"
            isDemoMode={isDemoSession}
            isOnline={isOnline}
            onClose={() => setAudioBriefingProjectId(null)}
          />
        </Suspense>
      )}

      {quickSearchOpen && (
        <Suspense fallback={null}>
          <GlobalQuickSearchModal
            open={quickSearchOpen}
            lang={lang}
            projects={projects}
            folders={lessonFolders}
            isAdmin={isAdmin}
            activeProject={activeProject}
            onClose={() => setQuickSearchOpen(false)}
            onOpenProject={(proj, tab) => openProject(proj, tab || 'hub')}
            onSwitchActiveProjectTab={(tab) => {
              if (activeProject) {
                setWorkspaceTab(tab);
              }
            }}
            onSelectFolder={(folderId) => {
              setFolderFilter(folderId);
              handleNavClick('library');
            }}
            onNavigateSection={(sec) => handleNavClick(sec as NavSection)}
          />
        </Suspense>
      )}

      {voicePrepOpen && (
        <Suspense fallback={null}>
          <VoiceToLessonModal
            open={voicePrepOpen}
            lang={lang}
            onClose={() => setVoicePrepOpen(false)}
            onCreateFromBlueprint={async (bp) => {
              const nowIso = new Date().toISOString();
              const newId = `proj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
              const ownerId = user?.uid || effectiveProfile.uid || 'demo';
              const newProj: LessonProject = {
                id: newId,
                ownerId,
                title: bp.suggestedTitle,
                subject: bp.suggestedSubject || (isRtl ? 'التربية الدينية' : 'General Studies'),
                stage: isRtl ? 'التعليم الأساسي' : 'General Stage',
                grade: bp.suggestedGrade || (isRtl ? 'عام' : 'General'),
                semester: isRtl ? 'الفصل الأول' : 'Term 1',
                durationMinutes: bp.durationMinutes || 45,
                studentLevel: isRtl ? 'متوسط' : 'Intermediate',
                language: lang,
                lessonType: isRtl ? 'درس تفاعلي' : 'Interactive Lesson',
                requestedSlides: 8,
                interactivityLevel: 'medium',
                teachingStyle: isRtl ? 'التعلّم النشط' : 'Active Learning',
                status: 'ready',
                designConfig: {
                  templateId: 'royal_navy',
                  primaryColor: '#0B1F3A',
                  accentColor: '#C6A253',
                  backgroundColor: '#F8FAFC',
                  textColor: '#0B1F3A',
                  fontFamily: 'Cairo',
                  fontSize: 'standard',
                  slideDensity: 'balanced',
                  imageStyle: 'editorial',
                  motionLevel: 'subtle',
                  visualTone: 'formal',
                },
                isShared: false,
                revisionCount: 1,
                createdAt: nowIso,
                updatedAt: nowIso,
                analysis: {
                  suggestedTitle: bp.suggestedTitle,
                  suggestedSubject: bp.suggestedSubject || (isRtl ? 'التربية الدينية' : 'General Studies'),
                  suggestedStage: isRtl ? 'التعليم الأساسي' : 'General Stage',
                  suggestedGrade: bp.suggestedGrade || (isRtl ? 'عام' : 'General'),
                  suggestedLessonType: isRtl ? 'درس تفاعلي' : 'Interactive Lesson',
                  isReligiousSubject: /دين|إسلام|قرآن|فقه|سيرة|عقيدة/i.test(bp.suggestedSubject || bp.suggestedTitle),
                  sourceTypeDetected: 'text_document',
                  summary: bp.summary,
                  pageCountEstimate: 1,
                  unreadablePages: [],
                  unreadablePagesReport: '',
                  mainIdeas: bp.objectives.map((obj, idx) => ({
                    title: obj,
                    details: bp.teachingSteps[idx]?.description || bp.summary,
                    pageRef: '1',
                  })),
                  concepts: bp.keyConcepts.map((term) => ({
                    term,
                    definition: bp.summary,
                    pageRef: '1',
                    origin: 'ai_suggestion',
                  })),
                  examples: [],
                  sourceQuestions: [],
                  quotes: [],
                  suggestedObjectives: bp.objectives,
                  sourceVerificationNote: isRtl ? 'مسودة مولّدة من الإملاء الصوتي للمعلّم' : 'Draft generated from teacher voice dictation',
                },
                lessonPlan: {
                  objectives: bp.objectives.map((t, i) => ({
                    id: `obj_${i + 1}`,
                    domain: i === 0 ? 'cognitive' : i === 1 ? 'skill' : 'affective',
                    text: t,
                    origin: 'ai_suggestion',
                  })),
                  warmUp: {
                    hook: bp.warmupIdea,
                    minutes: 5,
                    teacherPrompt: bp.warmupIdea,
                    origin: 'ai_suggestion',
                  },
                  priorKnowledge: {
                    questions: bp.quickFormativeQuestions.slice(0, 2).map((q) => q.question),
                    connectionNote: bp.summary,
                  },
                  contentStages: bp.teachingSteps.map((s, i) => ({
                    id: `stage_${i + 1}`,
                    title: s.stepTitle,
                    summary: s.description,
                    keyPoints: [s.description],
                    pageRef: '1',
                    origin: 'ai_suggestion',
                  })),
                  timeline: bp.teachingSteps.map((s, i) => ({
                    id: `step_${i + 1}`,
                    phase: s.stepTitle,
                    minutes: s.minutes,
                    teacherRole: s.description,
                    studentRole: isRtl ? 'مشاركة نشطة وتطبيق تعاوني' : 'Active participation & practice',
                    strategy: isRtl ? 'التعلّم النشط' : 'Active Learning',
                  })),
                  strategies: [isRtl ? 'العصف الذهني' : 'Brainstorming', isRtl ? 'التعلّم التعاوني' : 'Collaborative Learning'],
                  activities: bp.teachingSteps.map((s, i) => ({
                    id: `act_${i + 1}`,
                    title: s.stepTitle,
                    mode: i % 2 === 0 ? 'group' : 'pairs',
                    minutes: Math.max(5, Math.min(15, s.minutes || 8)),
                    instructions: s.description,
                    expectedOutcome: isRtl ? 'إتقان المفهوم والتطبيق العملي' : 'Concept mastery and applied practice',
                    origin: 'ai_suggestion',
                  })),
                  realLifeApplications: [bp.summary],
                  criticalQuestions: bp.quickFormativeQuestions.map((q) => ({
                    question: q.question,
                    expectedInsight: q.expectedAnswer,
                    origin: 'ai_suggestion',
                  })),
                  formativeAssessment: bp.quickFormativeQuestions.map((q) => q.question),
                  summativeAssessment: [isRtl ? 'تلخيص سريع لأهم مفاهيم الدرس' : 'Brief closing recap'],
                  homework: {
                    optional: false,
                    task: isRtl ? 'تطبيق عملي قصير حول فكرة الدرس' : 'Short applied reflection task',
                    estimatedMinutes: 10,
                  },
                },
                questionBank: bp.quickFormativeQuestions.map((q, i) => ({
                  id: `vq_${i + 1}`,
                  type: 'short_answer',
                  bloomLevel: 'understand',
                  difficulty: 'medium',
                  question: q.question,
                  answer: q.expectedAnswer,
                  explanation: q.expectedAnswer,
                  origin: 'ai_suggestion',
                })),
              };
              if (user && !isDemoSession && isOnline && user.emailVerified) {
                try {
                  await createProjectInCloud(newProj);
                } catch {
                  // Fallback to local state if cloud save fails
                }
              }
              recentlyCreatedProjectIdsRef.current.set(newProj.id, Date.now());
              setFocusedHomeProjectId(newProj.id);
              setProjects((prev) => {
                const next = [newProj, ...prev];
                if (user?.uid) saveProjectsOfflineCache(user.uid, next);
                return next;
              });
              openProject(newProj, 'plan');
            }}
          />
        </Suspense>
      )}

      {approvedCurriculumOpen && (
        <Suspense fallback={null}>
          <ApprovedCurriculumModal
            open={approvedCurriculumOpen}
            lang={lang}
            isAdmin={isAdmin}
            currentUid={user?.uid || null}
            currentTeacherName={effectiveProfile.displayName}
            currentSchoolName={effectiveProfile.schoolName}
            teacherProjects={projects}
            onClose={() => setApprovedCurriculumOpen(false)}
            onCloneLesson={async (item) => {
              const nowIso = new Date().toISOString();
              const newId = `proj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
              const ownerId = user?.uid || effectiveProfile.uid || 'demo';
              const cloned: LessonProject = {
                id: newId,
                ownerId,
                title: item.title,
                subject: item.subject,
                stage: item.stage || (isRtl ? 'التعليم الأساسي' : 'General Stage'),
                grade: item.grade || (isRtl ? 'عام' : 'General'),
                semester: item.semester || (isRtl ? 'الفصل الأول' : 'Term 1'),
                durationMinutes: item.durationMinutes || 45,
                studentLevel: isRtl ? 'متوسط' : 'Intermediate',
                language: item.language || lang,
                lessonType: isRtl ? 'درس نموذجي معتمد' : 'Approved Model Lesson',
                requestedSlides: item.presentation?.slides?.length || 10,
                interactivityLevel: 'high',
                teachingStyle: isRtl ? 'التعلّم النشط' : 'Active Learning',
                status: 'ready',
                designConfig: {
                  templateId: 'royal_navy',
                  primaryColor: '#0B1F3A',
                  accentColor: '#C6A253',
                  backgroundColor: '#F8FAFC',
                  textColor: '#0B1F3A',
                  fontFamily: 'Cairo',
                  fontSize: 'standard',
                  slideDensity: 'balanced',
                  imageStyle: 'editorial',
                  motionLevel: 'subtle',
                  visualTone: 'formal',
                },
                isShared: false,
                revisionCount: 1,
                createdAt: nowIso,
                updatedAt: nowIso,
                analysis: item.summary
                  ? {
                      suggestedTitle: item.title,
                      suggestedSubject: item.subject,
                      suggestedStage: item.stage || (isRtl ? 'التعليم الأساسي' : 'General Stage'),
                      suggestedGrade: item.grade || (isRtl ? 'عام' : 'General'),
                      suggestedLessonType: isRtl ? 'درس نموذجي معتمد' : 'Approved Model Lesson',
                      isReligiousSubject: /دين|إسلام|قرآن|فقه|سيرة|عقيدة/i.test(item.subject || item.title),
                      summary: item.summary,
                      pageCountEstimate: 1,
                      unreadablePages: [],
                      unreadablePagesReport: '',
                      mainIdeas: (item.lessonPlan?.objectives || []).map((o) => ({
                        title: o.text,
                        details: item.summary || o.text,
                        pageRef: o.pageRef || '1',
                      })),
                      concepts: [],
                      examples: [],
                      sourceQuestions: [],
                      quotes: [],
                      suggestedObjectives: (item.lessonPlan?.objectives || []).map((o) => o.text),
                      sourceVerificationNote: isRtl ? 'مستنسخ من مكتبة المناهج المعتمدة إشرافياً' : 'Cloned from the Approved Curriculum Library',
                    }
                  : undefined,
                lessonPlan: item.lessonPlan,
                presentation: item.presentation,
                interactiveLesson: item.interactiveLesson,
                questionBank: item.questionBank,
              };
              if (user && !isDemoSession && isOnline && user.emailVerified) {
                try {
                  await createProjectInCloud(cloned);
                } catch {
                  // Keep locally accessible if cloud write fails
                }
              }
              recentlyCreatedProjectIdsRef.current.set(cloned.id, Date.now());
              setFocusedHomeProjectId(cloned.id);
              setProjects((prev) => {
                const next = [cloned, ...prev];
                if (user?.uid) saveProjectsOfflineCache(user.uid, next);
                return next;
              });
              openProject(cloned, 'hub');
            }}
          />
        </Suspense>
      )}

      {summariesPdfModalOpen && (
        <Suspense fallback={null}>
          <LessonSummariesPdfModal
            open={summariesPdfModalOpen}
            allProjects={projects}
            filteredProjects={summariesPdfOverrideProjects || visibleProjects}
            folders={lessonFolders}
            activeFilterLabel={
              summariesPdfOverrideProjects
                ? isRtl
                  ? `الدروس المحددة (${summariesPdfOverrideProjects.length})`
                  : `Selected Lessons (${summariesPdfOverrideProjects.length})`
                : folderFilter !== SMART_FOLDER_ALL
                ? lessonFolders.find((f) => f.id === folderFilter)?.name ||
                  (folderFilter === SMART_FOLDER_UNFILED
                    ? isRtl
                      ? 'دروس غير مصنّفة'
                      : 'Unfiled Lessons'
                    : folderFilter === SMART_FOLDER_INCOMPLETE
                    ? isRtl
                      ? 'دروس قيد الاستكمال'
                      : 'Incomplete Lessons'
                    : folderFilter === SMART_FOLDER_UPCOMING
                    ? isRtl
                      ? 'الدروس القادمة'
                      : 'Upcoming Lessons'
                    : undefined)
                : gradeFilter !== 'all'
                ? gradeFilter
                : undefined
            }
            lang={lang}
            teacherName={effectiveProfile.displayName}
            schoolName={effectiveProfile.schoolName}
            schoolLogoUrl={effectiveProfile.schoolLogoDataUrl}
            onExportSuccess={(res) => {
              pushExportConfirmToast(
                isRtl
                  ? 'تم تصدير تقرير ملخصات الدروس إلى PDF بنجاح'
                  : 'Lesson Summaries Exported to PDF',
                isRtl
                  ? `شمل التقرير ${res.lessonsCount} درسًا (${res.pageCount} صفحات) — حُفظ الملف باسم ${res.filename} في مجلد التنزيلات جاهزًا للطباعة أو المشاركة.`
                  : `Included ${res.lessonsCount} ${res.lessonsCount === 1 ? 'lesson' : 'lessons'} (${res.pageCount} ${res.pageCount === 1 ? 'page' : 'pages'}) — saved as ${res.filename} in your Downloads folder, ready to print or share.`
              );
            }}
            onClose={() => {
              setSummariesPdfModalOpen(false);
              setSummariesPdfOverrideProjects(null);
            }}
          />
        </Suspense>
      )}

      {bulkQrModalOpen && (
        <Suspense fallback={null}>
          <BulkQrBadgesModal
            open={bulkQrModalOpen}
            projects={selectedLibraryProjects.length > 0 ? selectedLibraryProjects : visibleProjects}
            selectionMode={selectedLibraryProjects.length > 0 ? 'selected' : 'all'}
            lang={lang}
            teacherDisplayName={effectiveProfile.displayName}
            schoolName={effectiveProfile.schoolName}
            isDemoSession={isDemoSession}
            allowPublicSharing={platformSettings.allowPublicSharing}
            onClose={() => setBulkQrModalOpen(false)}
            onProjectUpdated={(updated) => {
              setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
              if (activeProject?.id === updated.id) {
                setActiveProject(updated);
              }
            }}
            onGoSignIn={() => {
              setBulkQrModalOpen(false);
              navigateToHash('#/login');
            }}
          />
        </Suspense>
      )}

      {analyticsModalOpen && (
        <Suspense fallback={null}>
          <ExecutedLessonsAnalyticsModal
            open={analyticsModalOpen}
            projects={[...projects, ...collaboratedProjects]}
            lang={lang}
            onClose={() => setAnalyticsModalOpen(false)}
            onHydrateProjects={hydrateProjectsBatch}
            onOpenProject={(proj, tab) => openProject(proj, tab || 'hub')}
          />
        </Suspense>
      )}

      <AdminBroadcastNotifier
        uid={emailVerifiedFlag ? user?.uid || null : null}
        isDemoSession={isDemoSession || !emailVerifiedFlag}
        lang={lang}
        onOpenMessages={(targetTab) => {
          try {
            window.sessionStorage.setItem('smart_teacher_messages_target_tab', targetTab);
          } catch {
            // Ignore sessionStorage errors
          }
          window.dispatchEvent(
            new CustomEvent('smartteacher:messages-switch-tab', { detail: { tab: targetTab } })
          );
          setActiveProject(null);
          navigateToHash('#/messages');
        }}
        onLiveBroadcastArrived={(item) => {
          // Automatically open the latest admin update on the teacher's page without refresh
          // whenever the teacher is not actively editing an open lesson or creating a new lesson.
          const isActivelyEditing =
            Boolean(activeProjectRef.current) ||
            activeSectionRef.current === 'new' ||
            activeSectionRef.current === 'admin';
          if (!isActivelyEditing) {
            try {
              window.sessionStorage.setItem('smart_teacher_messages_target_tab', item.source);
            } catch {
              // Ignore sessionStorage errors
            }
            window.dispatchEvent(
              new CustomEvent('smartteacher:messages-switch-tab', { detail: { tab: item.source } })
            );
            navigateToHash('#/messages');
            pushLiveAdminUpdateToast({
              title:
                lang === 'ar'
                  ? 'تم فتح آخر تحديث من إدارة المنصة تلقائيًا'
                  : 'Opened latest Admin update automatically',
              detail: item.subject,
            });
          }
        }}
      />
      <SiteAppearanceDrawer
        open={appearanceDrawerOpen}
        onClose={() => setAppearanceDrawerOpen(false)}
        appearance={appearance}
        onChange={setAppearance}
        lang={lang}
      />
      <ScrollToTopButton lang={lang} />
    </div>
  );
}

export default function App() {
  const [lang, setLang] = useState<AppLanguage>('ar');
  return (
    <ErrorBoundary>
      <SmartTeacherPlatform lang={lang} setLang={setLang} />
      <GlobalErrorFeedbackBanner lang={lang} />
    </ErrorBoundary>
  );
}
