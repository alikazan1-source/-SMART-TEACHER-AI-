import React, { useEffect, useState } from 'react';
import { deleteUser, sendEmailVerification } from 'firebase/auth';
import {
  AlertTriangle,
  Archive,
  BookOpen,
  Check,
  CheckCircle2,
  Cloud,
  Download,
  HardDrive,
  History,
  ImagePlus,
  MailCheck,
  Minus,
  Moon,
  Palette,
  Pipette,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Shield,
  SlidersHorizontal,
  Stamp,
  Sun,
  Trash2,
  Type,
  Upload,
  X,
} from 'lucide-react';
import { auth } from '../services/firebase';
import { apiVerifyWorkspace } from '../services/apiClient';
import {
  AppearanceSettings,
  clampFontScale,
  clampReaderFontScale,
  COLOR_PRESETS,
  DEFAULT_APPEARANCE,
  DEFAULT_CUSTOM_COLORS,
  FONT_PRESETS,
  FONT_SCALE_MAX,
  FONT_SCALE_MIN,
  FONT_SCALE_STEP,
  FONT_SCALE_STEPS,
  FontStyleCategory,
  READER_FONT_SCALE_MAX,
  READER_FONT_SCALE_MIN,
  READER_FONT_SCALE_PRESETS,
  READER_FONT_SCALE_STEP,
  resolveActivePalette,
} from '../services/appearanceService';
import {
  clearOfflineTeacherCache,
  listOfflinePinnedLessons,
  OfflinePinnedLesson,
  unpinLessonForOffline,
} from '../services/offlineStore';
import {
  deleteAllTeacherData,
  forceCloudSyncProjects,
  updateTeacherProfile,
} from '../services/projectService';
import { TeacherBadgesSection } from './TeacherBadgesSection';
import { InviteColleagueSettingsCard } from './InviteColleagueSettingsCard';
import { SettingsChangelogPanel } from './SettingsChangelogPanel';
import { ensureAllOptionalFontsLoaded } from '../utils/fontLoader';
import {
  DEFAULT_PDF_WATERMARK_CONFIG,
  loadSavedPdfWatermarkConfig,
  resolvePdfWatermarkText,
  savePdfWatermarkConfig,
  type PdfWatermarkConfig,
  type PdfWatermarkSource,
  type PdfWatermarkStrength,
} from '../services/pdfWatermarkService';
import {
  exportTeacherLibraryBackup,
  parseLibraryBackupJson,
  restoreTeacherLibraryBackup,
  type ParsedBackupPreview,
} from '../services/libraryBackupService';
import type { AppLanguage, LessonProject, TeacherProfile } from '../types/lesson';

interface AccountSettingsViewProps {
  profile: TeacherProfile;
  projects?: LessonProject[];
  foldersCount?: number;
  projectsCount: number;
  lang: AppLanguage;
  isDemoMode: boolean;
  emailVerified: boolean;
  appearance: AppearanceSettings;
  onAppearanceChange: (next: AppearanceSettings) => void;
  onProfileUpdated: (profile: TeacherProfile) => void;
  onProjectsSynced?: (projects: LessonProject[]) => void;
  onEmailVerificationRefreshed?: (verified: boolean) => void;
  onProjectPartiallyReverted?: (restoredProject: LessonProject) => Promise<void> | void;
  onOpenProject?: (project: LessonProject) => void;
  onChangeLang: (lang: AppLanguage) => void;
  onAccountDeleted: () => void;
}

