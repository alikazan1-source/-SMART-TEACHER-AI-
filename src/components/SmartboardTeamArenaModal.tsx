import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  RotateCcw,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AppLanguage,
  CompetitionQuestion,
  ElectronicCompetition,
} from '../types/lesson';
import { playCompetitionChime } from '../services/competitionService';
import { QuizArenaCountdownTimer } from './QuizArenaCountdownTimer';

interface SmartboardTeam {
  id: string;
  name: string;
  color: string;
  score: number;
  correct: number;
  streak: number;
}

interface SmartboardTeamArenaModalProps {
  open: boolean;
  competition: ElectronicCompetition;
  lessonTitle: string;
  lang: AppLanguage;
  onClose: () => void;
}

const TEAM_PALETTES = [
  { color: '#14532D', defaultAr: 'فريق النور', defaultEn: 'Team Al-Noor' },
  { color: '#0B1F3A', defaultAr: 'فريق الحكمة', defaultEn: 'Team Al-Hikmah' },
  { color: '#A58032', defaultAr: 'فريق الإحسان', defaultEn: 'Team Al-Ihsan' },
  { color: '#7C2D12', defaultAr: 'فريق التميّز', defaultEn: 'Team Excellence' },
];

const OPTION_LETTERS_AR = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];
const OPTION_LETTERS_EN = ['A', 'B', 'C', 'D', 'E', 'F'];

function extractQuestionChoices(q: CompetitionQuestion, isRtl: boolean): {
  choices: string[];
  correctIndex: number;
  answerText: string;
} {
  if (q.type === 'true_false_justify') {
    const choices = isRtl ? ['عبارة صحيحة ✓', 'عبارة خاطئة ✗'] : ['True ✓', 'False ✗'];
    const correctIndex = q.isTrue === false ? 1 : 0;
    return {
      choices,
      correctIndex,
      answerText: `${choices[correctIndex]}${q.justification ? ` — ${q.justification}` : ''}`,
    };
  }
  if (Array.isArray(q.options) && q.options.length >= 2) {
    const cIdx =
      typeof q.correctIndex === 'number' && q.correctIndex >= 0 && q.correctIndex < q.options.length
        ? q.correctIndex
        : Array.isArray(q.correctIndices) && q.correctIndices.length > 0
        ? q.correctIndices[0]
        : 0;
    return {
      choices: q.options,
      correctIndex: cIdx,
      answerText: q.options[cIdx] || q.pedagogicalFeedback || '',
    };
  }
  return {
    choices: [],
    correctIndex: -1,
    answerText: q.pedagogicalFeedback || q.justification || '',
  };
}

