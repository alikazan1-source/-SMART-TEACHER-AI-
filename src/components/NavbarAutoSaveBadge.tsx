import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  CloudOff,
  CloudUpload,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import type { AppLanguage } from '../types/lesson';
import {
  getCloudAutoSaveSnapshot,
  subscribeCloudAutoSaveState,
  type CloudAutoSavePhase,
  type CloudAutoSaveSnapshot,
} from '../services/cloudSyncStatusBus';
import {
  SYNC_OUTBOX_UPDATED_EVENT,
  getPendingOutboxCount,
} from '../services/syncOutboxService';

interface NavbarAutoSaveBadgeProps {
  uid: string;
  lang: AppLanguage;
  isOnline: boolean;
  isDemoSession: boolean;
  syncingCloud: boolean;
  syncSuccessFlash: boolean;
  onManualSync?: () => Promise<void>;
}

/**
 * Top Navbar Real-Time Auto-Save & Cloud Sync Status Indicator Badge.
 * Reflects live workspace auto-save, profile/appearance cloud sync,
 * offline queue count, and offers 1-click manual cloud sync inside a clean popover.
 */
export const NavbarAutoSaveBadge: React.FC<NavbarAutoSaveBadgeProps> = ({
  uid,
  lang,
  isOnline,
  isDemoSession,
  syncingCloud,
  syncSuccessFlash,
  onManualSync,
}) => {
  const isRtl = lang === 'ar';
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [snapshot, setSnapshot] = useState<CloudAutoSaveSnapshot>(() => getCloudAutoSaveSnapshot());
  const [pendingOutboxCount, setPendingOutboxCount] = useState<number>(() =>
    uid && !isDemoSession ? getPendingOutboxCount(uid) : 0
  );

  useEffect(() => {
    setSnapshot(getCloudAutoSaveSnapshot());
    return subscribeCloudAutoSaveState((next) => {
      setSnapshot(next);
    });
  }, []);

  useEffect(() => {
    if (!uid || isDemoSession) {
      setPendingOutboxCount(0);
      return;
    }
    const refreshCount = () => {
      setPendingOutboxCount(getPendingOutboxCount(uid));
    };
    refreshCount();
    window.addEventListener(SYNC_OUTBOX_UPDATED_EVENT, refreshCount);
    return () => window.removeEventListener(SYNC_OUTBOX_UPDATED_EVENT, refreshCount);
  }, [uid, isDemoSession]);

  useEffect(() => {
    if (!open) return;
    const onOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutsideClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onOutsideClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const effectivePhase: CloudAutoSavePhase = (() => {
    if (isDemoSession) return 'demo';
    if (!isOnline) return 'offline';
    if (syncingCloud || snapshot.phase === 'saving') return 'saving';
    if (snapshot.phase === 'pending') return 'pending';
    if (snapshot.phase === 'error') return 'error';
    if (pendingOutboxCount > 0) return 'queued';
    return 'synced';
  })();

  const formattedTime = snapshot.lastSyncedAt
    ? new Date(snapshot.lastSyncedAt).toLocaleTimeString(isRtl ? 'ar-SA' : 'en-US', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

  const badgeTone = (() => {
    switch (effectivePhase) {
      case 'saving':
        return 'bg-sky-50 hover:bg-sky-100/80 dark:bg-sky-950/50 dark:hover:bg-sky-950/75 border-sky-200/90 dark:border-sky-800/80 text-sky-800 dark:text-sky-200';
      case 'pending':
      case 'queued':
        return 'bg-amber-50 hover:bg-amber-100/80 dark:bg-amber-950/45 dark:hover:bg-amber-950/70 border-amber-200/90 dark:border-amber-800/70 text-amber-900 dark:text-amber-200';
      case 'offline':
        return 'bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700/80 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200';
      case 'error':
        return 'bg-red-50 hover:bg-red-100/80 dark:bg-red-950/55 dark:hover:bg-red-950/80 border-red-200 dark:border-red-800/80 text-red-800 dark:text-red-200';
      case 'demo':
        return 'bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/75 dark:hover:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300';
      case 'synced':
      default:
        return syncSuccessFlash
          ? 'bg-emerald-100/90 hover:bg-emerald-100 dark:bg-emerald-950/70 dark:hover:bg-emerald-950/90 border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200'
          : 'bg-emerald-50/80 hover:bg-emerald-100/75 dark:bg-emerald-950/40 dark:hover:bg-emerald-950/65 border-emerald-200/90 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300';
    }
  })();

  const statusLabel = (() => {
    switch (effectivePhase) {
      case 'saving':
        return isRtl ? 'جارٍ الحفظ السحابي...' : 'Saving to cloud...';
      case 'pending':
        return isRtl ? 'جارٍ الحفظ التلقائي...' : 'Auto-saving...';
      case 'queued':
        return isRtl
          ? `بانتظار المزامنة (${pendingOutboxCount})`
          : `Pending sync (${pendingOutboxCount})`;
      case 'offline':
        return pendingOutboxCount > 0
          ? isRtl
            ? `محفوظ محليًا (${pendingOutboxCount})`
            : `Saved locally (${pendingOutboxCount})`
          : isRtl
          ? 'وضع دون اتصال'
          : 'Offline mode';
      case 'error':
        return isRtl ? 'تعذر المزامنة' : 'Sync retry needed';
      case 'demo':
        return isRtl ? 'حفظ محلي' : 'Local preview';
      case 'synced':
      default:
        return isRtl ? 'محفوظ سحابيًا' : 'Cloud synced';
    }
  })();

  const statusDescription = (() => {
    switch (effectivePhase) {
      case 'saving':
        return isRtl
          ? 'يتم الآن رفع آخر التعديلات بأمان إلى حسابك السحابي.'
          : 'Uploading your latest changes securely to your cloud account.';
      case 'pending':
        return isRtl
          ? 'تم رصد تعديلات جديدة وسيتم حفظها سحابيًا تلقائيًا خلال ثوانٍ.'
          : 'New edits detected; automatic cloud save will complete in seconds.';
      case 'queued':
        return isRtl
          ? `يوجد ${pendingOutboxCount} تعديل محفوظ محليًا في انتظار المزامنة السحابية.`
          : `${pendingOutboxCount} queued local edit(s) ready to sync to the cloud.`;
      case 'offline':
        return isRtl
          ? 'تعديلاتك محفوظة بأمان على جهازك وستتم مزامنتها تلقائيًا فور عودة الإنترنت.'
          : 'Your edits are safely stored locally and will sync automatically when online.';
      case 'error':
        return (
          snapshot.errorDetail ||
          (isRtl
            ? 'حُفظت تعديلاتك محليًا؛ اضغط «مزامنة الآن» لإعادة الرفع السحابي.'
            : 'Changes are kept safely locally; click Sync Now to retry.')
        );
      case 'demo':
        return isRtl
          ? 'وضع العرض التجريبي يحفظ التعديلات مؤقتًا؛ سجّل الدخول لتفعيل المزامنة السحابية.'
          : 'Demo mode stores edits locally; sign in to enable real-time cloud sync.';
      case 'synced':
      default:
        return isRtl
          ? 'جميع الدروس والإعدادات متزامنة ومحدثة تلقائيًا عبر أجهزتك.'
          : 'All lessons and settings are automatically saved and synced across devices.';
    }
  })();

  const renderIcon = () => {
    switch (effectivePhase) {
      case 'saving':
        return <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />;
      case 'pending':
      case 'queued':
        return <CloudUpload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
      case 'offline':
        return <CloudOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
      case 'error':
        return <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
      case 'demo':
        return <Cloud className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
      case 'synced':
      default:
        return <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
    }
  };

  return (
    <div ref={containerRef} className="relative shrink-0" aria-live="polite">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={
          formattedTime
            ? `${statusLabel} (${formattedTime})`
            : statusLabel
        }
        aria-label={
          isRtl
            ? `حالة الحفظ التلقائي السحابي: ${statusLabel}`
            : `Auto-save cloud sync status: ${statusLabel}`
        }
        className={`inline-flex items-center justify-center gap-1.5 px-2.5 min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 py-1.5 rounded-xl border text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer active:scale-95 ${badgeTone}`}
      >
        {renderIcon()}
        <span className="hidden md:inline">{statusLabel}</span>
        {effectivePhase === 'synced' && formattedTime && (
          <span className="hidden 2xl:inline text-[10.5px] font-mono-num tabular-nums opacity-75">
            · {formattedTime}
          </span>
        )}
      </button>

      {open && (
        <div
          dir={isRtl ? 'rtl' : 'ltr'}
          role="dialog"
          aria-label={isRtl ? 'تفاصيل الحفظ التلقائي والمزامنة السحابية' : 'Auto-Save & Cloud Sync Details'}
          className="fixed inset-x-3 top-16 sm:inset-x-auto sm:absolute sm:end-0 sm:top-full sm:mt-2 sm:w-80 rounded-2xl sm:rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl z-[70] overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/70 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {renderIcon()}
              <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-white truncate">
                {statusLabel}
              </p>
            </div>
            {formattedTime && (
              <span className="text-[10.5px] font-mono-num tabular-nums font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                {formattedTime}
              </span>
            )}
          </div>

          <div className="p-4 space-y-3 text-xs">
            <p className="text-[11.5px] text-slate-600 dark:text-slate-300 leading-relaxed">
              {statusDescription}
            </p>

            <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 px-3 py-2.5 space-y-1.5 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">
                  {isRtl ? 'الحفظ التلقائي:' : 'Auto-Save:'}
                </span>
                <span className="font-bold text-[#0B1F3A] dark:text-slate-100">
                  {isDemoSession
                    ? isRtl
                      ? 'محلي مؤقت'
                      : 'Local only'
                    : isRtl
                    ? 'مفعّل تلقائيًا'
                    : 'Active'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">
                  {isRtl ? 'قائمة الانتظار المحلية:' : 'Pending queue:'}
                </span>
                <span className="font-mono-num tabular-nums font-bold text-[#0B1F3A] dark:text-slate-100">
                  {pendingOutboxCount}
                </span>
              </div>
              {(snapshot.sourceLabelAr || snapshot.sourceLabelEn) && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">
                    {isRtl ? 'المساحة النشطة:' : 'Active target:'}
                  </span>
                  <span className="font-semibold text-[#0B1F3A] dark:text-slate-200 truncate">
                    {isRtl ? snapshot.sourceLabelAr : snapshot.sourceLabelEn}
                  </span>
                </div>
              )}
            </div>

            {!isDemoSession && isOnline && onManualSync && (
              <button
                type="button"
                disabled={syncingCloud}
                onClick={() => void onManualSync()}
                className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white text-xs font-bold transition-colors disabled:opacity-55 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-[var(--brand-accent)] ${syncingCloud ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>
                  {syncingCloud
                    ? isRtl
                      ? 'جارٍ المزامنة الآن...'
                      : 'Syncing now...'
                    : isRtl
                    ? 'مزامنة سحابية الآن'
                    : 'Sync to Cloud Now'}
                </span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
