import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bell,
  BellRing,
  BookOpen,
  CheckCheck,
  CheckCircle2,
  Lightbulb,
  Loader2,
  Megaphone,
  MessageSquare,
  Pin,
  PinOff,
  Search,
  Send,
  Shield,
  Trash2,
  Users,
} from 'lucide-react';
import {
  createGroupMessage,
  deleteGroupMessage,
  deleteTeacherMessageRecord,
  formatTeacherMessageTimestamp,
  loadReadGroupMessageIds,
  loadReadTeacherMessageIds,
  MESSAGES_READ_UPDATED_EVENT,
  saveReadGroupMessageIds,
  saveReadTeacherMessageIds,
  saveTeacherMessageRecord,
  subscribeGroupMessages,
  subscribeTeacherInboxMessages,
  toggleGroupMessagePin,
} from '../services/teacherMessagesService';
import type {
  AppLanguage,
  GroupMessageRecord,
  GroupMessageTopic,
  TeacherMessageCategory,
  TeacherMessageRecord,
} from '../types/lesson';
import { BidiChatText, resolveChatTextDir } from './BidiChatText';

interface GroupMessagesCenterProps {
  uid: string;
  displayName: string;
  schoolName?: string;
  isAdmin: boolean;
  emailVerified: boolean;
  isDemoSession: boolean;
  lang: AppLanguage;
  onOpenAdminEmailMessaging?: () => void;
}

type CenterTab = 'group' | 'official';

