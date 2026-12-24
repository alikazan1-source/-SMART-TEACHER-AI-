import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Megaphone,
  MessageSquare,
  Sparkles,
} from 'lucide-react';
import {
  formatTeacherMessageTimestamp,
  loadReadTeacherMessageIds,
  MESSAGES_READ_UPDATED_EVENT,
  saveReadTeacherMessageIds,
  subscribeTeacherInboxMessages,
} from '../services/teacherMessagesService';
import type { AppLanguage, TeacherMessageCategory, TeacherMessageRecord } from '../types/lesson';
import { BidiChatText, resolveChatTextDir } from './BidiChatText';

interface TeacherMessagesInboxBannerProps {
  uid: string;
  lang: AppLanguage;
  isDemoSession: boolean;
  onOpenMessagesCenter?: () => void;
}

export const TeacherMessagesInboxBanner: React.FC<TeacherMessagesInboxBannerProps> = ({
  uid,
  lang,
  isDemoSession,
  onOpenMessagesCenter,
}) => {
  const isRtl = lang === 'ar';
  const [messages, setMessages] = useState<TeacherMessageRecord[]>([]);
  const [readIds, setReadIds] = useState<Set<string>>(() => loadReadTeacherMessageIds(uid));
  const [isOpen, setIsOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const hydratedRef = React.useRef(false);
  const seenIdsRef = React.useRef<Set<string>>(new Set());

  useEffect(() => {
    setReadIds(loadReadTeacherMessageIds(uid));
    const sync = () => setReadIds(loadReadTeacherMessageIds(uid));
    window.addEventListener(MESSAGES_READ_UPDATED_EVENT, sync);
    return () => window.removeEventListener(MESSAGES_READ_UPDATED_EVENT, sync);
  }, [uid]);

  useEffect(() => {
    hydratedRef.current = false;
    seenIdsRef.current = new Set();
    if (isDemoSession || !uid || uid === 'demo') {
      setMessages([]);
      return;
    }
    const unsub = subscribeTeacherInboxMessages(uid, (items) => {
      setMessages(items);
      if (!hydratedRef.current) {
        hydratedRef.current = true;
        items.forEach((m) => seenIdsRef.current.add(m.id));
        return;
      }
      const newlyArrived = items.find((m) => !seenIdsRef.current.has(m.id) && m.senderUid !== uid);
      items.forEach((m) => seenIdsRef.current.add(m.id));
      if (newlyArrived) {
        setIsOpen(true);
        setExpandedId(newlyArrived.id);
      }
    });
    return () => unsub();
  }, [uid, isDemoSession]);

  const unreadMessages = useMemo(
    () => messages.filter((m) => !readIds.has(m.id)),
    [messages, readIds]
  );

  // Do not clutter the dashboard if there are no admin messages yet
  if (messages.length === 0) return null;

  const markRead = (id: string) => {
    if (readIds.has(id)) return;
    const next = new Set(readIds);
    next.add(id);
    setReadIds(next);
    saveReadTeacherMessageIds(uid, next);
  };

  const markAllRead = () => {
    const next = new Set(readIds);
    messages.forEach((m) => next.add(m.id));
    setReadIds(next);
    saveReadTeacherMessageIds(uid, next);
  };

  const getCategoryMeta = (cat: TeacherMessageCategory) => {
    if (cat === 'app_update') {
      return {
        label: isRtl ? 'مستجدات التطبيق' : 'App Updates',
        icon: <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />,
      };
    }
    if (cat === 'private_message') {
      return {
        label: isRtl ? 'رسالة خاصة' : 'Private Message',
        icon: <MessageSquare className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />,
      };
    }
    return {
      label: isRtl ? 'تعميم إداري' : 'Announcement',
      icon: <Megaphone className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />,
    };
  };

  const latest = unreadMessages[0] || messages[0];

  return (
    <section
      dir={isRtl ? 'rtl' : 'ltr'}
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden transition-colors"
    >
      <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setIsOpen((v) => !v)}
          className="flex items-center gap-3 min-w-0 flex-1 text-start"
        >
          <div className="w-9 h-9 rounded-lg bg-[#0B1F3A] dark:bg-slate-800 text-[#D8BA75] flex items-center justify-center shrink-0">
            <MessageSquare className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
              <span className="font-extrabold text-[#0B1F3A] dark:text-white">
                {isRtl ? 'رسائل إدارة المنصة والمستجدات' : 'Platform Updates & Messages'}
              </span>
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
              <span
                className={`font-mono-num tabular-nums font-bold ${
                  unreadMessages.length > 0
                    ? 'text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {unreadMessages.length > 0
                  ? isRtl
                    ? `${unreadMessages.length} غير مقروءة`
                    : `${unreadMessages.length} unread`
                  : isRtl
                  ? `${messages.length} رسالة`
                  : `${messages.length} message(s)`}
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 truncate mt-0.5">
              {latest.subject}
            </p>
          </div>
        </button>

        <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
          {onOpenMessagesCenter && (
            <button
              type="button"
              onClick={onOpenMessagesCenter}
              className="inline-flex items-center gap-1 px-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200 hover:border-[var(--brand-accent-strong)] whitespace-nowrap"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>{isRtl ? 'الرسائل الجماعية' : 'Group Messages'}</span>
            </button>
          )}
          {unreadMessages.length > 0 && (
            <button
              type="button"
              onClick={markAllRead}
              className="inline-flex items-center gap-1 px-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white whitespace-nowrap"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>{isRtl ? 'تحديد الكل كمقروء' : 'Mark all read'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsOpen((v) => !v)}
            className="inline-flex items-center gap-1 px-3 py-2 sm:py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 whitespace-nowrap"
          >
            <span>{isOpen ? (isRtl ? 'طيّ' : 'Hide') : isRtl ? 'عرض الرسائل' : 'View Messages'}</span>
            {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {isOpen && (
        <div className="border-t border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 bg-[#F8FAFC] dark:bg-slate-950/50">
          {messages.map((msg) => {
            const isUnread = !readIds.has(msg.id);
            const isExpanded = expandedId === msg.id || (expandedId === null && msg.id === latest.id);
            const meta = getCategoryMeta(msg.category);
            return (
              <div key={msg.id} className="px-5 py-3.5 space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    const nextExpanded = isExpanded ? '__none__' : msg.id;
                    setExpandedId(nextExpanded);
                    markRead(msg.id);
                  }}
                  className="w-full text-start flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1 font-bold text-[#0B1F3A] dark:text-slate-200">
                        {meta.icon}
                        <span>{meta.label}</span>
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
                          <span className="font-bold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]">
                            {isRtl ? 'جديد' : 'New'}
                          </span>
                        </>
                      )}
                    </div>
                    <p
                      dir={resolveChatTextDir(msg.subject, isRtl)}
                      className={`text-sm ${
                        resolveChatTextDir(msg.subject, isRtl) === 'rtl'
                          ? 'text-right chat-arabic-rtl'
                          : 'text-left'
                      } ${
                        isUnread
                          ? 'font-extrabold text-[#0B1F3A] dark:text-white'
                          : 'font-semibold text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {msg.subject}
                    </p>
                  </div>
                  <span className="text-slate-400">
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </span>
                </button>

                {isExpanded && (
                  <div className="p-4 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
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
  );
};
