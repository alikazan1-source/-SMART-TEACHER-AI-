import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Link2,
  Loader2,
  MoreVertical,
} from 'lucide-react';
import type { AppLanguage, LessonProject } from '../types/lesson';
import {
  buildModuleCopyText,
  copyTextToClipboard,
  exportModuleSpecificDeliverable,
  getModuleExportActions,
  getModuleShareUrl,
  type ModuleExportFormat,
  type QuickActionModuleId,
} from '../services/moduleContentExtractor';

interface ModuleQuickActionsMenuProps {
  project: LessonProject;
  moduleId: QuickActionModuleId;
  lang: AppLanguage;
  ready?: boolean;
  isOnline?: boolean;
  teacherName?: string;
  schoolName?: string;
  /** Optional lazy hydrator for lightweight index-only dashboard cards. */
  onEnsureFullProject?: (project: LessonProject) => Promise<LessonProject>;
  onOpenModule?: () => void;
  onNotify?: (message: string) => void;
  /** Optional hook so parent card can elevate z-index while dropdown is open. */
  onOpenChange?: (isOpen: boolean) => void;
}

export const ModuleQuickActionsMenu: React.FC<ModuleQuickActionsMenuProps> = ({
  project,
  moduleId,
  lang,
  ready = true,
  isOnline = true,
  teacherName = '',
  schoolName = '',
  onEnsureFullProject,
  onOpenModule,
  onNotify,
  onOpenChange,
}) => {
  const isRtl = lang === 'ar';
  const [open, setOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedbackKey, setFeedbackKey] = useState<'copied' | 'link' | 'exported' | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const setMenuOpen = (next: boolean) => {
    setOpen(next);
    onOpenChange?.(next);
  };

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const resolveProject = async (): Promise<LessonProject> => {
    if (onEnsureFullProject && project.isLightweightIndex) {
      return await onEnsureFullProject(project);
    }
    return project;
  };

  const triggerTemporaryFeedback = (kind: 'copied' | 'link' | 'exported') => {
    setFeedbackKey(kind);
    window.setTimeout(() => {
      setFeedbackKey((prev) => (prev === kind ? null : prev));
    }, 1800);
  };

  const handleCopyContent = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (busyAction) return;
    setBusyAction('copy');
    try {
      const fullProject = await resolveProject();
      const text = buildModuleCopyText(fullProject, moduleId, lang);
      const ok = await copyTextToClipboard(text);
      if (ok) {
        triggerTemporaryFeedback('copied');
        onNotify?.(
          isRtl
            ? 'تم نسخ محتوى المكوّن إلى الحافظة بنجاح.'
            : 'Module content copied to clipboard.'
        );
        window.setTimeout(() => setMenuOpen(false), 650);
      }
    } catch {
      onNotify?.(
        isRtl ? 'تعذر نسخ محتوى هذا المكوّن حاليًا.' : 'Could not copy module content right now.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyShareLink = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const url = getModuleShareUrl(project, moduleId);
    if (!url || busyAction) return;
    setBusyAction('link');
    try {
      const ok = await copyTextToClipboard(url);
      if (ok) {
        triggerTemporaryFeedback('link');
        onNotify?.(
          isRtl
            ? 'تم نسخ رابط الطالب المباشر لهذا المكوّن.'
            : 'Direct student link for this module copied.'
        );
        window.setTimeout(() => setMenuOpen(false), 650);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleExport = async (e: React.MouseEvent, format: ModuleExportFormat) => {
    e.stopPropagation();
    if (busyAction) return;
    setBusyAction(`export:${format}`);
    try {
      const fullProject = await resolveProject();
      await exportModuleSpecificDeliverable({
        project: fullProject,
        moduleId,
        format,
        lang,
        teacherName,
        schoolName,
      });
      triggerTemporaryFeedback('exported');
      onNotify?.(
        isRtl
          ? `تم تصدير ملف المكوّن (${format.toUpperCase()}) بنجاح.`
          : `Exported module file (${format.toUpperCase()}) successfully.`
      );
      window.setTimeout(() => setMenuOpen(false), 650);
    } catch (err) {
      onNotify?.(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذر تصدير هذا المكوّن حاليًا.'
          : 'Unable to export this module right now.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const exportActions = getModuleExportActions(moduleId, project);
  const shareUrl = getModuleShareUrl(project, moduleId);

  return (
    <div
      ref={containerRef}
      className="relative shrink-0"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={isRtl ? 'إجراءات سريعة: نسخ أو تصدير' : 'Quick actions: export or copy'}
        title={isRtl ? 'نسخ أو تصدير محتوى هذا المكوّن' : 'Copy or export this module content'}
        onClick={(e) => {
          e.stopPropagation();
          setMenuOpen(!open);
        }}
        className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
          open
            ? 'bg-[#0B1F3A] dark:bg-[var(--brand-accent)] text-white dark:text-[#0B1F3A] border-[#0B1F3A] dark:border-[var(--brand-accent)]'
            : feedbackKey
            ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
            : 'bg-white/90 dark:bg-slate-800/90 text-slate-500 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:text-[#0B1F3A] dark:hover:text-white hover:border-slate-300 dark:hover:border-slate-600'
        }`}
      >
        {busyAction ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : feedbackKey ? (
          <Check className="w-3.5 h-3.5" />
        ) : (
          <MoreVertical className="w-3.5 h-3.5" />
        )}
      </button>

      {open && (
        <div
          role="menu"
          dir={isRtl ? 'rtl' : 'ltr'}
          className="absolute end-0 mt-1.5 w-64 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl py-1.5 z-50 text-xs"
        >
          <div className="px-3 py-1.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <span className="text-[11px] font-extrabold text-[#0B1F3A] dark:text-slate-200">
              {isRtl ? 'إجراءات سريعة للمكوّن' : 'Module Quick Actions'}
            </span>
            {feedbackKey && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                <Check className="w-3 h-3" />
                {feedbackKey === 'copied'
                  ? isRtl
                    ? 'تم النسخ'
                    : 'Copied'
                  : feedbackKey === 'link'
                  ? isRtl
                    ? 'تم نسخ الرابط'
                    : 'Link Copied'
                  : isRtl
                  ? 'تم التصدير'
                  : 'Exported'}
              </span>
            )}
          </div>

          {/* Primary Copy Specific Content Action */}
          <button
            type="button"
            role="menuitem"
            disabled={!ready || busyAction !== null}
            onClick={(e) => void handleCopyContent(e)}
            className="w-full px-3 py-2 flex items-center justify-between gap-2 text-start font-semibold text-[#0B1F3A] dark:text-slate-100 hover:bg-[#F7F9FC] dark:hover:bg-slate-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              {busyAction === 'copy' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#A58032] shrink-0" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#A58032] dark:text-[#D8BA75] shrink-0" />
              )}
              <span className="truncate">
                {isRtl ? 'نسخ محتوى هذا المكوّن' : 'Copy Module Content'}
              </span>
            </span>
            <span className="text-[10px] font-mono-num text-slate-400 shrink-0">
              {isRtl ? 'نص' : 'TXT'}
            </span>
          </button>

          {/* Direct Student Link Copy when Shared */}
          {shareUrl && (
            <button
              type="button"
              role="menuitem"
              disabled={busyAction !== null}
              onClick={(e) => void handleCopyShareLink(e)}
              className="w-full px-3 py-2 flex items-center justify-between gap-2 text-start font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/40 disabled:opacity-45 transition-colors"
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <Link2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="truncate">
                  {isRtl ? 'نسخ رابط الطالب المباشر' : 'Copy Direct Student Link'}
                </span>
              </span>
              <span className="text-[10px] font-mono-num text-emerald-600 dark:text-emerald-400 shrink-0">
                URL
              </span>
            </button>
          )}

          {/* Module-Specific Export Options */}
          {ready && exportActions.length > 0 && (
            <>
              <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
              <div className="px-3 py-1 text-[10px] font-bold text-slate-400 dark:text-slate-500">
                {isRtl ? 'تصدير مباشر' : 'Direct Export'}
              </div>
              {exportActions.map((act) => {
                const isRunning = busyAction === `export:${act.format}`;
                const disabledOffline = Boolean(act.requiresOnline && !isOnline);
                return (
                  <button
                    key={act.format}
                    type="button"
                    role="menuitem"
                    disabled={disabledOffline || busyAction !== null}
                    title={
                      disabledOffline
                        ? isRtl
                          ? 'يتطلب هذا التصدير اتصالًا بالإنترنت'
                          : 'This export requires an internet connection'
                        : undefined
                    }
                    onClick={(e) => void handleExport(e, act.format)}
                    className="w-full px-3 py-2 flex items-center justify-between gap-2 text-start font-semibold text-[#0B1F3A] dark:text-slate-100 hover:bg-[#F7F9FC] dark:hover:bg-slate-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      {isRunning ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0B1F3A] dark:text-[#D8BA75] shrink-0" />
                      ) : (
                        <Download className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                      )}
                      <span className="truncate">{isRtl ? act.labelAr : act.labelEn}</span>
                    </span>
                    <span className="text-[10px] font-mono-num font-bold text-slate-500 dark:text-slate-400 shrink-0">
                      {act.badge}
                    </span>
                  </button>
                );
              })}
            </>
          )}

          {!ready && (
            <p className="px-3 py-2 text-[11px] text-amber-700 dark:text-amber-400">
              {isRtl
                ? 'افتح المكوّن أو ولّده أولًا لتفعيل النسخ والتصدير.'
                : 'Open or generate this module first to copy or export.'}
            </p>
          )}

          {onOpenModule && (
            <>
              <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
              <button
                type="button"
                role="menuitem"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpen(false);
                  onOpenModule();
                }}
                className="w-full px-3 py-2 flex items-center gap-2 text-start font-bold text-[#0B1F3A] dark:text-slate-200 hover:bg-[#F7F9FC] dark:hover:bg-slate-800 transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5 text-[#A58032] dark:text-[#D8BA75] shrink-0" />
                <span>{isRtl ? 'فتح المكوّن للتعديل' : 'Open Module to Edit'}</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};
