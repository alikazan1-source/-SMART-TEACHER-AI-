import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BellRing, ExternalLink, Megaphone, Shield, X } from 'lucide-react';
import {
  formatTeacherMessageTimestamp,
  loadReadGroupMessageIds,
  loadReadTeacherMessageIds,
  saveReadGroupMessageIds,
  saveReadTeacherMessageIds,
  subscribeGroupMessages,
  subscribeTeacherInboxMessages,
} from '../services/teacherMessagesService';
import type { AppLanguage, GroupMessageRecord, TeacherMessageRecord } from '../types/lesson';

export interface AdminBroadcastAlertItem {
  id: string;
  source: 'group' | 'official';
  subject: string;
  body: string;
  senderName: string;
  createdAt?: unknown;
}

interface AdminBroadcastNotifierProps {
  uid: string | null;
  isDemoSession: boolean;
  lang: AppLanguage;
  onOpenMessages: (targetTab: 'group' | 'official') => void;
  onLiveBroadcastArrived?: (item: AdminBroadcastAlertItem) => void;
}

const NOTIFIED_STORAGE_PREFIX = 'smart_teacher_notified_admin_broadcasts_v1_';
const RECENT_WINDOW_MS = 48 * 60 * 60 * 1000;

function extractTimestampMs(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'object' && ts !== null) {
    const obj = ts as { toMillis?: () => number; seconds?: number };
    if (typeof obj.toMillis === 'function') {
      try {
        return obj.toMillis();
      } catch {
        return 0;
      }
    }
    if (typeof obj.seconds === 'number') {
      return obj.seconds * 1000;
    }
  }
  if (typeof ts === 'string' || typeof ts === 'number') {
    const ms = new Date(ts).getTime();
    return Number.isFinite(ms) ? ms : 0;
  }
  return 0;
}

