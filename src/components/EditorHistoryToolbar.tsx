import React from 'react';
import {
  CheckCircle2,
  Cloud,
  CloudOff,
  History,
  Loader2,
  Redo2,
  RotateCcw,
  Save,
  Undo2,
  X,
} from 'lucide-react';
import type { AppLanguage } from '../types/lesson';

export type AutosaveVisualState = 'saved' | 'saving' | 'dirty' | 'offline_queued' | 'demo_local';

interface EditorHistoryToolbarProps {
  lang: AppLanguage;
  contextLabelAr: string;
  contextLabelEn: string;
  canUndo: boolean;
  canRedo: boolean;
  undoCount: number;
  redoCount: number;
  saveState: AutosaveVisualState;
  lastSavedAt?: string;
  disabled?: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onSaveNow?: () => void;
  recoveryTimestamp?: number | null;
  onRestoreRecovery?: () => void;
  onDismissRecovery?: () => void;
}

export const EditorHistoryToolbar: React.FC<EditorHistoryToolbarProps> = ({
  lang,
  contextLabelAr,
  contextLabelEn,
  canUndo,
  canRedo,
  undoCount,
  redoCount,
  saveState,
  lastSavedAt,
  disabled = false,
  onUndo,
  onRedo,
  onSaveNow,
  recoveryTimestamp,
  onRestoreRecovery,
  onDismissRecovery,
}) => {
  const isRtl = lang === 'ar';

  const statusMeta = (() => {
    switch (saveState) {
      case 'saving':
        return {
          icon: <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0B1F3A] dark:text-[#D8BA75]" />,
          text: isRtl ? 'جارٍ الحفظ السحابي التلقائي...' : 'Auto-saving to cloud...',
          tone: 'text-[#0B1F3A] dark:text-slate-200',
        };
      case 'dirty':
        return {
          icon: <Cloud className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />,
          text: isRtl
            ? 'تعديلات جديدة — سيُحفظ تلقائيًا خلال لحظات'
            : 'Unsaved edits — auto-saving shortly',
          tone: 'text-amber-800 dark:text-amber-300',
        };
      case 'offline_queued':
        return {
          icon: <CloudOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />,
          text: isRtl
            ? 'محفوظ محليًا — ستتم المزامنة فور عودة الاتصال'
            : 'Saved locally — will sync when online',
          tone: 'text-amber-800 dark:text-amber-300',
        };
      case 'demo_local':
        return {
          icon: <CheckCircle2 className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />,
          text: isRtl ? 'وضع المعاينة المحلي' : 'Local preview mode',
          tone: 'text-slate-600 dark:text-slate-400',
        };
      case 'saved':
      default:
        return {
          icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />,
          text: lastSavedAt
            ? isRtl
              ? `محفوظ تلقائيًا · ${lastSavedAt}`
              : `Auto-saved · ${lastSavedAt}`
            : isRtl
            ? 'كافة التعديلات محفوظة'
            : 'All changes saved',
          tone: 'text-emerald-800 dark:text-emerald-300',
        };
    }
  })();

  const formattedRecoveryTime = recoveryTimestamp
    ? new Date(recoveryTimestamp).toLocaleTimeString(isRtl ? 'ar-SA' : 'en-US', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="space-y-2">
      {/* Main Undo / Redo + Autosave Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#0B1F3A] dark:text-white">
            <History className="w-3.5 h-3.5 text-[#A58032] dark:text-[#D8BA75] shrink-0" />
            <span>{isRtl ? contextLabelAr : contextLabelEn}</span>
          </span>

          <span className="hidden sm:inline-block h-4 w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true" />

          {/* Dual-coded Autosave Status (Icon + Text, zero pulsing dots) */}
          <div className={`inline-flex items-center gap-1.5 text-xs font-semibold ${statusMeta.tone}`}>
            {statusMeta.icon}
            <span className="font-mono-num tabular-nums">{statusMeta.text}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Undo Button */}
          <button
            type="button"
            disabled={disabled || !canUndo}
            onClick={onUndo}
            title={isRtl ? 'تراجع عن آخر تعديل (Ctrl+Z)' : 'Undo last change (Ctrl+Z)'}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <Undo2 className="w-3.5 h-3.5 text-[#A58032] dark:text-[#D8BA75]" />
            <span>{isRtl ? 'تراجع' : 'Undo'}</span>
            {undoCount > 0 && (
              <span className="font-mono-num tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                ({undoCount})
              </span>
            )}
          </button>

          {/* Redo Button */}
          <button
            type="button"
            disabled={disabled || !canRedo}
            onClick={onRedo}
            title={isRtl ? 'إعادة التعديل المتراجع عنه (Ctrl+Shift+Z)' : 'Redo change (Ctrl+Shift+Z)'}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <Redo2 className="w-3.5 h-3.5 text-[#A58032] dark:text-[#D8BA75]" />
            <span>{isRtl ? 'إعادة' : 'Redo'}</span>
            {redoCount > 0 && (
              <span className="font-mono-num tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                ({redoCount})
              </span>
            )}
          </button>

          {/* Instant Save Button when dirty */}
          {onSaveNow && saveState === 'dirty' && !disabled && (
            <button
              type="button"
              onClick={onSaveNow}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B1F3A] dark:bg-[var(--brand-accent)] text-white dark:text-[#0B1F3A] text-xs font-extrabold hover:opacity-90 transition-opacity"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isRtl ? 'حفظ الآن' : 'Save Now'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Optional Crash-Recovery Draft Banner */}
      {recoveryTimestamp && onRestoreRecovery && onDismissRecovery && !disabled && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200 font-semibold">
            <RotateCcw className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
            <span>
              {isRtl
                ? `تم العثور على مسودة محلية غير محفوظة من الساعة ${formattedRecoveryTime}. هل ترغب باستعادتها؟`
                : `Found an unsaved local recovery draft from ${formattedRecoveryTime}. Restore it?`}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRestoreRecovery}
              className="px-3 py-1 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-bold transition-colors"
            >
              {isRtl ? 'استعادة المسودة' : 'Restore Draft'}
            </button>
            <button
              type="button"
              onClick={onDismissRecovery}
              className="p-1 rounded-lg text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors"
              aria-label={isRtl ? 'تجاهل المسودة' : 'Dismiss draft'}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
