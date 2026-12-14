import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Infinity as InfinityIcon,
  Pause,
  Play,
  Plus,
  RotateCcw,
  TimerOff,
} from 'lucide-react';
import type { AppLanguage } from '../types/lesson';

export type TimerUrgencyState =
  | 'untimed'
  | 'paused'
  | 'locked'
  | 'expired'
  | 'critical'
  | 'warning'
  | 'normal';

export interface TimerUrgencyParams {
  remainingMs: number;
  totalMs: number;
  paused: boolean;
  locked: boolean;
  untimed?: boolean;
  timedOut?: boolean;
}

/**
 * Computes normalized progress ratio [0..1] for ring and linear countdown bars.
 */
export function computeTimerProgressRatio(remainingMs: number, totalMs: number): number {
  if (totalMs <= 0) return 0;
  return Math.max(0, Math.min(1, remainingMs / totalMs));
}

/**
 * Determines dual-coded urgency state from remaining milliseconds and lock/pause flags.
 */
export function computeTimerUrgency(params: TimerUrgencyParams): TimerUrgencyState {
  if (params.untimed) return 'untimed';
  if (params.timedOut || (params.remainingMs <= 0 && !params.locked)) return 'expired';
  if (params.locked) return 'locked';
  if (params.paused) return 'paused';

  const ratio = computeTimerProgressRatio(params.remainingMs, params.totalMs);
  if (params.remainingMs <= 7000 || ratio <= 0.25) return 'critical';
  if (ratio <= 0.5) return 'warning';
  return 'normal';
}

/**
 * Formats milliseconds into crisp tabular countdown strings:
 * - >= 60s: "M:SS"
 * - 10s..59.9s: "SS" + unit ("ث" / "s")
 * - < 10s: "S.d" tenths precision for live real-time countdown urgency
 */
