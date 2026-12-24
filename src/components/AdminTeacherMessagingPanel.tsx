import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  Inbox,
  Loader2,
  Megaphone,
  MessageSquare,
  RotateCcw,
  Search,
  Send,
  Smartphone,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import {
  deleteTeacherMessageRecord,
  formatTeacherMessageTimestamp,
  saveTeacherMessageRecord,
  subscribeAdminTeacherMessages,
  TEACHER_MESSAGE_TEMPLATES,
} from '../services/teacherMessagesService';
import type {
  AppLanguage,
  TeacherDirectoryEntry,
  TeacherMessageCategory,
  TeacherMessageRecord,
  TeacherProfile,
} from '../types/lesson';
import { BidiChatText, resolveChatTextDir } from './BidiChatText';

interface UnifiedTeacherRecipient {
  key: string;
  email: string;
  name: string;
  uid?: string;
  department?: string;
  schoolName?: string;
  status: 'active' | 'suspended';
  hasAccount: boolean;
  inDirectory: boolean;
}

interface AdminTeacherMessagingPanelProps {
  lang: AppLanguage;
  adminUid: string;
  adminName: string;
  adminEmail: string;
  platformName: string;
  users: TeacherProfile[];
  directory: TeacherDirectoryEntry[];
  onFeedback?: (type: 'success' | 'error', text: string) => void;
}

type AudienceMode = 'all_active' | 'signed_in_only' | 'custom';

