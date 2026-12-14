import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Clock,
  CopyPlus,
  GraduationCap,
  Layers,
  Loader2,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import {
  CURRICULUM_STAGES,
  SEMESTERS_LIST,
  getGradesForStage,
  inferStageId,
} from '../data/curriculumTaxonomy';
import {
  AdaptMode,
  buildAiAdaptedProject,
  buildInstantlyAdaptedProject,
} from '../services/lessonAdaptService';
import { createProjectInCloud } from '../services/projectService';
import { stripAdaptedTitleSuffix } from '../utils/officialPrepHelper';
import type { AppLanguage, LessonProject } from '../types/lesson';

interface DuplicateAdaptModalProps {
  isOpen: boolean;
  onClose: () => void;
  sourceProject: LessonProject;
  language: AppLanguage;
  ownerId: string;
  isDemoMode: boolean;
  onCreated: (newProject: LessonProject) => void;
}

const DURATION_PRESETS = [25, 35, 45, 60];

const STUDENT_LEVELS_AR = ['مبتدئ', 'متوسط', 'متقدم'];
const STUDENT_LEVELS_EN = ['Beginner', 'Intermediate', 'Advanced'];

const TEACHING_STYLES_AR = [
  'التعلم النشط',
  'الاستقصاء والاكتشاف',
  'الحوار والمناقشة',
  'التعلم التعاوني',
  'التدريس المباشر المبسّط',
];

const TEACHING_STYLES_EN = [
  'Active Learning',
  'Inquiry & Discovery',
  'Dialogue & Discussion',
  'Cooperative Learning',
  'Simplified Direct Instruction',
];

