import React, { useMemo, useState } from 'react';
import {
  Check,
  ClipboardCopy,
  Download,
  ExternalLink,
  GraduationCap,
  Loader2,
  Package,
  X,
} from 'lucide-react';
import type { AppLanguage, LessonProject } from '../types/lesson';
import {
  buildLmsAssignmentBundle,
  downloadScorm12Package,
} from '../services/scormLmsExporter';
import { buildPublicShareUrl } from '../services/publicUrlService';

interface LmsScormExportModalProps {
  open: boolean;
  project: LessonProject;
  lang: AppLanguage;
  teacherName: string;
  schoolName?: string;
  onClose: () => void;
}

export const LmsScormExportModal: React.FC<LmsScormExportModalProps> = ({
  open,
  project,
  lang,
  teacherName,
  schoolName,
  onClose,
}) => {
  const isRtl = lang === 'ar';
  const [exportingScorm, setExportingScorm] = useState(false);
  const [scormDoneMsg, setScormDoneMsg] = useState('');
  const [copiedText, setCopiedText] = useState(false);

  const shareUrl = useMemo(() => {
    if (project.isShared && project.shareToken) {
      return buildPublicShareUrl(project.shareToken);
    }
    return undefined;
  }, [project.isShared, project.shareToken]);

  const lmsBundle = useMemo(
    () => buildLmsAssignmentBundle({ project, shareUrl, teacherName }),
    [project, shareUrl, teacherName]
  );

  if (!open) return null;

  const handleDownloadScorm = async () => {
    setExportingScorm(true);
    setScormDoneMsg('');
    try {
      const res = await downloadScorm12Package({
        project,
        teacherName,
        schoolName,
      });
      setScormDoneMsg(
        isRtl
          ? `تم تنزيل حزمة SCORM 1.2 (${res.filename}) وتحتوي على ${res.quizCount} سؤال تفاعلي مدمج.`
          : `Downloaded SCORM 1.2 package (${res.filename}) with ${res.quizCount} tracked quiz items.`
      );
    } finally {
      setExportingScorm(false);
    }
  };

  const handleCopyAssignment = async () => {
    try {
      await navigator.clipboard.writeText(lmsBundle.assignmentCopyText);
      setCopiedText(true);
      window.setTimeout(() => setCopiedText(false), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-5 bg-slate-950/60 backdrop-blur-xs"
      dir={isRtl ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-label={isRtl ? 'التكامل مع المنصات التعليمية وتصدير SCORM' : 'LMS Integration & SCORM 1.2 Export'}
    >
      <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-extrabold text-[#0B1F3A] dark:text-white flex items-center gap-2">
              <GraduationCap className="w-5 h-5 text-[var(--brand-accent-strong)] shrink-0" />
              <span>{isRtl ? 'التصدير للمنصات التعليمية (SCORM / Classroom / Teams)' : 'LMS & SCORM 1.2 Export'}</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {project.title} · {project.subject}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white"
            aria-label={isRtl ? 'إغلاق' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* SCORM 1.2 Package */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white flex items-center gap-2">
                  <Package className="w-4 h-4 text-[var(--brand-accent-strong)]" />
                  <span>{isRtl ? 'حزمة SCORM 1.2 قياسية (Moodle / Canvas / Blackboard)' : 'Standard SCORM 1.2 ZIP Package'}</span>
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                  {isRtl
                    ? 'ملف ZIP جاهز للرفع المباشر في منصات التعليم الإلكتروني مع ملف imsmanifest.xml وتتبع تلقائي لإتمام الدرس ودرجة الاختبار.'
                    : 'Ready-to-upload ZIP bundle containing imsmanifest.xml, interactive lesson content, and automatic LMS completion & score reporting.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={exportingScorm}
              onClick={handleDownloadScorm}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-extrabold hover:bg-[#132f57] disabled:opacity-50"
            >
              {exportingScorm ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#C6A253]" />
              ) : (
                <Download className="w-4 h-4 text-[#C6A253]" />
              )}
              <span>{isRtl ? 'تنزيل حزمة SCORM 1.2 (.zip)' : 'Download SCORM 1.2 (.zip)'}</span>
            </button>
            {scormDoneMsg && (
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                {scormDoneMsg}
              </p>
            )}
          </div>

          {/* Google Classroom & Microsoft Teams */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-4 space-y-3">
            <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
              {isRtl ? 'النشر السريع على Google Classroom و Microsoft Teams' : 'Publish to Google Classroom & Microsoft Teams'}
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={lmsBundle.googleClassroomShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{isRtl ? 'نشر في Google Classroom' : 'Share to Google Classroom'}</span>
              </a>
              <a
                href={lmsBundle.teamsShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-700 text-white text-xs font-bold hover:bg-indigo-800"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{isRtl ? 'مشاركة في Microsoft Teams' : 'Share to Microsoft Teams'}</span>
              </a>
              <button
                type="button"
                onClick={handleCopyAssignment}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-[#0B1F3A] dark:text-white"
              >
                {copiedText ? <Check className="w-4 h-4 text-emerald-600" /> : <ClipboardCopy className="w-4 h-4" />}
                <span>{copiedText ? (isRtl ? 'تم نسخ نص المهمة' : 'Copied!') : isRtl ? 'نسخ نص المهمة المنسّق' : 'Copy Assignment Brief'}</span>
              </button>
            </div>
            <pre className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 text-[11px] text-slate-700 dark:text-slate-300 whitespace-pre-wrap font-sans max-h-40 overflow-y-auto">
              {lmsBundle.assignmentCopyText}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};