export function formatCountdownDisplay(remainingMs: number, lang: AppLanguage): string {
  const clamped = Math.max(0, remainingMs);
  const unit = lang === 'ar' ? ' ث' : 's';

  if (clamped >= 60_000) {
    const totalSec = Math.ceil(clamped / 1000);
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${mins}:${String(secs).padStart(2, '0')}`;
  }

  if (clamped < 10_000) {
    const tenths = (clamped / 1000).toFixed(1);
    return `${tenths}${unit}`;
  }

  const wholeSec = Math.ceil(clamped / 1000);
  return `${wholeSec}${unit}`;
}

/**
 * Formats an average response time in milliseconds for summary reporting.
 */
export function formatAverageResponseSeconds(responseTimesMs: number[], lang: AppLanguage): string {
  if (responseTimesMs.length === 0) return lang === 'ar' ? '—' : '—';
  const avgSec = responseTimesMs.reduce((sum, ms) => sum + Math.max(0, ms), 0) / responseTimesMs.length / 1000;
  return `${avgSec.toFixed(1)}${lang === 'ar' ? ' ث' : 's'}`;
}

export interface QuizArenaCountdownTimerProps {
  remainingMs: number;
  totalMs: number;
  paused: boolean;
  locked: boolean;
  untimed?: boolean;
  timedOut?: boolean;
  lang: AppLanguage;
  surface?: 'light' | 'dark';
  onTogglePause?: () => void;
  onAddTime?: (extraSeconds: number) => void;
  onResetTimer?: () => void;
}

const RING_RADIUS = 20;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export const QuizArenaCountdownTimer: React.FC<QuizArenaCountdownTimerProps> = ({
  remainingMs,
  totalMs,
  paused,
  locked,
  untimed = false,
  timedOut = false,
  lang,
  surface = 'light',
  onTogglePause,
  onAddTime,
  onResetTimer,
}) => {
  const isRtl = lang === 'ar';
  const isDarkSurface = surface === 'dark';

  const urgency = computeTimerUrgency({
    remainingMs,
    totalMs,
    paused,
    locked,
    untimed,
    timedOut,
  });

  const ratio = untimed ? 1 : computeTimerProgressRatio(remainingMs, totalMs);
  const dashOffset = RING_CIRCUMFERENCE * (1 - ratio);
  const displayValue = untimed
    ? isRtl
      ? 'مفتوح'
      : 'Open'
    : formatCountdownDisplay(remainingMs, lang);

  // Dual-coded status metadata (text + icon + accessible contrast colors)
  const statusMeta = (() => {
    switch (urgency) {
      case 'untimed':
        return {
          label: isRtl ? 'وضع التدريب بدون مؤقت' : 'Untimed Practice',
          icon: <InfinityIcon className="w-3.5 h-3.5 shrink-0" />,
          ringStroke: isDarkSurface ? '#D8BA75' : '#0B1F3A',
          barFill: isDarkSurface ? 'bg-[#C6A253]' : 'bg-[#0B1F3A] dark:bg-[#C6A253]',
          accentText: isDarkSurface ? 'text-[#E5C97B]' : 'text-[#0B1F3A] dark:text-slate-100',
          containerBorder: isDarkSurface
            ? 'border-white/15 bg-white/5'
            : 'border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950',
        };
      case 'expired':
        return {
          label: isRtl ? 'انتهى الوقت' : "Time's Up",
          icon: <TimerOff className="w-3.5 h-3.5 shrink-0" />,
          ringStroke: '#E11D48',
          barFill: 'bg-rose-600',
          accentText: isDarkSurface ? 'text-rose-300' : 'text-rose-700 dark:text-rose-300',
          containerBorder: isDarkSurface
            ? 'border-rose-400/40 bg-rose-950/40'
            : 'border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/35',
        };
      case 'locked':
        return {
          label: isRtl ? 'تم تثبيت الإجابة' : 'Answer Locked',
          icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />,
          ringStroke: '#10B981',
          barFill: 'bg-emerald-500',
          accentText: isDarkSurface ? 'text-emerald-300' : 'text-emerald-700 dark:text-emerald-300',
          containerBorder: isDarkSurface
            ? 'border-emerald-400/35 bg-emerald-950/30'
            : 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30',
        };
      case 'paused':
        return {
          label: isRtl ? 'المؤقت موقوف مؤقتًا' : 'Timer Paused',
          icon: <Pause className="w-3.5 h-3.5 shrink-0" />,
          ringStroke: '#D97706',
          barFill: 'bg-amber-500',
          accentText: isDarkSurface ? 'text-amber-300' : 'text-amber-800 dark:text-amber-300',
          containerBorder: isDarkSurface
            ? 'border-amber-400/40 bg-amber-950/30'
            : 'border-amber-200 dark:border-amber-800/70 bg-amber-50/80 dark:bg-amber-950/30',
        };
      case 'critical':
        return {
          label: isRtl ? 'الثواني الأخيرة' : 'Final Seconds',
          icon: <AlertTriangle className="w-3.5 h-3.5 shrink-0" />,
          ringStroke: '#E11D48',
          barFill: 'bg-rose-600',
          accentText: isDarkSurface ? 'text-rose-300' : 'text-rose-700 dark:text-rose-300',
          containerBorder: isDarkSurface
            ? 'border-rose-400/50 bg-rose-950/45'
            : 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40',
        };
      case 'warning':
        return {
          label: isRtl ? 'انتبه للوقت' : 'Wrapping Up',
          icon: <Clock className="w-3.5 h-3.5 shrink-0" />,
          ringStroke: '#D97706',
          barFill: 'bg-amber-500',
          accentText: isDarkSurface ? 'text-amber-300' : 'text-amber-800 dark:text-amber-300',
          containerBorder: isDarkSurface
            ? 'border-amber-400/35 bg-amber-950/25'
            : 'border-amber-200 dark:border-amber-800/70 bg-amber-50/60 dark:bg-amber-950/25',
        };
      default:
        return {
          label: isRtl ? 'الوقت جارٍ' : 'On Track',
          icon: <Clock className="w-3.5 h-3.5 shrink-0" />,
          ringStroke: isDarkSurface ? '#C6A253' : '#059669',
          barFill: isDarkSurface ? 'bg-[#C6A253]' : 'bg-emerald-600',
          accentText: isDarkSurface ? 'text-white' : 'text-[#0B1F3A] dark:text-slate-100',
          containerBorder: isDarkSurface
            ? 'border-white/15 bg-white/5'
            : 'border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950',
        };
    }
  })();

  const controlBtnCls = isDarkSurface
    ? 'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition-colors whitespace-nowrap disabled:opacity-40'
    : 'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-[#0B1F3A] dark:hover:border-slate-500 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 transition-colors whitespace-nowrap disabled:opacity-40';

  const trackBg = isDarkSurface ? 'bg-white/15' : 'bg-slate-200/80 dark:bg-slate-800';
  const ringTrack = isDarkSurface ? 'rgba(255,255,255,0.16)' : 'rgba(148,163,184,0.28)';

  return (
    <div
      role="timer"
      aria-live={urgency === 'critical' || urgency === 'expired' ? 'assertive' : 'polite'}
      className={`rounded-xl border px-4 py-3 space-y-2.5 transition-colors ${statusMeta.containerBorder}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Ring Gauge + Tabular Readout + Dual-Coded Urgency Label */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative w-12 h-12 shrink-0 flex items-center justify-center">
            <svg
              viewBox="0 0 48 48"
              className="w-12 h-12 -rotate-90"
              aria-hidden="true"
            >
              <circle
                cx="24"
                cy="24"
                r={RING_RADIUS}
                fill="none"
                stroke={ringTrack}
                strokeWidth="4"
              />
              <circle
                cx="24"
                cy="24"
                r={RING_RADIUS}
                fill="none"
                stroke={statusMeta.ringStroke}
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={dashOffset}
              />
            </svg>
            <span
              className={`absolute text-[11px] font-black font-mono-num tabular-nums ${statusMeta.accentText}`}
            >
              {untimed ? '∞' : `${Math.round(ratio * 100)}%`}
            </span>
          </div>

          <div className="min-w-0">
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <span
                className={`text-xl sm:text-2xl font-black font-mono-num tabular-nums leading-none ${statusMeta.accentText}`}
              >
                {displayValue}
              </span>
              {!untimed && totalMs > 0 && (
                <span
                  className={`text-[11px] font-mono-num tabular-nums ${
                    isDarkSurface ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  / {Math.round(totalMs / 1000)}
                  {isRtl ? ' ث' : 's'}
                </span>
              )}
            </div>
            <div
              className={`mt-1 flex items-center gap-1.5 text-xs font-bold ${statusMeta.accentText}`}
            >
              {statusMeta.icon}
              <span>{statusMeta.label}</span>
            </div>
          </div>
        </div>

        {/* Host Live Timer Controls */}
        {!untimed && !locked && (
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {onTogglePause && (
              <button
                type="button"
                onClick={onTogglePause}
                className={controlBtnCls}
                title={
                  paused
                    ? isRtl
                      ? 'استئناف العد التنازلي (مسافة)'
                      : 'Resume countdown (Space)'
                    : isRtl
                    ? 'إيقاف المؤقت مؤقتًا (مسافة)'
                    : 'Pause countdown (Space)'
                }
              >
                {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                <span>{paused ? (isRtl ? 'استئناف' : 'Resume') : isRtl ? 'إيقاف مؤقت' : 'Pause'}</span>
              </button>
            )}

            {onAddTime && (
              <button
                type="button"
                onClick={() => onAddTime(15)}
                className={controlBtnCls}
                title={isRtl ? 'تمديد الوقت 15 ثانية إضافية' : 'Extend timer by 15 seconds'}
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="font-mono-num tabular-nums">{isRtl ? '15 ث' : '15s'}</span>
              </button>
            )}

            {onResetTimer && (
              <button
                type="button"
                onClick={onResetTimer}
                className={controlBtnCls}
                title={isRtl ? 'إعادة ضبط مؤقت السؤال' : 'Reset question timer'}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{isRtl ? 'إعادة' : 'Reset'}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Smooth Continuous Compositor-Only Countdown Progress Bar */}
      <div className={`w-full h-2 rounded-full overflow-hidden ${trackBg}`}>
        <div
          className={`h-full w-full rounded-full ${statusMeta.barFill}`}
          style={{
            transform: `scaleX(${ratio})`,
            transformOrigin: isRtl ? 'right center' : 'left center',
            willChange: 'transform',
          }}
        />
      </div>
    </div>
  );
};
