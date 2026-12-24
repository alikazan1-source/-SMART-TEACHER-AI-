import React, { useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import {
  Check,
  ClipboardCopy,
  Download,
  HeartHandshake,
  Loader2,
  MessageCircle,
  Printer,
  RefreshCw,
  X,
} from 'lucide-react';
import type { AppLanguage, LessonProject } from '../types/lesson';
import {
  apiGenerateParentSummaryCard,
  type ParentSummaryCardClient,
} from '../services/apiClient';
import { sanitizeExportFilename } from '../services/exporters/unifiedExportKit';

interface ParentSummaryCardModalProps {
  open: boolean;
  project: LessonProject;
  lang: AppLanguage;
  teacherName: string;
  schoolName?: string;
  onClose: () => void;
}

export const ParentSummaryCardModal: React.FC<ParentSummaryCardModalProps> = ({
  open,
  project,
  lang,
  teacherName,
  schoolName,
  onClose,
}) => {
  const isRtl = lang === 'ar';
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [loading, setLoading] = useState(false);
  const [downloadingPng, setDownloadingPng] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [card, setCard] = useState<ParentSummaryCardClient | null>(null);

  if (!open) return null;

  const handleGenerate = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiGenerateParentSummaryCard({
        title: project.title,
        subject: project.subject,
        grade: project.grade,
        teacherName,
        schoolName,
        language: lang,
        summary: project.analysis?.summary || project.title,
        objectives: (project.lessonPlan?.objectives || []).map((o) => o.text).filter(Boolean),
        homework:
          typeof project.lessonPlan?.homework === 'string'
            ? project.lessonPlan.homework
            : project.lessonPlan?.homework?.task || undefined,
      });
      setCard(res.card);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذّر توليد بطاقة وليّ الأمر.'
          : 'Failed to generate parent summary card.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCopyWhatsapp = async () => {
    if (!card?.whatsappMessage) return;
    try {
      await navigator.clipboard.writeText(card.whatsappMessage);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadPng = async () => {
    if (!cardRef.current || !card) return;
    setDownloadingPng(true);
    try {
      const dataUrl = await toPng(cardRef.current, {
        cacheBust: true,
        pixelRatio: 2,
        backgroundColor: '#FFFFFF',
      });
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${sanitizeExportFilename(project.title)}-parent-card.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch {
      setError(isRtl ? 'تعذّر حفظ البطاقة كصورة، يمكنك طباعتها أو نسخ رسالة الواتساب.' : 'Could not export PNG.');
    } finally {
      setDownloadingPng(false);
    }
  };

  const whatsappHref = card
    ? `https://wa.me/?text=${encodeURIComponent(card.whatsappMessage)}`
    : '#';

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-5 bg-slate-950/60 backdrop-blur-xs"
      dir={isRtl ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-label={isRtl ? 'بطاقة ملخّص وليّ الأمر' : 'Parent Lesson Summary Card'}
    >
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-extrabold text-[#0B1F3A] dark:text-white flex items-center gap-2">
              <HeartHandshake className="w-5 h-5 text-[var(--brand-accent-strong)] shrink-0" />
              <span className="truncate">
                {isRtl ? 'بطاقة متابعة وليّ الأمر (جاهزة للواتساب والطباعة)' : 'Parent Summary Card (WhatsApp & Print)'}
              </span>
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
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {!card ? (
            <div className="py-10 text-center max-w-lg mx-auto space-y-4">
              <div className="mx-auto w-14 h-14 rounded-2xl bg-[#0B1F3A] text-[#C6A253] flex items-center justify-center">
                <HeartHandshake className="w-7 h-7" />
              </div>
              <h3 className="text-base font-extrabold text-[#0B1F3A] dark:text-white">
                {isRtl
                  ? 'أشرك الأسرة في تعلّم أبنائها خلال ثوانٍ'
                  : 'Keep parents engaged with a clean lesson digest card'}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {isRtl
                  ? 'بطاقة أنيقة تلخّص لوليّ الأمر ما تعلّمه الطالب اليوم، ونشاطاً منزلياً قيَمياً مدته 5 دقائق، وسؤالاً حوارياً للأسرة، مع نسخة جاهزة للواتساب وتنزيل كصورة PNG.'
                  : 'Produces a warm parent card summarizing today’s takeaways, a 5-minute family value activity, a dinner-table question, and a ready-to-send WhatsApp digest.'}
              </p>
              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
                  {error}
                </div>
              )}
              <button
                type="button"
                disabled={loading}
                onClick={handleGenerate}
                className="min-h-[44px] inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-sm font-extrabold hover:bg-[#132f57] disabled:opacity-50"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#C6A253]" />
                    <span>{isRtl ? 'جارٍ صياغة البطاقة...' : 'Generating card...'}</span>
                  </>
                ) : (
                  <span>{isRtl ? 'توليد بطاقة وليّ الأمر' : 'Generate Parent Card'}</span>
                )}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Printable / PNG Export Card */}
              <div
                ref={cardRef}
                className="rounded-2xl border border-slate-200 bg-white text-[#0B1F3A] overflow-hidden shadow-sm"
              >
                <div className="bg-[#0B1F3A] text-white px-6 py-5">
                  <div className="text-[11px] font-semibold text-[#E8C872]">
                    {[schoolName, project.subject, project.grade].filter(Boolean).join(' · ')}
                  </div>
                  <h3 className="text-lg font-black mt-1">{card.headline}</h3>
                </div>

                <div className="p-6 space-y-4 text-sm">
                  <p className="font-semibold text-slate-700">{card.greeting}</p>

                  <div>
                    <h4 className="text-xs font-extrabold text-[#0B1F3A] mb-2">
                      {isRtl ? 'ماذا تعلّم أبناؤنا اليوم:' : 'What we learned today:'}
                    </h4>
                    <ul className="space-y-1.5 list-disc ps-5 text-slate-700">
                      {card.whatWeLearned.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-1">
                    <div className="text-xs font-extrabold text-[#0B1F3A]">
                      {isRtl ? 'نشاط أسري قيَمي' : 'Home Value Activity'} ·{' '}
                      {card.homeValueActivity.title} ({card.homeValueActivity.durationMinutes}{' '}
                      {isRtl ? 'دقائق' : 'min'})
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed">
                      {card.homeValueActivity.description}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="rounded-xl border border-slate-200 p-3.5">
                      <div className="font-extrabold text-[#0B1F3A] mb-1">
                        {isRtl ? 'سؤال للحوار الأسري' : 'Family Discussion Prompt'}
                      </div>
                      <p className="text-slate-700 leading-relaxed">{card.familyDiscussionPrompt}</p>
                    </div>
                    <div className="rounded-xl border border-slate-200 p-3.5">
                      <div className="font-extrabold text-[#0B1F3A] mb-1">
                        {isRtl ? 'الواجب والمتابعة' : 'Homework & Follow-up'}
                      </div>
                      <p className="text-slate-700 leading-relaxed">{card.homeworkReminder}</p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-200 text-xs font-semibold text-slate-600 flex items-center justify-between">
                    <span>{card.encouragementClosing}</span>
                    <span>{teacherName}</span>
                  </div>
                </div>
              </div>

              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
                  {error}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-2">
          {card ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={downloadingPng}
                onClick={handleDownloadPng}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#14335e] disabled:opacity-50"
              >
                {downloadingPng ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4 text-[#C6A253]" />}
                <span>{isRtl ? 'حفظ كصورة PNG' : 'Download PNG'}</span>
              </button>
              <button
                type="button"
                onClick={handleCopyWhatsapp}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800"
              >
                {copied ? <Check className="w-4 h-4" /> : <ClipboardCopy className="w-4 h-4" />}
                <span>{copied ? (isRtl ? 'تم نسخ النص' : 'Copied') : isRtl ? 'نسخ نص الواتساب' : 'Copy WhatsApp'}</span>
              </button>
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300 text-xs font-bold hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
              >
                <MessageCircle className="w-4 h-4" />
                <span>{isRtl ? 'فتح في واتساب' : 'Share via WhatsApp'}</span>
              </a>
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{isRtl ? 'طباعة' : 'Print'}</span>
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={handleGenerate}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          ) : (
            <span />
          )}

          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300"
          >
            {isRtl ? 'إغلاق' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
