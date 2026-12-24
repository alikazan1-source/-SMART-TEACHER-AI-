import React, { useState } from 'react';
import {
  Accessibility,
  Check,
  ClipboardCopy,
  Layers,
  Loader2,
  Printer,
  RefreshCw,
  X,
} from 'lucide-react';
import type { AppLanguage, LessonProject } from '../types/lesson';
import {
  apiDifferentiateLesson,
  type DifferentiatedTrackClient,
  type DifferentiationResponse,
} from '../services/apiClient';
import {
  buildUnifiedPrintableHtml,
  escapeExportHtml,
} from '../services/exporters/unifiedExportKit';

interface DifferentiationAdapterModalProps {
  open: boolean;
  project: LessonProject;
  lang: AppLanguage;
  onClose: () => void;
}

export const DifferentiationAdapterModal: React.FC<DifferentiationAdapterModalProps> = ({
  open,
  project,
  lang,
  onClose,
}) => {
  const isRtl = lang === 'ar';
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState<DifferentiationResponse['differentiation'] | null>(null);
  const [activeTier, setActiveTier] = useState<'support' | 'standard' | 'enrichment'>('support');
  const [dyslexiaMode, setDyslexiaMode] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const handleGenerate = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiDifferentiateLesson({
        title: project.title,
        subject: project.subject,
        grade: project.grade,
        language: lang,
        summary: project.analysis?.summary || project.lessonPlan?.objectives?.map((o) => o.text).join(' — ') || project.title,
        objectives: (project.lessonPlan?.objectives || []).map((o) => o.text).filter(Boolean),
        keyConcepts: (project.analysis?.concepts || [])
          .map((c) => c.term)
          .filter(Boolean),
      });
      setData(res.differentiation);
      if (res.differentiation.tracks.length > 0) {
        setActiveTier(res.differentiation.tracks[0].tier);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذّر توليد مسارات التمايز التربوي.'
          : 'Failed to generate differentiated tracks.'
      );
    } finally {
      setLoading(false);
    }
  };

  const selectedTrack: DifferentiatedTrackClient | undefined =
    data?.tracks.find((t) => t.tier === activeTier) || data?.tracks[0];

  const tierLabel = (tier: 'support' | 'standard' | 'enrichment') => {
    if (tier === 'support') return isRtl ? 'دعم ميسّر' : 'Support Track';
    if (tier === 'standard') return isRtl ? 'المستوى القياسي' : 'Standard Track';
    return isRtl ? 'إثراء للمتفوقين' : 'Enrichment Track';
  };

  const handlePrintTrack = (track: DifferentiatedTrackClient) => {
    const html = buildUnifiedPrintableHtml({
      title: `${project.title} - ${track.title}`,
      lang,
      dyslexiaFriendly: dyslexiaMode || track.tier === 'support',
      bodyHtml: `
        <div class="header">
          <div>
            <h1>${escapeExportHtml(project.title)} — ${escapeExportHtml(track.title)}</h1>
            <div class="meta">${escapeExportHtml(project.subject)} ${project.grade ? `· ${escapeExportHtml(project.grade)}` : ''} · ${escapeExportHtml(track.targetAudience)}</div>
          </div>
        </div>
        <div class="card">
          <h2>${isRtl ? 'الشرح المكيّف' : 'Adapted Explanation'}</h2>
          <p>${escapeExportHtml(track.simplifiedExplanation)}</p>
        </div>
        <div class="card">
          <h2>${isRtl ? 'الأهداف التعليمية' : 'Learning Objectives'}</h2>
          <ul>${track.adaptedObjectives.map((o) => `<li>${escapeExportHtml(o)}</li>`).join('')}</ul>
        </div>
        <div class="card">
          <h2>${isRtl ? 'النشاط الصفي المكيّف' : 'Classroom Activity'}</h2>
          <p>${escapeExportHtml(track.classroomActivity)}</p>
        </div>
        <div class="card">
          <h2>${isRtl ? 'تدريبات الطالب' : 'Student Practice'}</h2>
          <ol>${track.practiceQuestions
            .map(
              (q) =>
                `<li><strong>${escapeExportHtml(q.question)}</strong><br/><em>${isRtl ? 'تلميح:' : 'Hint:'} ${escapeExportHtml(q.hint)}</em></li>`
            )
            .join('')}</ol>
        </div>
      `,
    });

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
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

  const handleCopyTrack = async (track: DifferentiatedTrackClient) => {
    const text = [
      `${project.title} — ${track.title}`,
      track.simplifiedExplanation,
      '',
      ...(track.adaptedObjectives || []).map((o) => `- ${o}`),
      '',
      `${isRtl ? 'النشاط:' : 'Activity:'} ${track.classroomActivity}`,
      '',
      ...(track.practiceQuestions || []).map((q, i) => `${i + 1}. ${q.question} (${q.hint})`),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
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
      aria-label={isRtl ? 'مساعد التمايز التربوي وذوي الاحتياجات' : 'Differentiation & Accessibility Adapter'}
    >
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-extrabold text-[#0B1F3A] dark:text-white flex items-center gap-2">
              <Layers className="w-5 h-5 text-[var(--brand-accent-strong)] shrink-0" />
              <span className="truncate">
                {isRtl ? 'مساعد التمايز التربوي (3 مستويات + قراءة ميسّرة)' : '3-Tier Differentiation & Accessibility Adapter'}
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
          {!data ? (
            <div className="py-10 text-center max-w-xl mx-auto space-y-4">
              <div className="mx-auto w-14 h-14 rounded-2xl bg-[#0B1F3A] text-[#C6A253] flex items-center justify-center">
                <Layers className="w-7 h-7" />
              </div>
              <h3 className="text-base font-extrabold text-[#0B1F3A] dark:text-white">
                {isRtl
                  ? 'كيّف درسك لثلاث فئات من المتعلمين بضغطة زر'
                  : 'Adapt this lesson into 3 differentiated tiers in one click'}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {isRtl
                  ? 'يولّد النظام ثلاثة مسارات متكاملة للدرس نفسه: مسار دعم ميسّر بأسطر واضحة وتلميحات، المسار القياسي، ومسار إثراء وتحدٍّ للمتفوقين، جاهزة للطباعة أو التوزيع الفوري.'
                  : 'Generates Support, Standard, and Enrichment versions of this lesson with tailored objectives, activities, practice prompts, and dyslexia-friendly printing.'}
              </p>
              {error && (
                <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-xs font-semibold text-rose-700 dark:text-rose-300">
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
                    <span>{isRtl ? 'جارٍ إعداد المسارات الثلاثة...' : 'Building 3 tracks...'}</span>
                  </>
                ) : (
                  <span>{isRtl ? 'توليد مسارات التمايز الثلاثة' : 'Generate 3 Differentiated Tracks'}</span>
                )}
              </button>
            </div>
          ) : (
            <>
              {/* Track Switcher + Dyslexia Reading Toggle */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                  {(['support', 'standard', 'enrichment'] as const).map((tier) => (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => setActiveTier(tier)}
                      className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                        activeTier === tier
                          ? 'bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
                      }`}
                    >
                      {tierLabel(tier)}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setDyslexiaMode((v) => !v)}
                  className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors ${
                    dyslexiaMode
                      ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Accessibility className="w-4 h-4" />
                  <span>{isRtl ? 'معاينة القراءة الميسّرة' : 'Dyslexia-Friendly View'}</span>
                </button>
              </div>

              {selectedTrack && (
                <div
                  className={`space-y-4 ${
                    dyslexiaMode ? 'text-base leading-[2.05] tracking-wide' : 'text-sm leading-relaxed'
                  }`}
                >
                  <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 p-4">
                    <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      {selectedTrack.title} · {selectedTrack.targetAudience}
                    </div>
                    <p className="mt-2 text-[#0B1F3A] dark:text-slate-100">
                      {selectedTrack.simplifiedExplanation}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-4">
                      <h4 className="text-xs font-extrabold text-[#0B1F3A] dark:text-white mb-2">
                        {isRtl ? 'الأهداف المكيّفة' : 'Adapted Objectives'}
                      </h4>
                      <ul className="space-y-1.5 list-disc ps-4 text-slate-700 dark:text-slate-200">
                        {selectedTrack.adaptedObjectives.map((obj, idx) => (
                          <li key={idx}>{obj}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-4">
                      <h4 className="text-xs font-extrabold text-[#0B1F3A] dark:text-white mb-2">
                        {isRtl ? 'النشاط الصفي وسقالات الدعم' : 'Activity & Scaffolds'}
                      </h4>
                      <p className="text-slate-700 dark:text-slate-200">
                        {selectedTrack.classroomActivity}
                      </p>
                      <ul className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1 text-xs text-slate-600 dark:text-slate-300 list-disc ps-4">
                        {selectedTrack.scaffoldTips.map((tip, i) => (
                          <li key={i}>{tip}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3">
                    <h4 className="text-xs font-extrabold text-[#0B1F3A] dark:text-white">
                      {isRtl ? 'تدريبات هذا المسار' : 'Track Practice Prompts'}
                    </h4>
                    {selectedTrack.practiceQuestions.map((q, idx) => (
                      <div
                        key={idx}
                        className="pb-3 border-b last:border-b-0 last:pb-0 border-slate-100 dark:border-slate-800"
                      >
                        <p className="font-bold text-[#0B1F3A] dark:text-white">
                          {idx + 1}. {q.question}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                          {isRtl ? 'تلميح للطالب:' : 'Student Hint:'} {q.hint}
                        </p>
                        <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-0.5">
                          {isRtl ? 'الإجابة المتوقعة:' : 'Expected Answer:'} {q.expectedAnswer}
                        </p>
                      </div>
                    ))}
                  </div>

                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isRtl ? 'ملاحظة الإتاحة:' : 'Accessibility Note:'} {selectedTrack.accessibilityNote}
                  </p>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-2">
          {data && selectedTrack ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handlePrintTrack(selectedTrack)}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#14335e]"
              >
                <Printer className="w-4 h-4 text-[#C6A253]" />
                <span>{isRtl ? 'طباعة ورقة هذا المسار' : 'Print Track Sheet'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleCopyTrack(selectedTrack)}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-white"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <ClipboardCopy className="w-4 h-4" />}
                <span>{copied ? (isRtl ? 'تم النسخ' : 'Copied') : isRtl ? 'نسخ النص' : 'Copy Text'}</span>
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={handleGenerate}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>{isRtl ? 'إعادة التوليد' : 'Regenerate'}</span>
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
