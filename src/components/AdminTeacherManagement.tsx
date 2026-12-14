import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Search,
  Trash2,
  UserCheck,
  Users,
  UserX,
} from 'lucide-react';
import {
  deleteTeacherDirectoryEntry,
  subscribeAllTeacherProfiles,
  subscribeTeacherDirectory,
  updateTeacherDirectoryEntry,
} from '../services/adminService';
import type {
  AppLanguage,
  TeacherDirectoryEntry,
  TeacherProfile,
} from '../types/lesson';
import { PLAN_QUOTA_CONFIGS } from '../services/aiUsageService';
import { AdminAddTeacherPanel } from './AdminAddTeacherPanel';
import { TeacherDirectoryAllowanceCell } from './TeacherDailyAllowanceMeter';

export interface AdminTeacherManagementProps {
  lang: AppLanguage;
  /** Optional live Firestore directory passed from AdminDashboard to avoid duplicate listeners. */
  directory?: TeacherDirectoryEntry[];
  /** Optional live Firestore teacher profiles passed from AdminDashboard. */
  users?: TeacherProfile[];
  /** Optional map of ownerUid -> lesson project count. */
  projectCountByUid?: Map<string, number>;
  /** Optional map of ownerUid -> today's lessons & AI operations consumed. */
  dailyUsageByUid?: Record<string, { lessonsUsed: number; opsUsed: number }>;
  loadingData?: boolean;
  onViewTeacherProjects?: (teacherUid: string) => void;
  onFeedback?: (type: 'success' | 'error', message: string) => void;
}

type StatusFilter = 'all' | 'active' | 'suspended' | 'linked' | 'pending';

