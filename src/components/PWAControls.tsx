import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, RefreshCw, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import type { AppLanguage } from '../types/lesson';
import { t } from '../i18n/translations';

export const PWAInstallButton: React.FC<{ lang: AppLanguage }> = ({ lang }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const copy = t(lang);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        onClick={() => void install()}
        className="flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#C6A253]/50 bg-[#C6A253]/10 text-[#0B1F3A] dark:text-slate-100 text-xs font-semibold hover:bg-[#C6A253]/20 transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5 text-[#A58032]" />
        <span>{copy.common.installApp}</span>
      </button>
    );
  }

  return (
    <>
      <button
        onClick={() => setShowGuide(true)}
        className="flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
      >
        <Smartphone className="w-3.5 h-3.5 text-[#A58032]" />
        <span>{copy.common.installApp}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1F3A]/60 p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-[#0B1F3A] dark:text-slate-100">
                {lang === 'ar' ? 'تثبيت تطبيق المعلّم الذكي (PWA)' : 'Install SMART TEACHER AI (PWA)'}
              </h3>
              <button
                onClick={() => setShowGuide(false)}
                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isIOS ? (
              <ol className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300 list-decimal list-inside">
                <li>
                  {lang === 'ar'
                    ? 'اضغط على زر المشاركة (Share) في شريط متصفح Safari.'
                    : 'Tap the Share button in the Safari toolbar.'}
                </li>
                <li>
                  {lang === 'ar'
                    ? 'اختر "إضافة إلى الشاشة الرئيسية" (Add to Home Screen).'
                    : 'Scroll down and tap "Add to Home Screen".'}
                </li>
                <li>
                  {lang === 'ar'
                    ? 'اضغط "إضافة" لتشغيل المنصة كتطبيق مستقل.'
                    : 'Tap Add to launch SMART TEACHER AI in standalone mode.'}
                </li>
              </ol>
            ) : (
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {lang === 'ar'
                  ? 'افتح المنصة مباشرة في متصفح Chrome أو Edge ثم اختر أيقونة التثبيت في شريط العنوان لتثبيتها على جهازك والوصول السريع لمشاريعك ودروسك المحفوظة دون اتصال.'
                  : 'Open this platform in Chrome or Edge and click the Install icon in the address bar for standalone access and offline lesson viewing.'}
              </p>
            )}
            <p className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              {lang === 'ar'
                ? 'ملاحظة: يمكنك فتح مشاريعك والدروس المثبّتة محليًا دون إنترنت، بينما يتطلب التحليل والتوليد بالذكاء الاصطناعي اتصالًا بالشبكة.'
                : 'Note: Pinned lessons and cached projects work offline; Gemini AI generation requires an active internet connection.'}
            </p>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineBanner: React.FC<{ lang: AppLanguage }> = ({ lang }) => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="bg-amber-900 text-amber-50 px-4 py-2.5 text-xs font-medium flex items-center justify-center gap-2 no-print">
      <WifiOff className="w-4 h-4 shrink-0 text-amber-300" />
      <span>{t(lang).common.offlineNotice}</span>
    </div>
  );
};

export const PWAUpdateBanner: React.FC<{ lang: AppLanguage }> = ({ lang }) => {
  const [updateHandler, setUpdateHandler] = useState<((reloadPage?: boolean) => Promise<void>) | null>(null);
  const [autoApplySeconds, setAutoApplySeconds] = useState<number | null>(null);
  const [offlineReadyToast, setOfflineReadyToast] = useState(false);

  useEffect(() => {
    const onNeedRefresh = (e: Event) => {
      const detail = (e as CustomEvent<{ updateSW?: (reloadPage?: boolean) => Promise<void> }>).detail;
      const fn = detail?.updateSW;
      if (fn) {
        setUpdateHandler(() => fn);
        const activeTag = document.activeElement?.tagName;
        const isTyping = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || (document.activeElement as HTMLElement | null)?.isContentEditable;
        setAutoApplySeconds(isTyping ? null : 3);
      }
    };
    const onOfflineReady = () => {
      setOfflineReadyToast(true);
      window.setTimeout(() => setOfflineReadyToast(false), 5000);
    };

    window.addEventListener('smartteacher:pwa-need-refresh', onNeedRefresh);
    window.addEventListener('smartteacher:pwa-offline-ready', onOfflineReady);
    return () => {
      window.removeEventListener('smartteacher:pwa-need-refresh', onNeedRefresh);
      window.removeEventListener('smartteacher:pwa-offline-ready', onOfflineReady);
    };
  }, []);

  useEffect(() => {
    if (!updateHandler || autoApplySeconds === null) return;
    if (autoApplySeconds <= 0) {
      void updateHandler(true);
      return;
    }
    const timer = window.setTimeout(() => {
      setAutoApplySeconds((prev) => (prev === null ? null : prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [updateHandler, autoApplySeconds]);

  if (updateHandler) {
    return (
      <div className="fixed bottom-4 inset-x-4 sm:inset-x-auto sm:end-4 z-50 bg-[#0B1F3A] text-white border border-[#C6A253]/40 rounded-xl px-4 py-3 shadow-lg flex items-center gap-3 max-w-md no-print">
        <RefreshCw className="w-4 h-4 text-[#D8BA75] shrink-0 animate-spin motion-reduce:animate-none" />
        <p className="text-xs flex-1 leading-relaxed">
          {autoApplySeconds !== null
            ? lang === 'ar'
              ? `تم نشر تحديث جديد للمنصة — جارٍ فتح آخر تحديث تلقائيًا خلال ${autoApplySeconds} ثوانٍ...`
              : `New update published — opening automatically in ${autoApplySeconds}s...`
            : lang === 'ar'
            ? 'يتوفر تحديث جديد لتطبيق المعلّم الذكي.'
            : 'A new version of SMART TEACHER AI is available.'}
        </p>
        {autoApplySeconds !== null ? (
          <button
            type="button"
            onClick={() => setAutoApplySeconds(null)}
            className="px-2.5 py-1.5 rounded-lg border border-white/25 text-white text-xs font-semibold hover:bg-white/10 transition-colors shrink-0"
          >
            {lang === 'ar' ? 'لاحقًا' : 'Wait'}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void updateHandler(true)}
            className="px-3 py-1.5 rounded-lg bg-[#C6A253] text-[#0B1F3A] dark:text-slate-100 text-xs font-bold shrink-0"
          >
            {lang === 'ar' ? 'تحديث الآن' : 'Update Now'}
          </button>
        )}
      </div>
    );
  }

  if (offlineReadyToast) {
    return (
      <div className="fixed bottom-4 inset-x-4 sm:inset-x-auto sm:end-4 z-50 bg-[#0B1F3A] text-white border border-[#C6A253]/40 rounded-xl px-4 py-2.5 shadow-lg flex items-center gap-2.5 max-w-sm no-print">
        <CheckCircle2 className="w-4 h-4 text-[#D8BA75] shrink-0" />
        <p className="text-xs">
          {lang === 'ar' ? 'التطبيق جاهز للعمل دون اتصال (PWA).' : 'App resources cached for offline use.'}
        </p>
      </div>
    );
  }

  return null;
};
