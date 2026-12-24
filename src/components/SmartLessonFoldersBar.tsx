import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardList,
  Folder,
  FolderOpen,
  FolderPlus,
  Loader2,
  Pencil,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { AppLanguage, LessonFolder, LessonFolderColor, LessonProject } from '../types/lesson';
import {
  FOLDER_COLOR_OPTIONS,
  getFolderColorMeta,
  SMART_FOLDER_PRESETS,
} from '../services/folderService';
import { computeLessonCompletenessTasks } from '../services/taskReminderService';

export const SMART_FOLDER_ALL = 'all';
export const SMART_FOLDER_UNFILED = '__unfiled__';
export const SMART_FOLDER_INCOMPLETE = '__smart_incomplete__';
export const SMART_FOLDER_UPCOMING = '__smart_upcoming__';

interface SmartLessonFoldersBarProps {
  lang: AppLanguage;
  folders: LessonFolder[];
  projects: LessonProject[];
  selectedFolderId: string;
  onSelectFolder: (folderId: string) => void;
  onCreateFolder: (input: {
    name: string;
    color: LessonFolderColor;
    description?: string;
  }) => Promise<void>;
  onUpdateFolder: (
    folderId: string,
    patch: { name: string; color: LessonFolderColor; description?: string }
  ) => Promise<void>;
  onDeleteFolder: (folderId: string) => Promise<void>;
  onSmartAutoClassify: () => Promise<void>;
  busy?: boolean;
  notice?: string;
  onDismissNotice?: () => void;
}

