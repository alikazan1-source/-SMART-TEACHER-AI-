import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  FileUp,
  Image as ImageIcon,
  Layers,
  Lightbulb,
  RefreshCw,
  Wifi,
  X,
} from 'lucide-react';
import type { AppLanguage } from '../types/lesson';
import type { ErrorCategory } from '../services/errorService';

export interface GenerationErrorModalProps {
  open: boolean;
  lang: AppLanguage;
  title?: string;
  message?: string;
  code?: string;
  category?: ErrorCategory;
  extraTips?: string[];
  onRetry?: (() => void | Promise<void>) | null;
  onUploadAnotherFile?: (() => void) | null;
  onClose: () => void;
}

interface GuidanceTip {
  id: string;
  icon: React.ReactNode;
  titleAr: string;
  titleEn: string;
  descAr: string;
  descEn: string;
}

const CORE_GUIDANCE_TIPS: GuidanceTip[] = [
  {
    id: 'image-quality',
    icon: <ImageIcon className="w-4 h-4 text-amber-600 dark:text-amber-400" />,
    titleAr: 'تحقق من جودة الصورة',
    titleEn: 'Check image quality',
    descAr: 'تأكد من أن صورة صفحة الكتاب واضحة ومضاءة جيدًا، بدون ضبابية أو ميلان أو قصّ للنصوص.',
    descEn: 'Ensure textbook photos are sharp, upright, and well-lit without blur or cropped text.',
  },
  {
    id: 'file-format',
    icon: <FileUp className="w-4 h-4 text-blue-600 dark:text-blue-400" />,
    titleAr: 'أعد محاولة رفع الملف بصيغة أخرى',
    titleEn: 'Try re-uploading the file in another format',
    descAr: 'جرّب تحويل الملف إلى PDF نصي أو صورة JPG/PNG بحجم أقل من 5 ميغابايت، أو الصق نص الدرس مباشرة.',
    descEn: 'Try a clear text-based PDF or JPG/PNG under 5 MB, or paste the lesson text directly.',
  },
  {
    id: 'simplify-scope',
    icon: <Layers className="w-4 h-4 text-teal-600 dark:text-teal-400" />,
    titleAr: 'بسّط التعليمات أو قسّم المحتوى',
    titleEn: 'Simplify instructions or split content',
    descAr: 'إذا كان الدرس طويلًا أو كثيفًا، ارفع 1–3 صفحات في المرة أو اختصر التعليمات المخصصة قبل التوليد.',
    descEn: 'For dense lessons, upload 1–3 pages at a time or shorten custom instructions before generating.',
  },
  {
    id: 'connection-retry',
    icon: <Wifi className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
    titleAr: 'تحقق من استقرار الاتصال وأعد المحاولة',
    titleEn: 'Verify connection stability and retry',
    descAr: 'قد يكون التوقف مؤقتًا بسبب ضغط الخدمة؛ انتظر بضع ثوانٍ ثم اضغط «إعادة المحاولة» دون فقدان تعديلاتك.',
    descEn: 'Temporary service load usually resolves in seconds — wait briefly and retry without losing edits.',
  },
];

export const GenerationErrorModal: React.FC<GenerationErrorModalProps> = ({
  open,
  lang,
  title,
  message,
  category,
  extraTips = [],
  onRetry,
  onUploadAnotherFile,
  onClose,
}) => {
  const isRtl = lang === 'ar';
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const resolvedTitle =
    title ||
    (isRtl
      ? 'تعذر إكمال عملية التوليد الذكي'
      : 'Could Not Complete AI Generation');

  const resolvedMessage =
    message ||
    (isRtl
      ? 'توقف توليد هذا المكوّن مؤقتًا، لكن جميع بيانات درسـك وتعديلاتك ما زالت محفوظة بأمان.'
      : 'Generation was interrupted temporarily, while all your lesson data and edits remain safely preserved.');

  const isNetworkOrQuota = category === 'network' || category === 'quota';
  const orderedTips = isNetworkOrQuota
    ? [
        CORE_GUIDANCE_TIPS[3],
        CORE_GUIDANCE_TIPS[0],
        CORE_GUIDANCE_TIPS[1],
        CORE_GUIDANCE_TIPS[2],
      ]
    : CORE_GUIDANCE_TIPS;

  const cleanExtraTips = extraTips
    .map((tip) => tip.trim())
    .filter(Boolean)
    .slice(0, 2);

  const handleRetryClick = async () => {
    if (!onRetry || retrying) return;
    setRetrying(true);
    onClose();
    try {
      await onRetry();
    } catch {
      // Subsequent failures are handled by the caller / error tracker
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-labelledby="generation-error-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px] no-print"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden transition-colors"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-6 pt-5 pb-4 border-b border-slate-100 dark:border-slate-800 flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200/80 dark:border-rose-800/70 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <h2
              id="generation-error-modal-title"
              className="text-base font-extrabold text-[#0B1F3A] dark:text-white leading-snug"
            >
              {resolvedTitle}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {resolvedMessage}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isRtl ? 'إغلاق النافذة' : 'Close dialog'}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Actionable Troubleshooting Guidance */}
        <div className="px-6 py-5 space-y-4 max-h-[65vh] overflow-y-auto">
          <div className="flex items-center gap-2 text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
            <Lightbulb className="w-4 h-4 text-[#A58032] dark:text-[#D8BA75] shrink-0" />
            <span>
              {isRtl
                ? 'نصائح عملية لحل المشكلة وإكمال التوليد بنجاح:'
                : 'Specific steps to resolve this and complete generation:'}
            </span>
          </div>

          <ul className="space-y-2.5">
            {orderedTips.map((tip) => (
              <li
                key={tip.id}
                className="flex items-start gap-3 p-3 rounded-xl bg-[#F7F9FC] dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/70"
              >
                <div className="w-8 h-8 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0 mt-0.5">
                  {tip.icon}
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
                    {isRtl ? tip.titleAr : tip.titleEn}
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                    {isRtl ? tip.descAr : tip.descEn}
                  </p>
                </div>
              </li>
            ))}
          </ul>

          {cleanExtraTips.length > 0 && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
              <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                {isRtl ? 'ملاحظات إضافية لهذه المحاولة:' : 'Additional notes for this attempt:'}
              </p>
              <ul className="space-y-1">
                {cleanExtraTips.map((step, idx) => (
                  <li
                    key={idx}
                    className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed flex items-start gap-2"
                  >
                    <span className="text-[#A58032] dark:text-[#D8BA75] font-bold" aria-hidden="true">
                      •
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 bg-slate-50/80 dark:bg-slate-950/60 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2.5">
          {onUploadAnotherFile && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onUploadAnotherFile();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <FileUp className="w-3.5 h-3.5 text-[#A58032] dark:text-[#D8BA75]" />
              <span>{isRtl ? 'رفع ملف بصيغة أخرى' : 'Upload Another File'}</span>
            </button>
          )}

          {onRetry && (
            <button
              type="button"
              disabled={retrying}
              onClick={() => void handleRetryClick()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white text-xs font-bold transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${retrying ? 'animate-spin' : ''}`} />
              <span>{isRtl ? 'إعادة المحاولة الآن' : 'Retry Now'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            {isRtl ? 'حسنًا، فهمت' : 'Got It'}
          </button>
        </div>
      </div>
    </div>
  );
};
