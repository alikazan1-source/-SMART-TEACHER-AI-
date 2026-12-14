import React, { useMemo, useState } from 'react';
import {
  Compass,
  Crown,
  Download,
  Edit3,
  Gamepad2,
  Gauge,
  Grid2x2,
  Layers,
  Loader2,
  Play,
  Plus,
  Puzzle,
  Settings2,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import type {
  AppLanguage,
  EducationalGame,
  EducationalGameType,
  GameAgeGroup,
  GameDifficulty,
  LessonProject,
} from '../types/lesson';
import { apiGenerateEducationalGame } from '../services/apiClient';
import {
  AGE_GROUP_LIST,
  AGE_GROUP_PROFILES,
  buildFallbackEducationalGame,
  cleanWordForTiles,
  DIFFICULTY_LIST,
  downloadStandaloneGameHtml,
  GAME_TYPE_LIST,
  getGameItemCount,
  inferAgeGroupFromProject,
  MILLIONAIRE_PRIZE_LADDER,
  recommendedDifficultyForAge,
} from '../services/gameService';
import { EducationalGamePlayer, GameCompletionStats } from './EducationalGamePlayer';
import { QrShareCard } from './QrShareCard';

export interface EducationalGameStudioProps {
  project: LessonProject;
  lang: AppLanguage;
  isDemoMode: boolean;
  isOnline: boolean;
  readOnly?: boolean;
  shareUrl?: string;
  onSubmitStudentScore?: (studentName: string, stats: GameCompletionStats) => Promise<void>;
  onUpdateProject: (updated: LessonProject) => void;
  onNotify?: (message: string) => void;
}

const GAME_ICONS: Record<EducationalGameType, React.ReactNode> = {
  memory_match: <Grid2x2 className="w-6 h-6 text-white" />,
  concept_sort: <Layers className="w-6 h-6 text-white" />,
  treasure_path: <Compass className="w-6 h-6 text-white" />,
  word_builder: <Puzzle className="w-6 h-6 text-white" />,
  mini_millionaire: <Crown className="w-6 h-6 text-[#E5C97B]" />,
};

export const EducationalGameStudio: React.FC<EducationalGameStudioProps> = ({
  project,
  lang,
  isDemoMode,
  isOnline,
  readOnly = false,
  shareUrl = '',
  onSubmitStudentScore,
  onUpdateProject,
  onNotify,
}) => {
  const isRtl = lang === 'ar';
  const recommendedAge = useMemo(
    () => inferAgeGroupFromProject(project.stage, project.grade),
    [project.stage, project.grade]
  );

  const existingGame = project.educationalGame;
  const hasPlayableGame = getGameItemCount(existingGame) > 0;

  const [viewMode, setViewMode] = useState<'play' | 'setup'>(
    readOnly || hasPlayableGame ? 'play' : 'setup'
  );
  const [selectedAge, setSelectedAge] = useState<GameAgeGroup>(
    existingGame?.ageGroup || recommendedAge
  );
  const [selectedDifficulty, setSelectedDifficulty] = useState<GameDifficulty>(
    existingGame?.difficulty || recommendedDifficultyForAge(existingGame?.ageGroup || recommendedAge)
  );
  const [selectedType, setSelectedType] = useState<EducationalGameType>(
    existingGame?.gameType || 'memory_match'
  );
  const [itemCount, setItemCount] = useState<number>(
    AGE_GROUP_PROFILES[existingGame?.ageGroup || recommendedAge].defaultItemCount
  );
  const [enableTimer, setEnableTimer] = useState<boolean>(
    existingGame?.enableTimer ?? AGE_GROUP_PROFILES[recommendedAge].defaultEnableTimer
  );
  const [timePerTurnSeconds, setTimePerTurnSeconds] = useState<number>(
    existingGame?.timePerTurnSeconds ?? AGE_GROUP_PROFILES[recommendedAge].defaultTimeSeconds
  );
  const [enableLives, setEnableLives] = useState<boolean>(
    existingGame?.enableLives ?? AGE_GROUP_PROFILES[recommendedAge].defaultEnableLives
  );
  const [enableHints, setEnableHints] = useState<boolean>(existingGame?.enableHints ?? true);
  const [customInstruction, setCustomInstruction] = useState('');
  const [generating, setGenerating] = useState(false);
  const [showEditor, setShowEditor] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSelectAge = (age: GameAgeGroup) => {
    setSelectedAge(age);
    const prof = AGE_GROUP_PROFILES[age];
    const recDiff = recommendedDifficultyForAge(age);
    setSelectedDifficulty(recDiff);
    setItemCount(prof.defaultItemCount);
    setEnableTimer(prof.defaultEnableTimer);
    setTimePerTurnSeconds(prof.defaultTimeSeconds);
    setEnableLives(prof.defaultEnableLives);
  };

  const handleSelectDifficulty = (diff: GameDifficulty) => {
    setSelectedDifficulty(diff);
    const prof = AGE_GROUP_PROFILES[selectedAge];
    if (diff === 'easy') {
      setEnableTimer(false);
      setEnableLives(false);
      setEnableHints(true);
      setTimePerTurnSeconds(Math.min(60, prof.defaultTimeSeconds + 15));
    } else if (diff === 'hard') {
      setEnableTimer(true);
      setEnableLives(true);
      setTimePerTurnSeconds(Math.max(15, prof.defaultTimeSeconds - 8));
    } else {
      setEnableTimer(prof.defaultEnableTimer);
      setEnableLives(prof.defaultEnableLives);
      setTimePerTurnSeconds(prof.defaultTimeSeconds);
    }
  };

  const applyGameToProject = (nextGame: EducationalGame, toastMsg?: string) => {
    onUpdateProject({
      ...project,
      educationalGame: {
        ...nextGame,
        updatedAt: new Date().toISOString(),
      },
    });
    if (toastMsg && onNotify) onNotify(toastMsg);
  };

  const handleGenerateInstantLocal = () => {
    setErrorMsg('');
    const built = buildFallbackEducationalGame(project, selectedAge, selectedType, lang, selectedDifficulty);
    const customized: EducationalGame = {
      ...built,
      difficulty: selectedDifficulty,
      enableTimer,
      timePerTurnSeconds,
      enableLives,
      enableHints,
    };
    applyGameToProject(
      customized,
      isRtl
        ? 'تم إعداد اللعبة التفاعلية فورًا من محتوى الدرس وملاءمتها للفئة العمرية ومستوى الصعوبة.'
        : 'Interactive game built instantly from lesson content for the selected age group and difficulty.'
    );
    setViewMode('play');
  };

  const handleGenerateWithAI = async () => {
    if (isDemoMode || !isOnline) {
      handleGenerateInstantLocal();
      return;
    }
    setGenerating(true);
    setErrorMsg('');
    try {
      const lessonSummary = [
        project.analysis?.summary || '',
        ...(project.lessonPlan?.contentStages || []).map((s) => `${s.title}: ${s.summary}`),
      ]
        .filter(Boolean)
        .join('\n')
        .slice(0, 7500);

      const objectives = (project.lessonPlan?.objectives || [])
        .map((o) => o.text)
        .filter(Boolean)
        .slice(0, 12);

      const keyConcepts = [
        ...(project.analysis?.concepts || []).map((c) => `${c.term}: ${c.definition}`),
        ...(project.interactiveLesson?.flashcards || []).map((f) => `${f.front}: ${f.back}`),
      ]
        .filter(Boolean)
        .slice(0, 18);

      const { game } = await apiGenerateEducationalGame({
        title: project.title,
        subject: project.subject,
        stage: project.stage,
        grade: project.grade,
        language: lang,
        ageGroup: selectedAge,
        difficulty: selectedDifficulty,
        gameType: selectedType,
        itemCount,
        enableTimer,
        timePerTurnSeconds,
        enableLives,
        enableHints,
        lessonSummary: lessonSummary || project.title,
        objectives,
        keyConcepts,
        customInstruction: customInstruction.trim() || undefined,
      });

      const finalGame =
        getGameItemCount(game) > 0
          ? game
          : buildFallbackEducationalGame(project, selectedAge, selectedType, lang, selectedDifficulty);

      applyGameToProject(
        finalGame,
        isRtl
          ? 'تم توليد اللعبة التعليمية بالذكاء الاصطناعي وفق الفئة العمرية ومستوى الصعوبة بنجاح.'
          : 'AI educational game generated and tailored to age group and difficulty.'
      );
      setViewMode('play');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذر توليد اللعبة بالذكاء الاصطناعي حاليًا.'
          : 'Failed to generate AI game.';
      setErrorMsg(msg);
    } finally {
      setGenerating(false);
    }
  };

  if (readOnly) {
    if (!existingGame || !hasPlayableGame) {
      return (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          {isRtl ? 'لم يتم إعداد لعبة تفاعلية لهذا الدرس بعد.' : 'No interactive game has been created for this lesson yet.'}
        </div>
      );
    }
    return (
      <EducationalGamePlayer
        game={existingGame}
        lang={lang}
        lessonTitle={project.title}
        allowScoreSubmission={Boolean(onSubmitStudentScore)}
        onSubmitStudentScore={onSubmitStudentScore}
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Studio Top Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-pink-600 text-white flex items-center justify-center shrink-0">
            <Gamepad2 className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-base font-extrabold text-[#0B1F3A] dark:text-slate-100">
              {isRtl ? 'مركز الألعاب التفاعلية (Interactive Game Hub)' : 'Interactive Game Hub'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isRtl
                ? 'أنشئ وخصّص ألعابًا تعليمية تفاعلية (مطابقة المفردات، من سيربح المليون المصغّرة، فرز المفاهيم، رحلة الكنز) حسب الفئة العمرية والصعوبة.'
                : 'Build and customize age-adapted interactive classroom games including Memory Match and Mini Millionaire.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setViewMode('setup')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                viewMode === 'setup'
                  ? 'bg-[#0B1F3A] text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
              }`}
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>{isRtl ? 'إعداد وتوليد اللعبة' : 'Configure & Build'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (!hasPlayableGame) {
                  handleGenerateInstantLocal();
                } else {
                  setViewMode('play');
                }
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                viewMode === 'play'
                  ? 'bg-pink-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
              }`}
            >
              <Play className="w-3.5 h-3.5" />
              <span>{isRtl ? 'تشغيل اللعبة' : 'Play Game'}</span>
            </button>
          </div>

          {shareUrl && <QrShareCard url={shareUrl} title={existingGame?.title || project.title} lang={lang} compact />}

          {existingGame && hasPlayableGame && (
            <button
              type="button"
              onClick={() => {
                downloadStandaloneGameHtml(project, existingGame, lang);
                if (onNotify) {
                  onNotify(
                    isRtl
                      ? 'تم تنزيل ملف اللعبة التفاعلية (HTML) للعمل في الصف دون إنترنت.'
                      : 'Downloaded standalone offline HTML game.'
                  );
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[#A58032]" />
              <span>{isRtl ? 'تنزيل HTML' : 'Download HTML'}</span>
            </button>
          )}
        </div>
      </div>

      {/* MODE A: PLAY VIEW */}
      {viewMode === 'play' && existingGame && hasPlayableGame && (
        <div className="space-y-4">
          <EducationalGamePlayer game={existingGame} lang={lang} lessonTitle={project.title} />

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="space-y-0.5">
              <span className="font-extrabold text-[#0B1F3A] dark:text-slate-100">
                {isRtl ? 'توجيه تربوي للمعلّم: ' : 'Teacher Tip: '}
              </span>
              <span className="text-slate-600 dark:text-slate-300">
                {existingGame.teacherNotes ||
                  (isRtl
                    ? 'يمكنك تعديل محتوى اللعبة أو تغيير نوعها ومستوى الصعوبة في أي وقت.'
                    : 'You can edit items or switch game type and difficulty anytime.')}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setViewMode('setup');
                setShowEditor(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Edit3 className="w-3.5 h-3.5 text-[#A58032]" />
              <span>{isRtl ? 'تعديل محتوى اللعبة' : 'Edit Game Content'}</span>
            </button>
          </div>
        </div>
      )}

      {/* MODE B: SETUP, AI GENERATION & MANUAL EDITOR */}
      {viewMode === 'setup' && (
        <div className="space-y-5">
          {/* Step 1: Age Group + Difficulty */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100">
                  {isRtl ? '1. اختر الفئة العمرية ومستوى الصعوبة' : '1. Choose Age Group & Difficulty'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {isRtl
                    ? 'تتكيّف المفردات وحجم البطاقات وسرعة المؤقت والتلميحات تلقائيًا مع الفئة العمرية والصعوبة.'
                    : 'Vocabulary, card scale, timer pacing, and hints automatically adapt to age and difficulty.'}
                </p>
              </div>
              {project.grade && (
                <span className="text-xs font-bold text-[#A58032]">
                  {isRtl ? `صف الدرس الحالي: ${project.grade}` : `Lesson grade: ${project.grade}`}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {AGE_GROUP_LIST.map((ag) => {
                const isSelected = selectedAge === ag.id;
                const isRecommended = recommendedAge === ag.id;
                return (
                  <button
                    key={ag.id}
                    type="button"
                    onClick={() => handleSelectAge(ag.id)}
                    style={isSelected ? { borderColor: ag.accentHex, backgroundColor: ag.surfaceBg } : undefined}
                    className={`text-start rounded-xl border-2 p-4 transition-all space-y-2 ${
                      isSelected ? 'shadow-sm' : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="text-sm font-black"
                        style={{ color: isSelected ? ag.accentHex : '#0B1F3A' }}
                      >
                        {isRtl ? ag.labelAr : ag.labelEn}
                      </span>
                      <span className="text-[11px] font-extrabold font-mono-num text-slate-500 dark:text-slate-400">
                        {isRtl ? ag.ageRangeAr : ag.ageRangeEn}
                      </span>
                    </div>
                    <p className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      {isRtl ? ag.gradesAr : ag.gradesEn}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      {isRtl ? ag.descriptionAr : ag.descriptionEn}
                    </p>
                    {isRecommended && (
                      <p className="text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300 pt-1">
                        {isRtl ? '★ موصى به لهذا الدرس' : '★ Recommended for this lesson'}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Difficulty Override Selector */}
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
                <Gauge className="w-4 h-4 text-[#A58032]" />
                <span>{isRtl ? 'درجة الصعوبة المخصّصة:' : 'Difficulty Scaling:'}</span>
              </div>
              <div className="grid grid-cols-3 gap-2 flex-1 max-w-xl">
                {DIFFICULTY_LIST.map((d) => {
                  const active = selectedDifficulty === d.id;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => handleSelectDifficulty(d.id)}
                      className={`px-3 py-2 rounded-xl border text-center transition-colors ${
                        active
                          ? 'bg-[#0B1F3A] border-[#0B1F3A] text-white'
                          : 'bg-[#F7F9FC] dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-[#0B1F3A] dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600'
                      }`}
                    >
                      <p className="text-xs font-extrabold">{isRtl ? d.labelAr : d.labelEn}</p>
                      <p className={`text-[10px] mt-0.5 ${active ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'}`}>
                        {isRtl ? d.descAr : d.descEn}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Step 2: 5 Game Types */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div>
              <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100">
                {isRtl ? '2. اختر نمط اللعبة التفاعلية' : '2. Choose Interactive Game Engine'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isRtl
                  ? 'خمسة أنماط لعب تعليمية شيّقة تشمل مطابقة المفردات ومن سيربح المليون المصغّرة.'
                  : 'Five engaging game modes including Vocabulary Match and Mini Millionaire.'}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {GAME_TYPE_LIST.map((gt) => {
                const active = selectedType === gt.id;
                return (
                  <button
                    key={gt.id}
                    type="button"
                    onClick={() => setSelectedType(gt.id)}
                    className={`text-start rounded-xl border-2 p-4 transition-all space-y-3 ${
                      active
                        ? 'border-[#0B1F3A] bg-[#F7F9FC] dark:bg-slate-950 shadow-sm'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <div className={`w-12 h-12 rounded-xl ${gt.accentBg} flex items-center justify-center shadow-sm`}>
                      {GAME_ICONS[gt.id]}
                    </div>
                    <div className="space-y-1">
                      <h4 className="text-sm font-black text-[#0B1F3A] dark:text-slate-100">
                        {isRtl ? gt.titleAr : gt.titleEn}
                      </h4>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                        {isRtl ? gt.taglineAr : gt.taglineEn}
                      </p>
                      <p className="text-[11px] font-bold text-[#A58032] pt-1">
                        {isRtl ? gt.bestForAr : gt.bestForEn}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 3: Fine Controls & Generate */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100">
              {isRtl ? '3. خيارات اللعب والتوليد' : '3. Gameplay Settings & Generate'}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
                <label className="block font-bold text-[#0B1F3A] dark:text-slate-100">
                  {isRtl ? 'عدد العناصر / الجولات' : 'Number of Items'}
                </label>
                <input
                  type="number"
                  min={4}
                  max={10}
                  value={itemCount}
                  onChange={(e) => setItemCount(Math.min(10, Math.max(4, Number(e.target.value) || 6)))}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 font-mono-num font-bold text-[#0B1F3A] dark:text-slate-100"
                />
              </div>

              <div className="p-3 rounded-xl bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
                <label className="flex items-center justify-between font-bold text-[#0B1F3A] dark:text-slate-100 cursor-pointer">
                  <span>{isRtl ? 'تفعيل المؤقت الزمني' : 'Enable Timer'}</span>
                  <input
                    type="checkbox"
                    checked={enableTimer}
                    onChange={(e) => setEnableTimer(e.target.checked)}
                    className="w-4 h-4 accent-[#0B1F3A]"
                  />
                </label>
                {enableTimer && (
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="number"
                      min={15}
                      max={120}
                      value={timePerTurnSeconds}
                      onChange={(e) =>
                        setTimePerTurnSeconds(Math.min(120, Math.max(15, Number(e.target.value) || 30)))
                      }
                      className="w-20 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 font-mono-num font-bold"
                    />
                    <span className="text-slate-500 dark:text-slate-400">{isRtl ? 'ثانية' : 'sec'}</span>
                  </div>
                )}
              </div>

              <label className="p-3 rounded-xl bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between font-bold text-[#0B1F3A] dark:text-slate-100 cursor-pointer">
                <span>{isRtl ? 'نظام القلوب / المحاولات' : 'Lives / Hearts System'}</span>
                <input
                  type="checkbox"
                  checked={enableLives}
                  onChange={(e) => setEnableLives(e.target.checked)}
                  className="w-4 h-4 accent-[#0B1F3A]"
                />
              </label>

              <label className="p-3 rounded-xl bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between font-bold text-[#0B1F3A] dark:text-slate-100 cursor-pointer">
                <span>{isRtl ? 'إتاحة التلميحات للطلبة' : 'Allow Student Hints'}</span>
                <input
                  type="checkbox"
                  checked={enableHints}
                  onChange={(e) => setEnableHints(e.target.checked)}
                  className="w-4 h-4 accent-[#0B1F3A]"
                />
              </label>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
                {isRtl
                  ? 'توجيه إضافي اختياري للذكاء الاصطناعي (مثلاً: التركيز على القيم أو أمثلة حياتية)'
                  : 'Optional AI instruction (e.g., focus on key terms or everyday examples)'}
              </label>
              <input
                type="text"
                value={customInstruction}
                onChange={(e) => setCustomInstruction(e.target.value)}
                placeholder={
                  isRtl
                    ? 'اختياري — اتركه فارغًا للتوليد المتوازن المباشر من نص الدرس...'
                    : 'Optional — leave blank for balanced generation from the lesson...'
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950 text-xs font-medium text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#0B1F3A] focus:bg-white"
              />
            </div>

            {errorMsg && (
              <div className="px-4 py-3 rounded-xl bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800/70 text-xs font-bold text-rose-800 dark:text-rose-200">
                {errorMsg}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                disabled={generating}
                onClick={() => void handleGenerateWithAI()}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-pink-600 text-white text-xs sm:text-sm font-extrabold hover:bg-pink-700 transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                {generating ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>
                  {generating
                    ? isRtl
                      ? 'جارٍ إعداد اللعبة بالذكاء الاصطناعي...'
                      : 'Generating AI Game...'
                    : isRtl
                    ? 'توليد اللعبة بالذكاء الاصطناعي'
                    : 'Generate Game with AI'}
                </span>
              </button>

              <button
                type="button"
                disabled={generating}
                onClick={handleGenerateInstantLocal}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs sm:text-sm font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <Zap className="w-4 h-4 text-[#A58032]" />
                <span>{isRtl ? 'إنشاء فوري من محتوى الدرس' : 'Build Instantly from Lesson'}</span>
              </button>

              {existingGame && hasPlayableGame && (
                <button
                  type="button"
                  onClick={() => setShowEditor((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-4 py-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
                >
                  <Edit3 className="w-3.5 h-3.5 text-[#A58032]" />
                  <span>
                    {showEditor
                      ? isRtl
                        ? 'إخفاء محرر العناصر'
                        : 'Hide Item Editor'
                      : isRtl
                      ? 'تعديل عناصر اللعبة الحالية يدويًا'
                      : 'Edit Current Game Manually'}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Step 4: Manual Inline Editor for Existing Game */}
          {showEditor && existingGame && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
                <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100">
                  {isRtl ? 'تعديل محتوى اللعبة يدويًا' : 'Manual Game Content Editor'}
                </h3>
                <button
                  type="button"
                  onClick={() => setViewMode('play')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132C4E] whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'معاينة وتشغيل' : 'Preview & Play'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {isRtl ? 'عنوان اللعبة' : 'Game Title'}
                  </label>
                  <input
                    type="text"
                    value={existingGame.title}
                    onChange={(e) => applyGameToProject({ ...existingGame, title: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-[#0B1F3A] dark:text-slate-100 font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-600 dark:text-slate-300 mb-1">
                    {isRtl ? 'وصف مختصر' : 'Subtitle'}
                  </label>
                  <input
                    type="text"
                    value={existingGame.subtitle}
                    onChange={(e) => applyGameToProject({ ...existingGame, subtitle: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-[#0B1F3A] dark:text-slate-100"
                  />
                </div>
              </div>

              {existingGame.gameType === 'memory_match' && (
                <div className="space-y-3">
                  {(existingGame.memoryPairs || []).map((pair, idx) => (
                    <div
                      key={pair.id}
                      className="p-3 rounded-xl bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center text-xs"
                    >
                      <input
                        type="text"
                        value={pair.cardA}
                        onChange={(e) => {
                          const next = [...(existingGame.memoryPairs || [])];
                          next[idx] = { ...pair, cardA: e.target.value };
                          applyGameToProject({ ...existingGame, memoryPairs: next });
                        }}
                        placeholder={isRtl ? 'البطاقة الأولى (المفهوم)' : 'Card A (Concept)'}
                        className="sm:col-span-4 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 font-semibold"
                      />
                      <input
                        type="text"
                        value={pair.cardB}
                        onChange={(e) => {
                          const next = [...(existingGame.memoryPairs || [])];
                          next[idx] = { ...pair, cardB: e.target.value };
                          applyGameToProject({ ...existingGame, memoryPairs: next });
                        }}
                        placeholder={isRtl ? 'البطاقة الثانية (المطابق)' : 'Card B (Match)'}
                        className="sm:col-span-4 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                      />
                      <input
                        type="text"
                        value={pair.explanation}
                        onChange={(e) => {
                          const next = [...(existingGame.memoryPairs || [])];
                          next[idx] = { ...pair, explanation: e.target.value };
                          applyGameToProject({ ...existingGame, memoryPairs: next });
                        }}
                        placeholder={isRtl ? 'توضيح عند المطابقة' : 'Takeaway note'}
                        className="sm:col-span-3 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const next = (existingGame.memoryPairs || []).filter((_, i) => i !== idx);
                          applyGameToProject({ ...existingGame, memoryPairs: next });
                        }}
                        className="sm:col-span-1 p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg justify-self-center"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      const next = [
                        ...(existingGame.memoryPairs || []),
                        {
                          id: `mp_${Date.now()}`,
                          cardA: isRtl ? 'مفهوم جديد' : 'New concept',
                          cardB: isRtl ? 'التعريف المقابل' : 'Matching definition',
                          explanation: '',
                        },
                      ];
                      applyGameToProject({ ...existingGame, memoryPairs: next });
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isRtl ? 'إضافة زوج بطاقات' : 'Add Card Pair'}</span>
                  </button>
                </div>
              )}

              {existingGame.gameType === 'concept_sort' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                    {(existingGame.sortBuckets || []).map((bkt, bIdx) => (
                      <div key={bkt.id} className="p-2.5 rounded-lg bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
                        <label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                          {isRtl ? `اسم السلة ${bIdx + 1}` : `Bucket ${bIdx + 1}`}
                        </label>
                        <input
                          type="text"
                          value={bkt.label}
                          onChange={(e) => {
                            const next = [...(existingGame.sortBuckets || [])];
                            next[bIdx] = { ...bkt, label: e.target.value };
                            applyGameToProject({ ...existingGame, sortBuckets: next });
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 font-bold"
                        />
                      </div>
                    ))}
                  </div>
                  <div className="space-y-2">
                    {(existingGame.sortItems || []).map((item, idx) => (
                      <div
                        key={item.id}
                        className="p-3 rounded-xl bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center text-xs"
                      >
                        <input
                          type="text"
                          value={item.text}
                          onChange={(e) => {
                            const next = [...(existingGame.sortItems || [])];
                            next[idx] = { ...item, text: e.target.value };
                            applyGameToProject({ ...existingGame, sortItems: next });
                          }}
                          className="sm:col-span-5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 font-semibold"
                        />
                        <select
                          value={item.bucketIndex}
                          onChange={(e) => {
                            const next = [...(existingGame.sortItems || [])];
                            next[idx] = { ...item, bucketIndex: Number(e.target.value) };
                            applyGameToProject({ ...existingGame, sortItems: next });
                          }}
                          className="sm:col-span-3 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 font-bold"
                        >
                          {(existingGame.sortBuckets || []).map((b, bi) => (
                            <option key={b.id} value={bi}>
                              {b.label}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={item.explanation}
                          onChange={(e) => {
                            const next = [...(existingGame.sortItems || [])];
                            next[idx] = { ...item, explanation: e.target.value };
                            applyGameToProject({ ...existingGame, sortItems: next });
                          }}
                          placeholder={isRtl ? 'التعليل' : 'Explanation'}
                          className="sm:col-span-3 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const next = (existingGame.sortItems || []).filter((_, i) => i !== idx);
                            applyGameToProject({ ...existingGame, sortItems: next });
                          }}
                          className="sm:col-span-1 p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg justify-self-center"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        const next = [
                          ...(existingGame.sortItems || []),
                          {
                            id: `si_${Date.now()}`,
                            text: isRtl ? 'عنصر جديد للفرز' : 'New item to sort',
                            bucketIndex: 0,
                            explanation: '',
                          },
                        ];
                        applyGameToProject({ ...existingGame, sortItems: next });
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{isRtl ? 'إضافة عنصر للفرز' : 'Add Sort Item'}</span>
                    </button>
                  </div>
                </div>
              )}

              {existingGame.gameType === 'treasure_path' && (
                <div className="space-y-3">
                  {(existingGame.pathStations || []).map((st, idx) => (
                    <div
                      key={st.id}
                      className="p-3.5 rounded-xl bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <input
                          type="text"
                          value={st.title}
                          onChange={(e) => {
                            const next = [...(existingGame.pathStations || [])];
                            next[idx] = { ...st, title: e.target.value };
                            applyGameToProject({ ...existingGame, pathStations: next });
                          }}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 font-extrabold text-[#0B1F3A] dark:text-slate-100"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const next = (existingGame.pathStations || []).filter((_, i) => i !== idx);
                            applyGameToProject({ ...existingGame, pathStations: next });
                          }}
                          className="p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={st.challenge}
                        onChange={(e) => {
                          const next = [...(existingGame.pathStations || [])];
                          next[idx] = { ...st, challenge: e.target.value };
                          applyGameToProject({ ...existingGame, pathStations: next });
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 font-semibold"
                      />
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {st.options.map((opt, oi) => (
                          <div key={oi} className="flex items-center gap-2">
                            <input
                              type="radio"
                              name={`st_correct_${st.id}`}
                              checked={st.correctIndex === oi}
                              onChange={() => {
                                const next = [...(existingGame.pathStations || [])];
                                next[idx] = { ...st, correctIndex: oi };
                                applyGameToProject({ ...existingGame, pathStations: next });
                              }}
                            />
                            <input
                              type="text"
                              value={opt}
                              onChange={(e) => {
                                const nextOpts = [...st.options];
                                nextOpts[oi] = e.target.value;
                                const next = [...(existingGame.pathStations || [])];
                                next[idx] = { ...st, options: nextOpts };
                                applyGameToProject({ ...existingGame, pathStations: next });
                              }}
                              className="flex-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      const count = (existingGame.pathStations || []).length + 1;
                      const next = [
                        ...(existingGame.pathStations || []),
                        {
                          id: `st_${Date.now()}`,
                          title: isRtl ? `المحطة ${count}` : `Station ${count}`,
                          challenge: isRtl ? 'اكتب سؤال المحطة هنا...' : 'Write station challenge here...',
                          options: isRtl
                            ? ['الإجابة الصحيحة', 'خيار بديل 1', 'خيار بديل 2']
                            : ['Correct Answer', 'Distractor 1', 'Distractor 2'],
                          correctIndex: 0,
                          hint: '',
                          rewardFact: '',
                        },
                      ];
                      applyGameToProject({ ...existingGame, pathStations: next });
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isRtl ? 'إضافة محطة جديدة' : 'Add Station'}</span>
                  </button>
                </div>
              )}

              {existingGame.gameType === 'word_builder' && (
                <div className="space-y-3">
                  {(existingGame.wordPuzzles || []).map((wp, idx) => (
                    <div
                      key={wp.id}
                      className="p-3 rounded-xl bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center text-xs"
                    >
                      <input
                        type="text"
                        value={wp.clue}
                        onChange={(e) => {
                          const next = [...(existingGame.wordPuzzles || [])];
                          next[idx] = { ...wp, clue: e.target.value };
                          applyGameToProject({ ...existingGame, wordPuzzles: next });
                        }}
                        placeholder={isRtl ? 'اللغز أو الوصف' : 'Clue'}
                        className="sm:col-span-5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 font-semibold"
                      />
                      <input
                        type="text"
                        value={wp.answerWord}
                        onChange={(e) => {
                          const next = [...(existingGame.wordPuzzles || [])];
                          next[idx] = { ...wp, answerWord: cleanWordForTiles(e.target.value) };
                          applyGameToProject({ ...existingGame, wordPuzzles: next });
                        }}
                        placeholder={isRtl ? 'الكلمة الصحيحة' : 'Answer Word'}
                        className="sm:col-span-3 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 font-bold text-[#0B1F3A] dark:text-slate-100"
                      />
                      <input
                        type="text"
                        value={wp.hint}
                        onChange={(e) => {
                          const next = [...(existingGame.wordPuzzles || [])];
                          next[idx] = { ...wp, hint: e.target.value };
                          applyGameToProject({ ...existingGame, wordPuzzles: next });
                        }}
                        placeholder={isRtl ? 'تلميح' : 'Hint'}
                        className="sm:col-span-3 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const next = (existingGame.wordPuzzles || []).filter((_, i) => i !== idx);
                          applyGameToProject({ ...existingGame, wordPuzzles: next });
                        }}
                        className="sm:col-span-1 p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg justify-self-center"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      const next = [
                        ...(existingGame.wordPuzzles || []),
                        {
                          id: `wp_${Date.now()}`,
                          clue: isRtl ? 'وصف المصطلح الجديد...' : 'Clue for new term...',
                          answerWord: isRtl ? 'مفهوم' : 'Concept',
                          hint: '',
                        },
                      ];
                      applyGameToProject({ ...existingGame, wordPuzzles: next });
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isRtl ? 'إضافة لغز كلمة' : 'Add Word Puzzle'}</span>
                  </button>
                </div>
              )}

              {existingGame.gameType === 'mini_millionaire' && (
                <div className="space-y-3">
                  {(existingGame.millionaireQuestions || []).map((mq, idx) => (
                    <div
                      key={mq.id}
                      className="p-3.5 rounded-xl bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-extrabold text-[#A58032] font-mono-num">
                          {isRtl
                            ? `السؤال ${idx + 1} · ${mq.prize.toLocaleString()} نقطة`
                            : `Question ${idx + 1} · ${mq.prize.toLocaleString()} pts`}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const next = (existingGame.millionaireQuestions || []).filter((_, i) => i !== idx);
                            applyGameToProject({ ...existingGame, millionaireQuestions: next });
                          }}
                          className="p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={mq.question}
                        onChange={(e) => {
                          const next = [...(existingGame.millionaireQuestions || [])];
                          next[idx] = { ...mq, question: e.target.value };
                          applyGameToProject({ ...existingGame, millionaireQuestions: next });
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 font-semibold"
                      />
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {mq.options.map((opt, oi) => (
                          <div key={oi} className="flex items-center gap-2">
                            <input
                              type="radio"
                              name={`mq_correct_${mq.id}`}
                              checked={mq.correctIndex === oi}
                              onChange={() => {
                                const next = [...(existingGame.millionaireQuestions || [])];
                                next[idx] = { ...mq, correctIndex: oi };
                                applyGameToProject({ ...existingGame, millionaireQuestions: next });
                              }}
                            />
                            <input
                              type="text"
                              value={opt}
                              onChange={(e) => {
                                const nextOpts = [...mq.options];
                                nextOpts[oi] = e.target.value;
                                const next = [...(existingGame.millionaireQuestions || [])];
                                next[idx] = { ...mq, options: nextOpts };
                                applyGameToProject({ ...existingGame, millionaireQuestions: next });
                              }}
                              className="flex-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      const count = (existingGame.millionaireQuestions || []).length;
                      const next = [
                        ...(existingGame.millionaireQuestions || []),
                        {
                          id: `mq_${Date.now()}`,
                          level: count + 1,
                          prize: MILLIONAIRE_PRIZE_LADDER[Math.min(MILLIONAIRE_PRIZE_LADDER.length - 1, count)] || 1000000,
                          question: isRtl ? 'اكتب سؤال المليون هنا...' : 'Write Millionaire question here...',
                          options: isRtl
                            ? ['الإجابة الصحيحة', 'خيار بديل 1', 'خيار بديل 2', 'خيار بديل 3']
                            : ['Correct Answer', 'Choice 2', 'Choice 3', 'Choice 4'],
                          correctIndex: 0,
                          hint: '',
                          explanation: '',
                        },
                      ];
                      applyGameToProject({ ...existingGame, millionaireQuestions: next });
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isRtl ? 'إضافة سؤال لسلّم المليون' : 'Add Millionaire Question'}</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const InteractiveGameHub = EducationalGameStudio;
