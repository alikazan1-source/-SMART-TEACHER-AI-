import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Clock,
  Compass,
  Crown,
  Flag,
  Gamepad2,
  Heart,
  Lightbulb,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  Star,
  Trophy,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import type { AppLanguage, EducationalGame } from '../types/lesson';
import {
  AGE_GROUP_PROFILES,
  DIFFICULTY_LIST,
  GAME_TYPE_LIST,
  playGameSound,
} from '../services/gameService';
import { isSpeechSupported, speakText, stopSpeech } from '../services/speechService';

type PlayPhase = 'TITLE_MENU' | 'PLAYING' | 'GAME_OVER';

export interface GameCompletionStats {
  score: number;
  accuracyPct: number;
  totalItems: number;
  elapsedSeconds: number;
  won: boolean;
  missedItems?: string[];
}

interface EducationalGamePlayerProps {
  game: EducationalGame;
  lang: AppLanguage;
  lessonTitle?: string;
  allowScoreSubmission?: boolean;
  onSubmitStudentScore?: (studentName: string, stats: GameCompletionStats) => Promise<void>;
}

interface MemoryCardTile {
  uid: string;
  pairId: string;
  kind: 'A' | 'B';
  text: string;
  explanation: string;
  matched: boolean;
}

interface LetterTile {
  id: number;
  char: string;
  used: boolean;
}

