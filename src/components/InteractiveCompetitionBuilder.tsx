import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Award,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  FileText,
  Flame,
  Layers,
  ListChecks,
  Play,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Trophy,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import type {
  AppLanguage,
  CompetitionBloomLevel,
  CompetitionQuestion,
  ElectronicCompetition,
  FormativeQuizCheckpoint,
  LessonProject,
  QuestionBankItem,
} from '../types/lesson';
import {
  BLOOM_LEVELS_META,
  BloomLevelKey,
  computeDifficultyDistribution,
  type DifficultyLevelKey,
  getBloomLabel,
  getDifficultyLabel,
  normalizeBloomLevel,
  normalizeDifficultyLevel,
} from '../services/questionBankExporter';
import {
  COMPETITION_BLOOM_LABELS,
  playCompetitionChime,
} from '../services/competitionService';
import {
  sanitizeCompetitionForStandards,
  stripCompetitionReferenceDocumentMentions,
} from '../services/competitionStandards';
import { DifficultyFilterBar } from './DifficultyFilterBar';
import { FormativeQuizzesBuilderPanel } from './FormativeQuizzesBuilderPanel';
import { QuestionDifficultySelector } from './QuestionDifficultySelector';
import { QuizArenaCountdownTimer } from './QuizArenaCountdownTimer';

export interface InteractiveCompetitionBuilderProps {
  project: LessonProject;
  allProjects?: LessonProject[];
  lang: AppLanguage;
  onSaveToProject: (competition: ElectronicCompetition, notice?: string) => void;
  onExportOfficialPdf?: (competition: ElectronicCompetition) => void;
  onExportOfficialWord?: (competition: ElectronicCompetition) => void;
  onSwitchToStudio?: () => void;
}

interface BankSourceItem {
  uid: string;
  projectId: string;
  projectTitle: string;
  sourceType: QuestionBankItem['type'];
  bloomLevel: BloomLevelKey;
  difficulty: 'easy' | 'medium' | 'hard';
  question: string;
  options: string[];
  correctIndex: number;
  feedback: string;
  pageRef?: string;
  origin: 'source' | 'ai_suggestion';
}

interface ConfiguredQuestion {
  id: string;
  sourceUid: string;
  projectTitle: string;
  bloomLevel: BloomLevelKey;
  difficulty: 'easy' | 'medium' | 'hard';
  question: string;
  options: string[];
  correctIndex: number;
  timeLimitSeconds: number;
  points: number;
  feedback: string;
  pageRef?: string;
  origin: 'source' | 'ai_suggestion';
}

interface AnswerRecord {
  questionId: string;
  question: string;
  bloomLevel: BloomLevelKey;
  selectedIndex: number | null;
  correctIndex: number;
  options: string[];
  isCorrect: boolean;
  timedOut: boolean;
  timeSpentSeconds: number;
  pointsAwarded: number;
  speedBonus: number;
  feedback: string;
}

const OPTION_LETTERS_AR = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];
const OPTION_LETTERS_EN = ['A', 'B', 'C', 'D', 'E', 'F'];

function buildSmartMultipleChoiceFromBankItem(
  q: QuestionBankItem,
  allPoolAnswers: string[],
  isRtl: boolean
): { options: string[]; correctIndex: number } {
  const answerText = (q.answer || '').trim();

  // Case 1: MCQ with explicit options
  if (q.options && q.options.length >= 2) {
    const cleaned = q.options.map((o) => o.trim()).filter(Boolean);
    let idx = cleaned.findIndex(
      (opt) => opt.toLowerCase() === answerText.toLowerCase()
    );
    if (idx < 0 && answerText) {
      idx = cleaned.findIndex(
        (opt) =>
          opt.toLowerCase().includes(answerText.toLowerCase()) ||
          answerText.toLowerCase().includes(opt.toLowerCase())
      );
    }
    if (idx < 0 && answerText) {
      cleaned.unshift(answerText);
      idx = 0;
    }
    return {
      options: cleaned.slice(0, 6),
      correctIndex: Math.max(0, idx),
    };
  }

  // Case 2: True / False
  if (q.type === 'true_false') {
    const tfOptions = isRtl ? ['عبارة صحيحة', 'عبارة خاطئة'] : ['True', 'False'];
    const lower = answerText.toLowerCase();
    const isFalseAnswer =
      lower.includes('خطأ') ||
      lower.includes('خاطئ') ||
      lower === 'false' ||
      lower === 'no' ||
      lower === 'لا';
    return {
      options: tfOptions,
      correctIndex: isFalseAnswer ? 1 : 0,
    };
  }

  // Case 3: Fill-in-the-blank or Short Answer -> synthesize 4-option multiple choice using distractors from pool
  const correctOpt =
    answerText || (isRtl ? 'الإجابة النموذجية للدرس' : 'Model lesson answer');
  const distractors: string[] = [];
  for (const candidate of allPoolAnswers) {
    const trimmed = candidate.trim();
    if (
      trimmed &&
      trimmed.toLowerCase() !== correctOpt.toLowerCase() &&
      !distractors.some((d) => d.toLowerCase() === trimmed.toLowerCase()) &&
      trimmed.length <= 120
    ) {
      distractors.push(trimmed);
    }
    if (distractors.length >= 3) break;
  }

  const fallbackDistractors = isRtl
    ? [
        'تفسير غير مطابق لمحتوى الدرس',
        'عبارة تخلط بين السبب والنتيجة',
        'مفهوم يخص محورًا تعليميًا مختلفًا',
      ]
    : [
        'Interpretation not supported by the lesson',
        'Statement reversing cause and effect',
        'Concept belonging to a different topic',
      ];

  for (const fb of fallbackDistractors) {
    if (distractors.length >= 3) break;
    if (!distractors.includes(fb) && fb !== correctOpt) {
      distractors.push(fb);
    }
  }

  // Deterministic placement so teacher sees stable ordering while editing
  const hashSeed = (q.id || q.question || '').length % 4;
  const options = [...distractors.slice(0, 3)];
  options.splice(hashSeed, 0, correctOpt);

  return {
    options,
    correctIndex: hashSeed,
  };
}

