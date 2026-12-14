import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Award,
  Check,
  CheckCircle2,
  Clock,
  HelpCircle,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  XCircle,
  Zap,
} from 'lucide-react';
import type {
  AppLanguage,
  CompetitionBloomLevel,
  CompetitionQuestion,
  ElectronicCompetition,
} from '../types/lesson';
import {
  COMPETITION_BLOOM_LABELS,
  getPurposeLabel,
  getQuestionTypeLabel,
  playCompetitionChime,
} from '../services/competitionService';
import {
  QuizArenaCountdownTimer,
  formatAverageResponseSeconds,
} from './QuizArenaCountdownTimer';

export interface CompetitionCompletionStats {
  score: number;
  accuracyPct: number;
  totalItems: number;
  elapsedSeconds: number;
  missedItems: string[];
}

interface CompetitionArenaPlayerProps {
  competition: ElectronicCompetition;
  lang: AppLanguage;
  lessonTitle: string;
  onExitArena?: () => void;
  onSubmitStudentScore?: (studentName: string, stats: CompetitionCompletionStats) => Promise<void>;
}

interface TeamScoreState {
  id: string;
  name: string;
  color: string;
  score: number;
  correct: number;
  streak: number;
}

type ArenaScreen = 'intro' | 'board' | 'question' | 'summary';

