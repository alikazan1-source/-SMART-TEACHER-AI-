import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Shuffle,
  Sparkles,
  Timer,
  Trash2,
  Trophy,
  Upload,
  Volume2,
  VolumeX,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import type { AppLanguage, LessonProject } from '../types/lesson';
import {
  buildConceptMatchBoard,
  buildLessonFlashcards,
  buildPrintableFlashcardsHtml,
  buildQuickRecallOptions,
  computeFlashcardMasteryStats,
  createEmptyFlashcardProgress,
  getCategoryLabel,
  loadFlashcardProgress,
  saveFlashcardProgress,
  type ConceptMatchBoard,
  type ConceptMatchTile,
  type FlashcardCategory,
  type FlashcardConfidence,
  type FlashcardReviewProgress,
  type QuickRecallOption,
  type StudyFlashcardItem,
} from '../utils/flashcardDeckBuilder';
import {
  isSpeechSupported,
  speakText as speakViaService,
  stopSpeech as stopViaService,
} from '../services/speechService';
import {
  apiAutoEnrichFlashcards,
  apiSuggestSlidePhotos,
  type SuggestedSlidePhotoGroup,
} from '../services/apiClient';

export type FlashcardDeckFilter = 'all' | FlashcardCategory | 'needs_review';

interface FlashcardReviewStudioProps {
  project: LessonProject;
  lang: AppLanguage;
  schoolName?: string;
  readOnly?: boolean;
  initialFilter?: FlashcardDeckFilter;
  onExitStudyMode?: () => void;
  onUpdateProject?: (updated: LessonProject) => void;
  onStartQuiz?: () => void;
  onNotify?: (message: string) => void;
}

type ReviewMode = 'flip' | 'quick_recall' | 'match';
type DeckFilter = FlashcardDeckFilter;

const OPTION_LETTERS_AR = ['أ', 'ب', 'ج', 'د'];
const OPTION_LETTERS_EN = ['A', 'B', 'C', 'D'];

function printHtmlViaHiddenIframe(html: string): void {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc) {
    iframe.remove();
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();

  window.setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      window.setTimeout(() => iframe.remove(), 1500);
    }
  }, 350);
}

