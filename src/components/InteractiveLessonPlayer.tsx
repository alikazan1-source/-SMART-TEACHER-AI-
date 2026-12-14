import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Award,
  CheckCircle2,
  Code2,
  Download,
  Eye,
  Link2,
  Loader2,
  Maximize2,
  Minimize2,
  Play,
  RefreshCw,
  RotateCcw,
  Sliders,
  Trophy,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import type {
  FormativeQuizCheckpoint,
  InteractiveEmbeddedResource,
  InteractiveLesson,
  LessonProject,
} from '../types/lesson';
import { buildStandaloneInteractiveHtml, downloadStandaloneHtml } from '../services/htmlExporter';
import { syncOutputsFromApprovedLesson } from '../services/outputSync';
import { hasArabicDeviceVoice, isSpeechSupported, speakText, stopSpeech } from '../services/speechService';
import { apiGenerateLessonAudio } from '../services/apiClient';
import { stripAdaptedTitleSuffix } from '../utils/officialPrepHelper';
import { InteractiveEmbedsSection } from './InteractiveEmbedsSection';
import { FormativeQuizPlayer } from './FormativeQuizPlayer';

interface InteractiveLessonPlayerProps {
  project: LessonProject;
  onUpdateProject?: (updated: LessonProject) => void;
}