function loadNotifiedIds(uid: string): Set<string> {
  try {
    const raw = localStorage.getItem(`${NOTIFIED_STORAGE_PREFIX}${uid}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String).slice(-200)) : new Set();
  } catch {
    return new Set();
  }
}

function saveNotifiedIds(uid: string, ids: Set<string>): void {
  try {
    localStorage.setItem(`${NOTIFIED_STORAGE_PREFIX}${uid}`, JSON.stringify(Array.from(ids).slice(-200)));
  } catch {
    // Ignore storage quota errors
  }
}

function playSubtleNotificationChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(660, now);
    osc1.frequency.setValueAtTime(880, now + 0.11);
    gain1.gain.setValueAtTime(0.001, now);
    gain1.gain.exponentialRampToValueAtTime(0.08, now + 0.03);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.32);

    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.34);

    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 500);
  } catch {
    // Autoplay policy may block before user gesture; ignore gracefully
  }
}

function triggerBrowserNotification(item: AdminBroadcastAlertItem, isRtl: boolean): void {
  try {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const title = isRtl
      ? `إشعار من إدارة المنصة: ${item.subject}`
      : `Platform Admin Notice: ${item.subject}`;
    const body = item.body.length > 140 ? `${item.body.slice(0, 140)}…` : item.body;
    new Notification(title, {
      body,
      tag: `admin-broadcast-${item.id}`,
    });
  } catch {
    // Ignore unsupported Notification environments (e.g. restricted iframes)
  }
}

export const AdminBroadcastNotifier: React.FC<AdminBroadcastNotifierProps> = ({
  uid,
  isDemoSession,
  lang,
  onOpenMessages,
  onLiveBroadcastArrived,
}) => {
  const isRtl = lang === 'ar';
  const [queue, setQueue] = useState<AdminBroadcastAlertItem[]>([]);
  const onLiveBroadcastArrivedRef = useRef(onLiveBroadcastArrived);
  onLiveBroadcastArrivedRef.current = onLiveBroadcastArrived;

  const notifiedRef = useRef<Set<string>>(new Set());
  const seenGroupIdsRef = useRef<Set<string>>(new Set());
  const seenOfficialIdsRef = useRef<Set<string>>(new Set());
  const groupHydratedRef = useRef(false);
  const officialHydratedRef = useRef(false);

  const enqueueAlerts = useCallback(
    (incoming: AdminBroadcastAlertItem[], playFeedback: boolean) => {
      if (!uid || incoming.length === 0) return;

      const fresh: AdminBroadcastAlertItem[] = [];
      for (const item of incoming) {
        const key = `${item.source}:${item.id}`;
        if (!notifiedRef.current.has(key)) {
          notifiedRef.current.add(key);
          fresh.push(item);
        }
      }
      if (fresh.length === 0) return;

      saveNotifiedIds(uid, notifiedRef.current);

      setQueue((prev) => {
        const existingKeys = new Set(prev.map((x) => `${x.source}:${x.id}`));
        const additions = fresh.filter((x) => !existingKeys.has(`${x.source}:${x.id}`));
        return [...additions, ...prev].slice(0, 6);
      });

      if (playFeedback) {
        playSubtleNotificationChime();
        triggerBrowserNotification(fresh[0], isRtl);
        onLiveBroadcastArrivedRef.current?.(fresh[0]);
      }
    },
    [uid, isRtl]
  );

  useEffect(() => {
    setQueue([]);
    groupHydratedRef.current = false;
    officialHydratedRef.current = false;
    seenGroupIdsRef.current = new Set();
    seenOfficialIdsRef.current = new Set();

    if (isDemoSession || !uid || uid === 'demo') {
      notifiedRef.current = new Set();
      return;
    }

    notifiedRef.current = loadNotifiedIds(uid);

    // 1. Subscribe to live Group Messages authored by site Admin
    const unsubGroup = subscribeGroupMessages((items: GroupMessageRecord[]) => {
      const adminGroupItems = items.filter(
        (m) => m.senderRole === 'admin' && m.senderUid !== uid
      );
      const readGroupIds = loadReadGroupMessageIds(uid);

      if (!groupHydratedRef.current) {
        groupHydratedRef.current = true;
        adminGroupItems.forEach((m) => seenGroupIdsRef.current.add(m.id));

        const nowMs = Date.now();
        const recentUnread = adminGroupItems.filter((m) => {
          const ts = extractTimestampMs(m.createdAt);
          const isRecent = ts === 0 || nowMs - ts <= RECENT_WINDOW_MS;
          return isRecent && !readGroupIds.has(m.id);
        });

        if (recentUnread.length > 0) {
          const latest = recentUnread[0];
          enqueueAlerts(
            [
              {
                id: latest.id,
                source: 'group',
                subject: latest.subject,
                body: latest.body,
                senderName: latest.senderName,
                createdAt: latest.createdAt,
              },
            ],
            false
          );
        }
        return;
      }

      const newlyArrived: AdminBroadcastAlertItem[] = [];
      for (const m of adminGroupItems) {
        if (!seenGroupIdsRef.current.has(m.id)) {
          seenGroupIdsRef.current.add(m.id);
          if (!readGroupIds.has(m.id)) {
            newlyArrived.push({
              id: m.id,
              source: 'group',
              subject: m.subject,
              body: m.body,
              senderName: m.senderName,
              createdAt: m.createdAt,
            });
          }
        }
      }

      if (newlyArrived.length > 0) {
        enqueueAlerts(newlyArrived, true);
      }
    });

    // 2. Subscribe to live Official Admin Broadcasts (teacherMessages with showInApp)
    const unsubOfficial = subscribeTeacherInboxMessages(uid, (items: TeacherMessageRecord[]) => {
      const incomingAdmin = items.filter((m) => m.senderUid !== uid);
      const readOfficialIds = loadReadTeacherMessageIds(uid);

      if (!officialHydratedRef.current) {
        officialHydratedRef.current = true;
        incomingAdmin.forEach((m) => seenOfficialIdsRef.current.add(m.id));

        const nowMs = Date.now();
        const recentUnread = incomingAdmin.filter((m) => {
          const ts = extractTimestampMs(m.createdAt);
          const isRecent = ts === 0 || nowMs - ts <= RECENT_WINDOW_MS;
          return isRecent && !readOfficialIds.has(m.id);
        });

        if (recentUnread.length > 0) {
          const latest = recentUnread[0];
          enqueueAlerts(
            [
              {
                id: latest.id,
                source: 'official',
                subject: latest.subject,
                body: latest.body,
                senderName: latest.senderName,
                createdAt: latest.createdAt,
              },
            ],
            false
          );
        }
        return;
      }

      const newlyArrived: AdminBroadcastAlertItem[] = [];
      for (const m of incomingAdmin) {
        if (!seenOfficialIdsRef.current.has(m.id)) {
          seenOfficialIdsRef.current.add(m.id);
          if (!readOfficialIds.has(m.id)) {
            newlyArrived.push({
              id: m.id,
              source: 'official',
              subject: m.subject,
              body: m.body,
              senderName: m.senderName,
              createdAt: m.createdAt,
            });
          }
        }
      }

      if (newlyArrived.length > 0) {
        enqueueAlerts(newlyArrived, true);
      }
    });

    return () => {
      unsubGroup();
      unsubOfficial();
    };
  }, [uid, isDemoSession, enqueueAlerts]);

  const activeAlert = queue[0] || null;
  if (!activeAlert || !uid) return null;

  const markAlertReadAndDismiss = (item: AdminBroadcastAlertItem, openCenter: boolean) => {
    if (item.source === 'group') {
      const next = loadReadGroupMessageIds(uid);
      next.add(item.id);
      saveReadGroupMessageIds(uid, next);
    } else {
      const next = loadReadTeacherMessageIds(uid);
      next.add(item.id);
      saveReadTeacherMessageIds(uid, next);
    }
    setQueue((prev) => prev.filter((x) => !(x.source === item.source && x.id === item.id)));
    if (openCenter) {
      onOpenMessages(item.source);
    }
  };

  const dismissOnly = (item: AdminBroadcastAlertItem) => {
    setQueue((prev) => prev.filter((x) => !(x.source === item.source && x.id === item.id)));
  };

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      role="status"
      aria-live="polite"
      className="fixed top-20 end-4 z-50 w-[min(92vw,400px)] no-print"
    >
      <div className="bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700/80 rounded-2xl shadow-2xl overflow-hidden">
        {/* Top Accent Header */}
        <div className="px-4 py-2.5 bg-[#0B1F3A] text-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-amber-400/20 text-amber-300 flex items-center justify-center shrink-0">
              {activeAlert.source === 'official' ? (
                <Megaphone className="w-4 h-4" />
              ) : (
                <BellRing className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold truncate">
                {isRtl ? 'إشعار جماعي جديد من مدير الموقع' : 'New Broadcast from Site Admin'}
              </div>
              <div className="text-[11px] text-slate-300 flex items-center gap-1.5 truncate">
                <Shield className="w-3 h-3 text-amber-300 shrink-0" />
                <span className="truncate">{activeAlert.senderName}</span>
                {queue.length > 1 && (
                  <span className="tabular-nums text-amber-300 font-bold">
                    · +{queue.length - 1}
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => dismissOnly(activeAlert)}
            className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer"
            aria-label={isRtl ? 'إغلاق الإشعار' : 'Dismiss notification'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Message Excerpt */}
        <div className="p-4 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white leading-snug">
              {activeAlert.subject}
            </h3>
            {activeAlert.createdAt ? (
              <span className="text-[10px] text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                {formatTeacherMessageTimestamp(activeAlert.createdAt, lang)}
              </span>
            ) : null}
          </div>

          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed line-clamp-3 whitespace-pre-wrap">
            {activeAlert.body}
          </p>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => dismissOnly(activeAlert)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              {isRtl ? 'لاحقًا' : 'Later'}
            </button>
            <button
              type="button"
              onClick={() => markAlertReadAndDismiss(activeAlert, true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-slate-950 text-xs font-extrabold hover:opacity-95 transition cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{isRtl ? 'قراءة الرسالة الآن' : 'Read Message Now'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
