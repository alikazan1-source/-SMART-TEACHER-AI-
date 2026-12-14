import React, { lazy, Suspense, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Edit3,
  ListChecks,
  Loader2,
  Play,
  Plus,
  Printer,
  Sparkles,
  Trash2,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import type {
  AppLanguage,
  AssessmentPurpose,
  CompetitionBloomLevel,
  CompetitionFormat,
  CompetitionQuestion,
  CompetitionQuestionType,
  ElectronicCompetition,
  LessonProject,
} from '../types/lesson';
import {
  ASSESSMENT_PURPOSES,
  buildLocalCompetitionFromProject,
  COMPETITION_BLOOM_LABELS,
  COMPETITION_FORMATS,
  COMPETITION_QUESTION_TYPES,
  createBlankCompetitionQuestion,
  DEFAULT_TEAM_COLORS,
  extractLessonContextForCompetition,
  getQuestionTypeLabel,
} from '../services/competitionService';
import { apiGenerateCompetition } from '../services/apiClient';
import { CompetitionArenaPlayer, type CompetitionCompletionStats } from './CompetitionArenaPlayer';
import { InteractiveCompetitionBuilder } from './InteractiveCompetitionBuilder';
import { QrShareCard } from './QrShareCard';

const CompetitionPdfModal = lazy(() =>
  import('./CompetitionPdfModal').then((m) => ({ default: m.CompetitionPdfModal }))
);
const SmartboardTeamArenaModal = lazy(() =>
  import('./SmartboardTeamArenaModal').then((m) => ({ default: m.SmartboardTeamArenaModal }))
);

interface ElectronicCompetitionStudioProps {
  project: LessonProject;
  allProjects?: LessonProject[];
  lang: AppLanguage;
  teacherName?: string;
  schoolName?: string;
  schoolLogoUrl?: string;
  shareUrl?: string;
  isDemoMode: boolean;
  isOnline: boolean;
  readOnly?: boolean;
  initialViewMode?: 'studio' | 'bank_builder' | 'arena';
  onSubmitStudentScore?: (studentName: string, stats: CompetitionCompletionStats) => Promise<void>;
  onUpdateProject: (updated: LessonProject) => void;
  onNotify?: (msg: string) => void;
}

export const ElectronicCompetitionStudio: React.FC<ElectronicCompetitionStudioProps> = ({
  project,
  allProjects,
  lang,
  teacherName = '',
  schoolName = '',
  schoolLogoUrl = '',
  shareUrl = '',
  isDemoMode,
  isOnline,
  readOnly = false,
  initialViewMode,
  onSubmitStudentScore,
  onUpdateProject,
  onNotify,
}) => {
  const isRtl = lang === 'ar';
  const competition = project.electronicCompetition;

  const [viewMode, setViewMode] = useState<'studio' | 'bank_builder' | 'arena'>(
    readOnly ? 'arena' : initialViewMode || 'studio'
  );
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [pdfTargetCompetition, setPdfTargetCompetition] = useState<ElectronicCompetition | null>(null);
  const [smartboardOpen, setSmartboardOpen] = useState(false);

  React.useEffect(() => {
    if (!readOnly && initialViewMode) {
      setViewMode(initialViewMode);
    }
  }, [initialViewMode, readOnly]);

  // Generator configuration state
  const [format, setFormat] = useState<CompetitionFormat>(competition?.format || 'quiz_arena');
  const [playMode, setPlayMode] = useState<'teams' | 'individual'>(competition?.playMode || 'teams');
  const [selectedTypes, setSelectedTypes] = useState<CompetitionQuestionType[]>([
    'single_choice',
    'multi_select',
    'true_false_justify',
    'case_scenario',
    'sequencing',
    'matching',
    'categorization',
  ]);
  const [assessmentFocus, setAssessmentFocus] = useState<AssessmentPurpose | 'balanced'>('balanced');
  const [questionCount, setQuestionCount] = useState<number>(8);
  const [defaultTime, setDefaultTime] = useState<number>(competition?.defaultTimePerQuestion || 30);
  const [enableSpeedBonus, setEnableSpeedBonus] = useState<boolean>(
    competition?.enableSpeedBonus ?? true
  );
  const [enableLifelines, setEnableLifelines] = useState<boolean>(
    competition?.enableLifelines ?? true
  );
  const [teamNames, setTeamNames] = useState<string[]>(
    competition?.teams?.map((t) => t.name) ||
      (isRtl ? ['فريق الروّاد', 'فريق التميّز'] : ['Team Pioneers', 'Team Excellence'])
  );
  const [customInstruction, setCustomInstruction] = useState('');

  const [generatingAi, setGeneratingAi] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [buildBanner, setBuildBanner] = useState('');
  const [expandedQuestionId, setExpandedQuestionId] = useState<string | null>(null);
  const [newQuestionType, setNewQuestionType] = useState<CompetitionQuestionType>('single_choice');
  const competitionBlueprintRef = useRef<HTMLElement | null>(null);

  const canUseAi = !isDemoMode && isOnline && project.ownerId !== 'demo';

  const commitCompetition = (nextComp: ElectronicCompetition, notice?: string) => {
    onUpdateProject({
      ...project,
      electronicCompetition: {
        ...nextComp,
        updatedAt: new Date().toISOString(),
      },
    });
    if (notice && onNotify) {
      onNotify(notice);
    }
  };

  const toggleQuestionType = (t: CompetitionQuestionType) => {
    setSelectedTypes((prev) => {
      if (prev.includes(t)) {
        if (prev.length === 1) return prev; // Keep at least one selected
        return prev.filter((x) => x !== t);
      }
      return [...prev, t];
    });
  };

  const scrollToBlueprint = () => {
    window.setTimeout(() => {
      competitionBlueprintRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 90);
  };

  const handleInstantBuild = () => {
    setErrorMsg('');
    setBuildBanner('');
    try {
      const built = buildLocalCompetitionFromProject(project, {
        format,
        playMode,
        selectedTypes,
        assessmentFocus,
        defaultTimePerQuestion: defaultTime,
        enableSpeedBonus,
        enableLifelines,
        teamNames,
        lang,
        questionCount,
      });
      const msg = isRtl
        ? `تم بناء المسابقة الإلكترونية فورًا (${built.questions.length} أسئلة متنوعة من محتوى الدرس). يمكنك تشغيلها الآن في الصف أو تعديل أي سؤال أدناه.`
        : `Competition built instantly (${built.questions.length} questions from lesson content). Launch it live or edit any question below.`;
      commitCompetition(
        {
          ...built,
          formativeQuizzes: competition?.formativeQuizzes || [],
        },
        msg
      );
      setBuildBanner(msg);
      setExpandedQuestionId(built.questions[0]?.id || null);
      scrollToBlueprint();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'حدث خطأ غير متوقع أثناء البناء الفوري للمسابقة. يرجى المحاولة مرة أخرى.'
          : 'Unexpected error during instant competition build. Please try again.'
      );
    }
  };

  const handleAiGenerate = async () => {
    setErrorMsg('');
    if (!canUseAi) {
      setErrorMsg(
        isRtl
          ? 'التوليد بالذكاء الاصطناعي يتطلب تسجيل الدخول واتصالًا نشطًا. يمكنك استخدام «البناء الفوري من محتوى الدرس» الآن.'
          : 'AI generation requires signing in while online. You can use Instant Build right now.'
      );
      return;
    }

    setGeneratingAi(true);
    try {
      const ctx = extractLessonContextForCompetition(project);
      const { competition: generated } = await apiGenerateCompetition({
        title: project.title,
        subject: project.subject || 'التربية الدينية',
        stage: project.stage,
        grade: project.grade,
        language: project.language || lang,
        studentLevel: project.studentLevel,
        format,
        playMode,
        questionCount,
        selectedTypes,
        assessmentFocus,
        defaultTimePerQuestion: defaultTime,
        enableSpeedBonus,
        enableLifelines,
        teamNames,
        lessonSummary: ctx.lessonSummary,
        objectives: ctx.objectives,
        keyConcepts: ctx.keyConcepts,
        customInstruction: customInstruction.trim() || undefined,
      });
      commitCompetition(
        {
          ...generated,
          formativeQuizzes: competition?.formativeQuizzes || [],
        },
        isRtl
          ? `تم توليد مسابقة إلكترونية متكاملة بالذكاء الاصطناعي (${generated.questions.length} أسئلة وفق التقييم التربوي الحديث).`
          : `Generated a ${generated.questions.length}-question modern assessment competition with AI.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذر توليد المسابقة الإلكترونية. يرجى المحاولة مرة أخرى.'
          : 'Failed to generate competition.'
      );
    } finally {
      setGeneratingAi(false);
    }
  };

  const updateQuestion = (qId: string, patch: Partial<CompetitionQuestion>) => {
    if (!competition) return;
    commitCompetition({
      ...competition,
      questions: competition.questions.map((q) => (q.id === qId ? { ...q, ...patch } : q)),
    });
  };

  const deleteQuestion = (qId: string) => {
    if (!competition) return;
    commitCompetition({
      ...competition,
      questions: competition.questions.filter((q) => q.id !== qId),
    });
  };

  const moveQuestion = (idx: number, delta: -1 | 1) => {
    if (!competition) return;
    const target = idx + delta;
    if (target < 0 || target >= competition.questions.length) return;
    const next = [...competition.questions];
    [next[idx], next[target]] = [next[target], next[idx]];
    commitCompetition({ ...competition, questions: next });
  };

  const addNewQuestion = () => {
    if (!competition) return;
    const blank = createBlankCompetitionQuestion(
      newQuestionType,
      lang,
      competition.defaultTimePerQuestion || 30
    );
    commitCompetition({
      ...competition,
      questions: [...competition.questions, blank],
    });
    setExpandedQuestionId(blank.id);
  };

  // Pedagogical blueprint metrics for current competition
  const stats = useMemo(() => {
    if (!competition) return null;
    const qs = competition.questions || [];
    const totalPts = qs.reduce((s, q) => s + (q.points || 100), 0);
    const estMinutes = Math.max(
      2,
      Math.ceil(qs.reduce((s, q) => s + (q.timeLimitSeconds || 30) + 15, 0) / 60)
    );
    const distinctTypes = new Set(qs.map((q) => q.type)).size;
    const distinctBlooms = new Set(qs.map((q) => q.bloomLevel)).size;
    return { count: qs.length, totalPts, estMinutes, distinctTypes, distinctBlooms };
  }, [competition]);

  if (readOnly && competition) {
    return (
      <CompetitionArenaPlayer
        competition={competition}
        lang={lang}
        lessonTitle={project.title}
      />
    );
  }

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="space-y-6">
      {/* Top Bar: Mode Switcher + Export Standalone HTML */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#0B1F3A] text-[#E5C97B] flex items-center justify-center shrink-0">
            <Trophy className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-extrabold text-[#0B1F3A] dark:text-slate-100 truncate">
              {isRtl
                ? 'استوديو المسابقة الإلكترونية والتقييم التربوي الحديث'
                : 'Electronic Competition & Modern Assessment Studio'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isRtl
                ? 'أعدّ مسابقة صفية متطورة بـ 4 نماذج تنافسية و7 أنماط تقييم حديثة، شغّلها مباشرة أو صدّرها كملف HTML مستقل.'
                : 'Build competitions with 4 classroom formats and 7 modern assessment types, run live or export standalone HTML.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('studio')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold whitespace-nowrap transition-colors ${
                viewMode === 'studio'
                  ? 'bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>{isRtl ? 'الإعداد والتحرير' : 'Studio'}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('bank_builder')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold whitespace-nowrap transition-colors ${
                viewMode === 'bank_builder'
                  ? 'bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
              }`}
            >
              <ListChecks className="w-3.5 h-3.5 text-[#A58032]" />
              <span>
                {isRtl ? 'بنك الأسئلة والاختبارات التكوينية' : 'Bank & Formative Quizzes'}
              </span>
              {(competition?.formativeQuizzes?.length || 0) > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-[#F8F3E6] dark:bg-amber-950/30 text-[#A58032] text-[10px] font-mono-num font-extrabold">
                  {competition?.formativeQuizzes?.length}
                </span>
              )}
            </button>
            {competition && (
              <button
                type="button"
                onClick={() => setViewMode('arena')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold whitespace-nowrap transition-colors ${
                  viewMode === 'arena'
                    ? 'bg-[#0B1F3A] text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
                }`}
              >
                <Play className="w-3.5 h-3.5 text-[#E5C97B]" />
                <span>{isRtl ? 'التشغيل الحي' : 'Live Arena'}</span>
              </button>
            )}
          </div>

          {competition && (
            <>
              {shareUrl && (
                <QrShareCard
                  url={shareUrl}
                  title={competition.title || project.title}
                  lang={lang}
                  compact
                />
              )}
              <button
                type="button"
                onClick={() => setSmartboardOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-extrabold hover:bg-[#132C4E] whitespace-nowrap"
              >
                <Users className="w-3.5 h-3.5 text-[#E5C97B]" />
                <span>{isRtl ? 'وضع السبورة الذكية (فرق الصف)' : 'Smartboard Teams'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPdfTargetCompetition(competition);
                  setPdfModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#14532D] text-white text-xs font-extrabold hover:bg-[#0F3F22] whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5 text-[#E5C97B]" />
                <span>{isRtl ? 'تصدير PDF الرسمي والباريم' : 'Official PDF & Barème'}</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  const { downloadStandaloneCompetitionHtml } = await import(
                    '../services/competitionHtmlExporter'
                  );
                  downloadStandaloneCompetitionHtml(project, competition);
                  onNotify?.(
                    isRtl
                      ? 'تم تصدير ملف المسابقة الإلكترونية المستقل (HTML) بنجاح؛ يعمل على أي جهاز دون إنترنت.'
                      : 'Exported standalone offline Competition HTML file.'
                  );
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#C6A253]/70 bg-[#FFFDF8] text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-[#F8F3E6] dark:hover:bg-amber-950/40 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[#A58032]" />
                <span>{isRtl ? 'تصدير مسابقة HTML' : 'Export HTML'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {smartboardOpen && competition && (
        <Suspense fallback={null}>
          <SmartboardTeamArenaModal
            open={smartboardOpen}
            competition={competition}
            lessonTitle={project.title}
            lang={lang}
            onClose={() => setSmartboardOpen(false)}
          />
        </Suspense>
      )}

      {/* INTERACTIVE COMPETITION BUILDER FROM QUESTION BANK */}
      {viewMode === 'bank_builder' ? (
        <InteractiveCompetitionBuilder
          project={project}
          allProjects={allProjects}
          lang={lang}
          onSaveToProject={(nextComp, notice) => commitCompetition(nextComp, notice)}
          onExportOfficialPdf={(compToExport) => {
            setPdfTargetCompetition(compToExport);
            setPdfModalOpen(true);
          }}
          onSwitchToStudio={() => setViewMode('studio')}
        />
      ) : viewMode === 'arena' && competition ? (
        <CompetitionArenaPlayer
          competition={competition}
          lang={lang}
          lessonTitle={project.title}
          onExitArena={readOnly ? undefined : () => setViewMode('studio')}
          onSubmitStudentScore={onSubmitStudentScore}
        />
      ) : (
        <div className="space-y-6">
          {/* 1. Modern Competition Blueprint & Generator Card */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100">
                  {isRtl
                    ? '01. اختيار النموذج التنافسي وإعدادات التقييم التربوي الحديث'
                    : '01. Competition Format & Modern Assessment Configuration'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {isRtl
                    ? 'اختر نمط المسابقة وأنواع الأسئلة التفاعلية التي تناسب أهداف درسك ومستوى طلبتك.'
                    : 'Choose the classroom game structure and modern assessment formats tailored to your objectives.'}
                </p>
              </div>
            </div>

            {/* 4 Competition Formats */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {COMPETITION_FORMATS.map((fmt) => {
                const active = format === fmt.id;
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => {
                      setFormat(fmt.id);
                      if (competition) {
                        commitCompetition({ ...competition, format: fmt.id });
                      }
                    }}
                    className={`text-start p-4 rounded-xl border-2 transition-all space-y-1.5 ${
                      active
                        ? 'border-[#0B1F3A] bg-[#F7F9FC] dark:bg-slate-950'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <p className="text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100">
                      {isRtl ? fmt.nameAr : fmt.nameEn}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {isRtl ? fmt.descAr : fmt.descEn}
                    </p>
                    <p className="text-[11px] font-bold text-[#A58032] pt-1">
                      {isRtl ? fmt.pedagogyAr : fmt.pedagogyEn}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* 7 Modern Assessment Question Types */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
                  {isRtl
                    ? 'أنماط الأسئلة المتاحة وفق التقييم التربوي الحديث (اختر نمطًا أو أكثر):'
                    : 'Modern Educational Assessment Question Formats (select 1 or more):'}
                </label>
                <span className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                  {selectedTypes.length} / {COMPETITION_QUESTION_TYPES.length}{' '}
                  {isRtl ? 'أنماط مفعّلة' : 'selected'}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {COMPETITION_QUESTION_TYPES.map((qt) => {
                  const checked = selectedTypes.includes(qt.id);
                  return (
                    <button
                      key={qt.id}
                      type="button"
                      onClick={() => toggleQuestionType(qt.id)}
                      className={`text-start p-3 rounded-lg border transition-colors flex items-start gap-2.5 ${
                        checked
                          ? 'border-[#0B1F3A] bg-[#F7F9FC] dark:bg-slate-950'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-600'
                      }`}
                    >
                      <span
                        className={`w-4 h-4 mt-0.5 rounded border flex items-center justify-center shrink-0 ${
                          checked
                            ? 'bg-[#0B1F3A] border-[#0B1F3A] text-white'
                            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900'
                        }`}
                      >
                        {checked && <Check className="w-3 h-3" />}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100">
                          {isRtl ? qt.labelAr : qt.labelEn}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                          {isRtl ? qt.shortDescAr : qt.shortDescEn}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Parameters Row: Assessment Purpose, Count, Timer, Play Mode */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  {isRtl ? 'غرض التقييم التربوي' : 'Assessment Purpose'}
                </label>
                <select
                  value={assessmentFocus}
                  onChange={(e) => setAssessmentFocus(e.target.value as AssessmentPurpose | 'balanced')}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100"
                >
                  {ASSESSMENT_PURPOSES.map((p) => (
                    <option key={p.id} value={p.id}>
                      {isRtl ? p.labelAr : p.labelEn}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  {isRtl ? 'عدد أسئلة المسابقة (للتوليد الذكي)' : 'Question Count (AI)'}
                </label>
                <input
                  type="number"
                  min={4}
                  max={16}
                  value={questionCount}
                  onChange={(e) => setQuestionCount(Math.min(16, Math.max(4, Number(e.target.value) || 8)))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold font-mono-num text-[#0B1F3A] dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  {isRtl ? 'الوقت الافتراضي للسؤال (ثانية)' : 'Default Timer (sec)'}
                </label>
                <div className="flex items-center gap-1.5">
                  {[20, 30, 45, 60].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => {
                        setDefaultTime(sec);
                        if (competition) {
                          commitCompetition({ ...competition, defaultTimePerQuestion: sec });
                        }
                      }}
                      className={`flex-1 py-2 rounded-lg text-xs font-bold font-mono-num border transition-colors ${
                        defaultTime === sec
                          ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-[#0B1F3A]'
                      }`}
                    >
                      {sec}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  {isRtl ? 'نمط المشاركة' : 'Participation Mode'}
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setPlayMode('teams');
                      if (competition) commitCompetition({ ...competition, playMode: 'teams' });
                    }}
                    className={`py-2 px-2 rounded-lg text-xs font-bold border ${
                      playMode === 'teams'
                        ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    {isRtl ? 'فرق صفية' : 'Teams'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPlayMode('individual');
                      if (competition) commitCompetition({ ...competition, playMode: 'individual' });
                    }}
                    className={`py-2 px-2 rounded-lg text-xs font-bold border ${
                      playMode === 'individual'
                        ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    {isRtl ? 'فردي' : 'Solo'}
                  </button>
                </div>
              </div>
            </div>

            {/* Teams Customizer + Feature Toggles */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
              {playMode === 'teams' && (
                <div className="lg:col-span-7 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
                      <Users className="w-3.5 h-3.5 text-[#A58032]" />
                      <span>{isRtl ? 'أسماء الفرق المتنافسة (2 إلى 4 فرق)' : 'Competing Teams (2–4)'}</span>
                    </label>
                    {teamNames.length < 4 && (
                      <button
                        type="button"
                        onClick={() => {
                          const nextNames = [
                            ...teamNames,
                            isRtl ? `الفريق ${teamNames.length + 1}` : `Team ${teamNames.length + 1}`,
                          ];
                          setTeamNames(nextNames);
                          if (competition) {
                            commitCompetition({
                              ...competition,
                              teams: nextNames.map((n, i) => ({
                                id: `team_${i + 1}`,
                                name: n,
                                color: DEFAULT_TEAM_COLORS[i % DEFAULT_TEAM_COLORS.length],
                              })),
                            });
                          }
                        }}
                        className="text-xs font-bold text-[#A58032] hover:text-[#0B1F3A] dark:hover:text-white"
                      >
                        {isRtl ? '+ إضافة فريق' : '+ Add Team'}
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {teamNames.map((tName, idx) => (
                      <div key={idx} className="flex items-center gap-1.5">
                        <span
                          className="w-3 h-3 rounded-xs shrink-0"
                          style={{ backgroundColor: DEFAULT_TEAM_COLORS[idx % DEFAULT_TEAM_COLORS.length] }}
                        />
                        <input
                          type="text"
                          value={tName}
                          maxLength={40}
                          onChange={(e) => {
                            const updated = teamNames.map((n, i) => (i === idx ? e.target.value : n));
                            setTeamNames(updated);
                            if (competition) {
                              commitCompetition({
                                ...competition,
                                teams: updated.map((n, i) => ({
                                  id: `team_${i + 1}`,
                                  name: n,
                                  color: DEFAULT_TEAM_COLORS[i % DEFAULT_TEAM_COLORS.length],
                                })),
                              });
                            }
                          }}
                          className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100"
                        />
                        {teamNames.length > 2 && (
                          <button
                            type="button"
                            onClick={() => {
                              const updated = teamNames.filter((_, i) => i !== idx);
                              setTeamNames(updated);
                              if (competition) {
                                commitCompetition({
                                  ...competition,
                                  teams: updated.map((n, i) => ({
                                    id: `team_${i + 1}`,
                                    name: n,
                                    color: DEFAULT_TEAM_COLORS[i % DEFAULT_TEAM_COLORS.length],
                                  })),
                                });
                              }
                            }}
                            className="p-1.5 text-slate-400 hover:text-rose-600"
                            aria-label="Remove team"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className={`${playMode === 'teams' ? 'lg:col-span-5' : 'lg:col-span-12'} space-y-2.5`}>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  {isRtl ? 'خيارات التحفيز التربوي' : 'Gamification & Scaffolding Options'}
                </label>
                <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-700 dark:text-slate-300">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enableSpeedBonus}
                      onChange={(e) => {
                        setEnableSpeedBonus(e.target.checked);
                        if (competition) {
                          commitCompetition({ ...competition, enableSpeedBonus: e.target.checked });
                        }
                      }}
                      className="rounded border-slate-300 dark:border-slate-700 text-[#0B1F3A] dark:text-slate-100"
                    />
                    <span>{isRtl ? 'نقاط إضافية لسرعة الإجابة' : 'Speed Bonus Points'}</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={enableLifelines}
                      onChange={(e) => {
                        setEnableLifelines(e.target.checked);
                        if (competition) {
                          commitCompetition({ ...competition, enableLifelines: e.target.checked });
                        }
                      }}
                      className="rounded border-slate-300 dark:border-slate-700 text-[#0B1F3A] dark:text-slate-100"
                    />
                    <span>{isRtl ? 'تفعيل وسائل المساعدة (50:50 وتلميح ×2)' : 'Enable Lifelines (50:50, Hint, ×2)'}</span>
                  </label>
                </div>

                <input
                  type="text"
                  value={customInstruction}
                  onChange={(e) => setCustomInstruction(e.target.value)}
                  maxLength={400}
                  placeholder={
                    isRtl
                      ? 'توجيه خاص للتوليد الذكي (اختياري): مثال: ركّز على المواقف الحياتية وأسئلة التفكير الناقد...'
                      : 'Optional AI directive: e.g., focus on real-life ethical dilemmas and critical analysis...'
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs focus:outline-none focus:border-[#0B1F3A]"
                />
              </div>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800/70 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                <span>{errorMsg}</span>
              </div>
            )}

            {buildBanner && !errorMsg && (
              <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/70 text-xs text-emerald-900 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <Check className="w-4 h-4 shrink-0 text-emerald-700 dark:text-emerald-300" />
                  <span className="font-semibold">{buildBanner}</span>
                </div>
                {competition && (
                  <button
                    type="button"
                    onClick={() => setViewMode('arena')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-emerald-700 text-white text-xs font-extrabold hover:bg-emerald-800 whitespace-nowrap shrink-0"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>{isRtl ? 'ابدأ المسابقة الآن' : 'Start Live Now'}</span>
                  </button>
                )}
              </div>
            )}

            {/* Primary Generation Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={generatingAi}
                  onClick={() => void handleAiGenerate()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-extrabold hover:bg-[#132C4E] disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  {generatingAi ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#E5C97B]" />
                  ) : (
                    <Sparkles className="w-4 h-4 text-[#E5C97B]" />
                  )}
                  <span>
                    {generatingAi
                      ? isRtl
                        ? 'جارٍ إعداد المسابقة بالذكاء الاصطناعي...'
                        : 'Generating Competition with AI...'
                      : competition
                      ? isRtl
                        ? 'إعادة توليد مسابقة جديدة بالذكاء الاصطناعي'
                        : 'Regenerate with AI'
                      : isRtl
                      ? 'توليد مسابقة إلكترونية بالذكاء الاصطناعي'
                      : 'Generate Electronic Competition with AI'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={generatingAi}
                  onClick={handleInstantBuild}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#C6A253] text-[#0B1F3A] text-xs font-extrabold hover:bg-[#D8BA75] disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  <Zap className="w-4 h-4" />
                  <span>
                    {isRtl ? 'بناء فوري من محتوى الدرس' : 'Instant Build from Lesson'}
                  </span>
                </button>
              </div>

              {competition && (
                <button
                  type="button"
                  onClick={() => setViewMode('arena')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-emerald-600/40 bg-emerald-50 dark:bg-emerald-950/35 text-emerald-900 dark:text-emerald-200 text-xs font-extrabold hover:bg-emerald-100 whitespace-nowrap"
                >
                  <Play className="w-4 h-4 text-emerald-700 dark:text-emerald-300" />
                  <span>{isRtl ? 'تشغيل المسابقة الآن في الصف' : 'Launch Live Arena'}</span>
                </button>
              )}
            </div>
          </section>

          {/* 2. Current Competition Blueprint & Editable Questions */}
          {competition && stats && (
            <section
              ref={competitionBlueprintRef}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5 scroll-mt-6"
            >
              {/* Editable Title & Quantitative Summary */}
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div className="flex-1 min-w-[240px] space-y-1.5">
                  <input
                    type="text"
                    value={competition.title}
                    onChange={(e) => commitCompetition({ ...competition, title: e.target.value })}
                    className="w-full text-base sm:text-lg font-extrabold text-[#0B1F3A] dark:text-slate-100 bg-transparent border-b border-transparent hover:border-slate-200 focus:border-[#0B1F3A] focus:outline-none pb-0.5"
                  />
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                    <span>
                      {stats.count} {isRtl ? 'أسئلة' : 'questions'}
                    </span>
                    <span>·</span>
                    <span>
                      {stats.totalPts} {isRtl ? 'نقطة' : 'pts'}
                    </span>
                    <span>·</span>
                    <span>
                      ~{stats.estMinutes} {isRtl ? 'دقائق' : 'min'}
                    </span>
                    <span>·</span>
                    <span>
                      {stats.distinctTypes} {isRtl ? 'أنماط تقييم' : 'assessment types'}
                    </span>
                    <span>·</span>
                    <span>
                      {stats.distinctBlooms} {isRtl ? 'مستويات بلوم' : 'Bloom levels'}
                    </span>
                  </div>
                </div>

                {/* Add New Question Control */}
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={newQuestionType}
                    onChange={(e) => setNewQuestionType(e.target.value as CompetitionQuestionType)}
                    aria-label={isRtl ? 'نوع السؤال الجديد' : 'New question type'}
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950 text-xs font-bold text-[#0B1F3A] dark:text-slate-100"
                  >
                    {COMPETITION_QUESTION_TYPES.map((qt) => (
                      <option key={qt.id} value={qt.id}>
                        {isRtl ? qt.labelAr : qt.labelEn}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={addNewQuestion}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132C4E] whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#E5C97B]" />
                    <span>{isRtl ? 'إضافة سؤال' : 'Add Question'}</span>
                  </button>
                </div>
              </div>

              {/* Editable Question Cards */}
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {competition.questions.map((q, idx) => {
                  const isExpanded = expandedQuestionId === q.id;
                  const bloomMeta = COMPETITION_BLOOM_LABELS[q.bloomLevel];
                  return (
                    <div key={q.id} className="py-4 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div
                          onClick={() => setExpandedQuestionId(isExpanded ? null : q.id)}
                          className="flex-1 min-w-0 cursor-pointer space-y-1"
                        >
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="font-mono-num font-extrabold text-[#A58032]">
                              #{idx + 1}
                            </span>
                            <span>·</span>
                            <span className="font-bold text-[#0B1F3A] dark:text-slate-100">
                              {getQuestionTypeLabel(q.type, lang)}
                            </span>
                            <span>·</span>
                            <span>{isRtl ? bloomMeta?.ar : bloomMeta?.en}</span>
                            <span>·</span>
                            <span>{q.category}</span>
                            <span>·</span>
                            <span className="font-mono-num font-bold">
                              {q.points} {isRtl ? 'نقطة' : 'pts'}
                            </span>
                            <span>·</span>
                            <span className="font-mono-num">
                              {q.timeLimitSeconds} {isRtl ? 'ث' : 's'}
                            </span>
                          </div>
                          <p className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100 leading-relaxed">
                            {q.prompt}
                          </p>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveQuestion(idx, -1)}
                            className="p-1.5 rounded border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-[#0B1F3A] dark:hover:text-white disabled:opacity-30"
                            aria-label="Move up"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === competition.questions.length - 1}
                            onClick={() => moveQuestion(idx, 1)}
                            className="p-1.5 rounded border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-[#0B1F3A] dark:hover:text-white disabled:opacity-30"
                            aria-label="Move down"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setExpandedQuestionId(isExpanded ? null : q.id)}
                            className="p-1.5 rounded border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white"
                            aria-label="Edit question"
                          >
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteQuestion(q.id)}
                            className="p-1.5 rounded border border-slate-200 dark:border-slate-800 text-slate-400 hover:text-rose-600 hover:border-rose-200"
                            aria-label="Delete question"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Expanded Inline Question Editor */}
                      {isExpanded && (
                        <div className="p-4 rounded-xl bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3.5">
                          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                            <div>
                              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                                {isRtl ? 'المحور / الفئة' : 'Category'}
                              </label>
                              <input
                                type="text"
                                value={q.category}
                                onChange={(e) => updateQuestion(q.id, { category: e.target.value })}
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                                {isRtl ? 'مستوى بلوم' : 'Bloom Level'}
                              </label>
                              <select
                                value={q.bloomLevel}
                                onChange={(e) =>
                                  updateQuestion(q.id, {
                                    bloomLevel: e.target.value as CompetitionBloomLevel,
                                  })
                                }
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold"
                              >
                                {(Object.keys(COMPETITION_BLOOM_LABELS) as CompetitionBloomLevel[]).map(
                                  (bk) => (
                                    <option key={bk} value={bk}>
                                      {isRtl
                                        ? COMPETITION_BLOOM_LABELS[bk].ar
                                        : COMPETITION_BLOOM_LABELS[bk].en}
                                    </option>
                                  )
                                )}
                              </select>
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                                {isRtl ? 'النقاط' : 'Points'}
                              </label>
                              <input
                                type="number"
                                step={50}
                                min={50}
                                max={1000}
                                value={q.points}
                                onChange={(e) =>
                                  updateQuestion(q.id, { points: Number(e.target.value) || 100 })
                                }
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold font-mono-num"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                                {isRtl ? 'الوقت (ثانية)' : 'Timer (sec)'}
                              </label>
                              <input
                                type="number"
                                min={10}
                                max={180}
                                value={q.timeLimitSeconds}
                                onChange={(e) =>
                                  updateQuestion(q.id, {
                                    timeLimitSeconds: Number(e.target.value) || 30,
                                  })
                                }
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold font-mono-num"
                              />
                            </div>
                          </div>

                          {q.type === 'case_scenario' && (
                            <div>
                              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                                {isRtl ? 'نص الموقف الحياتي / الحالة' : 'Scenario Context'}
                              </label>
                              <textarea
                                rows={2}
                                value={q.scenarioContext || ''}
                                onChange={(e) =>
                                  updateQuestion(q.id, { scenarioContext: e.target.value })
                                }
                                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs"
                              />
                            </div>
                          )}

                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                              {isRtl ? 'نص السؤال' : 'Question Prompt'}
                            </label>
                            <textarea
                              rows={2}
                              value={q.prompt}
                              onChange={(e) => updateQuestion(q.id, { prompt: e.target.value })}
                              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold"
                            />
                          </div>

                          {/* Options Editor for single_choice / case_scenario / multi_select */}
                          {(q.type === 'single_choice' ||
                            q.type === 'case_scenario' ||
                            q.type === 'multi_select') && (
                            <div className="space-y-2">
                              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                                {q.type === 'multi_select'
                                  ? isRtl
                                    ? 'الخيارات (حدّد جميع الإجابات الصحيحة):'
                                    : 'Options (check all correct answers):'
                                  : isRtl
                                  ? 'الخيارات (حدّد الإجابة الصحيحة):'
                                  : 'Options (select the correct answer):'}
                              </label>
                              {(q.options || []).map((opt, oi) => {
                                const isRight =
                                  q.type === 'multi_select'
                                    ? (q.correctIndices || []).includes(oi)
                                    : q.correctIndex === oi;
                                return (
                                  <div key={oi} className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (q.type === 'multi_select') {
                                          const cur = q.correctIndices || [];
                                          const next = cur.includes(oi)
                                            ? cur.filter((x) => x !== oi)
                                            : [...cur, oi].sort((a, b) => a - b);
                                          updateQuestion(q.id, {
                                            correctIndices: next.length ? next : [oi],
                                          });
                                        } else {
                                          updateQuestion(q.id, { correctIndex: oi });
                                        }
                                      }}
                                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border shrink-0 ${
                                        isRight
                                          ? 'bg-emerald-600 text-white border-emerald-600'
                                          : 'bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-800'
                                      }`}
                                    >
                                      {isRight ? (isRtl ? 'صحيح ✓' : 'Correct ✓') : isRtl ? 'خيار' : 'Option'}
                                    </button>
                                    <input
                                      type="text"
                                      value={opt}
                                      onChange={(e) => {
                                        const nextOpts = [...(q.options || [])];
                                        nextOpts[oi] = e.target.value;
                                        updateQuestion(q.id, { options: nextOpts });
                                      }}
                                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs"
                                    />
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {/* True/False + Justification Editor */}
                          {q.type === 'true_false_justify' && (
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                              <div>
                                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                                  {isRtl ? 'الإجابة الصحيحة' : 'Correct Answer'}
                                </label>
                                <select
                                  value={q.isTrue ? 'true' : 'false'}
                                  onChange={(e) =>
                                    updateQuestion(q.id, { isTrue: e.target.value === 'true' })
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold"
                                >
                                  <option value="true">{isRtl ? 'العبارة صحيحة' : 'True'}</option>
                                  <option value="false">{isRtl ? 'العبارة خاطئة' : 'False'}</option>
                                </select>
                              </div>
                              <div className="sm:col-span-2">
                                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                                  {isRtl ? 'التعليل / التصويب التربوي' : 'Justification'}
                                </label>
                                <input
                                  type="text"
                                  value={q.justification || ''}
                                  onChange={(e) =>
                                    updateQuestion(q.id, { justification: e.target.value })
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs"
                                />
                              </div>
                            </div>
                          )}

                          {/* Sequencing Editor */}
                          {q.type === 'sequencing' && (
                            <div className="space-y-1.5">
                              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                                {isRtl
                                  ? 'العناصر بترتيبها الصحيح (سيتم خلطها تلقائيًا عند اللعب):'
                                  : 'Items in exact correct order (auto-shuffled during gameplay):'}
                              </label>
                              {(q.sequenceItems || []).map((st, si) => (
                                <div key={si} className="flex items-center gap-2">
                                  <span className="w-6 text-center text-xs font-mono-num font-bold text-[#A58032]">
                                    {si + 1}.
                                  </span>
                                  <input
                                    type="text"
                                    value={st}
                                    onChange={(e) => {
                                      const next = [...(q.sequenceItems || [])];
                                      next[si] = e.target.value;
                                      updateQuestion(q.id, { sequenceItems: next });
                                    }}
                                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs"
                                  />
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Matching Pairs Editor */}
                          {q.type === 'matching' && (
                            <div className="space-y-1.5">
                              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                                {isRtl ? 'أزواج المزاوجة (المفهوم ← دلالته):' : 'Matching Pairs (Concept → Meaning):'}
                              </label>
                              {(q.matchingPairs || []).map((p, pi) => (
                                <div key={p.id || pi} className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <input
                                    type="text"
                                    value={p.left}
                                    onChange={(e) => {
                                      const next = (q.matchingPairs || []).map((item, i) =>
                                        i === pi ? { ...item, left: e.target.value } : item
                                      );
                                      updateQuestion(q.id, { matchingPairs: next });
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold"
                                  />
                                  <input
                                    type="text"
                                    value={p.right}
                                    onChange={(e) => {
                                      const next = (q.matchingPairs || []).map((item, i) =>
                                        i === pi ? { ...item, right: e.target.value } : item
                                      );
                                      updateQuestion(q.id, { matchingPairs: next });
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs"
                                  />
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Categorization Editor */}
                          {q.type === 'categorization' && (
                            <div className="space-y-2">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {(q.categories || []).map((cat, ci) => (
                                  <div key={ci}>
                                    <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">
                                      {isRtl ? `الفئة ${ci + 1}` : `Category ${ci + 1}`}
                                    </label>
                                    <input
                                      type="text"
                                      value={cat}
                                      onChange={(e) => {
                                        const nextCats = [...(q.categories || [])];
                                        nextCats[ci] = e.target.value;
                                        updateQuestion(q.id, { categories: nextCats });
                                      }}
                                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold"
                                    />
                                  </div>
                                ))}
                              </div>
                              <div className="space-y-1.5">
                                {(q.categorizationItems || []).map((it, ii) => (
                                  <div key={it.id || ii} className="flex items-center gap-2">
                                    <input
                                      type="text"
                                      value={it.text}
                                      onChange={(e) => {
                                        const nextItems = (q.categorizationItems || []).map((x, i) =>
                                          i === ii ? { ...x, text: e.target.value } : x
                                        );
                                        updateQuestion(q.id, { categorizationItems: nextItems });
                                      }}
                                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs"
                                    />
                                    <select
                                      value={it.categoryIndex}
                                      onChange={(e) => {
                                        const nextItems = (q.categorizationItems || []).map((x, i) =>
                                          i === ii
                                            ? { ...x, categoryIndex: Number(e.target.value) || 0 }
                                            : x
                                        );
                                        updateQuestion(q.id, { categorizationItems: nextItems });
                                      }}
                                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold"
                                    >
                                      {(q.categories || []).map((cat, ci) => (
                                        <option key={ci} value={ci}>
                                          {cat}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Hint & Pedagogical Feedback */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                                {isRtl ? 'التلميح التربوي (السقالة التعليمية)' : 'Scaffolding Hint'}
                              </label>
                              <input
                                type="text"
                                value={q.hint || ''}
                                onChange={(e) => updateQuestion(q.id, { hint: e.target.value })}
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                                {isRtl ? 'التغذية الراجعة التربوية' : 'Pedagogical Feedback'}
                              </label>
                              <input
                                type="text"
                                value={q.pedagogicalFeedback}
                                onChange={(e) =>
                                  updateQuestion(q.id, { pedagogicalFeedback: e.target.value })
                                }
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs"
                              />
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}

      {pdfModalOpen && (pdfTargetCompetition || competition) && (
        <Suspense fallback={null}>
          <CompetitionPdfModal
            open={pdfModalOpen}
            project={project}
            competition={(pdfTargetCompetition || competition)!}
            lang={lang}
            teacherName={teacherName}
            schoolName={schoolName}
            schoolLogoUrl={schoolLogoUrl}
            onClose={() => setPdfModalOpen(false)}
            onNotify={onNotify}
          />
        </Suspense>
      )}
    </div>
  );
};
