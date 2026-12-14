import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { QueryDocumentSnapshot } from 'firebase/firestore';
import {
  Activity,
  Archive,
  CheckCircle2,
  ExternalLink,
  Eye,
  FolderKanban,
  KeyRound,
  Link2Off,
  Loader2,
  Lock,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings2,
  Shield,
  ShieldAlert,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  DEFAULT_PLATFORM_SETTINGS,
  fetchAdminTotalProjectsCount,
  fetchProjectsPageAdmin,
  grantAdminRole,
  PRIMARY_ADMIN_EMAIL,
  revokeAdminRole,
  savePlatformSettings,
  subscribeAdminsList,
  subscribeAllTeacherProfiles,
  subscribeTeacherDirectory,
} from '../services/adminService';
import {
  deleteProjectFromCloud,
  setProjectArchiveStatus,
  toggleProjectShareLink,
} from '../services/projectService';
import {
  formatPresenceLastSeen,
  isPresenceActiveNow,
  subscribeSitePresenceAdmin,
} from '../services/sitePresenceService';
import { syncRecentCommunityLesson } from '../services/recentLessonsService';
import { apiFetchAdminTeachersDailyQuotas } from '../services/apiClient';
import { extractProjectCreatedDateKey, getLocalDateKey } from '../services/aiUsageService';
import type {
  AdminRecord,
  AppLanguage,
  LessonProject,
  PlatformSettings,
  ProjectStatus,
  SitePresenceRecord,
  TeacherDirectoryEntry,
  TeacherProfile,
} from '../types/lesson';
import type { WorkspaceTab } from './ProjectWorkspace';
import { AdminTeacherManagement } from './AdminTeacherManagement';
import { AdminFirestoreQuotaMonitor } from './AdminFirestoreQuotaMonitor';
import { AdminTeacherMessagingPanel } from './AdminTeacherMessagingPanel';
import { CommunityLessonPreviewModal } from './CommunityLessonPreviewModal';

interface AdminDashboardProps {
  lang: AppLanguage;
  adminUid: string;
  adminEmail: string;
  adminName?: string;
  platformSettings: PlatformSettings;
  onPlatformSettingsUpdated: (settings: PlatformSettings) => void;
  onOpenProject: (project: LessonProject, tab?: WorkspaceTab) => void;
}

type AdminTab = 'online' | 'teachers' | 'messages' | 'projects' | 'policies' | 'admins';

function formatSectionLabel(section: string, lang: AppLanguage): string {
  const isRtl = lang === 'ar';
  const map: Record<string, { ar: string; en: string }> = {
    dashboard: { ar: 'لوحة التحكم الرئيسية', en: 'Main Dashboard' },
    workspace: { ar: 'مساحة عمل الدرس', en: 'Lesson Workspace' },
    new: { ar: 'إنشاء درس جديد', en: 'New Lesson Wizard' },
    library: { ar: 'مكتبة الدروس', en: 'Lesson Library' },
    presentations: { ar: 'العروض التقديمية', en: 'Presentations' },
    interactive: { ar: 'الدروس التفاعلية', en: 'Interactive Lessons' },
    questions: { ar: 'بنك الأسئلة', en: 'Question Bank' },
    downloads: { ar: 'مركز النتائج والتنزيلات', en: 'Results & Downloads' },
    messages: { ar: 'الرسائل الجماعية', en: 'Group Messages' },
    planner: { ar: 'الخطة السنوية', en: 'Annual Planner' },
    settings: { ar: 'إعدادات الحساب', en: 'Account Settings' },
    admin: { ar: 'لوحة المدير', en: 'Admin Console' },
  };
  const found = map[section];
  return found ? (isRtl ? found.ar : found.en) : section;
}