export const GroupMessagesCenter: React.FC<GroupMessagesCenterProps> = ({
  uid,
  displayName,
  schoolName,
  isAdmin,
  emailVerified,
  isDemoSession,
  lang,
  onOpenAdminEmailMessaging,
}) => {
  const isRtl = lang === 'ar';

  const [activeTab, setActiveTab] = useState<CenterTab>(() => {
    try {
      const saved = window.sessionStorage.getItem('smart_teacher_messages_target_tab');
      if (saved === 'group' || saved === 'official') {
        window.sessionStorage.removeItem('smart_teacher_messages_target_tab');
        return saved;
      }
    } catch {
      // Ignore
    }
    return 'group';
  });

  useEffect(() => {
    const onSwitchTab = (e: Event) => {
      const target = (e as CustomEvent<{ tab?: CenterTab }>).detail?.tab;
      if (target === 'group' || target === 'official') {
        setActiveTab(target);
      }
    };
    window.addEventListener('smartteacher:messages-switch-tab', onSwitchTab);
    return () => window.removeEventListener('smartteacher:messages-switch-tab', onSwitchTab);
  }, []);

  const [browserNotifPerm, setBrowserNotifPerm] = useState<'default' | 'granted' | 'denied' | 'unsupported'>(() => {
    if (typeof Notification === 'undefined') return 'unsupported';
    return Notification.permission;
  });
  const [groupMessages, setGroupMessages] = useState<GroupMessageRecord[]>([]);
  const [officialMessages, setOfficialMessages] = useState<TeacherMessageRecord[]>([]);
  const [loadingGroup, setLoadingGroup] = useState(!isDemoSession);
  const [loadingOfficial, setLoadingOfficial] = useState(!isDemoSession);

  const [readGroupIds, setReadGroupIds] = useState<Set<string>>(() =>
    loadReadGroupMessageIds(uid)
  );
  const [readOfficialIds, setReadOfficialIds] = useState<Set<string>>(() =>
    loadReadTeacherMessageIds(uid)
  );

  // Filters & search
  const [searchQuery, setSearchQuery] = useState('');
  const [topicFilter, setTopicFilter] = useState<'all' | GroupMessageTopic>('all');
  const [unreadOnly, setUnreadOnly] = useState(false);

  // Group message composer state
  const [topic, setTopic] = useState<GroupMessageTopic>('general');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [pinOnPost, setPinOnPost] = useState(false);
  const [sendingGroup, setSendingGroup] = useState(false);

  // Quick official admin in-app broadcast state
  const [officialCategory, setOfficialCategory] = useState<TeacherMessageCategory>('app_update');
  const [officialSubject, setOfficialSubject] = useState('');
  const [officialBody, setOfficialBody] = useState('');
  const [sendingOfficial, setSendingOfficial] = useState(false);

  // Feedback & moderation state
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyMessageId, setBusyMessageId] = useState<string | null>(null);

  useEffect(() => {
    setReadGroupIds(loadReadGroupMessageIds(uid));
    setReadOfficialIds(loadReadTeacherMessageIds(uid));

    const handleSync = () => {
      setReadGroupIds(loadReadGroupMessageIds(uid));
      setReadOfficialIds(loadReadTeacherMessageIds(uid));
    };
    window.addEventListener(MESSAGES_READ_UPDATED_EVENT, handleSync);
    return () => window.removeEventListener(MESSAGES_READ_UPDATED_EVENT, handleSync);
  }, [uid]);

  useEffect(() => {
    if (isDemoSession || !uid || uid === 'demo' || !emailVerified) {
      setGroupMessages([]);
      setOfficialMessages([]);
      setLoadingGroup(false);
      setLoadingOfficial(false);
      return;
    }

    setLoadingGroup(true);
    const unsubGroup = subscribeGroupMessages(
      (items) => {
        setGroupMessages(items);
        setLoadingGroup(false);
      },
      () => setLoadingGroup(false)
    );

    setLoadingOfficial(true);
    const unsubOfficial = subscribeTeacherInboxMessages(
      uid,
      (items) => {
        setOfficialMessages(items);
        setLoadingOfficial(false);
      },
      () => setLoadingOfficial(false)
    );

    return () => {
      unsubGroup();
      unsubOfficial();
    };
  }, [uid, isDemoSession, emailVerified]);

  const unreadGroupCount = useMemo(
    () => groupMessages.filter((m) => m.senderUid !== uid && !readGroupIds.has(m.id)).length,
    [groupMessages, readGroupIds, uid]
  );

  const unreadOfficialCount = useMemo(
    () => officialMessages.filter((m) => !readOfficialIds.has(m.id)).length,
    [officialMessages, readOfficialIds]
  );

  const totalUnread = unreadGroupCount + unreadOfficialCount;

  const markGroupRead = (id: string) => {
    if (readGroupIds.has(id)) return;
    const next = new Set(readGroupIds);
    next.add(id);
    setReadGroupIds(next);
    saveReadGroupMessageIds(uid, next);
  };

  const markOfficialRead = (id: string) => {
    if (readOfficialIds.has(id)) return;
    const next = new Set(readOfficialIds);
    next.add(id);
    setReadOfficialIds(next);
    saveReadTeacherMessageIds(uid, next);
  };

  const markAllRead = () => {
    const nextGroup = new Set(readGroupIds);
    groupMessages.forEach((m) => nextGroup.add(m.id));
    setReadGroupIds(nextGroup);
    saveReadGroupMessageIds(uid, nextGroup);

    const nextOfficial = new Set(readOfficialIds);
    officialMessages.forEach((m) => nextOfficial.add(m.id));
    setReadOfficialIds(nextOfficial);
    saveReadTeacherMessageIds(uid, nextOfficial);
  };

  const filteredGroupMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return groupMessages.filter((m) => {
      if (topicFilter !== 'all' && m.topic !== topicFilter) return false;
      if (unreadOnly && readGroupIds.has(m.id)) return false;
      if (!q) return true;
      return (
        m.subject.toLowerCase().includes(q) ||
        m.body.toLowerCase().includes(q) ||
        m.senderName.toLowerCase().includes(q) ||
        (m.senderSchool || '').toLowerCase().includes(q)
      );
    });
  }, [groupMessages, searchQuery, topicFilter, unreadOnly, readGroupIds]);

  const filteredOfficialMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return officialMessages.filter((m) => {
      if (unreadOnly && readOfficialIds.has(m.id)) return false;
      if (!q) return true;
      return (
        m.subject.toLowerCase().includes(q) ||
        m.body.toLowerCase().includes(q) ||
        m.senderName.toLowerCase().includes(q)
      );
    });
  }, [officialMessages, searchQuery, unreadOnly, readOfficialIds]);

  const getTopicMeta = (t: GroupMessageTopic) => {
    switch (t) {
      case 'curriculum':
        return {
          label: isRtl ? 'استفسار منهجي' : 'Curriculum Q&A',
          icon: <BookOpen className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />,
        };
      case 'activity_idea':
        return {
          label: isRtl ? 'فكرة نشاط أو استراتيجية' : 'Activity & Strategy Idea',
          icon: <Lightbulb className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />,
        };
      case 'announcement':
        return {
          label: isRtl ? 'إعلان جماعي' : 'Group Announcement',
          icon: <Megaphone className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />,
        };
      default:
        return {
          label: isRtl ? 'تعاون وتبادل خبرات' : 'Peer Collaboration',
          icon: <Users className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />,
        };
    }
  };

  const getOfficialCategoryLabel = (cat: TeacherMessageCategory) => {
    if (cat === 'app_update') return isRtl ? 'مستجدات التطبيق' : 'App Updates';
    if (cat === 'private_message') return isRtl ? 'رسالة خاصة' : 'Private Message';
    return isRtl ? 'تعميم إداري' : 'Announcement';
  };

  const handleSendGroupMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const cleanSubject = subject.trim();
    const cleanBody = body.trim();
    if (!cleanSubject || !cleanBody) {
      setFeedback({
        type: 'error',
        text: isRtl
          ? 'يرجى كتابة عنوان الرسالة ومحتواها قبل الإرسال.'
          : 'Please enter both a subject and message content.',
      });
      return;
    }

    setSendingGroup(true);
    try {
      const created = await createGroupMessage({
        senderUid: uid,
        senderName: displayName || (isRtl ? 'معلم مشارك' : 'Participating Teacher'),
        senderSchool: schoolName,
        senderRole: isAdmin ? 'admin' : 'teacher',
        topic,
        subject: cleanSubject,
        body: cleanBody,
        pinned: isAdmin ? pinOnPost : false,
      });
      markGroupRead(created.id);
      setSubject('');
      setBody('');
      setPinOnPost(false);
      setFeedback({
        type: 'success',
        text: isRtl
          ? 'تم إرسال رسالتك الجماعية عبر التطبيق وستظهر فوراً لجميع المعلمين المشاركين.'
          : 'Your group message is now live for all participating teachers.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : isRtl
            ? 'تعذّر إرسال الرسالة الجماعية.'
            : 'Failed to send group message.',
      });
    } finally {
      setSendingGroup(false);
    }
  };

  const handleSendOfficialBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setFeedback(null);
    const cleanSubject = officialSubject.trim();
    const cleanBody = officialBody.trim();
    if (!cleanSubject || !cleanBody) {
      setFeedback({
        type: 'error',
        text: isRtl
          ? 'يرجى كتابة عنوان البث الإداري ومحتواه.'
          : 'Please enter both broadcast subject and content.',
      });
      return;
    }

    setSendingOfficial(true);
    try {
      const created = await saveTeacherMessageRecord({
        senderUid: uid,
        senderName: displayName || (isRtl ? 'إدارة المنصة' : 'Platform Admin'),
        category: officialCategory,
        audienceType: 'all',
        recipientUids: [],
        recipientCount: 1,
        subject: cleanSubject,
        body: cleanBody,
        showInApp: true,
        emailDeliveryMode: 'in_app_only',
        emailSentCount: 0,
        emailFailedCount: 0,
      });
      markOfficialRead(created.id);
      setOfficialSubject('');
      setOfficialBody('');
      setFeedback({
        type: 'success',
        text: isRtl
          ? 'تم نشر الرسالة الإدارية الجماعية عبر التطبيق لجميع المعلمين بنجاح.'
          : 'Official in-app broadcast published to all teachers.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : isRtl
            ? 'تعذّر نشر الرسالة الإدارية.'
            : 'Failed to publish official broadcast.',
      });
    } finally {
      setSendingOfficial(false);
    }
  };

  const handleTogglePin = async (msg: GroupMessageRecord) => {
    if (!isAdmin) return;
    setBusyMessageId(msg.id);
    try {
      await toggleGroupMessagePin(msg.id, !msg.pinned);
    } catch {
      setFeedback({
        type: 'error',
        text: isRtl ? 'تعذّر تحديث حالة التثبيت.' : 'Failed to update pin status.',
      });
    } finally {
      setBusyMessageId(null);
    }
  };

  const handleDeleteGroup = async (id: string) => {
    setBusyMessageId(id);
    try {
      await deleteGroupMessage(id);
      setConfirmDeleteId(null);
      setFeedback({
        type: 'success',
        text: isRtl ? 'تم حذف الرسالة الجماعية.' : 'Group message deleted.',
      });
    } catch {
      setFeedback({
        type: 'error',
        text: isRtl ? 'تعذّر حذف الرسالة.' : 'Failed to delete message.',
      });
    } finally {
      setBusyMessageId(null);
    }
  };

  const handleDeleteOfficial = async (id: string) => {
    if (!isAdmin) return;
    setBusyMessageId(id);
    try {
      await deleteTeacherMessageRecord(id);
      setConfirmDeleteId(null);
      setFeedback({
        type: 'success',
        text: isRtl ? 'تم حذف الرسالة الإدارية.' : 'Official broadcast deleted.',
      });
    } catch {
      setFeedback({
        type: 'error',
        text: isRtl ? 'تعذّر حذف الرسالة الإدارية.' : 'Failed to delete broadcast.',
      });
    } finally {
      setBusyMessageId(null);
    }
  };

  const canPost = !isDemoSession && Boolean(uid && uid !== 'demo') && emailVerified;

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="max-w-6xl mx-auto space-y-6">
      {/* Top Page Header */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-6 py-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <h1 className="text-xl font-extrabold text-[#0B1F3A] dark:text-white tracking-tight">
            {isRtl ? 'الرسائل الجماعية عبر التطبيق' : 'In-App Group Messages'}
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {isRtl
              ? 'أرسل رسائل جماعية فورية لجميع المعلمين المشاركين داخل التطبيق، وتابع تعاميم الإدارة ومستجدات المنصة.'
              : 'Send real-time group messages to all participating teachers inside the app and follow platform announcements.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {browserNotifPerm !== 'unsupported' && browserNotifPerm !== 'denied' && (
            <button
              type="button"
              onClick={async () => {
                if (browserNotifPerm === 'granted') return;
                try {
                  const res = await Notification.requestPermission();
                  setBrowserNotifPerm(res);
                  if (res === 'granted') {
                    setFeedback({
                      type: 'success',
                      text: isRtl
                        ? 'تم تفعيل إشعارات المتصفح لرسائل إدارة المنصة الجماعية بنجاح.'
                        : 'Browser alerts enabled for platform admin broadcasts.',
                    });
                  }
                } catch {
                  // Ignore in restricted environments
                }
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-bold whitespace-nowrap transition ${
                browserNotifPerm === 'granted'
                  ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                  : 'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50 cursor-pointer'
              }`}
            >
              {browserNotifPerm === 'granted' ? (
                <BellRing className="w-3.5 h-3.5" />
              ) : (
                <Bell className="w-3.5 h-3.5" />
              )}
              <span>
                {browserNotifPerm === 'granted'
                  ? isRtl
                    ? 'إشعارات الإدارة مفعّلة'
                    : 'Admin Alerts On'
                  : isRtl
                  ? 'تفعيل إشعارات المتصفح'
                  : 'Enable Browser Alerts'}
              </span>
            </button>
          )}
          {totalUnread > 0 && (
            <button
              type="button"
              onClick={markAllRead}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>
                {isRtl ? `تحديد الكل كمقروء (${totalUnread})` : `Mark all read (${totalUnread})`}
              </span>
            </button>
          )}
          {isAdmin && onOpenAdminEmailMessaging && (
            <button
              type="button"
              onClick={onOpenAdminEmailMessaging}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[var(--brand-accent-strong)] whitespace-nowrap"
            >
              <MessageSquare className="w-3.5 h-3.5 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
              <span>{isRtl ? 'لوحة رسائل الإدارة' : 'Admin In-App Messaging'}</span>
            </button>
          )}
        </div>
      </section>

      {/* Feedback Notice */}
      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border flex items-center gap-2.5 text-xs font-semibold ${
            feedback.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Segmented Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/90 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab('group')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
              activeTab === 'group'
                ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-[#0B1F3A] dark:hover:text-white'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>{isRtl ? 'الرسائل الجماعية للمعلمين' : 'Teachers Group Board'}</span>
            <span className="font-mono-num tabular-nums text-[11px] opacity-75">
              ({groupMessages.length})
            </span>
            {unreadGroupCount > 0 && (
              <span className="font-mono-num tabular-nums text-[11px] font-extrabold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]">
                · {unreadGroupCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('official')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
              activeTab === 'official'
                ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-[#0B1F3A] dark:hover:text-white'
            }`}
          >
            <Megaphone className="w-3.5 h-3.5" />
            <span>{isRtl ? 'رسائل الإدارة والمستجدات' : 'Admin Broadcasts'}</span>
            <span className="font-mono-num tabular-nums text-[11px] opacity-75">
              ({officialMessages.length})
            </span>
            {unreadOfficialCount > 0 && (
              <span className="font-mono-num tabular-nums text-[11px] font-extrabold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]">
                · {unreadOfficialCount}
              </span>
            )}
          </button>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setUnreadOnly((prev) => !prev)}
            aria-pressed={unreadOnly}
            className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-bold whitespace-nowrap transition-colors ${
              unreadOnly
                ? 'bg-[var(--brand-primary)] border-[var(--brand-primary)] text-white'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[var(--brand-accent-strong)]'
            }`}
          >
            <span>{isRtl ? 'غير المقروء فقط' : 'Unread only'}</span>
            {totalUnread > 0 && (
              <span className="font-mono-num tabular-nums opacity-85">({totalUnread})</span>
            )}
          </button>

          <div className="relative flex-1 sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="text"
              dir={resolveChatTextDir(searchQuery, isRtl)}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isRtl ? 'بحث في الرسائل...' : 'Search messages...'}
              className={`w-full ps-8 pe-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-[#0B1F3A] dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[var(--brand-primary)] ${
                resolveChatTextDir(searchQuery, isRtl) === 'rtl' ? 'text-right' : 'text-left'
              }`}
            />
          </div>
        </div>
      </div>

      {activeTab === 'group' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Compose Group Message Panel (5 cols) */}
          <form
            onSubmit={(e) => void handleSendGroupMessage(e)}
            className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                {isRtl ? 'إرسال رسالة جماعية جديدة' : 'Post New Group Message'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {isRtl
                  ? 'تصل الرسالة فوراً داخل التطبيق لجميع المعلمين المشاركين.'
                  : 'Delivered live inside the app to all participating teachers.'}
              </p>
            </div>

            <div className="p-5 space-y-4">
              {!canPost && (
                <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
                  {isDemoSession
                    ? isRtl
                      ? 'سجّل الدخول بحسابك كمعلم لتتمكن من إرسال الرسائل الجماعية عبر التطبيق.'
                      : 'Sign in with your teacher account to send group messages.'
                    : isRtl
                    ? 'يرجى تأكيد بريدك الإلكتروني أولاً لتفعيل إرسال الرسائل الجماعية.'
                    : 'Please verify your email first to post group messages.'}
                </div>
              )}

              {/* Topic Selector */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[#0B1F3A] dark:text-slate-200">
                  {isRtl ? 'تصنيف الرسالة' : 'Topic'}
                </label>
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                  {(
                    [
                      { id: 'general', label: isRtl ? 'تعاون وخبرات' : 'Collaboration' },
                      { id: 'curriculum', label: isRtl ? 'استفسار منهجي' : 'Curriculum' },
                      { id: 'activity_idea', label: isRtl ? 'فكرة أو نشاط' : 'Activity Idea' },
                      { id: 'announcement', label: isRtl ? 'إعلان جماعي' : 'Announcement' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTopic(item.id)}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                        topic === item.id
                          ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-[#0B1F3A] dark:hover:text-white'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Subject */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <label
                    htmlFor="group-msg-subject"
                    className="font-bold text-[#0B1F3A] dark:text-slate-200"
                  >
                    {isRtl ? 'عنوان الرسالة' : 'Subject'}
                  </label>
                  <span className="text-[11px] font-mono-num tabular-nums text-slate-400">
                    {subject.length} / 180
                  </span>
                </div>
                <input
                  id="group-msg-subject"
                  type="text"
                  dir={resolveChatTextDir(subject, isRtl)}
                  maxLength={180}
                  disabled={!canPost || sendingGroup}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder={
                    isRtl
                      ? 'مثال: مشاركة نشاط تفاعلي ناجح لحصة اليوم'
                      : 'e.g., Sharing an engaging classroom activity idea'
                  }
                  className={`w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-[#0B1F3A] dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[var(--brand-primary)] disabled:opacity-50 ${
                    resolveChatTextDir(subject, isRtl) === 'rtl'
                      ? 'text-right chat-arabic-rtl'
                      : 'text-left'
                  }`}
                />
              </div>

              {/* Body */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <label
                    htmlFor="group-msg-body"
                    className="font-bold text-[#0B1F3A] dark:text-slate-200"
                  >
                    {isRtl ? 'نص الرسالة الجماعية' : 'Message'}
                  </label>
                  <span className="text-[11px] font-mono-num tabular-nums text-slate-400">
                    {body.length} / 3000
                  </span>
                </div>
                <textarea
                  id="group-msg-body"
                  rows={6}
                  dir={resolveChatTextDir(body, isRtl)}
                  maxLength={3000}
                  disabled={!canPost || sendingGroup}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder={
                    isRtl
                      ? 'اكتب رسالتك الجماعية لزملائك المعلمين هنا...'
                      : 'Write your group message to fellow teachers here...'
                  }
                  className={`w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs leading-relaxed text-[#0B1F3A] dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[var(--brand-primary)] disabled:opacity-50 resize-y ${
                    resolveChatTextDir(body, isRtl) === 'rtl'
                      ? 'text-right chat-arabic-rtl'
                      : 'text-left'
                  }`}
                />
              </div>

              {isAdmin && (
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pinOnPost}
                    onChange={(e) => setPinOnPost(e.target.checked)}
                    className="rounded accent-[var(--brand-primary)]"
                  />
                  <span>{isRtl ? 'تثبيت الرسالة أعلى القائمة' : 'Pin message to top'}</span>
                </label>
              )}

              <button
                type="submit"
                disabled={!canPost || sendingGroup || !subject.trim() || !body.trim()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white text-xs font-bold disabled:opacity-45 transition-colors whitespace-nowrap"
              >
                {sendingGroup ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4 text-[var(--brand-accent)]" />
                )}
                <span>
                  {sendingGroup
                    ? isRtl
                      ? 'جارٍ الإرسال...'
                      : 'Sending...'
                    : isRtl
                    ? 'إرسال رسالة جماعية عبر التطبيق'
                    : 'Send Group Message In-App'}
                </span>
              </button>
            </div>
          </form>

          {/* Live Group Messages Feed (7 cols) */}
          <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    { id: 'all', label: isRtl ? 'الكل' : 'All' },
                    { id: 'general', label: isRtl ? 'تعاون' : 'Collab' },
                    { id: 'curriculum', label: isRtl ? 'منهج' : 'Curriculum' },
                    { id: 'activity_idea', label: isRtl ? 'أنشطة' : 'Activities' },
                    { id: 'announcement', label: isRtl ? 'إعلانات' : 'Announcements' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setTopicFilter(f.id)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap ${
                      topicFilter === f.id
                        ? 'bg-[#0B1F3A] dark:bg-slate-700 text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <span className="text-[11px] font-mono-num tabular-nums text-slate-500 dark:text-slate-400">
                {filteredGroupMessages.length} {isRtl ? 'رسالة' : 'messages'}
              </span>
            </div>

            {loadingGroup ? (
              <div className="p-10 text-center text-xs text-slate-500 dark:text-slate-400 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{isRtl ? 'جارٍ تحميل الرسائل الجماعية...' : 'Loading group messages...'}</span>
              </div>
            ) : filteredGroupMessages.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <MessageSquare className="w-7 h-7 text-slate-300 dark:text-slate-700 mx-auto" />
                <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-200">
                  {isRtl ? 'لا توجد رسائل جماعية بعد' : 'No group messages yet'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isRtl
                    ? 'ابدأ بكتابة أول رسالة جماعية للمعلمين المشاركين من النموذج المجاور.'
                    : 'Write the first group message to participating teachers using the composer.'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredGroupMessages.map((msg) => {
                  const meta = getTopicMeta(msg.topic);
                  const isUnread = msg.senderUid !== uid && !readGroupIds.has(msg.id);
                  const canDelete = isAdmin || msg.senderUid === uid;

                  return (
                    <article
                      key={msg.id}
                      onMouseEnter={() => isUnread && markGroupRead(msg.id)}
                      onClick={() => isUnread && markGroupRead(msg.id)}
                      className={`px-5 py-4 space-y-2 transition-colors ${
                        msg.pinned
                          ? 'bg-amber-50/40 dark:bg-amber-950/15'
                          : isUnread
                          ? 'bg-slate-50/80 dark:bg-slate-800/35'
                          : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            {msg.pinned && (
                              <>
                                <span className="inline-flex items-center gap-1 font-bold text-amber-700 dark:text-amber-400">
                                  <Pin className="w-3 h-3" />
                                  <span>{isRtl ? 'مثبّتة' : 'Pinned'}</span>
                                </span>
                                <span aria-hidden="true">·</span>
                              </>
                            )}
                            <span className="inline-flex items-center gap-1 font-bold text-[#0B1F3A] dark:text-slate-200">
                              {meta.icon}
                              <span>{meta.label}</span>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-300">
                              {msg.senderRole === 'admin' && (
                                <Shield className="w-3 h-3 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
                              )}
                              <span>{msg.senderName}</span>
                            </span>
                            {msg.senderSchool && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{msg.senderSchool}</span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-num tabular-nums">
                              {formatTeacherMessageTimestamp(msg.createdAt, lang)}
                            </span>
                            {isUnread && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-extrabold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]">
                                  {isRtl ? 'جديد' : 'New'}
                                </span>
                              </>
                            )}
                          </div>

                          <h3
                            dir={resolveChatTextDir(msg.subject, isRtl)}
                            className={`text-sm font-extrabold text-[#0B1F3A] dark:text-white leading-snug ${
                              resolveChatTextDir(msg.subject, isRtl) === 'rtl'
                                ? 'text-right chat-arabic-rtl'
                                : 'text-left'
                            }`}
                          >
                            {msg.subject}
                          </h3>
                        </div>

                        {(isAdmin || canDelete) && (
                          <div className="flex items-center gap-1 shrink-0">
                            {isAdmin && (
                              <button
                                type="button"
                                disabled={busyMessageId === msg.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleTogglePin(msg);
                                }}
                                title={
                                  msg.pinned
                                    ? isRtl
                                      ? 'إلغاء التثبيت'
                                      : 'Unpin'
                                    : isRtl
                                    ? 'تثبيت الرسالة'
                                    : 'Pin message'
                                }
                                className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-amber-600 dark:hover:text-amber-400 disabled:opacity-40"
                              >
                                {msg.pinned ? (
                                  <PinOff className="w-3.5 h-3.5" />
                                ) : (
                                  <Pin className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                            {canDelete &&
                              (confirmDeleteId === msg.id ? (
                                <div
                                  className="flex items-center gap-1"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    disabled={busyMessageId === msg.id}
                                    onClick={() => void handleDeleteGroup(msg.id)}
                                    className="px-2 py-1 rounded-md bg-red-600 text-white text-[11px] font-bold whitespace-nowrap"
                                  >
                                    {isRtl ? 'حذف' : 'Delete'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px]"
                                  >
                                    {isRtl ? 'إلغاء' : 'Cancel'}
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setConfirmDeleteId(msg.id);
                                  }}
                                  aria-label={isRtl ? 'حذف الرسالة' : 'Delete message'}
                                  className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-red-600"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              ))}
                          </div>
                        )}
                      </div>

                      <BidiChatText
                        text={msg.body}
                        defaultRtl={isRtl}
                        className="text-xs text-slate-700 dark:text-slate-200"
                      />
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Quick Admin In-App Official Broadcast Form */}
          {isAdmin && canPost && (
            <form
              onSubmit={(e) => void handleSendOfficialBroadcast(e)}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                    {isRtl
                      ? 'إرسال رسالة إدارية جماعية فورية عبر التطبيق'
                      : 'Quick Official In-App Broadcast to All Teachers'}
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {isRtl
                      ? 'تصل فوراً إلى صندوق رسائل الإدارة لدى جميع المعلمين المسجلين.'
                      : 'Delivered immediately to every teacher’s official inbox inside the app.'}
                  </p>
                </div>
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                  {(
                    [
                      { id: 'app_update', label: isRtl ? 'مستجدات' : 'Update' },
                      { id: 'announcement', label: isRtl ? 'تعميم' : 'Notice' },
                      { id: 'private_message', label: isRtl ? 'رسالة خاصة' : 'Message' },
                    ] as const
                  ).map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setOfficialCategory(cat.id)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold whitespace-nowrap ${
                        officialCategory === cat.id
                          ? 'bg-white dark:bg-slate-700 text-[#0B1F3A] dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <input
                  type="text"
                  dir={resolveChatTextDir(officialSubject, isRtl)}
                  maxLength={180}
                  value={officialSubject}
                  onChange={(e) => setOfficialSubject(e.target.value)}
                  placeholder={isRtl ? 'عنوان التعميم أو المستجد...' : 'Broadcast title...'}
                  className={`md:col-span-5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-[#0B1F3A] dark:text-white ${
                    resolveChatTextDir(officialSubject, isRtl) === 'rtl'
                      ? 'text-right chat-arabic-rtl'
                      : 'text-left'
                  }`}
                />
                <input
                  type="text"
                  dir={resolveChatTextDir(officialBody, isRtl)}
                  maxLength={4000}
                  value={officialBody}
                  onChange={(e) => setOfficialBody(e.target.value)}
                  placeholder={
                    isRtl ? 'نص الرسالة الإدارية لجميع المعلمين...' : 'Message body for all teachers...'
                  }
                  className={`md:col-span-5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-[#0B1F3A] dark:text-white ${
                    resolveChatTextDir(officialBody, isRtl) === 'rtl'
                      ? 'text-right chat-arabic-rtl'
                      : 'text-left'
                  }`}
                />
                <button
                  type="submit"
                  disabled={sendingOfficial || !officialSubject.trim() || !officialBody.trim()}
                  className="md:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white text-xs font-bold disabled:opacity-45 whitespace-nowrap"
                >
                  {sendingOfficial ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
                  )}
                  <span>{isRtl ? 'إرسال فوري' : 'Broadcast'}</span>
                </button>
              </div>
            </form>
          )}

          {/* Official Messages List */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {loadingOfficial ? (
              <div className="p-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{isRtl ? 'جارٍ تحميل رسائل الإدارة...' : 'Loading broadcasts...'}</span>
              </div>
            ) : filteredOfficialMessages.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Megaphone className="w-7 h-7 text-slate-300 dark:text-slate-700 mx-auto" />
                <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-200">
                  {isRtl ? 'لا توجد رسائل إدارية حالياً' : 'No official broadcasts yet'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredOfficialMessages.map((msg) => {
                  const isUnread = !readOfficialIds.has(msg.id);
                  return (
                    <article
                      key={msg.id}
                      onMouseEnter={() => isUnread && markOfficialRead(msg.id)}
                      onClick={() => isUnread && markOfficialRead(msg.id)}
                      className={`px-6 py-4 space-y-2 ${
                        isUnread ? 'bg-slate-50/80 dark:bg-slate-800/35' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="font-bold text-[#0B1F3A] dark:text-slate-200">
                              {getOfficialCategoryLabel(msg.category)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{msg.senderName}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-num tabular-nums">
                              {formatTeacherMessageTimestamp(msg.createdAt, lang)}
                            </span>
                            {isUnread && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-extrabold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]">
                                  {isRtl ? 'جديد' : 'New'}
                                </span>
                              </>
                            )}
                          </div>
                          <h3
                            dir={resolveChatTextDir(msg.subject, isRtl)}
                            className={`text-sm font-extrabold text-[#0B1F3A] dark:text-white ${
                              resolveChatTextDir(msg.subject, isRtl) === 'rtl'
                                ? 'text-right chat-arabic-rtl'
                                : 'text-left'
                            }`}
                          >
                            {msg.subject}
                          </h3>
                        </div>

                        {isAdmin &&
                          (confirmDeleteId === msg.id ? (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={busyMessageId === msg.id}
                                onClick={() => void handleDeleteOfficial(msg.id)}
                                className="px-2 py-1 rounded-md bg-red-600 text-white text-[11px] font-bold"
                              >
                                {isRtl ? 'حذف' : 'Delete'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px]"
                              >
                                {isRtl ? 'إلغاء' : 'Cancel'}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(msg.id)}
                              aria-label={isRtl ? 'حذف الرسالة' : 'Delete message'}
                              className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-red-600 shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ))}
                      </div>

                      <BidiChatText
                        text={msg.body}
                        defaultRtl={isRtl}
                        className="text-xs text-slate-700 dark:text-slate-200"
                      />
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
