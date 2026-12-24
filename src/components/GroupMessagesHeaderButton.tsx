import React, { useEffect, useMemo, useState } from 'react';
import { MessageSquare } from 'lucide-react';
import {
  loadReadGroupMessageIds,
  loadReadTeacherMessageIds,
  MESSAGES_READ_UPDATED_EVENT,
  subscribeGroupMessages,
  subscribeTeacherInboxMessages,
} from '../services/teacherMessagesService';
import type { AppLanguage, GroupMessageRecord, TeacherMessageRecord } from '../types/lesson';

interface GroupMessagesHeaderButtonProps {
  uid: string;
  isDemoSession: boolean;
  active: boolean;
  lang: AppLanguage;
  onOpen: () => void;
}

export const GroupMessagesHeaderButton: React.FC<GroupMessagesHeaderButtonProps> = ({
  uid,
  isDemoSession,
  active,
  lang,
  onOpen,
}) => {
  const isRtl = lang === 'ar';
  const [groupMessages, setGroupMessages] = useState<GroupMessageRecord[]>([]);
  const [officialMessages, setOfficialMessages] = useState<TeacherMessageRecord[]>([]);
  const [readVersion, setReadVersion] = useState(0);

  useEffect(() => {
    const bump = () => setReadVersion((v) => v + 1);
    window.addEventListener(MESSAGES_READ_UPDATED_EVENT, bump);
    return () => window.removeEventListener(MESSAGES_READ_UPDATED_EVENT, bump);
  }, []);

  useEffect(() => {
    if (isDemoSession || !uid || uid === 'demo') {
      setGroupMessages([]);
      setOfficialMessages([]);
      return;
    }
    const unsubGroup = subscribeGroupMessages(
      (items) => setGroupMessages(items),
      () => {}
    );
    const unsubOfficial = subscribeTeacherInboxMessages(
      uid,
      (items) => setOfficialMessages(items),
      () => {}
    );
    return () => {
      unsubGroup();
      unsubOfficial();
    };
  }, [uid, isDemoSession]);

  const unreadCount = useMemo(() => {
    void readVersion;
    if (isDemoSession || !uid || uid === 'demo') return 0;
    const readGroup = loadReadGroupMessageIds(uid);
    const readOfficial = loadReadTeacherMessageIds(uid);
    const unreadGroup = groupMessages.filter(
      (m) => m.senderUid !== uid && !readGroup.has(m.id)
    ).length;
    const unreadOfficial = officialMessages.filter((m) => !readOfficial.has(m.id)).length;
    return unreadGroup + unreadOfficial;
  }, [groupMessages, officialMessages, uid, isDemoSession, readVersion]);

  return (
    <button
      type="button"
      onClick={onOpen}
      title={isRtl ? 'الرسائل الجماعية عبر التطبيق' : 'In-App Group Messages'}
      aria-label={
        unreadCount > 0
          ? isRtl
            ? `الرسائل الجماعية (${unreadCount} غير مقروءة)`
            : `Group Messages (${unreadCount} unread)`
          : isRtl
          ? 'الرسائل الجماعية'
          : 'Group Messages'
      }
      className={`flex items-center justify-center gap-1.5 px-2.5 sm:px-3 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 py-1.5 sm:py-2 rounded-xl sm:rounded-lg border text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer active:scale-95 ${
        active
          ? 'bg-[#0B1F3A] text-white border-[#0B1F3A] dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
      }`}
    >
      <MessageSquare
        className={`w-3.5 h-3.5 shrink-0 ${
          active
            ? 'text-[var(--brand-accent)] dark:text-[#0B1F3A]'
            : 'text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]'
        }`}
        aria-hidden="true"
      />
      <span className="hidden xl:inline">
        {isRtl ? 'الرسائل الجماعية' : 'Messages'}
      </span>
      {unreadCount > 0 && (
        <span
          className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono-num tabular-nums font-extrabold leading-none ${
            active
              ? 'bg-[var(--brand-accent)] text-[#0B1F3A]'
              : 'bg-[var(--brand-primary)] text-white'
          }`}
        >
          {unreadCount > 99 ? '99+' : unreadCount}
        </span>
      )}
    </button>
  );
};
