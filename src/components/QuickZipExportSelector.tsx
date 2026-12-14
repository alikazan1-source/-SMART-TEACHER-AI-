import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FolderArchive,
  Loader2,
  SlidersHorizontal,
  WifiOff,
} from 'lucide-react';
import type { AppLanguage, LessonProject } from '../types/lesson';
import {
  exportLessonModulesAsZip,
  getAvailableZipModules,
  resolveReadyModulesForPreset,
  ZIP_EXPORT_PRESETS,
  type ExportZipPresetId,
  type ZipExportModuleId,
  type ZipExportProgress,
  type ZipExportResult,
} from '../services/lessonZipExporter';

interface QuickZipExportSelectorProps {
  project: LessonProject;
  lang: AppLanguage;
  teacherName?: string;
  schoolName?: string;
  isOnline?: boolean;
  /** 'toolbar' renders a compact workspace trigger button with popover; 'panel' renders an inline card for Results & Downloads. */
  variant?: 'toolbar' | 'panel';
  onExportComplete?: (result: ZipExportResult) => void;
  onExportError?: (error: unknown) => void;
}

export const QuickZipExportSelector: React.FC<QuickZipExportSelectorProps> = ({
  project,
  lang,
  teacherName = '',
  schoolName = '',
  isOnline = true,
  variant = 'toolbar',
  onExportComplete,
  onExportError,
}) => {
  const isRtl = lang === 'ar';
  const [open, setOpen] = useState(false);
  const [selectedPresetId, setSelectedPresetId] = useState<ExportZipPresetId>(
    isOnline ? 'complete_package' : 'offline_archive'
  );
  const [selectedModules, setSelectedModules] = useState<ZipExportModuleId[]>(() =>
    resolveReadyModulesForPreset(project, isOnline ? 'complete_package' : 'offline_archive')
  );
  const [showCustomize, setShowCustomize] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState<ZipExportProgress | null>(null);
  const [lastResult, setLastResult] = useState<ZipExportResult | null>(null);
  const [inlineError, setInlineError] = useState('');

  const availableModules = useMemo(() => getAvailableZipModules(project), [project]);
  const readyModules = useMemo(
    () => availableModules.filter((m) => m.ready),
    [availableModules]
  );

  // Keep selected modules synced when switching projects or preset
  useEffect(() => {
    setSelectedModules(resolveReadyModulesForPreset(project, selectedPresetId));
    setLastResult(null);
    setInlineError('');
  }, [project.id, selectedPresetId]);

  // Close popover on Escape
  useEffect(() => {
    if (!open || variant !== 'toolbar') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !exporting) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, variant, exporting]);

  const handleSelectPreset = (presetId: ExportZipPresetId) => {
    setSelectedPresetId(presetId);
    setSelectedModules(resolveReadyModulesForPreset(project, presetId));
    setInlineError('');
  };

  const toggleModule = (modId: ZipExportModuleId) => {
    setSelectedModules((prev) =>
      prev.includes(modId) ? prev.filter((id) => id !== modId) : [...prev, modId]
    );
  };

  const selectedReadyCount = useMemo(() => {
    const readySet = new Set(readyModules.map((m) => m.id));
    return selectedModules.filter((id) => readySet.has(id)).length;
  }, [readyModules, selectedModules]);

  const handleRunBatchZipExport = async () => {
    if (exporting || selectedReadyCount === 0) return;
    setExporting(true);
    setInlineError('');
    setLastResult(null);
    setProgress({
      completed: 0,
      total: selectedReadyCount,
      currentLabel: isRtl ? 'جارٍ تجميع ملفات الدرس...' : 'Preparing lesson files...',
      phase: 'collecting',
    });

    try {
      const result = await exportLessonModulesAsZip({
        project,
        lang,
        presetId: selectedPresetId,
        selectedModules,
        teacherName,
        schoolName,
        onProgress: (p) => setProgress(p),
      });
      setLastResult(result);
      onExportComplete?.(result);
      if (variant === 'toolbar') {
        window.setTimeout(() => setOpen(false), 1100);
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذر إنشاء أرشيف ZIP حاليًا.'
          : 'Failed to create ZIP archive.';
      setInlineError(message);
      onExportError?.(err);
    } finally {
      setExporting(false);
    }
  };

  const progressPct = progress
    ? progress.phase === 'done'
      ? 100
      : progress.phase === 'compressing'
      ? 92
      : Math.max(8, Math.round((progress.completed / Math.max(1, progress.total)) * 85))
    : 0;

  const selectorBody = (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="space-y-3.5">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2">
            <FolderArchive className="w-4 h-4 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)] shrink-0" />
            <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white truncate">
              {isRtl ? 'تصدير سريع كحزمة ZIP' : 'Quick Batch Export (.zip)'}
            </h3>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {isRtl
              ? `اختر نموذج التصدير لتنزيل ملفات الدرس مجمّعة في أرشيف واحد · ${readyModules.length} ملف جاهز`
              : `Choose an export preset to download bundled lesson modules · ${readyModules.length} ready`}
          </p>
        </div>
        {!isOnline && (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 dark:text-amber-400 shrink-0">
            <WifiOff className="w-3.5 h-3.5" />
            <span>{isRtl ? 'دون اتصال' : 'Offline'}</span>
          </span>
        )}
      </div>

      {/* Preset Options List */}
      <div
        role="radiogroup"
        aria-label={isRtl ? 'نماذج التصدير السريع' : 'Quick export presets'}
        className={
          variant === 'panel'
            ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5'
            : 'space-y-1.5 max-h-[260px] overflow-y-auto pe-0.5'
        }
      >
        {ZIP_EXPORT_PRESETS.map((preset) => {
          const isSelected = selectedPresetId === preset.id;
          const presetReadyCount = resolveReadyModulesForPreset(project, preset.id).length;
          return (
            <button
              key={preset.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              disabled={exporting}
              onClick={() => handleSelectPreset(preset.id)}
              className={`w-full text-start rounded-xl border p-3 transition-[border-color,background-color,transform] duration-150 cursor-pointer disabled:opacity-60 ${
                isSelected
                  ? 'border-[var(--brand-primary)] dark:border-[var(--brand-accent)] bg-[#F7F9FC] dark:bg-slate-800/90'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                        isSelected
                          ? 'border-[var(--brand-primary)] dark:border-[var(--brand-accent)] bg-[var(--brand-primary)] dark:bg-[var(--brand-accent)] text-white dark:text-slate-950'
                          : 'border-slate-300 dark:border-slate-600'
                      }`}
                    >
                      {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                    </span>
                    <span className="text-xs font-extrabold text-[#0B1F3A] dark:text-white truncate">
                      {isRtl ? preset.titleAr : preset.titleEn}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed ps-6">
                    {isRtl ? preset.descAr : preset.descEn}
                  </p>
                </div>
                <span className="text-[11px] font-mono-num tabular-nums font-bold text-slate-500 dark:text-slate-400 shrink-0">
                  {presetReadyCount} {isRtl ? 'ملف' : 'files'}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Collapsible Custom Module Checklist */}
      <div className="border-t border-slate-100 dark:border-slate-800 pt-2.5">
        <button
          type="button"
          onClick={() => setShowCustomize((v) => !v)}
          className="w-full flex items-center justify-between text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white transition-colors"
        >
          <span className="inline-flex items-center gap-1.5">
            <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
            <span>
              {isRtl
                ? `تخصيص الوحدات المضمّنة (${selectedReadyCount} محدد)`
                : `Customize Included Modules (${selectedReadyCount} selected)`}
            </span>
          </span>
          {showCustomize ? (
            <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          )}
        </button>

        {showCustomize && (
          <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pe-1">
            {availableModules.map((mod) => {
              const checked = mod.ready && selectedModules.includes(mod.id);
              const disabledBecauseOffline = !isOnline && mod.requiresServer;
              return (
                <label
                  key={mod.id}
                  className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-[11px] transition-colors ${
                    mod.ready
                      ? 'cursor-pointer border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      : 'opacity-50 cursor-not-allowed border-slate-100 dark:border-slate-800/60 bg-slate-50/50 dark:bg-slate-900/40'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!mod.ready || exporting}
                      onChange={() => toggleModule(mod.id)}
                      className="w-3.5 h-3.5 accent-[var(--brand-primary)] shrink-0"
                    />
                    <span className="font-semibold text-[#0B1F3A] dark:text-slate-200 truncate">
                      {isRtl ? mod.labelAr : mod.labelEn}
                    </span>
                  </span>
                  <span className="text-[10px] font-mono-num text-slate-500 dark:text-slate-400 shrink-0">
                    {!mod.ready
                      ? isRtl
                        ? 'غير مولّد'
                        : 'Not ready'
                      : disabledBecauseOffline
                      ? `${mod.format} · ${isRtl ? 'يتطلب اتصالًا' : 'Online'}`
                      : mod.format}
                  </span>
                </label>
              );
            })}
          </div>
        )}
      </div>

      {/* Live Progress Bar */}
      {exporting && progress && (
        <div className="space-y-1.5 pt-1" role="status" aria-live="polite">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-[#0B1F3A] dark:text-slate-200 truncate">
              {progress.currentLabel}
            </span>
            <span className="font-mono-num tabular-nums font-bold text-slate-500 dark:text-slate-400 shrink-0">
              {progress.completed}/{progress.total}
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-[var(--brand-primary)] dark:bg-[var(--brand-accent)] transition-[width] duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Result or Error Feedback */}
      {lastResult && !exporting && (
        <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 rounded-lg px-3 py-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span className="truncate">
            {isRtl
              ? `تم تنزيل الأرشيف (${lastResult.includedCount} ملفات · ${(lastResult.sizeBytes / 1024).toFixed(0)} KB)`
              : `Downloaded ZIP (${lastResult.includedCount} files · ${(lastResult.sizeBytes / 1024).toFixed(0)} KB)`}
          </span>
        </div>
      )}

      {inlineError && (
        <p className="text-xs font-semibold text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 rounded-lg px-3 py-2">
          {inlineError}
        </p>
      )}

      {/* Primary Action Bar */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num tabular-nums">
          {isRtl
            ? `يشمل فهرس HTML منظم + ${selectedReadyCount} ملف`
            : `Includes index HTML + ${selectedReadyCount} files`}
        </span>
        <button
          type="button"
          disabled={exporting || selectedReadyCount === 0}
          onClick={() => void handleRunBatchZipExport()}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white text-xs font-extrabold transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {exporting ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--brand-accent)]" />
          ) : (
            <Archive className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
          )}
          <span>
            {exporting
              ? isRtl
                ? 'جارٍ تجهيز ZIP...'
                : 'Building ZIP...'
              : isRtl
              ? `تنزيل حزمة ZIP (${selectedReadyCount})`
              : `Export ZIP (${selectedReadyCount})`}
          </span>
        </button>
      </div>
    </div>
  );

  if (variant === 'panel') {
    return (
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 transition-colors">
        {selectorBody}
      </section>
    );
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        disabled={readyModules.length === 0}
        title={
          isRtl
            ? 'اختر نموذج تصدير سريع لتنزيل جميع وحدات الدرس كأرشيف ZIP'
            : 'Choose an export preset to batch export lesson modules as a ZIP archive'
        }
        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border text-xs font-bold transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer ${
          open || exporting
            ? 'border-[var(--brand-primary)] dark:border-[var(--brand-accent)] bg-[var(--brand-primary)] text-white'
            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700'
        }`}
      >
        {exporting ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--brand-accent)]" />
        ) : (
          <FolderArchive
            className={`w-3.5 h-3.5 ${
              open
                ? 'text-[var(--brand-accent)]'
                : 'text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]'
            }`}
          />
        )}
        <span>
          {exporting
            ? isRtl
              ? 'جارٍ ضغط ZIP...'
              : 'Zipping...'
            : isRtl
            ? 'حزمة ZIP'
            : 'Export ZIP'}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 transition-transform duration-150 ${
            open ? 'rotate-180 text-white/80' : 'text-slate-400'
          }`}
        />
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-20"
            onClick={() => {
              if (!exporting) setOpen(false);
            }}
            aria-hidden="true"
          />
          <div className="absolute end-0 mt-2 w-[min(92vw,420px)] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-4 z-30">
            {selectorBody}
          </div>
        </>
      )}
    </div>
  );
};