export const InteractiveCompetitionBuilder: React.FC<InteractiveCompetitionBuilderProps> = ({
  project,
  allProjects,
  lang,
  onSaveToProject,
  onExportOfficialPdf,
  onExportOfficialWord,
  onSwitchToStudio,
}) => {
  const isRtl = lang === 'ar';
  const letters = isRtl ? OPTION_LETTERS_AR : OPTION_LETTERS_EN;

  // Stage: 'build' | 'play' | 'results'
  const [stage, setStage] = useState<'build' | 'play' | 'results'>('build');

  // Picker filters
  const [bankScope, setBankScope] = useState<'current' | 'all'>('current');
  const [searchQuery, setSearchQuery] = useState('');
  const [bloomFilter, setBloomFilter] = useState<'all' | BloomLevelKey>('all');
  const [difficultyFilter, setDifficultyFilter] = useState<'all' | DifficultyLevelKey>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | QuestionBankItem['type']>('all');

  // Competition global settings
  const [title, setTitle] = useState<string>(
    isRtl ? `مسابقة: ${project.title}` : `Competition: ${project.title}`
  );
  const [defaultTimer, setDefaultTimer] = useState<number>(30);
  const [defaultPoints, setDefaultPoints] = useState<number>(100);
  const [enableSpeedBonus, setEnableSpeedBonus] = useState<boolean>(true);
  const [showInstantFeedback, setShowInstantFeedback] = useState<boolean>(true);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);

  // Builder top-level sub-mode: full competition vs. mid-lesson formative quizzes
  const [builderSection, setBuilderSection] = useState<'competition' | 'formative'>('competition');
  const formativeCheckpoints = project.electronicCompetition?.formativeQuizzes || [];

  // Selected & formatted competition questions
  const [selectedQuestions, setSelectedQuestions] = useState<ConfiguredQuestion[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string>('');

  // Live Runner state (drift-free real-time millisecond countdown)
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [totalMs, setTotalMs] = useState<number>(30_000);
  const [remainingMs, setRemainingMs] = useState<number>(30_000);
  const [timerPaused, setTimerPaused] = useState<boolean>(false);
  const [pickedOption, setPickedOption] = useState<number | null>(null);
  const [questionLocked, setQuestionLocked] = useState<boolean>(false);
  const [lastTimedOut, setLastTimedOut] = useState<boolean>(false);
  const [streak, setStreak] = useState<number>(0);
  const [bestStreak, setBestStreak] = useState<number>(0);
  const [records, setRecords] = useState<AnswerRecord[]>([]);
  const remainingMsRef = useRef<number>(30_000);
  const lastTickSecRef = useRef<number | null>(null);

  // Build available Question Bank pool from current project (and all projects if selected)
  const sourceProjects = useMemo(() => {
    if (bankScope === 'all' && allProjects && allProjects.length > 0) {
      const others = allProjects.filter((p) => p.id !== project.id);
      return [project, ...others];
    }
    return [project];
  }, [bankScope, allProjects, project]);

  const bankPool = useMemo<BankSourceItem[]>(() => {
    const allAnswers: string[] = [];
    sourceProjects.forEach((p) => {
      (p.questionBank || []).forEach((q) => {
        if (q.answer?.trim()) allAnswers.push(q.answer.trim());
        (q.options || []).forEach((o) => {
          if (o?.trim()) allAnswers.push(o.trim());
        });
      });
      (p.interactiveLesson?.mcqQuestions || []).forEach((m) => {
        (m.options || []).forEach((o) => {
          if (o?.trim()) allAnswers.push(o.trim());
        });
      });
    });

    const items: BankSourceItem[] = [];
    const seenTexts = new Set<string>();

    sourceProjects.forEach((p) => {
      // 1. Primary Question Bank items
      (p.questionBank || []).forEach((q, idx) => {
        const key = `${p.id}::${q.question.trim().toLowerCase()}`;
        if (!q.question?.trim() || seenTexts.has(key)) return;
        seenTexts.add(key);

        const formatted = buildSmartMultipleChoiceFromBankItem(q, allAnswers, isRtl);
        const cleanedOptions = formatted.options.map((opt) =>
          stripCompetitionReferenceDocumentMentions(opt)
        );
        items.push({
          uid: `${p.id}_qb_${q.id || idx}`,
          projectId: p.id,
          projectTitle: p.title,
          sourceType: q.type,
          bloomLevel: normalizeBloomLevel(q.bloomLevel),
          difficulty: q.difficulty || 'medium',
          question: stripCompetitionReferenceDocumentMentions(q.question.trim()),
          options: cleanedOptions,
          correctIndex: formatted.correctIndex,
          feedback: stripCompetitionReferenceDocumentMentions(
            q.explanation?.trim() ||
              (isRtl
                ? `الإجابة الصحيحة هي: ${cleanedOptions[formatted.correctIndex]}`
                : `Correct answer: ${cleanedOptions[formatted.correctIndex]}`)
          ),
          pageRef: undefined,
          origin: q.origin === 'source' ? 'source' : 'ai_suggestion',
        });
      });

      // 2. Also surface Interactive Lesson MCQs & True/False if not already duplicated
      (p.interactiveLesson?.mcqQuestions || []).forEach((m, idx) => {
        const key = `${p.id}::${m.question.trim().toLowerCase()}`;
        if (!m.question?.trim() || seenTexts.has(key)) return;
        seenTexts.add(key);
        items.push({
          uid: `${p.id}_il_mcq_${m.id || idx}`,
          projectId: p.id,
          projectTitle: p.title,
          sourceType: 'mcq',
          bloomLevel: 'understand',
          difficulty: 'medium',
          question: stripCompetitionReferenceDocumentMentions(m.question.trim()),
          options: (
            m.options?.length >= 2
              ? m.options
              : [isRtl ? 'خيار 1' : 'Option 1', isRtl ? 'خيار 2' : 'Option 2']
          ).map((opt) => stripCompetitionReferenceDocumentMentions(opt)),
          correctIndex: Math.max(0, Math.min(m.correctIndex || 0, (m.options?.length || 2) - 1)),
          feedback: stripCompetitionReferenceDocumentMentions(m.feedback?.trim() || ''),
          pageRef: undefined,
          origin: m.origin === 'source' ? 'source' : 'ai_suggestion',
        });
      });

      (p.interactiveLesson?.trueFalseQuestions || []).forEach((tf, idx) => {
        const key = `${p.id}::${tf.statement.trim().toLowerCase()}`;
        if (!tf.statement?.trim() || seenTexts.has(key)) return;
        seenTexts.add(key);
        items.push({
          uid: `${p.id}_il_tf_${tf.id || idx}`,
          projectId: p.id,
          projectTitle: p.title,
          sourceType: 'true_false',
          bloomLevel: 'remember',
          difficulty: 'easy',
          question: stripCompetitionReferenceDocumentMentions(tf.statement.trim()),
          options: isRtl ? ['عبارة صحيحة', 'عبارة خاطئة'] : ['True', 'False'],
          correctIndex: tf.isTrue ? 0 : 1,
          feedback: stripCompetitionReferenceDocumentMentions(tf.explanation?.trim() || ''),
          pageRef: undefined,
          origin: tf.origin === 'source' ? 'source' : 'ai_suggestion',
        });
      });
    });

    return items;
  }, [sourceProjects, isRtl]);

  // Pre-select current lesson's questions when first opening if empty
  useEffect(() => {
    if (selectedQuestions.length === 0 && bankPool.length > 0) {
      const initial = bankPool
        .filter((item) => item.projectId === project.id)
        .slice(0, 6)
        .map((item, idx) => ({
          id: `icb_${Date.now()}_${idx}`,
          sourceUid: item.uid,
          projectTitle: item.projectTitle,
          bloomLevel: item.bloomLevel,
          difficulty: item.difficulty,
          question: item.question,
          options: [...item.options],
          correctIndex: item.correctIndex,
          timeLimitSeconds: defaultTimer,
          points:
            item.difficulty === 'hard'
              ? defaultPoints + 50
              : item.difficulty === 'easy'
              ? defaultPoints
              : defaultPoints + 25,
          feedback: item.feedback,
          pageRef: item.pageRef,
          origin: item.origin,
        }));
      if (initial.length > 0) {
        setSelectedQuestions(initial);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  const poolBeforeDifficulty = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return bankPool.filter((item) => {
      const matchBloom = bloomFilter === 'all' || item.bloomLevel === bloomFilter;
      const matchType = typeFilter === 'all' || item.sourceType === typeFilter;
      const matchSearch =
        !q ||
        item.question.toLowerCase().includes(q) ||
        item.projectTitle.toLowerCase().includes(q) ||
        item.options.some((o) => o.toLowerCase().includes(q));
      return matchBloom && matchType && matchSearch;
    });
  }, [bankPool, searchQuery, bloomFilter, typeFilter]);

  const difficultyCounts = useMemo(() => {
    const dist = computeDifficultyDistribution(poolBeforeDifficulty);
    return dist.reduce(
      (acc, d) => {
        acc[d.key] = d.count;
        return acc;
      },
      { easy: 0, medium: 0, hard: 0 } as Record<DifficultyLevelKey, number>
    );
  }, [poolBeforeDifficulty]);

  const filteredPool = useMemo(() => {
    if (difficultyFilter === 'all') return poolBeforeDifficulty;
    return poolBeforeDifficulty.filter(
      (item) => normalizeDifficultyLevel(item.difficulty) === difficultyFilter
    );
  }, [poolBeforeDifficulty, difficultyFilter]);

  const selectedUidSet = useMemo(
    () => new Set(selectedQuestions.map((q) => q.sourceUid)),
    [selectedQuestions]
  );

  const togglePickItem = (item: BankSourceItem) => {
    if (selectedUidSet.has(item.uid)) {
      setSelectedQuestions((prev) => prev.filter((q) => q.sourceUid !== item.uid));
    } else {
      const created: ConfiguredQuestion = {
        id: `icb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        sourceUid: item.uid,
        projectTitle: item.projectTitle,
        bloomLevel: item.bloomLevel,
        difficulty: item.difficulty,
        question: item.question,
        options: [...item.options],
        correctIndex: item.correctIndex,
        timeLimitSeconds: defaultTimer,
        points: defaultPoints,
        feedback: item.feedback,
        pageRef: item.pageRef,
        origin: item.origin,
      };
      setSelectedQuestions((prev) => [...prev, created]);
    }
  };

  const selectAllFiltered = () => {
    const existing = new Set(selectedQuestions.map((q) => q.sourceUid));
    const additions: ConfiguredQuestion[] = [];
    filteredPool.forEach((item, idx) => {
      if (!existing.has(item.uid)) {
        additions.push({
          id: `icb_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
          sourceUid: item.uid,
          projectTitle: item.projectTitle,
          bloomLevel: item.bloomLevel,
          difficulty: item.difficulty,
          question: item.question,
          options: [...item.options],
          correctIndex: item.correctIndex,
          timeLimitSeconds: defaultTimer,
          points: defaultPoints,
          feedback: item.feedback,
          pageRef: item.pageRef,
          origin: item.origin,
        });
      }
    });
    if (additions.length > 0) {
      setSelectedQuestions((prev) => [...prev, ...additions]);
    }
  };

  const applyGlobalTimerAndPoints = () => {
    setSelectedQuestions((prev) =>
      prev.map((q) => ({
        ...q,
        timeLimitSeconds: defaultTimer,
        points: defaultPoints,
      }))
    );
    setSavedNotice(
      isRtl
        ? `تم تعميم المؤقت (${defaultTimer} ثانية) والنقاط (${defaultPoints}) على جميع الأسئلة المختارة.`
        : `Applied ${defaultTimer}s timer and ${defaultPoints} pts to all selected questions.`
    );
  };

  const moveSelected = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= selectedQuestions.length) return;
    const copy = [...selectedQuestions];
    [copy[index], copy[nextIdx]] = [copy[nextIdx], copy[index]];
    setSelectedQuestions(copy);
  };

  const updateConfigured = (id: string, patch: Partial<ConfiguredQuestion>) => {
    setSelectedQuestions((prev) =>
      prev.map((q) => (q.id === id ? { ...q, ...patch } : q))
    );
  };

  const addCustomQuestion = () => {
    const newQ: ConfiguredQuestion = {
      id: `icb_custom_${Date.now()}`,
      sourceUid: `custom_${Date.now()}`,
      projectTitle: project.title,
      bloomLevel: 'understand',
      difficulty: 'medium',
      question: isRtl ? 'اكتب نص السؤال التفاعلي هنا...' : 'Write your interactive question here...',
      options: isRtl
        ? ['الخيار الأول (صحيح)', 'الخيار الثاني', 'الخيار الثالث', 'الخيار الرابع']
        : ['Option A (Correct)', 'Option B', 'Option C', 'Option D'],
      correctIndex: 0,
      timeLimitSeconds: defaultTimer,
      points: defaultPoints,
      feedback: isRtl
        ? 'تغذية راجعة تربوية توضّح سبب صحة الإجابة.'
        : 'Pedagogical feedback explaining why this option is correct.',
      origin: 'ai_suggestion',
    };
    setSelectedQuestions((prev) => [...prev, newQ]);
    setEditingId(newQ.id);
  };

  const buildElectronicCompetitionPayload = (): ElectronicCompetition => {
    const mappedQuestions: CompetitionQuestion[] = selectedQuestions.map((q, idx) => ({
      id: q.id || `cq_bank_${idx + 1}`,
      type: 'single_choice',
      category: q.projectTitle || project.subject || (isRtl ? 'بنك الأسئلة' : 'Question Bank'),
      bloomLevel: q.bloomLevel as CompetitionBloomLevel,
      assessmentPurpose: 'formative',
      difficulty: q.difficulty,
      points: q.points,
      timeLimitSeconds: q.timeLimitSeconds,
      prompt: stripCompetitionReferenceDocumentMentions(q.question),
      options: q.options.map((opt) => stripCompetitionReferenceDocumentMentions(opt)),
      correctIndex: q.correctIndex,
      pedagogicalFeedback: stripCompetitionReferenceDocumentMentions(q.feedback),
      pageRef: undefined,
      origin: q.origin,
    }));

    return sanitizeCompetitionForStandards({
      id: project.electronicCompetition?.id || `comp_bank_${Date.now()}`,
      title: title.trim() || (isRtl ? `مسابقة: ${project.title}` : `Competition: ${project.title}`),
      subtitle: isRtl
        ? `مسابقة تفاعلية مختارة من بنك الأسئلة وفق معايير المنهاج الشرعي وتصنيف بلوم (${mappedQuestions.length} سؤالاً)`
        : `Curated interactive competition aligned with Sharia standards & Bloom’s Taxonomy (${mappedQuestions.length} questions)`,
      format: project.electronicCompetition?.format || 'quiz_arena',
      playMode: project.electronicCompetition?.playMode || 'individual',
      teams: project.electronicCompetition?.teams || [
        { id: 't1', name: isRtl ? 'الفريق الأول' : 'Team Alpha', color: '#0B1F3A' },
        { id: 't2', name: isRtl ? 'الفريق الثاني' : 'Team Beta', color: '#A58032' },
      ],
      defaultTimePerQuestion: defaultTimer,
      enableSpeedBonus,
      enableLifelines: true,
      enableSoundEffects: soundEnabled,
      showInstantFeedback,
      passingPercentage: 70,
      pedagogicalNote: isRtl
        ? 'تم إعداد هذه المسابقة وفق معايير المنهاج الشرعي وتدرّج تصنيف بلوم المطوّر مع خلوّها التام من ذكر أي مستند مرجعي.'
        : 'Prepared according to Sharia curriculum standards and Revised Bloom’s Taxonomy with zero reference-document mentions.',
      questions: mappedQuestions,
      formativeQuizzes: project.electronicCompetition?.formativeQuizzes || [],
      createdAt: project.electronicCompetition?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSaveFormativeCheckpoints = (
    nextCheckpoints: FormativeQuizCheckpoint[],
    notice?: string
  ) => {
    const baseComp = project.electronicCompetition || buildElectronicCompetitionPayload();
    onSaveToProject(
      {
        ...baseComp,
        formativeQuizzes: nextCheckpoints,
        updatedAt: new Date().toISOString(),
      },
      notice
    );
    setSavedNotice(
      isRtl
        ? 'تم حفظ الاختبارات القصيرة التكوينية ودمجها داخل «الدرس التفاعلي»؛ اضغط «حفظ التعديلات سحابيًا» أعلى الصفحة لتأكيد الحفظ.'
        : 'Formative checkpoints saved and embedded into the Interactive Lesson; click Save Changes at the top to persist.'
    );
  };

  const handleSaveCompetition = () => {
    if (selectedQuestions.length === 0) return;
    const payload = buildElectronicCompetitionPayload();
    onSaveToProject(
      payload,
      isRtl
        ? `تم حفظ المسابقة التفاعلية (${selectedQuestions.length} سؤالاً) ضمن مشروع الدرس بنجاح.`
        : `Saved interactive competition (${selectedQuestions.length} questions) to lesson project.`
    );
    setSavedNotice(
      isRtl
        ? 'تم حفظ المسابقة في المشروع؛ اضغط «حفظ التعديلات سحابيًا» أعلى الصفحة لتأكيد الحفظ السحابي.'
        : 'Competition stored in project; click Save Changes at the top to persist to cloud.'
    );
  };

  // --- LIVE RUNNER LOGIC ---
  const initQuestionCountdown = (seconds: number) => {
    const durationMs = Math.max(5, seconds) * 1000;
    remainingMsRef.current = durationMs;
    lastTickSecRef.current = null;
    setTotalMs(durationMs);
    setRemainingMs(durationMs);
    setTimerPaused(false);
    setLastTimedOut(false);
  };

  const startCompetition = () => {
    if (selectedQuestions.length === 0) return;
    setCurrentIndex(0);
    initQuestionCountdown(selectedQuestions[0].timeLimitSeconds || defaultTimer);
    setPickedOption(null);
    setQuestionLocked(false);
    setStreak(0);
    setBestStreak(0);
    setRecords([]);
    setStage('play');
  };

  const activeQuestion = selectedQuestions[currentIndex];

  const handleAddRunnerTime = (extraSeconds: number) => {
    if (questionLocked) return;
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

  const handleResetRunnerTimer = () => {
    if (questionLocked || !activeQuestion) return;
    initQuestionCountdown(activeQuestion.timeLimitSeconds || defaultTimer);
    if (soundEnabled) playCompetitionChime('select');
  };

  const finalizeCurrentQuestion = (chosenIdx: number | null, isTimeout: boolean) => {
    if (!activeQuestion || questionLocked) return;
    setQuestionLocked(true);
    setPickedOption(chosenIdx);
    setLastTimedOut(isTimeout);

    const limitSec = Math.max(1, Math.round(totalMs / 1000));
    const remSec = Math.max(0, remainingMsRef.current / 1000);
    const spent = isTimeout ? limitSec : Math.max(1, Math.round(limitSec - remSec));
    const isCorrect = !isTimeout && chosenIdx === activeQuestion.correctIndex;

    const speedBonus =
      isCorrect && enableSpeedBonus
        ? Math.round((Math.max(0, remainingMsRef.current) / Math.max(1000, totalMs)) * (activeQuestion.points * 0.4))
        : 0;
    const pointsAwarded = isCorrect ? activeQuestion.points + speedBonus : 0;

    if (isCorrect) {
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      setBestStreak((prev) => Math.max(prev, nextStreak));
      if (soundEnabled) playCompetitionChime('correct');
    } else {
      setStreak(0);
      if (soundEnabled) playCompetitionChime(isTimeout ? 'timeout' : 'wrong');
    }

    const rec: AnswerRecord = {
      questionId: activeQuestion.id,
      question: activeQuestion.question,
      bloomLevel: activeQuestion.bloomLevel,
      selectedIndex: chosenIdx,
      correctIndex: activeQuestion.correctIndex,
      options: activeQuestion.options,
      isCorrect,
      timedOut: isTimeout,
      timeSpentSeconds: spent,
      pointsAwarded,
      speedBonus,
      feedback: activeQuestion.feedback,
    };
    setRecords((prev) => [...prev, rec]);
  };

  // Drift-free real-time countdown loop anchored to performance.now()
  useEffect(() => {
    if (stage !== 'play' || questionLocked || timerPaused || !activeQuestion) {
      return;
    }
    if (remainingMsRef.current <= 0) {
      finalizeCurrentQuestion(null, true);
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

      const wholeSec = Math.ceil(nextMs / 1000);
      if (wholeSec >= 1 && wholeSec <= 5 && wholeSec !== lastTickSecRef.current) {
        lastTickSecRef.current = wholeSec;
        if (soundEnabled) {
          playCompetitionChime('tick');
        }
      }

      if (nextMs <= 0) {
        setRemainingMs(0);
        finalizeCurrentQuestion(null, true);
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
  }, [stage, questionLocked, timerPaused, currentIndex, soundEnabled]);

  // Keyboard shortcut: Space toggles timer pause/resume during live runner
  useEffect(() => {
    if (stage !== 'play' || questionLocked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'button') return;
      e.preventDefault();
      setTimerPaused((p) => !p);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stage, questionLocked]);

  const goNextQuestion = () => {
    if (currentIndex + 1 >= selectedQuestions.length) {
      if (soundEnabled) playCompetitionChime('victory');
      setStage('results');
    } else {
      const nextIdx = currentIndex + 1;
      setCurrentIndex(nextIdx);
      initQuestionCountdown(selectedQuestions[nextIdx].timeLimitSeconds || defaultTimer);
      setPickedOption(null);
      setQuestionLocked(false);
    }
  };

  // Final Analytics Summary
  const resultsSummary = useMemo(() => {
    const total = records.length || 1;
    const correctCount = records.filter((r) => r.isCorrect).length;
    const timeoutCount = records.filter((r) => r.timedOut).length;
    const wrongCount = records.length - correctCount - timeoutCount;
    const totalScore = records.reduce((s, r) => s + r.pointsAwarded, 0);
    const totalSpeedBonus = records.reduce((s, r) => s + r.speedBonus, 0);
    const maxPossibleBase = selectedQuestions.reduce((s, q) => s + q.points, 0);
    const accuracy = Math.round((correctCount / total) * 100);
    const avgTime = Math.round(
      records.reduce((s, r) => s + r.timeSpentSeconds, 0) / total
    );

    const bloomStats = BLOOM_LEVELS_META.map((lvl) => {
      const subset = records.filter((r) => r.bloomLevel === lvl.key);
      if (subset.length === 0) return null;
      const ok = subset.filter((r) => r.isCorrect).length;
      return {
        key: lvl.key,
        label: isRtl ? lvl.labelAr : lvl.labelEn,
        color: COMPETITION_BLOOM_LABELS[lvl.key as CompetitionBloomLevel]?.color || '#0B1F3A',
        correct: ok,
        total: subset.length,
        pct: Math.round((ok / subset.length) * 100),
      };
    }).filter(Boolean) as {
      key: BloomLevelKey;
      label: string;
      color: string;
      correct: number;
      total: number;
      pct: number;
    }[];

    return {
      correctCount,
      wrongCount,
      timeoutCount,
      totalScore,
      totalSpeedBonus,
      maxPossibleBase,
      accuracy,
      avgTime,
      bloomStats,
    };
  }, [records, selectedQuestions, isRtl]);

  const totalConfiguredMinutes = Math.max(
    1,
    Math.ceil(
      selectedQuestions.reduce((s, q) => s + (q.timeLimitSeconds || defaultTimer), 0) / 60
    )
  );
  const totalConfiguredPoints = selectedQuestions.reduce((s, q) => s + q.points, 0);

  // =========================================================================
  // STAGE 2: LIVE TIMED INTERACTIVE COMPETITION RUNNER
  // =========================================================================
  if (stage === 'play' && activeQuestion) {
    const liveScore = records.reduce((s, r) => s + r.pointsAwarded, 0);
    const lastRecord = questionLocked ? records[records.length - 1] : null;

    return (
      <div dir={isRtl ? 'rtl' : 'ltr'} className="space-y-5">
        {/* Live Competition HUD Bar */}
        <div className="bg-[#0B1F3A] text-white rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-0.5 min-w-0">
              <p className="text-xs font-semibold text-[#D8BA75] truncate">{title}</p>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300 tabular-nums">
                <span className="font-bold text-white">
                  {isRtl
                    ? `السؤال ${currentIndex + 1} من ${selectedQuestions.length}`
                    : `Question ${currentIndex + 1} of ${selectedQuestions.length}`}
                </span>
                <span aria-hidden="true">·</span>
                <span>{getBloomLabel(activeQuestion.bloomLevel, lang)}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {activeQuestion.points} {isRtl ? 'نقطة' : 'pts'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {/* Live Score & Streak */}
              <div className="flex items-center gap-4 px-3.5 py-2 rounded-lg bg-white/10 text-xs tabular-nums">
                <div className="flex items-center gap-1.5">
                  <Trophy className="w-4 h-4 text-[#D8BA75]" />
                  <span className="font-extrabold text-white">{liveScore}</span>
                </div>
                {streak >= 2 && (
                  <div className="flex items-center gap-1 text-[#D8BA75] font-bold">
                    <Flame className="w-3.5 h-3.5" />
                    <span>×{streak}</span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setSoundEnabled((s) => !s)}
                className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
                title={soundEnabled ? (isRtl ? 'كتم الصوت' : 'Mute') : isRtl ? 'تفعيل الصوت' : 'Unmute'}
              >
                {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={() => setStage('build')}
                className="px-3 py-2 rounded-lg border border-white/25 text-xs font-bold text-white hover:bg-white/10 whitespace-nowrap"
              >
                {isRtl ? 'إنهاء والعودة' : 'Exit'}
              </button>
            </div>
          </div>

          {/* Real-Time Countdown Timer Module (Dark HUD Surface) */}
          <QuizArenaCountdownTimer
            remainingMs={remainingMs}
            totalMs={totalMs}
            paused={timerPaused}
            locked={questionLocked}
            timedOut={lastTimedOut}
            lang={lang}
            surface="dark"
            onTogglePause={() => setTimerPaused((p) => !p)}
            onAddTime={handleAddRunnerTime}
            onResetTimer={handleResetRunnerTimer}
          />
        </div>

        {/* Question & Multiple-Choice Options Stage */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-500">
              {getBloomLabel(activeQuestion.bloomLevel, lang)} ·{' '}
              {getDifficultyLabel(activeQuestion.difficulty, lang)}
            </p>
            <h2 className="text-xl sm:text-2xl font-extrabold text-[#0B1F3A] leading-snug max-w-3xl">
              {activeQuestion.question}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {activeQuestion.options.map((opt, oi) => {
              const isSelected = pickedOption === oi;
              const isCorrectOpt = oi === activeQuestion.correctIndex;

              let btnStyle =
                'border-slate-200 bg-[#F7F9FC] text-[#0B1F3A] hover:border-[#0B1F3A] hover:bg-white';
              let badgeStyle = 'bg-white border border-slate-200 text-[#0B1F3A]';

              if (questionLocked) {
                if (isCorrectOpt) {
                  btnStyle = 'border-emerald-600 bg-emerald-50 text-emerald-950';
                  badgeStyle = 'bg-emerald-600 text-white border-emerald-600';
                } else if (isSelected && !isCorrectOpt) {
                  btnStyle = 'border-red-500 bg-red-50 text-red-950';
                  badgeStyle = 'bg-red-600 text-white border-red-600';
                } else {
                  btnStyle = 'border-slate-200 bg-slate-50 text-slate-400 opacity-70';
                }
              }

              return (
                <button
                  key={oi}
                  type="button"
                  disabled={questionLocked}
                  onClick={() => finalizeCurrentQuestion(oi, false)}
                  className={`w-full text-start p-4 rounded-xl border-2 transition-all flex items-center gap-3.5 min-h-[60px] ${btnStyle}`}
                >
                  <span
                    className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm font-extrabold shrink-0 ${badgeStyle}`}
                  >
                    {letters[oi] || oi + 1}
                  </span>
                  <span className="text-sm sm:text-base font-bold flex-1 leading-snug">{opt}</span>
                  {questionLocked && isCorrectOpt && (
                    <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
                  )}
                  {questionLocked && isSelected && !isCorrectOpt && (
                    <XCircle className="w-5 h-5 text-red-600 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Immediate Formative Feedback Panel */}
          {questionLocked && lastRecord && (
            <div
              className={`rounded-xl border p-5 space-y-3 ${
                lastRecord.isCorrect
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  : lastRecord.timedOut
                  ? 'bg-amber-50 border-amber-200 text-amber-950'
                  : 'bg-red-50 border-red-200 text-red-950'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 font-extrabold text-sm">
                  {lastRecord.isCorrect ? (
                    <>
                      <CheckCircle2 className="w-5 h-5 text-emerald-700" />
                      <span>{isRtl ? 'إجابة صحيحة! أحسنت' : 'Correct Answer!'}</span>
                    </>
                  ) : lastRecord.timedOut ? (
                    <>
                      <Clock className="w-5 h-5 text-amber-700" />
                      <span>{isRtl ? 'انتهى الوقت المحدد للسؤال' : 'Time Expired'}</span>
                    </>
                  ) : (
                    <>
                      <XCircle className="w-5 h-5 text-red-700" />
                      <span>{isRtl ? 'إجابة غير صحيحة — راجع الإجابة النموذجية' : 'Incorrect Answer'}</span>
                    </>
                  )}
                </div>

                {lastRecord.isCorrect && (
                  <span className="text-xs font-extrabold font-mono-num text-emerald-800">
                    +{lastRecord.pointsAwarded} {isRtl ? 'نقطة' : 'pts'}
                    {lastRecord.speedBonus > 0
                      ? isRtl
                        ? ` (منها +${lastRecord.speedBonus} مكافأة سرعة)`
                        : ` (+${lastRecord.speedBonus} speed bonus)`
                      : ''}
                  </span>
                )}
              </div>

              {showInstantFeedback && (
                <div className="space-y-1 text-xs sm:text-sm leading-relaxed">
                  {!lastRecord.isCorrect && (
                    <p className="font-bold">
                      {isRtl ? 'الإجابة الصحيحة: ' : 'Correct option: '}
                      {activeQuestion.options[activeQuestion.correctIndex]}
                    </p>
                  )}
                  {activeQuestion.feedback && <p>{activeQuestion.feedback}</p>}
                </div>
              )}

              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={goNextQuestion}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-extrabold hover:bg-[#132C4E] whitespace-nowrap"
                >
                  <span>
                    {currentIndex + 1 >= selectedQuestions.length
                      ? isRtl
                        ? 'عرض النتائج النهائية'
                        : 'View Final Results'
                      : isRtl
                      ? 'السؤال التالي'
                      : 'Next Question'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // STAGE 3: FINAL RESULTS & BLOOM MASTERY REPORT
  // =========================================================================
  if (stage === 'results') {
    const masteryLabel =
      resultsSummary.accuracy >= 85
        ? isRtl
          ? 'إتقان متميّز'
          : 'Outstanding Mastery'
        : resultsSummary.accuracy >= 70
        ? isRtl
          ? 'أداء جيّد جدًا'
          : 'Strong Performance'
        : resultsSummary.accuracy >= 50
        ? isRtl
          ? 'تقدّم مقبول — يحتاج تعزيزًا'
          : 'Developing — Review Key Gaps'
        : isRtl
        ? 'يحتاج إلى مراجعة وإعادة تدريب'
        : 'Needs Targeted Review';

    return (
      <div dir={isRtl ? 'rtl' : 'ltr'} className="space-y-6">
        {/* Final Score Hero Banner */}
        <section className="bg-[#0B1F3A] text-white rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[#D8BA75]">
                {isRtl ? 'التقرير الختامي للمسابقة التفاعلية' : 'Final Interactive Competition Results'}
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold">{title}</h2>
              <p className="text-sm text-slate-200 font-semibold">{masteryLabel}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={startCompetition}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#C6A253] text-[#0B1F3A] text-xs font-extrabold hover:bg-[#D8BA75] whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{isRtl ? 'إعادة تشغيل المسابقة' : 'Replay Competition'}</span>
              </button>
              <button
                type="button"
                onClick={handleSaveCompetition}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-white/15 border border-white/25 text-white text-xs font-bold hover:bg-white/25 whitespace-nowrap"
              >
                <Save className="w-4 h-4 text-[#D8BA75]" />
                <span>{isRtl ? 'حفظ في مشروع الدرس' : 'Save to Lesson'}</span>
              </button>
              {onExportOfficialPdf && (
                <button
                  type="button"
                  onClick={() => onExportOfficialPdf(buildElectronicCompetitionPayload())}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#14532D] border border-emerald-400/40 text-white text-xs font-extrabold hover:bg-[#166534] whitespace-nowrap"
                >
                  <Printer className="w-4 h-4 text-[#E5C97B]" />
                  <span>{isRtl ? 'تصدير PDF الرسمي والباريم' : 'Official PDF & Barème'}</span>
                </button>
              )}
              {onExportOfficialWord && (
                <button
                  type="button"
                  onClick={() => onExportOfficialWord(buildElectronicCompetitionPayload())}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#1B3F72] border border-[#E5C97B]/50 text-white text-xs font-extrabold hover:bg-[#143058] whitespace-nowrap"
                >
                  <FileText className="w-4 h-4 text-[#F3DFA6]" />
                  <span>{isRtl ? 'تصدير Word الرسمي والباريم' : 'Official Word & Barème'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setStage('build')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-white/25 text-white text-xs font-bold hover:bg-white/10 whitespace-nowrap"
              >
                <Edit3 className="w-4 h-4" />
                <span>{isRtl ? 'تعديل الأسئلة' : 'Edit Questions'}</span>
              </button>
            </div>
          </div>

          {/* 4-Column Quantitative KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-white/15">
            <div className="p-4 rounded-xl bg-white/10">
              <p className="text-xs text-slate-300">{isRtl ? 'إجمالي النقاط' : 'Total Score'}</p>
              <p className="text-2xl sm:text-3xl font-extrabold font-mono-num text-[#E5C97B] mt-1">
                {resultsSummary.totalScore}
              </p>
              {resultsSummary.totalSpeedBonus > 0 && (
                <p className="text-[11px] text-slate-300 mt-0.5 tabular-nums">
                  {isRtl
                    ? `شامل +${resultsSummary.totalSpeedBonus} سرعة`
                    : `Includes +${resultsSummary.totalSpeedBonus} speed`}
                </p>
              )}
            </div>

            <div className="p-4 rounded-xl bg-white/10">
              <p className="text-xs text-slate-300">{isRtl ? 'نسبة الإتقان' : 'Accuracy'}</p>
              <p className="text-2xl sm:text-3xl font-extrabold font-mono-num text-white mt-1">
                {resultsSummary.accuracy}%
              </p>
              <p className="text-[11px] text-slate-300 mt-0.5 tabular-nums">
                {isRtl
                  ? `${resultsSummary.correctCount} صحيح من ${records.length}`
                  : `${resultsSummary.correctCount} of ${records.length} correct`}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-white/10">
              <p className="text-xs text-slate-300">{isRtl ? 'متوسط زمن الإجابة' : 'Avg. Response Time'}</p>
              <p className="text-2xl sm:text-3xl font-extrabold font-mono-num text-white mt-1">
                {resultsSummary.avgTime}
                <span className="text-sm font-semibold ms-1">{isRtl ? 'ث' : 's'}</span>
              </p>
              <p className="text-[11px] text-slate-300 mt-0.5 tabular-nums">
                {isRtl
                  ? `انتهى الوقت: ${resultsSummary.timeoutCount}`
                  : `Timeouts: ${resultsSummary.timeoutCount}`}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-white/10">
              <p className="text-xs text-slate-300">{isRtl ? 'أطول سلسلة صحيحة' : 'Best Streak'}</p>
              <p className="text-2xl sm:text-3xl font-extrabold font-mono-num text-white mt-1">
                {bestStreak}
              </p>
              <p className="text-[11px] text-slate-300 mt-0.5 tabular-nums">
                {isRtl
                  ? `أخطاء: ${resultsSummary.wrongCount}`
                  : `Incorrect: ${resultsSummary.wrongCount}`}
              </p>
            </div>
          </div>
        </section>

        {savedNotice && (
          <div className="px-4 py-3 rounded-xl bg-[#FDF9EF] border border-[#C6A253]/50 text-xs font-bold text-[#0B1F3A]">
            {savedNotice}
          </div>
        )}

        {/* Bloom's Taxonomy Mastery Breakdown */}
        {resultsSummary.bloomStats.length > 0 && (
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-[#0B1F3A]">
                  {isRtl ? 'تحليل الإتقان وفق مستويات بلوم المعرفية' : "Mastery Breakdown by Bloom's Taxonomy"}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isRtl
                    ? 'يوضح الأداء المعرفي للطلبة عبر المهارات التي شملتها المسابقة.'
                    : 'Highlights cognitive strengths and areas needing reinforcement.'}
                </p>
              </div>
              <Award className="w-5 h-5 text-[#A58032]" />
            </div>

            <div className="space-y-3">
              {resultsSummary.bloomStats.map((b) => (
                <div key={b.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#0B1F3A]">{b.label}</span>
                    <span className="font-mono-num text-slate-600">
                      {b.correct} / {b.total} ({b.pct}%)
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${b.pct}%`, backgroundColor: b.color }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Detailed Question-by-Question Review */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="text-sm font-extrabold text-[#0B1F3A]">
            {isRtl ? 'مراجعة تفصيلية للأسئلة والتغذية الراجعة' : 'Question-by-Question Review'}
          </h3>
          <div className="divide-y divide-slate-100">
            {records.map((rec, idx) => (
              <div key={rec.questionId + idx} className={idx > 0 ? 'pt-4 pb-3 space-y-2' : 'pb-3 space-y-2'}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    {rec.isCorrect ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : rec.timedOut ? (
                      <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-red-600 shrink-0" />
                    )}
                    <span className="font-bold text-[#0B1F3A]">
                      {idx + 1}. {rec.question}
                    </span>
                  </div>
                  <span className="text-xs font-mono-num text-slate-500">
                    {rec.timeSpentSeconds}
                    {isRtl ? ' ث' : 's'} · +{rec.pointsAwarded} {isRtl ? 'نقطة' : 'pts'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs ps-6">
                  {rec.selectedIndex !== null && !rec.isCorrect && (
                    <span className="text-red-700">
                      {isRtl ? 'إجابة الطالب: ' : 'Selected: '}
                      {rec.options[rec.selectedIndex]}
                    </span>
                  )}
                  <span className="text-emerald-800 font-semibold">
                    {isRtl ? 'الإجابة الصحيحة: ' : 'Correct: '}
                    {rec.options[rec.correctIndex]}
                  </span>
                </div>
                {rec.feedback && (
                  <p className="text-xs text-slate-600 ps-6 leading-relaxed">{rec.feedback}</p>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    );
  }

  // =========================================================================
  // STAGE 1: INTERACTIVE COMPETITION BUILDER (FULL COMPETITION + IN-LESSON FORMATIVE QUIZZES)
  // =========================================================================
  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="space-y-6">
      {/* Sub-Mode Switcher: End-of-Lesson Competition vs. In-Lesson Formative Quizzes */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setBuilderSection('competition')}
          className={`flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-extrabold transition-colors whitespace-nowrap ${
            builderSection === 'competition'
              ? 'bg-[#0B1F3A] text-white'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Trophy className="w-4 h-4 text-[#E5C97B]" />
          <span>
            {isRtl ? 'المسابقة التفاعلية الشاملة' : 'Full Interactive Competition'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setBuilderSection('formative')}
          className={`flex-1 min-w-[220px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-extrabold transition-colors whitespace-nowrap ${
            builderSection === 'formative'
              ? 'bg-[#0B1F3A] text-white'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <ListChecks className="w-4 h-4 text-[#E5C97B]" />
          <span>
            {isRtl
              ? 'اختبارات قصيرة تكوينية خلال الدرس (أقران / جماعي)'
              : 'In-Lesson Formative Quizzes (Peer / Group)'}
          </span>
          {formativeCheckpoints.length > 0 && (
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-mono-num font-extrabold ${
                builderSection === 'formative'
                  ? 'bg-[#C6A253] text-[#0B1F3A]'
                  : 'bg-[#F8F3E6] text-[#A58032]'
              }`}
            >
              {formativeCheckpoints.length}
            </span>
          )}
        </button>
      </div>

      {builderSection === 'formative' ? (
        <>
          {savedNotice && (
            <div className="px-4 py-3 rounded-xl bg-[#FDF9EF] border border-[#C6A253]/50 text-xs font-bold text-[#0B1F3A] flex flex-wrap items-center justify-between gap-2">
              <span>{savedNotice}</span>
            </div>
          )}
          <FormativeQuizzesBuilderPanel
            project={project}
            lang={lang}
            bankPool={bankPool}
            checkpoints={formativeCheckpoints}
            onSaveCheckpoints={handleSaveFormativeCheckpoints}
          />
        </>
      ) : (
        <>
      {/* Header Summary Strip */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="font-bold text-[#A58032]">
              {isRtl ? 'منشئ المسابقة التفاعلية من بنك الأسئلة' : 'Interactive Competition Builder'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">
              {selectedQuestions.length} {isRtl ? 'أسئلة مختارة' : 'selected'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">
              {totalConfiguredPoints} {isRtl ? 'نقطة' : 'pts'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">
              ~{totalConfiguredMinutes} {isRtl ? 'دقيقة' : 'min'}
            </span>
          </div>
          <p className="text-xs text-slate-600">
            {isRtl
              ? 'اختر الأسئلة من بنك الأسئلة، خصّص المؤقت الزمني والخيارات المتعددة والتغذية الراجعة الفورية، ثم شغّل المسابقة مباشرة.'
              : 'Pick questions from the Question Bank, configure timers, multiple-choice options, and instant feedback, then launch live.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={selectedQuestions.length === 0}
            onClick={handleSaveCompetition}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-bold text-[#0B1F3A] hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5 text-[#A58032]" />
            <span>{isRtl ? 'حفظ في مشروع الدرس' : 'Save to Lesson'}</span>
          </button>

          {onExportOfficialPdf && (
            <button
              type="button"
              disabled={selectedQuestions.length === 0}
              onClick={() => onExportOfficialPdf(buildElectronicCompetitionPayload())}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#14532D] text-white text-xs font-extrabold hover:bg-[#0F3F22] disabled:opacity-40 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5 text-[#E5C97B]" />
              <span>{isRtl ? 'تصدير PDF الرسمي والباريم' : 'Official PDF & Barème'}</span>
            </button>
          )}

          {onExportOfficialWord && (
            <button
              type="button"
              disabled={selectedQuestions.length === 0}
              onClick={() => onExportOfficialWord(buildElectronicCompetitionPayload())}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1B3F72] border border-[#E5C97B]/50 text-white text-xs font-extrabold hover:bg-[#143058] disabled:opacity-40 whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5 text-[#F3DFA6]" />
              <span>{isRtl ? 'تصدير Word الرسمي والباريم' : 'Official Word & Barème'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={selectedQuestions.length === 0}
            onClick={startCompetition}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-extrabold hover:bg-[#132C4E] disabled:opacity-40 whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5 text-[#E5C97B]" />
            <span>{isRtl ? 'تشغيل المسابقة الآن' : 'Launch Competition'}</span>
          </button>
        </div>
      </section>

      {savedNotice && (
        <div className="px-4 py-3 rounded-xl bg-[#FDF9EF] border border-[#C6A253]/50 text-xs font-bold text-[#0B1F3A] flex flex-wrap items-center justify-between gap-2">
          <span>{savedNotice}</span>
          {onSwitchToStudio && (
            <button
              type="button"
              onClick={onSwitchToStudio}
              className="text-[#A58032] hover:text-[#0B1F3A] underline font-extrabold"
            >
              {isRtl ? 'فتح في استوديو النماذج المتقدمة' : 'Open in Advanced Studio'}
            </button>
          )}
        </div>
      )}

      {/* Two-Zone Split Workspace: Left/Start = Question Bank Picker, Right/End = Curated Competition Formatter */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* ZONE 1 (7 cols): Question Bank Picker */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-extrabold text-[#0B1F3A]">
                {isRtl ? '01. اختيار الأسئلة من بنك الأسئلة' : '01. Select Questions from Question Bank'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 font-mono-num">
                {isRtl
                  ? `متاح ${filteredPool.length} سؤالاً مطابقًا للتصفية`
                  : `${filteredPool.length} matching questions available`}
              </p>
            </div>

            {allProjects && allProjects.length > 1 && (
              <div className="flex items-center p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setBankScope('current')}
                  className={`px-3 py-1 rounded-md text-xs font-bold whitespace-nowrap transition-colors ${
                    bankScope === 'current'
                      ? 'bg-white text-[#0B1F3A] shadow-xs'
                      : 'text-slate-600 hover:text-[#0B1F3A]'
                  }`}
                >
                  {isRtl ? 'هذا الدرس' : 'This Lesson'}
                </button>
                <button
                  type="button"
                  onClick={() => setBankScope('all')}
                  className={`px-3 py-1 rounded-md text-xs font-bold whitespace-nowrap transition-colors ${
                    bankScope === 'all'
                      ? 'bg-white text-[#0B1F3A] shadow-xs'
                      : 'text-slate-600 hover:text-[#0B1F3A]'
                  }`}
                >
                  {isRtl ? `كل الدروس (${allProjects.length})` : `All Lessons (${allProjects.length})`}
                </button>
              </div>
            )}
          </div>

          {/* Filters Row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isRtl ? 'ابحث في نص السؤال...' : 'Search questions...'}
                className="w-full ps-8 pe-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-[#0B1F3A]"
              />
            </div>

            <select
              value={bloomFilter}
              onChange={(e) => setBloomFilter(e.target.value as 'all' | BloomLevelKey)}
              aria-label={isRtl ? 'تصفية حسب مستوى بلوم' : 'Filter by Bloom level'}
              className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#0B1F3A]"
            >
              <option value="all">{isRtl ? 'كل مستويات بلوم' : 'All Bloom Levels'}</option>
              {BLOOM_LEVELS_META.map((lvl) => (
                <option key={lvl.key} value={lvl.key}>
                  {isRtl ? lvl.labelAr : lvl.labelEn}
                </option>
              ))}
            </select>

            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | QuestionBankItem['type'])}
              aria-label={isRtl ? 'تصفية حسب نوع السؤال' : 'Filter by question type'}
              className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#0B1F3A]"
            >
              <option value="all">{isRtl ? 'كل الأنواع' : 'All Types'}</option>
              <option value="mcq">{isRtl ? 'اختيار من متعدد' : 'Multiple Choice'}</option>
              <option value="true_false">{isRtl ? 'صواب وخطأ' : 'True / False'}</option>
              <option value="fill_blank">{isRtl ? 'إكمال فراغ' : 'Fill in Blank'}</option>
              <option value="short_answer">{isRtl ? 'إجابة قصيرة' : 'Short Answer'}</option>
            </select>
          </div>

          {/* Differentiated Difficulty Filter Bar (Easy / Medium / Advanced) */}
          <DifficultyFilterBar
            value={difficultyFilter}
            onChange={setDifficultyFilter}
            counts={difficultyCounts}
            lang={lang}
            compact
          />

          <div className="flex items-center justify-between gap-2 text-xs">
            <button
              type="button"
              onClick={selectAllFiltered}
              className="font-bold text-[#0B1F3A] hover:text-[#A58032] transition-colors"
            >
              {isRtl ? '+ إضافة جميع الأسئلة الظاهرة' : '+ Select all visible'}
            </button>
            <button
              type="button"
              onClick={addCustomQuestion}
              className="inline-flex items-center gap-1 font-bold text-[#A58032] hover:text-[#0B1F3A] transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isRtl ? 'إضافة سؤال يدوي جديد' : 'Add custom question'}</span>
            </button>
          </div>

          {/* Bank Question List */}
          {filteredPool.length === 0 ? (
            <div className="py-10 text-center space-y-2 border border-dashed border-slate-200 rounded-xl">
              <Layers className="w-6 h-6 text-slate-400 mx-auto" />
              <p className="text-xs font-semibold text-slate-600">
                {isRtl
                  ? 'لا توجد أسئلة مطابقة في بنك الأسئلة حاليًا. يمكنك تعديل التصفية أو إضافة سؤال يدوي.'
                  : 'No matching questions found in the Question Bank. Adjust filters or add a custom question.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[640px] overflow-y-auto pe-1">
              {filteredPool.map((item) => {
                const picked = selectedUidSet.has(item.uid);
                return (
                  <button
                    key={item.uid}
                    type="button"
                    onClick={() => togglePickItem(item)}
                    className={`w-full text-start p-3.5 rounded-xl border transition-colors flex items-start gap-3 ${
                      picked
                        ? 'border-[#0B1F3A] bg-[#F7F9FC]'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 mt-0.5 rounded border flex items-center justify-center shrink-0 ${
                        picked
                          ? 'bg-[#0B1F3A] border-[#0B1F3A] text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {picked && <Check className="w-3.5 h-3.5" />}
                    </span>

                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-[11px] text-slate-500">
                        <span className="font-bold text-[#0B1F3A]">
                          {getBloomLabel(item.bloomLevel, lang)}
                        </span>
                        {' · '}
                        <span>{getDifficultyLabel(item.difficulty, lang)}</span>
                        {bankScope === 'all' && (
                          <>
                            {' · '}
                            <span className="text-[#A58032] font-semibold">{item.projectTitle}</span>
                          </>
                        )}
                      </p>
                      <p className="text-xs sm:text-sm font-bold text-[#0B1F3A] leading-snug">
                        {item.question}
                      </p>
                      <p className="text-[11px] text-emerald-800 font-semibold">
                        {isRtl ? 'الإجابة الصحيحة: ' : 'Answer: '}
                        {item.options[item.correctIndex]}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* ZONE 2 (5 cols): Competition Configuration & Curated Queue */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="pb-3 border-b border-slate-100">
            <h3 className="text-sm font-extrabold text-[#0B1F3A]">
              {isRtl ? '02. تنسيق المسابقة والمؤقت والتغذية الراجعة' : '02. Competition Format, Timer & Feedback'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {isRtl
                ? 'اضبط الإعدادات العامة أو افتح أي سؤال مختار لتعديل خياراته وتوقيته.'
                : 'Configure global settings or expand any selected question to edit options and feedback.'}
            </p>
          </div>

          {/* Title + Timer + Points Settings */}
          <div className="space-y-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                {isRtl ? 'عنوان المسابقة الإلكترونية' : 'Competition Title'}
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-bold text-[#0B1F3A] focus:outline-none focus:border-[#0B1F3A]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  {isRtl ? `المؤقت الافتراضي (${defaultTimer} ثانية)` : `Default Timer (${defaultTimer}s)`}
                </label>
                <select
                  value={defaultTimer}
                  onChange={(e) => setDefaultTimer(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-bold text-[#0B1F3A] font-mono-num"
                >
                  {[15, 20, 25, 30, 45, 60, 90].map((sec) => (
                    <option key={sec} value={sec}>
                      {sec} {isRtl ? 'ثانية' : 'seconds'}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  {isRtl ? 'النقاط لكل سؤال' : 'Points per Question'}
                </label>
                <select
                  value={defaultPoints}
                  onChange={(e) => setDefaultPoints(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-bold text-[#0B1F3A] font-mono-num"
                >
                  {[50, 100, 150, 200, 250].map((pts) => (
                    <option key={pts} value={pts}>
                      {pts} {isRtl ? 'نقطة' : 'pts'}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Toggles */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 text-xs">
              <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showInstantFeedback}
                  onChange={(e) => setShowInstantFeedback(e.target.checked)}
                  className="rounded border-slate-300 accent-[#0B1F3A]"
                />
                <span>{isRtl ? 'تغذية راجعة فورية' : 'Instant feedback'}</span>
              </label>
              <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableSpeedBonus}
                  onChange={(e) => setEnableSpeedBonus(e.target.checked)}
                  className="rounded border-slate-300 accent-[#0B1F3A]"
                />
                <span>{isRtl ? 'مكافأة السرعة' : 'Speed bonus'}</span>
              </label>
              <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={soundEnabled}
                  onChange={(e) => setSoundEnabled(e.target.checked)}
                  className="rounded border-slate-300 accent-[#0B1F3A]"
                />
                <span>{isRtl ? 'مؤثرات صوتية' : 'Sound chimes'}</span>
              </label>
            </div>

            {selectedQuestions.length > 0 && (
              <button
                type="button"
                onClick={applyGlobalTimerAndPoints}
                className="text-[11px] font-bold text-[#A58032] hover:text-[#0B1F3A] transition-colors"
              >
                {isRtl
                  ? 'تعميم المؤقت والنقاط الافتراضية على جميع الأسئلة المختارة'
                  : 'Apply default timer & points to all selected questions'}
              </button>
            )}
          </div>

          {/* Curated Selected Queue */}
          <div className="space-y-2.5 pt-3 border-t border-slate-100">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-[#0B1F3A]">
                {isRtl
                  ? `قائمة أسئلة المسابقة (${selectedQuestions.length})`
                  : `Competition Queue (${selectedQuestions.length})`}
              </span>
              {selectedQuestions.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedQuestions([])}
                  className="text-[11px] font-semibold text-red-600 hover:underline"
                >
                  {isRtl ? 'تفريغ القائمة' : 'Clear all'}
                </button>
              )}
            </div>

            {selectedQuestions.length === 0 ? (
              <div className="p-6 text-center rounded-xl bg-[#F7F9FC] border border-dashed border-slate-200 space-y-1.5">
                <Sparkles className="w-5 h-5 text-[#A58032] mx-auto" />
                <p className="text-xs font-semibold text-slate-600">
                  {isRtl
                    ? 'اختر سؤالاً واحدًا على الأقل من بنك الأسئلة لبدء تنسيق المسابقة.'
                    : 'Pick at least one question from the Question Bank to assemble your competition.'}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[430px] overflow-y-auto pe-1">
                {selectedQuestions.map((q, idx) => {
                  const isEditing = editingId === q.id;
                  return (
                    <div
                      key={q.id}
                      className="rounded-xl border border-slate-200 bg-[#F7F9FC] p-3 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-[#0B1F3A] leading-snug">
                            <span className="font-mono-num text-[#A58032] me-1">{idx + 1}.</span>
                            {q.question}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 mt-1.5">
                            <p className="text-[11px] text-slate-500 font-mono-num">
                              {q.timeLimitSeconds}
                              {isRtl ? ' ث' : 's'} · {q.points} {isRtl ? 'نقطة' : 'pts'} ·{' '}
                              {q.options.length} {isRtl ? 'خيارات' : 'options'}
                            </p>
                            <QuestionDifficultySelector
                              value={q.difficulty}
                              onChange={(next) => updateConfigured(q.id, { difficulty: next })}
                              lang={lang}
                              size="xs"
                            />
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => moveSelected(idx, -1)}
                            disabled={idx === 0}
                            className="p-1 rounded hover:bg-white text-slate-500 disabled:opacity-30"
                            title={isRtl ? 'أعلى' : 'Move up'}
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveSelected(idx, 1)}
                            disabled={idx === selectedQuestions.length - 1}
                            className="p-1 rounded hover:bg-white text-slate-500 disabled:opacity-30"
                            title={isRtl ? 'أسفل' : 'Move down'}
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(isEditing ? null : q.id)}
                            className={`p-1 rounded transition-colors ${
                              isEditing
                                ? 'bg-[#0B1F3A] text-white'
                                : 'hover:bg-white text-[#0B1F3A]'
                            }`}
                            title={isRtl ? 'تعديل الخيارات والتغذية الراجعة' : 'Edit options & feedback'}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedQuestions((prev) => prev.filter((item) => item.id !== q.id))
                            }
                            className="p-1 rounded hover:bg-red-50 text-slate-400 hover:text-red-600"
                            title={isRtl ? 'إزالة' : 'Remove'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Inline Question Formatter Drawer */}
                      {isEditing && (
                        <div className="pt-2.5 border-t border-slate-200 space-y-2.5 bg-white p-3 rounded-lg">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 mb-1">
                              {isRtl ? 'نص السؤال' : 'Question Prompt'}
                            </label>
                            <textarea
                              rows={2}
                              value={q.question}
                              onChange={(e) =>
                                updateConfigured(q.id, { question: e.target.value })
                              }
                              className="w-full px-2.5 py-1.5 rounded border border-slate-200 text-xs text-[#0B1F3A]"
                            />
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                                {isRtl ? 'المؤقت (ثانية)' : 'Timer (sec)'}
                              </label>
                              <input
                                type="number"
                                min={10}
                                max={180}
                                value={q.timeLimitSeconds}
                                onChange={(e) =>
                                  updateConfigured(q.id, {
                                    timeLimitSeconds: Math.max(10, Number(e.target.value) || 30),
                                  })
                                }
                                className="w-full px-2.5 py-1.5 rounded border border-slate-200 text-xs font-mono-num"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                                {isRtl ? 'النقاط' : 'Points'}
                              </label>
                              <input
                                type="number"
                                min={10}
                                max={1000}
                                step={10}
                                value={q.points}
                                onChange={(e) =>
                                  updateConfigured(q.id, {
                                    points: Math.max(10, Number(e.target.value) || 100),
                                  })
                                }
                                className="w-full px-2.5 py-1.5 rounded border border-slate-200 text-xs font-mono-num"
                              />
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                            <span className="text-[11px] font-bold text-slate-600">
                              {isRtl ? 'مستوى الصعوبة' : 'Difficulty Level'}
                            </span>
                            <QuestionDifficultySelector
                              value={q.difficulty}
                              onChange={(next) => updateConfigured(q.id, { difficulty: next })}
                              lang={lang}
                              size="sm"
                            />
                          </div>

                          <div className="space-y-1.5">
                            <label className="block text-[11px] font-bold text-slate-600">
                              {isRtl
                                ? 'الخيارات المتعددة (حدّد الدائرة بجانب الإجابة الصحيحة):'
                                : 'Multiple-choice options (select the correct answer):'}
                            </label>
                            {q.options.map((opt, oi) => (
                              <div key={oi} className="flex items-center gap-2">
                                <input
                                  type="radio"
                                  name={`correct_${q.id}`}
                                  checked={q.correctIndex === oi}
                                  onChange={() => updateConfigured(q.id, { correctIndex: oi })}
                                  className="accent-emerald-700"
                                  aria-label={`Option ${oi + 1} is correct`}
                                />
                                <input
                                  type="text"
                                  value={opt}
                                  onChange={(e) => {
                                    const nextOpts = [...q.options];
                                    nextOpts[oi] = e.target.value;
                                    updateConfigured(q.id, { options: nextOpts });
                                  }}
                                  className="flex-1 px-2.5 py-1 rounded border border-slate-200 text-xs text-[#0B1F3A]"
                                />
                                {q.options.length > 2 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const nextOpts = q.options.filter((_, idxOpt) => idxOpt !== oi);
                                      const nextCorrect =
                                        q.correctIndex === oi
                                          ? 0
                                          : q.correctIndex > oi
                                          ? q.correctIndex - 1
                                          : q.correctIndex;
                                      updateConfigured(q.id, {
                                        options: nextOpts,
                                        correctIndex: nextCorrect,
                                      });
                                    }}
                                    className="text-slate-400 hover:text-red-600 p-0.5"
                                    title={isRtl ? 'حذف الخيار' : 'Remove option'}
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            ))}
                            {q.options.length < 6 && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateConfigured(q.id, {
                                    options: [
                                      ...q.options,
                                      isRtl ? `خيار ${q.options.length + 1}` : `Option ${q.options.length + 1}`,
                                    ],
                                  })
                                }
                                className="text-[11px] font-bold text-[#A58032] hover:text-[#0B1F3A]"
                              >
                                {isRtl ? '+ إضافة خيار' : '+ Add option'}
                              </button>
                            )}
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-600 mb-1">
                              {isRtl ? 'التغذية الراجعة الفورية' : 'Instant Formative Feedback'}
                            </label>
                            <textarea
                              rows={2}
                              value={q.feedback}
                              onChange={(e) =>
                                updateConfigured(q.id, { feedback: e.target.value })
                              }
                              className="w-full px-2.5 py-1.5 rounded border border-slate-200 text-xs text-slate-700"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>
        </>
      )}
    </div>
  );
};