function formatDate(ts: unknown, lang: AppLanguage): string {
  if (!ts) return lang === 'ar' ? 'حديثًا' : 'Recent';
  if (typeof ts === 'object' && ts !== null && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate().toLocaleDateString(lang === 'ar' ? 'ar-SA' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }
  return lang === 'ar' ? 'حديثًا' : 'Recent';
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  lang,
  adminUid,
  adminEmail,
  adminName,
  platformSettings,
  onPlatformSettingsUpdated,
  onOpenProject,
}) => {
  const isRtl = lang === 'ar';
  const [activeTab, setActiveTab] = useState<AdminTab>('teachers');

  // Live Firestore admin collections
  const [directory, setDirectory] = useState<TeacherDirectoryEntry[]>([]);
  const [users, setUsers] = useState<TeacherProfile[]>([]);
  const [allProjects, setAllProjects] = useState<LessonProject[]>([]);
  const [totalPlatformProjectsCount, setTotalPlatformProjectsCount] = useState<number | null>(null);
  const [projectsCursor, setProjectsCursor] = useState<QueryDocumentSnapshot | null>(null);
  const [hasMoreProjects, setHasMoreProjects] = useState(false);
  const [loadingProjectsPage, setLoadingProjectsPage] = useState(false);
  const [projectsLoadedOnce, setProjectsLoadedOnce] = useState(false);
  const [adminsList, setAdminsList] = useState<AdminRecord[]>([]);
  const [sitePresence, setSitePresence] = useState<SitePresenceRecord[]>([]);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const [onlineSearch, setOnlineSearch] = useState('');
  const [previewProject, setPreviewProject] = useState<LessonProject | null>(null);
  const [syncingRecentShowcase, setSyncingRecentShowcase] = useState(false);
  const [loadingData, setLoadingData] = useState(true);
  const [errorBanner, setErrorBanner] = useState('');
  const [successBanner, setSuccessBanner] = useState('');

  // Project Filters & Inline Confirmation
  const [projectSearch, setProjectSearch] = useState('');
  const [projectStatusFilter, setProjectStatusFilter] = useState<'all' | ProjectStatus>('all');
  const [projectTeacherFilterUid, setProjectTeacherFilterUid] = useState<string | null>(null);
  const [confirmDeleteProjectId, setConfirmDeleteProjectId] = useState<string | null>(null);

  // Global Platform Settings Form State
  const [policyForm, setPolicyForm] = useState<PlatformSettings>(platformSettings || DEFAULT_PLATFORM_SETTINGS);
  const [savingPolicies, setSavingPolicies] = useState(false);

  // Refresh relative presence timestamps every 15 seconds (skip when tab hidden)
  useEffect(() => {
    const id = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setNowTick(Date.now());
    }, 15_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    setPolicyForm(platformSettings || DEFAULT_PLATFORM_SETTINGS);
  }, [platformSettings]);

  // Load paginated projects on demand (25 per page) to keep Firestore read units minimal
  const loadProjectsBatch = useCallback(
    async (opts: { reset: boolean; ownerId?: string | null; cursor?: QueryDocumentSnapshot | null }) => {
      setLoadingProjectsPage(true);
      try {
        const res = await fetchProjectsPageAdmin({
          pageSize: 25,
          ownerId: opts.ownerId ?? null,
          cursor: opts.reset ? null : opts.cursor ?? null,
        });
        setAllProjects((prev) => {
          if (opts.reset) return res.items;
          const seen = new Set(prev.map((p) => p.id));
          const merged = [...prev];
          for (const item of res.items) {
            if (!seen.has(item.id)) {
              seen.add(item.id);
              merged.push(item);
            }
          }
          return merged;
        });
        setProjectsCursor(res.lastDoc);
        setHasMoreProjects(res.hasMore);
        setProjectsLoadedOnce(true);
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Unable to load teacher projects.');
      } finally {
        setLoadingProjectsPage(false);
      }
    },
    []
  );

  // Subscribe to core lightweight admin collections + exact server-side project count
  useEffect(() => {
    setLoadingData(true);
    let settled = 0;
    const markSettled = () => {
      settled += 1;
      if (settled >= 2) setLoadingData(false);
    };

    void fetchAdminTotalProjectsCount().then((cnt) => {
      setTotalPlatformProjectsCount(cnt);
    });

    const unsubDir = subscribeTeacherDirectory(
      (items) => {
        setDirectory(items);
        markSettled();
      },
      (err) => {
        setErrorBanner(err.message);
        setLoadingData(false);
      }
    );

    const unsubUsers = subscribeAllTeacherProfiles(
      (items) => {
        setUsers(items);
        markSettled();
      },
      (err) => {
        setErrorBanner(err.message);
      }
    );

    const unsubPresence = subscribeSitePresenceAdmin(
      (items) => {
        setSitePresence(items);
      },
      () => {
        // Presence list optional if offline
      }
    );

    return () => {
      unsubDir();
      unsubUsers();
      unsubPresence();
    };
  }, []);

  // Tab-scoped listener: subscribe to co-admins only when viewing the Admins tab
  useEffect(() => {
    if (activeTab !== 'admins') return;
    const unsubAdmins = subscribeAdminsList(
      (items) => setAdminsList(items),
      () => {
        // Optional admins list
      }
    );
    return () => unsubAdmins();
  }, [activeTab]);

  // Tab-scoped paginated fetch: load projects batch only when opening the Projects tab or changing teacher filter
  useEffect(() => {
    if (activeTab !== 'projects') return;
    void loadProjectsBatch({ reset: true, ownerId: projectTeacherFilterUid });
  }, [activeTab, projectTeacherFilterUid, loadProjectsBatch]);

  // Fast lookups by uid
  const userByUid = useMemo(() => {
    const map = new Map<string, TeacherProfile>();
    for (const u of users) map.set(u.uid, u);
    return map;
  }, [users]);

  const directoryByEmail = useMemo(() => {
    const map = new Map<string, TeacherDirectoryEntry>();
    for (const d of directory) map.set(d.emailLower, d);
    return map;
  }, [directory]);

  const projectCountByUid = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of allProjects) {
      map.set(p.ownerId, (map.get(p.ownerId) || 0) + 1);
    }
    return map;
  }, [allProjects]);

  const [serverDailyUsageByUid, setServerDailyUsageByUid] = useState<
    Record<string, { lessonsUsed: number; opsUsed: number }>
  >({});

  useEffect(() => {
    if (activeTab !== 'teachers') return;
    let cancelled = false;
    apiFetchAdminTeachersDailyQuotas()
      .then((res) => {
        if (!cancelled && res?.usageByUid) {
          setServerDailyUsageByUid(res.usageByUid);
        }
      })
      .catch(() => {
        // Fallback gracefully to Firestore today's projects count
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab]);

  const dailyUsageByUid = useMemo(() => {
    const todayKey = getLocalDateKey();
    const cloudLessonsTodayByUid = new Map<string, number>();

    for (const p of allProjects) {
      if (p.isDemoSample) continue;
      if (extractProjectCreatedDateKey(p) !== todayKey) continue;
      cloudLessonsTodayByUid.set(p.ownerId, (cloudLessonsTodayByUid.get(p.ownerId) || 0) + 1);
    }

    const allUids = new Set<string>([
      ...Object.keys(serverDailyUsageByUid),
      ...cloudLessonsTodayByUid.keys(),
    ]);

    const merged: Record<string, { lessonsUsed: number; opsUsed: number }> = {};
    for (const uid of allUids) {
      const serverRec = serverDailyUsageByUid[uid];
      const cloudLessons = cloudLessonsTodayByUid.get(uid) || 0;
      const lessonsUsed = Math.max(serverRec?.lessonsUsed || 0, cloudLessons);
      const opsUsed = Math.max(serverRec?.opsUsed || 0, lessonsUsed);
      merged[uid] = { lessonsUsed, opsUsed };
    }

    return merged;
  }, [allProjects, serverDailyUsageByUid]);

  // Registered teacher accounts in /users who are not yet in teacherDirectory
  const unlinkedUsers = useMemo(() => {
    return users.filter((u) => {
      const em = (u.email || '').trim().toLowerCase();
      return em && !directoryByEmail.has(em);
    });
  }, [users, directoryByEmail]);

  const totalSlides = useMemo(
    () => allProjects.reduce((sum, p) => sum + (p.presentation?.slides?.length || 0), 0),
    [allProjects]
  );

  const totalAiGenerations = useMemo(
    () => users.reduce((sum, u) => sum + (u.aiGenerationsCount || 0), 0),
    [users]
  );

  // Currently online users (heartbeat within the last 3 minutes)
  const onlinePresenceList = useMemo(
    () => sitePresence.filter((rec) => isPresenceActiveNow(rec, nowTick)),
    [sitePresence, nowTick]
  );

  const filteredOnlinePresence = useMemo(() => {
    const q = onlineSearch.trim().toLowerCase();
    if (!q) return onlinePresenceList;
    return onlinePresenceList.filter((rec) => {
      const dirEntry = rec.email ? directoryByEmail.get(rec.email.toLowerCase()) : undefined;
      return (
        rec.email.toLowerCase().includes(q) ||
        rec.displayName.toLowerCase().includes(q) ||
        (rec.schoolName || '').toLowerCase().includes(q) ||
        (dirEntry?.fullName || '').toLowerCase().includes(q) ||
        (dirEntry?.fileNumber || '').toLowerCase().includes(q) ||
        (rec.activeLessonTitle || '').toLowerCase().includes(q)
      );
    });
  }, [onlinePresenceList, onlineSearch, directoryByEmail]);

  const handleSyncLatestShowcase = async () => {
    setSyncingRecentShowcase(true);
    setErrorBanner('');
    setSuccessBanner('');
    try {
      const candidates = allProjects
        .filter((p) => p.status !== 'archived' && (p.lessonPlan || (p.presentation?.slides?.length || 0) > 0 || p.interactiveLesson))
        .slice(0, 6);
      let synced = 0;
      for (const proj of candidates) {
        const owner = userByUid.get(proj.ownerId);
        const dirEntry = owner?.email ? directoryByEmail.get(owner.email.toLowerCase()) : undefined;
        await syncRecentCommunityLesson(proj, {
          displayName: dirEntry?.fullName || owner?.displayName || 'معلم مشارك',
          schoolName: dirEntry?.schoolName || owner?.schoolName,
        });
        synced += 1;
      }
      setSuccessBanner(
        isRtl
          ? `تم تحديث عرض أحدث الدروس للمعلمين بنجاح (${synced} دروس).`
          : `Synced latest teacher lessons showcase (${synced} lessons).`
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to sync recent lessons showcase.');
    } finally {
      setSyncingRecentShowcase(false);
    }
  };

  const filteredProjects = useMemo(() => {
    const q = projectSearch.trim().toLowerCase();
    return allProjects.filter((p) => {
      const matchesStatus = projectStatusFilter === 'all' || p.status === projectStatusFilter;
      const matchesTeacher = !projectTeacherFilterUid || p.ownerId === projectTeacherFilterUid;
      const owner = userByUid.get(p.ownerId);
      const dirEntry = owner?.email ? directoryByEmail.get(owner.email.toLowerCase()) : undefined;
      const matchesQuery =
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.subject.toLowerCase().includes(q) ||
        (owner?.displayName || '').toLowerCase().includes(q) ||
        (owner?.email || '').toLowerCase().includes(q) ||
        (dirEntry?.fileNumber || owner?.fileNumber || '').toLowerCase().includes(q);
      return matchesStatus && matchesTeacher && matchesQuery;
    });
  }, [allProjects, projectSearch, projectStatusFilter, projectTeacherFilterUid, userByUid, directoryByEmail]);

  const handleTeacherManagementFeedback = (type: 'success' | 'error', message: string) => {
    if (type === 'success') {
      setErrorBanner('');
      setSuccessBanner(message);
    } else {
      setSuccessBanner('');
      setErrorBanner(message);
    }
  };

  const handleSavePolicies = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPolicies(true);
    setErrorBanner('');
    setSuccessBanner('');
    try {
      await savePlatformSettings(adminUid, {
        platformName: policyForm.platformName,
        restrictLoginToRegisteredTeachers: policyForm.restrictLoginToRegisteredTeachers,
        allowPublicSharing: policyForm.allowPublicSharing,
        defaultDurationMinutes: policyForm.defaultDurationMinutes,
        maxSlidesLimit: policyForm.maxSlidesLimit,
        maintenanceNotice: policyForm.maintenanceNotice || '',
      });
      onPlatformSettingsUpdated({
        ...policyForm,
        updatedByUid: adminUid,
      });
      setSuccessBanner(
        isRtl
          ? 'تم حفظ سياسات التحكم العامة بالمنصة وتطبيقها فورًا.'
          : 'Global platform policies saved and applied.'
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to save platform settings.');
    } finally {
      setSavingPolicies(false);
    }
  };

  const handleArchiveToggle = async (proj: LessonProject) => {
    try {
      const nextArchived = proj.status !== 'archived';
      await setProjectArchiveStatus(proj.id, nextArchived, proj.ownerId);
      setAllProjects((prev) =>
        prev.map((item) =>
          item.id === proj.id ? { ...item, status: nextArchived ? 'archived' : 'ready' } : item
        )
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to change project status.');
    }
  };

  const handleRevokeShare = async (proj: LessonProject) => {
    try {
      await toggleProjectShareLink(proj, '', false);
      setAllProjects((prev) =>
        prev.map((item) => (item.id === proj.id ? { ...item, isShared: false, shareToken: '' } : item))
      );
      setSuccessBanner(isRtl ? `تم إيقاف رابط المشاركة للمشروع (${proj.title}).` : 'Share link revoked.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to revoke share link.');
    }
  };

  const handleDeleteProjectAdmin = async (proj: LessonProject) => {
    setConfirmDeleteProjectId(null);
    try {
      await deleteProjectFromCloud(proj);
      setAllProjects((prev) => prev.filter((item) => item.id !== proj.id));
      setTotalPlatformProjectsCount((cnt) => (typeof cnt === 'number' && cnt > 0 ? cnt - 1 : cnt));
      setSuccessBanner(isRtl ? `تم حذف المشروع (${proj.title}) نهائيًا.` : 'Project permanently deleted.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to delete project.');
    }
  };

  const isAlreadyCoAdmin = (uid: string) => adminsList.some((a) => a.uid === uid);

  return (
    <div className="space-y-8">
      {/* Executive Admin Header */}
      <section className="bg-[#0B1F3A] text-white rounded-2xl p-6 lg:p-8 flex flex-wrap items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#D8BA75]">
            <Shield className="w-4 h-4" />
            <span>{isRtl ? 'الإدارة العليا · تحكم كامل بالمشروع وسجلات المعلمين' : 'Super Admin Console · Full Platform Control'}</span>
          </div>
          <h1 className="text-2xl lg:text-3xl font-extrabold">
            {isRtl ? 'لوحة تحكم مدير المنصة' : 'Platform Administrator Dashboard'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
            {isRtl
              ? 'إدارة ملفات المعلمين المسجلين عبر البريد الإلكتروني (الاسم، الإيميل، رقم الملف)، متابعة جميع الدروس والمشاريع، وضبط سياسات الدخول والمشاركة.'
              : 'Manage teacher files (name, email, file number), oversee all classroom projects, and govern platform access policies.'}
          </p>
        </div>

        <div className="text-end text-xs text-slate-300 border-s border-white/15 ps-5">
          <p className="text-[#D8BA75] font-semibold">{isRtl ? 'حساب المدير الموثّق' : 'Verified Admin Account'}</p>
          <p className="font-mono-num text-white mt-0.5">{adminEmail}</p>
        </div>
      </section>

      {/* Platform-Wide Quantitative KPIs */}
      <section className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <button
          type="button"
          onClick={() => setActiveTab('online')}
          className="text-start bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900/70 rounded-xl p-5 hover:border-emerald-400 transition-colors"
        >
          <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
            <span>{isRtl ? 'المتواجدون الآن' : 'Online Right Now'}</span>
          </p>
          <p className="text-3xl font-extrabold font-mono-num tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
            {onlinePresenceList.length}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate">
            {onlinePresenceList.length > 0
              ? isRtl
                ? 'اضغط لعرض الإيميلات المتواجدة'
                : 'Click to inspect emails'
              : isRtl
              ? 'لا يوجد معلمون نشطون حاليًا'
              : 'No active sessions yet'}
          </p>
        </button>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">{isRtl ? 'ملفات المعلمين في الدليل' : 'Registered Teacher Files'}</p>
          <p className="text-3xl font-extrabold font-mono-num tabular-nums text-[#0B1F3A] dark:text-white mt-1">{directory.length}</p>
          <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-1 font-medium">
            {directory.filter((d) => d.status === 'active').length} {isRtl ? 'نشط' : 'active'}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">{isRtl ? 'حسابات المعلمين المسجّلة' : 'Signed-in Teacher Accounts'}</p>
          <p className="text-3xl font-extrabold font-mono-num tabular-nums text-[#0B1F3A] dark:text-white mt-1">{users.length}</p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {unlinkedUsers.length > 0
              ? isRtl
                ? `${unlinkedUsers.length} بدون رقم ملف`
                : `${unlinkedUsers.length} unassigned`
              : isRtl
              ? 'جميع الحسابات مربوطة'
              : 'All accounts linked'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setActiveTab('projects')}
          className="text-start bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 hover:border-[#C6A253] transition-colors"
        >
          <p className="text-xs text-slate-500 dark:text-slate-400">{isRtl ? 'كافة دروس المعلمين' : 'All Teacher Lessons'}</p>
          <p className="text-3xl font-extrabold font-mono-num tabular-nums text-[#0B1F3A] dark:text-white mt-1">
            {totalPlatformProjectsCount ?? allProjects.length}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono-num tabular-nums">
            {projectsLoadedOnce
              ? `${totalSlides} ${isRtl ? 'شريحة في الدفعة المحمّلة' : 'slides loaded'}`
              : isRtl
              ? 'اضغط لاستعراض الدروس بالدفعات'
              : 'Click to browse paginated lessons'}
          </p>
        </button>
        <div className="col-span-2 lg:col-span-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">{isRtl ? 'استهلاك الذكاء الاصطناعي' : 'Total AI Generations'}</p>
          <p className="text-3xl font-extrabold font-mono-num tabular-nums text-[#A58032] mt-1">{totalAiGenerations}</p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {policyForm.restrictLoginToRegisteredTeachers
              ? isRtl
                ? 'الدخول مقيّد بدليل الإدارة'
                : 'Restricted to Directory'
              : isRtl
              ? 'التسجيل مفتوح للمعلمين'
              : 'Open Teacher Sign-in'}
          </p>
        </div>
      </section>

      {/* Firestore Daily Quota Early-Warning Monitor */}
      <AdminFirestoreQuotaMonitor lang={lang} />

      {/* Live Online Emails Quick Strip */}
      {onlinePresenceList.length > 0 && activeTab !== 'online' && (
        <section className="bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-900/60 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs min-w-0">
            <span className="inline-flex items-center gap-1.5 font-extrabold text-emerald-800 dark:text-emerald-300 shrink-0">
              <span className="w-2 h-2 rounded-full bg-emerald-500" aria-hidden="true" />
              <span>
                {isRtl
                  ? `متواجد الآن (${onlinePresenceList.length}):`
                  : `Online now (${onlinePresenceList.length}):`}
              </span>
            </span>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-700 dark:text-slate-200">
              {onlinePresenceList.slice(0, 5).map((rec, i) => (
                <React.Fragment key={rec.uid}>
                  {i > 0 && <span className="text-slate-400" aria-hidden="true">·</span>}
                  <span className="font-mono-num text-[11px] font-semibold">
                    {rec.email}
                  </span>
                </React.Fragment>
              ))}
              {onlinePresenceList.length > 5 && (
                <span className="text-[11px] text-slate-500">
                  +{onlinePresenceList.length - 5}
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('online')}
            className="text-xs font-bold text-emerald-800 dark:text-emerald-300 hover:underline whitespace-nowrap shrink-0"
          >
            {isRtl ? 'عرض التفاصيل ←' : 'View live monitor →'}
          </button>
        </section>
      )}

      {/* Feedback Alerts */}
      {errorBanner && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-xs text-red-800 dark:text-red-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 text-red-600 dark:text-red-400" />
            <span>{errorBanner}</span>
          </div>
          <button type="button" onClick={() => setErrorBanner('')} className="text-red-600 dark:text-red-400 hover:text-red-800">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successBanner && (
        <div className="p-4 rounded-xl bg-[#F8F3E6] dark:bg-amber-950/30 border border-[#C6A253]/50 dark:border-amber-800/60 text-xs font-semibold text-[#0B1F3A] dark:text-amber-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-[#A58032] dark:text-[#D8BA75]" />
            <span>{successBanner}</span>
          </div>
          <button type="button" onClick={() => setSuccessBanner('')} className="text-slate-500 dark:text-slate-400 hover:text-[#0B1F3A] dark:hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Segmented Admin Navigation Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto lg:flex-wrap border-b border-slate-200 dark:border-slate-800 pb-3">
        {(
          [
            {
              id: 'online',
              label: isRtl ? `المتواجدون الآن (${onlinePresenceList.length})` : `Online Now (${onlinePresenceList.length})`,
              icon: <Activity className="w-4 h-4" />,
            },
            {
              id: 'projects',
              label: isRtl ? `كافة دروس المعلمين (${allProjects.length})` : `All Teacher Lessons (${allProjects.length})`,
              icon: <FolderKanban className="w-4 h-4" />,
            },
            {
              id: 'teachers',
              label: isRtl ? `إدارة ملفات المعلمين (${directory.length})` : `Teacher Files (${directory.length})`,
              icon: <Users className="w-4 h-4" />,
            },
            {
              id: 'messages',
              label: isRtl ? 'رسائل التطبيق والمستجدات' : 'In-App Messages & Updates',
              icon: <MessageSquare className="w-4 h-4" />,
            },
            {
              id: 'policies',
              label: isRtl ? 'سياسات التحكم بالمشروع' : 'Platform Policies',
              icon: <Settings2 className="w-4 h-4" />,
            },
            {
              id: 'admins',
              label: isRtl ? 'صلاحيات المديرين' : 'Admin Roles',
              icon: <KeyRound className="w-4 h-4" />,
            },
          ] as { id: AdminTab; label: string; icon: React.ReactNode }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === tab.id
                ? 'bg-[#0B1F3A] text-white'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <span className={activeTab === tab.id ? 'text-[#D8BA75]' : 'text-slate-400'}>{tab.icon}</span>
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* TAB 0: LIVE ONLINE TEACHERS MONITOR (BY EMAIL) */}
      {activeTab === 'online' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-[#0B1F3A] dark:text-white flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
                <span>
                  {isRtl ? 'المعلمون المتواجدون حاليًا على المنصة' : 'Currently Online Teachers'}
                </span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isRtl
                  ? 'رصد مباشر في الوقت الفعلي لكل معلم متواجد الآن عبر بريده الإلكتروني، مع الصفحة المفتوحة وآخر نشاط.'
                  : 'Real-time monitor of every teacher currently active on the platform by email, active page, and last activity.'}
              </p>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
              <input
                type="text"
                value={onlineSearch}
                onChange={(e) => setOnlineSearch(e.target.value)}
                placeholder={isRtl ? 'بحث بالإيميل أو الاسم أو المدرسة...' : 'Search by email, name, school...'}
                className="w-full ps-9 pe-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#0B1F3A]"
              />
            </div>
          </div>

          {filteredOnlinePresence.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <Activity className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
              <p className="text-sm font-bold text-[#0B1F3A] dark:text-white">
                {onlinePresenceList.length === 0
                  ? isRtl
                    ? 'لا يوجد معلمون متواجدون في هذه اللحظة'
                    : 'No teachers are currently online'
                  : isRtl
                  ? 'لا توجد نتائج مطابقة للبحث'
                  : 'No matching online sessions'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isRtl
                  ? 'بمجرد دخول أي أستاذ إلى الموقع سيظهر بريده الإلكتروني هنا تلقائيًا وفوريًا.'
                  : 'As soon as any teacher opens the site, their email appears here automatically in real time.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredOnlinePresence.map((rec) => {
                const dirEntry = rec.email ? directoryByEmail.get(rec.email.toLowerCase()) : undefined;
                const userRec = userByUid.get(rec.uid);
                const teacherLessonsCount = projectCountByUid.get(rec.uid) || 0;
                const displayName = dirEntry?.fullName || userRec?.displayName || rec.displayName;
                const fileNo = dirEntry?.fileNumber || userRec?.fileNumber;
                const isAway = rec.status === 'away';
                return (
                  <div
                    key={rec.uid}
                    className="px-6 py-4 hover:bg-[#F7F9FC] dark:hover:bg-slate-800/50 flex flex-wrap items-center justify-between gap-4 transition-colors"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            isAway ? 'bg-amber-500' : 'bg-emerald-500'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="text-sm font-extrabold font-mono-num text-[#0B1F3A] dark:text-white break-all">
                          {rec.email}
                        </span>
                        <span
                          className={`text-[11px] font-bold ${
                            isAway
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          · {isAway ? (isRtl ? 'في الخلفية' : 'Away') : isRtl ? 'متواجد الآن' : 'Online'}
                        </span>
                        {rec.role === 'admin' && (
                          <span className="text-[11px] font-bold text-[#A58032]">
                            · {isRtl ? 'مدير' : 'Admin'}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                        <span className="font-semibold text-[#0B1F3A] dark:text-slate-100">
                          {displayName}
                        </span>
                        {fileNo && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-num text-[#A58032] font-bold">
                              {isRtl ? `ملف #${fileNo}` : `File #${fileNo}`}
                            </span>
                          </>
                        )}
                        {(rec.schoolName || dirEntry?.schoolName) && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{rec.schoolName || dirEntry?.schoolName}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>{formatSectionLabel(rec.currentSection, lang)}</span>
                        {rec.activeLessonTitle && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#0B1F3A] dark:text-slate-200 font-medium truncate max-w-xs">
                              {rec.activeLessonTitle}
                            </span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num text-slate-500 dark:text-slate-400">
                          {formatPresenceLastSeen(rec.lastSeenAt, lang, nowTick)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setProjectTeacherFilterUid(rec.uid);
                          setActiveTab('projects');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[#C6A253] transition-colors whitespace-nowrap"
                      >
                        <FolderKanban className="w-3.5 h-3.5 text-[#A58032]" />
                        <span>
                          {isRtl ? `دروس المعلم (${teacherLessonsCount})` : `Lessons (${teacherLessonsCount})`}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 1: TEACHER MANAGEMENT (Add Form + Live Firestore Directory & Account Status Table) */}
      {activeTab === 'teachers' && (
        <AdminTeacherManagement
          lang={lang}
          directory={directory}
          users={users}
          projectCountByUid={projectCountByUid}
          dailyUsageByUid={dailyUsageByUid}
          loadingData={loadingData}
          onViewTeacherProjects={(teacherUid) => {
            setProjectTeacherFilterUid(teacherUid);
            setActiveTab('projects');
          }}
          onFeedback={handleTeacherManagementFeedback}
        />
      )}

      {/* TAB 2: IN-APP TEACHER MESSAGES & UPDATES */}
      {activeTab === 'messages' && (
        <AdminTeacherMessagingPanel
          lang={lang}
          adminUid={adminUid}
          adminName={adminName || adminEmail}
          adminEmail={adminEmail}
          platformName={policyForm.platformName || DEFAULT_PLATFORM_SETTINGS.platformName}
          users={users}
          directory={directory}
          onFeedback={handleTeacherManagementFeedback}
        />
      )}

      {/* TAB 2: ALL PLATFORM PROJECTS CONTROL */}
      {activeTab === 'projects' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-[#0B1F3A] dark:text-white">
                {isRtl ? 'التحكم بجميع مشاريع الدروس في المنصة' : 'All Teacher Lesson Projects'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isRtl
                  ? 'معاينة، تحرير، تصدير PPTX/HTML، أرشفة، إيقاف المشاركة، أو حذف أي مشروع معلم.'
                  : 'Inspect, edit, export PPTX/HTML, archive, revoke sharing, or delete any project across teachers.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
              <button
                type="button"
                disabled={loadingProjectsPage}
                onClick={() => {
                  void loadProjectsBatch({ reset: true, ownerId: projectTeacherFilterUid });
                  void fetchAdminTotalProjectsCount().then(setTotalPlatformProjectsCount);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingProjectsPage ? 'animate-spin' : ''}`} />
                <span>{isRtl ? 'تحديث' : 'Refresh'}</span>
              </button>

              <button
                type="button"
                disabled={syncingRecentShowcase || allProjects.length === 0}
                onClick={() => void handleSyncLatestShowcase()}
                className="inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg border border-[#C6A253]/60 bg-[#FBF8F1] dark:bg-amber-950/30 text-xs font-bold text-[#0B1F3A] dark:text-amber-200 hover:bg-[#F5EDD9] dark:hover:bg-amber-950/50 disabled:opacity-50 whitespace-nowrap"
                title={isRtl ? 'مزامنة أحدث الدروس ليراها المعلمون في قسم آخر 3 دروس' : 'Sync latest lessons to the teacher showcase feed'}
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[#A58032] dark:text-[#D8BA75] ${syncingRecentShowcase ? 'animate-spin' : ''}`} />
                <span>{isRtl ? 'تحديث آخر 3 دروس للمعلمين' : 'Sync Latest 3 Feed'}</span>
              </button>

              {projectTeacherFilterUid && (
                <button
                  type="button"
                  onClick={() => setProjectTeacherFilterUid(null)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F8F3E6] dark:bg-amber-950/40 border border-[#C6A253]/40 text-xs font-bold text-[#0B1F3A] dark:text-amber-100"
                >
                  <span>
                    {isRtl ? 'تصفية حسب: ' : 'Filtered: '}
                    {userByUid.get(projectTeacherFilterUid)?.email ||
                      userByUid.get(projectTeacherFilterUid)?.displayName ||
                      projectTeacherFilterUid}
                  </span>
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {(['all', 'ready', 'draft', 'archived'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setProjectStatusFilter(st)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
                      projectStatusFilter === st
                        ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {st === 'all'
                      ? isRtl ? 'الكل' : 'All'
                      : st === 'ready'
                      ? isRtl ? 'جاهز' : 'Ready'
                      : st === 'draft'
                      ? isRtl ? 'مسودة' : 'Draft'
                      : isRtl ? 'مؤرشف' : 'Archived'}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
                <input
                  type="text"
                  value={projectSearch}
                  onChange={(e) => setProjectSearch(e.target.value)}
                  placeholder={isRtl ? 'بحث بالعنوان، المادة، إيميل المعلم...' : 'Search title, subject, email...'}
                  className="w-full ps-9 pe-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#0B1F3A]"
                />
              </div>
            </div>
          </div>

          {filteredProjects.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-500 dark:text-slate-400">
              {isRtl ? 'لا توجد مشاريع مطابقة للتصفية الحالية.' : 'No projects match the current filter.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredProjects.map((proj) => {
                const owner = userByUid.get(proj.ownerId);
                const dirEntry = owner?.email ? directoryByEmail.get(owner.email.toLowerCase()) : undefined;
                const displayFileNo = dirEntry?.fileNumber || owner?.fileNumber;
                return (
                  <div
                    key={proj.id}
                    className="px-4 sm:px-6 py-4 hover:bg-[#F7F9FC] dark:hover:bg-slate-800/50 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-sm font-bold text-[#0B1F3A] dark:text-white truncate">{proj.title}</p>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-[#0B1F3A] dark:text-slate-200">
                          {dirEntry?.fullName || owner?.displayName || proj.ownerId}
                        </span>
                        {displayFileNo && (
                          <>
                            <span>·</span>
                            <span className="font-mono-num text-[#A58032] font-bold">
                              {isRtl ? `ملف #${displayFileNo}` : `File #${displayFileNo}`}
                            </span>
                          </>
                        )}
                        {owner?.email && (
                          <>
                            <span>·</span>
                            <span className="font-mono-num">{owner.email}</span>
                          </>
                        )}
                        <span>·</span>
                        <span>{proj.subject}</span>
                        <span>·</span>
                        <span className="font-mono-num">
                          {proj.presentation?.slides?.length || proj.requestedSlides} {isRtl ? 'شريحة' : 'slides'}
                        </span>
                        <span>·</span>
                        <span className={proj.status === 'archived' ? 'text-amber-700 font-semibold' : 'text-emerald-700 font-semibold'}>
                          {proj.status === 'archived'
                            ? isRtl ? 'مؤرشف' : 'Archived'
                            : proj.status === 'ready'
                            ? isRtl ? 'جاهز' : 'Ready'
                            : isRtl ? 'مسودة' : 'Draft'}
                        </span>
                        {proj.isShared && (
                          <>
                            <span>·</span>
                            <span className="text-[#0B1F3A] font-semibold">{isRtl ? 'مشترك برابط' : 'Shared'}</span>
                          </>
                        )}
                        <span>·</span>
                        <span className="font-mono-num">{formatDate(proj.updatedAt, lang)}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setPreviewProject(proj)}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#C6A253]/70 bg-[#FBF8F1] text-[#0B1F3A] text-xs font-bold hover:bg-[#F5EDD9] whitespace-nowrap"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#A58032]" />
                        <span>{isRtl ? 'استعراض' : 'Preview'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenProject(proj, 'plan')}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#132C4E] whitespace-nowrap"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-[#D8BA75]" />
                        <span>{isRtl ? 'فتح المشروع' : 'Open'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleArchiveToggle(proj)}
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        title={proj.status === 'archived' ? (isRtl ? 'استعادة' : 'Restore') : isRtl ? 'أرشفة' : 'Archive'}
                      >
                        {proj.status === 'archived' ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                        <span>{proj.status === 'archived' ? (isRtl ? 'استعادة' : 'Restore') : isRtl ? 'أرشفة' : 'Archive'}</span>
                      </button>

                      {proj.isShared && (
                        <button
                          type="button"
                          onClick={() => void handleRevokeShare(proj)}
                          className="p-1.5 rounded-lg border border-slate-200 bg-white text-amber-700 hover:bg-amber-50"
                          title={isRtl ? 'إيقاف رابط المشاركة' : 'Revoke Share Link'}
                        >
                          <Link2Off className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {confirmDeleteProjectId === proj.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleDeleteProjectAdmin(proj)}
                            className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold"
                          >
                            {isRtl ? 'تأكيد الحذف' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteProjectId(null)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-600"
                          >
                            {isRtl ? 'إلغاء' : 'Cancel'}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteProjectId(proj.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                          title={isRtl ? 'حذف نهائي' : 'Delete Permanently'}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Paginated Footer Bar */}
          <div className="px-4 sm:px-6 py-4 bg-slate-50/70 dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-600 dark:text-slate-400 font-mono-num tabular-nums">
              {isRtl
                ? `تم تحميل ${allProjects.length}${typeof totalPlatformProjectsCount === 'number' && !projectTeacherFilterUid ? ` من أصل ${totalPlatformProjectsCount}` : ''} درس`
                : `Loaded ${allProjects.length}${typeof totalPlatformProjectsCount === 'number' && !projectTeacherFilterUid ? ` of ${totalPlatformProjectsCount}` : ''} lessons`}
            </p>
            {hasMoreProjects && (
              <button
                type="button"
                disabled={loadingProjectsPage}
                onClick={() =>
                  void loadProjectsBatch({
                    reset: false,
                    ownerId: projectTeacherFilterUid,
                    cursor: projectsCursor,
                  })
                }
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132C4E] disabled:opacity-50 whitespace-nowrap"
              >
                {loadingProjectsPage ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D8BA75]" />
                ) : null}
                <span>
                  {loadingProjectsPage
                    ? isRtl
                      ? 'جارٍ تحميل الدفعة التالية...'
                      : 'Loading next batch...'
                    : isRtl
                    ? 'تحميل 25 درساً إضافياً'
                    : 'Load 25 More Lessons'}
                </span>
              </button>
            )}
          </div>
        </section>
      )}

      {/* TAB 3: GLOBAL PLATFORM CONTROL & POLICIES */}
      {activeTab === 'policies' && (
        <form onSubmit={handleSavePolicies} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-6 space-y-6 max-w-4xl">
          <div className="border-b border-slate-100 dark:border-slate-800 pb-4">
            <h2 className="text-base font-bold text-[#0B1F3A] dark:text-white">
              {isRtl ? 'إعدادات التحكم الشامل بالمشروع وسياسة الدخول' : 'Global Platform Settings & Access Policy'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {isRtl
                ? 'تسري هذه السياسات مباشرة على جميع المعلمين عند دخولهم إلى المنصة.'
                : 'These controls immediately apply to all teachers across the platform.'}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-[#0B1F3A] dark:text-slate-200 mb-1.5">
                {isRtl ? 'الاسم الرسمي للمنصة / المؤسسة' : 'Official Platform / Institution Name'}
              </label>
              <input
                type="text"
                maxLength={120}
                value={policyForm.platformName}
                onChange={(e) => setPolicyForm({ ...policyForm, platformName: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-[#0B1F3A] dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0B1F3A] dark:text-slate-200 mb-1.5">
                {isRtl ? 'مدة الحصة الافتراضية (بالدقائق)' : 'Default Class Duration (min)'}
              </label>
              <input
                type="number"
                min={10}
                max={240}
                value={policyForm.defaultDurationMinutes}
                onChange={(e) =>
                  setPolicyForm({ ...policyForm, defaultDurationMinutes: Number(e.target.value) || 45 })
                }
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num text-[#0B1F3A] dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0B1F3A] dark:text-slate-200 mb-1.5">
                {isRtl ? 'الحد الأقصى لعدد الشرائح في العرض' : 'Maximum Slides per Deck'}
              </label>
              <input
                type="number"
                min={6}
                max={40}
                value={policyForm.maxSlidesLimit}
                onChange={(e) => setPolicyForm({ ...policyForm, maxSlidesLimit: Number(e.target.value) || 20 })}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num text-[#0B1F3A] dark:text-white"
              />
            </div>
          </div>

          <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
            <label className="flex items-start gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950/60 cursor-pointer">
              <input
                type="checkbox"
                checked={policyForm.restrictLoginToRegisteredTeachers}
                onChange={(e) =>
                  setPolicyForm({ ...policyForm, restrictLoginToRegisteredTeachers: e.target.checked })
                }
                className="mt-1 w-4 h-4 accent-[#0B1F3A]"
              />
              <div>
                <p className="text-sm font-bold text-[#0B1F3A] dark:text-white">
                  {isRtl
                    ? 'تقييد الدخول للمعلمين المسجلين في دليل الإدارة فقط'
                    : 'Restrict Workspace Access to Directory-Registered Teachers Only'}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  {isRtl
                    ? 'عند التفعيل، يُسمح فقط بدخول المدير والمعلمين الذين تم إدخال بريدهم الإلكتروني ورقم ملفهم في تبويب "إدارة ملفات المعلمين" بحالة نشط.'
                    : 'When enabled, only admins and active teachers whose email is registered in the Teacher Directory can access the workspace.'}
                </p>
              </div>
            </label>

            <label className="flex items-start gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950/60 cursor-pointer">
              <input
                type="checkbox"
                checked={policyForm.allowPublicSharing}
                onChange={(e) => setPolicyForm({ ...policyForm, allowPublicSharing: e.target.checked })}
                className="mt-1 w-4 h-4 accent-[#0B1F3A]"
              />
              <div>
                <p className="text-sm font-bold text-[#0B1F3A] dark:text-white">
                  {isRtl ? 'السماح للمعلمين بإنشاء روابط مشاركة عامة للدروس' : 'Allow Teachers to Create Public Share Links'}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                  {isRtl
                    ? 'إتاحة مشاركة الدروس التفاعلية للطلاب عبر روابط القراءة فقط (?share=TOKEN).'
                    : 'Controls whether teachers can generate read-only student share links.'}
                </p>
              </div>
            </label>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0B1F3A] dark:text-slate-200 mb-1.5">
              {isRtl ? 'تعميم / إشعار إداري يظهر للمعلمين أعلى المنصة (اختياري)' : 'Institutional Announcement Banner (Optional)'}
            </label>
            <textarea
              rows={3}
              maxLength={400}
              value={policyForm.maintenanceNotice || ''}
              onChange={(e) => setPolicyForm({ ...policyForm, maintenanceNotice: e.target.value })}
              placeholder={
                isRtl
                  ? 'اتركه فارغًا لإخفاء الإشعار، أو اكتب تعميمًا إداريًا يظهر لجميع المعلمين...'
                  : 'Leave empty to hide, or write a notice displayed to all teachers...'
              }
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-[#0B1F3A] dark:text-white focus:outline-none focus:border-[#0B1F3A]"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingPolicies}
              className="w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-2.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132C4E] disabled:opacity-50"
            >
              <Save className="w-4 h-4 text-[#D8BA75]" />
              <span>{savingPolicies ? (isRtl ? 'جارٍ الحفظ...' : 'Saving...') : isRtl ? 'حفظ السياسات العامة' : 'Save Platform Policies'}</span>
            </button>
          </div>
        </form>
      )}

      {/* TAB 4: ADMIN ROLES MANAGEMENT */}
      {activeTab === 'admins' && (
        <div className="space-y-6 max-w-4xl">
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Lock className="w-5 h-5 text-[#A58032] dark:text-[#D8BA75]" />
              <h2 className="text-base font-bold text-[#0B1F3A] dark:text-white">
                {isRtl ? 'المدير الرئيسي والمشرفون المعتمدون' : 'Primary Administrator & Co-Admins'}
              </h2>
            </div>

            <div className="p-4 rounded-xl bg-[#F8F3E6] dark:bg-amber-950/30 border border-[#C6A253]/40 dark:border-amber-800/50 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <p className="font-bold text-[#0B1F3A] dark:text-amber-100">
                  {isRtl ? 'المدير الرئيسي للمنصة (صلاحية أساسية محمية)' : 'Primary Platform Admin (Protected Bootstrap)'}
                </p>
                <p className="font-mono-num text-slate-700 dark:text-slate-300 mt-0.5">{PRIMARY_ADMIN_EMAIL}</p>
              </div>
              <span className="font-bold text-[#A58032] dark:text-[#D8BA75]">{isRtl ? 'صلاحية كاملة' : 'Full Control'}</span>
            </div>

            {adminsList.length > 0 && (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                {adminsList.map((adm) => (
                  <div key={adm.uid} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-bold text-[#0B1F3A] dark:text-white truncate">{adm.displayName}</p>
                      <p className="text-slate-500 dark:text-slate-400 font-mono-num truncate">{adm.email}</p>
                    </div>
                    {adm.uid !== adminUid && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await revokeAdminRole(adm.uid);
                            setSuccessBanner(isRtl ? `تم سحب صلاحية الإدارة من (${adm.displayName}).` : 'Admin role revoked.');
                          } catch (err) {
                            setErrorBanner(err instanceof Error ? err.message : 'Unable to revoke admin.');
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 font-semibold hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap"
                      >
                        {isRtl ? 'سحب صلاحية الإدارة' : 'Revoke Admin'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-6 space-y-4">
            <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-white">
              {isRtl ? 'ترقية حساب معلم مسجّل إلى مدير مساعد' : 'Grant Co-Admin Role to Registered Account'}
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
              {users
                .filter((u) => u.email.toLowerCase() !== PRIMARY_ADMIN_EMAIL && !isAlreadyCoAdmin(u.uid))
                .map((u) => (
                  <div key={u.uid} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-bold text-[#0B1F3A] dark:text-white truncate">{u.displayName}</p>
                      <p className="text-slate-500 dark:text-slate-400 font-mono-num truncate">{u.email}</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await grantAdminRole(adminUid, {
                            uid: u.uid,
                            email: u.email,
                            displayName: u.displayName,
                          });
                          setSuccessBanner(isRtl ? `تم منح صلاحية مدير مساعد لـ (${u.displayName}).` : 'Co-admin granted.');
                        } catch (err) {
                          setErrorBanner(err instanceof Error ? err.message : 'Unable to grant admin.');
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white font-semibold hover:bg-[#132C4E] whitespace-nowrap"
                    >
                      {isRtl ? 'منح صلاحية مدير' : 'Grant Admin'}
                    </button>
                  </div>
                ))}
              {users.filter((u) => u.email.toLowerCase() !== PRIMARY_ADMIN_EMAIL && !isAlreadyCoAdmin(u.uid)).length === 0 && (
                <p className="p-4 text-xs text-slate-500 dark:text-slate-400">
                  {isRtl ? 'لا توجد حسابات معلمين إضافية متاحة للترقية حاليًا.' : 'No additional teacher accounts available.'}
                </p>
              )}
            </div>
          </section>
        </div>
      )}

      {previewProject && (
        <CommunityLessonPreviewModal
          project={previewProject}
          authorName={(() => {
            const owner = userByUid.get(previewProject.ownerId);
            const dir = owner?.email ? directoryByEmail.get(owner.email.toLowerCase()) : undefined;
            return dir?.fullName || owner?.displayName || previewProject.ownerId;
          })()}
          authorMeta={(() => {
            const owner = userByUid.get(previewProject.ownerId);
            return owner?.email || undefined;
          })()}
          lang={lang}
          canOpenInWorkspace
          onOpenInWorkspace={() => {
            const target = previewProject;
            setPreviewProject(null);
            onOpenProject(target, 'plan');
          }}
          onClose={() => setPreviewProject(null)}
        />
      )}
    </div>
  );
};