export const AdminTeacherManagement: React.FC<AdminTeacherManagementProps> = ({
  lang,
  directory: propDirectory,
  users: propUsers,
  projectCountByUid: propProjectCountByUid,
  dailyUsageByUid: propDailyUsageByUid,
  loadingData: propLoadingData,
  onViewTeacherProjects,
  onFeedback,
}) => {
  const isRtl = lang === 'ar';

  // Standalone Firestore fallback state when props are not injected by parent
  const [localDirectory, setLocalDirectory] = useState<TeacherDirectoryEntry[]>([]);
  const [localUsers, setLocalUsers] = useState<TeacherProfile[]>([]);
  const [localLoading, setLocalLoading] = useState(propDirectory === undefined);

  const needLocalDirectory = propDirectory === undefined;
  const needLocalUsers = propUsers === undefined;
  const shouldSubscribeLocally = needLocalDirectory || needLocalUsers;
  const onFeedbackRef = useRef(onFeedback);
  onFeedbackRef.current = onFeedback;

  useEffect(() => {
    if (!shouldSubscribeLocally) return;
    setLocalLoading(true);
    let settled = 0;
    const markSettled = () => {
      settled += 1;
      if (settled >= 2) setLocalLoading(false);
    };

    const unsubDir = needLocalDirectory
      ? subscribeTeacherDirectory(
          (items) => {
            setLocalDirectory(items);
            markSettled();
          },
          (err) => {
            onFeedbackRef.current?.('error', err.message);
            setLocalLoading(false);
          }
        )
      : () => {};

    const unsubUsers = needLocalUsers
      ? subscribeAllTeacherProfiles(
          (items) => {
            setLocalUsers(items);
            markSettled();
          },
          (err) => {
            onFeedbackRef.current?.('error', err.message);
            markSettled();
          }
        )
      : () => {};

    if (!needLocalDirectory || !needLocalUsers) {
      markSettled();
    }

    return () => {
      unsubDir();
      unsubUsers();
    };
  }, [shouldSubscribeLocally, needLocalDirectory, needLocalUsers]);

  const directory = propDirectory ?? localDirectory;
  const users = propUsers ?? localUsers;
  const loadingData = propLoadingData ?? localLoading;
  const projectCountByUid = useMemo(
    () => propProjectCountByUid ?? new Map<string, number>(),
    [propProjectCountByUid]
  );

  // Form edit / prefill state
  const [editingEntry, setEditingEntry] = useState<TeacherDirectoryEntry | null>(null);
  const [prefillUser, setPrefillUser] = useState<TeacherProfile | null>(null);

  // Table search, filter & inline delete confirmation
  const [teacherSearch, setTeacherSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [confirmDeleteTeacherId, setConfirmDeleteTeacherId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Fast lookups
  const userByEmail = useMemo(() => {
    const map = new Map<string, TeacherProfile>();
    for (const u of users) {
      if (u.email) map.set(u.email.trim().toLowerCase(), u);
    }
    return map;
  }, [users]);

  const directoryByEmail = useMemo(() => {
    const map = new Map<string, TeacherDirectoryEntry>();
    for (const d of directory) map.set(d.emailLower, d);
    return map;
  }, [directory]);

  const unlinkedUsers = useMemo(() => {
    return users.filter((u) => {
      const em = (u.email || '').trim().toLowerCase();
      return em && !directoryByEmail.has(em);
    });
  }, [users, directoryByEmail]);

  const summaryCounts = useMemo(() => {
    let active = 0;
    let suspended = 0;
    let linked = 0;
    let pending = 0;
    for (const entry of directory) {
      if (entry.status === 'active') active += 1;
      else suspended += 1;
      if (userByEmail.has(entry.emailLower) || entry.linkedUid) linked += 1;
      else pending += 1;
    }
    return { total: directory.length, active, suspended, linked, pending };
  }, [directory, userByEmail]);

  const filteredDirectory = useMemo(() => {
    const q = teacherSearch.trim().toLowerCase();
    return directory.filter((entry) => {
      const isLinked = userByEmail.has(entry.emailLower) || Boolean(entry.linkedUid);
      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'active' && entry.status === 'active') ||
        (statusFilter === 'suspended' && entry.status === 'suspended') ||
        (statusFilter === 'linked' && isLinked) ||
        (statusFilter === 'pending' && !isLinked);

      const matchesQuery =
        !q ||
        entry.fullName.toLowerCase().includes(q) ||
        entry.emailLower.includes(q) ||
        entry.fileNumber.toLowerCase().includes(q) ||
        (entry.department || '').toLowerCase().includes(q) ||
        (entry.schoolName || '').toLowerCase().includes(q);

      return matchesStatus && matchesQuery;
    });
  }, [directory, teacherSearch, statusFilter, userByEmail]);

  const startEditTeacher = (entry: TeacherDirectoryEntry) => {
    setPrefillUser(null);
    setEditingEntry({
      ...entry,
      linkedUid: entry.linkedUid || userByEmail.get(entry.emailLower)?.uid || '',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const prefillFromSignedInUser = (u: TeacherProfile) => {
    setEditingEntry(null);
    setPrefillUser(u);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleTeacherStatus = async (entry: TeacherDirectoryEntry) => {
    const nextStatus = entry.status === 'active' ? 'suspended' : 'active';
    const matchedUid = entry.linkedUid || userByEmail.get(entry.emailLower)?.uid || '';
    setTogglingId(entry.id);
    try {
      await updateTeacherDirectoryEntry(entry.id, {
        fullName: entry.fullName,
        email: entry.email,
        fileNumber: entry.fileNumber,
        department: entry.department,
        schoolName: entry.schoolName,
        status: nextStatus,
        planTier: entry.planTier,
        linkedUid: matchedUid,
        notes: entry.notes,
      });
      onFeedback?.(
        'success',
        nextStatus === 'suspended'
          ? isRtl
            ? `تم إيقاف حساب المعلم (${entry.fullName}).`
            : `Suspended teacher account (${entry.fullName}).`
          : isRtl
          ? `تم إعادة تفعيل حساب المعلم (${entry.fullName}).`
          : `Reactivated teacher account (${entry.fullName}).`
      );
    } catch (err) {
      onFeedback?.(
        'error',
        err instanceof Error ? err.message : isRtl ? 'تعذر تحديث حالة الحساب.' : 'Unable to update status.'
      );
    } finally {
      setTogglingId(null);
    }
  };

  const handleDeleteTeacher = async (recordId: string) => {
    setConfirmDeleteTeacherId(null);
    try {
      await deleteTeacherDirectoryEntry(recordId);
      if (editingEntry?.id === recordId) setEditingEntry(null);
      onFeedback?.(
        'success',
        isRtl ? 'تم حذف سجل المعلم من قاعدة بيانات Firestore.' : 'Teacher record removed from Firestore.'
      );
    } catch (err) {
      onFeedback?.(
        'error',
        err instanceof Error ? err.message : isRtl ? 'تعذر حذف سجل المعلم.' : 'Unable to delete record.'
      );
    }
  };

  const handleExportTeachersCsv = () => {
    const headers = [
      'File Number',
      'Full Name',
      'Email',
      'Department',
      'School',
      'Account Status',
      'Plan',
      'Account Linked',
      'Projects',
    ];
    const rows = directory.map((d) => {
      const matched = userByEmail.get(d.emailLower);
      const count = matched ? projectCountByUid.get(matched.uid) || 0 : 0;
      return [
        d.fileNumber,
        d.fullName,
        d.email,
        d.department || '',
        d.schoolName || '',
        d.status,
        d.planTier,
        matched || d.linkedUid ? 'Linked' : 'Awaiting Sign-in',
        String(count),
      ].map((cell) => {
        const str = String(cell);
        const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
        return `"${safe.replace(/"/g, '""')}"`;
      });
    });
    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smart_teacher_ai_teachers_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8">
      {/* Add / Edit Teacher Form (Name, Email, Auto-Unique File Number -> Firestore) */}
      <AdminAddTeacherPanel
        lang={lang}
        existingDirectory={directory}
        editingEntry={editingEntry}
        prefillUser={prefillUser}
        onCancelEditOrPrefill={() => {
          setEditingEntry(null);
          setPrefillUser(null);
        }}
        onTeacherSaved={(msg) => onFeedback?.('success', msg)}
      />

      {/* Signed-in Accounts Not Yet Assigned a Teacher File Number */}
      {unlinkedUsers.length > 0 && (
        <section className="bg-[#FFFDF8] border border-[#C6A253]/50 rounded-xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
                {isRtl
                  ? `معلمون سجلوا الدخول ولم يُصدر لهم رقم ملف بعد (${unlinkedUsers.length})`
                  : `Signed-in Teachers Without a File Number Yet (${unlinkedUsers.length})`}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {isRtl
                  ? 'اضغط على "إصدار رقم ملف" لتعبئة بيانات المعلم تلقائيًا في النموذج أعلاه وربط حسابه في Firestore.'
                  : 'Click "Assign File #" to prefill the form above and link an official file number in Firestore.'}
              </p>
            </div>
          </div>
          <div className="divide-y divide-[#C6A253]/20 border border-[#C6A253]/30 rounded-lg bg-white dark:bg-slate-900">
            {unlinkedUsers.map((u) => (
              <div key={u.uid} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-bold text-[#0B1F3A] dark:text-slate-100">{u.displayName}</p>
                  <p className="text-slate-500 dark:text-slate-400 font-mono-num" dir="ltr">
                    {u.email}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-slate-500 dark:text-slate-400 font-mono-num">
                    {projectCountByUid.get(u.uid) || 0} {isRtl ? 'مشاريع' : 'projects'}
                  </span>
                  <button
                    type="button"
                    onClick={() => prefillFromSignedInUser(u)}
                    className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white font-semibold hover:bg-[#132C4E]"
                  >
                    {isRtl ? 'إصدار رقم ملف' : 'Assign File #'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Live Firestore Teachers Table & Account Statuses */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-[#0B1F3A] dark:text-slate-100">
              {isRtl ? 'جدول المعلمين المضافين وحالة حساباتهم' : 'Registered Teachers & Account Statuses'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isRtl
                ? `إجمالي ${summaryCounts.total} معلم · ${summaryCounts.active} نشط · ${summaryCounts.suspended} موقوف · ${summaryCounts.linked} حساب مرتبط · ${summaryCounts.pending} بانتظار تسجيل الدخول`
                : `${summaryCounts.total} total · ${summaryCounts.active} active · ${summaryCounts.suspended} suspended · ${summaryCounts.linked} linked · ${summaryCounts.pending} pending sign-in`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex flex-wrap items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(
                [
                  { id: 'all', label: isRtl ? 'الكل' : 'All' },
                  { id: 'active', label: isRtl ? 'نشط' : 'Active' },
                  { id: 'suspended', label: isRtl ? 'موقوف' : 'Suspended' },
                  { id: 'linked', label: isRtl ? 'مرتبط' : 'Linked' },
                  { id: 'pending', label: isRtl ? 'بانتظار الدخول' : 'Pending' },
                ] as { id: StatusFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap ${
                    statusFilter === tab.id ? 'bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-slate-100 shadow-sm' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-60">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
              <input
                type="text"
                value={teacherSearch}
                onChange={(e) => setTeacherSearch(e.target.value)}
                placeholder={isRtl ? 'بحث بالاسم أو الإيميل أو رقم الملف...' : 'Search name, email, file #...'}
                className="w-full ps-9 pe-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs focus:outline-none focus:border-[#0B1F3A]"
              />
            </div>

            {directory.length > 0 && (
              <button
                type="button"
                onClick={handleExportTeachersCsv}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Download className="w-3.5 h-3.5 text-[#A58032]" />
                <span>{isRtl ? 'تصدير CSV' : 'Export CSV'}</span>
              </button>
            )}
          </div>
        </div>

        {loadingData ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 bg-slate-100 dark:bg-slate-800 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : filteredDirectory.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Users className="w-8 h-8 text-[#C6A253] mx-auto" />
            <p className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
              {isRtl ? 'لا توجد سجلات معلمين مطابقة حاليًا' : 'No matching teacher records yet'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isRtl
                ? 'أضف أول معلم عبر النموذج أعلاه بإدخال اسم المعلم وبريده الإلكتروني.'
                : 'Use the form above to add a teacher by name and email address.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-start">
              <thead className="bg-[#F7F9FC] dark:bg-slate-950 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">{isRtl ? 'رقم الملف' : 'File #'}</th>
                  <th className="px-4 py-3 text-start font-semibold">{isRtl ? 'اسم المعلم' : 'Teacher Name'}</th>
                  <th className="px-4 py-3 text-start font-semibold">{isRtl ? 'البريد الإلكتروني' : 'Email'}</th>
                  <th className="px-4 py-3 text-start font-semibold">{isRtl ? 'ربط الحساب والنشاط' : 'Account Link & Activity'}</th>
                  <th className="px-4 py-3 text-start font-semibold">{isRtl ? 'الرصيد اليومي المتبقي' : 'Daily Balance Left'}</th>
                  <th className="px-4 py-3 text-start font-semibold">{isRtl ? 'حالة الحساب' : 'Account Status'}</th>
                  <th className="px-4 py-3 text-start font-semibold">{isRtl ? 'إجراءات' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredDirectory.map((entry) => {
                  const matchedAccount = userByEmail.get(entry.emailLower);
                  const isLinked = Boolean(matchedAccount || entry.linkedUid);
                  const projCount = matchedAccount ? projectCountByUid.get(matchedAccount.uid) || 0 : 0;
                  const teacherUid = matchedAccount?.uid || entry.linkedUid || '';
                  const tierConfig =
                    PLAN_QUOTA_CONFIGS[entry.planTier] || PLAN_QUOTA_CONFIGS.starter;
                  const todayUsage = teacherUid ? propDailyUsageByUid?.[teacherUid] : undefined;

                  return (
                    <tr key={entry.id} className="hover:bg-[#F7F9FC]/70 dark:hover:bg-slate-800/40 align-middle">
                      <td className="px-4 py-3.5 font-mono-num font-extrabold text-[#0B1F3A] dark:text-slate-100 whitespace-nowrap">
                        {entry.fileNumber}
                      </td>

                      <td className="px-4 py-3.5">
                        <p className="font-bold text-[#0B1F3A] dark:text-slate-100">{entry.fullName}</p>
                        {(entry.department || entry.schoolName) && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {[entry.department, entry.schoolName].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-3.5 font-mono-num text-slate-700 dark:text-slate-300" dir="ltr">
                        {entry.email}
                      </td>

                      <td className="px-4 py-3.5">
                        {isLinked ? (
                          <div className="space-y-0.5">
                            <p className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 font-semibold">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              <span>{isRtl ? 'حساب مفعّل ومرتبط' : 'Linked & Signed In'}</span>
                            </p>
                            {matchedAccount && (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                                {projCount} {isRtl ? 'مشاريع' : 'projects'} · {matchedAccount.aiGenerationsCount || 0}{' '}
                                {isRtl ? 'توليد AI' : 'AI runs'}
                              </p>
                            )}
                          </div>
                        ) : (
                          <p className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 font-medium">
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                            <span>{isRtl ? 'بانتظار أول تسجيل دخول' : 'Awaiting first sign-in'}</span>
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-3.5">
                        <TeacherDirectoryAllowanceCell
                          lessonsUsed={todayUsage?.lessonsUsed || 0}
                          lessonsLimit={tierConfig.dailyLessonsLimit}
                          opsUsed={todayUsage?.opsUsed || 0}
                          opsLimit={tierConfig.dailyAiOpsLimit}
                          lang={lang}
                        />
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span
                          className={`font-bold ${
                            entry.status === 'active' ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-700 dark:text-rose-300'
                          }`}
                        >
                          {entry.status === 'active'
                            ? isRtl ? 'نشط' : 'Active'
                            : isRtl ? 'موقوف' : 'Suspended'}
                        </span>
                        <p className="text-[11px] text-slate-400 uppercase font-mono-num">{entry.planTier}</p>
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => startEditTeacher(entry)}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
                            title={isRtl ? 'تعديل' : 'Edit'}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            disabled={togglingId === entry.id}
                            onClick={() => void handleToggleTeacherStatus(entry)}
                            className={`p-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-50 ${
                              entry.status === 'active'
                                ? 'text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/50'
                                : 'text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50'
                            }`}
                            title={
                              entry.status === 'active'
                                ? isRtl ? 'إيقاف الحساب' : 'Suspend'
                                : isRtl ? 'تفعيل الحساب' : 'Activate'
                            }
                          >
                            {entry.status === 'active' ? (
                              <UserX className="w-3.5 h-3.5" />
                            ) : (
                              <UserCheck className="w-3.5 h-3.5" />
                            )}
                          </button>

                          {matchedAccount && onViewTeacherProjects && (
                            <button
                              type="button"
                              onClick={() => onViewTeacherProjects(matchedAccount.uid)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-[11px] font-semibold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
                            >
                              {isRtl ? 'مشاريعه' : 'Projects'}
                            </button>
                          )}

                          {confirmDeleteTeacherId === entry.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleDeleteTeacher(entry.id)}
                                className="px-2 py-1 rounded bg-red-600 text-white text-[11px] font-bold"
                              >
                                {isRtl ? 'تأكيد' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteTeacherId(null)}
                                className="px-2 py-1 rounded border border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300"
                              >
                                {isRtl ? 'إلغاء' : 'No'}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTeacherId(entry.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-rose-950/50"
                              title={isRtl ? 'حذف' : 'Delete'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