export const SmartboardTeamArenaModal: React.FC<SmartboardTeamArenaModalProps> = ({
  open,
  competition,
  lessonTitle,
  lang,
  onClose,
}) => {
  const isRtl = lang === 'ar';
  const questions = competition.questions || [];
  const defaultSeconds = Math.max(10, Math.min(180, competition.defaultTimePerQuestion || 30));

  const [phase, setPhase] = useState<'setup' | 'live' | 'podium'>('setup');
  const [teamCount, setTeamCount] = useState<number>(
    Math.min(4, Math.max(2, competition.teams?.length || 3))
  );
  const [teams, setTeams] = useState<SmartboardTeam[]>(() =>
    TEAM_PALETTES.slice(0, Math.min(4, Math.max(2, competition.teams?.length || 3))).map((p, i) => ({
      id: `sb_team_${i}`,
      name: competition.teams?.[i]?.name || (isRtl ? p.defaultAr : p.defaultEn),
      color: p.color,
      score: 0,
      correct: 0,
      streak: 0,
    }))
  );
  const [activeTeamIdx, setActiveTeamIdx] = useState(0);
  const [questionIdx, setQuestionIdx] = useState(0);
  const [selectedChoiceIdx, setSelectedChoiceIdx] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [timerPaused, setTimerPaused] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(defaultSeconds);
  const [soundOn, setSoundOn] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const currentQuestion = questions[questionIdx];
  const parsedQuestion = useMemo(
    () => (currentQuestion ? extractQuestionChoices(currentQuestion, isRtl) : null),
    [currentQuestion, isRtl]
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const handleSetTeamCount = (count: number) => {
    const safe = Math.min(4, Math.max(2, count));
    setTeamCount(safe);
    setTeams((prev) =>
      TEAM_PALETTES.slice(0, safe).map((p, i) => ({
        id: prev[i]?.id || `sb_team_${i}`,
        name: prev[i]?.name || competition.teams?.[i]?.name || (isRtl ? p.defaultAr : p.defaultEn),
        color: p.color,
        score: 0,
        correct: 0,
        streak: 0,
      }))
    );
  };

  const resetQuestionState = useCallback(
    (nextIdx: number) => {
      setQuestionIdx(nextIdx);
      setSelectedChoiceIdx(null);
      setRevealed(false);
      setTimerPaused(false);
      const qTime = questions[nextIdx]?.timeLimitSeconds || defaultSeconds;
      setSecondsLeft(Math.max(10, Math.min(180, qTime)));
    },
    [questions, defaultSeconds]
  );

  const startMatch = () => {
    setTeams((prev) => prev.map((t) => ({ ...t, score: 0, correct: 0, streak: 0 })));
    setActiveTeamIdx(0);
    setPhase('live');
    resetQuestionState(0);
    if (soundOn) playCompetitionChime('select');
  };

  const currentLimit = Math.max(
    10,
    Math.min(180, currentQuestion?.timeLimitSeconds || defaultSeconds)
  );

  // Real-time countdown tick while live and unrevealed
  useEffect(() => {
    if (!open || phase !== 'live' || revealed || timerPaused) return;
    if (secondsLeft <= 0) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        const next = Math.max(0, prev - 1);
        if (soundOn && next > 0 && next <= 5) {
          playCompetitionChime('tick');
        }
        if (next === 0) {
          if (soundOn) playCompetitionChime('timeout');
          setRevealed(true);
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [open, phase, revealed, timerPaused, secondsLeft, soundOn]);

  const awardActiveTeam = (isCorrect: boolean) => {
    const basePts = currentQuestion?.points || 100;
    const speedBonus =
      isCorrect && competition.enableSpeedBonus !== false
        ? Math.round((secondsLeft / Math.max(1, currentLimit)) * 30)
        : 0;
    setTeams((prev) =>
      prev.map((t, idx) => {
        if (idx !== activeTeamIdx) return t;
        if (isCorrect) {
          const nextStreak = t.streak + 1;
          const streakBonus = nextStreak >= 3 ? 25 : 0;
          return {
            ...t,
            score: t.score + basePts + speedBonus + streakBonus,
            correct: t.correct + 1,
            streak: nextStreak,
          };
        }
        return { ...t, streak: 0 };
      })
    );
    if (soundOn) {
      playCompetitionChime(isCorrect ? 'correct' : 'wrong');
    }
  };

  const handleSelectChoice = (choiceIdx: number) => {
    if (revealed || !parsedQuestion) return;
    setSelectedChoiceIdx(choiceIdx);
    setRevealed(true);
    awardActiveTeam(choiceIdx === parsedQuestion.correctIndex);
  };

  const handleAdjustTeamScore = (teamIdx: number, delta: number) => {
    setTeams((prev) =>
      prev.map((t, idx) =>
        idx === teamIdx ? { ...t, score: Math.max(0, t.score + delta) } : t
      )
    );
  };

  const handleNextQuestion = () => {
    if (questionIdx + 1 >= questions.length) {
      setPhase('podium');
      if (soundOn) playCompetitionChime('victory');
      return;
    }
    setActiveTeamIdx((prev) => (prev + 1) % teams.length);
    resetQuestionState(questionIdx + 1);
  };

  const handlePrevQuestion = () => {
    if (questionIdx <= 0) return;
    resetQuestionState(questionIdx - 1);
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen?.();
        setIsFullscreen(false);
      }
    } catch {
      // Ignore fullscreen denial in restricted iframes
    }
  };

  if (!open) return null;

  const sortedStandings = [...teams].sort((a, b) => b.score - a.score);
  const activeTeam = teams[activeTeamIdx] || teams[0];
  const letters = isRtl ? OPTION_LETTERS_AR : OPTION_LETTERS_EN;

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[70] bg-[#071529] text-white flex flex-col overflow-hidden"
    >
      {/* Top Smartboard Control Strip */}
      <header className="px-5 py-3.5 bg-[#0B1F3A] border-b border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#C6A253]/20 border border-[#C6A253]/50 flex items-center justify-center shrink-0">
            <Trophy className="w-5 h-5 text-[#E5C97B]" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-[#E5C97B] truncate">
              {isRtl ? 'وضع السبورة الذكية — منافسة فرق الصف' : 'Smartboard Classroom Team Arena'}
            </p>
            <h2 className="text-sm sm:text-base font-extrabold text-white truncate">
              {competition.title || lessonTitle}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {phase === 'live' && (
            <span className="px-3 py-1.5 rounded-lg bg-white/10 text-xs font-mono-num font-bold text-[#E5C97B]">
              {isRtl
                ? `السؤال ${questionIdx + 1} / ${questions.length}`
                : `Question ${questionIdx + 1} / ${questions.length}`}
            </span>
          )}
          <button
            type="button"
            onClick={() => setSoundOn((s) => !s)}
            className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
            aria-label={isRtl ? 'تبديل الصوت' : 'Toggle sound'}
          >
            {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-slate-400" />}
          </button>
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
            aria-label={isRtl ? 'ملء الشاشة' : 'Toggle fullscreen'}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600/90 hover:bg-rose-600 text-white text-xs font-bold transition-colors"
          >
            <X className="w-4 h-4" />
            <span>{isRtl ? 'إنهاء العرض' : 'Exit Smartboard'}</span>
          </button>
        </div>
      </header>

      {/* Main Stage */}
      <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 flex flex-col gap-6 max-w-7xl w-full mx-auto">
        {phase === 'setup' && (
          <div className="my-auto max-w-3xl w-full mx-auto bg-[#0B1F3A] border border-white/15 rounded-2xl p-6 sm:p-8 space-y-6">
            <div className="text-center space-y-2">
              <h3 className="text-2xl sm:text-3xl font-extrabold text-white">
                {isRtl ? 'إعداد فرق الصف قبل الانطلاق' : 'Configure Classroom Teams'}
              </h3>
              <p className="text-sm text-slate-300">
                {isRtl
                  ? `المسابقة جاهزة بعدد ${questions.length} سؤالًا · اختر عدد الفرق وعدّل أسماءها للعرض على السبورة الذكية.`
                  : `${questions.length} questions ready · Choose 2–4 classroom teams and customize their names for smartboard play.`}
              </p>
            </div>

            <div className="flex items-center justify-center gap-2">
              {[2, 3, 4].map((num) => (
                <button
                  key={num}
                  type="button"
                  onClick={() => handleSetTeamCount(num)}
                  className={`px-5 py-2.5 rounded-xl text-sm font-extrabold transition-colors ${
                    teamCount === num
                      ? 'bg-[#C6A253] text-[#0B1F3A]'
                      : 'bg-white/10 text-slate-200 hover:bg-white/15'
                  }`}
                >
                  {isRtl ? `${num} فرق` : `${num} Teams`}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {teams.map((team, idx) => (
                <div
                  key={team.id}
                  className="flex items-center gap-3 p-3.5 rounded-xl bg-white/5 border border-white/10"
                >
                  <span
                    className="w-9 h-9 rounded-lg flex items-center justify-center font-mono-num font-black text-sm text-white shrink-0"
                    style={{ backgroundColor: team.color }}
                  >
                    {idx + 1}
                  </span>
                  <input
                    type="text"
                    value={team.name}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTeams((prev) =>
                        prev.map((t, i) => (i === idx ? { ...t, name: val } : t))
                      );
                    }}
                    className="w-full bg-transparent border-b border-white/20 focus:border-[#C6A253] outline-none py-1 text-base font-bold text-white"
                    aria-label={isRtl ? `اسم الفريق ${idx + 1}` : `Team ${idx + 1} name`}
                  />
                </div>
              ))}
            </div>

            <div className="flex justify-center pt-2">
              <button
                type="button"
                disabled={questions.length === 0}
                onClick={startMatch}
                className="inline-flex items-center gap-2.5 px-8 py-4 rounded-xl bg-[#C6A253] hover:bg-[#D8BA75] text-[#0B1F3A] text-base sm:text-lg font-black transition-colors disabled:opacity-50"
              >
                <Users className="w-5 h-5" />
                <span>{isRtl ? 'بدء المنافسة على السبورة الذكية' : 'Launch Smartboard Match'}</span>
              </button>
            </div>
          </div>
        )}

        {phase === 'live' && currentQuestion && parsedQuestion && (
          <>
            {/* Live Classroom Scoreboard Row */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {teams.map((team, idx) => {
                const isTurn = idx === activeTeamIdx;
                return (
                  <div
                    key={team.id}
                    onClick={() => setActiveTeamIdx(idx)}
                    className={`cursor-pointer rounded-2xl p-4 border-2 transition-all ${
                      isTurn
                        ? 'bg-[#122D52] border-[#C6A253] shadow-lg'
                        : 'bg-[#0B1F3A] border-white/10 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm sm:text-base font-extrabold truncate text-white">
                        {team.name}
                      </span>
                      {isTurn && (
                        <span className="text-[11px] font-black text-[#E5C97B] shrink-0">
                          {isRtl ? 'الدور الآن' : 'Active Turn'}
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex items-end justify-between gap-2">
                      <span className="text-3xl sm:text-4xl font-black font-mono-num text-[#E5C97B]">
                        {team.score}
                      </span>
                      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => handleAdjustTeamScore(idx, -10)}
                          className="w-7 h-7 rounded-lg bg-white/10 hover:bg-rose-600/80 flex items-center justify-center text-white"
                          title={isRtl ? 'خصم 10 نقاط' : 'Subtract 10 pts'}
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAdjustTeamScore(idx, 10)}
                          className="w-7 h-7 rounded-lg bg-white/10 hover:bg-emerald-600/80 flex items-center justify-center text-white"
                          title={isRtl ? 'إضافة 10 نقاط تحفيزية' : 'Add 10 bonus pts'}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Active Question Card + Live Countdown Timer */}
            <div className="flex-1 bg-[#0B1F3A] border border-white/15 rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-5">
                <div className="space-y-2 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#E5C97B]">
                    <span>
                      {isRtl ? `دور: ${activeTeam?.name}` : `Turn: ${activeTeam?.name}`}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num">
                      {isRtl
                        ? `${currentQuestion.points || 100} نقطة`
                        : `${currentQuestion.points || 100} pts`}
                    </span>
                  </div>
                  <h3 className="text-xl sm:text-2xl lg:text-3xl font-extrabold text-white leading-relaxed">
                    {currentQuestion.prompt}
                  </h3>
                </div>

                <div className="shrink-0">
                  <QuizArenaCountdownTimer
                    remainingMs={secondsLeft * 1000}
                    totalMs={currentLimit * 1000}
                    paused={timerPaused}
                    locked={revealed}
                    timedOut={secondsLeft <= 0}
                    surface="dark"
                    lang={lang}
                    onTogglePause={() => setTimerPaused((p) => !p)}
                    onAddTime={(sec: number) => setSecondsLeft((s) => Math.min(240, s + sec))}
                  />
                </div>
              </div>

              {/* High-Contrast Smartboard Options */}
              {parsedQuestion.choices.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {parsedQuestion.choices.map((choice, cIdx) => {
                    const isCorrect = cIdx === parsedQuestion.correctIndex;
                    const isPicked = selectedChoiceIdx === cIdx;
                    let cardStyle =
                      'bg-white/5 border-white/15 hover:bg-white/10 hover:border-[#C6A253] text-white';
                    if (revealed) {
                      if (isCorrect) {
                        cardStyle = 'bg-emerald-600/30 border-emerald-400 text-white';
                      } else if (isPicked) {
                        cardStyle = 'bg-rose-600/30 border-rose-400 text-white';
                      } else {
                        cardStyle = 'bg-white/5 border-white/10 text-slate-400 opacity-65';
                      }
                    }

                    return (
                      <button
                        key={cIdx}
                        type="button"
                        disabled={revealed}
                        onClick={() => handleSelectChoice(cIdx)}
                        className={`p-5 rounded-2xl border-2 text-start flex items-center gap-4 transition-all ${cardStyle}`}
                      >
                        <span className="w-11 h-11 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center font-extrabold text-lg shrink-0">
                          {letters[cIdx] || cIdx + 1}
                        </span>
                        <span className="text-base sm:text-xl font-bold leading-snug flex-1">
                          {choice}
                        </span>
                        {revealed && isCorrect && (
                          <CheckCircle2 className="w-6 h-6 text-emerald-300 shrink-0" />
                        )}
                        {revealed && isPicked && !isCorrect && (
                          <XCircle className="w-6 h-6 text-rose-300 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="p-6 rounded-2xl bg-white/5 border border-white/15 space-y-4">
                  <p className="text-base text-slate-200">
                    {isRtl
                      ? 'سؤال شفوي / نقاشي للسبورة الذكية — امنح النقاط للفريق المجيب بعد كشف الإجابة النموذجية.'
                      : 'Oral / open smartboard round — reveal the model answer and award points to the answering team.'}
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setRevealed(true);
                        awardActiveTeam(true);
                      }}
                      disabled={revealed}
                      className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{isRtl ? 'إجابة صحيحة (+نقاط للفريق)' : 'Correct (+Team Points)'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRevealed(true);
                        awardActiveTeam(false);
                      }}
                      disabled={revealed}
                      className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-sm disabled:opacity-50"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>{isRtl ? 'إجابة غير دقيقة' : 'Incorrect'}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Revealed Answer Explanation */}
              {revealed && (parsedQuestion.answerText || currentQuestion.pedagogicalFeedback) && (
                <div className="p-4 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-sm sm:text-base text-emerald-100 leading-relaxed">
                  <strong className="text-[#E5C97B] me-2">
                    {isRtl ? 'التوضيح التربوي:' : 'Explanation:'}
                  </strong>
                  <span>{currentQuestion.pedagogicalFeedback || parsedQuestion.answerText}</span>
                </div>
              )}

              {/* Bottom Navigation Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-white/10">
                <button
                  type="button"
                  disabled={questionIdx === 0}
                  onClick={handlePrevQuestion}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-sm font-bold disabled:opacity-40"
                >
                  {isRtl ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
                  <span>{isRtl ? 'السؤال السابق' : 'Previous'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setRevealed((r) => !r)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-sm font-bold text-[#E5C97B]"
                >
                  {revealed ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  <span>
                    {revealed
                      ? isRtl
                        ? 'إخفاء الإجابة'
                        : 'Hide Answer'
                      : isRtl
                      ? 'كشف الإجابة النموذجية'
                      : 'Reveal Answer'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleNextQuestion}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#C6A253] hover:bg-[#D8BA75] text-[#0B1F3A] text-sm font-black"
                >
                  <span>
                    {questionIdx + 1 >= questions.length
                      ? isRtl
                        ? 'عرض منصة التتويج'
                        : 'Show Final Podium'
                      : isRtl
                      ? 'السؤال التالي'
                      : 'Next Question'}
                  </span>
                  {isRtl ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </>
        )}

        {phase === 'podium' && (
          <div className="my-auto max-w-3xl w-full mx-auto bg-[#0B1F3A] border border-[#C6A253]/40 rounded-2xl p-8 text-center space-y-6">
            <Award className="w-14 h-14 text-[#E5C97B] mx-auto" />
            <div className="space-y-1">
              <p className="text-xs font-bold text-[#E5C97B]">
                {isRtl ? 'نتائج منافسة فرق الصف' : 'Classroom Team Standings'}
              </p>
              <h3 className="text-3xl font-black text-white">
                {isRtl
                  ? `تهانينا لـ ${sortedStandings[0]?.name || ''}!`
                  : `Congratulations ${sortedStandings[0]?.name || ''}!`}
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-start">
              {sortedStandings.map((team, rank) => (
                <div
                  key={team.id}
                  className={`p-5 rounded-2xl border ${
                    rank === 0
                      ? 'bg-[#C6A253]/20 border-[#C6A253]'
                      : 'bg-white/5 border-white/15'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-extrabold text-white">
                      #{rank + 1} · {team.name}
                    </span>
                    <span className="text-2xl font-black font-mono-num text-[#E5C97B]">
                      {team.score}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 mt-1 font-mono-num">
                    {isRtl ? `إجابات صحيحة: ${team.correct}` : `Correct answers: ${team.correct}`}
                  </p>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={startMatch}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#C6A253] hover:bg-[#D8BA75] text-[#0B1F3A] font-black text-sm"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{isRtl ? 'جولة جديدة' : 'Play Another Round'}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-sm"
              >
                {isRtl ? 'العودة للدرس' : 'Return to Lesson'}
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
