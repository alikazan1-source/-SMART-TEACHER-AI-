import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Database,
  ExternalLink,
  RefreshCw,
  ShieldAlert,
  TrendingDown,
} from 'lucide-react';
import { FIRESTORE_UPGRADE_URL } from '../services/firebase';
import {
  fetchAdminDailyQuotaReport,
  getLocalQuotaSnapshot,
  getPacificMidnightCountdown,
  QUOTA_CRITICAL_THRESHOLD_PCT,
  QUOTA_WARNING_THRESHOLD_PCT,
  type AdminDailyQuotaReport,
} from '../services/firestoreUsageTracker';
import type { AppLanguage } from '../types/lesson';

interface AdminFirestoreQuotaMonitorProps {
  lang: AppLanguage;
}

function formatNumber(n: number): string {
  return Math.max(0, Math.round(n)).toLocaleString('en-US');
}

export const AdminFirestoreQuotaMonitor: React.FC<AdminFirestoreQuotaMonitorProps> = ({ lang }) => {
  const isRtl = lang === 'ar';
  const [report, setReport] = useState<AdminDailyQuotaReport>(() => getLocalQuotaSnapshot());
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  const loadReport = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const fresh = await fetchAdminDailyQuotaReport();
      setReport(fresh);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadReport(false);
  }, [loadReport]);

  // Keep the Pacific Midnight countdown fresh every 60 seconds without extra Firestore reads
  useEffect(() => {
    const timer = window.setInterval(() => {
      setReport((prev) => ({
        ...prev,
        resetCountdown: getPacificMidnightCountdown(),
      }));
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const isCritical = report.status === 'critical';
  const isWarning = report.status === 'warning';

  const statusMeta = isCritical
    ? {
        labelAr:
          report.quotaHitCount > 0
            ? 'تنبيه حرج — تم بلوغ الحد اليومي المجاني'
            : 'تنبيه حرج — اقتراب شديد من الإيقاف اليومي',
        labelEn:
          report.quotaHitCount > 0
            ? 'Critical — Free Daily Cap Reached'
            : 'Critical — Approaching Daily Limit',
        textClass: 'text-red-700 dark:text-red-400',
        barClass: 'bg-red-600 dark:bg-red-500',
        borderClass: 'border-red-300 dark:border-red-900/80',
        Icon: ShieldAlert,
      }
    : isWarning
    ? {
        labelAr: 'تحذير مبكر — تجاوز 70% من الحصة اليومية',
        labelEn: 'Early Warning — Over 70% of Daily Quota',
        textClass: 'text-amber-700 dark:text-amber-400',
        barClass: 'bg-amber-500 dark:bg-amber-400',
        borderClass: 'border-amber-300 dark:border-amber-800/80',
        Icon: AlertTriangle,
      }
    : {
        labelAr: 'ضمن النطاق الآمن اليوم',
        labelEn: 'Within Safe Daily Margin',
        textClass: 'text-emerald-700 dark:text-emerald-400',
        barClass: 'bg-[#0B1F3A] dark:bg-[#C6A253]',
        borderClass: 'border-slate-200 dark:border-slate-800',
        Icon: CheckCircle2,
      };

  const StatusIcon = statusMeta.Icon;

  const readBarClass =
    report.readPct >= QUOTA_CRITICAL_THRESHOLD_PCT
      ? 'bg-red-600 dark:bg-red-500'
      : report.readPct >= QUOTA_WARNING_THRESHOLD_PCT
      ? 'bg-amber-500 dark:bg-amber-400'
      : 'bg-[#0B1F3A] dark:bg-[#C6A253]';

  const writeBarClass =
    report.writePct >= QUOTA_CRITICAL_THRESHOLD_PCT
      ? 'bg-red-600 dark:bg-red-500'
      : report.writePct >= QUOTA_WARNING_THRESHOLD_PCT
      ? 'bg-amber-500 dark:bg-amber-400'
      : 'bg-slate-600 dark:bg-slate-400';

  const totalIndexAndFull = report.indexLoadsCount + report.fullLoadsCount;
  const lightweightRatioPct =
    totalIndexAndFull > 0
      ? Math.round((report.indexLoadsCount / totalIndexAndFull) * 100)
      : 0;

  return (
    <section
      aria-label={
        isRtl ? 'مؤشر استهلاك قاعدة البيانات اليومي' : 'Daily Firestore Quota Monitor'
      }
      className={`bg-white dark:bg-slate-900 border ${statusMeta.borderClass} rounded-2xl overflow-hidden transition-colors`}
    >
      {/* Top Bar: Title, Explicit Status, Pacific Reset Countdown & Manual 1-Read Refresh */}
      <div className="px-5 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#F5F7FA] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0">
            <Database className="w-4 h-4 text-[#0B1F3A] dark:text-[#D8BA75]" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h2 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                {isRtl
                  ? 'مؤشر استهلاك قاعدة البيانات اليومي (Firestore)'
                  : 'Daily Firestore Quota Monitor'}
              </h2>
              <span
                className={`inline-flex items-center gap-1 text-xs font-bold ${statusMeta.textClass}`}
              >
                <StatusIcon className="w-3.5 h-3.5 shrink-0" />
                <span>{isRtl ? statusMeta.labelAr : statusMeta.labelEn}</span>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3 h-3 shrink-0" />
                <span>
                  {isRtl
                    ? `تُجدّد الحصة بعد ${report.resetCountdown.formattedAr}`
                    : `Resets in ${report.resetCountdown.formattedEn}`}
                </span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num tabular-nums">
                {isRtl ? `يوم التوقيت الهادئ: ${report.dateKey}` : `Pacific Day: ${report.dateKey}`}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={refreshing || loading}
            onClick={() => void loadReport(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors"
            title={
              isRtl
                ? 'تحديث القراءة اليومية المجمّعة (وحدة قراءة واحدة فقط)'
                : 'Refresh daily aggregate (1 single read unit)'
            }
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{isRtl ? 'تحديث' : 'Refresh'}</span>
          </button>
          <a
            href={FIRESTORE_UPGRADE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
              isCritical || isWarning
                ? 'bg-[#0B1F3A] text-white hover:bg-[#132C4E] dark:bg-[#C6A253] dark:text-[#0B1F3A] dark:hover:bg-[#D8BA75]'
                : 'border border-slate-200 dark:border-slate-700 text-[#0B1F3A] dark:text-slate-200 hover:border-[#C6A253]'
            }`}
          >
            <span>{isRtl ? 'لوحة الحصص في Firebase' : 'Firebase Quota Console'}</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          </a>
        </div>
      </div>

      {/* Early Warning / Critical Alert Strip (shown proactively at >=70% or on any quota hit) */}
      {(isWarning || isCritical) && (
        <div
          role="alert"
          className={`px-5 sm:px-6 py-3 border-b flex flex-wrap items-center justify-between gap-3 text-xs ${
            isCritical
              ? 'bg-red-50 dark:bg-red-950/35 border-red-200 dark:border-red-900/60 text-red-900 dark:text-red-200'
              : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/60 text-amber-900 dark:text-amber-200'
          }`}
        >
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <StatusIcon className="w-4 h-4 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              {isCritical
                ? isRtl
                  ? 'تنبيه مبكر حرج: اقتربت المنصة جدًا من الحد اليومي المجاني لـ Firestore (أو بلغته فعليًا). لتفادي أي توقف أثناء الحصص، يُنصح بترقية الخطة في Firebase Console أو تخفيف عمليات المزامنة الجماعية حتى موعد التجديد.'
                  : 'Critical alert: Daily free-tier Firestore usage has reached critical levels. Upgrade your Firestore plan in Firebase Console or reduce bulk admin browsing until midnight Pacific to avoid classroom interruptions.'
                : isRtl
                ? `تنبيه مبكر: تجاوز الاستهلاك التقديري ${QUOTA_WARNING_THRESHOLD_PCT}% من الحد اليومي المجاني. يعمل «فهرس الدروس الخفيف» على تقليل القراءات تلقائيًا، ويمكنك متابعة الاستهلاك الفعلي أو ترقية الخطة مسبقًا قبل ذروة الحصص.`
                : `Early warning: Estimated usage passed ${QUOTA_WARNING_THRESHOLD_PCT}% of the free daily cap. The Lightweight Lesson Index is actively minimizing reads; consider upgrading ahead of peak class hours.`}
            </p>
          </div>
          <a
            href={FIRESTORE_UPGRADE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={`px-3 py-1.5 rounded-lg font-bold text-xs whitespace-nowrap shrink-0 ${
              isCritical
                ? 'bg-red-700 text-white hover:bg-red-800'
                : 'bg-amber-700 text-white hover:bg-amber-800'
            }`}
          >
            {isRtl ? 'ترقية الحصة الآن' : 'Upgrade Plan'}
          </a>
        </div>
      )}

      {/* Flat 3-Column Metric Strip (No nested cards, strict tabular numerals) */}
      <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x rtl:md:divide-x-reverse divide-slate-100 dark:divide-slate-800">
        {/* Metric 1: Daily Read Units */}
        <div className="px-5 sm:px-6 py-4 space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {isRtl ? 'وحدات القراءة اليومية' : 'Daily Read Units'}
            </span>
            <span
              className={`text-xs font-extrabold font-mono-num tabular-nums ${
                report.readPct >= QUOTA_CRITICAL_THRESHOLD_PCT
                  ? 'text-red-700 dark:text-red-400'
                  : report.readPct >= QUOTA_WARNING_THRESHOLD_PCT
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-[#0B1F3A] dark:text-slate-100'
              }`}
            >
              {report.readPct.toFixed(1)}%
            </span>
          </div>
          <p className="text-lg font-extrabold font-mono-num tabular-nums text-[#0B1F3A] dark:text-white">
            {formatNumber(report.readUnits)}{' '}
            <span className="text-xs font-medium text-slate-400 dark:text-slate-500">
              / {formatNumber(report.readCap)}
            </span>
          </p>
          <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${readBarClass}`}
              style={{ width: `${Math.max(report.readUnits > 0 ? 2 : 0, Math.min(100, report.readPct))}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num tabular-nums">
            {isRtl
              ? `بث فوري (Realtime): ${formatNumber(report.realtimeUnits)} / ${formatNumber(report.realtimeCap)}`
              : `Realtime units: ${formatNumber(report.realtimeUnits)} / ${formatNumber(report.realtimeCap)}`}
          </p>
        </div>

        {/* Metric 2: Daily Write Units */}
        <div className="px-5 sm:px-6 py-4 space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {isRtl ? 'وحدات الكتابة اليومية' : 'Daily Write Units'}
            </span>
            <span
              className={`text-xs font-extrabold font-mono-num tabular-nums ${
                report.writePct >= QUOTA_CRITICAL_THRESHOLD_PCT
                  ? 'text-red-700 dark:text-red-400'
                  : report.writePct >= QUOTA_WARNING_THRESHOLD_PCT
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-[#0B1F3A] dark:text-slate-100'
              }`}
            >
              {report.writePct.toFixed(1)}%
            </span>
          </div>
          <p className="text-lg font-extrabold font-mono-num tabular-nums text-[#0B1F3A] dark:text-white">
            {formatNumber(report.writeUnits)}{' '}
            <span className="text-xs font-medium text-slate-400 dark:text-slate-500">
              / {formatNumber(report.writeCap)}
            </span>
          </p>
          <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${writeBarClass}`}
              style={{ width: `${Math.max(report.writeUnits > 0 ? 2 : 0, Math.min(100, report.writePct))}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num tabular-nums">
            {report.quotaHitCount > 0
              ? isRtl
                ? `حالات بلوغ الحد اليوم: ${formatNumber(report.quotaHitCount)}`
                : `Quota hits today: ${formatNumber(report.quotaHitCount)}`
              : isRtl
              ? 'لا توجد حالات توقف أو رفض اليوم'
              : 'Zero quota rejections today'}
          </p>
        </div>

        {/* Metric 3: Lightweight Lesson Index Savings */}
        <div className="px-5 sm:px-6 py-4 space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {isRtl ? 'توفير فهرس الدروس الخفيف' : 'Lightweight Index Savings'}
            </span>
            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-400 font-mono-num tabular-nums">
              <TrendingDown className="w-3.5 h-3.5 shrink-0" />
              <span>{isRtl ? 'وفّر >85%' : '>85% saved'}</span>
            </span>
          </div>
          <p className="text-lg font-extrabold font-mono-num tabular-nums text-emerald-700 dark:text-emerald-400">
            ~{formatNumber(report.estimatedSavedReadUnits)}{' '}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {isRtl ? 'وحدة قراءة موفّرة' : 'read units saved'}
            </span>
          </p>
          <p className="text-[11px] text-slate-600 dark:text-slate-300 font-mono-num tabular-nums leading-relaxed">
            {isRtl
              ? `قراءات الفهرس الخفيف: ${formatNumber(report.indexLoadsCount)} · فتح درس كامل عند الطلب: ${formatNumber(report.fullLoadsCount)}${
                  totalIndexAndFull > 0 ? ` (${lightweightRatioPct}% خفيف)` : ''
                }`
              : `Index reads: ${formatNumber(report.indexLoadsCount)} · Full on-demand opens: ${formatNumber(report.fullLoadsCount)}${
                  totalIndexAndFull > 0 ? ` (${lightweightRatioPct}% lightweight)` : ''
                }`}
          </p>
        </div>
      </div>

      {/* Compact Footnote */}
      <div className="px-5 sm:px-6 py-2.5 bg-[#FAFBFD] dark:bg-slate-950/40 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <span>
          {isRtl
            ? 'تقدير مجمّع من جلسات المعلمين النشطة (يتزامن كل 5 دقائق لتفادي استهلاك وحدات كتابة إضافية) · التنبيه المبكر يظهر عند 70% والحرج عند 85%.'
            : 'Aggregated estimate across active sessions (flushed every 5 min to preserve writes) · Early warning at 70%, critical at 85%.'}
        </span>
        <span className="font-mono-num">
          {report.source === 'cloud_aggregate'
            ? isRtl
              ? 'المصدر: إحصاء المنصة السحابي'
              : 'Source: Cloud aggregate'
            : isRtl
            ? 'المصدر: الجلسة المحلية'
            : 'Source: Local session'}
        </span>
      </div>
    </section>
  );
};
