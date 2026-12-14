import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, RefreshCw, RotateCcw, WifiOff, X } from 'lucide-react';
import {
  dismissTeacherError,
  subscribeTeacherErrors,
  type TeacherErrorNotification,
} from '../services/errorService';
import type { AppLanguage } from '../types/lesson';

interface GlobalErrorFeedbackBannerProps {
  lang: AppLanguage;
}

export const GlobalErrorFeedbackBanner: React.FC<GlobalErrorFeedbackBannerProps> = ({ lang }) => {
  const [notifications, setNotifications] = useState<TeacherErrorNotification[]>([]);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  useEffect(() => {
    return subscribeTeacherErrors(setNotifications);
  }, []);

  if (notifications.length === 0) return null;

  const isAr = lang === 'ar';

  const handleRetry = async (item: TeacherErrorNotification) => {
    if (!item.onRetry) {
      dismissTeacherError(item.id);
      return;
    }
    setRetryingId(item.id);
    dismissTeacherError(item.id);
    try {
      await item.onRetry();
    } catch {
      // Subsequent failures are tracked by the underlying operation
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      aria-live="assertive"
      className="fixed bottom-4 inset-x-3 sm:inset-x-auto sm:end-5 z-50 flex flex-col gap-3 sm:w-[420px] max-w-full pointer-events-none"
    >
      {notifications.map((item) => {
        const { feedback } = item;
        const isWarning = feedback.severity === 'warning';
        const isNetwork = feedback.category === 'network';
        const title = isAr ? feedback.titleAr : feedback.titleEn;
        const message = isAr ? feedback.messageAr : feedback.messageEn;
        const steps = isAr ? feedback.stepsAr : feedback.stepsEn;

        return (
          <div
            key={item.id}
            role="alert"
            className={`pointer-events-auto rounded-2xl border shadow-xl backdrop-blur-md transition-all ${
              isWarning
                ? 'bg-white/95 dark:bg-slate-900/95 border-amber-300 dark:border-amber-700/70'
                : 'bg-white/95 dark:bg-slate-900/95 border-rose-300 dark:border-rose-800/80'
            }`}
          >
            <div className="p-4 space-y-3">
              <div className="flex items-start gap-3">
                <div
                  className={`shrink-0 w-9 h-9 rounded-xl flex items-center justify-center ${
                    isWarning
                      ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                      : 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {isNetwork ? (
                    <WifiOff className="w-4 h-4" />
                  ) : (
                    <AlertTriangle className="w-4 h-4" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100 leading-snug">
                    {title}
                  </h3>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {message}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => dismissTeacherError(item.id)}
                  aria-label={isAr ? 'إغلاق التنبيه' : 'Dismiss alert'}
                  className="shrink-0 p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {steps.length > 0 && (
                <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/70 px-3 py-2.5 space-y-1.5">
                  <p className="text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200">
                    {isAr ? 'ماذا يمكنك فعله الآن:' : 'What you can do now:'}
                  </p>
                  <ul className="space-y-1">
                    {steps.map((step, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#A58032] dark:text-[#D8BA75]" />
                        <span>{step}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-0.5">
                {item.onRetry && feedback.retryable && (
                  <button
                    type="button"
                    disabled={retryingId === item.id}
                    onClick={() => handleRetry(item)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B1F3A] hover:bg-[#132C4E] text-white text-xs font-semibold transition-colors disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${retryingId === item.id ? 'animate-spin' : ''}`} />
                    <span>{isAr ? 'إعادة المحاولة' : 'Retry'}</span>
                  </button>
                )}

                {feedback.category === 'auth' && (
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B1F3A] hover:bg-[#132C4E] text-white text-xs font-semibold transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{isAr ? 'تحديث الصفحة' : 'Reload Page'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => dismissTeacherError(item.id)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  {isAr ? 'حسنًا' : 'Got it'}
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};