export const FlashcardReviewStudio: React.FC<FlashcardReviewStudioProps> = ({
  project,
  lang,
  schoolName,
  readOnly = false,
  initialFilter,
  onExitStudyMode,
  onUpdateProject,
  onStartQuiz,
  onNotify,
}) => {
  const isRtl = lang === 'ar';
  const speechSupported = isSpeechSupported();

  // Persistent per-lesson study progress & custom cards
  const [progress, setProgress] = useState<FlashcardReviewProgress>(() =>
    loadFlashcardProgress(project.id)
  );

  // Study controls
  const [reviewMode, setReviewMode] = useState<ReviewMode>('flip');
  const [deckFilter, setDeckFilter] = useState<DeckFilter>(initialFilter || 'all');
  const [reverseDirection, setReverseDirection] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [autoPlay, setAutoPlay] = useState(false);

  // Active review queue (ordered list of card IDs for the current session)
  const [queueIds, setQueueIds] = useState<string[]>([]);
  const [queueCursor, setQueueCursor] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [sessionCompleted, setSessionCompleted] = useState(false);
  const [sessionStreak, setSessionStreak] = useState(0);
  const [sessionReviewedCount, setSessionReviewedCount] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const [slowSpeech, setSlowSpeech] = useState(false);

  // Quick Recall MCQ state
  const [recallOptions, setRecallOptions] = useState<QuickRecallOption[]>([]);
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [recallScore, setRecallScore] = useState({ correct: 0, total: 0 });

  // Interactive Concept Match Mode state
  const [matchBatchIndex, setMatchBatchIndex] = useState(0);
  const [matchBoard, setMatchBoard] = useState<ConceptMatchBoard>({
    terms: [],
    definitions: [],
    pairCount: 0,
  });
  const [selectedTermId, setSelectedTermId] = useState<string | null>(null);
  const [selectedDefId, setSelectedDefId] = useState<string | null>(null);
  const [matchedCardIds, setMatchedCardIds] = useState<string[]>([]);
  const [mismatchPair, setMismatchPair] = useState<{ termId: string; defId: string } | null>(null);
  const [matchMistakes, setMatchMistakes] = useState(0);
  const [matchElapsedSec, setMatchElapsedSec] = useState(0);

  // Add custom card form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [newTerm, setNewTerm] = useState('');
  const [newDefinition, setNewDefinition] = useState('');
  const [newCategory, setNewCategory] = useState<FlashcardCategory>('lesson_plan_concept');
  const [newPageRef, setNewPageRef] = useState('');

  // Realistic AI photo enrichment & per-card photo picker state
  const [isEnrichingAllCards, setIsEnrichingAllCards] = useState(false);
  const [photoPickerCardId, setPhotoPickerCardId] = useState<string | null>(null);
  const [photoSuggestionsLoading, setPhotoSuggestionsLoading] = useState(false);
  const [photoSuggestionGroups, setPhotoSuggestionGroups] = useState<SuggestedSlidePhotoGroup[]>([]);
  const [photoPickerExcludedQueries, setPhotoPickerExcludedQueries] = useState<string[]>([]);
  const [photoPickerError, setPhotoPickerError] = useState<string | null>(null);
  const [brokenImageUrls, setBrokenImageUrls] = useState<Record<string, boolean>>({});

  const addFormInputRef = useRef<HTMLInputElement | null>(null);
  const cardUploadInputRef = useRef<HTMLInputElement | null>(null);

  // Reload progress when switching between lessons
  useEffect(() => {
    setProgress(loadFlashcardProgress(project.id));
    setDeckFilter(initialFilter || 'all');
    setSessionCompleted(false);
    setSessionStreak(0);
    setSessionReviewedCount(0);
    setIsFlipped(false);
    setShowHint(false);
    setAutoPlay(false);
    setSelectedOptionId(null);
    setRecallScore({ correct: 0, total: 0 });
    setMatchBatchIndex(0);
  }, [project.id, initialFilter]);

  // Save progress to localStorage whenever it updates
  useEffect(() => {
    saveFlashcardProgress(project.id, progress);
  }, [project.id, progress]);

  // Stop speech synthesis on unmount or card change
  const stopSpeech = useCallback(() => {
    if (!speechSupported) return;
    stopViaService();
    setSpeaking(false);
  }, [speechSupported]);

  useEffect(() => {
    return () => stopSpeech();
  }, [stopSpeech]);

  // Build combined deck from lesson sources + custom cards (excluding hidden)
  const baseLessonCards = useMemo(
    () => buildLessonFlashcards(project, lang),
    [project, lang]
  );

  const allCards = useMemo(() => {
    const hiddenSet = new Set(progress.hiddenCardIds);
    const seenIds = new Set<string>();
    const imageMap = progress.cardImagesById || {};
    const merged: StudyFlashcardItem[] = [];

    const attachSavedMedia = (card: StudyFlashcardItem): StudyFlashcardItem => {
      const saved = imageMap[card.id];
      if (!saved) return card;
      // Preserve any verbatim teacher-uploaded imageDataUrl first
      return {
        ...card,
        imageDataUrl: saved.imageDataUrl ?? card.imageDataUrl,
        imageUrl: saved.imageUrl ?? card.imageUrl,
        imageAttribution: saved.imageAttribution ?? card.imageAttribution,
        captionAr: saved.captionAr ?? card.captionAr,
      };
    };

    for (const custom of progress.customCards) {
      if (hiddenSet.has(custom.id) || seenIds.has(custom.id)) continue;
      seenIds.add(custom.id);
      merged.push(attachSavedMedia(custom));
    }
    for (const card of baseLessonCards) {
      if (hiddenSet.has(card.id) || seenIds.has(card.id)) continue;
      seenIds.add(card.id);
      merged.push(attachSavedMedia(card));
    }
    return merged;
  }, [baseLessonCards, progress.customCards, progress.hiddenCardIds, progress.cardImagesById]);

  const cardById = useMemo(
    () => new Map(allCards.map((c) => [c.id, c])),
    [allCards]
  );

  const stats = useMemo(
    () => computeFlashcardMasteryStats(allCards, progress.confidenceById),
    [allCards, progress.confidenceById]
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<FlashcardCategory, number> = {
      lesson_plan_concept: 0,
      islamic_term: 0,
      verse_hadith: 0,
      core_concept: 0,
      quiz_prep: 0,
      custom: 0,
    };
    for (const c of allCards) {
      counts[c.category] += 1;
    }
    return counts;
  }, [allCards]);

  const filteredCards = useMemo(() => {
    if (deckFilter === 'all') return allCards;
    if (deckFilter === 'needs_review') {
      return allCards.filter((c) => {
        const status = progress.confidenceById[c.id] || 'unseen';
        return status !== 'mastered';
      });
    }
    return allCards.filter((c) => c.category === deckFilter);
  }, [allCards, deckFilter, progress.confidenceById]);

  // Initialize / refresh study queue whenever filter or deck identity changes
  const filteredIdsSignature = useMemo(
    () => filteredCards.map((c) => c.id).join('|'),
    [filteredCards]
  );

  useEffect(() => {
    const nextIds = filteredCards.map((c) => c.id);
    setQueueIds(nextIds);
    setQueueCursor(0);
    setIsFlipped(false);
    setShowHint(false);
    setSessionCompleted(false);
    setSelectedOptionId(null);
    stopSpeech();
  }, [filteredIdsSignature, project.id, reviewMode]); // eslint-disable-line react-hooks/exhaustive-deps

  const currentCardId = queueIds[queueCursor] || null;
  const currentCard = currentCardId ? cardById.get(currentCardId) || null : null;

  // Rebuild 4-choice options whenever the active card or direction changes in quick_recall mode
  useEffect(() => {
    if (reviewMode !== 'quick_recall' || !currentCard) {
      setRecallOptions([]);
      return;
    }
    setRecallOptions(buildQuickRecallOptions(currentCard, allCards, reverseDirection));
    setSelectedOptionId(null);
  }, [reviewMode, currentCard?.id, queueCursor, reverseDirection, allCards.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // Concept Match board batch initialization
  const MATCH_BATCH_SIZE = 6;
  const totalMatchBatches = Math.max(1, Math.ceil(filteredCards.length / MATCH_BATCH_SIZE));

  const initMatchBoard = useCallback(
    (batchIdx: number) => {
      const safeIdx = batchIdx % Math.max(1, Math.ceil(filteredCards.length / MATCH_BATCH_SIZE));
      const slice = filteredCards.slice(
        safeIdx * MATCH_BATCH_SIZE,
        safeIdx * MATCH_BATCH_SIZE + MATCH_BATCH_SIZE
      );
      const source = slice.length >= 2 ? slice : filteredCards.slice(0, MATCH_BATCH_SIZE);
      setMatchBoard(buildConceptMatchBoard(source, MATCH_BATCH_SIZE));
      setSelectedTermId(null);
      setSelectedDefId(null);
      setMatchedCardIds([]);
      setMismatchPair(null);
      setMatchMistakes(0);
      setMatchElapsedSec(0);
    },
    [filteredCards]
  );

  useEffect(() => {
    if (reviewMode === 'match') {
      setAutoPlay(false);
      initMatchBoard(matchBatchIndex);
    }
  }, [reviewMode, matchBatchIndex, filteredIdsSignature, initMatchBoard]);

  // Live timer while Concept Match round is active
  const matchRoundDone =
    reviewMode === 'match' &&
    matchBoard.pairCount > 0 &&
    matchedCardIds.length >= matchBoard.pairCount;

  useEffect(() => {
    if (reviewMode !== 'match' || matchBoard.pairCount < 2 || matchRoundDone) return;
    const id = window.setInterval(() => {
      setMatchElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [reviewMode, matchBoard.pairCount, matchRoundDone]);

  // Hands-free Auto-Play timer for Flip Cards study mode
  useEffect(() => {
    if (!autoPlay || reviewMode !== 'flip' || sessionCompleted || !currentCard) return;
    const delayMs = isFlipped ? 4800 : 4200;
    const timer = window.setTimeout(() => {
      if (!isFlipped) {
        setIsFlipped(true);
      } else {
        setIsFlipped(false);
        setShowHint(false);
        setQueueCursor((prev) => (prev + 1 >= queueIds.length ? 0 : prev + 1));
      }
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [autoPlay, reviewMode, sessionCompleted, currentCard, isFlipped, queueIds.length]);

  const handleSelectMatchTile = (tile: ConceptMatchTile) => {
    if (matchedCardIds.includes(tile.cardId) || mismatchPair) return;

    const nextTermId = tile.side === 'term' ? tile.cardId : selectedTermId;
    const nextDefId = tile.side === 'definition' ? tile.cardId : selectedDefId;

    if (tile.side === 'term') {
      setSelectedTermId((prev) => (prev === tile.cardId ? null : tile.cardId));
    } else {
      setSelectedDefId((prev) => (prev === tile.cardId ? null : tile.cardId));
    }

    if (nextTermId && nextDefId && (tile.side === 'term' ? selectedDefId : selectedTermId)) {
      if (nextTermId === nextDefId) {
        // Matched!
        const nextMatched = [...matchedCardIds, nextTermId];
        setMatchedCardIds(nextMatched);
        setSelectedTermId(null);
        setSelectedDefId(null);
        setSessionReviewedCount((c) => c + 1);
        setSessionStreak((s) => s + 1);
        setProgress((prev) => ({
          ...prev,
          confidenceById: { ...prev.confidenceById, [nextTermId]: 'mastered' },
          reviewCountById: {
            ...prev.reviewCountById,
            [nextTermId]: (prev.reviewCountById[nextTermId] || 0) + 1,
          },
          sessionsCompleted:
            nextMatched.length >= matchBoard.pairCount
              ? prev.sessionsCompleted + 1
              : prev.sessionsCompleted,
          lastStudiedAt: Date.now(),
        }));
      } else {
        // Mismatch — brief visual cue + mark concept for reinforcement
        setMismatchPair({ termId: nextTermId, defId: nextDefId });
        setMatchMistakes((m) => m + 1);
        setSessionStreak(0);
        setProgress((prev) => ({
          ...prev,
          confidenceById: { ...prev.confidenceById, [nextTermId]: 'hard' },
          lastStudiedAt: Date.now(),
        }));
        window.setTimeout(() => {
          setMismatchPair(null);
          setSelectedTermId(null);
          setSelectedDefId(null);
        }, 650);
      }
    }
  };

  const handleSpeakText = useCallback(
    (text: string) => {
      if (!speechSupported || !text.trim()) return;
      if (speaking) {
        stopSpeech();
        return;
      }
      setSpeaking(true);
      const started = speakViaService(text, isRtl ? 'ar' : 'en', {
        slowForYoung: slowSpeech,
        onEnd: () => setSpeaking(false),
        onError: () => setSpeaking(false),
        onStalled: () => setSpeaking(false),
      });
      if (!started) {
        setSpeaking(false);
      }
    },
    [speechSupported, speaking, stopSpeech, isRtl, slowSpeech]
  );

  const handleStepCard = useCallback(
    (delta: -1 | 1) => {
      if (queueIds.length === 0) return;
      stopSpeech();
      setIsFlipped(false);
      setShowHint(false);
      setSelectedOptionId(null);
      setSessionCompleted(false);
      setQueueCursor((prev) => {
        const next = prev + delta;
        if (next < 0) return queueIds.length - 1;
        if (next >= queueIds.length) return 0;
        return next;
      });
    },
    [queueIds.length, stopSpeech]
  );

  const handleRateCard = useCallback(
    (rating: 'hard' | 'good' | 'mastered') => {
      if (!currentCard) return;
      stopSpeech();

      setProgress((prev) => ({
        ...prev,
        confidenceById: {
          ...prev.confidenceById,
          [currentCard.id]: rating,
        },
        reviewCountById: {
          ...prev.reviewCountById,
          [currentCard.id]: (prev.reviewCountById[currentCard.id] || 0) + 1,
        },
        lastStudiedAt: Date.now(),
      }));

      setSessionReviewedCount((c) => c + 1);
      if (rating === 'mastered') {
        setSessionStreak((s) => s + 1);
      } else if (rating === 'hard') {
        setSessionStreak(0);
      }

      setIsFlipped(false);
      setShowHint(false);

      // Spaced-repetition in-session re-queue:
      // If marked 'hard', re-insert this card 2 slots ahead in the active queue so the student drills it again!
      setQueueIds((prevQueue) => {
        let updatedQueue = prevQueue;
        if (rating === 'hard') {
          const alreadyScheduledAhead = prevQueue
            .slice(queueCursor + 1)
            .includes(currentCard.id);
          if (!alreadyScheduledAhead) {
            const insertPos = Math.min(prevQueue.length, queueCursor + 3);
            updatedQueue = [
              ...prevQueue.slice(0, insertPos),
              currentCard.id,
              ...prevQueue.slice(insertPos),
            ];
          }
        }

        const nextCursor = queueCursor + 1;
        if (nextCursor >= updatedQueue.length) {
          setSessionCompleted(true);
          setProgress((p) => ({
            ...p,
            sessionsCompleted: p.sessionsCompleted + 1,
            lastStudiedAt: Date.now(),
          }));
        } else {
          setQueueCursor(nextCursor);
        }
        return updatedQueue;
      });
    },
    [currentCard, queueCursor, stopSpeech]
  );

  const handleSelectRecallOption = (option: QuickRecallOption) => {
    if (!currentCard || selectedOptionId !== null) return;
    setSelectedOptionId(option.id);

    const rating: FlashcardConfidence = option.isCorrect ? 'mastered' : 'hard';
    setRecallScore((prev) => ({
      correct: prev.correct + (option.isCorrect ? 1 : 0),
      total: prev.total + 1,
    }));
    setSessionReviewedCount((c) => c + 1);
    setSessionStreak((s) => (option.isCorrect ? s + 1 : 0));

    setProgress((prev) => ({
      ...prev,
      confidenceById: {
        ...prev.confidenceById,
        [currentCard.id]: rating,
      },
      reviewCountById: {
        ...prev.reviewCountById,
        [currentCard.id]: (prev.reviewCountById[currentCard.id] || 0) + 1,
      },
      lastStudiedAt: Date.now(),
    }));
  };

  const handleAdvanceRecall = () => {
    stopSpeech();
    setSelectedOptionId(null);
    if (queueCursor + 1 >= queueIds.length) {
      setSessionCompleted(true);
      setProgress((p) => ({
        ...p,
        sessionsCompleted: p.sessionsCompleted + 1,
        lastStudiedAt: Date.now(),
      }));
    } else {
      setQueueCursor((prev) => prev + 1);
    }
  };

  const handleShuffleDeck = () => {
    stopSpeech();
    setQueueIds((prev) => {
      const next = [...(prev.length > 0 ? prev : filteredCards.map((c) => c.id))];
      for (let i = next.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [next[i], next[j]] = [next[j], next[i]];
      }
      return next;
    });
    setQueueCursor(0);
    setIsFlipped(false);
    setShowHint(false);
    setSelectedOptionId(null);
    setSessionCompleted(false);
    onNotify?.(isRtl ? 'تم خلط بطاقات المراجعة بترتيب عشوائي.' : 'Flashcards shuffled.');
  };

  const handleDrillWeakCardsOnly = () => {
    const weakIds = allCards
      .filter((c) => (progress.confidenceById[c.id] || 'unseen') !== 'mastered')
      .map((c) => c.id);
    if (weakIds.length === 0) return;
    setDeckFilter('needs_review');
    setQueueIds(weakIds);
    setQueueCursor(0);
    setIsFlipped(false);
    setShowHint(false);
    setSelectedOptionId(null);
    setSessionCompleted(false);
  };

  const handleRestartFullRound = () => {
    const fresh = filteredCards.map((c) => c.id);
    for (let i = fresh.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [fresh[i], fresh[j]] = [fresh[j], fresh[i]];
    }
    setQueueIds(fresh);
    setQueueCursor(0);
    setIsFlipped(false);
    setShowHint(false);
    setSelectedOptionId(null);
    setSessionCompleted(false);
    setRecallScore({ correct: 0, total: 0 });
  };

  const handleResetProgress = () => {
    stopSpeech();
    setProgress((prev) => ({
      ...createEmptyFlashcardProgress(),
      customCards: prev.customCards,
    }));
    setDeckFilter('all');
    setQueueCursor(0);
    setIsFlipped(false);
    setShowHint(false);
    setSelectedOptionId(null);
    setSessionCompleted(false);
    setSessionStreak(0);
    setSessionReviewedCount(0);
    setRecallScore({ correct: 0, total: 0 });
    onNotify?.(
      isRtl
        ? 'تم تصفير سجل الإتقان لبدء مراجعة جديدة من الصفر.'
        : 'Mastery progress reset for a fresh review round.'
    );
  };

  const handleAddCustomCard = (e: React.FormEvent) => {
    e.preventDefault();
    const term = newTerm.trim();
    const definition = newDefinition.trim();
    if (!term || !definition) return;

    const newCard: StudyFlashcardItem = {
      id: `custom_fc_${Date.now()}`,
      category: newCategory,
      term,
      definition,
      pageRef: newPageRef.trim() || undefined,
      hint: isRtl ? 'بطاقة مضافة للدرس' : 'Custom lesson flashcard',
      isCustom: true,
    };

    setProgress((prev) => ({
      ...prev,
      customCards: [newCard, ...prev.customCards],
    }));

    // Also persist onto the lesson's interactiveLesson.flashcards if interactiveLesson exists
    if (onUpdateProject && project.interactiveLesson) {
      const existingList = project.interactiveLesson.flashcards || [];
      onUpdateProject({
        ...project,
        interactiveLesson: {
          ...project.interactiveLesson,
          flashcards: [
            {
              id: newCard.id,
              front: term,
              back: definition,
              pageRef: newCard.pageRef,
            },
            ...existingList,
          ],
        },
      });
    }

    setNewTerm('');
    setNewDefinition('');
    setNewPageRef('');
    setShowAddForm(false);
    setDeckFilter('all');
    setSessionCompleted(false);
    onNotify?.(isRtl ? 'تمت إضافة بطاقة المصطلح إلى مجموعة المراجعة.' : 'Flashcard added to deck.');
  };

  const handleDeleteOrHideCard = (card: StudyFlashcardItem) => {
    if (card.isCustom) {
      setProgress((prev) => ({
        ...prev,
        customCards: prev.customCards.filter((c) => c.id !== card.id),
      }));
    } else {
      setProgress((prev) => ({
        ...prev,
        hiddenCardIds: prev.hiddenCardIds.includes(card.id)
          ? prev.hiddenCardIds
          : [...prev.hiddenCardIds, card.id],
      }));
    }
    setIsFlipped(false);
  };

  const handlePrintSheet = () => {
    const cardsToPrint = filteredCards.length > 0 ? filteredCards : allCards;
    if (cardsToPrint.length === 0) return;
    const html = buildPrintableFlashcardsHtml(project, cardsToPrint, lang, schoolName);
    printHtmlViaHiddenIframe(html);
  };

  // Keyboard shortcuts for rapid review (disabled while typing inside inputs/textareas)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'Escape' && focusMode) {
        setFocusMode(false);
        return;
      }
      if (sessionCompleted || !currentCard) return;

      if (reviewMode === 'flip') {
        if (e.code === 'Space' || e.key === 'Enter') {
          e.preventDefault();
          setAutoPlay(false);
          setIsFlipped((prev) => !prev);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          setAutoPlay(false);
          handleStepCard(isRtl ? -1 : 1);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          setAutoPlay(false);
          handleStepCard(isRtl ? 1 : -1);
        } else if (e.key === '1') {
          e.preventDefault();
          setAutoPlay(false);
          handleRateCard('hard');
        } else if (e.key === '2') {
          e.preventDefault();
          setAutoPlay(false);
          handleRateCard('good');
        } else if (e.key === '3') {
          e.preventDefault();
          setAutoPlay(false);
          handleRateCard('mastered');
        }
      } else if (reviewMode === 'quick_recall') {
        if (selectedOptionId === null && ['1', '2', '3', '4'].includes(e.key)) {
          const opt = recallOptions[Number(e.key) - 1];
          if (opt) {
            e.preventDefault();
            handleSelectRecallOption(opt);
          }
        } else if (selectedOptionId !== null && (e.key === 'Enter' || e.code === 'Space')) {
          e.preventDefault();
          handleAdvanceRecall();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    focusMode,
    sessionCompleted,
    currentCard,
    reviewMode,
    isRtl,
    handleStepCard,
    handleRateCard,
    selectedOptionId,
    recallOptions,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  const frontContent = currentCard
    ? reverseDirection
      ? currentCard.definition
      : currentCard.term
    : '';
  const backContent = currentCard
    ? reverseDirection
      ? currentCard.term
      : currentCard.definition
    : '';

  const applyCardPhotoUpdate = useCallback(
    (
      cardId: string,
      media: {
        imageUrl?: string;
        imageAttribution?: string;
        imageDataUrl?: string;
        captionAr?: string;
      } | null
    ) => {
      setProgress((prev) => {
        const nextImages = { ...(prev.cardImagesById || {}) };
        if (!media) {
          delete nextImages[cardId];
        } else {
          nextImages[cardId] = media;
        }
        return {
          ...prev,
          cardImagesById: nextImages,
        };
      });

      if (onUpdateProject && project.interactiveLesson?.flashcards?.length) {
        const hasMatch = project.interactiveLesson.flashcards.some((fc) => fc.id === cardId);
        if (hasMatch) {
          const nextFlashcards = project.interactiveLesson.flashcards.map((fc) =>
            fc.id === cardId
              ? {
                  ...fc,
                  imageUrl: media ? media.imageUrl : undefined,
                  imageAttribution: media ? media.imageAttribution : undefined,
                  imageDataUrl: media ? media.imageDataUrl : undefined,
                }
              : fc
          );
          onUpdateProject({
            ...project,
            interactiveLesson: {
              ...project.interactiveLesson,
              flashcards: nextFlashcards,
            },
          });
        }
      }
    },
    [onUpdateProject, project]
  );

  const handleEnrichAllCardsWithAiPhotos = useCallback(async () => {
    if (isEnrichingAllCards || allCards.length === 0) return;
    setIsEnrichingAllCards(true);
    try {
      // Never overwrite any card where the teacher uploaded their own imageDataUrl
      const skipCardIds = allCards.filter((c) => Boolean(c.imageDataUrl)).map((c) => c.id);
      const res = await apiAutoEnrichFlashcards({
        lessonTitle: project.title,
        subject: project.subject,
        skipCardIds,
        cards: allCards.slice(0, 20).map((c) => ({
          id: c.id,
          term: c.term,
          definition: c.definition,
          category: c.category,
        })),
      });

      if (res.results.length > 0) {
        setProgress((prev) => {
          const nextImages = { ...(prev.cardImagesById || {}) };
          for (const item of res.results) {
            // Double guard: never overwrite teacher-uploaded imageDataUrl
            if (nextImages[item.cardId]?.imageDataUrl) continue;
            nextImages[item.cardId] = {
              imageUrl: item.imageUrl,
              imageAttribution: item.imageAttribution,
              captionAr: item.captionAr,
            };
          }
          return {
            ...prev,
            cardImagesById: nextImages,
          };
        });

        if (onUpdateProject && project.interactiveLesson?.flashcards?.length) {
          const byId = new Map(res.results.map((r) => [r.cardId, r]));
          const nextFlashcards = project.interactiveLesson.flashcards.map((fc) => {
            if (fc.imageDataUrl) return fc;
            const match = byId.get(fc.id);
            if (!match) return fc;
            return {
              ...fc,
              imageUrl: match.imageUrl,
              imageAttribution: match.imageAttribution,
            };
          });
          onUpdateProject({
            ...project,
            interactiveLesson: {
              ...project.interactiveLesson,
              flashcards: nextFlashcards,
            },
          });
        }

        onNotify?.(
          isRtl
            ? `تم توليد ومطابقة ${res.matchedCount} صورة واقعية مناسبة للبطاقات التعليمية.`
            : `Matched ${res.matchedCount} realistic photos for your flashcards.`
        );
      } else {
        onNotify?.(
          isRtl
            ? 'لم يتم العثور على صور واقعية إضافية حاليًا. يمكنك اختيار صورة لكل بطاقة أو رفع صورتك الخاصة.'
            : 'No additional photos matched right now. You can pick per card or upload your own.'
        );
      }
    } catch (err) {
      onNotify?.(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذر توليد الصور الواقعية للبطاقات حاليًا.'
          : 'Could not enrich flashcards with realistic photos.'
      );
    } finally {
      setIsEnrichingAllCards(false);
    }
  }, [isEnrichingAllCards, allCards, project, onUpdateProject, onNotify, isRtl]);

  const handleOpenCardPhotoSuggestions = useCallback(
    async (card: StudyFlashcardItem, excludeQueries: string[] = []) => {
      setPhotoPickerCardId(card.id);
      setPhotoSuggestionsLoading(true);
      setPhotoPickerError(null);
      if (excludeQueries.length === 0) {
        setPhotoSuggestionGroups([]);
        setPhotoPickerExcludedQueries([]);
      }
      try {
        const res = await apiSuggestSlidePhotos({
          slideTitle: card.term,
          bullets: [card.definition],
          lessonTitle: project.title,
          subject: project.subject,
          grade: project.grade,
          excludeQueries,
          language: lang,
        });
        setPhotoSuggestionGroups(res.groups || []);
        const usedQueries = (res.groups || []).map((g) => g.englishQuery).filter(Boolean);
        setPhotoPickerExcludedQueries((prev) =>
          Array.from(new Set([...prev, ...excludeQueries, ...usedQueries])).slice(0, 12)
        );
      } catch (err) {
        setPhotoPickerError(
          err instanceof Error
            ? err.message
            : isRtl
            ? 'تعذر اقتراح صور واقعية لهذه البطاقة حاليًا.'
            : 'Failed to suggest realistic photos for this card.'
        );
      } finally {
        setPhotoSuggestionsLoading(false);
      }
    },
    [project.title, project.subject, project.grade, lang, isRtl]
  );

  const handleUploadCardPhotoVerbatim = useCallback(
    (cardId: string, file: File | null) => {
      if (!file) return;
      if (!file.type.startsWith('image/')) {
        onNotify?.(isRtl ? 'يرجى اختيار ملف صورة صالح (JPG / PNG / WebP).' : 'Please select a valid image file.');
        return;
      }
      // Keep teacher's uploaded picture verbatim — exact Data URL without modifying, cropping, or re-encoding
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : '';
        if (!dataUrl) return;
        applyCardPhotoUpdate(cardId, {
          imageDataUrl: dataUrl,
          imageUrl: undefined,
          imageAttribution: isRtl ? 'صورة مرفوعة من المعلم (الأصلية)' : 'Teacher uploaded image (original)',
        });
        onNotify?.(
          isRtl
            ? 'تم حفظ صورتك الأصلية على البطاقة كما رفعتها تمامًا دون أي تعديل.'
            : 'Your original uploaded photo was saved verbatim on this card.'
        );
      };
      reader.readAsDataURL(file);
    },
    [applyCardPhotoUpdate, onNotify, isRtl]
  );

  const currentConfidence: FlashcardConfidence = currentCard
    ? progress.confidenceById[currentCard.id] || 'unseen'
    : 'unseen';

  const confidenceMeta = (status: FlashcardConfidence) => {
    switch (status) {
      case 'mastered':
        return {
          label: isRtl ? 'متقنة' : 'Mastered',
          textClass: 'text-emerald-700 dark:text-emerald-400',
          icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />,
        };
      case 'hard':
        return {
          label: isRtl ? 'صعبة' : 'Hard',
          textClass: 'text-rose-700 dark:text-rose-400',
          icon: <AlertCircle className="w-3.5 h-3.5 shrink-0" />,
        };
      case 'good':
        return {
          label: isRtl ? 'للمراجعة' : 'Review',
          textClass: 'text-amber-700 dark:text-amber-400',
          icon: <RotateCw className="w-3.5 h-3.5 shrink-0" />,
        };
      default:
        return {
          label: isRtl ? 'جديدة' : 'New',
          textClass: 'text-slate-500 dark:text-slate-400',
          icon: <BookOpen className="w-3.5 h-3.5 shrink-0" />,
        };
    }
  };

  return (
    <div
      className={
        focusMode
          ? 'fixed inset-0 z-50 bg-[#F7F9FC] dark:bg-slate-950 overflow-y-auto p-4 sm:p-6 lg:p-8 space-y-5'
          : 'space-y-5'
      }
    >
      {/* Top Studio Header & Mode Switcher */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              {onExitStudyMode && (
                <button
                  type="button"
                  onClick={onExitStudyMode}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[#14532D] transition-colors whitespace-nowrap shrink-0"
                >
                  {isRtl ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
                  <span>{isRtl ? 'العودة إلى خطة الدرس' : 'Back to Lesson Plan'}</span>
                </button>
              )}
              <h2 className="text-lg sm:text-xl font-extrabold text-[#0B1F3A] dark:text-white leading-snug text-balance">
                {isRtl
                  ? 'وضع الدراسة التفاعلي ببطاقات المفاهيم'
                  : 'Interactive Flashcard Study Mode'}
              </h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
              <span>
                {isRtl
                  ? `${allCards.length} بطاقة جاهزة للدراسة`
                  : `${allCards.length} study cards`}
              </span>
              {categoryCounts.lesson_plan_concept > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-[#14532D] dark:text-emerald-400">
                    {isRtl
                      ? `${categoryCounts.lesson_plan_concept} من خطة الدرس`
                      : `${categoryCounts.lesson_plan_concept} from lesson plan`}
                  </span>
                </>
              )}
              {categoryCounts.islamic_term > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {isRtl
                      ? `${categoryCounts.islamic_term} مصطلح ومفهوم`
                      : `${categoryCounts.islamic_term} terms`}
                  </span>
                </>
              )}
              {categoryCounts.verse_hadith > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {isRtl
                      ? `${categoryCounts.verse_hadith} شواهد وآيات`
                      : `${categoryCounts.verse_hadith} verses & citations`}
                  </span>
                </>
              )}
              {sessionStreak >= 2 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-bold text-emerald-700 dark:text-emerald-400">
                    {isRtl
                      ? `سلسلة إتقان: ${sessionStreak}`
                      : `Mastery streak: ${sessionStreak}`}
                  </span>
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Mode Segmented Control (Flip · Quick Recall · Concept Match) */}
            <div className="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setReviewMode('flip')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  reviewMode === 'flip'
                    ? 'bg-[#14532D] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>{isRtl ? 'بطاقات القلب' : 'Flip Cards'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAutoPlay(false);
                  setReviewMode('quick_recall');
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  reviewMode === 'quick_recall'
                    ? 'bg-[#14532D] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
                }`}
              >
                <Zap className="w-3.5 h-3.5" />
                <span>{isRtl ? 'اختبار سريع' : 'Quick Recall'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAutoPlay(false);
                  setReviewMode('match');
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  reviewMode === 'match'
                    ? 'bg-[#14532D] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
                }`}
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>{isRtl ? 'مطابقة المفاهيم' : 'Concept Match'}</span>
              </button>
            </div>

            {reviewMode === 'flip' && (
              <button
                type="button"
                onClick={() => setAutoPlay((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  autoPlay
                    ? 'border-[#14532D] bg-[#EDF7F0] dark:bg-emerald-950/50 text-[#14532D] dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-[#14532D]'
                }`}
                title={
                  isRtl
                    ? 'تقليب وتنقل تلقائي بين البطاقات للعرض الصفي أو المراجعة السريعة'
                    : 'Hands-free auto-flip and advance through flashcards'
                }
              >
                {autoPlay ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{autoPlay ? (isRtl ? 'إيقاف العرض' : 'Pause') : isRtl ? 'عرض تلقائي' : 'Auto-Play'}</span>
              </button>
            )}

            {reviewMode !== 'match' && (
              <button
                type="button"
                onClick={() => {
                  setReverseDirection((v) => !v);
                  setIsFlipped(false);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  reverseDirection
                    ? 'border-[#C6A253] bg-[#FFFDF8] dark:bg-amber-950/30 text-[#0B1F3A] dark:text-amber-200'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-[#C6A253]'
                }`}
                title={
                  isRtl
                    ? 'التبديل بين عرض المصطلح أولًا أو عرض التعريف أولًا لاختبار الاسترجاع العكسي'
                    : 'Switch between Term-First and Definition-First recall'
                }
              >
                <ArrowLeftRight className="w-3.5 h-3.5 text-[#A58032] dark:text-[#D8BA75]" />
                <span>
                  {reverseDirection
                    ? isRtl
                      ? 'التعريف ← المصطلح'
                      : 'Def → Term'
                    : isRtl
                    ? 'المصطلح ← التعريف'
                    : 'Term → Def'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setFocusMode((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[#14532D] dark:hover:border-emerald-500 transition-colors whitespace-nowrap shrink-0"
            >
              {focusMode ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
              <span>
                {focusMode
                  ? isRtl
                    ? 'إنهاء التركيز'
                    : 'Exit Focus'
                  : isRtl
                  ? 'وضع التركيز'
                  : 'Focus Mode'}
              </span>
            </button>
          </div>
        </div>

        {/* Mastery Progress Bar + Explicit Semantic Counts */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
              <span className="inline-flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>
                  {isRtl ? `متقنة: ${stats.mastered}` : `Mastered: ${stats.mastered}`}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-400">
                <RotateCw className="w-3.5 h-3.5" />
                <span>
                  {isRtl ? `للمراجعة: ${stats.good}` : `Review: ${stats.good}`}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-rose-700 dark:text-rose-400">
                <AlertCircle className="w-3.5 h-3.5" />
                <span>
                  {isRtl ? `صعبة: ${stats.hard}` : `Hard: ${stats.hard}`}
                </span>
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                {isRtl ? `لم تُراجع: ${stats.unseen}` : `Unseen: ${stats.unseen}`}
              </span>
            </div>

            <div className="flex items-center gap-3">
              <span className="font-extrabold tabular-nums text-[#14532D] dark:text-emerald-400">
                {isRtl
                  ? `جاهزية الاختبار: ${stats.masteryPct}%`
                  : `Quiz Readiness: ${stats.masteryPct}%`}
              </span>
              {onStartQuiz && (
                <button
                  type="button"
                  onClick={onStartQuiz}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#C6A253] text-[#0B1F3A] text-xs font-extrabold hover:bg-[#D8BA75] transition-colors whitespace-nowrap"
                >
                  <Trophy className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'انتقل للاختبار' : 'Take Quiz'}</span>
                </button>
              )}
            </div>
          </div>

          <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-[#14532D] dark:bg-emerald-500 transition-all duration-300"
              style={{ width: `${stats.masteryPct}%` }}
            />
          </div>
        </div>

        {/* Category Filters & Deck Utility Buttons */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: isRtl ? `الكل (${allCards.length})` : `All (${allCards.length})` },
                {
                  id: 'lesson_plan_concept',
                  label: `${getCategoryLabel('lesson_plan_concept', lang)} (${categoryCounts.lesson_plan_concept})`,
                  hide: categoryCounts.lesson_plan_concept === 0,
                },
                {
                  id: 'islamic_term',
                  label: `${getCategoryLabel('islamic_term', lang)} (${categoryCounts.islamic_term})`,
                  hide: categoryCounts.islamic_term === 0,
                },
                {
                  id: 'verse_hadith',
                  label: `${getCategoryLabel('verse_hadith', lang)} (${categoryCounts.verse_hadith})`,
                  hide: categoryCounts.verse_hadith === 0,
                },
                {
                  id: 'core_concept',
                  label: `${getCategoryLabel('core_concept', lang)} (${categoryCounts.core_concept})`,
                  hide: categoryCounts.core_concept === 0,
                },
                {
                  id: 'quiz_prep',
                  label: `${getCategoryLabel('quiz_prep', lang)} (${categoryCounts.quiz_prep})`,
                  hide: categoryCounts.quiz_prep === 0,
                },
                {
                  id: 'needs_review',
                  label: isRtl
                    ? `تحتاج مراجعة (${stats.needsReviewCount})`
                    : `Needs Review (${stats.needsReviewCount})`,
                },
              ] as Array<{ id: DeckFilter; label: string; hide?: boolean }>
            )
              .filter((f) => !f.hide)
              .map((filterItem) => (
                <button
                  key={filterItem.id}
                  type="button"
                  onClick={() => setDeckFilter(filterItem.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold tabular-nums transition-colors whitespace-nowrap ${
                    deckFilter === filterItem.id
                      ? 'bg-[#0B1F3A] dark:bg-emerald-700 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {filterItem.label}
                </button>
              ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {speechSupported && (
              <button
                type="button"
                onClick={() => setSlowSpeech((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors whitespace-nowrap ${
                  slowSpeech
                    ? 'border-[#14532D] bg-[#EDF7F0] dark:bg-emerald-950/50 text-[#14532D] dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-[#C6A253]'
                }`}
                title={
                  isRtl
                    ? 'قراءة صوتية عربية متأنية وواضحة للطلاب الأصغر سنًا'
                    : 'Slower clear Arabic voice playback for younger learners'
                }
              >
                <Volume2 className="w-3.5 h-3.5 text-[#A58032] dark:text-[#D8BA75]" />
                <span>
                  {slowSpeech
                    ? isRtl
                      ? 'صوت بطيء (مفعّل)'
                      : 'Slow Voice (On)'
                    : isRtl
                    ? 'صوت بطيء'
                    : 'Slow Voice'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={handleShuffleDeck}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-200 hover:border-[#C6A253] whitespace-nowrap"
            >
              <Shuffle className="w-3.5 h-3.5 text-[#A58032] dark:text-[#D8BA75]" />
              <span>{isRtl ? 'خلط' : 'Shuffle'}</span>
            </button>
            {!readOnly && allCards.length > 0 && (
              <button
                type="button"
                disabled={isEnrichingAllCards}
                onClick={handleEnrichAllCardsWithAiPhotos}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#C6A253] bg-[#FFFDF7] dark:bg-amber-950/30 text-xs font-bold text-[#0B1F3A] dark:text-amber-200 hover:bg-[#F8F1DF] dark:hover:bg-amber-900/40 disabled:opacity-60 whitespace-nowrap"
                title={
                  isRtl
                    ? 'مطابقة صور واقعية مناسبة للمنهج الشيعي الإثني عشري لكل بطاقة دون المساس بصورك المرفوعة'
                    : 'Match realistic Twelver Shia educational photos for cards without changing uploaded photos'
                }
              >
                {isEnrichingAllCards ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#A58032]" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 text-[#A58032] dark:text-[#E5C97B]" />
                )}
                <span>
                  {isEnrichingAllCards
                    ? isRtl
                      ? 'جاري اقتراح الصور...'
                      : 'Matching Photos...'
                    : isRtl
                    ? 'صور واقعية للبطاقات (AI)'
                    : 'AI Realistic Card Photos'}
                </span>
              </button>
            )}
            {!readOnly && (
              <button
                type="button"
                onClick={() => {
                  setShowAddForm((prev) => !prev);
                  window.setTimeout(() => addFormInputRef.current?.focus(), 60);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-[#EDF7F0] dark:bg-emerald-950/40 text-xs font-bold text-[#14532D] dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isRtl ? 'إضافة مصطلح' : 'Add Card'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handlePrintSheet}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-200 hover:border-[#0B1F3A] dark:hover:border-slate-500 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
              <span>{isRtl ? 'طباعة A4' : 'Print A4'}</span>
            </button>
            <button
              type="button"
              onClick={handleResetProgress}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              title={isRtl ? 'تصفير سجل الإتقان' : 'Reset mastery progress'}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{isRtl ? 'تصفير' : 'Reset'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Collapsible Add Custom Islamic Term Form */}
      {showAddForm && (
        <form
          onSubmit={handleAddCustomCard}
          className="bg-white dark:bg-slate-900 border border-[#C6A253]/70 rounded-2xl p-5 space-y-3"
        >
          <p className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
            {isRtl
              ? 'إضافة بطاقة مصطلح أو شاهد شرعي جديدة'
              : 'Add Custom Islamic Term or Concept Card'}
          </p>
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-3">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                {isRtl ? 'التصنيف' : 'Category'}
              </label>
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as FlashcardCategory)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-[#0B1F3A] dark:text-slate-100"
              >
                <option value="lesson_plan_concept">{getCategoryLabel('lesson_plan_concept', lang)}</option>
                <option value="islamic_term">{getCategoryLabel('islamic_term', lang)}</option>
                <option value="verse_hadith">{getCategoryLabel('verse_hadith', lang)}</option>
                <option value="core_concept">{getCategoryLabel('core_concept', lang)}</option>
                <option value="quiz_prep">{getCategoryLabel('quiz_prep', lang)}</option>
                <option value="custom">{getCategoryLabel('custom', lang)}</option>
              </select>
            </div>
            <div className="md:col-span-4">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                {isRtl ? 'المصطلح / السؤال / الشاهد *' : 'Term / Prompt *'}
              </label>
              <input
                ref={addFormInputRef}
                type="text"
                required
                value={newTerm}
                onChange={(e) => setNewTerm(e.target.value)}
                placeholder={
                  isRtl ? 'مثال: الإخلاص في العبادة' : 'e.g. Ikhlas (Sincerity)'
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-[#0B1F3A] dark:text-slate-100"
              />
            </div>
            <div className="md:col-span-5">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                {isRtl ? 'التعريف / الإجابة النموذجية *' : 'Definition / Verified Answer *'}
              </label>
              <input
                type="text"
                required
                value={newDefinition}
                onChange={(e) => setNewDefinition(e.target.value)}
                placeholder={
                  isRtl
                    ? 'قصد وجه الله تعالى وحده في جميع الأعمال الظاهرة والباطنة.'
                    : 'Clear explanation for students...'
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-[#0B1F3A] dark:text-slate-100"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <input
              type="text"
              value={newPageRef}
              onChange={(e) => setNewPageRef(e.target.value)}
              placeholder={
                isRtl ? 'مرجع الصفحة أو السورة (اختياري)' : 'Page or Surah ref (optional)'
              }
              className="w-full sm:w-64 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-[#0B1F3A] dark:text-slate-100"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {isRtl ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#14532D] hover:bg-[#0F4223] text-white text-xs font-bold"
              >
                {isRtl ? 'حفظ البطاقة' : 'Save Flashcard'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* MAIN INTERACTIVE REVIEW STAGE */}
      {sessionCompleted ? (
        /* Session Completion & Pre-Quiz Readiness Summary */
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 max-w-2xl mx-auto text-center space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-[#EDF7F0] dark:bg-emerald-950/50 text-[#14532D] dark:text-emerald-400 mx-auto flex items-center justify-center">
            <Trophy className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-xl font-extrabold text-[#0B1F3A] dark:text-white">
              {stats.readyForQuiz
                ? isRtl
                  ? 'أحسنت! أتممت جولة المراجعة وأنت مستعد للاختبار'
                  : 'Well Done! You Are Ready for the Quiz'
                : isRtl
                ? 'أنهيت هذه الجولة بنجاح!'
                : 'Review Round Complete!'}
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
              {reviewMode === 'quick_recall' && recallScore.total > 0
                ? isRtl
                  ? `أجبت إجابة صحيحة عن ${recallScore.correct} من ${recallScore.total} أسئلة في التدريب السريع.`
                  : `You answered ${recallScore.correct} of ${recallScore.total} quick-recall items correctly.`
                : isRtl
                ? `راجعت ${sessionReviewedCount} بطاقة في هذه الجلسة، وبلغت نسبة إتقان مصطلحات الدرس ${stats.masteryPct}%.`
                : `You reviewed ${sessionReviewedCount} cards this session with ${stats.masteryPct}% overall deck mastery.`}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3 max-w-md mx-auto pt-1 tabular-nums">
            <div className="p-3 rounded-xl bg-[#EDF7F0] dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-900">
              <div className="text-lg font-extrabold text-[#14532D] dark:text-emerald-300">
                {stats.mastered}
              </div>
              <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                {isRtl ? 'متقنة' : 'Mastered'}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900">
              <div className="text-lg font-extrabold text-amber-800 dark:text-amber-300">
                {stats.good}
              </div>
              <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                {isRtl ? 'للمراجعة' : 'Review'}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900">
              <div className="text-lg font-extrabold text-rose-700 dark:text-rose-300">
                {stats.hard}
              </div>
              <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                {isRtl ? 'صعبة' : 'Hard'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            {stats.needsReviewCount > 0 && (
              <button
                type="button"
                onClick={handleDrillWeakCardsOnly}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 text-xs font-bold hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors whitespace-nowrap"
              >
                <RotateCw className="w-4 h-4" />
                <span>
                  {isRtl
                    ? `مراجعة البطاقات غير المتقنة فقط (${stats.needsReviewCount})`
                    : `Drill Unmastered Only (${stats.needsReviewCount})`}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={handleRestartFullRound}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[#0B1F3A] dark:text-slate-100 text-xs font-bold hover:border-[#0B1F3A] whitespace-nowrap"
            >
              <Shuffle className="w-4 h-4" />
              <span>{isRtl ? 'بدء جولة جديدة' : 'Start Fresh Round'}</span>
            </button>
            {onStartQuiz && (
              <button
                type="button"
                onClick={onStartQuiz}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#14532D] hover:bg-[#0F4223] text-white text-xs font-extrabold transition-colors whitespace-nowrap"
              >
                <Trophy className="w-4 h-4 text-[#E5C97B]" />
                <span>
                  {isRtl ? 'الانتقال إلى المسابقة / الاختبار' : 'Proceed to Lesson Quiz'}
                </span>
              </button>
            )}
          </div>
        </div>
      ) : !currentCard ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center space-y-3">
          <p className="text-sm font-bold text-[#0B1F3A] dark:text-white">
            {deckFilter === 'needs_review' && allCards.length > 0
              ? isRtl
                ? 'أحسنت! لقد أتقنت جميع بطاقات هذا الدرس بالكامل.'
                : 'Great work! You have mastered all flashcards in this lesson.'
              : isRtl
              ? 'لا توجد بطاقات ضمن هذا التصنيف حاليًا.'
              : 'No flashcards available in this filter yet.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {deckFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setDeckFilter('all')}
                className="px-4 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold"
              >
                {isRtl ? 'عرض جميع البطاقات' : 'Show All Cards'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowAddForm(true)}
              className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-[#0B1F3A] dark:text-slate-100"
            >
              {isRtl ? 'إضافة بطاقة مصطلح جديدة' : 'Add Custom Card'}
            </button>
          </div>
        </div>
      ) : reviewMode === 'flip' ? (
        /* MODE A: 3D FLIP FLASHCARD STUDY STAGE */
        <div className="max-w-3xl mx-auto space-y-4">
          {/* Interactive 3D Flip Card */}
          <div style={{ perspective: '1200px' }}>
            <div
              role="button"
              tabIndex={0}
              aria-pressed={isFlipped}
              aria-label={
                isRtl
                  ? 'اضغط لقلب البطاقة وإظهار الإجابة'
                  : 'Click to flip flashcard and reveal answer'
              }
              onClick={() => setIsFlipped((prev) => !prev)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.code === 'Space') {
                  e.preventDefault();
                  setIsFlipped((prev) => !prev);
                }
              }}
              className="relative w-full min-h-[300px] sm:min-h-[330px] cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C6A253] rounded-2xl transition-transform duration-300 ease-out motion-reduce:transition-none"
              style={{
                transformStyle: 'preserve-3d',
                transform: isFlipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
              }}
            >
              {/* FRONT FACE */}
              <div
                className="absolute inset-0 rounded-2xl bg-[#0B1F3A] text-white border-2 border-[#C6A253]/70 p-6 sm:p-8 flex flex-col justify-between shadow-sm"
                style={{ backfaceVisibility: 'hidden' }}
              >
                <div className="flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2 text-[#E5C97B] font-bold min-w-0">
                    <span className="truncate">
                      {currentCard.sourceSection || getCategoryLabel(currentCard.category, lang)}
                    </span>
                    {currentCard.pageRef && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num shrink-0">{currentCard.pageRef}</span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    {speechSupported && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSpeakText(frontContent);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold transition-colors"
                        title={isRtl ? 'استمع لقراءة البطاقة' : 'Listen to card'}
                      >
                        {speaking ? (
                          <VolumeX className="w-3.5 h-3.5 text-[#E5C97B]" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5 text-[#E5C97B]" />
                        )}
                        <span className="hidden sm:inline">
                          {isRtl ? 'استماع' : 'Listen'}
                        </span>
                      </button>
                    )}
                    <span className="font-mono-num tabular-nums font-bold text-slate-300">
                      {queueCursor + 1} / {queueIds.length}
                    </span>
                  </div>
                </div>

                <div className="my-auto py-3 text-center space-y-3 max-w-2xl mx-auto w-full">
                  {(currentCard.imageDataUrl || (currentCard.imageUrl && !brokenImageUrls[currentCard.imageUrl])) && (
                    <div className="mx-auto w-full max-w-[260px] h-[116px] rounded-xl overflow-hidden border border-[#C6A253]/50 bg-[#071529] flex items-center justify-center shadow-inner">
                      <img
                        src={currentCard.imageDataUrl || currentCard.imageUrl}
                        alt={currentCard.captionAr || currentCard.term}
                        referrerPolicy="no-referrer"
                        onError={() => {
                          if (currentCard.imageUrl && !currentCard.imageDataUrl) {
                            setBrokenImageUrls((prev) => ({ ...prev, [currentCard.imageUrl!]: true }));
                          }
                        }}
                        className={
                          currentCard.imageDataUrl
                            ? 'w-full h-full object-contain'
                            : 'w-full h-full object-cover'
                        }
                      />
                    </div>
                  )}
                  <p className="text-xs font-semibold text-[#D8BA75]">
                    {reverseDirection
                      ? isRtl
                        ? 'اقرأ التعريف واسترجع المصطلح الصحيح'
                        : 'Read the definition and recall the term'
                      : isRtl
                      ? 'استرجع التعريف أو الدلالة قبل قلب البطاقة'
                      : 'Recall the definition or meaning before flipping'}
                  </p>
                  <p className="text-xl sm:text-2xl font-extrabold leading-relaxed whitespace-pre-line text-balance">
                    {frontContent}
                  </p>

                  {currentCard.hint && (
                    <div className="pt-1">
                      {showHint ? (
                        <p className="text-xs text-emerald-200">{currentCard.hint}</p>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setShowHint(true);
                          }}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-300 hover:text-[#E5C97B] transition-colors"
                        >
                          <HelpCircle className="w-3.5 h-3.5" />
                          <span>{isRtl ? 'إظهار تلميح' : 'Show hint'}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 text-xs text-slate-300">
                  <span className="inline-flex items-center gap-1.5 text-[#E5C97B] font-semibold">
                    <RotateCw className="w-3.5 h-3.5" />
                    <span>
                      {isRtl
                        ? 'اضغط في أي مكان لقلب البطاقة (أو مسافة Space)'
                        : 'Click anywhere or press Space to flip'}
                    </span>
                  </span>
                  <span className="hidden sm:inline-flex items-center gap-1 font-semibold">
                    {confidenceMeta(currentConfidence).icon}
                    <span>{confidenceMeta(currentConfidence).label}</span>
                  </span>
                </div>
              </div>

              {/* BACK FACE */}
              <div
                className="absolute inset-0 rounded-2xl bg-[#FFFDF8] dark:bg-slate-900 text-[#0B1F3A] dark:text-slate-100 border-2 border-[#14532D] dark:border-emerald-600 p-6 sm:p-8 flex flex-col justify-between shadow-sm"
                style={{
                  backfaceVisibility: 'hidden',
                  transform: 'rotateY(180deg)',
                }}
              >
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="font-extrabold text-[#14532D] dark:text-emerald-400">
                    {reverseDirection
                      ? isRtl
                        ? 'المصطلح الصحيح'
                        : 'Correct Term'
                      : isRtl
                      ? 'التعريف / الإجابة الموثّقة'
                      : 'Verified Definition / Answer'}
                  </span>

                  <div className="flex items-center gap-3 shrink-0">
                    {speechSupported && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSpeakText(backContent);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EDF7F0] dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-[#14532D] dark:text-emerald-300 text-[11px] font-bold transition-colors"
                      >
                        {speaking ? (
                          <VolumeX className="w-3.5 h-3.5" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5" />
                        )}
                        <span className="hidden sm:inline">
                          {isRtl ? 'استماع' : 'Listen'}
                        </span>
                      </button>
                    )}
                    <span className="font-mono-num tabular-nums font-bold text-slate-500 dark:text-slate-400">
                      {queueCursor + 1} / {queueIds.length}
                    </span>
                  </div>
                </div>

                <div className="my-auto py-4 text-center space-y-2 max-w-2xl mx-auto">
                  <p className="text-base sm:text-xl font-bold leading-loose whitespace-pre-line text-[#0B1F3A] dark:text-white">
                    {backContent}
                  </p>
                  {currentCard.pageRef && (
                    <p className="text-xs font-semibold text-[#A58032] dark:text-[#E5C97B]">
                      {isRtl ? `المرجع: ${currentCard.pageRef}` : `Reference: ${currentCard.pageRef}`}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <RotateCw className="w-3.5 h-3.5" />
                    <span>
                      {isRtl
                        ? 'قيّم مدى حفظك أدناه للانتقال تلقائيًا للبطاقة التالية'
                        : 'Rate your recall below to move to the next card'}
                    </span>
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Per-Card Realistic Photo Controls (AI Curated + Verbatim Teacher Upload) */}
          {!readOnly && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 min-w-0">
                <ImageIcon className="w-4 h-4 text-[#A58032] shrink-0" />
                <span className="truncate font-semibold">
                  {currentCard.imageDataUrl
                    ? isRtl
                      ? 'صورة المعلم الأصلية محفوظة كما رُفعت'
                      : 'Original uploaded photo preserved'
                    : currentCard.imageUrl
                    ? currentCard.captionAr || (isRtl ? 'صورة واقعية مقترحة لهذه البطاقة' : 'Realistic photo attached')
                    : isRtl
                    ? 'أضف صورة واقعية مناسبة لهذه البطاقة أو ارفع صورتك'
                    : 'Attach a realistic photo or upload your own'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  ref={cardUploadInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0] || null;
                    handleUploadCardPhotoVerbatim(currentCard.id, file);
                    e.currentTarget.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => handleOpenCardPhotoSuggestions(currentCard, [])}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#C6A253]/70 bg-[#FFFDF7] dark:bg-amber-950/30 text-[11px] font-bold text-[#0B1F3A] dark:text-amber-200 hover:bg-[#F7EED8] transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#A58032]" />
                  <span>{isRtl ? 'اقتراح صورة واقعية (AI)' : 'Suggest Realistic Photo'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => cardUploadInputRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200 hover:border-[#14532D] transition-colors"
                >
                  <Upload className="w-3.5 h-3.5 text-[#14532D] dark:text-emerald-400" />
                  <span>{isRtl ? 'رفع صورة' : 'Upload Photo'}</span>
                </button>
                {(currentCard.imageDataUrl || currentCard.imageUrl) && (
                  <button
                    type="button"
                    onClick={() => applyCardPhotoUpdate(currentCard.id, null)}
                    className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-[11px] font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100"
                    title={isRtl ? 'إزالة صورة البطاقة' : 'Remove card photo'}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Inline AI Photo Suggestions Panel for the Active Card */}
          {photoPickerCardId === currentCard.id && (
            <div className="bg-white dark:bg-slate-900 border-2 border-[#C6A253]/60 rounded-2xl p-4 space-y-3 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2.5">
                <div>
                  <h4 className="text-xs sm:text-sm font-extrabold text-[#0B1F3A] dark:text-white flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[#A58032]" />
                    <span>
                      {isRtl
                        ? 'اقتراحات صور واقعية مناسبة لمحتوى البطاقة (المذهب الشيعي الإثني عشري)'
                        : 'AI Curated Realistic Photo Suggestions'}
                    </span>
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isRtl
                      ? 'صور فوتوغرافية واقعية حقيقية خالية من التجسيم وملائمة لموضوع البطاقة.'
                      : 'Screened real documentary photography aligned with your lesson topic.'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={photoSuggestionsLoading}
                    onClick={() =>
                      handleOpenCardPhotoSuggestions(currentCard, photoPickerExcludedQueries)
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#C6A253] bg-[#FFFDF7] dark:bg-amber-950/30 text-[11px] font-bold text-[#0B1F3A] dark:text-amber-200 hover:bg-[#F7EED8] disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${photoSuggestionsLoading ? 'animate-spin' : ''}`} />
                    <span>{isRtl ? 'اقتراح صور أخرى مختلفة' : 'Suggest Different Photos'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPhotoPickerCardId(null)}
                    className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                    aria-label={isRtl ? 'إغلاق' : 'Close'}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {photoSuggestionsLoading ? (
                <div className="py-6 flex items-center justify-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300">
                  <Loader2 className="w-4 h-4 animate-spin text-[#14532D]" />
                  <span>
                    {isRtl
                      ? 'جاري تحليل نص البطاقة واقتراح صور واقعية مناسبة...'
                      : 'Analyzing card text and curating realistic photos...'}
                  </span>
                </div>
              ) : photoPickerError ? (
                <p className="text-xs text-rose-600 dark:text-rose-400 font-semibold py-2">
                  {photoPickerError}
                </p>
              ) : photoSuggestionGroups.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-3 text-center">
                  {isRtl
                    ? 'لم يتم العثور على صور مطابقة حاليًا. جرب "اقتراح صور أخرى مختلفة" أو ارفع صورتك الخاصة.'
                    : 'No photos matched yet. Try suggesting different photos or upload your own.'}
                </p>
              ) : (
                <div className="space-y-3 max-h-[340px] overflow-y-auto pe-1">
                  {photoSuggestionGroups.map((group, gIdx) => (
                    <div key={`${group.englishQuery}_${gIdx}`} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-extrabold text-[#14532D] dark:text-emerald-400">
                          {group.conceptTitleAr}
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {group.reasonAr}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {group.photos.slice(0, 4).map((photo) => (
                          <button
                            key={photo.id}
                            type="button"
                            onClick={() => {
                              applyCardPhotoUpdate(currentCard.id, {
                                imageUrl: photo.url,
                                imageAttribution: photo.attribution,
                                imageDataUrl: undefined,
                                captionAr: group.conceptTitleAr,
                              });
                              setPhotoPickerCardId(null);
                              onNotify?.(
                                isRtl
                                  ? 'تم تعيين الصورة الواقعية على البطاقة بنجاح.'
                                  : 'Realistic photo applied to this flashcard.'
                              );
                            }}
                            className="group relative aspect-[4/3] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 hover:border-[#14532D] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C6A253] bg-slate-100 dark:bg-slate-800"
                          >
                            <img
                              src={photo.thumbnailUrl || photo.url}
                              alt={group.conceptTitleAr}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Spaced-Repetition 3-Level Confidence Rating Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => handleRateCard('hard')}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/35 text-rose-800 dark:text-rose-200 text-xs font-extrabold hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors whitespace-nowrap"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{isRtl ? 'صعبة — أعدها الآن' : 'Hard — Repeat Soon'}</span>
              <span className="text-[10px] font-mono-num opacity-65">(1)</span>
            </button>

            <button
              type="button"
              onClick={() => handleRateCard('good')}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/35 text-amber-900 dark:text-amber-200 text-xs font-extrabold hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors whitespace-nowrap"
            >
              <RotateCw className="w-4 h-4 shrink-0" />
              <span>{isRtl ? 'متوسطة — راجعها لاحقًا' : 'Good — Review Later'}</span>
              <span className="text-[10px] font-mono-num opacity-65">(2)</span>
            </button>

            <button
              type="button"
              onClick={() => handleRateCard('mastered')}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#14532D] hover:bg-[#0F4223] text-white text-xs font-extrabold transition-colors whitespace-nowrap"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 text-[#E5C97B]" />
              <span>{isRtl ? 'أتقنتها تمامًا' : 'Mastered'}</span>
              <span className="text-[10px] font-mono-num opacity-75">(3)</span>
            </button>
          </div>

          {/* Navigation Row */}
          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => handleStepCard(-1)}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[#0B1F3A] dark:hover:border-slate-500 whitespace-nowrap"
            >
              {isRtl ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
              <span>{isRtl ? 'السابقة' : 'Previous'}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsFlipped((prev) => !prev)}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#C6A253] bg-[#FFFDF8] dark:bg-amber-950/30 text-xs font-bold text-[#0B1F3A] dark:text-amber-200 hover:bg-[#F8F3E6] dark:hover:bg-amber-900/40 whitespace-nowrap"
            >
              <RotateCw className="w-3.5 h-3.5 text-[#A58032] dark:text-[#E5C97B]" />
              <span>
                {isFlipped
                  ? isRtl
                    ? 'إظهار المصطلح'
                    : 'Show Term'
                  : isRtl
                  ? 'اقلب البطاقة'
                  : 'Flip Card'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleStepCard(1)}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[#0B1F3A] dark:hover:border-slate-500 whitespace-nowrap"
            >
              <span>{isRtl ? 'التالية' : 'Next'}</span>
              {isRtl ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
          </div>
        </div>
      ) : reviewMode === 'match' ? (
        /* MODE C: INTERACTIVE CONCEPT MATCH BOARD */
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="space-y-0.5">
              <h3 className="text-sm sm:text-base font-extrabold text-[#0B1F3A] dark:text-white">
                {isRtl
                  ? 'لوحة مطابقة المفاهيم الأساسية بالتعريفات'
                  : 'Interactive Key-Concept Matching Board'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isRtl
                  ? 'اختر مفهومًا من العمود الأول ثم انقر على الشرح أو التعريف المطابق له في العمود الثاني.'
                  : 'Select a key concept on the first column, then click its matching definition on the second column.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums">
              <span className="inline-flex items-center gap-1.5 font-bold text-[#0B1F3A] dark:text-slate-200">
                <Timer className="w-3.5 h-3.5 text-[#A58032] dark:text-[#E5C97B]" />
                <span>
                  {String(Math.floor(matchElapsedSec / 60)).padStart(2, '0')}:
                  {String(matchElapsedSec % 60).padStart(2, '0')}
                </span>
              </span>
              <span className="font-bold text-emerald-700 dark:text-emerald-400">
                {isRtl
                  ? `المطابقة: ${matchedCardIds.length} / ${matchBoard.pairCount}`
                  : `Matched: ${matchedCardIds.length} / ${matchBoard.pairCount}`}
              </span>
              {matchMistakes > 0 && (
                <span className="font-semibold text-rose-700 dark:text-rose-400">
                  {isRtl ? `محاولات خاطئة: ${matchMistakes}` : `Mistakes: ${matchMistakes}`}
                </span>
              )}
              {totalMatchBatches > 1 && (
                <span className="text-slate-500 dark:text-slate-400">
                  {isRtl
                    ? `مجموعة ${(matchBatchIndex % totalMatchBatches) + 1} / ${totalMatchBatches}`
                    : `Set ${(matchBatchIndex % totalMatchBatches) + 1} / ${totalMatchBatches}`}
                </span>
              )}
              <button
                type="button"
                onClick={() => initMatchBoard(matchBatchIndex)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[#C6A253] transition-colors whitespace-nowrap"
              >
                <Shuffle className="w-3.5 h-3.5 text-[#A58032]" />
                <span>{isRtl ? 'إعادة خلط' : 'Reshuffle'}</span>
              </button>
            </div>
          </div>

          {matchBoard.pairCount < 2 ? (
            <div className="py-10 text-center space-y-3 text-xs text-slate-600 dark:text-slate-300">
              <p>
                {isRtl
                  ? 'يلزم وجود مفهومين على الأقل لتفعيل لوحة مطابقة المفاهيم.'
                  : 'At least two flashcards are required for Concept Match mode.'}
              </p>
              <button
                type="button"
                onClick={() => setReviewMode('flip')}
                className="px-4 py-2 rounded-xl bg-[#14532D] text-white font-bold"
              >
                {isRtl ? 'العودة إلى بطاقات القلب' : 'Back to Flip Cards'}
              </button>
            </div>
          ) : matchRoundDone ? (
            <div className="py-8 max-w-lg mx-auto text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-[#EDF7F0] dark:bg-emerald-950/50 text-[#14532D] dark:text-emerald-400 mx-auto flex items-center justify-center">
                <Trophy className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h4 className="text-lg font-extrabold text-[#0B1F3A] dark:text-white">
                  {isRtl ? 'أحسنت! طابقت جميع مفاهيم هذه المجموعة' : 'Great Job! All Concepts Matched'}
                </h4>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 tabular-nums">
                  {isRtl
                    ? `الزمن: ${String(Math.floor(matchElapsedSec / 60)).padStart(2, '0')}:${String(matchElapsedSec % 60).padStart(2, '0')} · الأخطاء: ${matchMistakes} · تم تحديث إتقان هذه المفاهيم تلقائيًا.`
                    : `Time: ${String(Math.floor(matchElapsedSec / 60)).padStart(2, '0')}:${String(matchElapsedSec % 60).padStart(2, '0')} · Mistakes: ${matchMistakes} · Mastery updated automatically.`}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                {totalMatchBatches > 1 && (
                  <button
                    type="button"
                    onClick={() => setMatchBatchIndex((b) => (b + 1) % totalMatchBatches)}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#14532D] hover:bg-[#0F4223] text-white text-xs font-extrabold transition-colors whitespace-nowrap"
                  >
                    <span>{isRtl ? 'المجموعة التالية من المفاهيم' : 'Next Concept Set'}</span>
                    {isRtl ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => initMatchBoard(matchBatchIndex)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[#0B1F3A] dark:text-slate-100 text-xs font-bold hover:border-[#0B1F3A] whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'إعادة الجولة' : 'Play Again'}</span>
                </button>
                {onStartQuiz && (
                  <button
                    type="button"
                    onClick={onStartQuiz}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#C6A253] hover:bg-[#D8BA75] text-[#0B1F3A] text-xs font-extrabold whitespace-nowrap"
                  >
                    <Trophy className="w-3.5 h-3.5" />
                    <span>{isRtl ? 'انتقل للاختبار' : 'Take Quiz'}</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
              {/* Column 1: Key Concepts / Terms */}
              <div className="space-y-2.5">
                <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-200 px-1">
                  {isRtl ? '1. المفاهيم والمصطلحات المستخلصة' : '1. Key Concepts & Terms'}
                </p>
                {matchBoard.terms.map((tile) => {
                  const isMatched = matchedCardIds.includes(tile.cardId);
                  const isSelected = selectedTermId === tile.cardId;
                  const isWrong = mismatchPair?.termId === tile.cardId;
                  let cls =
                    'border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800/70 text-[#0B1F3A] dark:text-slate-100 hover:border-[#0B1F3A] dark:hover:border-slate-400';
                  if (isMatched) {
                    cls =
                      'border-emerald-500/70 bg-[#EDF7F0] dark:bg-emerald-950/35 text-[#14532D] dark:text-emerald-200 opacity-75 cursor-default';
                  } else if (isWrong) {
                    cls =
                      'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200';
                  } else if (isSelected) {
                    cls =
                      'border-[#C6A253] bg-[#0B1F3A] text-white ring-2 ring-[#C6A253]/35';
                  }

                  return (
                    <button
                      key={tile.tileId}
                      type="button"
                      disabled={isMatched}
                      onClick={() => handleSelectMatchTile(tile)}
                      className={`w-full min-h-[56px] text-start px-4 py-3 rounded-xl border-2 transition-all duration-150 flex items-start justify-between gap-3 ${cls}`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-xs sm:text-sm font-bold leading-relaxed">{tile.text}</p>
                        <p
                          className={`text-[11px] ${
                            isSelected ? 'text-[#E5C97B]' : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {tile.sourceSection || getCategoryLabel(tile.category, lang)}
                        </p>
                      </div>
                      {isMatched && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>{isRtl ? 'متطابق' : 'Matched'}</span>
                        </span>
                      )}
                      {isWrong && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 dark:text-rose-300 shrink-0">
                          <XCircle className="w-4 h-4" />
                          <span>{isRtl ? 'حاول مجددًا' : 'Try again'}</span>
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Column 2: Definitions / Insights */}
              <div className="space-y-2.5">
                <p className="text-xs font-extrabold text-[#14532D] dark:text-emerald-400 px-1">
                  {isRtl ? '2. التعريفات والدلالات الموثّقة' : '2. Verified Definitions & Insights'}
                </p>
                {matchBoard.definitions.map((tile) => {
                  const isMatched = matchedCardIds.includes(tile.cardId);
                  const isSelected = selectedDefId === tile.cardId;
                  const isWrong = mismatchPair?.defId === tile.cardId;
                  let cls =
                    'border-slate-200 dark:border-slate-700 bg-[#FFFDF8] dark:bg-slate-800/70 text-[#0B1F3A] dark:text-slate-100 hover:border-[#14532D] dark:hover:border-emerald-500';
                  if (isMatched) {
                    cls =
                      'border-emerald-500/70 bg-[#EDF7F0] dark:bg-emerald-950/35 text-[#14532D] dark:text-emerald-200 opacity-75 cursor-default';
                  } else if (isWrong) {
                    cls =
                      'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200';
                  } else if (isSelected) {
                    cls =
                      'border-[#14532D] bg-[#14532D] text-white ring-2 ring-emerald-500/30';
                  }

                  return (
                    <button
                      key={tile.tileId}
                      type="button"
                      disabled={isMatched}
                      onClick={() => handleSelectMatchTile(tile)}
                      className={`w-full min-h-[56px] text-start px-4 py-3 rounded-xl border-2 transition-all duration-150 flex items-start justify-between gap-3 ${cls}`}
                    >
                      <p className="text-xs sm:text-sm font-medium leading-relaxed min-w-0">
                        {tile.text}
                      </p>
                      {isMatched && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-300 shrink-0 mt-0.5" />
                      )}
                      {isWrong && (
                        <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-300 shrink-0 mt-0.5" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* MODE B: QUICK PRE-QUIZ MULTIPLE-CHOICE RECALL DRILL */
        <div className="max-w-3xl mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-[#14532D] dark:text-emerald-400">
              {getCategoryLabel(currentCard.category, lang)}
              {currentCard.pageRef ? ` · ${currentCard.pageRef}` : ''}
            </span>
            <span className="font-mono-num tabular-nums font-bold text-slate-500 dark:text-slate-400">
              {isRtl
                ? `بطاقة ${queueCursor + 1} من ${queueIds.length} · النتيجة ${recallScore.correct}/${recallScore.total}`
                : `Card ${queueCursor + 1} of ${queueIds.length} · Score ${recallScore.correct}/${recallScore.total}`}
            </span>
          </div>

          <div className="p-5 rounded-xl bg-[#0B1F3A] text-white space-y-2">
            <p className="text-xs font-semibold text-[#D8BA75]">
              {reverseDirection
                ? isRtl
                  ? 'اختر المصطلح المطابق لهذا التعريف:'
                  : 'Select the matching term for this definition:'
                : isRtl
                ? 'اختر التعريف أو الإجابة الصحيحة لـ:'
                : 'Select the correct definition or answer for:'}
            </p>
            <p className="text-lg sm:text-xl font-extrabold leading-relaxed whitespace-pre-line">
              {frontContent}
            </p>
          </div>

          {recallOptions.length < 2 ? (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800 text-center text-xs text-slate-600 dark:text-slate-300 space-y-2">
              <p>
                {isRtl
                  ? 'أضف بطاقة إضافية واحدة على الأقل لتفعيل تدريب الاختيار من متعدد.'
                  : 'Add at least one more flashcard to enable multiple-choice recall.'}
              </p>
              <button
                type="button"
                onClick={() => setReviewMode('flip')}
                className="px-4 py-2 rounded-lg bg-[#14532D] text-white font-bold"
              >
                {isRtl ? 'العودة لبطاقات القلب' : 'Back to Flip Cards'}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5">
              {recallOptions.map((opt, idx) => {
                const isPicked = selectedOptionId === opt.id;
                const answered = selectedOptionId !== null;
                let stateClass =
                  'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/70 hover:border-[#C6A253] text-[#0B1F3A] dark:text-slate-100';
                if (answered && opt.isCorrect) {
                  stateClass =
                    'border-emerald-600 bg-[#EDF7F0] dark:bg-emerald-950/50 text-[#14532D] dark:text-emerald-200';
                } else if (answered && isPicked && !opt.isCorrect) {
                  stateClass =
                    'border-rose-500 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200';
                } else if (answered) {
                  stateClass =
                    'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 text-slate-500 dark:text-slate-400 opacity-75';
                }

                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={answered}
                    onClick={() => handleSelectRecallOption(opt)}
                    className={`w-full min-h-[48px] text-start px-4 py-3 rounded-xl border-2 transition-colors flex items-start justify-between gap-3 ${stateClass}`}
                  >
                    <span className="flex items-start gap-2.5 min-w-0">
                      <span className="font-mono-num font-extrabold text-xs shrink-0 mt-0.5 opacity-80">
                        {isRtl ? OPTION_LETTERS_AR[idx] : OPTION_LETTERS_EN[idx]}.
                      </span>
                      <span className="text-sm font-semibold leading-relaxed">{opt.text}</span>
                    </span>
                    {answered && opt.isCorrect && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    )}
                    {answered && isPicked && !opt.isCorrect && (
                      <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {selectedOptionId !== null && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              {recallOptions.find((o) => o.id === selectedOptionId)?.isCorrect ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {isRtl
                      ? 'إجابة صحيحة — تم توثيق إتقان هذا المصطلح!'
                      : 'Correct — marked as mastered!'}
                  </span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-rose-700 dark:text-rose-400">
                  <XCircle className="w-4 h-4" />
                  <span>
                    {isRtl
                      ? 'أُضيف هذا المصطلح إلى قائمة المراجعة لتثبيته قبل الاختبار.'
                      : 'Flagged for extra review before the quiz.'}
                  </span>
                </span>
              )}

              <button
                type="button"
                onClick={handleAdvanceRecall}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#14532D] hover:bg-[#0F4223] text-white text-xs font-extrabold whitespace-nowrap"
              >
                <span>
                  {queueCursor + 1 >= queueIds.length
                    ? isRtl
                      ? 'عرض نتيجة الجولة'
                      : 'View Round Summary'
                    : isRtl
                    ? 'البطاقة التالية'
                    : 'Next Card'}
                </span>
                {isRtl ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
              </button>
            </div>
          )}
        </div>
      )}

      {/* DECK OVERVIEW LIST (Quick Jump & Mastery Status) */}
      {!focusMode && filteredCards.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
              {isRtl
                ? `فهرس بطاقات المراجعة (${filteredCards.length})`
                : `Flashcard Deck Index (${filteredCards.length})`}
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {isRtl
                ? 'انقر على أي مصطلح للانتقال إليه فورًا'
                : 'Click any item to jump directly to it'}
            </span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredCards.map((card, idx) => {
              const status = progress.confidenceById[card.id] || 'unseen';
              const meta = confidenceMeta(status);
              const isCurrent = currentCard?.id === card.id && !sessionCompleted;
              return (
                <div
                  key={card.id}
                  onClick={() => {
                    const pos = queueIds.indexOf(card.id);
                    if (pos >= 0) {
                      setQueueCursor(pos);
                    } else {
                      setQueueIds(filteredCards.map((c) => c.id));
                      setQueueCursor(idx);
                    }
                    setIsFlipped(false);
                    setShowHint(false);
                    setSelectedOptionId(null);
                    setSessionCompleted(false);
                  }}
                  className={`px-5 py-3 flex items-start justify-between gap-3 cursor-pointer transition-colors ${
                    isCurrent
                      ? 'bg-[#EDF7F0]/70 dark:bg-emerald-950/30'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="text-xs font-mono-num font-bold text-slate-400">
                        {idx + 1}.
                      </span>
                      <p className="text-xs sm:text-sm font-bold text-[#0B1F3A] dark:text-white truncate">
                        {card.term}
                      </p>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        · {card.sourceSection || getCategoryLabel(card.category, lang)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-1">
                      {card.definition}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-bold whitespace-nowrap ${meta.textClass}`}
                    >
                      {meta.icon}
                      <span>{meta.label}</span>
                    </span>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteOrHideCard(card);
                        }}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        aria-label={isRtl ? 'إزالة البطاقة' : 'Remove card'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