function shuffleArray<T>(list: T[]): T[] {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export const CompetitionArenaPlayer: React.FC<CompetitionArenaPlayerProps> = ({
  competition,
  lang,
  lessonTitle,
  onExitArena,
  onSubmitStudentScore,
}) => {
  const isRtl = lang === 'ar';
  const containerRef = useRef<HTMLDivElement | null>(null);
  const questions = competition.questions || [];

  const initialTeams = useMemo<TeamScoreState[]>(() => {
    if (competition.playMode === 'teams' && competition.teams.length > 0) {
      return competition.teams.map((t) => ({
        ...t,
        score: 0,
        correct: 0,
        streak: 0,
      }));
    }
    return [
      {
        id: 'solo',
        name: isRtl ? 'المتسابق' : 'Player',
        color: '#0B1F3A',
        score: 0,
        correct: 0,
        streak: 0,
      },
    ];
  }, [competition.playMode, competition.teams, isRtl]);

  const [screen, setScreen] = useState<ArenaScreen>('intro');
  const [teamScores, setTeamScores] = useState<TeamScoreState[]>(initialTeams);
  const [activeTeamIdx, setActiveTeamIdx] = useState(0);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answeredMap, setAnsweredMap] = useState<Record<string, 'correct' | 'wrong'>>({});
  const [bloomStats, setBloomStats] = useState<
    Partial<Record<CompetitionBloomLevel, { total: number; correct: number }>>
  >({});

  // Real-time countdown & interaction state
  // null = question/competition default, 0 = untimed practice, >0 = custom seconds per question
  const [timerOverrideSec, setTimerOverrideSec] = useState<number | null>(null);
  const initialDefaultMs = (competition.defaultTimePerQuestion || 30) * 1000;
  const [totalMs, setTotalMs] = useState(initialDefaultMs);
  const [remainingMs, setRemainingMs] = useState(initialDefaultMs);
  const [timerPaused, setTimerPaused] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(competition.enableSoundEffects !== false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [revealed, setRevealed] = useState(false);
  const [lastCorrect, setLastCorrect] = useState(false);
  const [lastTimedOut, setLastTimedOut] = useState(false);
  const [lastEarned, setLastEarned] = useState(0);
  const [studentName, setStudentName] = useState('');
  const [submittingScore, setSubmittingScore] = useState(false);
  const [scoreSubmitted, setScoreSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [responseTimesMs, setResponseTimesMs] = useState<number[]>([]);

  const remainingMsRef = useRef(initialDefaultMs);
  const lastTickSecRef = useRef<number | null>(null);
  const questionActiveStartedAtRef = useRef<number>(0);
  const accumulatedElapsedMsRef = useRef<number>(0);

  // Lifelines
  const [usedLifelines, setUsedLifelines] = useState({
    fifty: false,
    hint: false,
    double: false,
  });
  const [doubleActive, setDoubleActive] = useState(false);
  const [eliminatedOpts, setEliminatedOpts] = useState<number[]>([]);
  const [showHint, setShowHint] = useState(false);

  // Per-question answer states
  const [selectedSingle, setSelectedSingle] = useState<number | null>(null);
  const [selectedMulti, setSelectedMulti] = useState<number[]>([]);
  const [seqOrder, setSeqOrder] = useState<string[]>([]);
  const [matchRightPool, setMatchRightPool] = useState<string[]>([]);
  const [matchSelections, setMatchSelections] = useState<Record<number, string>>({});
  const [catSelections, setCatSelections] = useState<Record<number, number>>({});

  // Sync teams if competition changes while on intro
  useEffect(() => {
    setTeamScores(initialTeams);
    setScreen('intro');
    setAnsweredMap({});
    setBloomStats({});
    setActiveTeamIdx(0);
    setResponseTimesMs([]);
    setTimerOverrideSec(null);
  }, [competition.id, initialTeams]);

  // Listen to browser fullscreen changes
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const currentQuestion: CompetitionQuestion | undefined = questions[currentIdx];
  const isUntimed = timerOverrideSec === 0;

  const getQuestionDurationSec = useCallback(
    (q?: CompetitionQuestion): number => {
      if (timerOverrideSec === 0) return 0;
      if (timerOverrideSec !== null) return timerOverrideSec;
      return q?.timeLimitSeconds || competition.defaultTimePerQuestion || 30;
    },
    [timerOverrideSec, competition.defaultTimePerQuestion]
  );

  // Drift-free real-time countdown loop anchored to performance.now()
  useEffect(() => {
    if (screen !== 'question' || revealed || timerPaused || !currentQuestion || isUntimed) {
      return;
    }
    if (remainingMsRef.current <= 0) {
      gradeQuestion(true);
      return;
    }

    let rafId = 0;
    let lastFrameTime = performance.now();
    let lastUiCommit = lastFrameTime;

    const step = (now: number) => {
      const delta = Math.max(0, now - lastFrameTime);
      lastFrameTime = now;

      const nextMs = Math.max(0, remainingMsRef.current - delta);
      remainingMsRef.current = nextMs;

      // Audible countdown tick on final 5 whole seconds (5, 4, 3, 2, 1)
      const wholeSec = Math.ceil(nextMs / 1000);
      if (wholeSec >= 1 && wholeSec <= 5 && wholeSec !== lastTickSecRef.current) {
        lastTickSecRef.current = wholeSec;
        if (soundEnabled) {
          playCompetitionChime('tick');
        }
      }

      if (nextMs <= 0) {
        setRemainingMs(0);
        gradeQuestion(true);
        return;
      }

      if (now - lastUiCommit >= 50) {
        lastUiCommit = now;
        setRemainingMs(nextMs);
      }

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, revealed, timerPaused, currentIdx, isUntimed, soundEnabled]);

  // Keyboard shortcut: Space toggles timer pause/resume during an active timed question
  useEffect(() => {
    if (screen !== 'question' || revealed || isUntimed) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'button') return;
      e.preventDefault();
      handleTogglePause();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, revealed, isUntimed, timerPaused]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && containerRef.current) {
        await containerRef.current.requestFullscreen();
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore if blocked by iframe policy
    }
  };

  const handleTogglePause = () => {
    if (revealed || isUntimed) return;
    setTimerPaused((prev) => {
      if (!prev) {
        accumulatedElapsedMsRef.current += Math.max(0, performance.now() - questionActiveStartedAtRef.current);
      } else {
        questionActiveStartedAtRef.current = performance.now();
      }
      return !prev;
    });
  };

  const handleAddTime = (extraSeconds: number) => {
    if (revealed || isUntimed) return;
    const extraMs = extraSeconds * 1000;
    const nextRemaining = remainingMsRef.current + extraMs;
    remainingMsRef.current = nextRemaining;
    setRemainingMs(nextRemaining);
    setTotalMs((prev) => Math.max(prev + extraMs, nextRemaining));
    if (Math.ceil(nextRemaining / 1000) > 5) {
      lastTickSecRef.current = null;
    }
    if (soundEnabled) playCompetitionChime('select');
  };

  const handleResetQuestionTimer = () => {
    if (revealed || !currentQuestion || isUntimed) return;
    const freshMs = getQuestionDurationSec(currentQuestion) * 1000;
    remainingMsRef.current = freshMs;
    setTotalMs(freshMs);
    setRemainingMs(freshMs);
    lastTickSecRef.current = null;
    accumulatedElapsedMsRef.current = 0;
    questionActiveStartedAtRef.current = performance.now();
    setTimerPaused(false);
    if (soundEnabled) playCompetitionChime('select');
  };

  const openQuestionByIndex = (idx: number) => {
    const q = questions[idx];
    if (!q) {
      setScreen('summary');
      if (soundEnabled) playCompetitionChime('victory');
      return;
    }
    const durationMs = getQuestionDurationSec(q) * 1000;
    setCurrentIdx(idx);
    setScreen('question');
    setRevealed(false);
    setLastCorrect(false);
    setLastTimedOut(false);
    setLastEarned(0);
    setDoubleActive(false);
    setEliminatedOpts([]);
    setShowHint(false);
    setSelectedSingle(null);
    setSelectedMulti([]);
    setTimerPaused(false);
    remainingMsRef.current = durationMs;
    setTotalMs(durationMs);
    setRemainingMs(durationMs);
    lastTickSecRef.current = null;
    accumulatedElapsedMsRef.current = 0;
    questionActiveStartedAtRef.current = performance.now();

    if (q.type === 'sequencing' && q.sequenceItems?.length) {
      let shuffled = shuffleArray(q.sequenceItems);
      if (shuffled.length > 1 && JSON.stringify(shuffled) === JSON.stringify(q.sequenceItems)) {
        shuffled = [...shuffled.slice(1), shuffled[0]];
      }
      setSeqOrder(shuffled);
    } else {
      setSeqOrder([]);
    }

    if (q.type === 'matching' && q.matchingPairs?.length) {
      setMatchRightPool(shuffleArray(q.matchingPairs.map((p) => p.right)));
      setMatchSelections({});
    } else {
      setMatchRightPool([]);
      setMatchSelections({});
    }

    setCatSelections({});
  };

  const startCompetition = () => {
    setTeamScores(initialTeams.map((t) => ({ ...t, score: 0, correct: 0, streak: 0 })));
    setActiveTeamIdx(0);
    setAnsweredMap({});
    setBloomStats({});
    setResponseTimesMs([]);
    setUsedLifelines({ fifty: false, hint: false, double: false });
    if (competition.format === 'jeopardy_grid') {
      setScreen('board');
    } else {
      openQuestionByIndex(0);
    }
  };

  const gradeQuestion = (timedOut: boolean, overrideSingleChoice?: number) => {
    if (revealed || !currentQuestion) return;
    const q = currentQuestion;
    const singleVal = overrideSingleChoice !== undefined ? overrideSingleChoice : selectedSingle;
    if (overrideSingleChoice !== undefined) {
      setSelectedSingle(overrideSingleChoice);
    }

    let isCorrect = false;
    if (!timedOut) {
      if (q.type === 'single_choice' || q.type === 'case_scenario') {
        isCorrect = singleVal === q.correctIndex;
      } else if (q.type === 'multi_select') {
        const expected = [...(q.correctIndices || [])].sort((a, b) => a - b).join(',');
        const actual = [...selectedMulti].sort((a, b) => a - b).join(',');
        isCorrect = expected.length > 0 && expected === actual;
      } else if (q.type === 'true_false_justify') {
        isCorrect = singleVal === (q.isTrue ? 1 : 0);
      } else if (q.type === 'sequencing') {
        isCorrect = JSON.stringify(seqOrder) === JSON.stringify(q.sequenceItems || []);
      } else if (q.type === 'matching') {
        const pairs = q.matchingPairs || [];
        isCorrect = pairs.length > 0 && pairs.every((p, idx) => matchSelections[idx] === p.right);
      } else if (q.type === 'categorization') {
        const items = q.categorizationItems || [];
        isCorrect = items.length > 0 && items.every((it, idx) => catSelections[idx] === it.categoryIndex);
      }
    }

    let earned = 0;
    if (isCorrect) {
      const base = q.points || 100;
      const maxMs = Math.max(1000, totalMs);
      const speedBonus =
        competition.enableSpeedBonus && !isUntimed
          ? Math.round((Math.max(0, remainingMsRef.current) / maxMs) * 50)
          : 0;
      const streakBonus = (teamScores[activeTeamIdx]?.streak || 0) >= 2 ? 50 : 0;
      const mult = doubleActive ? 2 : 1;
      earned = (base + speedBonus + streakBonus) * mult;
    }

    const elapsedForQuestionMs = timedOut
      ? totalMs
      : timerPaused
      ? accumulatedElapsedMsRef.current
      : accumulatedElapsedMsRef.current + Math.max(0, performance.now() - questionActiveStartedAtRef.current);

    setResponseTimesMs((prev) => [...prev, Math.round(elapsedForQuestionMs)]);

    setTeamScores((prev) =>
      prev.map((team, idx) =>
        idx === activeTeamIdx
          ? {
              ...team,
              score: team.score + earned,
              correct: team.correct + (isCorrect ? 1 : 0),
              streak: isCorrect ? team.streak + 1 : 0,
            }
          : team
      )
    );

    setBloomStats((prev) => {
      const cur = prev[q.bloomLevel] || { total: 0, correct: 0 };
      return {
        ...prev,
        [q.bloomLevel]: {
          total: cur.total + 1,
          correct: cur.correct + (isCorrect ? 1 : 0),
        },
      };
    });

    setAnsweredMap((prev) => ({
      ...prev,
      [q.id]: isCorrect ? 'correct' : 'wrong',
    }));

    setLastCorrect(isCorrect);
    setLastTimedOut(timedOut);
    setLastEarned(earned);
    setRevealed(true);

    if (soundEnabled) {
      playCompetitionChime(isCorrect ? 'correct' : timedOut ? 'timeout' : 'wrong');
    }
  };

  const handleNext = () => {
    const nextAnsweredCount = Object.keys(answeredMap).length;
    if (teamScores.length > 1) {
      setActiveTeamIdx((prev) => (prev + 1) % teamScores.length);
    }
    if (nextAnsweredCount >= questions.length) {
      setScreen('summary');
      if (soundEnabled) playCompetitionChime('victory');
      return;
    }
    if (competition.format === 'jeopardy_grid') {
      setScreen('board');
    } else {
      openQuestionByIndex(currentIdx + 1);
    }
  };

  const triggerLifeline = (kind: 'fifty' | 'hint' | 'double') => {
    if (revealed || usedLifelines[kind] || !currentQuestion) return;
    if (
      kind === 'fifty' &&
      (currentQuestion.type === 'single_choice' || currentQuestion.type === 'case_scenario') &&
      (currentQuestion.options?.length || 0) >= 4
    ) {
      const wrongs = (currentQuestion.options || [])
        .map((_, idx) => idx)
        .filter((idx) => idx !== currentQuestion.correctIndex);
      setEliminatedOpts(shuffleArray(wrongs).slice(0, 2));
      setUsedLifelines((prev) => ({ ...prev, fifty: true }));
      if (soundEnabled) playCompetitionChime('select');
    } else if (kind === 'hint') {
      setShowHint(true);
      setUsedLifelines((prev) => ({ ...prev, hint: true }));
      if (soundEnabled) playCompetitionChime('select');
    } else if (kind === 'double') {
      setDoubleActive(true);
      setUsedLifelines((prev) => ({ ...prev, double: true }));
      if (soundEnabled) playCompetitionChime('select');
    }
  };

  const adjustTeamScore = (idx: number, delta: number) => {
    setTeamScores((prev) =>
      prev.map((t, i) => (i === idx ? { ...t, score: Math.max(0, t.score + delta) } : t))
    );
  };

  // Jeopardy categories grouping
  const jeopardyCategories = useMemo(() => {
    const map = new Map<string, { q: CompetitionQuestion; idx: number }[]>();
    questions.forEach((q, idx) => {
      const key = q.category || (isRtl ? 'محور عام' : 'General');
      const list = map.get(key) || [];
      list.push({ q, idx });
      map.set(key, list);
    });
    return Array.from(map.entries());
  }, [questions, isRtl]);

  const answeredCount = Object.keys(answeredMap).length;
  const totalCorrectCount = Object.values(answeredMap).filter((v) => v === 'correct').length;
  const overallAccuracy = questions.length > 0 ? Math.round((totalCorrectCount / questions.length) * 100) : 0;
  const rankedTeams = useMemo(() => [...teamScores].sort((a, b) => b.score - a.score), [teamScores]);

  const NextArrow = isRtl ? ArrowLeft : ArrowRight;
  const letters = isRtl ? ['أ', 'ب', 'ج', 'د', 'هـ'] : ['A', 'B', 'C', 'D', 'E'];

  return (
    <div
      ref={containerRef}
      dir={isRtl ? 'rtl' : 'ltr'}
      className={`rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-[#F6F7FA] dark:bg-slate-950 ${
        isFullscreen ? 'p-6 overflow-y-auto h-screen' : ''
      }`}
    >
      {/* Top Arena Command Bar */}
      <div className="bg-[#0B1F3A] text-white px-5 py-4 border-b-2 border-[#C6A253] flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold text-[#E5C97B] truncate">
            {lessonTitle} · {questions.length} {isRtl ? 'أسئلة' : 'Questions'}
          </p>
          <h2 className="text-base sm:text-lg font-extrabold truncate">{competition.title}</h2>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSoundEnabled((v) => !v)}
            className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
            title={soundEnabled ? (isRtl ? 'كتم الصوت' : 'Mute audio') : isRtl ? 'تفعيل الصوت' : 'Enable audio'}
            aria-label={soundEnabled ? 'Mute' : 'Unmute'}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4 text-[#E5C97B]" /> : <VolumeX className="w-4 h-4 text-slate-300" />}
          </button>
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
            title={isFullscreen ? (isRtl ? 'إنهاء ملء الشاشة' : 'Exit Fullscreen') : isRtl ? 'عرض ملء الشاشة للسبورة' : 'Smartboard Fullscreen'}
            aria-label="Toggle Fullscreen"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4 text-[#E5C97B]" /> : <Maximize2 className="w-4 h-4 text-[#E5C97B]" />}
          </button>
          {screen !== 'intro' && (
            <button
              type="button"
              onClick={startCompetition}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold text-white whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#E5C97B]" />
              <span>{isRtl ? 'إعادة البدء' : 'Restart'}</span>
            </button>
          )}
          {onExitArena && !isFullscreen && (
            <button
              type="button"
              onClick={onExitArena}
              className="px-3 py-2 rounded-lg bg-[#C6A253] text-[#0B1F3A] dark:text-slate-100 text-xs font-extrabold hover:bg-[#D8BA75] whitespace-nowrap"
            >
              {isRtl ? 'استوديو الإعداد' : 'Edit Studio'}
            </button>
          )}
        </div>
      </div>

      <div className="p-5 sm:p-6 space-y-5">
        {/* Live Scoreboard Strip */}
        {screen !== 'intro' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {teamScores.map((team, idx) => {
              const isActive = idx === activeTeamIdx && screen !== 'summary';
              return (
                <div
                  key={team.id}
                  onClick={() => screen !== 'summary' && setActiveTeamIdx(idx)}
                  className={`cursor-pointer rounded-xl p-3.5 bg-white border-2 transition-all flex items-center justify-between gap-2 ${
                    isActive
                      ? 'border-[#C6A253] bg-[#FFFDF7] shadow-xs'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: team.color }}
                      />
                      <p className="text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100 truncate">{team.name}</p>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono-num">
                      {isActive
                        ? isRtl
                          ? 'الدور الحالي'
                          : 'Active Turn'
                        : isRtl
                        ? `صحيحة: ${team.correct}`
                        : `Correct: ${team.correct}`}
                      {team.streak >= 2 ? ` · 🔥 ×${team.streak}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-2xl font-black font-mono-num text-[#0B1F3A] dark:text-slate-100">
                      {team.score}
                    </span>
                    {screen !== 'summary' && (
                      <div className="flex flex-col gap-0.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            adjustTeamScore(idx, 50);
                          }}
                          className="px-1 py-0.5 text-[10px] font-bold rounded bg-slate-100 dark:bg-slate-800 hover:bg-emerald-100 text-slate-700 dark:text-slate-300"
                          title={isRtl ? 'إضافة 50 نقطة تشجيعية' : 'Add +50 bonus'}
                        >
                          +
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            adjustTeamScore(idx, -50);
                          }}
                          className="px-1 py-0.5 text-[10px] font-bold rounded bg-slate-100 dark:bg-slate-800 hover:bg-rose-100 text-slate-700 dark:text-slate-300"
                          title={isRtl ? 'خصم 50 نقطة' : 'Subtract 50'}
                        >
                          −
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* SCREEN 1: INTRO LOBBY */}
        {screen === 'intro' && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 sm:p-10 text-center space-y-6">
            <div className="w-14 h-14 rounded-xl bg-[#0B1F3A] text-[#E5C97B] mx-auto flex items-center justify-center">
              <Trophy className="w-7 h-7" />
            </div>
            <div className="space-y-2 max-w-2xl mx-auto">
              <h3 className="text-2xl font-extrabold text-[#0B1F3A] dark:text-slate-100">{competition.title}</h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {competition.pedagogicalNote || competition.subtitle}
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-2xl mx-auto text-start">
              <div className="p-3.5 rounded-lg bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{isRtl ? 'عدد الأسئلة' : 'Questions'}</p>
                <p className="text-xl font-extrabold font-mono-num text-[#0B1F3A] dark:text-slate-100 mt-0.5">
                  {questions.length}
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{isRtl ? 'إجمالي النقاط' : 'Total Points'}</p>
                <p className="text-xl font-extrabold font-mono-num text-[#A58032] mt-0.5">
                  {questions.reduce((s, q) => s + (q.points || 100), 0)}
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{isRtl ? 'زمن السؤال' : 'Timer'}</p>
                <p className="text-xl font-extrabold font-mono-num tabular-nums text-[#0B1F3A] dark:text-slate-100 mt-0.5">
                  {isUntimed
                    ? isRtl
                      ? 'مفتوح'
                      : 'Untimed'
                    : `${timerOverrideSec ?? competition.defaultTimePerQuestion ?? 30} ${isRtl ? 'ث' : 's'}`}
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{isRtl ? 'الفرق المتنافسة' : 'Participants'}</p>
                <p className="text-xl font-extrabold font-mono-num tabular-nums text-[#0B1F3A] dark:text-slate-100 mt-0.5">
                  {teamScores.length}
                </p>
              </div>
            </div>

            {/* Pre-Launch Real-Time Countdown Pacing Selector */}
            <div className="max-w-2xl mx-auto p-4 rounded-xl bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-start space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
                  <Clock className="w-3.5 h-3.5 text-[#A58032]" />
                  <span>{isRtl ? 'إعداد مؤقت العدّ التنازلي المباشر:' : 'Live Countdown Timer Pacing:'}</span>
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isRtl
                    ? 'يدعم الإيقاف المؤقت وتمديد +15ث والتنبيه الصوتي في آخر 5 ثوانٍ'
                    : 'Includes pause, +15s extension & 5s audio ticks'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {[
                  {
                    value: null as number | null,
                    label: isRtl
                      ? `افتراضي (${competition.defaultTimePerQuestion || 30} ث)`
                      : `Default (${competition.defaultTimePerQuestion || 30}s)`,
                  },
                  { value: 15, label: isRtl ? '15 ث' : '15s' },
                  { value: 20, label: isRtl ? '20 ث' : '20s' },
                  { value: 30, label: isRtl ? '30 ث' : '30s' },
                  { value: 45, label: isRtl ? '45 ث' : '45s' },
                  { value: 60, label: isRtl ? '60 ث' : '60s' },
                  { value: 0, label: isRtl ? 'بدون مؤقت' : 'Untimed' },
                ].map((opt) => {
                  const active = timerOverrideSec === opt.value;
                  return (
                    <button
                      key={String(opt.value)}
                      type="button"
                      onClick={() => setTimerOverrideSec(opt.value)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors whitespace-nowrap font-mono-num tabular-nums ${
                        active
                          ? 'bg-[#0B1F3A] border-[#0B1F3A] text-white'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-[#0B1F3A] dark:text-slate-200 hover:border-[#C6A253]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-2">
              <button
                type="button"
                disabled={questions.length === 0}
                onClick={startCompetition}
                className="inline-flex items-center gap-2.5 px-8 py-3.5 rounded-xl bg-[#0B1F3A] text-white text-sm font-extrabold hover:bg-[#132C4E] transition-colors disabled:opacity-50"
              >
                <Play className="w-4 h-4 text-[#E5C97B]" />
                <span>{isRtl ? 'انطلاق المسابقة الإلكترونية' : 'Launch Electronic Competition'}</span>
              </button>
            </div>
          </div>
        )}

        {/* SCREEN 2: JEOPARDY CHALLENGE BOARD */}
        {screen === 'board' && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100">
                {isRtl
                  ? `دور «${teamScores[activeTeamIdx]?.name}» — اختر محورًا ومستوى نقاط من اللوحة:`
                  : `${teamScores[activeTeamIdx]?.name}'s turn — Select a category and point tier:`}
              </p>
              <span className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
                {answeredCount} / {questions.length} {isRtl ? 'منجزة' : 'completed'}
              </span>
            </div>

            <div
              className="grid gap-3"
              style={{
                gridTemplateColumns: `repeat(${Math.min(4, Math.max(1, jeopardyCategories.length))}, minmax(0, 1fr))`,
              }}
            >
              {jeopardyCategories.map(([catName, catItems]) => (
                <div key={catName} className="space-y-2.5">
                  <div className="bg-[#0B1F3A] text-white text-center px-3 py-3 rounded-lg text-xs sm:text-sm font-extrabold min-h-[52px] flex items-center justify-center">
                    {catName}
                  </div>
                  {catItems.map(({ q, idx }) => {
                    const status = answeredMap[q.id];
                    return (
                      <button
                        key={q.id}
                        type="button"
                        disabled={Boolean(status)}
                        onClick={() => openQuestionByIndex(idx)}
                        className={`w-full py-5 rounded-lg border-2 text-center transition-all ${
                          status === 'correct'
                            ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300 cursor-default'
                            : status === 'wrong'
                            ? 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-800 text-slate-400 cursor-default'
                            : 'bg-[#FFFDF7] border-[#C6A253] text-[#0B1F3A] dark:text-slate-100 hover:bg-[#F8F3E6] dark:hover:bg-amber-950/40 hover:-translate-y-0.5'
                        }`}
                      >
                        <div className="text-2xl font-black font-mono-num">
                          {status ? (status === 'correct' ? '✓' : '✗') : q.points}
                        </div>
                        <div className="text-[11px] font-semibold opacity-75 mt-0.5">
                          {isRtl
                            ? COMPETITION_BLOOM_LABELS[q.bloomLevel]?.ar
                            : COMPETITION_BLOOM_LABELS[q.bloomLevel]?.en}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* SCREEN 3: ACTIVE QUESTION STAGE */}
        {screen === 'question' && currentQuestion && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Main Interactive Canvas */}
            <div
              className={`${
                competition.format === 'million_ladder' ? 'lg:col-span-9' : 'lg:col-span-12'
              } bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5`}
            >
              {/* Question Metadata Row */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-extrabold text-[#0B1F3A] dark:text-slate-100 font-mono-num tabular-nums">
                    {isRtl
                      ? `السؤال ${answeredCount + (revealed ? 0 : 1)} من ${questions.length}`
                      : `Question ${answeredCount + (revealed ? 0 : 1)} / ${questions.length}`}
                  </span>
                  <span>·</span>
                  <span className="font-bold text-[#A58032]">
                    {getQuestionTypeLabel(currentQuestion.type, lang)}
                  </span>
                  <span>·</span>
                  <span>
                    {isRtl
                      ? COMPETITION_BLOOM_LABELS[currentQuestion.bloomLevel]?.ar
                      : COMPETITION_BLOOM_LABELS[currentQuestion.bloomLevel]?.en}
                  </span>
                  <span>·</span>
                  <span>{getPurposeLabel(currentQuestion.assessmentPurpose, lang)}</span>
                  <span>·</span>
                  <span className="font-mono-num tabular-nums font-bold text-[#0B1F3A] dark:text-slate-100">
                    {doubleActive ? currentQuestion.points * 2 : currentQuestion.points}{' '}
                    {isRtl ? 'نقطة' : 'pts'}
                    {doubleActive ? ' (×2)' : ''}
                  </span>
                </div>
              </div>

              {/* Real-Time Countdown Timer Module */}
              <QuizArenaCountdownTimer
                remainingMs={remainingMs}
                totalMs={totalMs}
                paused={timerPaused}
                locked={revealed}
                untimed={isUntimed}
                timedOut={lastTimedOut}
                lang={lang}
                surface="light"
                onTogglePause={handleTogglePause}
                onAddTime={handleAddTime}
                onResetTimer={handleResetQuestionTimer}
              />

              {/* Lifelines Bar */}
              {competition.enableLifelines && !revealed && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                    {isRtl ? 'وسائل المساعدة:' : 'Lifelines:'}
                  </span>
                  {(currentQuestion.type === 'single_choice' || currentQuestion.type === 'case_scenario') &&
                    (currentQuestion.options?.length || 0) >= 4 && (
                      <button
                        type="button"
                        disabled={usedLifelines.fifty}
                        onClick={() => triggerLifeline('fifty')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[#C6A253] disabled:opacity-40"
                      >
                        <Zap className="w-3.5 h-3.5 text-[#A58032]" />
                        <span>{isRtl ? 'حذف إجابتين (50:50)' : '50:50 Eliminate'}</span>
                      </button>
                    )}
                  {currentQuestion.hint && (
                    <button
                      type="button"
                      disabled={usedLifelines.hint}
                      onClick={() => triggerLifeline('hint')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[#C6A253] disabled:opacity-40"
                    >
                      <HelpCircle className="w-3.5 h-3.5 text-[#A58032]" />
                      <span>{isRtl ? 'تلميح تربوي' : 'Pedagogical Hint'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={usedLifelines.double}
                    onClick={() => triggerLifeline('double')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[#C6A253] disabled:opacity-40"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#A58032]" />
                    <span>{isRtl ? 'مضاعفة النقاط ×2' : 'Double Points ×2'}</span>
                  </button>
                </div>
              )}

              {/* Scenario Context (for Case-Based Assessment) */}
              {currentQuestion.scenarioContext && (
                <div className="p-4 rounded-xl bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  <p className="text-[11px] font-extrabold text-[#A58032] mb-1">
                    {isRtl ? 'الموقف التطبيقي:' : 'Authentic Scenario:'}
                  </p>
                  {currentQuestion.scenarioContext}
                </div>
              )}

              {/* Main Prompt */}
              <h3 className="text-lg sm:text-xl font-extrabold text-[#0B1F3A] dark:text-slate-100 leading-snug">
                {currentQuestion.prompt}
              </h3>

              {/* Hint Callout */}
              {showHint && currentQuestion.hint && (
                <div className="p-3.5 rounded-xl bg-[#FFFDF5] border border-[#C6A253]/60 text-xs sm:text-sm text-[#6B4E10] leading-relaxed">
                  <strong className="font-extrabold">{isRtl ? 'تلميح تربوي: ' : 'Hint: '}</strong>
                  {currentQuestion.hint}
                </div>
              )}

              {/* TYPE 1 & 4: SINGLE CHOICE / CASE SCENARIO */}
              {(currentQuestion.type === 'single_choice' || currentQuestion.type === 'case_scenario') && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(currentQuestion.options || []).map((opt, idx) => {
                    const isEliminated = eliminatedOpts.includes(idx);
                    const isCorrectOpt = idx === currentQuestion.correctIndex;
                    const isPicked = idx === selectedSingle;

                    let stateCls =
                      'border-slate-200 bg-white hover:border-[#0B1F3A] hover:bg-[#F7F9FC] text-[#0B1F3A]';
                    if (isEliminated) {
                      stateCls = 'border-slate-100 bg-slate-50 text-slate-300 line-through opacity-40 cursor-not-allowed';
                    } else if (revealed) {
                      if (isCorrectOpt) {
                        stateCls = 'border-emerald-600 bg-emerald-50 text-emerald-950';
                      } else if (isPicked) {
                        stateCls = 'border-rose-500 bg-rose-50 text-rose-900';
                      } else {
                        stateCls = 'border-slate-200 bg-white text-slate-400';
                      }
                    }

                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={revealed || isEliminated}
                        onClick={() => gradeQuestion(false, idx)}
                        className={`text-start p-4 rounded-xl border-2 font-bold text-sm sm:text-base transition-all flex items-center gap-3 ${stateCls}`}
                      >
                        <span className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-[#0B1F3A] dark:text-slate-100 flex items-center justify-center text-xs font-black shrink-0">
                          {letters[idx] || idx + 1}
                        </span>
                        <span className="flex-1 leading-snug">{opt}</span>
                        {revealed && isCorrectOpt && (
                          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                        )}
                        {revealed && isPicked && !isCorrectOpt && (
                          <XCircle className="w-5 h-5 text-rose-600 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* TYPE 2: MULTI-SELECT */}
              {currentQuestion.type === 'multi_select' && (
                <div className="space-y-3">
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {isRtl
                      ? 'حدّد جميع الخيارات الصحيحة ثم اضغط «اعتماد الإجابة»:'
                      : 'Select ALL correct options, then click Submit Answer:'}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {(currentQuestion.options || []).map((opt, idx) => {
                      const checked = selectedMulti.includes(idx);
                      const isCorrectOpt = (currentQuestion.correctIndices || []).includes(idx);
                      let cls = checked
                        ? 'border-[#0B1F3A] bg-[#F1F5FB] text-[#0B1F3A]'
                        : 'border-slate-200 bg-white hover:border-slate-400 text-[#0B1F3A]';
                      if (revealed) {
                        if (isCorrectOpt) cls = 'border-emerald-600 bg-emerald-50 text-emerald-950';
                        else if (checked) cls = 'border-rose-500 bg-rose-50 text-rose-900';
                        else cls = 'border-slate-200 bg-white text-slate-400';
                      }

                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={revealed}
                          onClick={() =>
                            setSelectedMulti((prev) =>
                              prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
                            )
                          }
                          className={`text-start p-4 rounded-xl border-2 font-bold text-sm transition-all flex items-center gap-3 ${cls}`}
                        >
                          <span
                            className={`w-6 h-6 rounded border flex items-center justify-center shrink-0 ${
                              checked
                                ? 'bg-[#0B1F3A] border-[#0B1F3A] text-white'
                                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900'
                            }`}
                          >
                            {checked && <Check className="w-3.5 h-3.5" />}
                          </span>
                          <span className="flex-1 leading-snug">{opt}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* TYPE 3: TRUE / FALSE + JUSTIFICATION */}
              {currentQuestion.type === 'true_false_justify' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {[
                    { val: 1, label: isRtl ? 'العبارة صحيحة' : 'True' },
                    { val: 0, label: isRtl ? 'العبارة خاطئة' : 'False' },
                  ].map((item) => {
                    const expected = currentQuestion.isTrue ? 1 : 0;
                    let cls =
                      'border-slate-200 bg-white hover:border-[#0B1F3A] text-[#0B1F3A]';
                    if (revealed) {
                      if (item.val === expected)
                        cls = 'border-emerald-600 bg-emerald-50 text-emerald-900';
                      else if (item.val === selectedSingle)
                        cls = 'border-rose-500 bg-rose-50 text-rose-900';
                      else cls = 'border-slate-200 bg-white text-slate-400';
                    }
                    return (
                      <button
                        key={item.val}
                        type="button"
                        disabled={revealed}
                        onClick={() => gradeQuestion(false, item.val)}
                        className={`p-5 rounded-xl border-2 text-base font-extrabold transition-all flex items-center justify-center gap-2 ${cls}`}
                      >
                        {item.val === 1 ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                        ) : (
                          <XCircle className="w-5 h-5 text-rose-600" />
                        )}
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* TYPE 5: SEQUENCING */}
              {currentQuestion.type === 'sequencing' && (
                <div className="space-y-2.5">
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {isRtl
                      ? 'استخدم الأسهم لترتيب العناصر من الأول إلى الأخير ثم اعتمد الإجابة:'
                      : 'Use the arrows to arrange items in exact logical order, then submit:'}
                  </p>
                  {seqOrder.map((stepText, idx) => {
                    const correctAtSlot =
                      revealed && (currentQuestion.sequenceItems || [])[idx] === stepText;
                    return (
                      <div
                        key={`${idx}_${stepText}`}
                        className={`p-3.5 rounded-xl border-2 flex items-center justify-between gap-3 ${
                          revealed
                            ? correctAtSlot
                              ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/35'
                              : 'border-rose-300 bg-rose-50 dark:bg-rose-950/35'
                            : 'border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-7 h-7 rounded-lg bg-[#0B1F3A] text-white text-xs font-mono-num font-bold flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <span className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">{stepText}</span>
                        </div>
                        {!revealed && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => {
                                const next = [...seqOrder];
                                [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                                setSeqOrder(next);
                              }}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-[#0B1F3A] disabled:opacity-35"
                              aria-label="Move up"
                            >
                              <ArrowUp className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === seqOrder.length - 1}
                              onClick={() => {
                                const next = [...seqOrder];
                                [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                                setSeqOrder(next);
                              }}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-[#0B1F3A] disabled:opacity-35"
                              aria-label="Move down"
                            >
                              <ArrowDown className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {revealed && !lastCorrect && currentQuestion.sequenceItems && (
                    <div className="p-3.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/70 text-xs text-emerald-950 dark:text-emerald-200 space-y-1">
                      <p className="font-extrabold">{isRtl ? 'الترتيب الصحيح:' : 'Correct Order:'}</p>
                      <ol className="list-decimal list-inside space-y-0.5">
                        {currentQuestion.sequenceItems.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ol>
                    </div>
                  )}
                </div>
              )}

              {/* TYPE 6: CONCEPT MATCHING */}
              {currentQuestion.type === 'matching' && (
                <div className="space-y-3">
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {isRtl
                      ? 'اختر ما يناسب كل مفهوم من القائمة المقابلة ثم اضغط «اعتماد الإجابة»:'
                      : 'Match each concept with its corresponding meaning, then submit:'}
                  </p>
                  {(currentQuestion.matchingPairs || []).map((pair, idx) => {
                    const chosen = matchSelections[idx] || '';
                    const isRight = revealed && chosen === pair.right;
                    return (
                      <div
                        key={pair.id || idx}
                        className={`p-3.5 rounded-xl border-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          revealed
                            ? isRight
                              ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/35'
                              : 'border-rose-300 bg-rose-50 dark:bg-rose-950/35'
                            : 'border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950'
                        }`}
                      >
                        <span className="text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100">{pair.left}</span>
                        <div className="sm:w-1/2">
                          <select
                            disabled={revealed}
                            value={chosen}
                            onChange={(e) =>
                              setMatchSelections((prev) => ({ ...prev, [idx]: e.target.value }))
                            }
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-semibold text-[#0B1F3A] dark:text-slate-100"
                          >
                            <option value="">{isRtl ? 'اختر المطابق...' : 'Select match...'}</option>
                            {matchRightPool.map((rightText, ri) => (
                              <option key={ri} value={rightText}>
                                {rightText}
                              </option>
                            ))}
                          </select>
                          {revealed && !isRight && (
                            <p className="text-[11px] font-bold text-emerald-800 dark:text-emerald-200 mt-1">
                              {isRtl ? 'المطابق الصحيح: ' : 'Correct: '}
                              {pair.right}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* TYPE 7: CATEGORIZATION */}
              {currentQuestion.type === 'categorization' && (
                <div className="space-y-3">
                  <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {isRtl
                      ? 'صنّف كل عنصر ضمن الفئة المناسبة له ثم اعتمد الإجابة:'
                      : 'Assign each item to its proper category, then submit:'}
                  </p>
                  {(currentQuestion.categorizationItems || []).map((item, idx) => {
                    const chosenCat = catSelections[idx];
                    const isRight = revealed && chosenCat === item.categoryIndex;
                    return (
                      <div
                        key={item.id || idx}
                        className={`p-3.5 rounded-xl border-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          revealed
                            ? isRight
                              ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/35'
                              : 'border-rose-300 bg-rose-50 dark:bg-rose-950/35'
                            : 'border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950'
                        }`}
                      >
                        <span className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">{item.text}</span>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {(currentQuestion.categories || []).map((catName, ci) => {
                            const selected = chosenCat === ci;
                            const isCorrectBucket = revealed && ci === item.categoryIndex;
                            return (
                              <button
                                key={ci}
                                type="button"
                                disabled={revealed}
                                onClick={() =>
                                  setCatSelections((prev) => ({ ...prev, [idx]: ci }))
                                }
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                                  isCorrectBucket
                                    ? 'bg-emerald-600 text-white border-emerald-600'
                                    : selected
                                    ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:border-[#0B1F3A]'
                                }`}
                              >
                                {catName}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Instant Pedagogical Feedback Panel */}
              {revealed && (
                <div
                  className={`p-4 rounded-xl border space-y-1.5 ${
                    lastCorrect
                      ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800/70 text-emerald-950 dark:text-emerald-200'
                      : 'bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-800/70 text-rose-950 dark:text-rose-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-extrabold flex items-center gap-2">
                      {lastCorrect ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                      ) : (
                        <XCircle className="w-5 h-5 text-rose-600" />
                      )}
                      <span>
                        {lastCorrect
                          ? isRtl
                            ? `إجابة رائعة! +${lastEarned} نقطة لـ ${teamScores[activeTeamIdx]?.name}`
                            : `Excellent! +${lastEarned} pts for ${teamScores[activeTeamIdx]?.name}`
                          : lastTimedOut
                          ? isRtl
                            ? 'انتهى الوقت! راجع التغذية الراجعة التربوية:'
                            : 'Time is up! Review the formative feedback:'
                          : isRtl
                          ? 'محاولة قيّمة — راجع التغذية الراجعة التربوية:'
                          : 'Good try — Review the formative feedback:'}
                      </span>
                    </p>
                  </div>
                  {currentQuestion.justification && (
                    <p className="text-xs sm:text-sm leading-relaxed">
                      <strong>{isRtl ? 'التعليل: ' : 'Justification: '}</strong>
                      {currentQuestion.justification}
                    </p>
                  )}
                  <p className="text-xs sm:text-sm leading-relaxed">
                    {currentQuestion.pedagogicalFeedback}
                  </p>
                </div>
              )}

              {/* Bottom Stage Actions */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {currentQuestion.learningOutcome && (
                    <span>
                      <strong>{isRtl ? 'الهدف المرتبط: ' : 'Outcome: '}</strong>
                      {currentQuestion.learningOutcome}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {!revealed &&
                    ['multi_select', 'sequencing', 'matching', 'categorization'].includes(
                      currentQuestion.type
                    ) && (
                      <button
                        type="button"
                        onClick={() => gradeQuestion(false)}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#C6A253] text-[#0B1F3A] dark:text-slate-100 text-xs sm:text-sm font-extrabold hover:bg-[#D8BA75]"
                      >
                        <Check className="w-4 h-4" />
                        <span>{isRtl ? 'اعتماد الإجابة' : 'Submit Answer'}</span>
                      </button>
                    )}
                  {revealed && (
                    <button
                      type="button"
                      onClick={handleNext}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0B1F3A] text-white text-xs sm:text-sm font-extrabold hover:bg-[#132C4E]"
                    >
                      <span>
                        {answeredCount >= questions.length
                          ? isRtl
                            ? 'عرض النتائج والتحليل التربوي'
                            : 'View Final Results & Analytics'
                          : competition.format === 'jeopardy_grid'
                          ? isRtl
                            ? 'العودة إلى لوحة التحدي'
                            : 'Back to Challenge Board'
                          : isRtl
                          ? 'السؤال التالي'
                          : 'Next Question'}
                      </span>
                      <NextArrow className="w-4 h-4 text-[#E5C97B]" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Optional Million Ladder Escalation Rail */}
            {competition.format === 'million_ladder' && (
              <div className="lg:col-span-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
                <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100 pb-2 border-b border-slate-100 dark:border-slate-800">
                  {isRtl ? 'سلّم التميّز المعرفي' : 'Knowledge Ladder'}
                </p>
                <div className="space-y-1.5">
                  {[...questions].reverse().map((q, revIdx) => {
                    const origIdx = questions.length - 1 - revIdx;
                    const isCur = origIdx === currentIdx;
                    const st = answeredMap[q.id];
                    return (
                      <div
                        key={q.id}
                        className={`px-3 py-1.5 rounded-lg text-xs font-mono-num flex items-center justify-between ${
                          isCur
                            ? 'bg-[#0B1F3A] text-white font-extrabold'
                            : st === 'correct'
                            ? 'bg-emerald-50 dark:bg-emerald-950/35 text-emerald-800 dark:text-emerald-200 font-bold'
                            : st === 'wrong'
                            ? 'bg-rose-50 dark:bg-rose-950/35 text-rose-700 dark:text-rose-300'
                            : 'bg-[#F7F9FC] dark:bg-slate-950 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <span>#{origIdx + 1}</span>
                        <span>{q.points}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* SCREEN 4: FINAL PODIUM & BLOOM MASTERY ANALYTICS */}
        {screen === 'summary' && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 space-y-6">
            <div className="text-center space-y-2 pb-5 border-b border-slate-100 dark:border-slate-800">
              <div className="w-14 h-14 rounded-xl bg-[#FFFDF5] border border-[#C6A253] text-[#A58032] mx-auto flex items-center justify-center">
                <Award className="w-7 h-7" />
              </div>
              <h3 className="text-2xl font-extrabold text-[#0B1F3A] dark:text-slate-100">
                {isRtl ? 'اختتام المسابقة وتقرير التقييم التربوي' : 'Competition Complete & Assessment Report'}
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-mono-num tabular-nums">
                {isRtl
                  ? `نسبة الإتقان الكلية: ${overallAccuracy}% (${totalCorrectCount} من ${questions.length} أسئلة صحيحة) · متوسط سرعة الإجابة: ${formatAverageResponseSeconds(responseTimesMs, lang)}`
                  : `Overall Mastery: ${overallAccuracy}% (${totalCorrectCount} of ${questions.length} correct) · Avg. Response: ${formatAverageResponseSeconds(responseTimesMs, lang)}`}
              </p>
            </div>

            {/* Ranked Teams */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {rankedTeams.map((team, rank) => (
                <div
                  key={team.id}
                  className={`p-4 rounded-xl border-2 ${
                    rank === 0 ? 'border-[#C6A253] bg-[#FFFDF7]' : 'border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950'
                  }`}
                >
                  <p className="text-xs font-bold text-[#A58032]">
                    {rank === 0
                      ? isRtl
                        ? 'المركز الأول'
                        : '1st Place'
                      : isRtl
                      ? `المركز ${rank + 1}`
                      : `Rank #${rank + 1}`}
                  </p>
                  <p className="text-base font-extrabold text-[#0B1F3A] dark:text-slate-100 mt-1">{team.name}</p>
                  <p className="text-2xl font-black font-mono-num text-[#0B1F3A] dark:text-slate-100 mt-2">
                    {team.score} <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{isRtl ? 'نقطة' : 'pts'}</span>
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num mt-0.5">
                    {isRtl ? `إجابات صحيحة: ${team.correct}` : `Correct answers: ${team.correct}`}
                  </p>
                </div>
              ))}
            </div>

            {/* Bloom's Taxonomy Mastery Breakdown */}
            <div className="space-y-3">
              <h4 className="text-sm font-extrabold text-[#0B1F3A] dark:text-slate-100">
                {isRtl
                  ? 'مؤشر الإتقان المعرفي حسب مستويات بلوم (للتوجيه التربوي اللاحق)'
                  : "Cognitive Mastery by Bloom's Taxonomy Level"}
              </h4>
              <div className="space-y-2.5">
                {(Object.entries(bloomStats) as [CompetitionBloomLevel, { total: number; correct: number }][]).map(
                  ([level, stat]) => {
                    const pct = Math.round((stat.correct / Math.max(1, stat.total)) * 100);
                    const meta = COMPETITION_BLOOM_LABELS[level];
                    return (
                      <div key={level} className="space-y-1">
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span className="text-[#0B1F3A] dark:text-slate-100">{isRtl ? meta.ar : meta.en}</span>
                          <span className="font-mono-num text-slate-600 dark:text-slate-300">
                            {pct}% ({stat.correct}/{stat.total})
                          </span>
                        </div>
                        <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{ width: `${pct}%`, backgroundColor: meta.color }}
                          />
                        </div>
                      </div>
                    );
                  }
                )}
              </div>
            </div>

            {onSubmitStudentScore && (
              <div className="p-4 rounded-xl bg-[#F7F9FC] dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-3">
                {scoreSubmitted ? (
                  <p className="text-xs sm:text-sm font-bold text-emerald-700 dark:text-emerald-400 text-center">
                    {isRtl
                      ? `تم إرسال نتيجتك بنجاح باسم «${studentName}» إلى تقرير المعلّم!`
                      : `Your result was sent to the teacher as "${studentName}"!`}
                  </p>
                ) : (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!studentName.trim() || submittingScore) return;
                      setSubmittingScore(true);
                      setSubmitError('');
                      try {
                        const totalAnswered = Object.keys(answeredMap).length || questions.length;
                        const totalCorrect = Object.values(answeredMap).filter((v) => v === 'correct').length;
                        const missedItems = questions
                          .filter((q) => answeredMap[q.id] === 'wrong')
                          .map((q) => q.prompt.trim().slice(0, 140))
                          .filter(Boolean)
                          .slice(0, 25);
                        const bestScore = Math.max(0, ...teamScores.map((t) => t.score));
                        const elapsedSeconds = Math.round(
                          responseTimesMs.reduce((sum, ms) => sum + ms, 0) / 1000
                        );
                        await onSubmitStudentScore(studentName.trim(), {
                          score: bestScore,
                          accuracyPct: totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 100) : 0,
                          totalItems: questions.length,
                          elapsedSeconds,
                          missedItems,
                        });
                        setScoreSubmitted(true);
                      } catch (err) {
                        setSubmitError(
                          err instanceof Error
                            ? err.message
                            : isRtl
                            ? 'تعذر إرسال النتيجة حاليًا.'
                            : 'Could not submit score right now.'
                        );
                      } finally {
                        setSubmittingScore(false);
                      }
                    }}
                    className="flex flex-wrap items-center justify-center gap-2"
                  >
                    <input
                      type="text"
                      value={studentName}
                      onChange={(e) => setStudentName(e.target.value)}
                      placeholder={isRtl ? 'اكتب اسمك لإرسال النتيجة للمعلّم...' : 'Enter your name to submit score...'}
                      className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs sm:text-sm text-[#0B1F3A] dark:text-slate-100"
                    />
                    <button
                      type="submit"
                      disabled={submittingScore || !studentName.trim()}
                      className="px-4 py-2 rounded-lg bg-[#14532D] hover:bg-[#0F3F22] text-white text-xs sm:text-sm font-bold disabled:opacity-50 whitespace-nowrap"
                    >
                      {submittingScore
                        ? isRtl
                          ? 'جارٍ الإرسال...'
                          : 'Sending...'
                        : isRtl
                        ? 'إرسال النتيجة للمعلّم'
                        : 'Send Score to Teacher'}
                    </button>
                  </form>
                )}
                {submitError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 text-center">{submitError}</p>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={startCompetition}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-[#0B1F3A] text-white text-xs sm:text-sm font-extrabold hover:bg-[#132C4E]"
              >
                <RotateCcw className="w-4 h-4 text-[#E5C97B]" />
                <span>{isRtl ? 'إعادة تشغيل المسابقة' : 'Play Competition Again'}</span>
              </button>
              {onExitArena && (
                <button
                  type="button"
                  onClick={onExitArena}
                  className="px-5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {isRtl ? 'العودة إلى استوديو الإعداد' : 'Back to Competition Studio'}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