export const AccountSettingsView: React.FC<AccountSettingsViewProps> = ({
  profile,
  projects = [],
  foldersCount = 0,
  projectsCount,
  lang,
  isDemoMode,
  emailVerified,
  appearance,
  onAppearanceChange,
  onProfileUpdated,
  onProjectsSynced,
  onEmailVerificationRefreshed,
  onProjectPartiallyReverted,
  onOpenProject,
  onChangeLang,
  onAccountDeleted,
}) => {
  const isRtl = lang === 'ar';
  const [displayName, setDisplayName] = useState(profile.displayName || '');
  const [fileNumber, setFileNumber] = useState(profile.fileNumber || '');
  const [schoolName, setSchoolName] = useState(profile.schoolName || '');
  const [specialty, setSpecialty] = useState(profile.specialty || '');
  const [defaultDuration, setDefaultDuration] = useState(profile.defaultDuration || 45);
  const [schoolLogoDataUrl, setSchoolLogoDataUrl] = useState(profile.schoolLogoDataUrl || '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [confirmDelete, setConfirmDelete] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [syncingCloud, setSyncingCloud] = useState(false);
  const [workspaceChecked, setWorkspaceChecked] = useState<string>('');
  const [pinnedLessons, setPinnedLessons] = useState<OfflinePinnedLesson[]>([]);
  const [pdfWatermark, setPdfWatermark] = useState<PdfWatermarkConfig>(() =>
    loadSavedPdfWatermarkConfig()
  );

  const updatePdfWatermark = (patch: Partial<PdfWatermarkConfig>) => {
    setPdfWatermark((prev) => {
      const next = { ...prev, ...patch };
      savePdfWatermarkConfig(next);
      return next;
    });
  };

  const resolvedWatermarkPreview = resolvePdfWatermarkText(pdfWatermark, {
    schoolName: schoolName || profile.schoolName,
    teacherName: displayName || profile.displayName,
    lang,
  });

  useEffect(() => {
    setDisplayName(profile.displayName || '');
    setFileNumber(profile.fileNumber || '');
    setSchoolName(profile.schoolName || '');
    setSpecialty(profile.specialty || '');
    setDefaultDuration(profile.defaultDuration || 45);
    setSchoolLogoDataUrl(profile.schoolLogoDataUrl || '');
  }, [profile]);

  useEffect(() => {
    ensureAllOptionalFontsLoaded();
  }, []);

  useEffect(() => {
    listOfflinePinnedLessons(profile.uid || 'demo')
      .then(setPinnedLessons)
      .catch(() => setPinnedLessons([]));
  }, [profile.uid]);

  const [fontCategoryFilter, setFontCategoryFilter] = useState<'all' | FontStyleCategory>('all');

  // Full Library Backup & Restore state
  const [exportingBackup, setExportingBackup] = useState(false);
  const [restoringBackup, setRestoringBackup] = useState(false);
  const [backupPreview, setBackupPreview] = useState<ParsedBackupPreview | null>(null);
  const [restoreMode, setRestoreMode] = useState<'missing_only' | 'merge_update'>('missing_only');
  const [restorePrefs, setRestorePrefs] = useState(true);
  const [backupStatus, setBackupStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const handleExportLibraryBackup = async () => {
    setExportingBackup(true);
    setBackupStatus(null);
    try {
      const res = await exportTeacherLibraryBackup({
        profile,
        projects,
        appearance,
        isDemoMode,
        lang,
      });
      setBackupStatus({
        kind: 'ok',
        text: isRtl
          ? `تم تنزيل النسخة الاحتياطية (${res.projectsCount} درس، ${res.foldersCount} مجلد — ${res.sizeKb} KB).`
          : `Downloaded backup (${res.projectsCount} lessons, ${res.foldersCount} folders — ${res.sizeKb} KB).`,
      });
    } catch {
      setBackupStatus({
        kind: 'err',
        text: isRtl
          ? 'تعذّر إنشاء ملف النسخة الاحتياطية حالياً. يرجى المحاولة مرة أخرى.'
          : 'Could not generate backup archive right now. Please try again.',
      });
    } finally {
      setExportingBackup(false);
    }
  };

  const handleBackupFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBackupStatus(null);
    if (file.size > 25 * 1024 * 1024) {
      setBackupStatus({
        kind: 'err',
        text: isRtl
          ? 'حجم الملف كبير جداً (الحد الأقصى 25 ميجابايت).'
          : 'File is too large (25 MB maximum).',
      });
      return;
    }
    try {
      const text = await file.text();
      const parsed = parseLibraryBackupJson(text, isRtl);
      if (!parsed.ok) {
        setBackupPreview(null);
        setBackupStatus({ kind: 'err', text: parsed.error });
        return;
      }
      setBackupPreview(parsed.preview);
    } catch {
      setBackupPreview(null);
      setBackupStatus({
        kind: 'err',
        text: isRtl ? 'تعذّرت قراءة الملف المختار.' : 'Could not read the selected file.',
      });
    }
  };

  const handleConfirmRestoreBackup = async () => {
    if (!backupPreview) return;
    setRestoringBackup(true);
    setBackupStatus(null);
    try {
      const result = await restoreTeacherLibraryBackup({
        payload: backupPreview.payload,
        uid: profile.uid || 'demo',
        isDemoMode,
        emailVerified,
        existingProjects: projects,
        mode: restoreMode,
        includePreferences: restorePrefs,
        lang,
        onAppearanceRestored: (nextAppearance) => onAppearanceChange(nextAppearance),
      });
      onProjectsSynced?.(result.mergedProjects);
      setBackupPreview(null);
      setBackupStatus({
        kind: 'ok',
        text: isRtl
          ? `تمت الاستعادة بنجاح: أُضيف ${result.restoredProjects} درساً، حُدّث ${result.updatedProjects}، استُعيد ${result.restoredFolders} مجلداً${result.skippedProjects > 0 ? `، وتُمّ تخطّي ${result.skippedProjects} درساً موجوداً مسبقاً` : ''}.`
          : `Restore complete: added ${result.restoredProjects} lessons, updated ${result.updatedProjects}, restored ${result.restoredFolders} folders${result.skippedProjects > 0 ? `, skipped ${result.skippedProjects} existing` : ''}.`,
      });
    } catch {
      setBackupStatus({
        kind: 'err',
        text: isRtl
          ? 'حدث خطأ أثناء استعادة النسخة الاحتياطية. لم تتأثر دروسك الحالية.'
          : 'An error occurred while restoring the backup. Your existing lessons remain safe.',
      });
    } finally {
      setRestoringBackup(false);
    }
  };

  const stepFontScale = (delta: -1 | 1) => {
    const next = clampFontScale(appearance.fontScale + delta * FONT_SCALE_STEP);
    onAppearanceChange({ ...appearance, fontScale: next });
  };

  const readerFontScale = clampReaderFontScale(appearance.readerFontScale ?? 100);
  const readerFontPx = Math.round(15 * (readerFontScale / 100));
  const readerScalePercentProgress = Math.round(
    ((readerFontScale - READER_FONT_SCALE_MIN) / (READER_FONT_SCALE_MAX - READER_FONT_SCALE_MIN)) *
      100
  );

  const stepReaderFontScale = (delta: -1 | 1) => {
    const next = clampReaderFontScale(readerFontScale + delta * READER_FONT_SCALE_STEP);
    onAppearanceChange({ ...appearance, readerFontScale: next });
  };

  const activeFontSpec =
    FONT_PRESETS.find((f) => f.id === appearance.fontId) || FONT_PRESETS[0];
  const activePalette = resolveActivePalette(appearance);
  const customColors = appearance.customColors || DEFAULT_CUSTOM_COLORS;

  const updateCustomColor = (key: 'primary' | 'accent' | 'canvasLight', value: string) => {
    onAppearanceChange({
      ...appearance,
      colorPreset: 'custom',
      customColors: {
        ...customColors,
        [key]: value,
      },
    });
  };

  const visibleFonts =
    fontCategoryFilter === 'all'
      ? FONT_PRESETS
      : FONT_PRESETS.filter((f) => f.category === fontCategoryFilter);

  const handleCheckVerification = async () => {
    if (!auth.currentUser) return;
    try {
      await auth.currentUser.reload();
      const verified = Boolean(auth.currentUser.emailVerified);
      onEmailVerificationRefreshed?.(verified);
      setMessage(
        verified
          ? isRtl
            ? 'تم التحقق من تفعيل البريد الإلكتروني بنجاح! الحفظ السحابي مفعّل الآن.'
            : 'Email verified! Full cloud persistence is now active.'
          : isRtl
          ? 'لم يتم تأكيد البريد الإلكتروني بعد. يرجى فتح رابط التأكيد المرسل إلى بريدك.'
          : 'Email is not verified yet. Please click the link sent to your inbox.'
      );
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Unable to refresh status.');
    }
  };

  const handleForceCloudSync = async () => {
    if (isDemoMode) return;
    setSyncingCloud(true);
    setMessage('');
    try {
      const [freshProjects, verifiedInfo] = await Promise.all([
        forceCloudSyncProjects(profile.uid, Math.max(30, projects.length)),
        apiVerifyWorkspace().catch(() => null),
      ]);
      onProjectsSynced?.(freshProjects);
      if (verifiedInfo?.ok) {
        setWorkspaceChecked(verifiedInfo.storagePrefix);
      }
      setMessage(
        isRtl
          ? `تمت مزامنة ${freshProjects.length} مشروعًا بنجاح من السحابة وتحديث الذاكرة المحلية.`
          : `Synced ${freshProjects.length} projects from Firestore and updated offline cache.`
      );
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Cloud sync failed.');
    } finally {
      setSyncingCloud(false);
    }
  };

  const handleSchoolLogoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setMessage(isRtl ? 'يرجى اختيار ملف صورة صالح (PNG أو JPG أو WebP).' : 'Please select a valid image file.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = String(reader.result || '');
      if (!rawUrl || !rawUrl.startsWith('data:image/')) return;
      if (rawUrl.length > 138_000) {
        setMessage(
          isRtl
            ? 'للحفاظ على الشعار كما رفعته تمامًا دون تعديل، يرجى اختيار ملف صورة أصغر من 100 كيلوبايت.'
            : 'To preserve your logo unchanged without resizing, please choose an image under 100 KB.'
        );
        return;
      }
      setSchoolLogoDataUrl(rawUrl);
      setMessage(
        isRtl
          ? 'تم اعتماد شعار المدرسة كما رفعته تمامًا — اضغط "حفظ الإعدادات" لحفظه في ملفك الشخصي.'
          : 'School logo kept verbatim — click Save Settings to save it to your profile.'
      );
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) {
      setMessage(isRtl ? 'سجّل الدخول لحفظ إعدادات ملفك الشخصي.' : 'Sign in to save your profile.');
      return;
    }
    setSaving(true);
    setMessage('');
    try {
      await updateTeacherProfile(profile.uid, {
        displayName,
        fileNumber,
        schoolName,
        specialty,
        preferredLanguage: lang,
        defaultDuration,
        schoolLogoDataUrl,
      });
      onProfileUpdated({
        ...profile,
        displayName,
        fileNumber: fileNumber.trim() || undefined,
        schoolName,
        specialty,
        preferredLanguage: lang,
        defaultDuration,
        schoolLogoDataUrl,
      });
      setMessage(isRtl ? 'تم حفظ إعدادات الحساب والتفضيلات بنجاح.' : 'Account settings saved.');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Error saving profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleResendVerification = async () => {
    if (!auth.currentUser) return;
    try {
      await sendEmailVerification(auth.currentUser);
      setMessage(isRtl ? 'تم إرسال رسالة تأكيد البريد الإلكتروني.' : 'Verification email sent.');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Unable to send verification email.');
    }
  };

  const handleDeleteAccount = async () => {
    if (isDemoMode || !auth.currentUser) return;
    if (confirmDelete.trim().toUpperCase() !== 'DELETE') return;
    setDeleting(true);
    try {
      await deleteAllTeacherData(profile.uid);
      await deleteUser(auth.currentUser);
      onAccountDeleted();
    } catch (err) {
      setMessage(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'قد يتطلب حذف الحساب إعادة تسجيل الدخول حديثًا لأسباب أمنية.'
          : 'Deleting account may require a recent sign-in.'
      );
      setDeleting(false);
    }
  };

  const isDark = appearance.mode === 'dark';

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      <div className="border-b border-slate-200 dark:border-slate-800 pb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#0B1F3A] dark:text-slate-100">
            {isRtl ? 'إعدادات المنصة، المظهر، والملف الشخصي' : 'Platform Appearance, Profile & Settings'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {isRtl
              ? 'خصّص النمط الليلي، ألوان المنصة، نماذج الخطوط وحجمها، وراجع سجل التعديلات والمزامنة السحابية.'
              : 'Customize Dark Mode, platform colors, font styles & size, review lesson changelog, and manage cloud sync.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            document
              .getElementById('settings-changelog-section')
              ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[var(--brand-accent-strong)] whitespace-nowrap"
        >
          <History className="w-3.5 h-3.5 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
          <span>{isRtl ? 'سجل التعديلات (Changelog)' : 'Lesson Changelog'}</span>
        </button>
      </div>

      {!isDemoMode && !emailVerified && (
        <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <MailCheck className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-900 dark:text-amber-200">
              <p className="font-bold">{isRtl ? 'بريدك الإلكتروني بانتظار التأكيد' : 'Email Verification Pending'}</p>
              <p className="mt-0.5">
                {isRtl
                  ? 'قواعد أمان قاعدة البيانات تتطلب تأكيد البريد الإلكتروني لتفعيل الحفظ السحابي.'
                  : 'Firestore security rules require a verified email address for cloud writes.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCheckVerification()}
              className="px-3.5 py-2 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-200 text-xs font-semibold whitespace-nowrap"
            >
              {isRtl ? 'تحقق من التفعيل الآن' : 'Refresh Status'}
            </button>
            <button
              type="button"
              onClick={() => void handleResendVerification()}
              className="px-4 py-2 rounded-lg bg-[var(--brand-primary)] text-white text-xs font-semibold whitespace-nowrap"
            >
              {isRtl ? 'إرسال رابط التأكيد' : 'Send Verification Email'}
            </button>
          </div>
        </div>
      )}

      {message && (
        <div className="p-3.5 rounded-xl bg-[var(--brand-accent-soft)] border border-[#C6A253]/40 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)] shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {/* Teacher Gamification & Digital Badges Showcase */}
      <TeacherBadgesSection
        projects={projects}
        profile={profile}
        foldersCount={foldersCount}
        lang={lang}
      />

      {/* Invite a Colleague (Direct Email & Custom Referral Link + Ambassador Badge) */}
      <InviteColleagueSettingsCard profile={profile} lang={lang} />

      {/* Lesson Changelog & Partial Rollback */}
      <div id="settings-changelog-section" className="scroll-mt-6">
        <SettingsChangelogPanel
          projects={projects}
          lang={lang}
          onProjectPartiallyReverted={onProjectPartiallyReverted}
          onOpenProject={onOpenProject}
        />
      </div>

      {/* ================================================================= */}
      {/* Appearance Studio: Dark Mode + Platform Colors + Fonts + Font Size */}
      {/* ================================================================= */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-7 transition-colors">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[var(--brand-primary)] text-[var(--brand-accent)] flex items-center justify-center">
              <Palette className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#0B1F3A] dark:text-slate-100">
                {isRtl ? 'المظهر والألوان والخطوط' : 'Appearance, Colors & Typography'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isRtl
                  ? 'تُطبَّق التعديلات فورًا على كامل المنصة وتُحفظ تلقائيًا على هذا الجهاز.'
                  : 'Changes apply instantly across the platform and persist automatically.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onAppearanceChange(DEFAULT_APPEARANCE)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{isRtl ? 'استعادة الافتراضي' : 'Reset Defaults'}</span>
          </button>
        </div>

        {/* 1. Dark Mode Toggle Switch */}
        <div className="p-4 rounded-xl bg-[#F7F9FC] dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors ${
                isDark
                  ? 'bg-indigo-950 text-amber-300 border border-indigo-800'
                  : 'bg-amber-50 text-amber-600 border border-amber-200'
              }`}
            >
              {isDark ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
            </div>
            <div>
              <p className="text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100">
                {isRtl ? 'نمط العرض الليلي (Dark Mode)' : 'Night Display Mode (Dark Mode)'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isRtl
                  ? 'لوحة ألوان داكنة هادئة ومريحة للعين أثناء التحضير والعمل ليلاً.'
                  : 'Eye-comfortable dark palette designed for late-night lesson preparation.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={isDark}
            aria-label={isRtl ? 'تبديل النمط الليلي' : 'Toggle Dark Mode'}
            onClick={() =>
              onAppearanceChange({
                ...appearance,
                mode: isDark ? 'light' : 'dark',
              })
            }
            className={`relative inline-flex h-8 w-16 shrink-0 cursor-pointer items-center rounded-full border-2 transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent-strong)] ${
              isDark
                ? 'bg-[var(--brand-primary)] border-[var(--brand-accent)]/60'
                : 'bg-slate-200 border-slate-300'
            }`}
          >
            <span
              className={`pointer-events-none inline-flex h-6 w-6 items-center justify-center rounded-full bg-white shadow-sm transform transition-transform duration-200 ${
                isDark
                  ? isRtl
                    ? '-translate-x-8'
                    : 'translate-x-8'
                  : isRtl
                  ? '-translate-x-0.5'
                  : 'translate-x-0.5'
              }`}
            >
              {isDark ? (
                <Moon className="w-3.5 h-3.5 text-[#0B1F3A]" />
              ) : (
                <Sun className="w-3.5 h-3.5 text-amber-500" />
              )}
            </span>
          </button>
        </div>

        {/* 2. Full-Platform Visual Color Palette Selector + Custom Pickers */}
        <div className="space-y-4">
          <div>
            <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100">
              {isRtl ? 'لوحة ألوان المنصة بالكامل' : 'Full Platform Color Palette'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isRtl
                ? 'اختر لوحة ألوان جاهزة أو خصّص الألوان الرئيسية والثانوية وخلفية المنصة مرئيًا.'
                : 'Pick a curated full-platform palette or visually customize primary, accent, and canvas colors.'}
            </p>
          </div>

          {/* Visual Mini-UI Preview Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {COLOR_PRESETS.map((preset) => {
              const selected = appearance.colorPreset === preset.id;
              const previewCanvas = isDark ? preset.canvasDark : preset.canvasLight;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onAppearanceChange({ ...appearance, colorPreset: preset.id })}
                  className={`text-start rounded-xl border overflow-hidden transition-all ${
                    selected
                      ? 'border-[var(--brand-primary)] dark:border-[var(--brand-accent)] ring-2 ring-[var(--brand-accent)]/45 bg-white dark:bg-slate-900'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  {/* Miniature Visual Platform Wireframe */}
                  <div
                    className="h-20 p-2.5 flex gap-2 border-b border-slate-200/70 dark:border-slate-800"
                    style={{ backgroundColor: previewCanvas }}
                  >
                    {/* Mini Sidebar Rail */}
                    <div
                      className="w-11 rounded-lg p-1.5 flex flex-col justify-between shrink-0"
                      style={{ backgroundColor: preset.primary }}
                    >
                      <div className="space-y-1">
                        <span
                          className="block h-1.5 w-6 rounded-full"
                          style={{ backgroundColor: preset.accent }}
                        />
                        <span className="block h-1 w-7 rounded-full bg-white/30" />
                        <span className="block h-1 w-5 rounded-full bg-white/20" />
                      </div>
                      <span
                        className="block h-2 w-full rounded"
                        style={{ backgroundColor: preset.primarySoft }}
                      />
                    </div>
                    {/* Mini Content Area */}
                    <div className="flex-1 flex flex-col justify-between gap-1.5 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className="h-2 w-16 rounded-full"
                          style={{ backgroundColor: isDark ? '#CBD5E1' : preset.primary }}
                        />
                        <span
                          className="h-3.5 w-10 rounded-md"
                          style={{ backgroundColor: preset.primary }}
                        />
                      </div>
                      <div
                        className="flex-1 rounded-lg border p-1.5 flex items-center justify-between"
                        style={{
                          backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
                          borderColor: isDark ? '#1E293B' : '#E2E8F0',
                        }}
                      >
                        <div className="space-y-1">
                          <span
                            className="block h-1.5 w-14 rounded-full"
                            style={{ backgroundColor: preset.accentStrong }}
                          />
                          <span className="block h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-600" />
                        </div>
                        <span
                          className="w-4 h-4 rounded-md shrink-0"
                          style={{ backgroundColor: preset.accent }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Palette Label & Swatches */}
                  <div className="p-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100 truncate">
                        {isRtl ? preset.nameAr : preset.nameEn}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {isRtl ? preset.subtitleAr : preset.subtitleEn}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className="w-4 h-4 rounded-full border border-black/15"
                        style={{ backgroundColor: preset.primary }}
                      />
                      <span
                        className="w-4 h-4 rounded-full border border-black/15"
                        style={{ backgroundColor: preset.accent }}
                      />
                      {selected && (
                        <span className="w-5 h-5 rounded-full bg-[var(--brand-primary)] text-[var(--brand-accent)] flex items-center justify-center">
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Custom Platform Colors Visual Picker */}
          <div
            className={`p-4 rounded-xl border transition-colors space-y-3 ${
              appearance.colorPreset === 'custom'
                ? 'border-[var(--brand-primary)] dark:border-[var(--brand-accent)] bg-[var(--brand-accent-soft)]'
                : 'border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950/60'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Pipette className="w-4 h-4 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
                <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
                  {isRtl ? 'تخصيص لوحة ألوان المنصة يدويًا' : 'Custom Platform Color Picker'}
                </p>
              </div>
              {appearance.colorPreset === 'custom' && (
                <span className="text-[11px] font-bold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]">
                  {isRtl ? 'لوحة مخصّصة مفعّلة ✓' : 'Custom Palette Active ✓'}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 cursor-pointer">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100">
                    {isRtl ? 'اللون الرئيسي' : 'Primary Color'}
                  </p>
                  <p className="text-[11px] font-mono-num text-slate-500 uppercase">
                    {customColors.primary}
                  </p>
                </div>
                <input
                  type="color"
                  value={customColors.primary}
                  onChange={(e) => updateCustomColor('primary', e.target.value)}
                  aria-label={isRtl ? 'اختيار اللون الرئيسي للمنصة' : 'Pick primary color'}
                  className="w-9 h-9 rounded-lg border border-slate-300 dark:border-slate-600 cursor-pointer bg-transparent p-0.5 shrink-0"
                />
              </label>

              <label className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 cursor-pointer">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100">
                    {isRtl ? 'اللون المميّز (Accent)' : 'Accent Color'}
                  </p>
                  <p className="text-[11px] font-mono-num text-slate-500 uppercase">
                    {customColors.accent}
                  </p>
                </div>
                <input
                  type="color"
                  value={customColors.accent}
                  onChange={(e) => updateCustomColor('accent', e.target.value)}
                  aria-label={isRtl ? 'اختيار اللون المميز للمنصة' : 'Pick accent color'}
                  className="w-9 h-9 rounded-lg border border-slate-300 dark:border-slate-600 cursor-pointer bg-transparent p-0.5 shrink-0"
                />
              </label>

              <label className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 cursor-pointer">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100">
                    {isRtl ? 'خلفية الصفحات' : 'Canvas Background'}
                  </p>
                  <p className="text-[11px] font-mono-num text-slate-500 uppercase">
                    {customColors.canvasLight}
                  </p>
                </div>
                <input
                  type="color"
                  value={customColors.canvasLight}
                  onChange={(e) => updateCustomColor('canvasLight', e.target.value)}
                  aria-label={isRtl ? 'اختيار لون خلفية الصفحات' : 'Pick canvas tint'}
                  className="w-9 h-9 rounded-lg border border-slate-300 dark:border-slate-600 cursor-pointer bg-transparent p-0.5 shrink-0"
                />
              </label>
            </div>
          </div>
        </div>

        {/* 3. Arabic Script & Typography Selector (Academic, Kufi, Naskh + Modern) */}
        <div className="space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Type className="w-4 h-4 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
              <div>
                <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100">
                  {isRtl ? 'أنواع الخطوط (أكاديمي، كوفي، نسخ)' : 'Font Styles (Academic, Kufi, Naskh)'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isRtl
                    ? 'اختر نمط الخط المناسب لعرض الدروس والاختبارات والنصوص التربوية.'
                    : 'Choose the Arabic script style for lesson plans, interactive content, and exams.'}
                </p>
              </div>
            </div>

            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950 p-1 text-xs font-bold">
              {(
                [
                  { id: 'all', labelAr: 'الكل', labelEn: 'All' },
                  { id: 'academic', labelAr: 'أكاديمي', labelEn: 'Academic' },
                  { id: 'kufi', labelAr: 'كوفي', labelEn: 'Kufi' },
                  { id: 'naskh', labelAr: 'نسخ', labelEn: 'Naskh' },
                  { id: 'modern', labelAr: 'عصري', labelEn: 'Modern' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFontCategoryFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-lg transition-colors whitespace-nowrap ${
                    fontCategoryFilter === tab.id
                      ? 'bg-[var(--brand-primary)] text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
                  }`}
                >
                  {isRtl ? tab.labelAr : tab.labelEn}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {visibleFonts.map((font) => {
              const selected = appearance.fontId === font.id;
              return (
                <button
                  key={font.id}
                  type="button"
                  onClick={() => onAppearanceChange({ ...appearance, fontId: font.id })}
                  className={`text-start p-4 rounded-xl border transition-all flex flex-col justify-between gap-3 ${
                    selected
                      ? 'border-[var(--brand-primary)] dark:border-[var(--brand-accent)] bg-[var(--brand-accent-soft)] ring-2 ring-[var(--brand-accent)]/40'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-10 h-10 rounded-lg bg-[var(--brand-primary)] text-[var(--brand-accent)] flex items-center justify-center text-base font-extrabold shrink-0"
                        style={{ fontFamily: font.headingAr }}
                      >
                        أب
                      </span>
                      <div className="min-w-0">
                        <p className="text-[11px] font-extrabold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]">
                          {isRtl ? font.categoryLabelAr : font.categoryLabelEn}
                        </p>
                        <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100 truncate">
                          {isRtl ? font.nameAr : font.nameEn}
                        </p>
                      </div>
                    </div>
                    {selected && (
                      <span className="w-5 h-5 rounded-full bg-[var(--brand-primary)] text-[var(--brand-accent)] flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3" />
                      </span>
                    )}
                  </div>

                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    {isRtl ? font.tagAr : font.tagEn}
                  </p>

                  <p
                    className="text-sm font-bold text-[#0B1F3A] dark:text-slate-200 pt-2 border-t border-slate-100 dark:border-slate-800 leading-relaxed"
                    style={{ fontFamily: isRtl ? font.bodyAr : font.bodyEn }}
                  >
                    {isRtl ? font.specimenAr : font.specimenEn}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* 4. Interactive Lesson Reader Typography Scaling Slider + Live Lesson Reader Preview */}
        <div className="p-5 rounded-xl bg-[#F7F9FC] dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-5">
          {/* Primary Control: Lesson Reader Typography Scaling Slider */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-[var(--brand-primary)] text-[var(--brand-accent)] flex items-center justify-center shrink-0 mt-0.5">
                  <Type className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100">
                    {isRtl
                      ? 'شريط تكبير وتصغير خط قارئ الدروس'
                      : 'Lesson Reader Typography Scaling Slider'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    {isRtl
                      ? 'تحكّم تفاعلي فوري بحجم نصوص خطط الدروس والأهداف والأسئلة داخل القارئ دون التأثير على شريط التنقل أو الأزرار.'
                      : 'Effortlessly scale lesson plan, objective, and classroom reader typography while keeping navigation and toolbars crisp.'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {readerFontScale !== 100 && (
                  <button
                    type="button"
                    onClick={() => onAppearanceChange({ ...appearance, readerFontScale: 100 })}
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    {isRtl ? '100%' : 'Reset'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={readerFontScale <= READER_FONT_SCALE_MIN}
                  onClick={() => stepReaderFontScale(-1)}
                  aria-label={isRtl ? 'تصغير خط قارئ الدروس' : 'Decrease lesson reader font size'}
                  className="w-9 h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-slate-100 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <div className="min-w-[88px] px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-center">
                  <span className="block text-sm font-extrabold font-mono-num text-[#0B1F3A] dark:text-white leading-none">
                    {readerFontScale}%
                  </span>
                  <span className="block text-[10px] font-mono-num text-slate-500 dark:text-slate-400 mt-0.5 leading-none">
                    {readerFontPx}px
                  </span>
                </div>
                <button
                  type="button"
                  disabled={readerFontScale >= READER_FONT_SCALE_MAX}
                  onClick={() => stepReaderFontScale(1)}
                  aria-label={isRtl ? 'تكبير خط قارئ الدروس' : 'Increase lesson reader font size'}
                  className="w-9 h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-slate-100 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Interactive Range Slider with Visual Progress Track & Tick Stops */}
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center gap-3">
                <span className="text-xs font-extrabold text-slate-500 dark:text-slate-400 shrink-0 select-none">
                  {isRtl ? 'أ-' : 'A-'}
                </span>
                <div className="relative flex-1 flex items-center py-1">
                  <div className="pointer-events-none absolute inset-x-0 h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-150"
                      style={{
                        width: `${readerScalePercentProgress}%`,
                        backgroundColor: activePalette.primary,
                      }}
                    />
                  </div>
                  <input
                    id="lesson-reader-font-scale-slider"
                    type="range"
                    min={READER_FONT_SCALE_MIN}
                    max={READER_FONT_SCALE_MAX}
                    step={READER_FONT_SCALE_STEP}
                    value={readerFontScale}
                    onChange={(e) =>
                      onAppearanceChange({
                        ...appearance,
                        readerFontScale: clampReaderFontScale(Number(e.target.value)),
                      })
                    }
                    aria-label={
                      isRtl
                        ? 'شريط تكبير وتصغير خط قارئ الدروس'
                        : 'Lesson reader typography scaling slider'
                    }
                    aria-valuetext={`${readerFontScale}% (${readerFontPx}px)`}
                    className="relative z-10 w-full h-2 appearance-none bg-transparent cursor-pointer accent-[var(--brand-primary)] dark:accent-[var(--brand-accent)]"
                  />
                </div>
                <span className="text-lg font-extrabold text-[#0B1F3A] dark:text-slate-100 shrink-0 select-none">
                  {isRtl ? 'أ+' : 'A+'}
                </span>
              </div>

              {/* Clickable Tick Stops */}
              <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-500 dark:text-slate-400 px-5">
                {[80, 100, 115, 130, 150].map((tick) => {
                  const isActiveTick = readerFontScale === tick;
                  return (
                    <button
                      key={tick}
                      type="button"
                      onClick={() => onAppearanceChange({ ...appearance, readerFontScale: tick })}
                      className={`px-1.5 py-0.5 rounded transition-colors ${
                        isActiveTick
                          ? 'font-extrabold text-[#0B1F3A] dark:text-[var(--brand-accent)] bg-slate-100 dark:bg-slate-800'
                          : 'hover:text-[#0B1F3A] dark:hover:text-slate-200'
                      }`}
                    >
                      {tick}%
                    </button>
                  );
                })}
              </div>

              {/* Quick Reader Scale Presets */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1">
                {READER_FONT_SCALE_PRESETS.map((preset) => {
                  const active = readerFontScale === preset.value;
                  return (
                    <button
                      key={preset.value}
                      type="button"
                      onClick={() =>
                        onAppearanceChange({ ...appearance, readerFontScale: preset.value })
                      }
                      className={`py-2 px-2.5 rounded-lg border text-xs font-bold transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                          : 'bg-[#F7F9FC] dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-400'
                      }`}
                    >
                      {isRtl ? preset.labelAr : preset.labelEn}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Live Lesson Reader Typography Preview Surface */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
            <div
              className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-white"
              style={{ backgroundColor: activePalette.primary }}
            >
              <span
                className="text-xs font-extrabold"
                style={{ fontFamily: isRtl ? activeFontSpec.headingAr : activeFontSpec.bodyEn }}
              >
                {isRtl ? 'معاينة حيّة لقارئ خطة الدرس' : 'Live Lesson Reader Preview'}
              </span>
              <span
                className="text-[11px] font-mono-num font-bold"
                style={{ color: activePalette.accent }}
              >
                {isRtl ? activeFontSpec.categoryLabelAr : activeFontSpec.categoryLabelEn} ·{' '}
                {isRtl ? 'القارئ' : 'Reader'} {readerFontScale}% ({readerFontPx}px)
                {appearance.comfortableReading
                  ? isRtl
                    ? ' · قراءة مريحة'
                    : ' · Comfort'
                  : ''}
              </span>
            </div>
            <div
              className="lesson-reading-surface p-5 space-y-3 transition-all duration-150"
              style={{ fontFamily: isRtl ? activeFontSpec.bodyAr : activeFontSpec.bodyEn }}
            >
              <h4
                className="text-base font-extrabold text-[#0B1F3A] dark:text-white"
                style={{ fontFamily: isRtl ? activeFontSpec.headingAr : activeFontSpec.bodyEn }}
              >
                {isRtl
                  ? 'الهدف التربوي: استنتاج أثر الصدق والأمانة في بناء المجتمع'
                  : 'Lesson Objective: Applying Integrity in Daily Life'}
              </h4>
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                {isRtl
                  ? 'يعرض هذا النموذج المباشر كيفية ظهور نصوص خطط الدروس والشرح الصفي والأنشطة داخل قارئ الدرس فور تحريك الشريط، لتختار المقاس الأنسب للعرض على السبورة الذكية أو المراجعة من الهاتف.'
                  : 'This live preview updates immediately as you drag the slider, letting you dial in comfortable typography for lesson plans, classroom scripts, and on-screen teaching.'}
              </p>
              <ul className="list-disc ps-5 space-y-1 text-sm text-slate-600 dark:text-slate-300">
                <li>
                  {isRtl
                    ? 'التمهيد التفاعلي: طرح سؤال استكشافي يربط المفهوم بحياة الطالب اليومية.'
                    : 'Warm-up Hook: Connect the core concept to a relatable real-world scenario.'}
                </li>
                <li>
                  {isRtl
                    ? 'التقويم البنائي: تطبيق سريع للتحقق من استيعاب الأهداف قبل الانتقال للمرحلة التالية.'
                    : 'Formative Check: Quick guided question to verify understanding before moving on.'}
                </li>
              </ul>
            </div>
          </div>

          {/* Secondary Row: Global Interface Scale & Comfortable Reading Mode */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Global UI Font Scale */}
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <SlidersHorizontal className="w-4 h-4 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)] shrink-0" />
                  <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100 truncate">
                    {isRtl ? 'حجم واجهة المنصة بالكامل' : 'Global Interface Scale'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={appearance.fontScale <= FONT_SCALE_MIN}
                    onClick={() => stepFontScale(-1)}
                    aria-label={isRtl ? 'تصغير الواجهة' : 'Decrease interface size'}
                    className="w-7 h-7 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-slate-100 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="min-w-[46px] text-center text-xs font-extrabold font-mono-num text-[#0B1F3A] dark:text-white">
                    {appearance.fontScale}%
                  </span>
                  <button
                    type="button"
                    disabled={appearance.fontScale >= FONT_SCALE_MAX}
                    onClick={() => stepFontScale(1)}
                    aria-label={isRtl ? 'تكبير الواجهة' : 'Increase interface size'}
                    className="w-7 h-7 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-slate-100 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <input
                type="range"
                min={FONT_SCALE_MIN}
                max={FONT_SCALE_MAX}
                step={FONT_SCALE_STEP}
                value={appearance.fontScale}
                onChange={(e) =>
                  onAppearanceChange({
                    ...appearance,
                    fontScale: clampFontScale(Number(e.target.value)),
                  })
                }
                aria-label={isRtl ? 'حجم واجهة المنصة بالكامل' : 'Global interface font scale slider'}
                className="w-full h-2 rounded-lg cursor-pointer accent-[var(--brand-primary)] dark:accent-[var(--brand-accent)]"
              />
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-1.5">
                {FONT_SCALE_STEPS.map((step) => {
                  const active = appearance.fontScale === step.value;
                  return (
                    <button
                      key={step.value}
                      type="button"
                      onClick={() => onAppearanceChange({ ...appearance, fontScale: step.value })}
                      className={`min-h-[40px] sm:min-h-0 py-1.5 px-1.5 rounded-md border text-[11px] font-bold font-mono-num transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                          : 'bg-[#F7F9FC] dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-400'
                      }`}
                    >
                      {step.value}%
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Comfortable Reading Mode Toggle Switch */}
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-[var(--brand-accent-soft)] text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)] flex items-center justify-center shrink-0 mt-0.5">
                  <BookOpen className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100">
                    {isRtl ? 'وضع القراءة المريح' : 'Comfortable Reading Mode'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    {isRtl
                      ? 'يوسّع المسافات بين الأسطر داخل قارئ الدرس لمراجعة مريحة من الهاتف أثناء الحصة.'
                      : 'Expands line spacing across lesson readers for relaxed in-class mobile reading.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={Boolean(appearance.comfortableReading)}
                aria-label={isRtl ? 'تفعيل وضع القراءة المريح' : 'Toggle Comfortable Reading Mode'}
                onClick={() =>
                  onAppearanceChange({
                    ...appearance,
                    comfortableReading: !appearance.comfortableReading,
                  })
                }
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-accent)] ${
                  appearance.comfortableReading
                    ? 'bg-[var(--brand-primary)] border-[var(--brand-primary)]'
                    : 'bg-slate-200 dark:bg-slate-700 border-slate-300 dark:border-slate-600'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                    appearance.comfortableReading
                      ? isRtl
                        ? '-translate-x-6'
                        : 'translate-x-6'
                      : isRtl
                      ? '-translate-x-1'
                      : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Teacher Profile Form */}
      <form
        onSubmit={handleSave}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5 transition-colors"
      >
        <h2 className="text-base font-extrabold text-[#0B1F3A] dark:text-slate-100">
          {isRtl ? 'الملف الشخصي للمعلم' : 'Teacher Profile'}
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              {isRtl ? 'الاسم الكامل' : 'Display Name'}
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-[#0B1F3A] dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              {isRtl ? 'البريد الإلكتروني (Gmail)' : 'Email (Gmail)'}
            </label>
            <input
              type="email"
              disabled
              dir="ltr"
              value={profile.email}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 text-sm text-slate-500 dark:text-slate-400"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              {isRtl ? 'رقم ملف المعلم' : 'Teacher File Number'}
            </label>
            <input
              type="text"
              dir="ltr"
              value={fileNumber}
              onChange={(e) => setFileNumber(e.target.value)}
              placeholder="TCH-2026-001"
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num font-bold text-[#0B1F3A] dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              {isRtl ? 'المدرسة / المؤسسة التعليمية' : 'School / Institution'}
            </label>
            <input
              type="text"
              value={schoolName}
              onChange={(e) => setSchoolName(e.target.value)}
              placeholder={isRtl ? 'مثال: ثانوية المهدي (عج) - الحدث' : 'e.g. Al-Mahdi High School'}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-[#0B1F3A] dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              {isRtl ? 'التخصص الدراسي' : 'Teaching Specialty'}
            </label>
            <input
              type="text"
              value={specialty}
              onChange={(e) => setSpecialty(e.target.value)}
              placeholder={isRtl ? 'مثال: التربية الدينية الإسلامية' : 'e.g. Islamic Religious Education'}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-[#0B1F3A] dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              {isRtl ? 'لغة الواجهة الافتراضية' : 'Interface Language'}
            </label>
            <select
              value={lang}
              onChange={(e) => onChangeLang(e.target.value as AppLanguage)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm bg-white dark:bg-slate-950 text-[#0B1F3A] dark:text-slate-100"
            >
              <option value="ar">العربية (RTL)</option>
              <option value="en">English (LTR)</option>
            </select>
          </div>
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              {isRtl ? 'مدة الحصة الافتراضية لهذا المعلم (دقيقة)' : 'Teacher Default Lesson Duration (min)'}
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {[30, 35, 40, 45, 50, 60, 90].map((min) => (
                <button
                  key={min}
                  type="button"
                  onClick={() => setDefaultDuration(min)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold font-mono-num tabular-nums border transition-colors ${
                    defaultDuration === min
                      ? 'bg-[var(--brand-primary)] text-white border-[var(--brand-primary)]'
                      : 'bg-[#F7F9FC] dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-[var(--brand-accent-strong)]'
                  }`}
                >
                  {min}
                </button>
              ))}
              <input
                type="number"
                min={10}
                max={240}
                value={defaultDuration}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setDefaultDuration(Number.isFinite(v) ? Math.min(240, Math.max(10, Math.round(v))) : 45);
                }}
                className="w-24 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono-num tabular-nums font-bold text-[#0B1F3A] dark:text-slate-100"
              />
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isRtl
                ? 'تُعتمد هذه المدة تلقائيًا قبل بدء تحضير كل درس جديد، مع إمكانية تعديلها لأي درس في أي وقت.'
                : 'Automatically pre-selected before starting every new lesson, and editable per lesson anytime.'}
            </p>
          </div>
        </div>

        {/* Custom School / Institution Secondary Logo */}
        <div className="p-4 rounded-xl bg-[#F7F9FC] dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-16 h-16 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center justify-center overflow-hidden shrink-0">
              {schoolLogoDataUrl ? (
                <img
                  src={schoolLogoDataUrl}
                  alt={isRtl ? 'شعار المدرسة' : 'School Logo'}
                  className="w-full h-full object-contain p-1.5"
                />
              ) : (
                <ImagePlus className="w-6 h-6 text-slate-400" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
                {isRtl ? 'شعار المدرسة / الثانوية (الجهة اليسرى في ترويسة PDF)' : 'School / Institution Secondary Logo (PDF Header)'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                {isRtl
                  ? 'يُدرج تلقائيًا بجانب شعار «جمعية التعليم الديني الإسلامي» في جميع الاختبارات والمسابقات المصدّرة بصيغة PDF.'
                  : 'Automatically placed alongside the Association logo in all exported PDF exams and competitions.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap">
              <ImagePlus className="w-3.5 h-3.5 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
              <span>{schoolLogoDataUrl ? (isRtl ? 'تغيير الشعار' : 'Change Logo') : isRtl ? 'رفع شعار المدرسة' : 'Upload School Logo'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                disabled={isDemoMode}
                onChange={handleSchoolLogoFile}
              />
            </label>
            {schoolLogoDataUrl && (
              <button
                type="button"
                onClick={() => setSchoolLogoDataUrl('')}
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-red-200 dark:border-red-900 bg-white dark:bg-slate-900 text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5" />
                <span>{isRtl ? 'إزالة' : 'Remove'}</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving || isDemoMode}
            className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[var(--brand-primary)] text-white text-xs font-bold hover:bg-[var(--brand-primary-hover)] disabled:opacity-50 whitespace-nowrap"
          >
            <Save className="w-4 h-4 text-[var(--brand-accent)]" />
            <span>{saving ? (isRtl ? 'جارٍ الحفظ...' : 'Saving...') : isRtl ? 'حفظ الإعدادات' : 'Save Settings'}</span>
          </button>
        </div>
      </form>

      {/* Default PDF Watermark Preferences */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5 transition-colors">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[var(--brand-primary)] text-[var(--brand-accent)] flex items-center justify-center shrink-0">
              <Stamp className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#0B1F3A] dark:text-slate-100">
                {isRtl ? 'العلامة المائية الافتراضية لملفات PDF' : 'Default PDF Watermark Settings'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isRtl
                  ? 'تُطبّق تلقائيًا على خطط التحضير والاختبارات والمسابقات وأوراق العمل المصدّرة، مع إمكانية تعديلها عند كل تصدير.'
                  : 'Applied automatically to lesson plans, exams, competitions, and worksheets, and adjustable per export.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              savePdfWatermarkConfig(DEFAULT_PDF_WATERMARK_CONFIG);
              setPdfWatermark(DEFAULT_PDF_WATERMARK_CONFIG);
              setMessage(
                isRtl
                  ? 'تمت استعادة إعدادات العلامة المائية الافتراضية.'
                  : 'PDF watermark settings reset to default.'
              );
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{isRtl ? 'استعادة الافتراضي' : 'Reset'}</span>
          </button>
        </div>

        {/* Master Toggle Row */}
        <div className="p-4 rounded-xl bg-[#F7F9FC] dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100">
              {isRtl ? 'تفعيل ختم العلامة المائية تلقائيًا في ملفات PDF' : 'Enable Automatic PDF Watermark Stamp'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isRtl
                ? 'يطبع اسم المدرسة أو المعلم بخط مائل شفاف لحفظ حقوق الإعداد التربوي.'
                : 'Stamps a subtle diagonal school or teacher watermark across exported PDF pages.'}
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={pdfWatermark.enabled}
            aria-label={isRtl ? 'تفعيل العلامة المائية الافتراضية' : 'Toggle default PDF watermark'}
            onClick={() => updatePdfWatermark({ enabled: !pdfWatermark.enabled })}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-accent)] ${
              pdfWatermark.enabled
                ? 'bg-[var(--brand-primary)] border-[var(--brand-primary)]'
                : 'bg-slate-200 dark:bg-slate-700 border-slate-300 dark:border-slate-600'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                pdfWatermark.enabled
                  ? isRtl
                    ? '-translate-x-6'
                    : 'translate-x-6'
                  : isRtl
                  ? '-translate-x-1'
                  : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {pdfWatermark.enabled && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Source Selection */}
              <div className="space-y-1.5">
                <span className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                  {isRtl ? 'مصدر نص العلامة المائية' : 'Watermark Text Source'}
                </span>
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  {(
                    [
                      { id: 'school', labelAr: 'المدرسة', labelEn: 'School' },
                      { id: 'teacher', labelAr: 'المعلم', labelEn: 'Teacher' },
                      { id: 'both', labelAr: 'كلاهما', labelEn: 'Both' },
                    ] as Array<{ id: PdfWatermarkSource; labelAr: string; labelEn: string }>
                  ).map((item) => {
                    const active = pdfWatermark.source === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => updatePdfWatermark({ source: item.id })}
                        className={`py-2 px-2.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[var(--brand-primary)] text-white'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-900'
                        }`}
                      >
                        {isRtl ? item.labelAr : item.labelEn}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Opacity / Strength */}
              <div className="space-y-1.5">
                <span className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                  {isRtl ? 'درجة وضوح العلامة' : 'Watermark Opacity'}
                </span>
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  {(
                    [
                      { id: 'subtle', labelAr: 'خفيفة', labelEn: 'Subtle' },
                      { id: 'medium', labelAr: 'متوسطة', labelEn: 'Medium' },
                      { id: 'bold', labelAr: 'واضحة', labelEn: 'Bold' },
                    ] as Array<{ id: PdfWatermarkStrength; labelAr: string; labelEn: string }>
                  ).map((item) => {
                    const active = pdfWatermark.strength === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => updatePdfWatermark({ strength: item.id })}
                        className={`py-2 px-2.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[var(--brand-primary)] text-white'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-900'
                        }`}
                      >
                        {isRtl ? item.labelAr : item.labelEn}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Optional Custom Text */}
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                {isRtl
                  ? 'نص مخصّص اختياري (اتركه فارغًا لاستخدام اسم المدرسة/المعلم من الملف الشخصي)'
                  : 'Optional Custom Text (leave empty to auto-use School/Teacher from profile)'}
              </label>
              <input
                type="text"
                maxLength={80}
                value={pdfWatermark.customText}
                onChange={(e) => updatePdfWatermark({ customText: e.target.value })}
                placeholder={
                  isRtl
                    ? 'مثال: ثانوية المهدي (عج) — قسم التربية الدينية'
                    : 'e.g. Al-Mahdi High School — Religious Studies'
                }
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-[#0B1F3A] dark:text-slate-100"
              />
            </div>

            {/* Live Mini-Page Stamp Preview */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white text-[#0B1F3A] relative overflow-hidden p-5 min-h-[112px] flex flex-col justify-between">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 border-b border-slate-100 pb-2">
                <span>{isRtl ? 'معاينة شكل العلامة المائية على ورقة A4' : 'Live A4 Paper Watermark Preview'}</span>
                <span>PDF · A4</span>
              </div>
              <div className="space-y-1.5 py-2 opacity-40 select-none pointer-events-none">
                <div className="h-2 w-2/3 rounded bg-slate-200" />
                <div className="h-2 w-1/2 rounded bg-slate-200" />
                <div className="h-2 w-5/6 rounded bg-slate-100" />
              </div>
              {resolvedWatermarkPreview && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-hidden"
                >
                  <span
                    className="font-extrabold tracking-wide text-center px-6 -rotate-[18deg] max-w-full truncate"
                    style={{
                      fontSize: 'clamp(16px, 2.6vw, 24px)',
                      color:
                        pdfWatermark.strength === 'bold'
                          ? 'rgba(11, 31, 58, 0.22)'
                          : pdfWatermark.strength === 'medium'
                          ? 'rgba(11, 31, 58, 0.14)'
                          : 'rgba(11, 31, 58, 0.08)',
                    }}
                  >
                    {resolvedWatermarkPreview}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Subscription & Usage Tracking */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-extrabold text-[#0B1F3A] dark:text-slate-100">
            {isRtl ? 'الاشتراك ومراقبة الاستهلاك' : 'Plan & Usage Overview'}
          </h2>
          <span className="text-xs font-bold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)] uppercase">
            {profile.planTier}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl bg-[#F7F9FC] dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">{isRtl ? 'المشاريع المحفوظة سحابيًا' : 'Cloud Projects'}</p>
            <p className="text-2xl font-extrabold font-mono-num text-[#0B1F3A] dark:text-white mt-1">{projectsCount}</p>
          </div>
          <div className="p-4 rounded-xl bg-[#F7F9FC] dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">{isRtl ? 'عمليات توليد Gemini' : 'AI Generations'}</p>
            <p className="text-2xl font-extrabold font-mono-num text-[#0B1F3A] dark:text-white mt-1">{profile.aiGenerationsCount || 0}</p>
          </div>
          <div className="p-4 rounded-xl bg-[#F7F9FC] dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">{isRtl ? 'الحد الأقصى لحجم الملف' : 'Max Upload Size'}</p>
            <p className="text-2xl font-extrabold font-mono-num text-[#0B1F3A] dark:text-white mt-1">20 MB</p>
          </div>
        </div>
      </section>

      {/* Cross-Device Cloud Sync & Offline PWA Storage */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Cloud className="w-5 h-5 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
            <h2 className="text-base font-extrabold text-[#0B1F3A] dark:text-slate-100">
              {isRtl ? 'المزامنة عبر الأجهزة والتخزين دون اتصال (PWA)' : 'Cross-Device Sync & Offline PWA Cache'}
            </h2>
          </div>
          {!isDemoMode && (
            <button
              type="button"
              disabled={syncingCloud}
              onClick={() => void handleForceCloudSync()}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--brand-primary)] text-white text-xs font-semibold hover:bg-[var(--brand-primary-hover)] disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[var(--brand-accent)] ${syncingCloud ? 'animate-spin' : ''}`} />
              <span>{syncingCloud ? (isRtl ? 'جارٍ المزامنة...' : 'Syncing...') : isRtl ? 'مزامنة سحابية الآن' : 'Sync from Cloud Now'}</span>
            </button>
          )}
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          {isRtl
            ? 'تُزامَن جميع مشاريعك تلقائيًا مع Cloud Firestore لتعمل من الكمبيوتر أو الجهاز اللوحي أو الهاتف بنفس الحساب، وتُخزَّن الدروس المثبّتة محليًا في IndexedDB لتشغيلها داخل الصف حتى بدون اتصال بالإنترنت.'
            : 'Your projects sync automatically across devices via Cloud Firestore, while pinned lessons stay cached in IndexedDB for offline classroom delivery.'}
        </p>

        {workspaceChecked && (
          <p className="text-xs font-mono-num text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg px-3 py-2">
            {isRtl ? `مسار التخزين الخاص الموثّق: ${workspaceChecked}` : `Verified Private Storage Path: ${workspaceChecked}`}
          </p>
        )}

        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0B1F3A] dark:text-slate-200">
              <HardDrive className="w-4 h-4 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
              <span>
                {isRtl
                  ? `الدروس المحفوظة محليًا دون اتصال (${pinnedLessons.length})`
                  : `Offline Pinned Lessons (${pinnedLessons.length})`}
              </span>
            </div>
            {pinnedLessons.length > 0 && (
              <button
                type="button"
                onClick={async () => {
                  await clearOfflineTeacherCache(profile.uid || 'demo');
                  setPinnedLessons([]);
                  setMessage(isRtl ? 'تم مسح الذاكرة المحلية دون اتصال بنجاح.' : 'Cleared local offline cache.');
                }}
                className="text-xs font-semibold text-red-700 dark:text-red-400 hover:underline"
              >
                {isRtl ? 'تفريغ الذاكرة المحلية' : 'Clear Offline Cache'}
              </button>
            )}
          </div>

          {pinnedLessons.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isRtl
                ? 'افتح أي مشروع واضغط "حفظ دون اتصال" لتخزين الدرس التفاعلي كاملًا على هذا الجهاز.'
                : 'Open any project and click "Save Offline" to store the full interactive lesson on this device.'}
            </p>
          ) : (
            <div className="space-y-2">
              {pinnedLessons.map((item) => (
                <div
                  key={item.key}
                  className="p-3 rounded-lg bg-[#F7F9FC] dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100 truncate">{item.title}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                      {item.subject} · {Math.max(1, Math.round(item.sizeBytes / 1024))} KB
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await unpinLessonForOffline(profile.uid || 'demo', item.projectId);
                      setPinnedLessons((prev) => prev.filter((p) => p.key !== item.key));
                    }}
                    className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-600 dark:text-slate-300 hover:text-red-700"
                  >
                    {isRtl ? 'إزالة' : 'Remove'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Full Library Backup & Restore (JSON Export / Import) */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Archive className="w-5 h-5 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
              <h2 className="text-base font-extrabold text-[#0B1F3A] dark:text-slate-100">
                {isRtl ? 'النسخ الاحتياطي واستعادة مكتبة الدروس' : 'Full Library Backup & Restore'}
              </h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
              {isRtl
                ? 'احتفظ بنسخة احتياطية كاملة (ملف JSON واحد) تضم جميع دروسك ومجلداتك وتفضيلات المظهر والطباعة والعلامة المائية، واستعدها في أي وقت بضغطة زر دون فقدان أي محتوى.'
                : 'Export a single JSON backup of all your lessons, folders, schedules, appearance, watermark, and print settings — and restore them safely at any time.'}
            </p>
          </div>
          <span className="text-xs font-mono-num tabular-nums text-slate-500 dark:text-slate-400">
            {projects.length} {isRtl ? 'درس' : 'lessons'} · {foldersCount}{' '}
            {isRtl ? 'مجلد' : 'folders'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={exportingBackup}
            onClick={() => void handleExportLibraryBackup()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl bg-[var(--brand-primary)] text-white text-xs font-extrabold hover:bg-[var(--brand-primary-hover)] disabled:opacity-50 whitespace-nowrap transition-colors"
          >
            <Download className="w-4 h-4 text-[var(--brand-accent)]" />
            <span>
              {exportingBackup
                ? isRtl
                  ? 'جارٍ تجهيز النسخة...'
                  : 'Preparing Backup...'
                : isRtl
                ? 'تنزيل نسخة احتياطية كاملة (JSON)'
                : 'Download Full Backup (JSON)'}
            </span>
          </button>

          <label className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[var(--brand-accent-strong)] cursor-pointer whitespace-nowrap transition-colors">
            <Upload className="w-4 h-4 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
            <span>{isRtl ? 'استيراد واستعادة نسخة احتياطية' : 'Import & Restore Backup'}</span>
            <input
              type="file"
              accept="application/json,.json"
              onChange={(e) => void handleBackupFileSelected(e)}
              className="hidden"
            />
          </label>
        </div>

        {backupStatus && (
          <div
            className={`px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
              backupStatus.kind === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
            }`}
          >
            {backupStatus.kind === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{backupStatus.text}</span>
          </div>
        )}

        {backupPreview && (
          <div className="p-4 rounded-xl bg-[#F7F9FC] dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-white">
                  {isRtl ? 'معاينة النسخة الاحتياطية الجاهزة للاستعادة' : 'Backup Ready to Restore'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num mt-0.5">
                  {backupPreview.projectsCount} {isRtl ? 'درس' : 'lessons'} ·{' '}
                  {backupPreview.foldersCount} {isRtl ? 'مجلد' : 'folders'} ·{' '}
                  {new Date(backupPreview.exportedAt).toLocaleDateString(isRtl ? 'ar' : 'en')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBackupPreview(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                aria-label={isRtl ? 'إغلاق المعاينة' : 'Close preview'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setRestoreMode('missing_only')}
                className={`px-3 py-1.5 rounded-lg border font-bold transition-colors ${
                  restoreMode === 'missing_only'
                    ? 'bg-[var(--brand-primary)] border-[var(--brand-primary)] text-white'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {isRtl ? 'إضافة الدروس الناقصة فقط (آمن)' : 'Add Missing Only (Safe)'}
              </button>
              <button
                type="button"
                onClick={() => setRestoreMode('merge_update')}
                className={`px-3 py-1.5 rounded-lg border font-bold transition-colors ${
                  restoreMode === 'merge_update'
                    ? 'bg-[var(--brand-primary)] border-[var(--brand-primary)] text-white'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {isRtl ? 'دمج وتحديث الدروس المطابقة' : 'Merge & Update Matching'}
              </button>
            </div>

            {backupPreview.hasPreferences && (
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={restorePrefs}
                  onChange={(e) => setRestorePrefs(e.target.checked)}
                  className="rounded accent-[var(--brand-primary)]"
                />
                <span>
                  {isRtl
                    ? 'استعادة تفضيلات المظهر والعلامة المائية وترويسة الطباعة أيضاً'
                    : 'Also restore appearance, PDF watermark, and print branding settings'}
                </span>
              </label>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={restoringBackup}
                onClick={() => void handleConfirmRestoreBackup()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                <span>
                  {restoringBackup
                    ? isRtl
                      ? 'جارٍ الاستعادة...'
                      : 'Restoring...'
                    : isRtl
                    ? 'تأكيد الاستعادة الآن'
                    : 'Confirm Restore Now'}
                </span>
              </button>
              <button
                type="button"
                disabled={restoringBackup}
                onClick={() => setBackupPreview(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-600 dark:text-slate-300"
              >
                {isRtl ? 'إلغاء' : 'Cancel'}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Privacy & Account Deletion */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Shield className="w-5 h-5 text-[#0B1F3A] dark:text-[var(--brand-accent)]" />
          <h2 className="text-base font-extrabold text-[#0B1F3A] dark:text-slate-100">
            {isRtl ? 'الخصوصية وحذف الحساب والبيانات' : 'Privacy & Permanent Account Deletion'}
          </h2>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          {isRtl
            ? 'جميع مشاريعك معزولة بقواعد أمان Firestore ومرتبطة بحسابك فقط، ولا تُرسل بيانات الطلاب الشخصية إلى أي جهة خارجية. يمكنك حذف حسابك وكافة مشاريعك وروابط المشاركة المرتبطة به نهائيًا في أي وقت.'
            : 'All projects are strictly isolated to your account via Firestore Security Rules. You may permanently delete your account, all projects, and share links at any time.'}
        </p>

        {!isDemoMode && (
          <div className="p-4 rounded-xl bg-red-50/70 dark:bg-red-950/30 border border-red-200 dark:border-red-900/60 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-red-800 dark:text-red-300">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                {isRtl
                  ? 'لتأكيد الحذف النهائي لجميع بياناتك وحسابك، اكتب كلمة DELETE أدناه:'
                  : 'To permanently delete your account and all cloud data, type DELETE below:'}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={confirmDelete}
                onChange={(e) => setConfirmDelete(e.target.value)}
                placeholder="DELETE"
                className="px-3 py-2 rounded-lg border border-red-200 dark:border-red-900 bg-white dark:bg-slate-950 text-xs font-mono-num w-44"
              />
              <button
                type="button"
                disabled={deleting || confirmDelete.trim().toUpperCase() !== 'DELETE'}
                onClick={() => void handleDeleteAccount()}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-700 text-white text-xs font-bold hover:bg-red-800 disabled:opacity-40 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{deleting ? (isRtl ? 'جارٍ الحذف...' : 'Deleting...') : isRtl ? 'حذف الحساب والبيانات نهائيًا' : 'Delete Account & Data'}</span>
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