export const DuplicateAdaptModal: React.FC<DuplicateAdaptModalProps> = ({
  isOpen,
  onClose,
  sourceProject,
  language,
  ownerId,
  isDemoMode,
  onCreated,
}) => {
  const isRtl = language === 'ar';

  const initialStageLabel = useMemo(() => {
    const inferred = inferStageId(sourceProject.stage, sourceProject.grade);
    const match = CURRICULUM_STAGES.find((s) => s.id === inferred);
    if (match) return isRtl ? match.labelAr : match.labelEn;
    return isRtl ? CURRICULUM_STAGES[1].labelAr : CURRICULUM_STAGES[1].labelEn;
  }, [sourceProject.stage, sourceProject.grade, isRtl]);

  const [mode, setMode] = useState<AdaptMode>('instant');
  const [title, setTitle] = useState('');
  const [stage, setStage] = useState(initialStageLabel);
  const [grade, setGrade] = useState(sourceProject.grade || '');
  const [semester, setSemester] = useState(
    sourceProject.semester || (isRtl ? SEMESTERS_LIST[0].labelAr : SEMESTERS_LIST[0].labelEn)
  );
  const [durationMinutes, setDurationMinutes] = useState<number>(sourceProject.durationMinutes || 35);
  const [studentLevel, setStudentLevel] = useState<string>(
    sourceProject.studentLevel || (isRtl ? 'متوسط' : 'Intermediate')
  );
  const [teachingStyle, setTeachingStyle] = useState<string>(
    sourceProject.teachingStyle || (isRtl ? TEACHING_STYLES_AR[0] : TEACHING_STYLES_EN[0])
  );
  const [requestedSlides, setRequestedSlides] = useState<number>(
    sourceProject.presentation?.slides?.length || sourceProject.requestedSlides || 10
  );
  const [adaptationNote, setAdaptationNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const stageGrades = useMemo(() => getGradesForStage(stage, isRtl), [stage, isRtl]);

  // Reset fields whenever the modal opens for a source project
  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setIsSubmitting(false);
    setMode('instant');
    setStage(initialStageLabel);
    const initialGrades = getGradesForStage(initialStageLabel, isRtl);
    const matchedGrade =
      initialGrades.find((g) => g === sourceProject.grade) ||
      sourceProject.grade ||
      initialGrades[0] ||
      '';
    setGrade(matchedGrade);
    setSemester(
      sourceProject.semester || (isRtl ? SEMESTERS_LIST[0].labelAr : SEMESTERS_LIST[0].labelEn)
    );
    setDurationMinutes(sourceProject.durationMinutes || 35);
    setStudentLevel(sourceProject.studentLevel || (isRtl ? 'متوسط' : 'Intermediate'));
    setTeachingStyle(
      sourceProject.teachingStyle || (isRtl ? TEACHING_STYLES_AR[0] : TEACHING_STYLES_EN[0])
    );
    setRequestedSlides(
      sourceProject.presentation?.slides?.length || sourceProject.requestedSlides || 10
    );
    setAdaptationNote('');
    setTitle(stripAdaptedTitleSuffix(sourceProject.title));
  }, [isOpen, sourceProject, initialStageLabel, isRtl]);

  // Keep grade aligned when stage changes
  const handleStageChange = (nextStage: string) => {
    setStage(nextStage);
    const nextGrades = getGradesForStage(nextStage, isRtl);
    if (nextGrades.length > 0 && !nextGrades.includes(grade)) {
      setGrade(nextGrades[0]);
    }
  };

  if (!isOpen) return null;

  const canUseAi = !isDemoMode && ownerId !== 'demo';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const safeTitle = title.trim();
    if (!safeTitle) {
      setErrorMsg(isRtl ? 'يرجى إدخال عنوان للدرس المُكيّف.' : 'Please enter a title for the adapted lesson.');
      return;
    }

    if (mode === 'ai' && !canUseAi) {
      setErrorMsg(
        isRtl
          ? 'التكييف الذكي بالذكاء الاصطناعي يتطلب تسجيل الدخول بحساب معلّم. يمكنك استخدام «الاستنساخ الفوري» مجانًا الآن.'
          : 'AI Smart Adapt requires signing in with a teacher account. You can use Instant Duplicate now.'
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const params = {
        title: safeTitle,
        stage,
        grade,
        semester,
        durationMinutes: Math.min(240, Math.max(10, Math.round(durationMinutes || 35))),
        studentLevel,
        requestedSlides: Math.min(40, Math.max(4, Math.round(requestedSlides || 10))),
        teachingStyle,
        adaptationNote: adaptationNote.trim() || undefined,
      };

      const newProject =
        mode === 'ai'
          ? await buildAiAdaptedProject(sourceProject, params, ownerId)
          : buildInstantlyAdaptedProject(sourceProject, params, ownerId);

      if (canUseAi) {
        await createProjectInCloud(newProject);
      }

      onCreated(newProject);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isRtl
            ? 'تعذر استنساخ الدرس وتكييفه. يرجى المحاولة مرة أخرى.'
            : 'Failed to duplicate and adapt the lesson. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const DirArrow = isRtl ? ArrowLeft : ArrowRight;
  const studentLevels = isRtl ? STUDENT_LEVELS_AR : STUDENT_LEVELS_EN;
  const teachingStyles = isRtl ? TEACHING_STYLES_AR : TEACHING_STYLES_EN;

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 dark:bg-slate-950/80 backdrop-blur-xs p-3 sm:p-5 overflow-y-auto"
    >
      <div className="w-full max-w-2xl bg-[#FAFAF8] dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden my-auto">
        {/* Header */}
        <div className="bg-[#0B1F3A] text-white px-5 py-4 flex items-center justify-between gap-3 border-b-2 border-[#C6A253]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#C6A253]/20 border border-[#C6A253]/40 flex items-center justify-center text-[#E5C97B] shrink-0">
              <CopyPlus className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-extrabold tracking-tight truncate">
                {isRtl ? 'استنساخ الدرس وتكييفه لمستوى آخر' : 'Duplicate & Adapt Lesson'}
              </h2>
              <p className="text-xs text-slate-300 truncate">
                {isRtl
                  ? `إعادة استخدام «${sourceProject.title}» دون إعادة رفع صفحات الكتاب`
                  : `Reuse "${sourceProject.title}" without re-uploading textbook pages`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label={isRtl ? 'إغلاق' : 'Close'}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Comparison Summary Strip */}
        <div className="bg-slate-100/90 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
            <span className="font-bold text-slate-800 dark:text-slate-100">{isRtl ? 'الأصل:' : 'Original:'}</span>
            <span>{sourceProject.grade || sourceProject.stage || '—'}</span>
            <span className="text-slate-400 dark:text-slate-500">•</span>
            <span className="tabular-nums font-semibold">
              {sourceProject.durationMinutes} {isRtl ? 'دقيقة' : 'min'}
            </span>
          </div>
          <div className="flex items-center gap-2 text-[#0B1F3A] dark:text-slate-100 font-bold">
            <DirArrow className="w-3.5 h-3.5 text-[#C6A253]" />
            <span>{grade || stage}</span>
            <span className="text-slate-400 dark:text-slate-500">•</span>
            <span className="tabular-nums text-[#9A7422] dark:text-[#E5C97B]">
              {durationMinutes} {isRtl ? 'دقيقة' : 'min'}
            </span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          {/* Mode Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setMode('instant')}
              disabled={isSubmitting}
              className={`text-start p-3.5 rounded-lg border-2 transition ${
                mode === 'instant'
                  ? 'border-[#0B1F3A] dark:border-[#C6A253] bg-white dark:bg-slate-800 shadow-xs'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 hover:border-slate-300 dark:hover:border-slate-600'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="inline-flex items-center gap-1.5 font-extrabold text-sm text-[#0B1F3A] dark:text-slate-100">
                  <Zap className="w-4 h-4 text-[#C6A253]" />
                  {isRtl ? 'استنساخ فوري وموازنة الوقت' : 'Instant Duplicate & Re-time'}
                </span>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                  {isRtl ? 'فوري' : 'Instant'}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {isRtl
                  ? 'يحافظ على نفس النصوص والشرائح والأسئلة، ويحدّث الصف والفصل ويعيد توزيع دقائق التحضير والجدول الزمني تلقائيًا.'
                  : 'Keeps all slides, citations, and questions intact while updating metadata and proportionally rescaling all lesson minutes.'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => canUseAi && setMode('ai')}
              disabled={isSubmitting || !canUseAi}
              className={`text-start p-3.5 rounded-lg border-2 transition ${
                mode === 'ai'
                  ? 'border-[#C6A253] bg-[#FFFDF7] dark:bg-amber-950/25 shadow-xs'
                  : !canUseAi
                    ? 'border-slate-200 dark:border-slate-700 bg-slate-100/70 dark:bg-slate-800/40 opacity-65 cursor-not-allowed'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 hover:border-slate-300 dark:hover:border-slate-600'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="inline-flex items-center gap-1.5 font-extrabold text-sm text-[#0B1F3A] dark:text-slate-100">
                  <Sparkles className="w-4 h-4 text-[#C6A253]" />
                  {isRtl ? 'تكييف ذكي بالذكاء الاصطناعي' : 'AI Smart Adapt'}
                </span>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-[#0B1F3A]/8 dark:bg-slate-700/80 text-[#0B1F3A] dark:text-slate-200 border border-[#0B1F3A]/15 dark:border-slate-600">
                  {canUseAi ? (isRtl ? 'إعادة صياغة' : 'AI Rewrite') : isRtl ? 'للحسابات' : 'Sign in'}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {isRtl
                  ? 'يعيد صياغة الأهداف والأنشطة والشرائح والأسئلة لتناسب الصف ومستوى الطلبة الجديد انطلاقًا من تحليل الكتاب المحفوظ.'
                  : 'Rewrites objectives, activities, slides, and questions for the target grade and student level from the saved source analysis.'}
              </p>
            </button>
          </div>

          {/* New Lesson Title */}
          <div>
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
              {isRtl ? 'عنوان النسخة الجديدة من الدرس' : 'New Adapted Lesson Title'}
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={180}
              required
              disabled={isSubmitting}
              className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-300 dark:border-slate-600 rounded-lg focus:outline-none focus:border-[#0B1F3A] dark:focus:border-[#C6A253] focus:ring-2 focus:ring-[#0B1F3A]/10 dark:focus:ring-[#C6A253]/20"
              placeholder={isRtl ? 'مثال: الصدق والأمانة — الصف السادس' : 'e.g. Honesty & Trust — Grade 6'}
            />
          </div>

          {/* Stage / Grade / Semester Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="flex items-center gap-1 text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                <GraduationCap className="w-3.5 h-3.5 text-[#C6A253]" />
                {isRtl ? 'المرحلة الدراسية' : 'Stage'}
              </label>
              <select
                value={stage}
                onChange={(e) => handleStageChange(e.target.value)}
                disabled={isSubmitting}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-600 rounded-lg focus:outline-none focus:border-[#0B1F3A] dark:focus:border-[#C6A253]"
              >
                {CURRICULUM_STAGES.map((s) => {
                  const label = isRtl ? s.labelAr : s.labelEn;
                  return (
                    <option key={s.id} value={label}>
                      {label}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                {isRtl ? 'الصف المستهدف' : 'Target Grade'}
              </label>
              <select
                value={grade}
                onChange={(e) => setGrade(e.target.value)}
                disabled={isSubmitting}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-600 rounded-lg focus:outline-none focus:border-[#0B1F3A] dark:focus:border-[#C6A253]"
              >
                {stageGrades.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                {isRtl ? 'الفصل الدراسي' : 'Semester'}
              </label>
              <select
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                disabled={isSubmitting}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-600 rounded-lg focus:outline-none focus:border-[#0B1F3A] dark:focus:border-[#C6A253]"
              >
                {SEMESTERS_LIST.map((sem) => {
                  const label = isRtl ? sem.labelAr : sem.labelEn;
                  return (
                    <option key={sem.id} value={label}>
                      {label}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          {/* Duration & Student Level */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="flex items-center gap-1 text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                <Clock className="w-3.5 h-3.5 text-[#C6A253]" />
                {isRtl ? 'مدة الحصة الجديدة (بالدقائق)' : 'Target Class Duration (min)'}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={10}
                  max={180}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value) || 35)}
                  disabled={isSubmitting}
                  className="w-24 px-3 py-2 text-sm tabular-nums font-bold bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-600 rounded-lg focus:outline-none focus:border-[#0B1F3A] dark:focus:border-[#C6A253]"
                />
                <div className="flex items-center gap-1 flex-wrap">
                  {DURATION_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setDurationMinutes(preset)}
                      disabled={isSubmitting}
                      className={`px-2.5 py-1.5 text-xs font-bold tabular-nums rounded-md border transition ${
                        durationMinutes === preset
                          ? 'bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-[#0B1F3A] border-[#0B1F3A] dark:border-[#C6A253]'
                          : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600 hover:border-[#0B1F3A] dark:hover:border-[#C6A253]'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                {isRtl ? 'مستوى الطلبة المستهدف' : 'Target Student Level'}
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {studentLevels.map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setStudentLevel(lvl)}
                    disabled={isSubmitting}
                    className={`py-2 px-2 text-xs font-bold rounded-lg border transition ${
                      studentLevel === lvl
                        ? 'bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-[#0B1F3A] border-[#0B1F3A] dark:border-[#C6A253]'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600 hover:border-[#0B1F3A] dark:hover:border-[#C6A253]'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Extra AI Controls */}
          {mode === 'ai' && (
            <div className="p-3.5 rounded-lg bg-[#FFFDF7] dark:bg-amber-950/20 border border-[#C6A253]/45 dark:border-[#C6A253]/40 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="flex items-center gap-1 text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                    <Layers className="w-3.5 h-3.5 text-[#C6A253]" />
                    {isRtl ? 'عدد الشرائح المطلوبة' : 'Requested Slides'}
                  </label>
                  <input
                    type="number"
                    min={4}
                    max={30}
                    value={requestedSlides}
                    onChange={(e) => setRequestedSlides(Number(e.target.value) || 10)}
                    disabled={isSubmitting}
                    className="w-full px-3 py-2 text-sm tabular-nums bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-600 rounded-lg focus:outline-none focus:border-[#0B1F3A] dark:focus:border-[#C6A253]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                    {isRtl ? 'أسلوب التدريس' : 'Teaching Style'}
                  </label>
                  <select
                    value={teachingStyle}
                    onChange={(e) => setTeachingStyle(e.target.value)}
                    disabled={isSubmitting}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-600 rounded-lg focus:outline-none focus:border-[#0B1F3A] dark:focus:border-[#C6A253]"
                  >
                    {teachingStyles.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                  {isRtl
                    ? 'توجيه إضافي للتكييف (اختياري)'
                    : 'Additional Adaptation Instruction (Optional)'}
                </label>
                <textarea
                  rows={2}
                  value={adaptationNote}
                  onChange={(e) => setAdaptationNote(e.target.value)}
                  disabled={isSubmitting}
                  maxLength={500}
                  placeholder={
                    isRtl
                      ? 'مثال: بسّط اللغة لتناسب الصف السادس، وأضف نشاطًا جماعيًا قصيرًا يناسب حصة 25 دقيقة...'
                      : 'e.g. Simplify vocabulary for Grade 6 and add a short group activity for a 25-minute period...'
                  }
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-300 dark:border-slate-600 rounded-lg focus:outline-none focus:border-[#0B1F3A] dark:focus:border-[#C6A253] resize-none"
                />
              </div>
            </div>
          )}

          {/* Error Alert */}
          {errorMsg && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs leading-relaxed">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-sm font-bold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700 transition disabled:opacity-50"
            >
              {isRtl ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-extrabold text-white bg-[#0B1F3A] dark:bg-[#C6A253] dark:text-[#0B1F3A] hover:bg-[#132E54] dark:hover:bg-[#D8BA75] rounded-lg shadow-xs transition disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-[#E5C97B] dark:text-[#0B1F3A]" />
                  {mode === 'ai'
                    ? isRtl
                      ? 'جارٍ التكييف الذكي وبناء النسخة...'
                      : 'Adapting with AI...'
                    : isRtl
                      ? 'جارٍ الاستنساخ وموازنة الوقت...'
                      : 'Duplicating...'}
                </>
              ) : (
                <>
                  {mode === 'ai' ? (
                    <Sparkles className="w-4 h-4 text-[#E5C97B] dark:text-[#0B1F3A]" />
                  ) : (
                    <CopyPlus className="w-4 h-4 text-[#E5C97B] dark:text-[#0B1F3A]" />
                  )}
                  {mode === 'ai'
                    ? isRtl
                      ? 'توليد النسخة المُكيّفة بالذكاء الاصطناعي'
                      : 'Generate AI Adapted Lesson'
                    : isRtl
                      ? 'إنشاء النسخة المُكيّفة فورًا'
                      : 'Create Adapted Copy Now'}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
