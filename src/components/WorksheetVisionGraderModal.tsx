import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  ClipboardCopy,
  FileCheck2,
  Loader2,
  Printer,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { AppLanguage, LessonProject } from '../types/lesson';
import {
  apiGradeStudentWorksheet,
  type WorksheetGradingResponse,
} from '../services/apiClient';
import {
  buildUnifiedPrintableHtml,
  escapeExportHtml,
} from '../services/exporters/unifiedExportKit';

interface WorksheetVisionGraderModalProps {
  open: boolean;
  project: LessonProject;
  lang: AppLanguage;
  onClose: () => void;
}

interface UploadedSheetPhoto {
  id: string;
  name: string;
  mimeType: string;
  base64: string;
  previewUrl: string;
}

function readImageAsBase64(file: File): Promise<UploadedSheetPhoto> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
      if (!match) {
        reject(new Error('Invalid image encoding'));
        return;
      }
      resolve({
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: file.name,
        mimeType: match[1].toLowerCase(),
        base64: match[2],
        previewUrl: dataUrl,
      });
    };
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

export const WorksheetVisionGraderModal: React.FC<WorksheetVisionGraderModalProps> = ({
  open,
  project,
  lang,
  onClose,
}) => {
  const isRtl = lang === 'ar';
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [photos, setPhotos] = useState<UploadedSheetPhoto[]>([]);
  const [studentName, setStudentName] = useState('');
  const [rubricNotes, setRubricNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [result, setResult] = useState<WorksheetGradingResponse['grading'] | null>(null);

  const referenceQuestions = useMemo(() => {
    const bank = project.questionBank || [];
    return bank.slice(0, 10).map((q) => ({
      question: q.question,
      modelAnswer: q.answer || '',
      marks: 2,
    }));
  }, [project.questionBank]);

  if (!open) return null;

  const handleSelectFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError('');
    const remaining = Math.max(0, 4 - photos.length);
    if (remaining === 0) {
      setError(isRtl ? 'الحد الأقصى 4 صور لكل ورقة طالب.' : 'Maximum 4 images per student sheet.');
      return;
    }
    const allowed = Array.from(files)
      .filter((f) => /^image\/(jpeg|png|webp|gif)$/i.test(f.type))
      .slice(0, remaining);
    if (allowed.length === 0) {
      setError(isRtl ? 'يرجى اختيار صور بصيغة JPG أو PNG أو WebP.' : 'Please pick JPG, PNG, or WebP images.');
      return;
    }
    try {
      const loaded = await Promise.all(allowed.map(readImageAsBase64));
      setPhotos((prev) => [...prev, ...loaded]);
    } catch {
      setError(isRtl ? 'تعذّرت قراءة إحدى الصور المختارة.' : 'Could not read one of the selected images.');
    }
  };

  const handleGrade = async () => {
    if (photos.length === 0) {
      setError(isRtl ? 'يرجى رفع صورة واحدة على الأقل لورقة الطالب.' : 'Upload at least one student sheet photo.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const response = await apiGradeStudentWorksheet({
        lessonTitle: project.title,
        subject: project.subject,
        grade: project.grade,
        language: lang,
        studentName: studentName.trim() || undefined,
        rubricNotes: rubricNotes.trim() || undefined,
        referenceQuestions,
        images: photos.map((p) => ({ mimeType: p.mimeType, base64: p.base64 })),
      });
      setResult(response.grading);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'حدث خطأ أثناء التصحيح بالرؤية الذكية.'
          : 'Failed to grade worksheet.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCopyWhatsapp = async () => {
    if (!result?.whatsappFeedbackDraft) return;
    try {
      await navigator.clipboard.writeText(result.whatsappFeedbackDraft);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handlePrintReport = () => {
    if (!result) return;
    const rowsHtml = result.items
      .map(
        (item) => `
      <div class="card">
        <h2>${escapeExportHtml(item.questionLabel)} — ${item.earnedMarks} / ${item.maxMarks}</h2>
        <p><strong>${isRtl ? 'ملخص إجابة الطالب:' : 'Student Response:'}</strong> ${escapeExportHtml(item.studentAnswerSummary)}</p>
        <p><strong>${isRtl ? 'الملاحظة التربوية:' : 'Feedback:'}</strong> ${escapeExportHtml(item.feedback)}</p>
      </div>`
      )
      .join('');

    const html = buildUnifiedPrintableHtml({
      title: `${isRtl ? 'تقرير تصحيح ورقة عمل' : 'Worksheet Grading Report'} - ${result.studentNameDetected}`,
      lang,
      bodyHtml: `
        <div class="header">
          <div>
            <h1>${escapeExportHtml(project.title)}</h1>
            <div class="meta">${escapeExportHtml(result.studentNameDetected)} · ${escapeExportHtml(project.subject)} · ${result.overallScore}/${result.maxScore} (${result.percentage}%)</div>
          </div>
        </div>
        <div class="card">
          <h2>${isRtl ? 'التقييم العام' : 'Overall Summary'}</h2>
          <p>${escapeExportHtml(result.summaryFeedback)}</p>
          <p><strong>${isRtl ? 'التوصية العلاجية:' : 'Remedial Recommendation:'}</strong> ${escapeExportHtml(result.remedialRecommendation)}</p>
        </div>
        ${rowsHtml}
      `,
    });

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    iframe.contentDocument?.open();
    iframe.contentDocument?.write(html);
    iframe.contentDocument?.close();
    window.setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      window.setTimeout(() => document.body.removeChild(iframe), 1200);
    }, 300);
  };

  const statusMeta = (status: 'correct' | 'partial' | 'incorrect' | 'blank') => {
    if (status === 'correct')
      return {
        label: isRtl ? 'صحيحة' : 'Correct',
        cls: 'text-emerald-700 dark:text-emerald-400',
      };
    if (status === 'partial')
      return {
        label: isRtl ? 'جزئية' : 'Partial',
        cls: 'text-amber-700 dark:text-amber-400',
      };
    if (status === 'blank')
      return {
        label: isRtl ? 'فارغة' : 'Blank',
        cls: 'text-slate-500 dark:text-slate-400',
      };
    return {
      label: isRtl ? 'تحتاج مراجعة' : 'Incorrect',
      cls: 'text-rose-700 dark:text-rose-400',
    };
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-5 bg-slate-950/60 backdrop-blur-xs"
      dir={isRtl ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-label={isRtl ? 'المصحّح الذكي لأوراق العمل المصوّرة' : 'AI Vision Worksheet Grader'}
    >
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-extrabold text-[#0B1F3A] dark:text-white flex items-center gap-2">
              <FileCheck2 className="w-5 h-5 text-[var(--brand-accent-strong)] shrink-0" />
              <span className="truncate">
                {isRtl ? 'التصحيح الذكي لأوراق العمل والاختبارات المصوّرة' : 'AI Vision Worksheet Grader'}
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {project.title} · {project.subject} · {referenceQuestions.length}{' '}
              {isRtl ? 'سؤال مرجعي من بنك الدرس' : 'rubric reference items'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors"
            aria-label={isRtl ? 'إغلاق' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {!result ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0B1F3A] dark:text-slate-200 mb-1">
                    {isRtl ? 'اسم الطالب (اختياري — يُقرأ تلقائياً من الورقة)' : 'Student Name (optional)'}
                  </label>
                  <input
                    type="text"
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder={isRtl ? 'مثال: علي حسين' : 'e.g., Ali Hassan'}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-[#0B1F3A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent-strong)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0B1F3A] dark:text-slate-200 mb-1">
                    {isRtl ? 'ملاحظات سلّم التصحيح (اختياري)' : 'Rubric / Grading Notes (optional)'}
                  </label>
                  <input
                    type="text"
                    value={rubricNotes}
                    onChange={(e) => setRubricNotes(e.target.value)}
                    placeholder={
                      isRtl
                        ? 'مثال: امنح نصف علامة للإجابة القريبة من المعنى'
                        : 'e.g., Award partial credit for sound reasoning'
                    }
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-[#0B1F3A] dark:text-white focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent-strong)]"
                  />
                </div>
              </div>

              {/* Photo Dropzone */}
              <div className="rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-6 text-center">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    void handleSelectFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
                <div className="mx-auto w-12 h-12 rounded-xl bg-[#0B1F3A] text-[#C6A253] flex items-center justify-center mb-3">
                  <Camera className="w-6 h-6" />
                </div>
                <p className="text-sm font-bold text-[#0B1F3A] dark:text-white">
                  {isRtl
                    ? 'صوّر أو ارفع صفحات ورقة عمل الطالب (حتى 4 صور)'
                    : 'Snap or upload up to 4 student worksheet photos'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {isRtl
                    ? 'يدعم الخط اليدوي العربي والإجابات الموضوعية والمقالية مع ربط مباشر بسلّم الدرس.'
                    : 'Supports handwritten & printed answers aligned with your lesson rubric.'}
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132f57] transition-colors"
                  >
                    <Upload className="w-4 h-4 text-[#C6A253]" />
                    <span>{isRtl ? 'اختيار صور الورقة' : 'Select Sheet Photos'}</span>
                  </button>
                </div>
              </div>

              {photos.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {photos.map((photo, idx) => (
                    <div
                      key={photo.id}
                      className="relative rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-100 dark:bg-slate-800"
                    >
                      <img
                        src={photo.previewUrl}
                        alt={photo.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-32 object-cover"
                      />
                      <div className="px-2 py-1.5 flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900">
                        <span className="truncate">
                          {isRtl ? `صفحة ${idx + 1}` : `Page ${idx + 1}`}
                        </span>
                        <button
                          type="button"
                          onClick={() => setPhotos((prev) => prev.filter((p) => p.id !== photo.id))}
                          className="p-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded"
                          aria-label={isRtl ? 'حذف الصورة' : 'Remove photo'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {error && (
                <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}
            </>
          ) : (
            /* Grading Report View */
            <div className="space-y-5">
              {/* Top Score Strip */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
                    {isRtl ? 'نتيجة التصحيح التربوي' : 'Rubric Grading Result'} ·{' '}
                    {result.studentNameDetected}
                  </div>
                  <div className="mt-1 flex items-baseline gap-3">
                    <span className="text-3xl font-black text-[#0B1F3A] dark:text-white tabular-nums">
                      {result.overallScore} / {result.maxScore}
                    </span>
                    <span className="text-lg font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {result.percentage}%
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 mt-2 max-w-2xl leading-relaxed">
                    {result.summaryFeedback}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handlePrintReport}
                    className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-white hover:border-[#C6A253]"
                  >
                    <Printer className="w-4 h-4" />
                    <span>{isRtl ? 'طباعة التقرير' : 'Print Report'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyWhatsapp}
                    className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800"
                  >
                    {copied ? <Check className="w-4 h-4" /> : <ClipboardCopy className="w-4 h-4" />}
                    <span>
                      {copied
                        ? isRtl
                          ? 'تم النسخ!'
                          : 'Copied!'
                        : isRtl
                        ? 'نسخ رسالة وليّ الأمر'
                        : 'Copy Parent Note'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Strengths & Improvements */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-4">
                  <h3 className="text-xs font-extrabold text-emerald-700 dark:text-emerald-400 mb-2">
                    {isRtl ? 'نقاط القوة' : 'Strengths'}
                  </h3>
                  <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-200 list-disc ps-4">
                    {result.strengths.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-4">
                  <h3 className="text-xs font-extrabold text-amber-700 dark:text-amber-400 mb-2">
                    {isRtl ? 'جوانب التطوير والتوصية العلاجية' : 'Growth Areas & Remedial Plan'}
                  </h3>
                  <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-200 list-disc ps-4">
                    {result.areasToImprove.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                  <p className="mt-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100">
                    {result.remedialRecommendation}
                  </p>
                </div>
              </div>

              {/* Per-Question Breakdown */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-extrabold text-[#0B1F3A] dark:text-white">
                  {isRtl ? 'تفاصيل تصحيح الأسئلة' : 'Question-by-Question Breakdown'}
                </h3>
                {result.items.map((item, idx) => {
                  const st = statusMeta(item.status);
                  return (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 p-3.5 bg-white dark:bg-slate-900"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-bold">
                        <span className="text-[#0B1F3A] dark:text-white">{item.questionLabel}</span>
                        <span className={`tabular-nums ${st.cls}`}>
                          {st.label} · {item.earnedMarks}/{item.maxMarks}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5">
                        <span className="font-semibold">
                          {isRtl ? 'إجابة الطالب: ' : 'Answer: '}
                        </span>
                        {item.studentAnswerSummary}
                      </p>
                      <p className="text-xs text-slate-700 dark:text-slate-200 mt-1">
                        <span className="font-semibold">
                          {isRtl ? 'التغذية الراجعة: ' : 'Feedback: '}
                        </span>
                        {item.feedback}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex items-center justify-between gap-3">
          {result ? (
            <button
              type="button"
              onClick={() => {
                setResult(null);
                setPhotos([]);
                setStudentName('');
              }}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-white"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{isRtl ? 'تصحيح ورقة طالب آخر' : 'Grade Another Sheet'}</span>
            </button>
          ) : (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {photos.length}/4 {isRtl ? 'صور مرفوعة' : 'photos uploaded'}
            </span>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800"
            >
              {isRtl ? 'إغلاق' : 'Close'}
            </button>
            {!result && (
              <button
                type="button"
                disabled={loading || photos.length === 0}
                onClick={handleGrade}
                className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-extrabold hover:bg-[#14335e] disabled:opacity-50 transition-colors"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#C6A253]" />
                    <span>{isRtl ? 'جارٍ فحص وتصحيح الورقة...' : 'Grading worksheet...'}</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-[#C6A253]" />
                    <span>{isRtl ? 'ابدأ التصحيح الذكي' : 'Grade Worksheet'}</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
