import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Cpu,
  Database,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import type { AppLanguage } from '../types/lesson';
import type { UploadConnectivityState } from '../hooks/useUploadConnectivity';
import {
  getLastFirebaseProbe,
  probeFirebaseServerConnectivity,
} from '../services/firebase';

type ServiceStatus = 'checking' | 'online' | 'offline';

interface ServiceState {
  status: ServiceStatus;
  latencyMs: number | null;
  detail?: string;
}

interface AiServiceState extends ServiceState {
  configured: boolean;
  platformName?: string;
  isFailoverActive?: boolean;
}

interface HealthApiResponse {
  ok?: boolean;
  checkedAt?: string;
  geminiConfigured?: boolean;
  aiPlatform?: {
    activeProviderId?: string;
    activeProviderShortName?: string;
    isFailoverActive?: boolean;
  };
  services?: {
    ai?: {
      status?: 'online' | 'offline';
      configured?: boolean;
      latencyMs?: number | null;
    };
    firebase?: {
      status?: 'online' | 'offline';
      latencyMs?: number | null;
    };
  };
}

export interface HeaderConnectivityMonitorProps {
  lang: AppLanguage;
  connectivity?: undefined;
}

export interface UploadConnectivityMonitorProps {
  isRtl: boolean;
  connectivity: UploadConnectivityState;
  hasLargeFiles: boolean;
  isUploading: boolean;
  isChunkUploading: boolean;
  isUploadPaused: boolean;
  hasError: boolean;
  uploadedChunksCount: number;
  totalChunksCount: number;
  onPauseUpload: () => void;
  onResumeUpload: () => void;
  onManualRetry?: () => void;
}

export type ConnectivityMonitorProps =
  | HeaderConnectivityMonitorProps
  | UploadConnectivityMonitorProps;

const POLL_INTERVAL_MS = 60_000;
const HEALTH_FETCH_TIMEOUT_MS = 7_000;