const ARABIC_DISTRACTORS = ['م', 'ر', 'س', 'ت', 'ن', 'ل', 'ق', 'ع', 'د', 'ب', 'ح', 'ك'];
const ENGLISH_DISTRACTORS = ['A', 'E', 'R', 'S', 'T', 'N', 'L', 'M', 'C', 'D'];
const OPTION_LETTERS_AR = ['أ', 'ب', 'ج', 'د'];
const OPTION_LETTERS_EN = ['A', 'B', 'C', 'D'];

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export const EducationalGamePlayer: React.FC<EducationalGamePlayerProps> = ({
  game,
  lang,
  lessonTitle,
  allowScoreSubmission = false,
  onSubmitStudentScore,
}) => {
  const isRtl = lang === 'ar';
  const profile = AGE_GROUP_PROFILES[game.ageGroup] || AGE_GROUP_PROFILES.upper_primary;
  const gameMeta = GAME_TYPE_LIST.find((g) => g.id === game.gameType) || GAME_TYPE_LIST[0];
  const diffMeta = DIFFICULTY_LIST.find((d) => d.id === (game.difficulty || 'medium')) || DIFFICULTY_LIST[1];
  const isYoung = game.ageGroup === 'early_primary';
  const isUpperPrimary = game.ageGroup === 'upper_primary';
  const speechAvailable = useMemo(() => isSpeechSupported(), []);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const [phase, setPhase] = useState<PlayPhase>('TITLE_MENU');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(game.enableSound !== false);

  // Shared HUD metrics
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [attemptsCount, setAttemptsCount] = useState(0);
  const [missedItems, setMissedItems] = useState<string[]>([]);
  const [lives, setLives] = useState(game.maxLives || profile.defaultMaxLives);
  const [timeLeft, setTimeLeft] = useState(game.timePerTurnSeconds || profile.defaultTimeSeconds);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [takeaways, setTakeaways] = useState<string[]>([]);
  const [wonGame, setWonGame] = useState(true);

  // Student score submission state (shared view)
  const [studentName, setStudentName] = useState('');
  const [submittingScore, setSubmittingScore] = useState(false);
  const [scoreSubmitted, setScoreSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState('');

  // Engine 1: Memory Match state
  const [memoryCards, setMemoryCards] = useState<MemoryCardTile[]>([]);
  const [flippedIndices, setFlippedIndices] = useState<number[]>([]);
  const [memoryLocked, setMemoryLocked] = useState(false);
  const [memoryBanner, setMemoryBanner] = useState<{ ok: boolean; text: string } | null>(null);

  // Engine 2: Concept Sort state
  const [sortQueue, setSortQueue] = useState<NonNullable<EducationalGame['sortItems']>>([]);
  const [sortIndex, setSortIndex] = useState(0);
  const [sortFeedback, setSortFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [bucketCounts, setBucketCounts] = useState<number[]>([]);

  // Engine 3: Treasure Path state
  const [stationIndex, setStationIndex] = useState(0);
  const [stationSelected, setStationSelected] = useState<number | null>(null);
  const [stationHintShown, setStationHintShown] = useState(false);

  // Engine 4: Word Builder state
  const [wordIndex, setWordIndex] = useState(0);
  const [wordPool, setWordPool] = useState<LetterTile[]>([]);
  const [wordSlots, setWordSlots] = useState<(LetterTile | null)[]>([]);
  const [wordFeedback, setWordFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [wordHintUsed, setWordHintUsed] = useState(false);

  // Engine 5: Mini Millionaire state
  const [milIndex, setMilIndex] = useState(0);
  const [milSelected, setMilSelected] = useState<number | null>(null);
  const [milUsed5050, setMilUsed5050] = useState(false);
  const [milUsedHint, setMilUsedHint] = useState(false);
  const [milUsedPoll, setMilUsedPoll] = useState(false);
  const [milEliminated, setMilEliminated] = useState<number[]>([]);
  const [milHintVisible, setMilHintVisible] = useState(false);
  const [milPollBars, setMilPollBars] = useState<number[] | null>(null);

  const memoryPairs = useMemo(() => game.memoryPairs || [], [game.memoryPairs]);
  const sortBuckets = useMemo(() => game.sortBuckets || [], [game.sortBuckets]);
  const sortItems = useMemo(() => game.sortItems || [], [game.sortItems]);
  const pathStations = useMemo(() => game.pathStations || [], [game.pathStations]);
  const wordPuzzles = useMemo(() => game.wordPuzzles || [], [game.wordPuzzles]);
  const millionaireQuestions = useMemo(() => game.millionaireQuestions || [], [game.millionaireQuestions]);

  // Stop speech when unmounting or switching game
  useEffect(() => {
    setPhase('TITLE_MENU');
    setSoundEnabled(game.enableSound !== false);
    stopSpeech();
    return () => stopSpeech();
  }, [game.id, game.gameType, game.ageGroup, game.enableSound]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const readAloud = useCallback(
    (text: string) => {
      speakText(text, lang, { slowForYoung: isYoung });
    },
    [lang, isYoung]
  );

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && containerRef.current) {
        await containerRef.current.requestFullscreen();
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be restricted in some iframes
    }
  };

  const setupWordPuzzle = useCallback(
    (puzzleIdx: number) => {
      const puzzle = wordPuzzles[puzzleIdx];
      if (!puzzle) return;
      const compact = puzzle.answerWord.replace(/\s+/g, '');
      const chars = Array.from(compact);
      const distractorsPool = /[\u0600-\u06FF]/.test(compact) ? ARABIC_DISTRACTORS : ENGLISH_DISTRACTORS;
      const extraCount =
        game.difficulty === 'easy'
          ? 0
          : game.difficulty === 'hard'
          ? Math.max(3, profile.addWordDistractors)
          : profile.addWordDistractors;
      const extras: string[] = [];
      for (const ch of shuffleArray(distractorsPool)) {
        if (extras.length >= extraCount) break;
        if (!chars.includes(ch)) extras.push(ch);
      }
      const allTiles: LetterTile[] = shuffleArray([...chars, ...extras]).map((char, idx) => ({
        id: idx,
        char,
        used: false,
      }));
      setWordPool(allTiles);
      setWordSlots(Array(chars.length).fill(null));
      setWordFeedback(null);
      setWordHintUsed(false);
    },
    [wordPuzzles, profile.addWordDistractors, game.difficulty]
  );

  const finishGame = useCallback(
    (didWin: boolean) => {
      stopSpeech();
      setWonGame(didWin);
      setPhase('GAME_OVER');
      playGameSound(didWin ? 'win' : 'wrong', soundEnabled);
    },
    [soundEnabled]
  );

  const startGame = useCallback(() => {
    stopSpeech();
    setScore(0);
    setStreak(0);
    setBestStreak(0);
    setCorrectCount(0);
    setAttemptsCount(0);
    setMissedItems([]);
    setLives(game.maxLives || profile.defaultMaxLives);
    setElapsedSeconds(0);
    setTakeaways([]);
    setWonGame(true);
    setScoreSubmitted(false);
    setSubmitError('');
    setTimeLeft(
      game.gameType === 'memory_match'
        ? Math.max(60, (game.timePerTurnSeconds || 30) * Math.max(2, Math.ceil(memoryPairs.length / 2)))
        : game.timePerTurnSeconds || profile.defaultTimeSeconds
    );

    if (game.gameType === 'memory_match') {
      const tiles: MemoryCardTile[] = [];
      memoryPairs.forEach((pair) => {
        tiles.push({
          uid: `${pair.id}_a`,
          pairId: pair.id,
          kind: 'A',
          text: pair.cardA,
          explanation: pair.explanation,
          matched: false,
        });
        tiles.push({
          uid: `${pair.id}_b`,
          pairId: pair.id,
          kind: 'B',
          text: pair.cardB,
          explanation: pair.explanation,
          matched: false,
        });
      });
      setMemoryCards(shuffleArray(tiles));
      setFlippedIndices([]);
      setMemoryLocked(false);
      setMemoryBanner(null);
    } else if (game.gameType === 'concept_sort') {
      setSortQueue(shuffleArray(sortItems));
      setSortIndex(0);
      setSortFeedback(null);
      setBucketCounts(sortBuckets.map(() => 0));
    } else if (game.gameType === 'treasure_path') {
      setStationIndex(0);
      setStationSelected(null);
      setStationHintShown(false);
    } else if (game.gameType === 'word_builder') {
      setWordIndex(0);
      setupWordPuzzle(0);
    } else if (game.gameType === 'mini_millionaire') {
      setMilIndex(0);
      setMilSelected(null);
      setMilUsed5050(false);
      setMilUsedHint(false);
      setMilUsedPoll(false);
      setMilEliminated([]);
      setMilHintVisible(false);
      setMilPollBars(null);
    }

    setPhase('PLAYING');
    playGameSound('click', soundEnabled);
  }, [
    game.gameType,
    game.maxLives,
    game.timePerTurnSeconds,
    memoryPairs,
    profile.defaultMaxLives,
    profile.defaultTimeSeconds,
    setupWordPuzzle,
    sortBuckets,
    sortItems,
    soundEnabled,
  ]);

  useEffect(() => {
    if (phase !== 'PLAYING') return;
    const interval = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
      if (game.enableTimer) {
        setTimeLeft((prev) => {
          if (prev <= 1) {
            if (game.gameType === 'memory_match') {
              finishGame(false);
              return 0;
            }
            return game.timePerTurnSeconds || profile.defaultTimeSeconds;
          }
          return prev - 1;
        });
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [phase, game.enableTimer, game.gameType, game.timePerTurnSeconds, profile.defaultTimeSeconds, finishGame]);

  const recordOutcome = useCallback(
    (isCorrect: boolean, basePoints: number, takeaway?: string, overrideScore?: number) => {
      setAttemptsCount((a) => a + 1);
      if (isCorrect) {
        setCorrectCount((c) => c + 1);
        setStreak((prev) => {
          const next = prev + 1;
          setBestStreak((b) => Math.max(b, next));
          if (overrideScore !== undefined) {
            setScore(overrideScore);
          } else {
            const bonus = next >= 3 ? Math.round(basePoints * 0.25) : 0;
            setScore((s) => s + basePoints + bonus);
          }
          return next;
        });
        if (takeaway && takeaway.trim()) {
          setTakeaways((prev) => (prev.includes(takeaway) ? prev : [...prev.slice(-4), takeaway]));
        }
        playGameSound('correct', soundEnabled);
      } else {
        setStreak(0);
        if (takeaway && takeaway.trim()) {
          const cleanLabel = takeaway.trim().slice(0, 140);
          setMissedItems((prev) =>
            prev.includes(cleanLabel) ? prev : [...prev, cleanLabel].slice(0, 25)
          );
        }
        playGameSound('wrong', soundEnabled);
        if (game.enableLives && game.gameType !== 'mini_millionaire') {
          setLives((prev) => {
            const next = prev - 1;
            if (next <= 0) {
              window.setTimeout(() => finishGame(false), 650);
            }
            return Math.max(0, next);
          });
        }
      }
    },
    [finishGame, game.enableLives, game.gameType, soundEnabled]
  );

  // ---------------- ENGINE 1: MEMORY MATCH ----------------
  const handleMemoryFlip = (idx: number) => {
    if (memoryLocked || memoryCards[idx]?.matched || flippedIndices.includes(idx)) return;
    playGameSound('flip', soundEnabled);
    const nextFlipped = [...flippedIndices, idx];
    setFlippedIndices(nextFlipped);

    if (nextFlipped.length === 2) {
      setMemoryLocked(true);
      const [firstIdx, secondIdx] = nextFlipped;
      const first = memoryCards[firstIdx];
      const second = memoryCards[secondIdx];

      if (first.pairId === second.pairId) {
        const updated = memoryCards.map((c, i) =>
          i === firstIdx || i === secondIdx ? { ...c, matched: true } : c
        );
        setMemoryCards(updated);
        setFlippedIndices([]);
        setMemoryLocked(false);
        setMemoryBanner({
          ok: true,
          text:
            first.explanation ||
            (isYoung
              ? isRtl
                ? 'أحسنت يا بطل! تطابق رائع!'
                : 'Awesome job! Great match!'
              : isRtl
              ? 'تطابق صحيح!'
              : 'Correct match!'),
        });
        recordOutcome(true, 100, first.explanation);
        if (updated.every((c) => c.matched)) {
          window.setTimeout(() => finishGame(true), 600);
        }
      } else {
        setMemoryBanner({
          ok: false,
          text: isYoung
            ? isRtl
              ? 'محاولة جميلة! تذكّر موقع البطاقتين وجرّب مرة أخرى.'
              : 'Nice try! Remember these cards and try again.'
            : isRtl
            ? 'البطاقتان غير متطابقتين — حاول مجددًا.'
            : 'Not a match — try again.',
        });
        recordOutcome(false, 0);
        window.setTimeout(() => {
          setFlippedIndices([]);
          setMemoryLocked(false);
        }, 900);
      }
    }
  };

  // ---------------- ENGINE 2: CONCEPT SORT ----------------
  const handlePickSortBucket = useCallback(
    (bucketIdx: number) => {
      if (phase !== 'PLAYING' || game.gameType !== 'concept_sort') return;
      const current = sortQueue[sortIndex];
      if (!current) return;
      const ok = current.bucketIndex === bucketIdx;
      const correctBucketName = sortBuckets[current.bucketIndex]?.label || '';

      if (ok) {
        setBucketCounts((prev) => prev.map((c, i) => (i === bucketIdx ? c + 1 : c)));
        setSortFeedback({
          ok: true,
          text: current.explanation || (isRtl ? 'تصنيف دقيق وممتاز!' : 'Spot-on classification!'),
        });
        recordOutcome(true, 100, current.explanation);
      } else {
        setSortFeedback({
          ok: false,
          text: isRtl
            ? `الفئة الصحيحة هي «${correctBucketName}». ${current.explanation || ''}`
            : `Correct bucket: "${correctBucketName}". ${current.explanation || ''}`,
        });
        recordOutcome(false, 0);
      }

      setTimeLeft(game.timePerTurnSeconds || profile.defaultTimeSeconds);
      const nextIdx = sortIndex + 1;
      if (nextIdx >= sortQueue.length) {
        window.setTimeout(() => finishGame(true), 700);
      } else {
        setSortIndex(nextIdx);
      }
    },
    [
      finishGame,
      game.gameType,
      game.timePerTurnSeconds,
      isRtl,
      phase,
      profile.defaultTimeSeconds,
      recordOutcome,
      sortBuckets,
      sortIndex,
      sortQueue,
    ]
  );

  useEffect(() => {
    if (phase !== 'PLAYING' || game.gameType !== 'concept_sort') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '1' && sortBuckets[0]) handlePickSortBucket(0);
      if (e.key === '2' && sortBuckets[1]) handlePickSortBucket(1);
      if (e.key === '3' && sortBuckets[2]) handlePickSortBucket(2);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, game.gameType, sortBuckets, handlePickSortBucket]);

  // ---------------- ENGINE 3: TREASURE PATH ----------------
  const handleAnswerStation = (optIdx: number) => {
    if (stationSelected !== null) return;
    const station = pathStations[stationIndex];
    if (!station) return;
    setStationSelected(optIdx);
    const ok = optIdx === station.correctIndex;
    recordOutcome(ok, 120, station.rewardFact);
  };

  const handleNextStation = () => {
    const next = stationIndex + 1;
    if (next >= pathStations.length) {
      finishGame(true);
      return;
    }
    setStationIndex(next);
    setStationSelected(null);
    setStationHintShown(false);
    setTimeLeft(game.timePerTurnSeconds || profile.defaultTimeSeconds);
    playGameSound('click', soundEnabled);
  };

  // ---------------- ENGINE 4: WORD BUILDER ----------------
  const handleSelectWordTile = (poolIdx: number) => {
    const tile = wordPool[poolIdx];
    if (!tile || tile.used) return;
    const emptySlotIdx = wordSlots.findIndex((s) => s === null);
    if (emptySlotIdx === -1) return;

    playGameSound('click', soundEnabled);
    const nextPool = wordPool.map((t, i) => (i === poolIdx ? { ...t, used: true } : t));
    const nextSlots = wordSlots.map((s, i) => (i === emptySlotIdx ? tile : s));
    setWordPool(nextPool);
    setWordSlots(nextSlots);
    setWordFeedback(null);

    if (nextSlots.every((s) => s !== null)) {
      const built = nextSlots.map((s) => s?.char || '').join('');
      const puzzle = wordPuzzles[wordIndex];
      const target = (puzzle?.answerWord || '').replace(/\s+/g, '');
      if (built === target) {
        setWordFeedback({
          ok: true,
          text: isRtl ? `ممتاز! المصطلح الصحيح هو: «${puzzle.answerWord}»` : `Correct! "${puzzle.answerWord}"`,
        });
        recordOutcome(true, wordHintUsed ? 90 : 130, `${puzzle.answerWord}: ${puzzle.clue}`);
        window.setTimeout(() => {
          const nextIdx = wordIndex + 1;
          if (nextIdx >= wordPuzzles.length) {
            finishGame(true);
          } else {
            setWordIndex(nextIdx);
            setupWordPuzzle(nextIdx);
            setTimeLeft(game.timePerTurnSeconds || profile.defaultTimeSeconds);
          }
        }, 900);
      } else {
        setWordFeedback({
          ok: false,
          text: isYoung
            ? isRtl
              ? 'حاول ترتيب الحروف بطريقة أخرى — انقر على أي حرف لإرجاعه.'
              : 'Try a different order — tap any placed letter to return it.'
            : isRtl
            ? 'الترتيب غير مطابق — اضغط على الحرف لتعديله أو استخدم التلميح.'
            : 'Not quite right — tap any slot to adjust or use a hint.',
        });
        recordOutcome(false, 0);
      }
    }
  };

  const handleRemoveWordSlot = (slotIdx: number) => {
    const tile = wordSlots[slotIdx];
    if (!tile) return;
    playGameSound('click', soundEnabled);
    setWordSlots((prev) => prev.map((s, i) => (i === slotIdx ? null : s)));
    setWordPool((prev) => prev.map((t) => (t.id === tile.id ? { ...t, used: false } : t)));
    setWordFeedback(null);
  };

  const handleWordRevealOneLetter = () => {
    const puzzle = wordPuzzles[wordIndex];
    if (!puzzle) return;
    const targetChars = Array.from(puzzle.answerWord.replace(/\s+/g, ''));
    const fixIdx = targetChars.findIndex((ch, i) => wordSlots[i]?.char !== ch);
    if (fixIdx === -1) return;

    const neededChar = targetChars[fixIdx];
    const nextPool = wordPool.map((t) => ({ ...t }));
    const nextSlots = [...wordSlots];

    if (nextSlots[fixIdx]) {
      const displaced = nextSlots[fixIdx]!;
      const pIdx = nextPool.findIndex((t) => t.id === displaced.id);
      if (pIdx >= 0) nextPool[pIdx].used = false;
      nextSlots[fixIdx] = null;
    }

    let matchPoolIdx = nextPool.findIndex((t) => !t.used && t.char === neededChar);
    if (matchPoolIdx === -1) {
      const wrongLaterSlot = nextSlots.findIndex(
        (s, i) => i > fixIdx && s && s.char === neededChar && targetChars[i] !== neededChar
      );
      if (wrongLaterSlot >= 0 && nextSlots[wrongLaterSlot]) {
        const stolen = nextSlots[wrongLaterSlot]!;
        nextSlots[wrongLaterSlot] = null;
        matchPoolIdx = nextPool.findIndex((t) => t.id === stolen.id);
        if (matchPoolIdx >= 0) nextPool[matchPoolIdx].used = false;
      }
    }

    if (matchPoolIdx >= 0) {
      nextPool[matchPoolIdx].used = true;
      nextSlots[fixIdx] = nextPool[matchPoolIdx];
      setWordPool(nextPool);
      setWordSlots(nextSlots);
      setWordHintUsed(true);
      playGameSound('flip', soundEnabled);
    }
  };

  const handleClearWordSlots = () => {
    setWordSlots((prev) => prev.map(() => null));
    setWordPool((prev) => prev.map((t) => ({ ...t, used: false })));
    setWordFeedback(null);
  };

  // ---------------- ENGINE 5: MINI MILLIONAIRE ----------------
  const handleMil5050 = () => {
    if (milUsed5050 || milSelected !== null) return;
    const q = millionaireQuestions[milIndex];
    if (!q) return;
    const wrongIndices = q.options.map((_, i) => i).filter((i) => i !== q.correctIndex);
    const toEliminate = shuffleArray(wrongIndices).slice(0, 2);
    setMilEliminated(toEliminate);
    setMilUsed5050(true);
    playGameSound('flip', soundEnabled);
  };

  const handleMilHint = () => {
    if (milUsedHint || milSelected !== null) return;
    setMilHintVisible(true);
    setMilUsedHint(true);
    playGameSound('flip', soundEnabled);
  };

  const handleMilPoll = () => {
    if (milUsedPoll || milSelected !== null) return;
    const q = millionaireQuestions[milIndex];
    if (!q) return;
    // Generate realistic class poll percentages favoring the correct option
    const correctPct = isYoung ? 72 : 62;
    let remaining = 100 - correctPct;
    const bars: number[] = q.options.map((_, i) => {
      if (milEliminated.includes(i)) return 0;
      if (i === q.correctIndex) return correctPct;
      return -1;
    });
    const openWrongs = bars.map((v, i) => (v === -1 ? i : -1)).filter((i) => i >= 0);
    openWrongs.forEach((wIdx, idx) => {
      if (idx === openWrongs.length - 1) {
        bars[wIdx] = remaining;
      } else {
        const slice = Math.floor(remaining / (openWrongs.length - idx));
        bars[wIdx] = slice;
        remaining -= slice;
      }
    });
    setMilPollBars(bars);
    setMilUsedPoll(true);
    playGameSound('flip', soundEnabled);
  };

  const handleAnswerMillionaire = (optIdx: number) => {
    if (milSelected !== null || milEliminated.includes(optIdx)) return;
    const q = millionaireQuestions[milIndex];
    if (!q) return;
    setMilSelected(optIdx);
    const ok = optIdx === q.correctIndex;
    if (ok) {
      recordOutcome(true, q.prize, q.explanation, q.prize);
    } else {
      recordOutcome(false, 0);
    }
  };

  const handleNextMillionaire = () => {
    const q = millionaireQuestions[milIndex];
    const wasCorrect = milSelected === q?.correctIndex;
    if (!wasCorrect && game.enableLives && lives <= 1) {
      finishGame(false);
      return;
    }
    if (!wasCorrect && game.enableLives) {
      setLives((prev) => Math.max(0, prev - 1));
    }
    const next = milIndex + 1;
    if (next >= millionaireQuestions.length) {
      finishGame(wasCorrect || correctCount >= Math.ceil(millionaireQuestions.length / 2));
      return;
    }
    setMilIndex(next);
    setMilSelected(null);
    setMilEliminated([]);
    setMilHintVisible(false);
    setMilPollBars(null);
    setTimeLeft(game.timePerTurnSeconds || profile.defaultTimeSeconds);
    playGameSound('click', soundEnabled);
  };

  // Compute progress for HUD
  const totalSteps =
    game.gameType === 'memory_match'
      ? memoryPairs.length
      : game.gameType === 'concept_sort'
      ? sortQueue.length || sortItems.length
      : game.gameType === 'treasure_path'
      ? pathStations.length
      : game.gameType === 'mini_millionaire'
      ? millionaireQuestions.length
      : wordPuzzles.length;

  const completedSteps =
    game.gameType === 'memory_match'
      ? memoryCards.filter((c) => c.matched).length / 2
      : game.gameType === 'concept_sort'
      ? sortIndex
      : game.gameType === 'treasure_path'
      ? stationIndex + (stationSelected !== null ? 1 : 0)
      : game.gameType === 'mini_millionaire'
      ? milIndex + (milSelected !== null ? 1 : 0)
      : wordIndex;

  const accuracyPct = attemptsCount > 0 ? Math.round((correctCount / attemptsCount) * 100) : 100;
  const earnedStars = wonGame ? (accuracyPct >= 85 ? 3 : accuracyPct >= 60 ? 2 : 1) : 1;

  const formatDuration = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  const handleSubmitScore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSubmitStudentScore || !studentName.trim() || submittingScore) return;
    setSubmittingScore(true);
    setSubmitError('');
    try {
      await onSubmitStudentScore(studentName.trim(), {
        score,
        accuracyPct,
        totalItems: totalSteps,
        elapsedSeconds,
        won: wonGame,
        missedItems,
      });
      setScoreSubmitted(true);
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذر إرسال النتيجة حاليًا.'
          : 'Unable to submit score right now.'
      );
    } finally {
      setSubmittingScore(false);
    }
  };

  return (
    <div
      ref={containerRef}
      style={{ backgroundColor: game.gameType === 'mini_millionaire' ? '#F3F6FB' : profile.surfaceBg }}
      className={`rounded-2xl border border-slate-200 overflow-hidden flex flex-col ${
        isFullscreen ? 'min-h-screen' : 'min-h-[540px]'
      }`}
    >
      {/* Top Game HUD Bar */}
      <div className="bg-[#0B1F3A] text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#C6A253]">
        <div className="flex items-center gap-3 min-w-0">
          <div
            style={{ backgroundColor: profile.accentHex }}
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-sm"
          >
            {game.gameType === 'mini_millionaire' ? (
              <Crown className="w-5 h-5 text-[#E5C97B]" />
            ) : (
              <Gamepad2 className="w-5 h-5 text-white" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-[#E5C97B] truncate">
              {isRtl
                ? `${gameMeta.titleAr} · ${profile.labelAr} (${profile.ageRangeAr}) · ${diffMeta.labelAr}`
                : `${gameMeta.titleEn} · ${profile.labelEn} (${profile.ageRangeEn}) · ${diffMeta.labelEn}`}
            </p>
            <h2 className="text-sm sm:text-base font-extrabold text-white truncate">{game.title}</h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {phase === 'PLAYING' && (
            <>
              <div className="px-3 py-1.5 rounded-lg bg-white/10 text-xs font-extrabold font-mono-num flex items-center gap-1.5">
                <Trophy className="w-3.5 h-3.5 text-[#E5C97B]" />
                <span>{score.toLocaleString()}</span>
              </div>

              <div className="px-3 py-1.5 rounded-lg bg-white/10 text-xs font-bold font-mono-num">
                {Math.min(totalSteps, Math.floor(completedSteps))} / {totalSteps}
              </div>

              {streak >= 2 && (
                <div className="px-2.5 py-1.5 rounded-lg bg-amber-500 text-[#0B1F3A] dark:text-slate-100 text-xs font-black font-mono-num flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>x{streak}</span>
                </div>
              )}

              {game.enableLives && (
                <div className="px-2.5 py-1.5 rounded-lg bg-white/10 flex items-center gap-1" aria-label="Lives">
                  {Array.from({ length: game.maxLives || profile.defaultMaxLives }).map((_, i) => (
                    <Heart
                      key={i}
                      className={`w-3.5 h-3.5 ${
                        i < lives ? 'text-rose-400 fill-rose-400' : 'text-white/25'
                      }`}
                    />
                  ))}
                </div>
              )}

              {game.enableTimer && (
                <div
                  className={`px-3 py-1.5 rounded-lg text-xs font-extrabold font-mono-num flex items-center gap-1.5 ${
                    timeLeft <= 8 ? 'bg-rose-600 text-white' : 'bg-white/10 text-white'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>{formatDuration(timeLeft)}</span>
                </div>
              )}
            </>
          )}

          <button
            type="button"
            onClick={() => setSoundEnabled((prev) => !prev)}
            title={soundEnabled ? (isRtl ? 'كتم المؤثرات' : 'Mute SFX') : isRtl ? 'تفعيل المؤثرات' : 'Unmute SFX'}
            className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-slate-300" />}
          </button>

          {phase !== 'TITLE_MENU' && (
            <button
              type="button"
              onClick={startGame}
              title={isRtl ? 'إعادة البدء' : 'Restart'}
              className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? (isRtl ? 'خروج من ملء الشاشة' : 'Exit Fullscreen') : isRtl ? 'ملء الشاشة للعرض الصفي' : 'Classroom Fullscreen'}
            className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Main Viewport Canvas */}
      <div className="flex-1 p-5 sm:p-7 flex flex-col justify-center">
        {/* ================= STATE 1: TITLE MENU ================= */}
        {phase === 'TITLE_MENU' && (
          <div className="max-w-2xl mx-auto w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-7 sm:p-9 text-center space-y-6 shadow-sm">
            <div
              style={{ backgroundColor: game.gameType === 'mini_millionaire' ? '#0B1F3A' : profile.accentHex }}
              className="w-20 h-20 rounded-3xl mx-auto flex items-center justify-center shadow-md"
            >
              {game.gameType === 'mini_millionaire' ? (
                <Crown className="w-10 h-10 text-[#E5C97B]" />
              ) : (
                <Gamepad2 className="w-10 h-10 text-white" />
              )}
            </div>

            <div className="space-y-2">
              <p className="text-xs font-extrabold uppercase tracking-wide" style={{ color: profile.accentHex }}>
                {isRtl
                  ? `${profile.labelAr} · ${profile.ageRangeAr} · الصعوبة: ${diffMeta.labelAr}`
                  : `${profile.labelEn} · ${profile.ageRangeEn} · Difficulty: ${diffMeta.labelEn}`}
              </p>
              <h3 className={`${isYoung ? 'text-2xl sm:text-3xl' : 'text-xl sm:text-2xl'} font-black text-[#0B1F3A]`}>
                {game.title}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 max-w-lg mx-auto leading-relaxed">
                {game.subtitle || (isRtl ? gameMeta.taglineAr : gameMeta.taglineEn)}
              </p>
              {lessonTitle && (
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {isRtl ? `مبنية على درس: ${lessonTitle}` : `Based on lesson: ${lessonTitle}`}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 py-3 border-y border-slate-100 dark:border-slate-800 text-xs font-bold text-slate-600 dark:text-slate-300">
              <span>{isRtl ? gameMeta.titleAr : gameMeta.titleEn}</span>
              <span>·</span>
              <span className="font-mono-num">
                {totalSteps} {isRtl ? 'عناصر تفاعلية' : 'items'}
              </span>
              <span>·</span>
              <span>
                {game.enableTimer
                  ? isRtl
                    ? `مؤقت ${game.timePerTurnSeconds} ثانية`
                    : `${game.timePerTurnSeconds}s timer`
                  : isRtl
                  ? 'وقت مفتوح مريح'
                  : 'Relaxed pace'}
              </span>
              {speechAvailable && (
                <>
                  <span>·</span>
                  <span>{isRtl ? 'قراءة صوتية مدعومة' : 'Audio read-aloud ready'}</span>
                </>
              )}
            </div>

            <div className="pt-1">
              <button
                type="button"
                onClick={startGame}
                disabled={totalSteps === 0}
                style={{ backgroundColor: game.gameType === 'mini_millionaire' ? '#0B1F3A' : profile.accentHex }}
                className="inline-flex items-center justify-center gap-2.5 px-8 py-4 rounded-2xl text-white font-black text-base shadow-md hover:opacity-95 active:scale-[0.98] transition-all disabled:opacity-40 whitespace-nowrap"
              >
                <Play className="w-5 h-5 fill-white" />
                <span>{isYoung ? (isRtl ? 'هيا نلعب الآن!' : "Let's Play!") : isRtl ? 'ابدأ اللعبة' : 'Start Game'}</span>
              </button>
            </div>
          </div>
        )}

        {/* ================= STATE 2: PLAYING ================= */}
        {phase === 'PLAYING' && (
          <div className="max-w-5xl mx-auto w-full space-y-5">
            <div className="h-2.5 w-full rounded-full bg-slate-200/80 overflow-hidden">
              <div
                style={{
                  width: `${totalSteps > 0 ? Math.min(100, Math.round((completedSteps / totalSteps) * 100)) : 0}%`,
                  backgroundColor: game.gameType === 'mini_millionaire' ? '#C6A253' : profile.accentHex,
                }}
                className="h-full rounded-full transition-all duration-300"
              />
            </div>

            {/* -------- ENGINE 1: MEMORY MATCH -------- */}
            {game.gameType === 'memory_match' && (
              <div className="space-y-4">
                {memoryBanner && (
                  <div
                    className={`px-4 py-3 rounded-xl border text-sm font-bold flex items-center justify-between gap-2.5 ${
                      memoryBanner.ok
                        ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200'
                        : 'bg-amber-50 dark:bg-amber-950/35 border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-200'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      {memoryBanner.ok ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      ) : (
                        <Lightbulb className="w-5 h-5 text-amber-600 shrink-0" />
                      )}
                      <span>{memoryBanner.text}</span>
                    </div>
                    {speechAvailable && (
                      <button
                        type="button"
                        onClick={() => readAloud(memoryBanner.text)}
                        className="p-1.5 rounded-lg bg-white/80 dark:bg-slate-900/80 hover:bg-white text-[#0B1F3A] dark:text-slate-100 shrink-0"
                        title={isRtl ? 'استماع' : 'Listen'}
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                )}

                <div
                  className={`grid gap-3 ${
                    memoryCards.length <= 8
                      ? 'grid-cols-2 sm:grid-cols-4'
                      : memoryCards.length <= 12
                      ? 'grid-cols-3 sm:grid-cols-4'
                      : 'grid-cols-3 sm:grid-cols-4 lg:grid-cols-5'
                  }`}
                >
                  {memoryCards.map((card, idx) => {
                    const isOpen = card.matched || flippedIndices.includes(idx);
                    return (
                      <button
                        key={card.uid}
                        type="button"
                        onClick={() => {
                          handleMemoryFlip(idx);
                          if (isYoung && speechAvailable && !card.matched) {
                            readAloud(card.text);
                          }
                        }}
                        disabled={card.matched}
                        className={`relative rounded-2xl border-2 p-3.5 text-center transition-all duration-200 flex flex-col items-center justify-center gap-2 ${
                          isYoung ? 'min-h-[132px]' : 'min-h-[116px]'
                        } ${
                          card.matched
                            ? 'bg-emerald-50 border-emerald-400 text-emerald-950 scale-[0.98]'
                            : isOpen
                            ? 'bg-white border-[#0B1F3A] text-[#0B1F3A] shadow-md -translate-y-0.5'
                            : 'bg-[#0B1F3A] border-[#1E3A5F] text-white hover:border-[#C6A253] hover:-translate-y-0.5 shadow-sm'
                        }`}
                      >
                        {isOpen ? (
                          <>
                            <span
                              className={`text-[10px] font-extrabold ${
                                card.kind === 'A' ? 'text-[#A58032]' : 'text-teal-700 dark:text-teal-300'
                              }`}
                            >
                              {card.kind === 'A'
                                ? isRtl
                                  ? '✦ المفهوم'
                                  : '✦ Concept'
                                : isRtl
                                ? '◆ المطابق'
                                : '◆ Match'}
                            </span>
                            <span
                              className={`font-bold leading-snug ${
                                isYoung ? 'text-base sm:text-lg' : isUpperPrimary ? 'text-sm sm:text-base' : 'text-xs sm:text-sm'
                              }`}
                            >
                              {card.text}
                            </span>
                          </>
                        ) : (
                          <>
                            {card.kind === 'A' ? (
                              <BookOpen className="w-6 h-6 text-[#E5C97B]" />
                            ) : (
                              <Sparkles className="w-6 h-6 text-sky-300" />
                            )}
                            <span className="text-[11px] font-bold text-white/75 font-mono-num">
                              {idx + 1}
                            </span>
                          </>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* -------- ENGINE 2: CONCEPT SORT -------- */}
            {game.gameType === 'concept_sort' && sortQueue[sortIndex] && (
              <div className="space-y-6">
                <div className="bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 text-center shadow-sm space-y-3">
                  <div className="flex items-center justify-center gap-3">
                    <p className="text-xs font-bold text-slate-500 dark:text-slate-400 font-mono-num">
                      {isRtl
                        ? `بطاقة ${sortIndex + 1} من ${sortQueue.length} · اختر السلة المناسبة (أو اضغط الأرقام 1–${sortBuckets.length})`
                        : `Card ${sortIndex + 1} of ${sortQueue.length} · Pick the matching bucket (keys 1–${sortBuckets.length})`}
                    </p>
                    {speechAvailable && (
                      <button
                        type="button"
                        onClick={() => readAloud(sortQueue[sortIndex].text)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
                      >
                        <Volume2 className="w-3.5 h-3.5 text-[#A58032]" />
                        <span>{isRtl ? 'استماع' : 'Listen'}</span>
                      </button>
                    )}
                  </div>
                  <p
                    className={`font-black text-[#0B1F3A] leading-relaxed ${
                      isYoung ? 'text-2xl sm:text-3xl' : 'text-lg sm:text-2xl'
                    }`}
                  >
                    {sortQueue[sortIndex].text}
                  </p>
                </div>

                <div
                  className={`grid gap-4 ${
                    sortBuckets.length === 2 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-3'
                  }`}
                >
                  {sortBuckets.map((bucket, bIdx) => (
                    <button
                      key={bucket.id}
                      type="button"
                      onClick={() => handlePickSortBucket(bIdx)}
                      style={{ borderColor: bucket.color }}
                      className="group bg-white dark:bg-slate-900 border-2 rounded-2xl p-5 text-center space-y-2.5 hover:shadow-md hover:-translate-y-0.5 active:scale-[0.98] transition-all"
                    >
                      <div
                        style={{ backgroundColor: bucket.color }}
                        className="w-10 h-10 rounded-xl mx-auto text-white font-black font-mono-num flex items-center justify-center text-base"
                      >
                        {bIdx + 1}
                      </div>
                      <h4 className={`font-black text-[#0B1F3A] ${isYoung ? 'text-xl' : 'text-base'}`}>
                        {bucket.label}
                      </h4>
                      <p className="text-xs font-bold text-slate-500 dark:text-slate-400 font-mono-num">
                        {isRtl ? `تم فرز ${bucketCounts[bIdx] || 0}` : `${bucketCounts[bIdx] || 0} sorted`}
                      </p>
                    </button>
                  ))}
                </div>

                {sortFeedback && (
                  <div
                    className={`px-4 py-3 rounded-xl border text-sm font-bold flex items-center gap-2.5 ${
                      sortFeedback.ok
                        ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200'
                        : 'bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-800/70 text-rose-900 dark:text-rose-200'
                    }`}
                  >
                    {sortFeedback.ok ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                    ) : (
                      <XCircle className="w-5 h-5 text-rose-600 shrink-0" />
                    )}
                    <span>{sortFeedback.text}</span>
                  </div>
                )}
              </div>
            )}

            {/* -------- ENGINE 3: TREASURE PATH -------- */}
            {game.gameType === 'treasure_path' && pathStations[stationIndex] && (
              <div className="space-y-5">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 overflow-x-auto">
                  <div className="flex items-center justify-between gap-2 min-w-[420px]">
                    {pathStations.map((st, idx) => {
                      const isDone = idx < stationIndex || (idx === stationIndex && stationSelected !== null);
                      const isCurrent = idx === stationIndex;
                      return (
                        <React.Fragment key={st.id}>
                          <div className="flex flex-col items-center gap-1.5 shrink-0">
                            <div
                              style={
                                isCurrent
                                  ? { backgroundColor: profile.accentHex, borderColor: profile.accentHex }
                                  : undefined
                              }
                              className={`w-11 h-11 rounded-full border-2 flex items-center justify-center font-black font-mono-num text-sm transition-transform ${
                                isCurrent
                                  ? 'text-white scale-110 shadow-md'
                                  : isDone
                                  ? 'bg-emerald-600 border-emerald-600 text-white'
                                  : 'bg-slate-50 dark:bg-slate-800/60 border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {isDone && !isCurrent ? (
                                <CheckCircle2 className="w-5 h-5" />
                              ) : isCurrent ? (
                                <Compass className="w-5 h-5" />
                              ) : (
                                idx + 1
                              )}
                            </div>
                            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 max-w-[78px] truncate">
                              {st.title}
                            </span>
                          </div>
                          {idx < pathStations.length - 1 && (
                            <div
                              className={`h-1 flex-1 rounded-full ${
                                idx < stationIndex ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700'
                              }`}
                            />
                          )}
                        </React.Fragment>
                      );
                    })}
                    <div className="h-1 w-6 rounded-full bg-amber-300 shrink-0" />
                    <div className="flex flex-col items-center gap-1.5 shrink-0">
                      <div className="w-11 h-11 rounded-full bg-amber-100 dark:bg-amber-950/55 border-2 border-amber-500 text-amber-700 dark:text-amber-300 flex items-center justify-center">
                        <Flag className="w-5 h-5" />
                      </div>
                      <span className="text-[11px] font-extrabold text-amber-800 dark:text-amber-200">
                        {isRtl ? 'الكنز' : 'Goal'}
                      </span>
                    </div>
                  </div>
                </div>

                {(() => {
                  const st = pathStations[stationIndex];
                  const answered = stationSelected !== null;
                  const isCorrect = stationSelected === st.correctIndex;
                  return (
                    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5 shadow-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-extrabold" style={{ color: profile.accentHex }}>
                          {isRtl
                            ? `المحطة ${stationIndex + 1} من ${pathStations.length} · ${st.title}`
                            : `Station ${stationIndex + 1} of ${pathStations.length} · ${st.title}`}
                        </span>
                        <div className="flex items-center gap-2">
                          {speechAvailable && (
                            <button
                              type="button"
                              onClick={() => readAloud(`${st.challenge}. ${st.options.join('. ')}`)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
                            >
                              <Volume2 className="w-3.5 h-3.5 text-[#A58032]" />
                              <span>{isRtl ? 'استماع للسؤال' : 'Listen'}</span>
                            </button>
                          )}
                          {game.enableHints && st.hint && !answered && (
                            <button
                              type="button"
                              onClick={() => setStationHintShown(true)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/35 text-xs font-bold text-amber-900 dark:text-amber-200 hover:bg-amber-100 whitespace-nowrap"
                            >
                              <Lightbulb className="w-3.5 h-3.5" />
                              <span>{isRtl ? 'تلميح' : 'Hint'}</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <h3 className={`font-black text-[#0B1F3A] leading-relaxed ${isYoung ? 'text-xl sm:text-2xl' : 'text-lg sm:text-xl'}`}>
                        {st.challenge}
                      </h3>

                      {stationHintShown && st.hint && (
                        <div className="px-4 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/70 text-xs font-bold text-amber-900 dark:text-amber-200">
                          {isRtl ? `تلميح: ${st.hint}` : `Hint: ${st.hint}`}
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {st.options.map((opt, oi) => {
                          let stateClasses = 'bg-white border-slate-200 text-[#0B1F3A] hover:border-[#0B1F3A] hover:bg-slate-50';
                          if (answered) {
                            if (oi === st.correctIndex) {
                              stateClasses = 'bg-emerald-50 border-emerald-500 text-emerald-950';
                            } else if (oi === stationSelected) {
                              stateClasses = 'bg-rose-50 border-rose-500 text-rose-950';
                            } else {
                              stateClasses = 'bg-slate-50 border-slate-200 text-slate-400';
                            }
                          }
                          return (
                            <button
                              key={oi}
                              type="button"
                              disabled={answered}
                              onClick={() => handleAnswerStation(oi)}
                              className={`text-start p-4 rounded-xl border-2 font-bold transition-all flex items-center gap-3 ${
                                isYoung ? 'text-base sm:text-lg min-h-[60px]' : 'text-sm sm:text-base'
                              } ${stateClasses}`}
                            >
                              <span className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 text-[#0B1F3A] dark:text-slate-100 font-black font-mono-num text-xs flex items-center justify-center shrink-0">
                                {oi + 1}
                              </span>
                              <span className="leading-snug">{opt}</span>
                            </button>
                          );
                        })}
                      </div>

                      {answered && (
                        <div className="pt-2 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 dark:border-slate-800">
                          <div
                            className={`flex-1 min-w-[220px] px-4 py-3 rounded-xl border text-sm font-bold ${
                              isCorrect
                                ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200'
                                : 'bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-800/70 text-rose-900 dark:text-rose-200'
                            }`}
                          >
                            {isCorrect
                              ? st.rewardFact || (isRtl ? 'إجابة صحيحة! تابِع الرحلة.' : 'Correct! Keep going.')
                              : isRtl
                              ? `الإجابة الصحيحة: ${st.options[st.correctIndex]} — ${st.rewardFact || ''}`
                              : `Correct answer: ${st.options[st.correctIndex]} — ${st.rewardFact || ''}`}
                          </div>
                          <button
                            type="button"
                            onClick={handleNextStation}
                            style={{ backgroundColor: profile.accentHex }}
                            className="px-6 py-3 rounded-xl text-white text-sm font-black hover:opacity-95 whitespace-nowrap"
                          >
                            {stationIndex + 1 >= pathStations.length
                              ? isRtl
                                ? 'فتح صندوق الكنز 🏆'
                                : 'Open Treasure 🏆'
                              : isRtl
                              ? 'المحطة التالية'
                              : 'Next Station'}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}

            {/* -------- ENGINE 4: WORD BUILDER -------- */}
            {game.gameType === 'word_builder' && wordPuzzles[wordIndex] && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6 text-center shadow-sm">
                <div className="space-y-2">
                  <div className="flex items-center justify-center gap-3">
                    <p className="text-xs font-extrabold" style={{ color: profile.accentHex }}>
                      {isRtl
                        ? `اللغز ${wordIndex + 1} من ${wordPuzzles.length}${wordPuzzles[wordIndex].category ? ` · ${wordPuzzles[wordIndex].category}` : ''}`
                        : `Puzzle ${wordIndex + 1} of ${wordPuzzles.length}${wordPuzzles[wordIndex].category ? ` · ${wordPuzzles[wordIndex].category}` : ''}`}
                    </p>
                    {speechAvailable && (
                      <button
                        type="button"
                        onClick={() => readAloud(wordPuzzles[wordIndex].clue)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
                      >
                        <Volume2 className="w-3.5 h-3.5 text-[#A58032]" />
                        <span>{isRtl ? 'استماع' : 'Listen'}</span>
                      </button>
                    )}
                  </div>
                  <h3 className={`font-black text-[#0B1F3A] leading-relaxed max-w-2xl mx-auto ${isYoung ? 'text-xl sm:text-2xl' : 'text-lg sm:text-xl'}`}>
                    {wordPuzzles[wordIndex].clue}
                  </h3>
                  {wordPuzzles[wordIndex].hint && (
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {isRtl ? `تلميح: ${wordPuzzles[wordIndex].hint}` : `Clue: ${wordPuzzles[wordIndex].hint}`}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2.5 py-2">
                  {wordSlots.map((slot, sIdx) => (
                    <button
                      key={sIdx}
                      type="button"
                      onClick={() => handleRemoveWordSlot(sIdx)}
                      disabled={!slot}
                      className={`${
                        isYoung ? 'w-14 h-14 text-2xl' : 'w-12 h-12 text-xl'
                      } rounded-xl border-2 font-black flex items-center justify-center transition-all ${
                        slot
                          ? 'bg-[#FDF6E3] border-[#C6A253] text-[#0B1F3A] shadow-sm hover:bg-amber-100'
                          : 'bg-slate-50 border-dashed border-slate-300 text-slate-300'
                      }`}
                    >
                      {slot ? slot.char : ''}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                  {wordPool.map((tile, tIdx) => (
                    <button
                      key={tile.id}
                      type="button"
                      disabled={tile.used}
                      onClick={() => handleSelectWordTile(tIdx)}
                      style={!tile.used ? { borderColor: profile.accentHex } : undefined}
                      className={`${
                        isYoung ? 'w-14 h-14 text-2xl' : 'w-12 h-12 text-xl'
                      } rounded-xl border-2 font-black flex items-center justify-center transition-all ${
                        tile.used
                          ? 'bg-slate-100 border-slate-200 text-slate-300 scale-95'
                          : 'bg-white text-[#0B1F3A] shadow-sm hover:-translate-y-0.5 hover:shadow-md active:scale-95'
                      }`}
                    >
                      {tile.char}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  {game.enableHints && (
                    <button
                      type="button"
                      onClick={handleWordRevealOneLetter}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/35 text-xs font-bold text-amber-900 dark:text-amber-200 hover:bg-amber-100 whitespace-nowrap"
                    >
                      <Lightbulb className="w-3.5 h-3.5" />
                      <span>{isRtl ? 'كشف حرف واحد' : 'Reveal Letter'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleClearWordSlots}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{isRtl ? 'إعادة ترتيب الحروف' : 'Clear Letters'}</span>
                  </button>
                </div>

                {wordFeedback && (
                  <div
                    className={`px-4 py-3 rounded-xl border text-sm font-bold inline-flex items-center gap-2 ${
                      wordFeedback.ok
                        ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200'
                        : 'bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-800/70 text-rose-900 dark:text-rose-200'
                    }`}
                  >
                    {wordFeedback.ok ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                    ) : (
                      <XCircle className="w-5 h-5 text-rose-600" />
                    )}
                    <span>{wordFeedback.text}</span>
                  </div>
                )}
              </div>
            )}

            {/* -------- ENGINE 5: MINI MILLIONAIRE LADDER -------- */}
            {game.gameType === 'mini_millionaire' && millionaireQuestions[milIndex] && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Main Stage Card */}
                {(() => {
                  const q = millionaireQuestions[milIndex];
                  const answered = milSelected !== null;
                  const isCorrect = milSelected === q.correctIndex;
                  const letters = isRtl ? OPTION_LETTERS_AR : OPTION_LETTERS_EN;

                  return (
                    <div className="lg:col-span-8 bg-[#0B1F3A] text-white rounded-2xl p-6 space-y-5 shadow-lg border-2 border-[#C6A253]/60">
                      {/* Lifelines & Audio Row */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
                        <div className="flex items-center gap-2">
                          <Crown className="w-4 h-4 text-[#E5C97B]" />
                          <span className="text-xs font-extrabold text-[#E5C97B] font-mono-num">
                            {isRtl
                              ? `السؤال ${milIndex + 1} · جائزة ${q.prize.toLocaleString()} نقطة`
                              : `Q${milIndex + 1} · ${q.prize.toLocaleString()} pts`}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {speechAvailable && (
                            <button
                              type="button"
                              onClick={() => readAloud(`${q.question}. ${q.options.join('. ')}`)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold text-white whitespace-nowrap"
                            >
                              <Volume2 className="w-3.5 h-3.5 text-[#E5C97B]" />
                              <span>{isRtl ? 'استماع' : 'Listen'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={milUsed5050 || answered}
                            onClick={handleMil5050}
                            className="px-2.5 py-1.5 rounded-lg bg-[#C6A253] text-[#0B1F3A] dark:text-slate-100 text-xs font-black disabled:opacity-30 hover:bg-[#D8BA75] whitespace-nowrap"
                          >
                            50:50
                          </button>
                          {game.enableHints && (
                            <button
                              type="button"
                              disabled={milUsedHint || answered}
                              onClick={handleMilHint}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/15 text-white text-xs font-bold disabled:opacity-30 hover:bg-white/25 whitespace-nowrap"
                            >
                              <Lightbulb className="w-3.5 h-3.5 text-[#E5C97B]" />
                              <span>{isRtl ? 'تلميح' : 'Hint'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={milUsedPoll || answered}
                            onClick={handleMilPoll}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/15 text-white text-xs font-bold disabled:opacity-30 hover:bg-white/25 whitespace-nowrap"
                          >
                            <BarChart3 className="w-3.5 h-3.5 text-[#E5C97B]" />
                            <span>{isRtl ? 'تصويت الصف' : 'Class Poll'}</span>
                          </button>
                        </div>
                      </div>

                      {/* Question Text */}
                      <h3 className={`font-black text-white leading-relaxed ${isYoung ? 'text-xl sm:text-2xl' : 'text-lg sm:text-xl'}`}>
                        {q.question}
                      </h3>

                      {milHintVisible && q.hint && (
                        <div className="px-4 py-2.5 rounded-xl bg-amber-500/20 border border-[#E5C97B]/50 text-xs font-bold text-[#FCE8B2]">
                          {isRtl ? `تلميح: ${q.hint}` : `Hint: ${q.hint}`}
                        </div>
                      )}

                      {milPollBars && (
                        <div className="p-3.5 rounded-xl bg-white/5 border border-white/15 grid grid-cols-4 gap-3 text-center">
                          {milPollBars.map((pct, pi) => (
                            <div key={pi} className="space-y-1">
                              <div className="h-16 bg-white/10 rounded-lg flex items-end justify-center overflow-hidden p-1">
                                <div
                                  style={{ height: `${Math.max(4, pct)}%` }}
                                  className="w-full rounded bg-[#C6A253] transition-all"
                                />
                              </div>
                              <p className="text-[11px] font-bold text-[#E5C97B] font-mono-num">
                                {letters[pi]} · {pct}%
                              </p>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* 4 Options */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {q.options.map((opt, oi) => {
                          const hidden = milEliminated.includes(oi);
                          let btnClasses =
                            'bg-white/8 border-white/25 text-white hover:bg-white/15 hover:border-[#E5C97B]';
                          if (hidden) {
                            btnClasses = 'bg-white/5 border-white/10 text-white/20 line-through cursor-not-allowed';
                          } else if (answered) {
                            if (oi === q.correctIndex) {
                              btnClasses = 'bg-emerald-600 border-emerald-300 text-white';
                            } else if (oi === milSelected) {
                              btnClasses = 'bg-rose-600 border-rose-300 text-white';
                            } else {
                              btnClasses = 'bg-white/5 border-white/10 text-white/40';
                            }
                          }
                          return (
                            <button
                              key={oi}
                              type="button"
                              disabled={answered || hidden}
                              onClick={() => handleAnswerMillionaire(oi)}
                              className={`text-start p-4 rounded-xl border-2 font-bold transition-all flex items-center gap-3 ${
                                isYoung ? 'text-base sm:text-lg min-h-[60px]' : 'text-sm sm:text-base'
                              } ${btnClasses}`}
                            >
                              <span className="w-7 h-7 rounded-lg bg-[#C6A253] text-[#0B1F3A] dark:text-slate-100 font-black text-xs flex items-center justify-center shrink-0">
                                {letters[oi]}
                              </span>
                              <span className="leading-snug">{opt}</span>
                            </button>
                          );
                        })}
                      </div>

                      {answered && (
                        <div className="pt-2 flex flex-wrap items-center justify-between gap-4 border-t border-white/10">
                          <div
                            className={`flex-1 min-w-[220px] px-4 py-3 rounded-xl text-sm font-bold ${
                              isCorrect
                                ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-100'
                                : 'bg-rose-500/20 border border-rose-400/50 text-rose-100'
                            }`}
                          >
                            {isCorrect
                              ? q.explanation || (isRtl ? 'إجابة صحيحة! صعدت درجة في سلّم المليون.' : 'Correct! Moving up the ladder!')
                              : isRtl
                              ? `الإجابة الصحيحة: ${q.options[q.correctIndex]} — ${q.explanation || ''}`
                              : `Correct answer: ${q.options[q.correctIndex]} — ${q.explanation || ''}`}
                          </div>
                          <button
                            type="button"
                            onClick={handleNextMillionaire}
                            className="px-6 py-3 rounded-xl bg-[#C6A253] text-[#0B1F3A] dark:text-slate-100 text-sm font-black hover:bg-[#D8BA75] whitespace-nowrap"
                          >
                            {milIndex + 1 >= millionaireQuestions.length
                              ? isRtl
                                ? 'عرض النتيجة النهائية 🏆'
                                : 'Final Result 🏆'
                              : isRtl
                              ? 'السؤال التالي'
                              : 'Next Question'}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Golden Prize Ladder */}
                <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2 shadow-sm">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
                      {isRtl ? 'سلّم المليون المعرفي' : 'Prize Ladder'}
                    </span>
                    <Crown className="w-4 h-4 text-[#A58032]" />
                  </div>
                  <div className="space-y-1.5">
                    {[...millionaireQuestions].reverse().map((qItem, revIdx) => {
                      const realIdx = millionaireQuestions.length - 1 - revIdx;
                      const isCurrent = realIdx === milIndex;
                      const isPassed = realIdx < milIndex;
                      const isTop = realIdx === millionaireQuestions.length - 1;
                      return (
                        <div
                          key={qItem.id}
                          className={`px-3 py-2 rounded-xl flex items-center justify-between text-xs font-bold font-mono-num transition-colors ${
                            isCurrent
                              ? 'bg-[#0B1F3A] text-[#E5C97B] shadow-xs'
                              : isPassed
                              ? 'bg-emerald-50 dark:bg-emerald-950/35 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800/70'
                              : isTop
                              ? 'bg-[#FDF6E3] text-[#A58032] border border-[#E5C97B]/60'
                              : 'bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          <span>{isRtl ? `س ${realIdx + 1}` : `Q${realIdx + 1}`}</span>
                          <span>{qItem.prize.toLocaleString()}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= STATE 3: GAME OVER / SUMMARY ================= */}
        {phase === 'GAME_OVER' && (
          <div className="max-w-2xl mx-auto w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-7 sm:p-9 text-center space-y-6 shadow-sm">
            <div className="flex items-center justify-center gap-3">
              {[1, 2, 3].map((s) => (
                <Star
                  key={s}
                  className={`w-11 h-11 transition-transform ${
                    s <= earnedStars
                      ? 'text-amber-400 fill-amber-400 scale-110'
                      : 'text-slate-200 fill-slate-100'
                  }`}
                />
              ))}
            </div>

            <div className="space-y-1.5">
              <h3 className="text-2xl font-black text-[#0B1F3A] dark:text-slate-100">
                {wonGame
                  ? isYoung
                    ? isRtl
                      ? 'رائع يا بطل! أتممت اللعبة بنجاح!'
                      : 'Superstar! You finished the game!'
                    : isRtl
                    ? 'أحسنت! تم إتمام اللعبة التعليمية بنجاح'
                    : 'Excellent! Game Completed'
                  : isRtl
                  ? 'انتهت الجولة — محاولة مميزة وتستحق الإعادة!'
                  : 'Round Complete — Great Effort!'}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {isRtl
                  ? `المستوى: ${profile.labelAr} (${profile.ageRangeAr}) · الصعوبة: ${diffMeta.labelAr}`
                  : `Level: ${profile.labelEn} (${profile.ageRangeEn}) · Difficulty: ${diffMeta.labelEn}`}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-xl bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4">
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{isRtl ? 'النقاط' : 'Score'}</p>
                <p className="text-2xl font-black font-mono-num text-[#0B1F3A] dark:text-slate-100 mt-1">{score.toLocaleString()}</p>
              </div>
              <div className="rounded-xl bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4">
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{isRtl ? 'دقة الإجابة' : 'Accuracy'}</p>
                <p className="text-2xl font-black font-mono-num text-emerald-700 dark:text-emerald-300 mt-1">{accuracyPct}%</p>
              </div>
              <div className="rounded-xl bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4">
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">{isRtl ? 'الزمن' : 'Time'}</p>
                <p className="text-2xl font-black font-mono-num text-[#A58032] mt-1">
                  {formatDuration(elapsedSeconds)}
                </p>
              </div>
            </div>

            {bestStreak >= 2 && (
              <p className="text-xs font-bold text-amber-800 dark:text-amber-200 flex items-center justify-center gap-1.5">
                <Award className="w-4 h-4 text-amber-600" />
                <span>
                  {isRtl
                    ? `أطول سلسلة إجابات صحيحة متتالية: ${bestStreak}`
                    : `Best correct streak: ${bestStreak}`}
                </span>
              </p>
            )}

            {/* Optional Student Score Submission Form (Shared Link Mode) */}
            {allowScoreSubmission && onSubmitStudentScore && (
              <div className="text-start rounded-xl bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                {scoreSubmitted ? (
                  <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      {isRtl
                        ? `تم إرسال نتيجتك بنجاح باسم «${studentName}» إلى تقرير المعلّم!`
                        : `Your score was sent to the teacher as "${studentName}"!`}
                    </span>
                  </div>
                ) : (
                  <form onSubmit={handleSubmitScore} className="space-y-2.5">
                    <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
                      {isRtl
                        ? 'أرسل نتيجتك إلى المعلّم (اكتب اسمك الكامل):'
                        : 'Send your score to your teacher (enter your full name):'}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={studentName}
                        onChange={(e) => setStudentName(e.target.value)}
                        placeholder={isRtl ? 'الاسم والشهرة...' : 'Your full name...'}
                        className="flex-1 min-w-[180px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100"
                      />
                      <button
                        type="submit"
                        disabled={submittingScore || !studentName.trim()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-extrabold hover:bg-[#132C4E] disabled:opacity-50 whitespace-nowrap"
                      >
                        <Send className="w-3.5 h-3.5 text-[#E5C97B]" />
                        <span>{submittingScore ? (isRtl ? 'جارٍ الإرسال...' : 'Sending...') : isRtl ? 'إرسال النتيجة' : 'Submit Score'}</span>
                      </button>
                    </div>
                    {submitError && <p className="text-[11px] font-bold text-rose-700 dark:text-rose-300">{submitError}</p>}
                  </form>
                )}
              </div>
            )}

            {takeaways.length > 0 && (
              <div className="text-start rounded-xl bg-[#FAF8F2] border border-[#E6D7B3] p-4 space-y-2">
                <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
                  {isRtl ? 'ما ثبّتناه في هذه اللعبة:' : 'Key Lesson Takeaways:'}
                </p>
                <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 list-disc list-inside">
                  {takeaways.map((t, i) => (
                    <li key={i}>{t}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={startGame}
                style={{ backgroundColor: game.gameType === 'mini_millionaire' ? '#0B1F3A' : profile.accentHex }}
                className="inline-flex items-center gap-2 px-7 py-3.5 rounded-2xl text-white font-black text-sm shadow-md hover:opacity-95 whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{isRtl ? 'العب مجددًا' : 'Play Again'}</span>
              </button>
              <button
                type="button"
                onClick={() => setPhase('TITLE_MENU')}
                className="px-5 py-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                {isRtl ? 'شاشة البداية' : 'Title Screen'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
