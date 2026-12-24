import React, { useMemo } from 'react';
import {
  CheckSquare,
  CopyPlus,
  LayoutGrid,
  QrCode,
  Share2,
  Square,
  Trash2,
} from 'lucide-react';
import type { AppLanguage, LessonFolder, LessonProject } from '../types/lesson';
import type { WorkspaceTab } from './ProjectWorkspace';
import { LessonExecutiveSummaryBlock } from './LessonExecutiveSummaryBlock';
import { formatTimestamp } from '../services/appRouteUtils';
import { evaluateScheduleProximity } from '../services/taskReminderService';
import { getFolderColorMeta } from '../services/folderService';

export interface LessonLibraryRowCardProps {
  project: LessonProject;
  lang: AppLanguage;
  minutesLabel: string;
  deleteLabel: string;
  targetTab: WorkspaceTab;
  assignedFolder?: LessonFolder;
  lessonFolders: LessonFolder[];
  bulkSelectMode: boolean;
  isSelected: boolean;
  isFocused: boolean;
  isGeneratingSummary: boolean;
  canGenerateAiSummary: boolean;
  showGrade: boolean;
  showDeleteAction: boolean;
  isConfirmingDelete: boolean;
  onPrefetch: (project: LessonProject) => void;
  onToggleSelect: (projectId: string) => void;
  onOpenProject: (project: LessonProject, tab: WorkspaceTab) => void;
  onGenerateAiSummary: (project: LessonProject) => void;
  onOpenAudioBriefing: (project: LessonProject) => void;
  onAssignFolder: (project: LessonProject, folderId: string) => void;
  onOpenQr: (project: LessonProject) => void;
  onOpenShare: (project: LessonProject) => void;
  onOpenAdapt: (project: LessonProject) => void;
  onRequestDelete: (projectId: string | null) => void;
  onConfirmDelete: (project: LessonProject) => void;
}