export const SmartLessonFoldersBar: React.FC<SmartLessonFoldersBarProps> = React.memo(({
  lang,
  folders,
  projects,
  selectedFolderId,
  onSelectFolder,
  onCreateFolder,
  onUpdateFolder,
  onDeleteFolder,
  onSmartAutoClassify,
  busy = false,
  notice = '',
  onDismissNotice,
}) => {
  const isRtl = lang === 'ar';

  const [formMode, setFormMode] = useState<'closed' | 'create' | 'edit'>('closed');
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [nameInput, setNameInput] = useState('');
  const [descInput, setDescInput] = useState('');
  const [colorInput, setColorInput] = useState<LessonFolderColor>('navy');
  const [formError, setFormError] = useState('');
  const [confirmDeleteFolderId, setConfirmDeleteFolderId] = useState<string | null>(null);

  const validFolderIds = useMemo(() => new Set(folders.map((f) => f.id)), [folders]);

  const counts = useMemo(() => {
    const byFolder: Record<string, number> = {};
    let unfiled = 0;
    let incomplete = 0;
    let upcoming = 0;

    projects.forEach((p) => {
      if (p.folderId && validFolderIds.has(p.folderId)) {
        byFolder[p.folderId] = (byFolder[p.folderId] || 0) + 1;
      } else {
        unfiled += 1;
      }

      if (computeLessonCompletenessTasks(p, lang).completionPercent < 100) {
        incomplete += 1;
      }
      if (p.scheduledSession?.date) {
        upcoming += 1;
      }
    });

    return {
      all: projects.length,
      unfiled,
      incomplete,
      upcoming,
      byFolder,
    };
  }, [projects, validFolderIds, lang]);

  const activeCustomFolder = useMemo(
    () => folders.find((f) => f.id === selectedFolderId) || null,
    [folders, selectedFolderId]
  );

  const openCreateForm = () => {
    setFormMode((prev) => (prev === 'create' ? 'closed' : 'create'));
    setEditingFolderId(null);
    setNameInput('');
    setDescInput('');
    setColorInput('navy');
    setFormError('');
  };

  const openEditForm = (folder: LessonFolder) => {
    setFormMode('edit');
    setEditingFolderId(folder.id);
    setNameInput(folder.name);
    setDescInput(folder.description || '');
    setColorInput(folder.color || 'navy');
    setFormError('');
    setConfirmDeleteFolderId(null);
  };

  const closeForm = () => {
    setFormMode('closed');
    setEditingFolderId(null);
    setFormError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed) {
      setFormError(isRtl ? 'يرجى إدخال اسم المجلد أولاً.' : 'Please enter a folder name.');
      return;
    }
    setFormError('');
    if (formMode === 'edit' && editingFolderId) {
      await onUpdateFolder(editingFolderId, {
        name: trimmed,
        color: colorInput,
        description: descInput.trim(),
      });
    } else {
      await onCreateFolder({
        name: trimmed,
        color: colorInput,
        description: descInput.trim(),
      });
    }
    closeForm();
  };

  const handleQuickPreset = async (preset: (typeof SMART_FOLDER_PRESETS)[number]) => {
    const label = isRtl ? preset.nameAr : preset.nameEn;
    const exists = folders.find(
      (f) => f.name.trim().toLowerCase() === label.trim().toLowerCase()
    );
    if (exists) {
      onSelectFolder(exists.id);
      closeForm();
      return;
    }
    await onCreateFolder({
      name: label,
      color: preset.color,
      description: isRtl ? preset.descAr : preset.descEn,
    });
    closeForm();
  };

  return (
    <div className="px-6 py-4 bg-[#FAFBFD] dark:bg-slate-950/50 border-b border-slate-200 dark:border-slate-800 space-y-3">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[var(--brand-accent-soft)] border border-[var(--brand-accent)]/30 flex items-center justify-center shrink-0">
            <FolderOpen className="w-4 h-4 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
              {isRtl ? 'التصنيف الذكي والمجلدات المخصصة' : 'Smart Lesson Folders & Auto-Filing'}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {isRtl
                ? 'أنشئ مجلدات مثل «دروس الشهر الأول» أو «دروس للمراجعة» وصنّف دروسك بضغطة واحدة.'
                : 'Organize lessons into custom folders or run one-click smart classification.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={busy || projects.length === 0}
            onClick={() => void onSmartAutoClassify()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[var(--brand-accent-strong)] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            title={
              isRtl
                ? 'فرز الدروس غير المصنّفة تلقائيًا بين دروس المراجعة ودروس الشهر الأول'
                : 'Auto-classify unfiled lessons by completion status'
            }
          >
            {busy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--brand-accent-strong)]" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
            )}
            <span>{isRtl ? 'تصنيف ذكي تلقائي' : 'Smart Auto-Classify'}</span>
          </button>

          <button
            type="button"
            onClick={openCreateForm}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
              formMode === 'create'
                ? 'bg-slate-200 dark:bg-slate-800 text-[#0B1F3A] dark:text-white'
                : 'bg-[var(--brand-primary)] text-white hover:bg-[var(--brand-primary-hover)]'
            }`}
          >
            <FolderPlus className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
            <span>{isRtl ? 'مجلد جديد' : 'New Folder'}</span>
          </button>
        </div>
      </div>

      {/* Feedback Notice */}
      {notice && (
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span className="truncate font-semibold">{notice}</span>
          </div>
          {onDismissNotice && (
            <button
              type="button"
              onClick={onDismissNotice}
              className="p-0.5 text-emerald-700 dark:text-emerald-300 hover:opacity-75 shrink-0"
              aria-label={isRtl ? 'إغلاق الإشعار' : 'Dismiss'}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Interactive Folder & Smart Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => onSelectFolder(SMART_FOLDER_ALL)}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
            selectedFolderId === SMART_FOLDER_ALL
              ? 'bg-[var(--brand-primary)] text-white'
              : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[var(--brand-accent-strong)]'
          }`}
        >
          <Folder className={`w-3.5 h-3.5 ${selectedFolderId === SMART_FOLDER_ALL ? 'text-[var(--brand-accent)]' : 'text-slate-400'}`} />
          <span>{isRtl ? 'كل الدروس' : 'All Lessons'}</span>
          <span className="font-mono-num text-[11px] opacity-80">({counts.all})</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectFolder(SMART_FOLDER_INCOMPLETE)}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
            selectedFolderId === SMART_FOLDER_INCOMPLETE
              ? 'bg-amber-600 text-white'
              : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-amber-500'
          }`}
        >
          <ClipboardList className={`w-3.5 h-3.5 ${selectedFolderId === SMART_FOLDER_INCOMPLETE ? 'text-white' : 'text-amber-600 dark:text-amber-400'}`} />
          <span>{isRtl ? 'يحتاج استكمال' : 'Needs Completion'}</span>
          <span className="font-mono-num text-[11px] opacity-80">({counts.incomplete})</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectFolder(SMART_FOLDER_UPCOMING)}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
            selectedFolderId === SMART_FOLDER_UPCOMING
              ? 'bg-indigo-700 text-white'
              : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-500'
          }`}
        >
          <CalendarClock className={`w-3.5 h-3.5 ${selectedFolderId === SMART_FOLDER_UPCOMING ? 'text-white' : 'text-indigo-600 dark:text-indigo-400'}`} />
          <span>{isRtl ? 'الحصص المجدولة' : 'Scheduled Classes'}</span>
          <span className="font-mono-num text-[11px] opacity-80">({counts.upcoming})</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectFolder(SMART_FOLDER_UNFILED)}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
            selectedFolderId === SMART_FOLDER_UNFILED
              ? 'bg-slate-700 text-white'
              : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-400'
          }`}
        >
          <span>{isRtl ? 'غير مصنّف' : 'Unfiled'}</span>
          <span className="font-mono-num text-[11px] opacity-80">({counts.unfiled})</span>
        </button>

        {folders.length > 0 && (
          <span className="h-5 w-px bg-slate-200 dark:bg-slate-700 mx-1 hidden sm:inline-block" aria-hidden="true" />
        )}

        {folders.map((folder) => {
          const isSelected = selectedFolderId === folder.id;
          const colorMeta = getFolderColorMeta(folder.color);
          const count = counts.byFolder[folder.id] || 0;
          return (
            <button
              key={folder.id}
              type="button"
              onClick={() => {
                onSelectFolder(folder.id);
                setConfirmDeleteFolderId(null);
              }}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                isSelected
                  ? 'bg-[var(--brand-primary)] text-white'
                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[#0B1F3A] dark:text-slate-100 hover:border-[var(--brand-accent-strong)]'
              }`}
            >
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/60"
                style={{ backgroundColor: colorMeta.swatchHex }}
              />
              <span className="max-w-[160px] truncate">{folder.name}</span>
              <span className="font-mono-num text-[11px] opacity-80">({count})</span>
            </button>
          );
        })}
      </div>

      {/* Active Custom Folder Actions Strip */}
      {activeCustomFolder && formMode === 'closed' && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-800 text-xs">
          <div className="flex items-center gap-2 min-w-0 text-slate-600 dark:text-slate-300">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: getFolderColorMeta(activeCustomFolder.color).swatchHex }}
            />
            <span className="font-bold text-[#0B1F3A] dark:text-white">{activeCustomFolder.name}</span>
            {activeCustomFolder.description && (
              <>
                <span className="text-slate-300 dark:text-slate-700">·</span>
                <span className="truncate">{activeCustomFolder.description}</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openEditForm(activeCustomFolder)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-[var(--brand-accent-strong)] whitespace-nowrap"
            >
              <Pencil className="w-3 h-3" />
              <span>{isRtl ? 'تعديل المجلد' : 'Edit Folder'}</span>
            </button>

            {confirmDeleteFolderId === activeCustomFolder.id ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    await onDeleteFolder(activeCustomFolder.id);
                    setConfirmDeleteFolderId(null);
                  }}
                  className="px-2.5 py-1 rounded-md bg-red-600 text-white text-[11px] font-bold hover:bg-red-700 whitespace-nowrap"
                >
                  {isRtl ? 'تأكيد الحذف' : 'Confirm Delete'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteFolderId(null)}
                  className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap"
                >
                  {isRtl ? 'إلغاء' : 'Cancel'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteFolderId(activeCustomFolder.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap"
              >
                <Trash2 className="w-3 h-3" />
                <span>{isRtl ? 'حذف' : 'Delete'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Inline Create / Edit Folder Form */}
      {formMode !== 'closed' && (
        <form
          onSubmit={handleSubmit}
          className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-extrabold text-[#0B1F3A] dark:text-white">
              {formMode === 'edit'
                ? isRtl
                  ? 'تعديل بيانات المجلد'
                  : 'Edit Custom Folder'
                : isRtl
                ? 'إنشاء مجلد مخصص لتنظيم الدروس'
                : 'Create Custom Lesson Folder'}
            </h4>
            <button
              type="button"
              onClick={closeForm}
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              aria-label={isRtl ? 'إغلاق' : 'Close'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 1-Click Quick Folder Presets (Create mode) */}
          {formMode === 'create' && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {isRtl ? 'مجلدات مقترحة جاهزة (إنشاء بضغطة واحدة):' : 'Quick folder presets (1-click):'}
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                {SMART_FOLDER_PRESETS.map((preset) => {
                  const presetName = isRtl ? preset.nameAr : preset.nameEn;
                  const alreadyExists = folders.some(
                    (f) => f.name.trim().toLowerCase() === presetName.trim().toLowerCase()
                  );
                  const cMeta = getFolderColorMeta(preset.color);
                  return (
                    <button
                      key={preset.nameEn}
                      type="button"
                      disabled={busy}
                      onClick={() => void handleQuickPreset(preset)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors whitespace-nowrap ${
                        alreadyExists
                          ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                          : 'border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-800 text-[#0B1F3A] dark:text-slate-100 hover:border-[var(--brand-accent-strong)]'
                      }`}
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: cMeta.swatchHex }}
                      />
                      <span>{presetName}</span>
                      {alreadyExists && <Check className="w-3 h-3" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                {isRtl ? 'اسم المجلد' : 'Folder Name'}
              </label>
              <input
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                maxLength={80}
                placeholder={isRtl ? 'مثال: دروس الشهر الأول، دروس للمراجعة...' : 'e.g., Month 1 Lessons, Exam Review...'}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-[#0B1F3A] dark:text-white focus:outline-none focus:border-[var(--brand-primary)]"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                {isRtl ? 'وصف مختصر (اختياري)' : 'Short Description (optional)'}
              </label>
              <input
                type="text"
                value={descInput}
                onChange={(e) => setDescInput(e.target.value)}
                maxLength={200}
                placeholder={isRtl ? 'مثال: دروس الوحدة الأولى للفصل الدراسي الأول' : 'e.g., Unit 1 foundation lessons'}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-[#0B1F3A] dark:text-white focus:outline-none focus:border-[var(--brand-primary)]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                {isRtl ? 'لون المجلد:' : 'Color:'}
              </span>
              {FOLDER_COLOR_OPTIONS.map((opt) => {
                const active = colorInput === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setColorInput(opt.id)}
                    title={isRtl ? opt.labelAr : opt.labelEn}
                    className={`w-6 h-6 rounded-full flex items-center justify-center transition-transform ${
                      active ? 'ring-2 ring-offset-2 ring-[var(--brand-primary)] dark:ring-offset-slate-900 scale-110' : 'opacity-80 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: opt.swatchHex }}
                  >
                    {active && <Check className="w-3.5 h-3.5 text-white" />}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={closeForm}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                {isRtl ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[var(--brand-primary)] text-white text-xs font-bold hover:bg-[var(--brand-primary-hover)] disabled:opacity-50 whitespace-nowrap"
              >
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {formMode === 'edit'
                    ? isRtl
                      ? 'حفظ التعديلات'
                      : 'Save Changes'
                    : isRtl
                    ? 'إنشاء المجلد'
                    : 'Create Folder'}
                </span>
              </button>
            </div>
          </div>

          {formError && (
            <p className="text-xs font-semibold text-red-600 dark:text-red-400">{formError}</p>
          )}
        </form>
      )}
    </div>
  );
});

SmartLessonFoldersBar.displayName = 'SmartLessonFoldersBar';