export const InteractiveLessonPlayer: React.FC<InteractiveLessonPlayerProps> = ({
  project,
  onUpdateProject,
}) => {
  const lesson = project.interactiveLesson;
  const isRtl = project.language !== 'en';
  const containerRef = useRef<HTMLDivElement>(null);

  const [viewMode, setViewMode] = useState<'play' | 'edit' | 'html_preview'>('play');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [completedChecks, setCompletedChecks] = useState<Record<string, boolean>>({});
  const canSpeak = isSpeechSupported();
  const [slowSpeech, setSlowSpeech] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isLoadingCloudAudio, setIsLoadingCloudAudio] = useState(false);
  const [audioNotice, setAudioNotice] = useState<string | null>(null);
  const lastSpokenTextRef = useRef<string>('');
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const audioCacheRef = useRef<Map<string, string>>(new Map());
  const playbackRequestIdRef = useRef(0);

  const stopAllAudio = React.useCallback(() => {
    playbackRequestIdRef.current += 1;
    stopSpeech();
    if (audioElRef.current) {
      try {
        audioElRef.current.pause();
        audioElRef.current.currentTime = 0;
      } catch {
        // Ignore audio element stop errors
      }
      audioElRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setIsSpeaking(false);
    setIsLoadingCloudAudio(false);
  }, []);

  React.useEffect(() => {
    stopAllAudio();
    setAudioNotice(null);
    return () => stopAllAudio();
  }, [stepIdx, viewMode, stopAllAudio]);

  const playWithCloudTtsFallback = async (text: string, useSlow: boolean, requestId: number) => {
    const cleanText = text.trim().slice(0, 1400);
    if (!cleanText) {
      setIsSpeaking(false);
      return;
    }
    const cacheKey = `${isRtl ? 'ar' : 'en'}:${cleanText}`;
    setIsLoadingCloudAudio(true);
    setAudioNotice(
      isRtl
        ? 'جارٍ تجهيز القراءة الصوتية الواضحة...'
        : 'Preparing clear voice narration...'
    );

    try {
      let dataUrl = audioCacheRef.current.get(cacheKey);
      if (!dataUrl) {
        const res = await apiGenerateLessonAudio({
          text: cleanText,
          mode: 'lesson_summary',
          voiceName: 'Kore',
          language: isRtl ? 'ar' : 'en',
        });
        if (requestId !== playbackRequestIdRef.current) return;
        dataUrl = `data:${res.mimeType || 'audio/wav'};base64,${res.audioBase64}`;
        audioCacheRef.current.set(cacheKey, dataUrl);
      }

      if (requestId !== playbackRequestIdRef.current) return;
      const audio = new Audio(dataUrl);
      audio.playbackRate = useSlow ? 0.76 : 1.0;
      audioElRef.current = audio;
      audio.onended = () => {
        if (requestId !== playbackRequestIdRef.current) return;
        audioElRef.current = null;
        setIsSpeaking(false);
        setIsLoadingCloudAudio(false);
      };
      audio.onerror = () => {
        if (requestId !== playbackRequestIdRef.current) return;
        audioElRef.current = null;
        setIsSpeaking(false);
        setIsLoadingCloudAudio(false);
        setAudioNotice(
          isRtl
            ? 'تعذر تشغيل الصوت على هذا المتصفح. تأكد من عدم كتم صوت الجهاز.'
            : 'Could not play audio on this browser. Please check device volume.'
        );
      };
      setIsLoadingCloudAudio(false);
      setIsSpeaking(true);
      setAudioNotice(null);
      await audio.play();
    } catch {
      if (requestId !== playbackRequestIdRef.current) return;
      setIsLoadingCloudAudio(false);
      setIsSpeaking(false);
      setAudioNotice(
        isRtl
          ? 'لا يتوفر صوت عربي مدمج على هذا الجهاز حاليًا. سجّل الدخول بحسابك أو جرّب متصفحًا يدعم النطق العربي.'
          : 'No local voice is available on this device right now. Sign in or try a browser with TTS support.'
      );
    }
  };

  const startSpeakingText = (text: string, useSlow: boolean) => {
    const cleanText = (text || '').replace(/\s+/g, ' ').trim();
    if (!cleanText) return;

    stopAllAudio();
    const requestId = playbackRequestIdRef.current;
    lastSpokenTextRef.current = cleanText;
    setAudioNotice(null);

    const canUseCloudFallback = !project.isDemoSample && (typeof navigator === 'undefined' || navigator.onLine !== false);

    // If browser has no Web Speech API or lacks an Arabic device voice when reading Arabic, use cloud TTS directly
    if (!canSpeak || (isRtl && !hasArabicDeviceVoice() && canUseCloudFallback)) {
      if (canUseCloudFallback) {
        void playWithCloudTtsFallback(cleanText, useSlow, requestId);
        return;
      }
      if (!canSpeak) {
        setAudioNotice(
          isRtl
            ? 'المتصفح الحالي لا يدعم القراءة الصوتية المباشرة.'
            : 'This browser does not support direct speech playback.'
        );
        return;
      }
    }

    setIsSpeaking(true);
    let fellBack = false;
    const triggerFallback = () => {
      if (fellBack || requestId !== playbackRequestIdRef.current) return;
      fellBack = true;
      if (canUseCloudFallback) {
        void playWithCloudTtsFallback(cleanText, useSlow, requestId);
      } else {
        setIsSpeaking(false);
        setAudioNotice(
          isRtl
            ? 'تعذر تشغيل القراءة الصوتية من المتصفح. تأكد من تفعيل الصوت في الجهاز.'
            : 'Browser voice playback could not start. Please verify device audio settings.'
        );
      }
    };

    const started = speakText(cleanText, isRtl ? 'ar' : 'en', {
      slowForYoung: useSlow,
      rate: useSlow ? 0.68 : 0.98,
      onEnd: () => {
        if (!fellBack && requestId === playbackRequestIdRef.current) {
          setIsSpeaking(false);
        }
      },
      onError: triggerFallback,
      onStalled: triggerFallback,
    });
    if (!started) {
      triggerFallback();
    }
  };

  const handleListen = (text: string, overrideSlow?: boolean) => {
    const useSlow = overrideSlow ?? slowSpeech;
    if ((isSpeaking || isLoadingCloudAudio) && overrideSlow === undefined) {
      stopAllAudio();
      return;
    }
    startSpeakingText(text, useSlow);
  };

  const standaloneHtml = useMemo(
    () => (viewMode === 'html_preview' ? buildStandaloneInteractiveHtml(project) : ''),
    [project, viewMode]
  );

  // Flashcards & Reveal state
  const [flippedCards, setFlippedCards] = useState<Record<string, boolean>>({});
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});

  // Quiz & Activity states
  const [mcqSelected, setMcqSelected] = useState<Record<string, number>>({});
  const [tfSelected, setTfSelected] = useState<Record<string, boolean>>({});
  const [fillInputs, setFillInputs] = useState<Record<string, string>>({});
  const [fillChecked, setFillChecked] = useState<Record<string, boolean>>({});

  // Step ordering state
  const [orderedSteps, setOrderedSteps] = useState<string[]>(() => {
    const items = lesson?.orderingActivity?.correctOrder || [];
    return items.length > 1 ? [...items].reverse() : [...items];
  });
  const [orderResult, setOrderResult] = useState<'idle' | 'correct' | 'wrong'>('idle');

  // Drag-and-drop / click-to-match state
  const shuffledRights = useMemo(() => {
    const pairs = lesson?.dragMatchActivity?.pairs || [];
    return [...pairs].sort((a, b) => a.right.localeCompare(b.right));
  }, [lesson?.dragMatchActivity?.pairs]);
  const [selectedLeftId, setSelectedLeftId] = useState<string | null>(null);
  const [matchedPairs, setMatchedPairs] = useState<Record<string, string>>({});
  const [matchResult, setMatchResult] = useState<'idle' | 'correct' | 'wrong'>('idle');

  // Competition mode state
  const [activeTeam, setActiveTeam] = useState<'A' | 'B'>('A');
  const [teamScores, setTeamScores] = useState({ A: 0, B: 0 });
  const [roundIdx, setRoundIdx] = useState(0);
  const [roundAnswered, setRoundAnswered] = useState<number | null>(null);

  if (!lesson) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500 dark:text-slate-400">
        {isRtl ? 'لا يوجد محتوى درس تفاعلي في هذا المشروع بعد.' : 'No interactive lesson generated yet.'}
      </div>
    );
  }

  const embeddedResources = lesson.embeddedResources || [];
  const openingEmbeds = embeddedResources.filter((item) => item.placement === 'opening');
  const stageOptions = (lesson.stages || []).map((st, idx) => ({
    id: st.id || `stage_${idx}`,
    index: idx,
    title: st.title,
  }));
  const showEmbedsScreen = embeddedResources.length > 0 || Boolean(onUpdateProject);

  const handleUpdateEmbeddedResources = (nextResources: InteractiveEmbeddedResource[]) => {
    if (!onUpdateProject) return;
    onUpdateProject({
      ...project,
      interactiveLesson: {
        ...lesson,
        embeddedResources: nextResources,
      },
    });
  };

  const formativeQuizzes = (project.electronicCompetition?.formativeQuizzes || []).filter(
    (cp) => cp.questions && cp.questions.length > 0
  );

  type LessonScreenItem = {
    id: string;
    title: string;
    stageIndex?: number;
    stageData?: InteractiveLesson['stages'][number];
    formativeData?: FormativeQuizCheckpoint;
  };

  const placedCheckpointIds = new Set<string>();
  const appendFormativeAfter = (targetId: string, list: LessonScreenItem[]) => {
    formativeQuizzes
      .filter((cp) => cp.triggerAfterScreenId === targetId)
      .forEach((cp) => {
        placedCheckpointIds.add(cp.id);
        list.push({
          id: `formative_${cp.id}`,
          title: isRtl ? `تقويم تكويني: ${cp.title}` : `Formative: ${cp.title}`,
          formativeData: cp,
        });
      });
  };

  const screens: LessonScreenItem[] = [];
  screens.push({ id: 'opening', title: isRtl ? 'الافتتاح والأهداف' : 'Opening & Objectives' });
  appendFormativeAfter('opening', screens);

  (lesson.stages || []).forEach((st, idx) => {
    const stageId = `stage_${idx}`;
    screens.push({ id: stageId, title: st.title, stageIndex: idx, stageData: st });
    appendFormativeAfter(stageId, screens);
  });

  screens.push({ id: 'concepts', title: isRtl ? 'خريطة المفاهيم والبطاقات' : 'Concept Map & Cards' });
  appendFormativeAfter('concepts', screens);

  // Append any checkpoint targeting a stage that no longer exists right after concepts
  formativeQuizzes
    .filter((cp) => !placedCheckpointIds.has(cp.id))
    .forEach((cp) => {
      screens.push({
        id: `formative_${cp.id}`,
        title: isRtl ? `تقويم تكويني: ${cp.title}` : `Formative: ${cp.title}`,
        formativeData: cp,
      });
    });

  if (showEmbedsScreen) {
    screens.push({
      id: 'embeds',
      title: isRtl
        ? `الروابط التفاعلية${embeddedResources.length > 0 ? ` (${embeddedResources.length})` : ''}`
        : `Embedded Links${embeddedResources.length > 0 ? ` (${embeddedResources.length})` : ''}`,
    });
  }

  screens.push(
    { id: 'quizzes', title: isRtl ? 'الاختيار من متعدد وصح وخطأ' : 'MCQ & True/False' },
    { id: 'interactive_lab', title: isRtl ? 'إكمال الفراغ والترتيب والمطابقة' : 'Fill, Order & Match' },
    { id: 'competition', title: isRtl ? 'المسابقة الجماعية' : 'Team Competition' },
    { id: 'results', title: isRtl ? 'النتيجة النهائية' : 'Final Summary' }
  );

  const embedsScreenIdx = screens.findIndex((s) => s.id === 'embeds');
  const currentScreen = screens[stepIdx] || screens[0];
  const progressPct = Math.round(((stepIdx + 1) / screens.length) * 100);
  const displayProjectTitle = stripAdaptedTitleSuffix(project.title);

  const getCurrentScreenSpeechText = (): string => {
    if (currentScreen.id === 'opening') {
      const objText = (project.lessonPlan?.objectives || [])
        .slice(0, 4)
        .map((o) => o.text)
        .join('. ');
      return [
        lesson.openingScreen.headline,
        lesson.openingScreen.subtitle,
        lesson.openingScreen.hookQuestion,
        objText ? `${isRtl ? 'أهداف الدرس:' : 'Learning objectives:'} ${objText}` : '',
      ]
        .filter(Boolean)
        .join('. ');
    }
    if (currentScreen.stageData) {
      return [
        currentScreen.stageData.title,
        currentScreen.stageData.body,
        currentScreen.stageData.keyTakeaway,
      ]
        .filter(Boolean)
        .join('. ');
    }
    if (currentScreen.id === 'concepts') {
      const branchesText = (lesson.conceptMap?.branches || [])
        .map((b) => `${b.title}: ${(b.children || []).join('، ')}`)
        .join('. ');
      const cardsText = (lesson.flashcards || [])
        .slice(0, 4)
        .map((c) => `${c.front}: ${c.back}`)
        .join('. ');
      return [lesson.conceptMap?.centerNode, branchesText, cardsText].filter(Boolean).join('. ');
    }
    if (currentScreen.id === 'quizzes') {
      const mcqText = (lesson.mcqQuestions || [])
        .slice(0, 3)
        .map((q, i) => `${isRtl ? `السؤال ${i + 1}:` : `Question ${i + 1}:`} ${q.question}`)
        .join('. ');
      return mcqText || currentScreen.title;
    }
    if (currentScreen.id === 'interactive_lab') {
      const fillText = (lesson.fillBlankQuestions || [])
        .slice(0, 3)
        .map((f) => f.sentenceWithBlank)
        .join('. ');
      return [lesson.orderingActivity?.prompt, fillText].filter(Boolean).join('. ') || currentScreen.title;
    }
    if (currentScreen.id === 'competition') {
      const activeRound = lesson.competitionChallenge?.rounds?.[roundIdx];
      return activeRound?.question || lesson.competitionChallenge?.title || currentScreen.title;
    }
    if (currentScreen.formativeData) {
      const firstQ = currentScreen.formativeData.questions?.[0]?.question || '';
      return [currentScreen.formativeData.title, firstQ].filter(Boolean).join('. ');
    }
    return `${displayProjectTitle}. ${currentScreen.title}`;
  };

  const handleToggleSlowSpeech = () => {
    const nextSlow = !slowSpeech;
    setSlowSpeech(nextSlow);

    // If cloud audio is actively playing, adjust playback rate live immediately
    if (audioElRef.current && isSpeaking) {
      audioElRef.current.playbackRate = nextSlow ? 0.76 : 1.0;
      return;
    }

    // If Web Speech is actively speaking, restart immediately at the new speed
    if (isSpeaking) {
      const activeText = lastSpokenTextRef.current || getCurrentScreenSpeechText();
      startSpeakingText(activeText, nextSlow);
      return;
    }

    // If turning slow reading ON while idle, immediately read the current screen slowly
    if (nextSlow) {
      if (viewMode !== 'play') {
        setViewMode('play');
      }
      startSpeakingText(getCurrentScreenSpeechText(), true);
    }
  };

  const awardOnce = (key: string, isCorrect: boolean, pts = 10) => {
    if (completedChecks[key]) return;
    setCompletedChecks((prev) => ({ ...prev, [key]: true }));
    if (isCorrect) setScore((s) => s + pts);
  };

  const toggleFullscreen = async () => {
    if (!document.fullscreenElement) {
      await containerRef.current?.requestFullscreen?.();
      setIsFullscreen(true);
    } else {
      await document.exitFullscreen?.();
      setIsFullscreen(false);
    }
  };

  const handleRestart = () => {
    setStepIdx(0);
    setScore(0);
    setCompletedChecks({});
    setFlippedCards({});
    setRevealedIds({});
    setMcqSelected({});
    setTfSelected({});
    setFillInputs({});
    setFillChecked({});
    setOrderedSteps([...(lesson.orderingActivity?.correctOrder || [])].reverse());
    setOrderResult('idle');
    setSelectedLeftId(null);
    setMatchedPairs({});
    setMatchResult('idle');
    setTeamScores({ A: 0, B: 0 });
    setRoundIdx(0);
    setRoundAnswered(null);
  };

  const moveOrder = (index: number, dir: -1 | 1) => {
    const next = index + dir;
    if (next < 0 || next >= orderedSteps.length) return;
    const copy = [...orderedSteps];
    [copy[index], copy[next]] = [copy[next], copy[index]];
    setOrderedSteps(copy);
    setOrderResult('idle');
  };

  const verifyOrder = () => {
    const isOk = JSON.stringify(orderedSteps) === JSON.stringify(lesson.orderingActivity.correctOrder);
    setOrderResult(isOk ? 'correct' : 'wrong');
    awardOnce('ordering_activity', isOk, 15);
  };

  const handleMatchRightClick = (rightText: string) => {
    if (!selectedLeftId) return;
    setMatchedPairs((prev) => ({ ...prev, [selectedLeftId]: rightText }));
    setSelectedLeftId(null);
    setMatchResult('idle');
  };

  const verifyMatches = () => {
    const pairs = lesson.dragMatchActivity?.pairs || [];
    const allCorrect = pairs.every((p) => matchedPairs[p.id] === p.right);
    setMatchResult(allCorrect ? 'correct' : 'wrong');
    awardOnce('drag_match', allCorrect, 15);
  };

  const totalAttempts = Object.keys(completedChecks).length;
  const maxPossible = Math.max(10, totalAttempts * 10);
  const masteryPct = Math.min(100, Math.round((score / maxPossible) * 100));

  return (
    <div
      ref={containerRef}
      dir={isRtl ? 'rtl' : 'ltr'}
      className={`bg-[#F7F9FC] rounded-xl border border-slate-200 overflow-hidden flex flex-col ${
        isFullscreen ? 'min-h-screen' : ''
      }`}
    >
      {/* Top Smartboard Chrome */}
      <div className="bg-[#0B1F3A] text-white px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs text-[#D8BA75] font-semibold">
            {project.subject} · {project.grade || project.stage} · {currentScreen.title}
          </p>
          <h2 className="text-base font-bold truncate mt-0.5">{displayProjectTitle}</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center p-1 bg-white/10 rounded-lg text-xs">
            <button
              type="button"
              onClick={() => setViewMode('play')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded font-semibold transition-colors ${
                viewMode === 'play' ? 'bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-slate-100' : 'text-slate-200 hover:text-white'
              }`}
            >
              <Play className="w-3 h-3" />
              <span>{isRtl ? 'تشغيل' : 'Play'}</span>
            </button>
            {onUpdateProject && (
              <button
                type="button"
                onClick={() => setViewMode('edit')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded font-semibold transition-colors ${
                  viewMode === 'edit' ? 'bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-slate-100' : 'text-slate-200 hover:text-white'
                }`}
              >
                <Sliders className="w-3 h-3" />
                <span>{isRtl ? 'تعديل' : 'Edit'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setViewMode('html_preview')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded font-semibold transition-colors ${
                viewMode === 'html_preview' ? 'bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-slate-100' : 'text-slate-200 hover:text-white'
              }`}
            >
              <Code2 className="w-3 h-3" />
              <span>{isRtl ? 'معاينة HTML' : 'HTML Preview'}</span>
            </button>
          </div>

          <span className="text-xs font-mono-num text-slate-200">
            {isRtl ? `النقاط: ${score}` : `Score: ${score}`}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleToggleSlowSpeech}
              disabled={isLoadingCloudAudio}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap disabled:opacity-60 ${
                slowSpeech
                  ? 'bg-[#C6A253] text-[#0B1F3A] shadow-xs'
                  : 'bg-white/10 hover:bg-white/20 text-slate-100'
              }`}
              title={
                isRtl
                  ? 'انقر لبدء القراءة الصوتية البطيئة والواضحة للشاشة الحالية (0.7×)'
                  : 'Click to read the current screen aloud slowly and clearly (0.7x)'
              }
            >
              {isLoadingCloudAudio ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
              <span>
                {isRtl
                  ? slowSpeech
                    ? 'قراءة بطيئة (0.7×) ✓'
                    : 'قراءة بطيئة'
                  : slowSpeech
                  ? 'Slow Audio (0.7x) ✓'
                  : 'Slow Audio'}
              </span>
            </button>
            {(isSpeaking || isLoadingCloudAudio) && (
              <button
                type="button"
                onClick={stopAllAudio}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <VolumeX className="w-3.5 h-3.5" />
                <span>{isRtl ? 'إيقاف الصوت' : 'Stop Audio'}</span>
              </button>
            )}
          </div>
          {showEmbedsScreen && embedsScreenIdx >= 0 && (
            <button
              type="button"
              onClick={() => {
                setViewMode('play');
                setStepIdx(embedsScreenIdx);
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <Link2 className="w-3.5 h-3.5 text-[#D8BA75]" />
              <span>
                {embeddedResources.length > 0
                  ? isRtl
                    ? `روابط تفاعلية (${embeddedResources.length})`
                    : `Embeds (${embeddedResources.length})`
                  : isRtl
                  ? 'تضمين YouTube / Wordwall'
                  : 'Embed YouTube / Wordwall'}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => downloadStandaloneHtml(project)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[#D8BA75]" />
            <span>{isRtl ? 'تنزيل HTML مستقل' : 'Download HTML'}</span>
          </button>
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#C6A253] text-[#0B1F3A] dark:text-slate-100 text-xs font-bold hover:bg-[#D8BA75] transition-colors whitespace-nowrap"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span>{isFullscreen ? (isRtl ? 'إنهاء ملء الشاشة' : 'Exit') : isRtl ? 'وضع السبورة الذكية' : 'Smartboard Mode'}</span>
          </button>
        </div>
      </div>

      {audioNotice && (
        <div className="bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-800 px-5 py-2 flex items-center justify-between gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
          <div className="flex items-center gap-2">
            {isLoadingCloudAudio ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <Volume2 className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{audioNotice}</span>
          </div>
          {!isLoadingCloudAudio && (
            <button
              type="button"
              onClick={() => setAudioNotice(null)}
              className="text-amber-700 dark:text-amber-300 hover:underline text-[11px] font-bold"
            >
              {isRtl ? 'إخفاء' : 'Dismiss'}
            </button>
          )}
        </div>
      )}

      {/* Mode 3: Standalone HTML Live Sandboxed Preview */}
      {viewMode === 'html_preview' && (
        <div className="p-4 sm:p-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-xs">
            <span className="text-slate-600 dark:text-slate-300">
              {isRtl
                ? 'هذه معاينة حية لملف HTML المستقل بالكامل كما سيعمل دون إنترنت على أي متصفح أو سبورة ذكية.'
                : 'Live preview of the exact self-contained offline HTML lesson file ready for any browser or smartboard.'}
            </span>
            <button
              type="button"
              onClick={() => downloadStandaloneHtml(project)}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0B1F3A] text-white font-bold hover:bg-[#132C4E]"
            >
              <Download className="w-3.5 h-3.5 text-[#D8BA75]" />
              <span>{isRtl ? 'تصدير ملف HTML الآن' : 'Export HTML Now'}</span>
            </button>
          </div>
          <iframe
            title={isRtl ? 'معاينة الدرس التفاعلي HTML المستقل' : 'Standalone Interactive HTML Preview'}
            srcDoc={standaloneHtml}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
            allowFullScreen
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-presentation"
            className="w-full h-[640px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
          />
        </div>
      )}

      {/* Mode 2: Inline Interactive Lesson Content Editor */}
      {viewMode === 'edit' && onUpdateProject && (
        <div className="p-6 max-w-5xl w-full mx-auto space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
                {isRtl ? 'تحرير محتوى الدرس التفاعلي (ينعكس فورًا على التشغيل وملف HTML)' : 'Edit Interactive Lesson Content'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isRtl
                  ? 'أي تعديل هنا يُحدّث المشغّل التفاعلي وملف HTML المستقل مباشرة.'
                  : 'Edits apply immediately to both the live player and exported standalone HTML.'}
              </p>
            </div>
            {project.lessonPlan && (
              <button
                type="button"
                onClick={() => onUpdateProject(syncOutputsFromApprovedLesson(project))}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#A58032]" />
                <span>{isRtl ? 'مزامنة من الخطة المعتمدة' : 'Sync from Approved Plan'}</span>
              </button>
            )}
          </div>

          {/* Opening Screen Editor */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h4 className="text-xs font-bold text-[#A58032]">{isRtl ? 'شاشة الافتتاح وسؤال التمهيد' : 'Opening Screen & Hook'}</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{isRtl ? 'العنوان الرئيس' : 'Headline'}</label>
                <input
                  type="text"
                  value={lesson.openingScreen.headline}
                  onChange={(e) =>
                    onUpdateProject({
                      ...project,
                      interactiveLesson: {
                        ...lesson,
                        openingScreen: { ...lesson.openingScreen, headline: e.target.value },
                      },
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{isRtl ? 'العنوان الفرعي' : 'Subtitle'}</label>
                <input
                  type="text"
                  value={lesson.openingScreen.subtitle}
                  onChange={(e) =>
                    onUpdateProject({
                      ...project,
                      interactiveLesson: {
                        ...lesson,
                        openingScreen: { ...lesson.openingScreen, subtitle: e.target.value },
                      },
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">{isRtl ? 'سؤال التمهيد المثير للتفكير' : 'Opening Hook Question'}</label>
              <textarea
                rows={2}
                value={lesson.openingScreen.hookQuestion}
                onChange={(e) =>
                  onUpdateProject({
                    ...project,
                    interactiveLesson: {
                      ...lesson,
                      openingScreen: { ...lesson.openingScreen, hookQuestion: e.target.value },
                    },
                  })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-sm"
              />
            </div>
          </section>

          {/* Embedded Interactive Links Manager (YouTube, Wordwall, etc.) */}
          <InteractiveEmbedsSection
            resources={embeddedResources}
            isRtl={isRtl}
            canEdit={true}
            stages={stageOptions}
            onChangeResources={handleUpdateEmbeddedResources}
          />

          {/* Learning Stages Editor */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h4 className="text-xs font-bold text-[#A58032]">{isRtl ? 'مراحل الشرح التفاعلي' : 'Interactive Learning Stages'}</h4>
            <div className="space-y-4">
              {(lesson.stages || []).map((st, idx) => (
                <div key={st.id || idx} className="p-4 rounded-lg bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <input
                    type="text"
                    value={st.title}
                    onChange={(e) => {
                      const nextStages = lesson.stages.map((item, i) => (i === idx ? { ...item, title: e.target.value } : item));
                      onUpdateProject({ ...project, interactiveLesson: { ...lesson, stages: nextStages } });
                    }}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm font-bold text-[#0B1F3A] dark:text-slate-100"
                  />
                  <textarea
                    rows={2}
                    value={st.body}
                    onChange={(e) => {
                      const nextStages = lesson.stages.map((item, i) => (i === idx ? { ...item, body: e.target.value } : item));
                      onUpdateProject({ ...project, interactiveLesson: { ...lesson, stages: nextStages } });
                    }}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-300"
                  />
                  <input
                    type="text"
                    value={st.keyTakeaway}
                    onChange={(e) => {
                      const nextStages = lesson.stages.map((item, i) => (i === idx ? { ...item, keyTakeaway: e.target.value } : item));
                      onUpdateProject({ ...project, interactiveLesson: { ...lesson, stages: nextStages } });
                    }}
                    placeholder={isRtl ? 'الخلاصة المركزة' : 'Key takeaway'}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-[#0B1F3A] dark:text-slate-100"
                  />
                </div>
              ))}
            </div>
          </section>

          {/* Flashcards Editor */}
          {lesson.flashcards?.length > 0 && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h4 className="text-xs font-bold text-[#A58032]">{isRtl ? 'البطاقات التعليمية التفاعلية' : 'Flashcards'}</h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {lesson.flashcards.map((fc, idx) => (
                  <div key={fc.id || idx} className="p-3 rounded-lg bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                    <input
                      type="text"
                      value={fc.front}
                      onChange={(e) => {
                        const next = lesson.flashcards.map((c, i) => (i === idx ? { ...c, front: e.target.value } : c));
                        onUpdateProject({ ...project, interactiveLesson: { ...lesson, flashcards: next } });
                      }}
                      className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-bold"
                    />
                    <textarea
                      rows={2}
                      value={fc.back}
                      onChange={(e) => {
                        const next = lesson.flashcards.map((c, i) => (i === idx ? { ...c, back: e.target.value } : c));
                        onUpdateProject({ ...project, interactiveLesson: { ...lesson, flashcards: next } });
                      }}
                      className="w-full px-2.5 py-1.5 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs"
                    />
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Mode 1: Interactive Classroom Player */}
      {viewMode === 'play' && (
        <>
          {/* Progress Bar */}
          <div className="h-1.5 bg-slate-200 dark:bg-slate-700 w-full">
            <div className="h-full bg-[#C6A253] transition-all duration-300" style={{ width: `${progressPct}%` }} />
          </div>

          {/* Step Navigator Strip */}
          <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 py-2 flex items-center gap-1 overflow-x-auto">
            {screens.map((sc, idx) => {
              const isFormative = Boolean(sc.formativeData);
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => setStepIdx(idx)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                    idx === stepIdx
                      ? 'bg-[#0B1F3A] text-white'
                      : isFormative
                      ? 'bg-[#FDF9EF] border border-[#C6A253]/60 text-[#0B1F3A] dark:text-slate-100 hover:bg-[#F8F3E6] dark:hover:bg-amber-950/40'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  {idx + 1}. {sc.title}
                </button>
              );
            })}
          </div>

          {/* Interactive Stage Viewport */}
          <div className="flex-1 p-6 lg:p-8 max-w-5xl w-full mx-auto space-y-6">
            {currentScreen.id === 'opening' && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#A58032] mb-2">
                  {isRtl ? 'شاشة افتتاحية تفاعلية' : 'Interactive Lesson Opening'}
                </p>
                <h1 className="text-2xl lg:text-3xl font-extrabold text-[#0B1F3A] dark:text-slate-100">
                  {lesson.openingScreen.headline}
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">{lesson.openingScreen.subtitle}</p>
              </div>
              {canSpeak && (
                <button
                  type="button"
                  onClick={() =>
                    handleListen(
                      `${lesson.openingScreen.headline}. ${lesson.openingScreen.subtitle}. ${lesson.openingScreen.hookQuestion}`
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[#C6A253] whitespace-nowrap"
                >
                  <Volume2 className="w-3.5 h-3.5 text-[#A58032]" />
                  <span>{isRtl ? 'استماع' : 'Listen'}</span>
                </button>
              )}
            </div>

            <div className="p-5 rounded-xl bg-[#F8F3E6] dark:bg-amber-950/30 border border-[#C6A253]/30">
              <p className="text-xs font-bold text-[#A58032] mb-1">
                {isRtl ? 'سؤال الانطلاق المشوّق' : 'Opening Inquiry Hook'}
              </p>
              <p className="text-base font-bold text-[#0B1F3A] dark:text-slate-100">{lesson.openingScreen.hookQuestion}</p>
            </div>

            <div>
              <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100 mb-3">
                {isRtl ? 'أهداف التعلم في هذه الحصة' : 'Learning Objectives'}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {(project.lessonPlan?.objectives || []).map((obj, idx) => (
                  <div key={obj.id || idx} className="p-4 rounded-lg bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-800 dark:text-slate-200">
                    <span className="font-mono-num font-bold text-[#A58032] me-2">0{idx + 1}.</span>
                    <span>{obj.text}</span>
                  </div>
                ))}
              </div>
            </div>

            {openingEmbeds.length > 0 && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
                  {isRtl ? 'محتوى تفاعلي تمهيدي مضمّن' : 'Opening Embedded Media'}
                </h3>
                <InteractiveEmbedsSection
                  resources={openingEmbeds}
                  isRtl={isRtl}
                  canEdit={false}
                  compactMode={true}
                />
              </div>
            )}
          </div>
        )}

        {'stageData' in currentScreen && currentScreen.stageData && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#A58032]">
                {currentScreen.stageData.origin === 'source'
                  ? isRtl
                    ? 'محتوى موثّق من المصدر'
                    : 'Verified Source Content'
                  : isRtl
                  ? 'شرح إثرائي مقترح'
                  : 'Pedagogical Enrichment'}
                {currentScreen.stageData.pageRef ? ` · ${currentScreen.stageData.pageRef}` : ''}
              </span>
              {canSpeak && (
                <button
                  type="button"
                  onClick={() =>
                    handleListen(
                      `${currentScreen.stageData!.title}. ${currentScreen.stageData!.body}. ${currentScreen.stageData!.keyTakeaway}`
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[#C6A253] whitespace-nowrap"
                >
                  <Volume2 className="w-3.5 h-3.5 text-[#A58032]" />
                  <span>{isRtl ? 'استماع للشرح' : 'Listen'}</span>
                </button>
              )}
            </div>

            <h2 className="text-2xl font-extrabold text-[#0B1F3A] dark:text-slate-100">{currentScreen.stageData.title}</h2>
            <p className="text-base text-slate-700 dark:text-slate-300 leading-relaxed">{currentScreen.stageData.body}</p>

            {/* Visual Flow / Diagrammatic Breakdown */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
              {(currentScreen.stageData.visualItems || []).map((item, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-xl bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col justify-between"
                >
                  <span className="text-xs font-mono-num font-bold text-[#A58032] mb-2">
                    {isRtl ? `خطوة ${idx + 1}` : `Node ${idx + 1}`}
                  </span>
                  <p className="text-sm font-semibold text-[#0B1F3A] dark:text-slate-100">{item}</p>
                </div>
              ))}
            </div>

            <div className="p-5 rounded-xl bg-[#0B1F3A] text-white">
              <p className="text-xs font-semibold text-[#D8BA75] mb-1">
                {isRtl ? 'الخلاصة المركّزة' : 'Key Takeaway'}
              </p>
              <p className="text-sm font-semibold">{currentScreen.stageData.keyTakeaway}</p>
            </div>

            {(() => {
              const stageId = currentScreen.stageData!.id;
              const stageIdxKey =
                typeof currentScreen.stageIndex === 'number'
                  ? `stage_${currentScreen.stageIndex}`
                  : '';
              const stageEmbeds = embeddedResources.filter(
                (item) =>
                  item.placement === 'stage' &&
                  (item.targetStageId === stageId ||
                    (stageIdxKey && item.targetStageId === stageIdxKey))
              );
              if (stageEmbeds.length === 0) return null;
              return (
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <h3 className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
                    {isRtl ? 'محتوى وأنشطة تفاعلية مضمّنة لهذه المرحلة' : 'Stage Interactive Media & Activities'}
                  </h3>
                  <InteractiveEmbedsSection
                    resources={stageEmbeds}
                    isRtl={isRtl}
                    canEdit={false}
                    compactMode={true}
                  />
                </div>
              );
            })()}
          </div>
        )}

        {currentScreen.formativeData && (
          <FormativeQuizPlayer
            checkpoint={currentScreen.formativeData}
            lang={isRtl ? 'ar' : 'en'}
            onCompleteCheckpoint={({ earnedPoints }) =>
              awardOnce(`formative_cp_${currentScreen.formativeData!.id}`, true, earnedPoints)
            }
            onContinueLesson={
              stepIdx + 1 < screens.length ? () => setStepIdx((idx) => idx + 1) : undefined
            }
          />
        )}

        {currentScreen.id === 'concepts' && (
          <div className="space-y-6">
            {/* Concept Map */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
              <h3 className="text-base font-bold text-[#0B1F3A] dark:text-slate-100">
                {isRtl ? 'خريطة المفاهيم التفاعلية' : 'Interactive Concept Map'}
              </h3>
              <div className="p-4 rounded-xl bg-[#0B1F3A] text-white text-center font-bold text-base">
                {lesson.conceptMap.centerNode}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {(lesson.conceptMap.branches || []).map((branch, idx) => (
                  <div key={idx} className="p-4 rounded-xl bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <p className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100 pb-2 mb-2 border-b border-slate-200 dark:border-slate-800">
                      {branch.title}
                    </p>
                    <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 list-disc list-inside">
                      {(branch.children || []).map((child, cIdx) => (
                        <li key={cIdx}>{child}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>

            {/* Flashcards */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <div>
                <h3 className="text-base font-bold text-[#0B1F3A] dark:text-slate-100">
                  {isRtl ? 'بطاقات المفاهيم التفاعلية (انقر لقلب البطاقة)' : 'Interactive Flashcards (Click to Flip)'}
                </h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {(lesson.flashcards || []).map((fc) => {
                  const flipped = Boolean(flippedCards[fc.id]);
                  return (
                    <button
                      key={fc.id}
                      type="button"
                      onClick={() => setFlippedCards((prev) => ({ ...prev, [fc.id]: !prev[fc.id] }))}
                      className={`p-5 rounded-xl border text-start min-h-[135px] flex flex-col justify-between transition-colors ${
                        flipped
                          ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                          : 'bg-[#F7F9FC] dark:bg-slate-950 text-[#0B1F3A] dark:text-slate-100 border-slate-200 dark:border-slate-800 hover:border-[#C6A253]'
                      }`}
                    >
                      <span className={`text-[11px] font-semibold ${flipped ? 'text-[#D8BA75]' : 'text-[#A58032]'}`}>
                        {flipped ? (isRtl ? 'التعريف / الإجابة' : 'Definition') : isRtl ? 'المفهوم' : 'Term'}
                        {fc.pageRef ? ` · ${fc.pageRef}` : ''}
                      </span>
                      <p className={`text-sm mt-2 leading-relaxed ${flipped ? 'font-normal' : 'font-bold'}`}>
                        {flipped ? fc.back : fc.front}
                      </p>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Progressive Reveal Cards */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <h3 className="text-base font-bold text-[#0B1F3A] dark:text-slate-100">
                {isRtl ? 'كشف الإجابات تدريجيًا أثناء المناقشة الصفية' : 'Progressive Answer Reveal'}
              </h3>
              <div className="space-y-3">
                {(lesson.revealCards || []).map((rc) => {
                  const shown = Boolean(revealedIds[rc.id]);
                  return (
                    <div key={rc.id} className="p-4 rounded-xl bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">{rc.prompt}</p>
                        <button
                          type="button"
                          onClick={() => setRevealedIds((prev) => ({ ...prev, [rc.id]: !prev[rc.id] }))}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#A58032]" />
                          <span>{shown ? (isRtl ? 'إخفاء الإجابة' : 'Hide') : isRtl ? 'اكشف الإجابة' : 'Reveal'}</span>
                        </button>
                      </div>
                      {shown && (
                        <p className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800 text-sm text-emerald-800 dark:text-emerald-200 font-medium">
                          {rc.answer}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {currentScreen.id === 'embeds' && (
          <InteractiveEmbedsSection
            resources={embeddedResources}
            isRtl={isRtl}
            canEdit={Boolean(onUpdateProject)}
            stages={stageOptions}
            onChangeResources={onUpdateProject ? handleUpdateEmbeddedResources : undefined}
          />
        )}

        {currentScreen.id === 'quizzes' && (
          <div className="space-y-6">
            {/* Multiple Choice */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
              <h3 className="text-base font-bold text-[#0B1F3A] dark:text-slate-100">
                {isRtl ? 'أسئلة الاختيار من متعدد' : 'Multiple Choice Questions'}
              </h3>
              {(lesson.mcqQuestions || []).map((q, qIdx) => {
                const picked = mcqSelected[q.id];
                const hasPicked = picked !== undefined;
                const isCorrect = picked === q.correctIndex;
                return (
                  <div key={q.id} className="space-y-3 pb-5 border-b border-slate-100 dark:border-slate-800 last:border-0 last:pb-0">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">
                        {qIdx + 1}. {q.question}
                      </p>
                      {canSpeak && (
                        <button
                          type="button"
                          onClick={() => handleListen(q.question)}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white hover:border-[#C6A253] shrink-0"
                          title={isRtl ? 'استماع للسؤال' : 'Read question'}
                          aria-label={isRtl ? 'استماع للسؤال' : 'Read question'}
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {(q.options || []).map((opt, oIdx) => {
                        let style = 'bg-white border-slate-200 text-slate-800 hover:border-[#0B1F3A]';
                        if (hasPicked && oIdx === q.correctIndex) {
                          style = 'bg-emerald-50 border-emerald-500 text-emerald-900 font-semibold';
                        } else if (hasPicked && oIdx === picked && !isCorrect) {
                          style = 'bg-red-50 border-red-400 text-red-900';
                        }
                        return (
                          <button
                            key={oIdx}
                            type="button"
                            onClick={() => {
                              setMcqSelected((prev) => ({ ...prev, [q.id]: oIdx }));
                              awardOnce(`mcq_${q.id}`, oIdx === q.correctIndex, 10);
                            }}
                            className={`p-3 rounded-lg border text-sm text-start transition-colors ${style}`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                    {hasPicked && (
                      <div
                        className={`p-3 rounded-lg text-xs flex items-start gap-2 ${
                          isCorrect ? 'bg-emerald-50 dark:bg-emerald-950/35 text-emerald-900 dark:text-emerald-200' : 'bg-red-50 dark:bg-rose-950/35 text-red-900 dark:text-rose-200'
                        }`}
                      >
                        {isCorrect ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700 dark:text-emerald-300" />
                        ) : (
                          <XCircle className="w-4 h-4 shrink-0 text-red-700 dark:text-rose-300" />
                        )}
                        <span>{q.feedback}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </section>

            {/* True / False */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
              <h3 className="text-base font-bold text-[#0B1F3A] dark:text-slate-100">
                {isRtl ? 'أسئلة الصواب والخطأ' : 'True or False'}
              </h3>
              {(lesson.trueFalseQuestions || []).map((q) => {
                const picked = tfSelected[q.id];
                const hasPicked = picked !== undefined;
                const isCorrect = picked === q.isTrue;
                return (
                  <div key={q.id} className="p-4 rounded-xl bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                    <p className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">{q.statement}</p>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setTfSelected((prev) => ({ ...prev, [q.id]: true }));
                          awardOnce(`tf_${q.id}`, q.isTrue === true, 10);
                        }}
                        className={`px-4 py-2 rounded-lg text-xs font-bold border transition-colors ${
                          picked === true ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]' : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        {isRtl ? 'عبارة صحيحة' : 'True'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTfSelected((prev) => ({ ...prev, [q.id]: false }));
                          awardOnce(`tf_${q.id}`, q.isTrue === false, 10);
                        }}
                        className={`px-4 py-2 rounded-lg text-xs font-bold border transition-colors ${
                          picked === false ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]' : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        {isRtl ? 'عبارة خاطئة' : 'False'}
                      </button>
                    </div>
                    {hasPicked && (
                      <p className={`text-xs font-medium ${isCorrect ? 'text-emerald-800 dark:text-emerald-200' : 'text-red-800 dark:text-rose-200'}`}>
                        {isCorrect ? (isRtl ? 'أحسنت! ' : 'Correct! ') : isRtl ? 'مراجعة: ' : 'Note: '}
                        {q.explanation}
                      </p>
                    )}
                  </div>
                );
              })}
            </section>
          </div>
        )}

        {currentScreen.id === 'interactive_lab' && (
          <div className="space-y-6">
            {/* Fill in the Blank */}
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
              <h3 className="text-base font-bold text-[#0B1F3A] dark:text-slate-100">
                {isRtl ? 'نشاط إكمال الفراغ' : 'Fill in the Blank'}
              </h3>
              {(lesson.fillBlankQuestions || []).map((q) => {
                const val = fillInputs[q.id] || '';
                const checked = Boolean(fillChecked[q.id]);
                const isOk =
                  val.trim().toLowerCase() === q.correctAnswer.trim().toLowerCase() ||
                  (val.trim().length > 2 && val.trim().toLowerCase().includes(q.correctAnswer.trim().toLowerCase()));
                return (
                  <div key={q.id} className="p-4 rounded-xl bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                    <p className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">{q.sentenceWithBlank}</p>
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={val}
                        onChange={(e) => {
                          setFillInputs((prev) => ({ ...prev, [q.id]: e.target.value }));
                          setFillChecked((prev) => ({ ...prev, [q.id]: false }));
                        }}
                        placeholder={`${isRtl ? 'تلميح:' : 'Hint:'} ${q.hint}`}
                        className="flex-1 min-w-[200px] px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setFillChecked((prev) => ({ ...prev, [q.id]: true }));
                          awardOnce(`fill_${q.id}`, isOk, 10);
                        }}
                        className="px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold"
                      >
                        {isRtl ? 'تحقق من الإجابة' : 'Check Answer'}
                      </button>
                    </div>
                    {checked && (
                      <p className={`text-xs font-semibold ${isOk ? 'text-emerald-800 dark:text-emerald-200' : 'text-red-800 dark:text-rose-200'}`}>
                        {isOk
                          ? isRtl
                            ? 'إجابة صحيحة وموفقة!'
                            : 'Correct!'
                          : `${isRtl ? 'الإجابة النموذجية:' : 'Expected Answer:'} ${q.correctAnswer}`}
                      </p>
                    )}
                  </div>
                );
              })}
            </section>

            {/* Step Ordering Activity */}
            {lesson.orderingActivity?.correctOrder?.length > 0 && (
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                <h3 className="text-base font-bold text-[#0B1F3A] dark:text-slate-100">
                  {isRtl ? 'نشاط ترتيب الخطوات' : 'Sequence Ordering Activity'}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300">{lesson.orderingActivity.prompt}</p>
                <div className="space-y-2">
                  {orderedSteps.map((stepText, idx) => (
                    <div
                      key={`${stepText}_${idx}`}
                      className="flex items-center justify-between gap-3 px-4 py-3 rounded-lg bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                    >
                      <div className="flex items-center gap-3">
                        <span className="w-6 h-6 rounded-md bg-[#0B1F3A] text-white text-xs font-mono-num flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <span className="text-sm font-medium text-[#0B1F3A] dark:text-slate-100">{stepText}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => moveOrder(idx, -1)}
                          disabled={idx === 0}
                          className="p-1.5 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40"
                          aria-label="Move Up"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveOrder(idx, 1)}
                          disabled={idx === orderedSteps.length - 1}
                          className="p-1.5 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40"
                          aria-label="Move Down"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={verifyOrder}
                    className="px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold"
                  >
                    {isRtl ? 'التحقق من الترتيب' : 'Verify Sequence'}
                  </button>
                  {orderResult === 'correct' && (
                    <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                      {isRtl ? 'ترتيب صحيح بالكامل!' : 'Exact correct order!'}
                    </span>
                  )}
                  {orderResult === 'wrong' && (
                    <span className="text-xs font-bold text-red-700 dark:text-rose-300">
                      {isRtl ? 'الترتيب يحتاج تعديلًا، أعد المحاولة.' : 'Not quite right, try reordering.'}
                    </span>
                  )}
                </div>
              </section>
            )}

            {/* Drag & Drop / Pair Matching Activity */}
            {lesson.dragMatchActivity?.pairs?.length > 0 && (
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                <h3 className="text-base font-bold text-[#0B1F3A] dark:text-slate-100">
                  {isRtl ? 'نشاط السحب والإفلات والمطابقة' : 'Drag & Match Activity'}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {lesson.dragMatchActivity.prompt} ({isRtl ? 'اسحب المصطلح أو انقر عليه ثم انقر على الإجابة المقابلة' : 'Drag a term onto its match, or click to pair'})
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2.5">
                    {lesson.dragMatchActivity.pairs.map((p) => {
                      const isSelected = selectedLeftId === p.id;
                      const currentRight = matchedPairs[p.id];
                      return (
                        <div
                          key={p.id}
                          draggable
                          onDragStart={() => setSelectedLeftId(p.id)}
                          onClick={() => setSelectedLeftId(p.id)}
                          className={`p-3.5 rounded-lg border cursor-pointer transition-colors ${
                            isSelected
                              ? 'border-[#C6A253] bg-[#F8F3E6] dark:bg-amber-950/30'
                              : 'border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950 hover:border-[#0B1F3A]'
                          }`}
                        >
                          <p className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100">{p.left}</p>
                          {currentRight && (
                            <p className="text-xs text-[#A58032] mt-1 font-medium">
                              → {currentRight}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="space-y-2.5">
                    {shuffledRights.map((p) => (
                      <div
                        key={`right_${p.id}`}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => handleMatchRightClick(p.right)}
                        onClick={() => handleMatchRightClick(p.right)}
                        className="p-3.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-[#0B1F3A] cursor-pointer text-sm text-slate-700 dark:text-slate-300"
                      >
                        {p.right}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={verifyMatches}
                    className="px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold"
                  >
                    {isRtl ? 'التحقق من المطابقة' : 'Check Matches'}
                  </button>
                  {matchResult === 'correct' && (
                    <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                      {isRtl ? 'جميع الأزواج مطابقة بشكل صحيح!' : 'All pairs matched correctly!'}
                    </span>
                  )}
                  {matchResult === 'wrong' && (
                    <span className="text-xs font-bold text-red-700 dark:text-rose-300">
                      {isRtl ? 'بعض المطابقات غير صحيحة، راجعها وحاول ثانية.' : 'Some pairs do not match yet.'}
                    </span>
                  )}
                </div>
              </section>
            )}
          </div>
        )}

        {currentScreen.id === 'competition' && lesson.competitionChallenge && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 lg:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-[#A58032]">{isRtl ? 'مسابقة صفية جماعية' : 'Classroom Team Competition'}</p>
                <h3 className="text-xl font-extrabold text-[#0B1F3A] dark:text-slate-100 mt-0.5">{lesson.competitionChallenge.title}</h3>
              </div>
              <Trophy className="w-7 h-7 text-[#C6A253]" />
            </div>

            {/* Team Scoreboard */}
            <div className="grid grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => setActiveTeam('A')}
                className={`p-4 rounded-xl border text-start transition-colors ${
                  activeTeam === 'A' ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]' : 'bg-[#F7F9FC] dark:bg-slate-950 text-[#0B1F3A] dark:text-slate-100 border-slate-200 dark:border-slate-800'
                }`}
              >
                <p className="text-xs opacity-80">{isRtl ? 'الدور الحالي / اختيار الفريق' : 'Active Team'}</p>
                <div className="flex items-baseline justify-between mt-1">
                  <span className="font-bold text-base">{lesson.competitionChallenge.teamAName}</span>
                  <span className="text-2xl font-extrabold font-mono-num text-[#D8BA75]">{teamScores.A}</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveTeam('B')}
                className={`p-4 rounded-xl border text-start transition-colors ${
                  activeTeam === 'B' ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]' : 'bg-[#F7F9FC] dark:bg-slate-950 text-[#0B1F3A] dark:text-slate-100 border-slate-200 dark:border-slate-800'
                }`}
              >
                <p className="text-xs opacity-80">{isRtl ? 'الدور الحالي / اختيار الفريق' : 'Active Team'}</p>
                <div className="flex items-baseline justify-between mt-1">
                  <span className="font-bold text-base">{lesson.competitionChallenge.teamBName}</span>
                  <span className="text-2xl font-extrabold font-mono-num text-[#D8BA75]">{teamScores.B}</span>
                </div>
              </button>
            </div>

            {/* Active Round */}
            {lesson.competitionChallenge.rounds[roundIdx] ? (
              <div className="space-y-4 pt-2">
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                  {isRtl
                    ? `الجولة ${roundIdx + 1} من ${lesson.competitionChallenge.rounds.length} · ${lesson.competitionChallenge.rounds[roundIdx].points} نقاط`
                    : `Round ${roundIdx + 1} of ${lesson.competitionChallenge.rounds.length} · ${lesson.competitionChallenge.rounds[roundIdx].points} pts`}
                </p>
                <h4 className="text-lg font-bold text-[#0B1F3A] dark:text-slate-100">
                  {lesson.competitionChallenge.rounds[roundIdx].question}
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {lesson.competitionChallenge.rounds[roundIdx].options.map((opt, idx) => {
                    const round = lesson.competitionChallenge.rounds[roundIdx];
                    const isPicked = roundAnswered !== null;
                    let cls = 'bg-white border-slate-200 hover:border-[#0B1F3A] text-[#0B1F3A]';
                    if (isPicked && idx === round.correctIndex) cls = 'bg-emerald-50 border-emerald-500 text-emerald-900 font-bold';
                    else if (isPicked && idx === roundAnswered && idx !== round.correctIndex) cls = 'bg-red-50 border-red-400 text-red-900';
                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={isPicked}
                        onClick={() => {
                          setRoundAnswered(idx);
                          if (idx === round.correctIndex) {
                            setTeamScores((prev) => ({ ...prev, [activeTeam]: prev[activeTeam] + round.points }));
                          }
                        }}
                        className={`p-3.5 rounded-lg border text-sm text-start transition-colors ${cls}`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
                {roundAnswered !== null && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setRoundAnswered(null);
                        setActiveTeam((prev) => (prev === 'A' ? 'B' : 'A'));
                        setRoundIdx((r) => r + 1);
                      }}
                      className="px-5 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold"
                    >
                      {roundIdx + 1 < lesson.competitionChallenge.rounds.length
                        ? isRtl
                          ? 'الجولة التالية'
                          : 'Next Round'
                        : isRtl
                        ? 'عرض الفائز'
                        : 'Show Winner'}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-6 rounded-xl bg-[#F8F3E6] dark:bg-amber-950/30 text-center space-y-2">
                <p className="text-lg font-extrabold text-[#0B1F3A] dark:text-slate-100">
                  {teamScores.A === teamScores.B
                    ? isRtl
                      ? 'تعادل رائع بين الفريقين!'
                      : 'It is a tie!'
                    : teamScores.A > teamScores.B
                    ? `${isRtl ? 'الفريق الفائز:' : 'Winner:'} ${lesson.competitionChallenge.teamAName}`
                    : `${isRtl ? 'الفريق الفائز:' : 'Winner:'} ${lesson.competitionChallenge.teamBName}`}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setRoundIdx(0);
                    setRoundAnswered(null);
                    setTeamScores({ A: 0, B: 0 });
                  }}
                  className="px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold"
                >
                  {isRtl ? 'إعادة المسابقة' : 'Replay Competition'}
                </button>
              </div>
            )}
          </div>
        )}

        {currentScreen.id === 'results' && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-5">
            <Award className="w-12 h-12 text-[#C6A253] mx-auto" />
            <h2 className="text-2xl font-extrabold text-[#0B1F3A] dark:text-slate-100">
              {isRtl ? 'تقرير إنجاز الدرس التفاعلي' : 'Interactive Lesson Completion Report'}
            </h2>
            <div className="flex items-center justify-center gap-8 py-4 border-y border-slate-100 dark:border-slate-800">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">{isRtl ? 'مجموع النقاط' : 'Total Points'}</p>
                <p className="text-3xl font-extrabold font-mono-num text-[#0B1F3A] dark:text-slate-100 mt-1">{score}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">{isRtl ? 'الأنشطة المكتملة' : 'Completed Checks'}</p>
                <p className="text-3xl font-extrabold font-mono-num text-[#0B1F3A] dark:text-slate-100 mt-1">{totalAttempts}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">{isRtl ? 'مؤشر الإتقان' : 'Mastery'}</p>
                <p className="text-3xl font-extrabold font-mono-num text-[#A58032] mt-1">{masteryPct}%</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={handleRestart}
                className="flex items-center gap-2 px-5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-sm font-semibold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{isRtl ? 'إعادة المحاولة' : 'Restart Lesson'}</span>
              </button>
              <button
                type="button"
                onClick={() => downloadStandaloneHtml(project)}
                className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0B1F3A] text-white text-sm font-semibold hover:bg-[#132C4E]"
              >
                <Download className="w-4 h-4 text-[#D8BA75]" />
                <span>{isRtl ? 'تنزيل نسخة HTML للعمل دون اتصال' : 'Download Offline HTML'}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Navigation Footer */}
      <div className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 px-6 py-3.5 flex items-center justify-between gap-4">
        <button
          type="button"
          disabled={stepIdx === 0}
          onClick={() => setStepIdx((s) => Math.max(0, s - 1))}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-semibold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
        >
          {isRtl ? <ArrowRight className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
          <span>{isRtl ? 'السابق' : 'Previous'}</span>
        </button>

        <span className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
          {stepIdx + 1} / {screens.length}
        </span>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleRestart}
            className="px-3 py-2 rounded-lg text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-[#0B1F3A] dark:hover:text-white"
          >
            {isRtl ? 'إعادة' : 'Reset'}
          </button>
          <button
            type="button"
            disabled={stepIdx === screens.length - 1}
            onClick={() => setStepIdx((s) => Math.min(screens.length - 1, s + 1))}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#132C4E] disabled:opacity-40"
          >
            <span>{isRtl ? 'التالي' : 'Next'}</span>
            {isRtl ? <ArrowLeft className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
          </button>
        </div>
      </div>
        </>
      )}
    </div>
  );
};