export const AdminTeacherMessagingPanel: React.FC<AdminTeacherMessagingPanelProps> = ({
  lang,
  adminUid,
  adminName,
  adminEmail,
  platformName,
  users,
  directory,
  onFeedback,
}) => {
  const isRtl = lang === 'ar';

  // Composer state (In-App Messaging Only)
  const [category, setCategory] = useState<TeacherMessageCategory>('app_update');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [showPreview, setShowPreview] = useState(false);

  // Audience & recipients state
  const [audienceMode, setAudienceMode] = useState<AudienceMode>('all_active');
  const [includeSuspended, setIncludeSuspended] = useState(false);
  const [recipientSearch, setRecipientSearch] = useState('');
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);

  // Dispatch state
  const [sending, setSending] = useState(false);
  const [lastDispatch, setLastDispatch] = useState<{
    totalRecipients: number;
    audienceType: 'all' | 'selected';
    subject: string;
    body: string;
  } | null>(null);
  const [copiedBody, setCopiedBody] = useState(false);

  // Sent archive from Firestore
  const [sentHistory, setSentHistory] = useState<TeacherMessageRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Subscribe to sent message records in Firestore
  useEffect(() => {
    setLoadingHistory(true);
    const unsub = subscribeAdminTeacherMessages(
      (items) => {
        setSentHistory(items);
        setLoadingHistory(false);
      },
      () => {
        setLoadingHistory(false);
      }
    );
    return () => unsub();
  }, []);

  // Build deduplicated union of participating teachers from /users + /teacherDirectory
  const unifiedTeachers = useMemo<UnifiedTeacherRecipient[]>(() => {
    const byEmail = new Map<string, UnifiedTeacherRecipient>();

    for (const d of directory) {
      const emailLower = (d.emailLower || d.email || '').trim().toLowerCase();
      if (!emailLower) continue;
      byEmail.set(emailLower, {
        key: emailLower,
        email: d.email.trim(),
        name: d.fullName.trim() || d.email.trim(),
        uid: d.linkedUid || undefined,
        department: d.department || undefined,
        schoolName: d.schoolName || undefined,
        status: d.status === 'suspended' ? 'suspended' : 'active',
        hasAccount: Boolean(d.linkedUid),
        inDirectory: true,
      });
    }

    for (const u of users) {
      const emailLower = (u.email || '').trim().toLowerCase();
      if (!emailLower) continue;
      const existing = byEmail.get(emailLower);
      if (existing) {
        byEmail.set(emailLower, {
          ...existing,
          uid: u.uid,
          name: existing.name || u.displayName || u.email,
          schoolName: existing.schoolName || u.schoolName,
          department: existing.department || u.specialty,
          status: u.accountStatus === 'suspended' ? 'suspended' : existing.status,
          hasAccount: true,
        });
      } else {
        byEmail.set(emailLower, {
          key: emailLower,
          email: u.email.trim(),
          name: u.displayName?.trim() || u.email.trim(),
          uid: u.uid,
          department: u.specialty || undefined,
          schoolName: u.schoolName || undefined,
          status: u.accountStatus === 'suspended' ? 'suspended' : 'active',
          hasAccount: true,
          inDirectory: false,
        });
      }
    }

    return Array.from(byEmail.values()).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  }, [directory, users]);

  const eligibleTeachers = useMemo(
    () => unifiedTeachers.filter((t) => includeSuspended || t.status !== 'suspended'),
    [unifiedTeachers, includeSuspended]
  );

  const signedInEligible = useMemo(
    () => eligibleTeachers.filter((t) => t.hasAccount),
    [eligibleTeachers]
  );

  // Resolve final targeted recipients based on audience mode
  const targetRecipients = useMemo<UnifiedTeacherRecipient[]>(() => {
    if (audienceMode === 'all_active') return eligibleTeachers;
    if (audienceMode === 'signed_in_only') return signedInEligible;
    const chosenSet = new Set(selectedKeys);
    return eligibleTeachers.filter((t) => chosenSet.has(t.key));
  }, [audienceMode, eligibleTeachers, signedInEligible, selectedKeys]);

  const visibleRecipientList = useMemo(() => {
    const q = recipientSearch.trim().toLowerCase();
    const base = audienceMode === 'signed_in_only' ? signedInEligible : eligibleTeachers;
    if (!q) return base;
    return base.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.email.toLowerCase().includes(q) ||
        (t.department || '').toLowerCase().includes(q) ||
        (t.schoolName || '').toLowerCase().includes(q)
    );
  }, [audienceMode, eligibleTeachers, signedInEligible, recipientSearch]);

  const applyTemplate = (templateId: string) => {
    const tpl = TEACHER_MESSAGE_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) return;
    setCategory(tpl.category);
    setSubject(isRtl ? tpl.subjectAr : tpl.subjectEn);
    setBody(isRtl ? tpl.bodyAr : tpl.bodyEn);
  };

  const toggleRecipientKey = (key: string) => {
    setAudienceMode('custom');
    setSelectedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSubject = subject.trim();
    const cleanBody = body.trim();

    if (!cleanSubject || !cleanBody) {
      onFeedback?.(
        'error',
        isRtl
          ? 'يرجى كتابة عنوان الرسالة ونصها قبل الإرسال.'
          : 'Please enter both message subject and body.'
      );
      return;
    }
    if (targetRecipients.length === 0) {
      onFeedback?.(
        'error',
        isRtl
          ? 'يرجى تحديد معلم واحد على الأقل لإرسال الرسالة داخل التطبيق.'
          : 'Please select at least one recipient.'
      );
      return;
    }

    const isBroadcastAll = audienceMode === 'all_active' || audienceMode === 'signed_in_only';
    const targetUids = isBroadcastAll
      ? []
      : targetRecipients.map((r) => r.uid).filter((u): u is string => Boolean(u));

    if (!isBroadcastAll && targetUids.length === 0) {
      onFeedback?.(
        'error',
        isRtl
          ? 'المعلمون المحددون لم يسجّلوا دخولهم في التطبيق بعد. اختر معلمين لديهم حساب فعّال أو أرسل للجميع.'
          : 'Selected teachers have not signed into the app yet. Select signed-in accounts or broadcast to all.'
      );
      return;
    }

    setSending(true);
    setLastDispatch(null);

    try {
      await saveTeacherMessageRecord({
        senderUid: adminUid,
        senderName: adminName || adminEmail,
        category,
        audienceType: isBroadcastAll ? 'all' : 'selected',
        recipientUids: targetUids,
        recipientCount: targetRecipients.length,
        subject: cleanSubject,
        body: cleanBody,
        showInApp: true,
        emailDeliveryMode: 'in_app_only',
        emailSentCount: 0,
        emailFailedCount: 0,
      });

      setLastDispatch({
        totalRecipients: targetRecipients.length,
        audienceType: isBroadcastAll ? 'all' : 'selected',
        subject: cleanSubject,
        body: cleanBody,
      });

      onFeedback?.(
        'success',
        isRtl
          ? `تم نشر الرسالة داخل التطبيق بنجاح إلى ${targetRecipients.length} معلم وستظهر لهم فوراً في صندوق الرسائل.`
          : `In-app message published live to ${targetRecipients.length} teacher(s).`
      );
    } catch (err) {
      onFeedback?.(
        'error',
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذّر نشر الرسالة داخل التطبيق.'
          : 'Failed to publish in-app message.'
      );
    } finally {
      setSending(false);
    }
  };

  const handleCopyBody = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedBody(true);
      window.setTimeout(() => setCopiedBody(false), 2200);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleResetComposer = () => {
    setSubject('');
    setBody('');
    setLastDispatch(null);
    setShowPreview(false);
  };

  const handleDeleteHistory = async (id: string) => {
    setDeletingId(id);
    try {
      await deleteTeacherMessageRecord(id);
      setConfirmDeleteId(null);
      onFeedback?.('success', isRtl ? 'تم حذف الرسالة من السجل.' : 'Message deleted from archive.');
    } catch (err) {
      onFeedback?.(
        'error',
        err instanceof Error ? err.message : isRtl ? 'تعذّر حذف الرسالة.' : 'Delete failed.'
      );
    } finally {
      setDeletingId(null);
    }
  };

  const getCategoryLabel = (cat: TeacherMessageCategory) => {
    if (cat === 'app_update') return isRtl ? 'مستجدات التطبيق' : 'App Updates';
    if (cat === 'private_message') return isRtl ? 'رسالة خاصة' : 'Private Message';
    return isRtl ? 'تعميم إداري' : 'Announcement';
  };

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="space-y-6">
      {/* In-App Messaging Overview Bar */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 sm:px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
            <Smartphone className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-white">
              {isRtl
                ? 'نظام الرسائل الفورية داخل التطبيق'
                : 'Instant In-App Teacher Messaging'}
            </p>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
              {isRtl
                ? 'تصل الرسائل والتعاميم مباشرة وفوراً إلى صندوق رسائل المعلمين ومركز الرسائل الجماعية داخل التطبيق دون الحاجة للبريد الإلكتروني.'
                : 'Messages and announcements are delivered instantly to teachers inside the app inbox and Group Messages Center.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300 shrink-0 font-mono-num tabular-nums">
          <div>
            <span className="text-slate-400">{isRtl ? 'المشاركون:' : 'Teachers:'} </span>
            <strong className="text-[#0B1F3A] dark:text-white">{eligibleTeachers.length}</strong>
          </div>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
          <div>
            <span className="text-slate-400">{isRtl ? 'حسابات فعّالة:' : 'Active:'} </span>
            <strong className="text-emerald-700 dark:text-emerald-400">{signedInEligible.length}</strong>
          </div>
          <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
          <div>
            <span className="text-slate-400">{isRtl ? 'المستهدفون الآن:' : 'Selected:'} </span>
            <strong className="text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]">
              {targetRecipients.length}
            </strong>
          </div>
        </div>
      </section>

      {/* Main 2-Column Messaging Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Start Column (7 cols): In-App Composer */}
        <form
          onSubmit={(e) => void handleSend(e)}
          className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
        >
          <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-[#0B1F3A] dark:text-white">
                {isRtl ? 'كتابة رسالة داخل التطبيق للمعلمين' : 'Compose In-App Message to Teachers'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isRtl
                  ? 'أرسل مستجدات التطبيق أو تعميماً إدارياً أو رسالة خاصة تظهر فوراً داخل التطبيق لجميع المعلمين أو لمعلمين محددين.'
                  : 'Publish app updates, announcements, or private messages directly inside the app for all or selected teachers.'}
              </p>
            </div>
          </div>

          <div className="p-4 sm:p-6 space-y-5">
            {/* Message Category Segmented Control */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-[#0B1F3A] dark:text-slate-200">
                {isRtl ? 'نوع الرسالة' : 'Message Type'}
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {(
                  [
                    {
                      id: 'app_update',
                      label: isRtl ? 'مستجدات التطبيق' : 'App Updates',
                      icon: <Sparkles className="w-3.5 h-3.5" />,
                    },
                    {
                      id: 'private_message',
                      label: isRtl ? 'رسالة خاصة' : 'Private Message',
                      icon: <MessageSquare className="w-3.5 h-3.5" />,
                    },
                    {
                      id: 'announcement',
                      label: isRtl ? 'تعميم إداري' : 'Announcement',
                      icon: <Megaphone className="w-3.5 h-3.5" />,
                    },
                  ] as const
                ).map((item) => {
                  const active = category === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setCategory(item.id)}
                      className={`flex items-center justify-center gap-1.5 px-2.5 py-2.5 sm:py-2 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-[#0B1F3A] dark:hover:text-white'
                      }`}
                    >
                      {item.icon}
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quick Templates */}
            <div className="space-y-2">
              <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                {isRtl ? 'قوالب سريعة جاهزة للتعديل:' : 'Quick editable templates:'}
              </p>
              <div className="flex flex-wrap gap-2">
                {TEACHER_MESSAGE_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => applyTemplate(tpl.id)}
                    className="px-3 py-2 sm:py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-950/60 text-xs font-semibold text-[#0B1F3A] dark:text-slate-200 hover:border-[var(--brand-accent-strong)] transition-colors whitespace-nowrap"
                  >
                    {isRtl ? tpl.titleAr : tpl.titleEn}
                  </button>
                ))}
              </div>
            </div>

            {/* Subject */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="admin-msg-subject"
                  className="font-bold text-[#0B1F3A] dark:text-slate-200"
                >
                  {isRtl ? 'عنوان الرسالة' : 'Message Title'}
                </label>
                <span className="text-[11px] font-mono-num tabular-nums text-slate-400">
                  {subject.length} / 180
                </span>
              </div>
              <input
                id="admin-msg-subject"
                type="text"
                dir={resolveChatTextDir(subject, isRtl)}
                maxLength={180}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder={
                  isRtl
                    ? 'مثال: مستجدات جديدة في منصة المعلّم الذكي لهذا الأسبوع'
                    : 'e.g., New SMART TEACHER AI updates for this week'
                }
                className={`w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-[#0B1F3A] dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[var(--brand-primary)] ${
                  resolveChatTextDir(subject, isRtl) === 'rtl'
                    ? 'text-right chat-arabic-rtl'
                    : 'text-left'
                }`}
              />
            </div>

            {/* Body */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="admin-msg-body"
                  className="font-bold text-[#0B1F3A] dark:text-slate-200"
                >
                  {isRtl ? 'نص الرسالة داخل التطبيق' : 'In-App Message Content'}
                </label>
                <span className="text-[11px] font-mono-num tabular-nums text-slate-400">
                  {body.length} / 4000
                </span>
              </div>
              <textarea
                id="admin-msg-body"
                rows={7}
                dir={resolveChatTextDir(body, isRtl)}
                maxLength={4000}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder={
                  isRtl
                    ? 'اكتب هنا تفاصيل المستجدات أو رسالتك الخاصة للمعلمين المشاركين داخل التطبيق...'
                    : 'Write platform updates or your custom message for teachers inside the app...'
                }
                className={`w-full px-3.5 py-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm leading-relaxed text-[#0B1F3A] dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[var(--brand-primary)] resize-y ${
                  resolveChatTextDir(body, isRtl) === 'rtl'
                    ? 'text-right chat-arabic-rtl'
                    : 'text-left'
                }`}
              />
            </div>

            {/* Optional In-App Message Preview */}
            {showPreview && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-[#F8FAFC] dark:bg-slate-950">
                <div className="bg-[#0B1F3A] px-5 py-4 text-white">
                  <p className="text-[11px] font-bold text-[#D8BA75]">
                    {getCategoryLabel(category)} · {isRtl ? 'إشعار داخل التطبيق' : 'In-App Notification'}
                  </p>
                  <p
                    dir={resolveChatTextDir(subject, isRtl)}
                    className={`text-base font-extrabold mt-1 ${
                      resolveChatTextDir(subject, isRtl) === 'rtl' ? 'text-right chat-arabic-rtl' : 'text-left'
                    }`}
                  >
                    {subject.trim() || (isRtl ? '(بدون عنوان)' : '(No subject)')}
                  </p>
                  <p className="text-[11px] text-slate-300 mt-0.5">{platformName}</p>
                </div>
                <div className="p-5 space-y-2.5 text-xs text-slate-700 dark:text-slate-200">
                  <BidiChatText
                    text={body.trim() || (isRtl ? '(نص الرسالة سيظهر هنا)' : '(Message body)')}
                    defaultRtl={isRtl}
                  />
                  <p className="pt-3 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                    {isRtl
                      ? `مرسلة من: ${adminName || adminEmail}`
                      : `Sent by: ${adminName || adminEmail}`}
                  </p>
                </div>
              </div>
            )}

            {/* Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowPreview((p) => !p)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 sm:py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[var(--brand-accent-strong)] whitespace-nowrap"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>
                  {showPreview
                    ? isRtl
                      ? 'إخفاء المعاينة'
                      : 'Hide Preview'
                    : isRtl
                    ? 'معاينة الرسالة'
                    : 'Preview Message'}
                </span>
              </button>

              <button
                type="submit"
                disabled={sending || targetRecipients.length === 0 || !subject.trim() || !body.trim()}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white text-xs font-bold disabled:opacity-45 whitespace-nowrap transition-colors"
              >
                {sending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4 text-[var(--brand-accent)]" />
                )}
                <span>
                  {sending
                    ? isRtl
                      ? 'جارٍ النشر داخل التطبيق...'
                      : 'Publishing in-app...'
                    : isRtl
                    ? `إرسال داخل التطبيق (${targetRecipients.length} معلم)`
                    : `Send In-App (${targetRecipients.length} Teacher(s))`}
                </span>
              </button>
            </div>

            {/* Post-Dispatch Confirmation */}
            {lastDispatch && (
              <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/30 space-y-3">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div className="text-xs space-y-1 flex-1">
                    <p className="font-extrabold text-[#0B1F3A] dark:text-white">
                      {isRtl
                        ? `تم إرسال الرسالة داخل التطبيق بنجاح إلى ${lastDispatch.totalRecipients} معلم`
                        : `In-App Message Delivered to ${lastDispatch.totalRecipients} Teacher(s)`}
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                      {isRtl
                        ? 'تظهر الرسالة الآن مباشرة في مركز «الرسائل الجماعية» وفي شريط رسائل الإدارة لدى جميع المعلمين المستهدفين.'
                        : 'The message is now live inside the Group Messages Center and top inbox alert for all targeted teachers.'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyBody(`${lastDispatch.subject}\n\n${lastDispatch.body}`)
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap"
                  >
                    {copiedBody ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {copiedBody
                        ? isRtl
                          ? 'تم نسخ النص'
                          : 'Text Copied'
                        : isRtl
                        ? 'نسخ نص الرسالة'
                        : 'Copy Message'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleResetComposer}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132C4E] whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-[#D8BA75]" />
                    <span>{isRtl ? 'كتابة رسالة جديدة' : 'New Message'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </form>

        {/* End Column (5 cols): Participating Teachers Target Picker */}
        <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
              <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                {isRtl ? 'المستلمون داخل التطبيق' : 'In-App Recipients'}
              </h3>
            </div>
            <span className="text-xs font-mono-num tabular-nums font-bold text-[#0B1F3A] dark:text-slate-200">
              {targetRecipients.length} / {eligibleTeachers.length}
            </span>
          </div>

          <div className="p-4 space-y-3.5">
            {/* Audience Mode Segmented Buttons */}
            <div className="grid grid-cols-1 gap-1.5">
              {(
                [
                  {
                    id: 'all_active',
                    label: isRtl
                      ? `جميع المعلمين المشاركين (${eligibleTeachers.length})`
                      : `All Participating Teachers (${eligibleTeachers.length})`,
                    hint: isRtl
                      ? 'تظهر الرسالة داخل التطبيق لكل معلم مشارك حالياً وعند تسجيل الدخول'
                      : 'Visible in-app to all participating teachers',
                  },
                  {
                    id: 'signed_in_only',
                    label: isRtl
                      ? `أصحاب الحسابات الفعّالة فقط (${signedInEligible.length})`
                      : `Signed-in Accounts Only (${signedInEligible.length})`,
                    hint: isRtl
                      ? 'المعلمون الذين سجّلوا دخولهم فعلياً للتطبيق'
                      : 'Teachers who have signed into the app',
                  },
                  {
                    id: 'custom',
                    label: isRtl
                      ? `تحديد مخصص / رسالة فردية (${audienceMode === 'custom' ? targetRecipients.length : selectedKeys.length})`
                      : `Custom Selection / 1-to-1 (${audienceMode === 'custom' ? targetRecipients.length : selectedKeys.length})`,
                    hint: isRtl
                      ? 'اختر معلماً واحداً أو مجموعة محددة من القائمة أدناه'
                      : 'Pick one or more specific teachers below',
                  },
                ] as const
              ).map((opt) => {
                const active = audienceMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setAudienceMode(opt.id);
                      if (opt.id === 'custom' && selectedKeys.length === 0) {
                        setSelectedKeys(signedInEligible.map((t) => t.key));
                      }
                    }}
                    className={`w-full text-start px-3.5 py-2.5 rounded-lg border transition-colors ${
                      active
                        ? 'bg-[#F8FAFC] dark:bg-slate-800/80 border-[var(--brand-primary)] dark:border-[var(--brand-accent)]'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <p className="text-xs font-bold text-[#0B1F3A] dark:text-white">{opt.label}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {opt.hint}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Search & Quick Select Controls */}
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={recipientSearch}
                  onChange={(e) => setRecipientSearch(e.target.value)}
                  placeholder={isRtl ? 'بحث بالاسم أو الإيميل...' : 'Search name or email...'}
                  className="w-full ps-8 pe-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-[#0B1F3A] dark:text-white"
                />
              </div>
              {audienceMode === 'custom' && (
                <button
                  type="button"
                  onClick={() => {
                    const allVisible = visibleRecipientList.map((t) => t.key);
                    const allChecked =
                      allVisible.length > 0 && allVisible.every((k) => selectedKeys.includes(k));
                    setSelectedKeys(
                      allChecked
                        ? selectedKeys.filter((k) => !allVisible.includes(k))
                        : Array.from(new Set([...selectedKeys, ...allVisible]))
                    );
                  }}
                  className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200 whitespace-nowrap"
                >
                  {visibleRecipientList.length > 0 &&
                  visibleRecipientList.every((t) => selectedKeys.includes(t.key))
                    ? isRtl
                      ? 'إلغاء الكل'
                      : 'Clear'
                    : isRtl
                    ? 'تحديد الكل'
                    : 'Select All'}
                </button>
              )}
            </div>

            {/* Scrollable Participating Teachers List */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800 max-h-[300px] overflow-y-auto">
              {visibleRecipientList.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  {isRtl
                    ? 'لا يوجد معلمون مطابقون للبحث الحالي.'
                    : 'No matching teachers found.'}
                </div>
              ) : (
                visibleRecipientList.map((teacher) => {
                  const isSelected =
                    audienceMode !== 'custom' || selectedKeys.includes(teacher.key);
                  return (
                    <label
                      key={teacher.key}
                      className="px-3 py-2.5 flex items-start gap-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleRecipientKey(teacher.key)}
                        className="mt-0.5 rounded accent-[var(--brand-primary)]"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100 truncate">
                            {teacher.name}
                          </p>
                          <span className="text-[10px] text-slate-400 shrink-0">
                            {teacher.hasAccount && teacher.inDirectory
                              ? isRtl
                                ? 'مسجل · دليل'
                                : 'Account · Dir'
                              : teacher.hasAccount
                              ? isRtl
                                ? 'حساب فعّال'
                                : 'Account'
                              : isRtl
                              ? 'دليل'
                              : 'Directory'}
                          </span>
                        </div>
                        <p className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400 truncate">
                          {teacher.email}
                        </p>
                      </div>
                    </label>
                  );
                })
              )}
            </div>

            <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
              <label className="inline-flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeSuspended}
                  onChange={(e) => setIncludeSuspended(e.target.checked)}
                  className="rounded accent-[var(--brand-primary)]"
                />
                <span>
                  {isRtl ? 'تضمين الحسابات الموقوفة مؤقتاً' : 'Include suspended accounts'}
                </span>
              </label>
            </div>
          </div>
        </section>
      </div>

      {/* Sent Messages History Archive */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Inbox className="w-4 h-4 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
            <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
              {isRtl
                ? `سجل الرسائل المنشورة داخل التطبيق (${sentHistory.length})`
                : `Published In-App Messages Log (${sentHistory.length})`}
            </h3>
          </div>
        </div>

        {loadingHistory ? (
          <div className="p-8 text-center text-xs text-slate-500">
            {isRtl ? 'جارٍ تحميل سجل الرسائل...' : 'Loading message archive...'}
          </div>
        ) : sentHistory.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            {isRtl
              ? 'لم يتم إرسال أي رسائل داخل التطبيق بعد. اكتب أول رسالة من النموذج أعلاه.'
              : 'No in-app messages have been published yet. Compose your first message above.'}
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {sentHistory.map((msg) => {
              const isExpanded = expandedHistoryId === msg.id;
              return (
                <div key={msg.id} className="p-4 sm:px-6 space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-bold text-[#0B1F3A] dark:text-slate-200">
                          {getCategoryLabel(msg.category)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num tabular-nums">
                          {formatTeacherMessageTimestamp(msg.createdAt, lang)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num tabular-nums">
                          {isRtl
                            ? `${msg.recipientCount} مستلم`
                            : `${msg.recipientCount} recipient(s)`}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                          {isRtl ? 'رسالة داخل التطبيق' : 'In-App Message'}
                        </span>
                      </div>
                      <p className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                        {msg.subject}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setExpandedHistoryId(isExpanded ? null : msg.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap"
                      >
                        <span>
                          {isExpanded
                            ? isRtl
                              ? 'إخفاء'
                              : 'Hide'
                            : isRtl
                            ? 'عرض النص'
                            : 'Read'}
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>

                      {confirmDeleteId === msg.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={deletingId === msg.id}
                            onClick={() => void handleDeleteHistory(msg.id)}
                            className="px-2.5 py-2 sm:py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold whitespace-nowrap"
                          >
                            {isRtl ? 'تأكيد الحذف' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-2 sm:py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs"
                          >
                            {isRtl ? 'إلغاء' : 'Cancel'}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(msg.id)}
                          aria-label={isRtl ? 'حذف الرسالة' : 'Delete message'}
                          className="p-2 sm:p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="p-4 rounded-lg bg-[#F8FAFC] dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                      <BidiChatText
                        text={msg.body}
                        defaultRtl={isRtl}
                        className="text-xs text-slate-700 dark:text-slate-200"
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
