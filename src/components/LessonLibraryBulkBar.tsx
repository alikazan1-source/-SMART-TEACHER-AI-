import React, { useState } from 'react';
import {
  CheckSquare,
  FileDown,
  FolderInput,
  Globe,
  Link2Off,
  Loader2,
  QrCode,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type { AppLanguage, LessonFolder, LessonProject } from '../types/lesson';

export interface LessonLibraryBulkBarProps {
  lang: AppLanguage;
  selectedProjects: LessonProject[];
  totalVisibleCount: number;
  folders: LessonFolder[];
  isDemoSession: boolean;
  allowPublicSharing: boolean;
  busyAction: string | null;
  statusMessage?: string | null;
  onSelectAllVisible: () => void;
  onClearSelection: () => void;
  onExitBulkMode: () => void;
  onMoveToFolder: (folderId: string) => Promise<void>;
  onBulkToggleShare: (enable: boolean) => Promise<void>;
  onOpenBulkQrBadges: () => void;
  onExportSelectedSummariesPdf: () => void;
  onBulkDelete: () => Promise<void>;
}

export const LessonLibraryBulkBar: React.FC<LessonLibraryBulkBarProps> = ({
  lang,
  selectedProjects,
  totalVisibleCount,
  folders,
  isDemoSession,
  allowPublicSharing,
  busyAction,
  statusMessage,
  onSelectAllVisible,
  onClearSelection,
  onExitBulkMode,
  onMoveToFolder,
  onBulkToggleShare,
  onOpenBulkQrBadges,
  onExportSelectedSummariesPdf,
  onBulkDelete,
}) => {
  const isRtl = lang === 'ar';
  const [targetFolderId, setTargetFolderId] = useState<string>('');
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);

  const count = selectedProjects.length;
  const allSelected = totalVisibleCount > 0 && count >= totalVisibleCount;
  const isBusy = Boolean(busyAction);
  const deletableCount = selectedProjects.filter((p) => !p.isDemoSample).length;
  const shareableCount = selectedProjects.filter((p) => !p.isDemoSample).length;
  const activeSharedCount = selectedProjects.filter((p) => p.isShared && p.shareToken).length;

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="px-4 sm:px-6 py-3 bg-[#0B1F3A] text-white border-b border-[#1E3A5F] space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {/* Left: Selection count + Select All / Clear */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isBusy || totalVisibleCount === 0}
            onClick={allSelected ? onClearSelection : onSelectAllVisible}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold transition-colors disabled:opacity-45"
          >
            {allSelected ? (
              <CheckSquare className="w-3.5 h-3.5 text-[#E5C67E]" />
            ) : (
              <Square className="w-3.5 h-3.5 text-slate-300" />
            )}
            <span>
              {allSelected
                ? isRtl
                  ? 'إلغاء تحديد الكل'
                  : 'Deselect All'
                : isRtl
                ? `تحديد الكل (${totalVisibleCount})`
                : `Select All (${totalVisibleCount})`}
            </span>
          </button>

          <span className="text-xs font-bold text-[#E5C67E] font-mono-num tabular-nums">
            {isRtl
              ? `تم تحديد ${count} من ${totalVisibleCount} درس`
              : `${count} of ${totalVisibleCount} selected`}
          </span>

          {count > 0 && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => {
                setConfirmDelete(false);
                onClearSelection();
              }}
              className="text-[11px] font-semibold text-slate-300 hover:text-white underline underline-offset-2 disabled:opacity-45"
            >
              {isRtl ? 'مسح التحديد' : 'Clear'}
            </button>
          )}
        </div>

        {/* Right: Close Bulk Mode */}
        <button
          type="button"
          disabled={isBusy}
          onClick={() => {
            setConfirmDelete(false);
            onExitBulkMode();
          }}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold text-slate-200 hover:bg-white/10 transition-colors disabled:opacity-45"
        >
          <X className="w-3.5 h-3.5" />
          <span>{isRtl ? 'إنهاء التحديد' : 'Done'}</span>
        </button>
      </div>

      {/* Action Controls Row */}
      <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-white/10">
        {/* Move to Folder */}
        <div className="inline-flex items-center gap-1.5 bg-white/5 border border-white/15 rounded-lg p-1">
          <select
            value={targetFolderId}
            disabled={isBusy || count === 0}
            onChange={(e) => setTargetFolderId(e.target.value)}
            aria-label={isRtl ? 'اختيار المجلد المستهدف' : 'Select target folder'}
            className="bg-transparent text-white text-xs font-semibold px-2 py-1 focus:outline-none max-w-[160px] disabled:opacity-45 [&>option]:text-[#0B1F3A]"
          >
            <option value="">{isRtl ? 'بدون مجلد (إزالة التصنيف)' : 'No Folder (Unfile)'}</option>
            {folders.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={isBusy || count === 0}
            onClick={() => void onMoveToFolder(targetFolderId)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#C6A253] hover:bg-[#b59142] text-[#0B1F3A] text-xs font-extrabold transition-colors disabled:opacity-45 whitespace-nowrap"
          >
            {busyAction === 'folder' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FolderInput className="w-3.5 h-3.5" />
            )}
            <span>{isRtl ? 'نقل للمجلد' : 'Move'}</span>
          </button>
        </div>

        {/* Activate / Disable Student Links */}
        {!isDemoSession && allowPublicSharing && (
          <>
            <button
              type="button"
              disabled={isBusy || shareableCount === 0}
              onClick={() => void onBulkToggleShare(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-bold transition-colors disabled:opacity-45 whitespace-nowrap"
              title={
                isRtl
                  ? 'تفعيل روابط المشاركة والـ QR للطلاب لجميع الدروس المحددة'
                  : 'Enable student QR/share links for all selected lessons'
              }
            >
              {busyAction === 'share-on' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Globe className="w-3.5 h-3.5" />
              )}
              <span>{isRtl ? 'تفعيل روابط الطلاب' : 'Enable Links'}</span>
            </button>

            {activeSharedCount > 0 && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void onBulkToggleShare(false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-slate-100 text-xs font-bold transition-colors disabled:opacity-45 whitespace-nowrap"
                title={
                  isRtl
                    ? 'إيقاف روابط المشاركة العامة للدروس المحددة'
                    : 'Disable public share links for selected lessons'
                }
              >
                {busyAction === 'share-off' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Link2Off className="w-3.5 h-3.5" />
                )}
                <span>{isRtl ? 'إيقاف الروابط' : 'Disable Links'}</span>
              </button>
            )}
          </>
        )}

        {/* Batch Generate & Print Student QR Code Badges */}
        <button
          type="button"
          disabled={isBusy || count === 0}
          onClick={onOpenBulkQrBadges}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#C6A253] hover:bg-[#b59142] text-[#0B1F3A] text-xs font-extrabold shadow-xs transition-all active:scale-[0.98] disabled:opacity-45 whitespace-nowrap cursor-pointer"
          title={
            isRtl
              ? 'توليد وطباعة بطاقات رموز QR للطلاب مباشرة للدروس المحددة'
              : 'Batch generate and print student QR code badges for selected lessons'
          }
        >
          <QrCode className="w-3.5 h-3.5 shrink-0" />
          <span>
            {isRtl
              ? `بطاقات QR للطلاب${count > 0 ? ` (${count})` : ''}`
              : `Student QR Badges${count > 0 ? ` (${count})` : ''}`}
          </span>
        </button>

        {/* Export Selected Summaries PDF */}
        <button
          type="button"
          disabled={isBusy || count === 0}
          onClick={onExportSelectedSummariesPdf}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-bold transition-colors disabled:opacity-45 whitespace-nowrap"
        >
          <FileDown className="w-3.5 h-3.5 text-emerald-300" />
          <span>{isRtl ? 'ملخصات PDF للمحدد' : 'Export PDF'}</span>
        </button>

        {/* Bulk Delete (2-step inline confirmation — never window.confirm) */}
        {!isDemoSession && deletableCount > 0 && (
          <div className="ms-auto flex items-center gap-1.5">
            {confirmDelete ? (
              <>
                <span className="text-[11px] font-bold text-rose-200">
                  {isRtl
                    ? `حذف ${deletableCount} دروس نهائيًا؟`
                    : `Delete ${deletableCount} lessons?`}
                </span>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    setConfirmDelete(false);
                    void onBulkDelete();
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold transition-colors disabled:opacity-45"
                >
                  {busyAction === 'delete' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                  <span>{isRtl ? 'تأكيد الحذف' : 'Confirm'}</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setConfirmDelete(false)}
                  className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-bold text-slate-200"
                >
                  {isRtl ? 'إلغاء' : 'Cancel'}
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-600 border border-rose-400/30 text-rose-100 hover:text-white text-xs font-bold transition-colors disabled:opacity-45 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isRtl ? `حذف (${deletableCount})` : `Delete (${deletableCount})`}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Live status feedback line */}
      {statusMessage && (
        <div className="text-[11px] font-semibold text-[#E5C67E] flex items-center gap-1.5">
          <span>{statusMessage}</span>
        </div>
      )}
    </div>
  );
};