const HeaderConnectivityMonitor: React.FC<HeaderConnectivityMonitorProps> = ({ lang }) => {
  const isRtl = lang === 'ar';

  const [browserOnline, setBrowserOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [firebaseState, setFirebaseState] = useState<ServiceState>(() => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { status: 'offline', latencyMs: null, detail: 'offline' };
    }
    const existing = getLastFirebaseProbe();
    if (existing) {
      return {
        status: existing.reachable ? 'online' : 'offline',
        latencyMs: existing.latencyMs,
        detail: existing.reason,
      };
    }
    return { status: 'checking', latencyMs: null };
  });
  const [aiState, setAiState] = useState<AiServiceState>(() => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { status: 'offline', configured: true, latencyMs: null, detail: 'offline' };
    }
    return { status: 'checking', configured: true, latencyMs: null };
  });

  const [lastCheckedAt, setLastCheckedAt] = useState<Date | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [open, setOpen] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);

  const runHealthCheck = useCallback(
    async (options?: { force?: boolean; includeClientFirebaseProbe?: boolean }) => {
      if (inFlightRef.current) return;
      const force = Boolean(options?.force);
      const includeClientFirebaseProbe = Boolean(options?.includeClientFirebaseProbe);

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        if (!mountedRef.current) return;
        setBrowserOnline(false);
        setFirebaseState({ status: 'offline', latencyMs: null, detail: 'offline' });
        setAiState((prev) => ({ ...prev, status: 'offline', latencyMs: null, detail: 'offline' }));
        setLastCheckedAt(new Date());
        return;
      }

      inFlightRef.current = true;
      if (force && mountedRef.current) {
        setRefreshing(true);
      }

      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), HEALTH_FETCH_TIMEOUT_MS);

      const healthPromise: Promise<HealthApiResponse | null> = fetch(
        force ? '/api/health?force=1' : '/api/health',
        {
          method: 'GET',
          cache: 'no-store',
          signal: controller.signal,
        }
      )
        .then(async (res) => {
          if (!res.ok) return null;
          return (await res.json()) as HealthApiResponse;
        })
        .catch(() => null)
        .finally(() => {
          window.clearTimeout(timeoutId);
        });

      const firebaseProbePromise = includeClientFirebaseProbe
        ? probeFirebaseServerConnectivity().catch(() => ({
            reachable: false,
            latencyMs: null,
            checkedAt: Date.now(),
            reason: 'unreachable',
          }))
        : Promise.resolve(getLastFirebaseProbe());

      try {
        const [healthData, clientFbProbe] = await Promise.all([
          healthPromise,
          firebaseProbePromise,
        ]);

        if (!mountedRef.current) return;

        setBrowserOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);

        // 1. Evaluate AI service status
        if (!healthData) {
          setAiState({
            status: 'offline',
            configured: true,
            latencyMs: null,
            detail: 'server-unreachable',
          });
        } else {
          const aiInfo = healthData.services?.ai;
          const configured =
            typeof aiInfo?.configured === 'boolean'
              ? aiInfo.configured
              : Boolean(healthData.geminiConfigured);
          const aiOnline =
            aiInfo?.status === 'online' ||
            (aiInfo?.status === undefined && configured && healthData.ok !== false);

          setAiState({
            status: aiOnline ? 'online' : 'offline',
            configured,
            latencyMs: typeof aiInfo?.latencyMs === 'number' ? aiInfo.latencyMs : null,
            detail: !configured ? 'unconfigured' : aiOnline ? undefined : 'unreachable',
            platformName: healthData.aiPlatform?.activeProviderShortName,
            isFailoverActive: Boolean(healthData.aiPlatform?.isFailoverActive),
          });
        }

        // 2. Evaluate Firebase server status
        const serverFbInfo = healthData?.services?.firebase;
        const serverFbOnline = serverFbInfo?.status === 'online';
        const serverFbKnown =
          serverFbInfo?.status === 'online' || serverFbInfo?.status === 'offline';

        if (clientFbProbe) {
          const fbOnline = clientFbProbe.reachable && (!serverFbKnown || serverFbOnline);
          setFirebaseState({
            status: fbOnline ? 'online' : 'offline',
            latencyMs:
              clientFbProbe.latencyMs ??
              (typeof serverFbInfo?.latencyMs === 'number' ? serverFbInfo.latencyMs : null),
            detail: fbOnline ? undefined : clientFbProbe.reason || 'unreachable',
          });
        } else if (serverFbKnown) {
          setFirebaseState({
            status: serverFbOnline ? 'online' : 'offline',
            latencyMs: typeof serverFbInfo?.latencyMs === 'number' ? serverFbInfo.latencyMs : null,
            detail: serverFbOnline ? undefined : 'unreachable',
          });
        } else {
          setFirebaseState({
            status: 'offline',
            latencyMs: null,
            detail: 'unreachable',
          });
        }

        setLastCheckedAt(new Date());
      } finally {
        inFlightRef.current = false;
        if (mountedRef.current) {
          setRefreshing(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    mountedRef.current = true;
    const needsInitialClientProbe = getLastFirebaseProbe() === null;
    void runHealthCheck({
      force: false,
      includeClientFirebaseProbe: needsInitialClientProbe,
    });

    const intervalId = window.setInterval(() => {
      if (document.hidden) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      void runHealthCheck({ force: false, includeClientFirebaseProbe: false });
    }, POLL_INTERVAL_MS);

    const handleOnline = () => {
      setBrowserOnline(true);
      void runHealthCheck({ force: true, includeClientFirebaseProbe: true });
    };

    const handleOffline = () => {
      setBrowserOnline(false);
      setFirebaseState({ status: 'offline', latencyMs: null, detail: 'offline' });
      setAiState((prev) => ({ ...prev, status: 'offline', latencyMs: null, detail: 'offline' }));
      setLastCheckedAt(new Date());
    };

    const handleVisibilityChange = () => {
      if (!document.hidden && navigator.onLine) {
        void runHealthCheck({ force: false, includeClientFirebaseProbe: false });
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      mountedRef.current = false;
      window.clearInterval(intervalId);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [runHealthCheck]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const isFirebaseOffline = !browserOnline || firebaseState.status === 'offline';
  const isAiOffline = !browserOnline || aiState.status === 'offline';
  const hasOutage = isFirebaseOffline || isAiOffline;
  const isChecking =
    !hasOutage && (firebaseState.status === 'checking' || aiState.status === 'checking');

  const outageSummary = (() => {
    if (!browserOnline) {
      return isRtl ? 'غير متصل بالشبكة' : 'Network Offline';
    }
    if (isFirebaseOffline && isAiOffline) {
      return isRtl ? 'تعذر الوصول: Firebase و AI' : 'Firebase & AI Offline';
    }
    if (isFirebaseOffline) {
      return isRtl ? 'تعذر الوصول: Firebase' : 'Firebase Offline';
    }
    if (isAiOffline) {
      return isRtl ? 'تعذر الوصول: AI' : 'AI Service Offline';
    }
    return isRtl ? 'الخدمات متصلة' : 'All Services Online';
  })();

  const formattedTime = lastCheckedAt
    ? lastCheckedAt.toLocaleTimeString(isRtl ? 'ar-EG' : 'en-US', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : '--:--:--';

  const renderLatency = (ms: number | null) => {
    if (ms === null) return null;
    return (
      <span className="text-[11px] font-mono-num tabular-nums text-slate-500 dark:text-slate-400">
        {ms} ms
      </span>
    );
  };

  return (
    <div ref={containerRef} className="relative shrink-0" aria-live="polite">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={
          isRtl
            ? `مراقب اتصال الخوادم: ${outageSummary}`
            : `Connectivity Monitor: ${outageSummary}`
        }
        title={outageSummary}
        className={`flex items-center justify-center gap-1.5 sm:gap-2 px-2 sm:px-3 min-h-[38px] sm:min-h-0 py-1.5 sm:py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          hasOutage
            ? 'bg-red-600 hover:bg-red-700 text-white border border-red-700 dark:bg-red-600 dark:hover:bg-red-500 dark:border-red-500 shadow-sm'
            : isChecking
            ? 'bg-slate-50 hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700/80 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            : 'bg-emerald-50 hover:bg-emerald-100/80 dark:bg-emerald-950/50 dark:hover:bg-emerald-950/80 border border-emerald-200 dark:border-emerald-800/80 text-emerald-800 dark:text-emerald-300'
        }`}
      >
        {hasOutage ? (
          <>
            {!browserOnline ? (
              <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{outageSummary}</span>
            <span className="sm:hidden">
              {!browserOnline
                ? isRtl
                  ? 'غير متصل'
                  : 'Offline'
                : isFirebaseOffline && isAiOffline
                ? 'Firebase / AI'
                : isFirebaseOffline
                ? 'Firebase'
                : 'AI'}
            </span>
          </>
        ) : isChecking ? (
          <>
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">
              {isRtl ? 'فحص الخوادم...' : 'Checking...'}
            </span>
          </>
        ) : (
          <>
            <Wifi className="w-3.5 h-3.5 sm:hidden shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline-flex items-center gap-1.5">
              <span
                className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"
                aria-hidden="true"
              />
              <span>Firebase</span>
            </span>
            <span
              className="hidden sm:block h-3 w-px bg-emerald-300 dark:bg-emerald-700 shrink-0"
              aria-hidden="true"
            />
            <span className="hidden sm:inline-flex items-center gap-1.5">
              <span
                className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"
                aria-hidden="true"
              />
              <span>AI</span>
            </span>
          </>
        )}
        <ChevronDown
          className={`hidden sm:block w-3 h-3 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={isRtl ? 'تفاصيل اتصال الخوادم' : 'Server Connectivity Details'}
          className="fixed inset-x-3 top-14 max-h-[calc(100dvh-5rem)] overflow-y-auto sm:inset-x-auto sm:absolute sm:end-0 sm:top-full sm:mt-2 sm:w-80 sm:max-h-[80vh] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl z-[70]"
        >
          <div
            className={`px-4 py-3 border-b flex items-center justify-between gap-2 ${
              hasOutage
                ? 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900/70'
                : 'bg-slate-50/80 dark:bg-slate-800/70 border-slate-200 dark:border-slate-800'
            }`}
          >
            <div className="min-w-0">
              <p
                className={`text-xs font-extrabold ${
                  hasOutage
                    ? 'text-red-800 dark:text-red-200'
                    : 'text-[#0B1F3A] dark:text-slate-100'
                }`}
              >
                {isRtl ? 'حالة اتصال الخدمات' : 'Service Connectivity'}
              </p>
              <p
                className={`text-[11px] mt-0.5 ${
                  hasOutage
                    ? 'text-red-700 dark:text-red-300'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {hasOutage
                  ? outageSummary
                  : isChecking
                  ? isRtl
                    ? 'جارٍ التحقق من الخوادم...'
                    : 'Verifying server reachability...'
                  : isRtl
                  ? 'جميع الخوادم تعمل بشكل طبيعي'
                  : 'All connected services are operational'}
              </p>
            </div>
            {hasOutage ? (
              <XCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
            ) : isChecking ? (
              <Loader2 className="w-4 h-4 text-slate-500 animate-spin shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            )}
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                    isFirebaseOffline
                      ? 'bg-red-100 dark:bg-red-950/70 text-red-600 dark:text-red-400'
                      : firebaseState.status === 'online'
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                  }`}
                >
                  <Database className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100 truncate">
                    {isRtl ? 'خوادم Firebase' : 'Firebase Servers'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {isRtl ? 'قاعدة البيانات والمزامنة السحابية' : 'Cloud Firestore & Sync'}
                  </p>
                </div>
              </div>
              <div className="flex flex-col items-end shrink-0">
                <span
                  className={`text-[11px] font-bold ${
                    isFirebaseOffline
                      ? 'text-red-600 dark:text-red-400'
                      : firebaseState.status === 'online'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {isFirebaseOffline
                    ? isRtl
                      ? 'تعذر الوصول'
                      : 'Unreachable'
                    : firebaseState.status === 'online'
                    ? isRtl
                      ? 'متصل'
                      : 'Online'
                    : isRtl
                    ? 'جارٍ الفحص'
                    : 'Checking'}
                </span>
                {renderLatency(isFirebaseOffline ? null : firebaseState.latencyMs)}
              </div>
            </div>

            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                    isAiOffline
                      ? 'bg-red-100 dark:bg-red-950/70 text-red-600 dark:text-red-400'
                      : aiState.status === 'online'
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                  }`}
                >
                  <Cpu className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100 truncate">
                    {isRtl ? 'خدمات الذكاء الاصطناعي' : 'AI Services'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {!aiState.configured
                      ? isRtl
                        ? 'مفتاح الخدمة غير مهيأ على الخادم'
                        : 'AI key not configured on server'
                      : aiState.platformName
                      ? isRtl
                        ? `يعمل عبر: ${aiState.platformName}${aiState.isFailoverActive ? ' (بديل تلقائي)' : ''}`
                        : `Running on: ${aiState.platformName}${aiState.isFailoverActive ? ' (Auto-failover)' : ''}`
                      : isRtl
                      ? 'توليد الدروس والملخصات والصوت'
                      : 'Lesson, summary & audio generation'}
                  </p>
                </div>
              </div>
              <div className="flex flex-col items-end shrink-0">
                <span
                  className={`text-[11px] font-bold ${
                    isAiOffline
                      ? 'text-red-600 dark:text-red-400'
                      : aiState.status === 'online'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {!aiState.configured
                    ? isRtl
                      ? 'غير مهيأ'
                      : 'Unconfigured'
                    : isAiOffline
                    ? isRtl
                      ? 'تعذر الوصول'
                      : 'Unreachable'
                    : aiState.status === 'online'
                    ? isRtl
                      ? 'متصل'
                      : 'Online'
                    : isRtl
                    ? 'جارٍ الفحص'
                    : 'Checking'}
                </span>
                {renderLatency(isAiOffline ? null : aiState.latencyMs)}
              </div>
            </div>

            <div className="px-4 py-2.5 flex items-center justify-between gap-3 bg-slate-50/50 dark:bg-slate-800/30">
              <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                {browserOnline ? (
                  <Wifi className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <WifiOff className="w-3.5 h-3.5 text-red-600 dark:text-red-400 shrink-0" />
                )}
                <span className="font-semibold">
                  {isRtl ? 'اتصال الإنترنت' : 'Internet Network'}
                </span>
              </div>
              <span
                className={`text-[11px] font-bold ${
                  browserOnline
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {browserOnline
                  ? isRtl
                    ? 'متصل'
                    : 'Connected'
                  : isRtl
                  ? 'غير متصل'
                  : 'Disconnected'}
              </span>
            </div>
          </div>

          <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {isRtl ? 'آخر فحص: ' : 'Last check: '}
              <span className="font-mono-num tabular-nums font-semibold text-slate-700 dark:text-slate-300">
                {formattedTime}
              </span>
            </span>
            <button
              type="button"
              disabled={refreshing}
              onClick={() =>
                void runHealthCheck({ force: true, includeClientFirebaseProbe: true })
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw
                className={`w-3 h-3 ${refreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{isRtl ? 'إعادة الفحص' : 'Recheck'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

const UploadConnectivityMonitor: React.FC<UploadConnectivityMonitorProps> = ({
  isRtl,
  connectivity,
  hasLargeFiles,
  isUploading,
  isChunkUploading,
  isUploadPaused,
  hasError,
  uploadedChunksCount,
  totalChunksCount,
  onPauseUpload,
  onResumeUpload,
  onManualRetry,
}) => {
  const { quality, latencyMs, effectiveType, checking, temporaryDropDetected, recheck } =
    connectivity;

  const isOffline = quality === 'offline';
  const isWeak = quality === 'weak';
  const isFair = quality === 'fair';
  const isChecking = quality === 'checking';

  const statusTone = isOffline
    ? 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200'
    : isWeak
    ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
    : isFair
    ? 'bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800 text-sky-900 dark:text-sky-200'
    : isChecking
    ? 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
    : 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200';

  const statusHeadline = isOffline
    ? isRtl
      ? 'انقطع الاتصال بالخادم — سيتم حفظ التقدم لحين عودة الشبكة'
      : 'Server connection lost — progress is preserved until reconnected'
    : isWeak
    ? isRtl
      ? 'اتصال بطيء — يُفعَّل الرفع المجزأ التلقائي لحماية الملفات الكبيرة'
      : 'Slow connection — chunked upload enabled automatically for reliability'
    : isFair
    ? isRtl
      ? 'اتصال متوسط الاستقرار'
      : 'Moderate connection stability'
    : isChecking
    ? isRtl
      ? 'جارٍ فحص جودة الاتصال بالخادم...'
      : 'Checking server connection quality...'
    : temporaryDropDetected
    ? isRtl
      ? 'عاد الاتصال بعد انقطاع مؤقت — يمكنك المتابعة بأمان'
      : 'Connection recovered after a brief drop — safe to continue'
    : isRtl
    ? 'اتصال مستقر وسريع بالخادم'
    : 'Stable, fast server connection';

  return (
    <div
      className={`rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs transition-colors ${statusTone}`}
      aria-live="polite"
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        {isOffline ? (
          <WifiOff className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
        ) : isWeak ? (
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
        ) : isChecking ? (
          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
        ) : (
          <Wifi className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
        )}

        <div className="min-w-0">
          <p className="font-bold leading-snug">{statusHeadline}</p>
          <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[11px] opacity-85">
            {latencyMs !== null && (
              <span className="font-mono-num tabular-nums">
                {isRtl ? `زمن الاستجابة: ${latencyMs} ms` : `Latency: ${latencyMs} ms`}
              </span>
            )}
            {effectiveType && (
              <span className="uppercase font-mono-num">{effectiveType}</span>
            )}
            {hasLargeFiles && totalChunksCount > 0 && (
              <span className="font-mono-num tabular-nums">
                {isRtl
                  ? `الأجزاء المرفوعة: ${uploadedChunksCount}/${totalChunksCount}`
                  : `Chunks: ${uploadedChunksCount}/${totalChunksCount}`}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {(isUploading || isChunkUploading) && !isUploadPaused && (
          <button
            type="button"
            onClick={onPauseUpload}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/80 dark:bg-slate-900/70 border border-current/20 font-bold text-[11px] hover:bg-white dark:hover:bg-slate-900 transition-colors cursor-pointer"
          >
            <Pause className="w-3 h-3" />
            <span>{isRtl ? 'إيقاف مؤقت' : 'Pause'}</span>
          </button>
        )}

        {isUploadPaused && (
          <button
            type="button"
            onClick={onResumeUpload}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/90 dark:bg-slate-900 border border-current/25 font-bold text-[11px] hover:bg-white transition-colors cursor-pointer"
          >
            <Play className="w-3 h-3" />
            <span>{isRtl ? 'استئناف الرفع' : 'Resume'}</span>
          </button>
        )}

        {hasError && onManualRetry && (
          <button
            type="button"
            onClick={onManualRetry}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-red-600 text-white font-bold text-[11px] hover:bg-red-700 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>{isRtl ? 'إعادة المحاولة' : 'Retry'}</span>
          </button>
        )}

        <button
          type="button"
          disabled={checking}
          onClick={() => void recheck()}
          title={isRtl ? 'إعادة فحص الاتصال' : 'Recheck connection'}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white/70 dark:bg-slate-900/60 border border-current/20 font-semibold text-[11px] hover:bg-white dark:hover:bg-slate-900 disabled:opacity-50 transition-colors cursor-pointer"
        >
          <RefreshCw className={`w-3 h-3 ${checking ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">{isRtl ? 'فحص' : 'Check'}</span>
        </button>
      </div>
    </div>
  );
};

export const ConnectivityMonitor: React.FC<ConnectivityMonitorProps> = (props) => {
  if ('connectivity' in props && props.connectivity !== undefined) {
    return <UploadConnectivityMonitor {...props} />;
  }
  return <HeaderConnectivityMonitor {...props} />;
};