export const LessonLibraryRowCard: React.FC<LessonLibraryRowCardProps> = React.memo(
  ({
    project,
    lang,
    minutesLabel,
    deleteLabel,
    targetTab,
    assignedFolder,
    lessonFolders,
    bulkSelectMode,
    isSelected,
    isFocused,
    isGeneratingSummary,
    canGenerateAiSummary,
    showGrade,
    showDeleteAction,
    isConfirmingDelete,
    onPrefetch,
    onToggleSelect,
    onOpenProject,
    onGenerateAiSummary,
    onOpenAudioBriefing,
    onAssignFolder,
    onOpenQr,
    onOpenShare,
    onOpenAdapt,
    onRequestDelete,
    onConfirmDelete,
  }) => {
    const isRtl = lang === 'ar';

    const scheduleCue = useMemo(
      () =>
        project.scheduledSession?.date
          ? evaluateScheduleProximity(project.scheduledSession, lang)
          : null,
      [project.scheduledSession, lang]
    );

    const formattedUpdatedAt = useMemo(
      () => formatTimestamp(project.updatedAt, lang),
      [project.updatedAt, lang]
    );

    const assignedFolderSwatch = useMemo(
      () => (assignedFolder ? getFolderColorMeta(assignedFolder.color).swatchHex : null),
      [assignedFolder]
    );

    return (
      <div
        onMouseEnter={() => onPrefetch(project)}
        className={`lesson-library-card-row group rounded-xl border px-4 sm:px-5 ${
          showGrade ? 'py-4' : 'py-3.5'
        } flex flex-wrap items-center justify-between gap-3 sm:gap-4 ${
          isSelected
            ? 'border-[#C6A253] bg-amber-50/80 dark:bg-amber-950/25 ring-1 ring-[#C6A253]/40'
            : isFocused
            ? 'border-[#C6A253]/70 bg-[#FBF8F0] dark:bg-slate-800/80 ring-1 ring-[#C6A253]/25'
            : 'border-slate-200/85 dark:border-slate-800 bg-white dark:bg-slate-900/90 hover:border-[#C6A253]/80 dark:hover:border-[#D8BA75]/60'
        }`}
      >
        {bulkSelectMode && (
          <button
            type="button"
            onClick={() => onToggleSelect(project.id)}
            aria-label={isRtl ? `تحديد ${project.title}` : `Select ${project.title}`}
            className="p-1.5 rounded-md text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-700 shrink-0"
          >
            {isSelected ? (
              <CheckSquare className="w-5 h-5 text-[#0B1F3A] dark:text-[#E5C67E]" />
            ) : (
              <Square className="w-5 h-5 text-slate-400" />
            )}
          </button>
        )}

        <div
          onClick={() =>
            bulkSelectMode
              ? onToggleSelect(project.id)
              : onOpenProject(project, targetTab)
          }
          className="min-w-0 flex-1 cursor-pointer"
        >
          <p className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100 truncate hover:text-[var(--brand-accent-strong)] dark:hover:text-[var(--brand-accent)] transition-colors">
            {project.title}
          </p>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-1">
            <span>{project.subject}</span>
            {showGrade && project.grade && (
              <>
                <span>·</span>
                <span className="font-semibold text-[#0B1F3A] dark:text-slate-200">
                  {project.grade}
                </span>
              </>
            )}
            {project.semester && (
              <>
                <span>·</span>
                <span>{project.semester}</span>
              </>
            )}
            <span>·</span>
            <span className="font-mono-num">
              {project.durationMinutes} {minutesLabel}
            </span>
            <span>·</span>
            <span className="font-mono-num">{formattedUpdatedAt}</span>
            {assignedFolder && assignedFolderSwatch && (
              <>
                <span>·</span>
                <span className="inline-flex items-center gap-1 font-semibold text-[#0B1F3A] dark:text-slate-200">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: assignedFolderSwatch }}
                  />
                  <span>{assignedFolder.name}</span>
                </span>
              </>
            )}
            {scheduleCue && (
              <>
                <span>·</span>
                <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                  {scheduleCue.humanLabel}
                </span>
              </>
            )}
          </div>
          <LessonExecutiveSummaryBlock
            project={project}
            lang={lang}
            generating={isGeneratingSummary}
            canGenerateAi={canGenerateAiSummary}
            onGenerateAiSummary={onGenerateAiSummary}
            onOpenAudioBriefing={onOpenAudioBriefing}
          />
        </div>

        <div
          className={`flex flex-wrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto justify-between sm:justify-end ${
            showGrade ? 'pt-2.5' : 'pt-2'
          } sm:pt-0 border-t sm:border-t-0 border-slate-100 dark:border-slate-800/70 shrink-0`}
        >
          {lessonFolders.length > 0 && (
            <select
              value={assignedFolder ? assignedFolder.id : ''}
              onChange={(e) => onAssignFolder(project, e.target.value)}
              aria-label={isRtl ? 'نقل الدرس إلى مجلد' : 'Move lesson to folder'}
              className="max-w-[140px] min-h-[38px] sm:min-h-0 px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[var(--brand-accent-strong)]"
            >
              <option value="">{isRtl ? 'بدون مجلد' : 'No Folder'}</option>
              {lessonFolders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => onOpenQr(project)}
            className={`inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border text-xs font-bold transition-colors whitespace-nowrap ${
              project.isShared && project.shareToken
                ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/60'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-[var(--brand-accent-strong)]'
            }`}
            title={
              isRtl
                ? 'توليد وتصدير رمز QR السريع للطلاب'
                : 'Quick Student QR Code Export'
            }
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>QR</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenShare(project)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-bold transition-colors whitespace-nowrap ${
              project.isShared && project.shareToken
                ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/60'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-[var(--brand-accent-strong)]'
            }`}
            title={
              isRtl
                ? 'مشاركة الدرس عبر رابط عام للقراءة فقط'
                : 'Share public read-only link'
            }
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>{isRtl ? 'مشاركة' : 'Share'}</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenAdapt(project)}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-[var(--brand-accent-strong)]"
            title={
              isRtl ? 'استنساخ وتكييف الدرس لمستوى آخر' : 'Duplicate & Adapt Lesson'
            }
          >
            <CopyPlus className="w-3.5 h-3.5 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
          </button>
          <button
            type="button"
            onPointerDown={() => onPrefetch(project)}
            onFocus={() => onPrefetch(project)}
            onClick={(e) => {
              e.stopPropagation();
              onOpenProject(project, targetTab);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--brand-primary)] text-white text-xs font-bold hover:bg-[var(--brand-primary-hover)] active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer"
          >
            <LayoutGrid className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
            <span>{isRtl ? 'فتح في مساحة العمل' : 'Open in Workspace'}</span>
          </button>
          {showDeleteAction &&
            (isConfirmingDelete ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onConfirmDelete(project)}
                  className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold hover:bg-red-700"
                >
                  {isRtl ? 'تأكيد الحذف' : 'Confirm'}
                </button>
                <button
                  type="button"
                  onClick={() => onRequestDelete(null)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {isRtl ? 'إلغاء' : 'Cancel'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onRequestDelete(project.id)}
                className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                title={deleteLabel}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            ))}
        </div>
      </div>
    );
  }
);

LessonLibraryRowCard.displayName = 'LessonLibraryRowCard';
