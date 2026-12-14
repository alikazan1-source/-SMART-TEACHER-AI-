import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  ExternalLink,
  Globe,
  Link2,
  Loader2,
  Lock,
  MessageSquareShare,
  QrCode,
  Share2,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { AppLanguage, LessonProject } from '../types/lesson';
import { toggleProjectShareLink } from '../services/projectService';
import { buildPublicShareUrl } from '../services/publicUrlService';

interface QuickShareLessonModalProps {
  project: LessonProject | null;
  lang: AppLanguage;
  teacherDisplayName: string;
  isDemoSession: boolean;
  allowPublicSharing: boolean;
  onClose: () => void;
  onProjectUpdated: (updated: LessonProject) => void;
  onOpenFullShareTab: (project: LessonProject) => void;
  onOpenQrExportModal?: (project: LessonProject) => void;
  onGoSignIn: () => void;
}

export const QuickShareLessonModal: React.FC<QuickShareLessonModalProps> = ({
  project,
  lang,
  teacherDisplayName,
  isDemoSession,
  allowPublicSharing,
  onClose,
  onProjectUpdated,
  onOpenFullShareTab,
  onOpenQrExportModal,
  onGoSignIn,
}) => {
  const isRtl = lang === 'ar';
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');

  const isShared = Boolean(project?.isShared && project?.shareToken);
  const shareUrl =
    isShared && project?.shareToken
      ? buildPublicShareUrl(`/?share=${encodeURIComponent(project.shareToken)}`)
      : '';

  useEffect(() => {
    setErrorMsg('');
    setCopiedUrl(false);
    setCopiedInvite(false);
    if (!shareUrl) {
      setQrDataUrl('');
      return;
    }
    let active = true;
    QRCode.toDataURL(shareUrl, {
      width: 180,
      margin: 1,
      color: { dark: '#0B1F3A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [shareUrl, project?.id]);

  if (!project) return null;

  const isDemoLocked = isDemoSession || Boolean(project.isDemoSample);

  const handleToggleShare = async (enable: boolean) => {
    if (isDemoLocked || !allowPublicSharing) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const token = await toggleProjectShareLink(project, teacherDisplayName, enable);
      const updated: LessonProject = {
        ...project,
        isShared: enable,
        shareToken: token || project.shareToken,
      };
      onProjectUpdated(updated);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذّر تحديث رابط المشاركة. تأكد من اتصالك بالإنترنت وحاول مجددًا.'
          : 'Could not update share link. Check your connection and try again.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async (text: string, kind: 'url' | 'invite') => {
    try {
      await navigator.clipboard.writeText(text);
      if (kind === 'url') {
        setCopiedUrl(true);
        window.setTimeout(() => setCopiedUrl(false), 2200);
      } else {
        setCopiedInvite(true);
        window.setTimeout(() => setCopiedInvite(false), 2200);
      }
    } catch {
      setErrorMsg(
        isRtl
          ? 'تعذّر النسخ التلقائي — يمكنك تحديد الرابط ونسخه يدويًا.'
          : 'Automatic copy failed — please select and copy the link manually.'
      );
    }
  };

  const inviteText = isRtl
    ? `مشاركة درس: «${project.title}» (${project.subject}${project.grade ? ` - ${project.grade}` : ''})\nيمكنكم تصفّح الدرس التفاعلي والعرض والأنشطة (للقراءة فقط) عبر الرابط:\n${shareUrl}`
    : `Shared Lesson: “${project.title}” (${project.subject}${project.grade ? ` - ${project.grade}` : ''})\nView the interactive lesson and activities (read-only) here:\n${shareUrl}`;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xl"
      >
        {/* Modal Header */}
        <div className="px-6 py-4 bg-[#F7F9FC] dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[var(--brand-primary)] text-[var(--brand-accent)] flex items-center justify-center shrink-0">
              <Share2 className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white truncate">
                {isRtl ? 'مشاركة الدرس (رابط عام للقراءة فقط)' : 'Share Lesson (Public Read-Only Link)'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {project.title} · {project.subject}
                {project.grade ? ` · ${project.grade}` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            aria-label={isRtl ? 'إغلاق' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-5">
          {!allowPublicSharing ? (
            <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 flex items-start gap-3 text-xs text-amber-900 dark:text-amber-200">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                {isRtl
                  ? 'المشاركة العامة معطّلة حاليًا من قِبل إدارة المنصة.'
                  : 'Public sharing is currently disabled by the platform administrator.'}
              </p>
            </div>
          ) : isDemoLocked ? (
            <div className="p-4 rounded-xl bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                {isRtl
                  ? 'لإنشاء رابط سحابي عام للقراءة فقط ومشاركته مع الزملاء والطلبة، يرجى تسجيل الدخول بحساب المعلم أولًا.'
                  : 'Sign in with your teacher account to generate a live public read-only link for colleagues and students.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onGoSignIn();
                }}
                className="px-4 py-2 rounded-lg bg-[var(--brand-primary)] text-white text-xs font-bold hover:bg-[var(--brand-primary-hover)] whitespace-nowrap"
              >
                {isRtl ? 'تسجيل الدخول لتفعيل المشاركة' : 'Sign In to Enable Sharing'}
              </button>
            </div>
          ) : (
            <>
              {/* Status & Main Toggle Row */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-[#FAFBFD] dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                <div className="flex items-start gap-2.5 min-w-0">
                  {isShared ? (
                    <Globe className="w-4.5 h-4.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <Lock className="w-4.5 h-4.5 text-slate-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-white">
                      {isShared
                        ? isRtl
                          ? 'الرابط العام مفعّل (للقراءة فقط)'
                          : 'Public Read-Only Link Active'
                        : isRtl
                        ? 'الدرس خاص حاليًا'
                        : 'Lesson is Currently Private'}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                      {isShared
                        ? isRtl
                          ? 'يمكن لأي زميل أو طالب لديه الرابط تصفح التحضير والدرس التفاعلي والمسابقات دون تعديل النسخة الأصلية.'
                          : 'Anyone with the link can view the lesson plan, interactive activities, and slides in read-only mode.'
                        : isRtl
                        ? 'أنشئ رابطًا آمنًا للقراءة فقط لمشاركته مع المعلمين أو الطلاب عبر رمز QR أو رابط مباشر.'
                        : 'Generate a read-only link to share with colleagues or students via URL or QR code.'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleToggleShare(!isShared)}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 ${
                    isShared
                      ? 'border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100'
                      : 'bg-[var(--brand-primary)] text-white hover:bg-[var(--brand-primary-hover)]'
                  }`}
                >
                  {busy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : isShared ? (
                    <Lock className="w-3.5 h-3.5" />
                  ) : (
                    <Link2 className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
                  )}
                  <span>
                    {isShared
                      ? isRtl
                        ? 'إيقاف المشاركة'
                        : 'Disable Link'
                      : isRtl
                      ? 'إنشاء رابط عام'
                      : 'Create Public Link'}
                  </span>
                </button>
              </div>

              {/* Active Share Link + QR Code */}
              {isShared && shareUrl && (
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      {isRtl ? 'رابط القراءة فقط المباشر' : 'Direct Read-Only URL'}
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        dir="ltr"
                        value={shareUrl}
                        onFocus={(e) => e.currentTarget.select()}
                        className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-950 text-xs font-mono-num text-[#0B1F3A] dark:text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => void handleCopy(shareUrl, 'url')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--brand-primary)] text-white text-xs font-bold hover:bg-[var(--brand-primary-hover)] whitespace-nowrap shrink-0"
                      >
                        {copiedUrl ? (
                          <Check className="w-3.5 h-3.5 text-emerald-300" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
                        )}
                        <span>
                          {copiedUrl
                            ? isRtl
                              ? 'تم النسخ'
                              : 'Copied'
                            : isRtl
                            ? 'نسخ الرابط'
                            : 'Copy Link'}
                        </span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/50">
                    {qrDataUrl && (
                      <img
                        src={qrDataUrl}
                        alt={isRtl ? 'رمز QR لمشاركة الدرس' : 'Lesson Share QR Code'}
                        className="w-28 h-28 rounded-lg border border-slate-200 dark:border-slate-700 bg-white p-1 shrink-0"
                      />
                    )}
                    <div className="space-y-2.5 flex-1 text-center sm:text-start">
                      <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100">
                        {isRtl
                          ? 'مشاركة سريعة مع الزملاء والطلبة'
                          : 'Quick Share with Colleagues & Students'}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                        {isRtl
                          ? 'يمكن مسح رمز QR من الشاشة الصفية أو نسخ رسالة الدعوة الجاهزة وإرسالها عبر المجموعات التعليمية.'
                          : 'Scan the QR code in class or copy the formatted invite message to send directly.'}
                      </p>
                      <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCopy(inviteText, 'invite')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[var(--brand-accent-strong)] whitespace-nowrap"
                        >
                          {copiedInvite ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <MessageSquareShare className="w-3.5 h-3.5 text-[var(--brand-accent-strong)]" />
                          )}
                          <span>
                            {copiedInvite
                              ? isRtl
                                ? 'تم نسخ الدعوة'
                                : 'Invite Copied'
                              : isRtl
                              ? 'نسخ رسالة المشاركة'
                              : 'Copy Invite Message'}
                          </span>
                        </button>
                        {onOpenQrExportModal && (
                          <button
                            type="button"
                            onClick={() => {
                              const target = project;
                              onClose();
                              onOpenQrExportModal(target);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132F54] transition-colors whitespace-nowrap"
                          >
                            <QrCode className="w-3.5 h-3.5 text-[#E5C675]" />
                            <span>{isRtl ? 'تصدير بطاقة QR للطلاب' : 'Export QR Poster'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {errorMsg && (
                <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">{errorMsg}</p>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-[#FAFBFD] dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              const target = project;
              onClose();
              onOpenFullShareTab(target);
            }}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)] hover:underline whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>{isRtl ? 'خيارات المشاركة ونتائج الطلبة' : 'Full Share & Student Results'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            {isRtl ? 'إغلاق' : 'Done'}
          </button>
        </div>
      </div>
    </div>
  );
};
