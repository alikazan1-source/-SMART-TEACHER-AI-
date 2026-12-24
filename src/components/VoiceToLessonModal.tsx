import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  X,
} from 'lucide-react';
import type { AppLanguage } from '../types/lesson';
import {
  apiGenerateVoiceLessonBlueprint,
  type VoiceLessonBlueprintClient,
} from '../services/apiClient';

interface VoiceToLessonModalProps {
  open: boolean;
  lang: AppLanguage;
  onClose: () => void;
  onCreateFromBlueprint: (blueprint: VoiceLessonBlueprintClient) => Promise<void> | void;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

export const VoiceToLessonModal: React.FC<VoiceToLessonModalProps> = ({
  open,
  lang,
  onClose,
  onCreateFromBlueprint,
}) => {
  const isRtl = lang === 'ar';
  const [transcript, setTranscript] = useState('');
  const [interim, setInterim] = useState('');
  const [preferredSubject, setPreferredSubject] = useState('');
  const [preferredGrade, setPreferredGrade] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [blueprint, setBlueprint] = useState<VoiceLessonBlueprintClient | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const speechSupported =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { SpeechRecognition?: SpeechRecognitionCtor; webkitSpeechRecognition?: SpeechRecognitionCtor }).SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: SpeechRecognitionCtor }).webkitSpeechRecognition
    );

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore stop errors
      }
    };
  }, []);

  if (!open) return null;

  const stopListening = () => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    setIsListening(false);
    setInterim('');
  };

  const toggleListening = () => {
    if (isListening) {
      stopListening();
      return;
    }
    setError('');
    const w = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      setError(
        isRtl
          ? 'المتصفح الحالي لا يدعم الإملاء الصوتي المباشر؛ يمكنك كتابة أو لصق ملاحظاتك أدناه.'
          : 'Voice dictation is not supported in this browser; please type or paste your notes below.'
      );
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = isRtl ? 'ar-SA' : 'en-US';
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (event) => {
        let finalChunk = '';
        let interimChunk = '';
        for (let i = 0; i < event.results.length; i++) {
          const item = event.results[i];
          if (item.isFinal) {
            finalChunk += item[0].transcript + ' ';
          } else {
            interimChunk += item[0].transcript;
          }
        }
        if (finalChunk.trim()) {
          setTranscript((prev) => `${prev ? prev.trim() + ' ' : ''}${finalChunk.trim()}`);
        }
        setInterim(interimChunk);
      };
      rec.onerror = (ev) => {
        if (ev.error === 'not-allowed') {
          setError(isRtl ? 'يرجى السماح بصلاحية الميكروفون في المتصفح.' : 'Please allow microphone access.');
        } else {
          setError(isRtl ? 'توقف الإملاء الصوتي مؤقتاً. يمكنك استئنافه أو التعديل يدوياً.' : 'Voice capture paused.');
        }
        setIsListening(false);
      };
      rec.onend = () => {
        setIsListening(false);
        setInterim('');
      };
      recognitionRef.current = rec;
      rec.start();
      setIsListening(true);
    } catch {
      setError(isRtl ? 'تعذّر تشغيل الميكروفون.' : 'Could not start microphone.');
    }
  };

  const handleGenerate = async () => {
    stopListening();
    const combined = `${transcript} ${interim}`.trim();
    if (combined.length < 10) {
      setError(
        isRtl
          ? 'تحدّث أو اكتب فكرة الدرس (جملة واضحة على الأقل) لنحوّلها إلى خطة منظّمة.'
          : 'Speak or type at least a sentence describing your lesson.'
      );
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await apiGenerateVoiceLessonBlueprint({
        transcript: combined,
        language: lang,
        preferredSubject: preferredSubject.trim() || undefined,
        preferredGrade: preferredGrade.trim() || undefined,
      });
      setBlueprint(res.blueprint);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذّر بناء مسودة الدرس من الإملاء الصوتي.'
          : 'Could not generate blueprint from voice notes.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCommitLesson = async () => {
    if (!blueprint) return;
    setCreating(true);
    try {
      await onCreateFromBlueprint(blueprint);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : isRtl ? 'تعذّر إنشاء الدرس.' : 'Failed to create lesson.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-5 bg-slate-950/60 backdrop-blur-xs"
      dir={isRtl ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-label={isRtl ? 'التحضير الصوتي السريع للدرس' : 'Voice-to-Lesson Quick Prep'}
    >
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-extrabold text-[#0B1F3A] dark:text-white flex items-center gap-2">
              <Mic className="w-5 h-5 text-[var(--brand-accent-strong)] shrink-0" />
              <span>{isRtl ? 'التحضير الصوتي السريع (إملاء فكرة الدرس)' : 'Voice-to-Lesson Quick Prep'}</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isRtl
                ? 'أملِ فكرة درسك وأهدافه بصوتك وسنحوّلها فوراً إلى مسودة درس نشط جاهزة.'
                : 'Dictate your lesson ideas aloud and convert them into a structured lesson draft instantly.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              stopListening();
              onClose();
            }}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white"
            aria-label={isRtl ? 'إغلاق' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {!blueprint ? (
            <>
              <div className="flex flex-col sm:flex-row items-center gap-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-4">
                <button
                  type="button"
                  onClick={toggleListening}
                  className={`w-16 h-16 rounded-2xl flex items-center justify-center shrink-0 transition-transform active:scale-95 ${
                    isListening
                      ? 'bg-rose-600 text-white shadow-lg'
                      : 'bg-[#0B1F3A] text-[#C6A253] hover:bg-[#132f57]'
                  }`}
                  aria-label={isListening ? (isRtl ? 'إيقاف التسجيل' : 'Stop recording') : isRtl ? 'بدء الإملاء الصوتي' : 'Start voice dictation'}
                >
                  {isListening ? <MicOff className="w-7 h-7" /> : <Mic className="w-7 h-7" />}
                </button>
                <div className="flex-1 text-center sm:text-start">
                  <div className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                    {isListening
                      ? isRtl
                        ? 'جارٍ الاستماع الآن... تحدّث بعفوية عن درسك'
                        : 'Listening live... speak naturally about your lesson'
                      : speechSupported
                      ? isRtl
                        ? 'اضغط على زر الميكروفون وابدأ الإملاء بالعربية'
                        : 'Tap the microphone button and start dictating'
                      : isRtl
                      ? 'اكتب أفكار درسك السريعة أدناه'
                      : 'Type your quick lesson thoughts below'}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {isRtl
                      ? 'مثال: «أريد درساً للصف السادس حول برّ الوالدين مدته 45 دقيقة يبدأ بقصة قصيرة ونشاط مجموعات و3 أسئلة تقويمية».'
                      : 'Example: "Grade 6 lesson on honesty, 45 minutes, starting with a short dilemma, group discussion, and 3 exit questions."'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={preferredSubject}
                  onChange={(e) => setPreferredSubject(e.target.value)}
                  placeholder={isRtl ? 'المادة (اختياري — مثال: التربية الدينية)' : 'Subject (optional)'}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-xs sm:text-sm text-[#0B1F3A] dark:text-white"
                />
                <input
                  type="text"
                  value={preferredGrade}
                  onChange={(e) => setPreferredGrade(e.target.value)}
                  placeholder={isRtl ? 'الصف (اختياري — مثال: الصف السادس)' : 'Grade (optional)'}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-xs sm:text-sm text-[#0B1F3A] dark:text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0B1F3A] dark:text-slate-200 mb-1.5">
                  {isRtl ? 'النص المُملَى (قابل للتعديل الفوري)' : 'Dictated Notes (editable)'}
                </label>
                <textarea
                  rows={5}
                  value={transcript + (interim ? ` ${interim}` : '')}
                  onChange={(e) => {
                    setInterim('');
                    setTranscript(e.target.value);
                  }}
                  placeholder={
                    isRtl
                      ? 'سيظهر كلامك هنا مباشرة، ويمكنك تعديله أو إضافة نقاط أخرى...'
                      : 'Your dictated speech appears here and can be edited freely...'
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-3.5 text-sm text-[#0B1F3A] dark:text-white leading-relaxed focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent-strong)]"
                />
              </div>

              {error && (
                <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}
            </>
          ) : (
            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/50 p-4">
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {blueprint.suggestedSubject} · {blueprint.suggestedGrade} ·{' '}
                  <span className="tabular-nums">{blueprint.durationMinutes}</span>{' '}
                  {isRtl ? 'دقيقة' : 'min'}
                </div>
                <h3 className="text-base font-black text-[#0B1F3A] dark:text-white mt-1">
                  {blueprint.suggestedTitle}
                </h3>
                <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 mt-2 leading-relaxed">
                  {blueprint.summary}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-4">
                  <h4 className="text-xs font-extrabold text-[#0B1F3A] dark:text-white mb-2">
                    {isRtl ? 'الأهداف المقترحة' : 'Suggested Objectives'}
                  </h4>
                  <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-200 list-disc ps-4">
                    {blueprint.objectives.map((o, idx) => (
                      <li key={idx}>{o}</li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-4">
                  <h4 className="text-xs font-extrabold text-[#0B1F3A] dark:text-white mb-2">
                    {isRtl ? 'التمهيد ومراحل التدريس' : 'Warm-up & Active Steps'}
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mb-2">
                    <strong>{isRtl ? 'التمهيد: ' : 'Warm-up: '}</strong>
                    {blueprint.warmupIdea}
                  </p>
                  <ol className="space-y-1 text-xs text-slate-700 dark:text-slate-200 list-decimal ps-4">
                    {blueprint.teachingSteps.map((st, idx) => (
                      <li key={idx}>
                        <span className="font-bold">{st.stepTitle}</span> ({st.minutes}{' '}
                        {isRtl ? 'د' : 'm'}): {st.description}
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-2">
          {blueprint ? (
            <button
              type="button"
              onClick={() => setBlueprint(null)}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-white"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{isRtl ? 'تعديل الإملاء' : 'Edit Notes'}</span>
            </button>
          ) : (
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {transcript.trim().length} {isRtl ? 'حرف' : 'chars'}
            </span>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                stopListening();
                onClose();
              }}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300"
            >
              {isRtl ? 'إلغاء' : 'Cancel'}
            </button>
            {!blueprint ? (
              <button
                type="button"
                disabled={loading || transcript.trim().length < 10}
                onClick={handleGenerate}
                className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-extrabold hover:bg-[#132f57] disabled:opacity-50"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#C6A253]" />
                    <span>{isRtl ? 'جارٍ صياغة مسودة الدرس...' : 'Drafting lesson...'}</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-[#C6A253]" />
                    <span>{isRtl ? 'تحويل إلى مسودة درس' : 'Build Lesson Draft'}</span>
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                disabled={creating}
                onClick={handleCommitLesson}
                className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-extrabold hover:bg-[#132f57] disabled:opacity-50"
              >
                {creating ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#C6A253]" />
                ) : isRtl ? (
                  <ArrowLeft className="w-4 h-4 text-[#C6A253]" />
                ) : (
                  <ArrowRight className="w-4 h-4 text-[#C6A253]" />
                )}
                <span>{isRtl ? 'فتح في مساحة الدرس الآن' : 'Open as Lesson Project'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
