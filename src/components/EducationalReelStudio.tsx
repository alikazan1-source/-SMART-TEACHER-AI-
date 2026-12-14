import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Download,
  Eye,
  Film,
  ImagePlus,
  Layers,
  Loader2,
  Mic,
  Music,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Shuffle,
  Sparkles,
  Subtitles,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AppLanguage,
  EducationalReel,
  EducationalReelScene,
  LessonProject,
  ReelAmbientBedId,
  ReelAspectRatio,
  ReelLayoutTemplateId,
  ReelResolutionPreset,
  ReelStyleTone,
  ReelTransitionStyle,
  ReelVisualTheme,
  ReelVoiceName,
} from '../types/lesson';
import {
  apiGenerateEducationalReel,
  apiGenerateReelSceneAudio,
  apiGenerateSlideVisual,
} from '../services/apiClient';
import {
  REEL_LAYOUT_TEMPLATES,
  REEL_THEMES,
  REEL_TONES,
  REEL_TRANSITIONS,
  REEL_VOICES,
  buildCombinedReelNarration,
  buildLocalFallbackReel,
  drawReelFrame,
  exportEducationalReelVideo,
  getRecommendedExportFormatInfo,
  loadImageFromUrl,
  loadOfficialLogoImage,
  pickNextFreshReelStyle,
  resolveReelCanvasDimensions,
  splitMasterVoiceoverAcrossScenes,
  triggerReelVideoDownload,
} from '../services/reelVideoRenderer';
import { REEL_AMBIENT_BEDS, scheduleAmbientBedWithAutoDucking } from '../services/reelAmbientAudio';
import {
  loadReelAudioMapFromIdb,
  loadReelImagesMapFromIdb,
  saveReelAudioMapToIdb,
  saveReelImagesMapToIdb,
} from '../services/reelAudioStore';

interface EducationalReelStudioProps {
  project: LessonProject;
  lang: AppLanguage;
  isDemoMode: boolean;
  isOnline: boolean;
  readOnly?: boolean;
  schoolName?: string;
  schoolLogoUrl?: string;
  teacherName?: string;
  onUpdateProject?: (updated: LessonProject) => void;
  onNotify?: (msg: string) => void;
}

export const EducationalReelStudio: React.FC<EducationalReelStudioProps> = ({
  project,
  lang,
  isDemoMode,
  isOnline,
  readOnly = false,
  schoolName = '',
  schoolLogoUrl = '',
  teacherName = '',
  onUpdateProject,
  onNotify,
}) => {
  const isRtl = lang === 'ar';
  const existingReel = project.educationalReel;

  const [tone, setTone] = useState<ReelStyleTone>(existingReel?.tone || 'storytelling');
  const [visualTheme, setVisualTheme] = useState<ReelVisualTheme>(existingReel?.visualTheme || 'royal_navy');
  const [layoutTemplate, setLayoutTemplate] = useState<ReelLayoutTemplateId>(
    existingReel?.layoutTemplate || 'editorial_classic'
  );
  const [autoVaryStyle, setAutoVaryStyle] = useState<boolean>(true);
  const [voiceName, setVoiceName] = useState<ReelVoiceName>(existingReel?.voiceName || 'Kore');
  const [sceneFormat, setSceneFormat] = useState<4 | 6>(6);
  const [customInstruction, setCustomInstruction] = useState('');

  // Studio Pro controls
  const [aspectRatio, setAspectRatio] = useState<ReelAspectRatio>(existingReel?.aspectRatio || '9:16');
  const [resolution, setResolution] = useState<ReelResolutionPreset>(existingReel?.resolution || '1080p');
  const [fps, setFps] = useState<30 | 60>(existingReel?.fps === 60 ? 60 : 30);
  const [transitionStyle, setTransitionStyle] = useState<ReelTransitionStyle>(
    existingReel?.transitionStyle || 'crossfade'
  );
  const [ambientBed, setAmbientBed] = useState<ReelAmbientBedId>(existingReel?.ambientBed || 'calm_pad');
  const [karaokeCaptions, setKaraokeCaptions] = useState<boolean>(existingReel?.karaokeCaptions ?? true);
  const [showSafeZones, setShowSafeZones] = useState<boolean>(false);
  const [useCustomSchoolBranding, setUseCustomSchoolBranding] = useState<boolean>(
    Boolean(existingReel?.customSchoolName || schoolName)
  );
  const [customSchoolName, setCustomSchoolName] = useState<string>(existingReel?.customSchoolName || schoolName || '');
  const [customTeacherName, setCustomTeacherName] = useState<string>(existingReel?.customTeacherName || teacherName || '');

  const [generatingScript, setGeneratingScript] = useState(false);
  const [generatingAudioId, setGeneratingAudioId] = useState<string | null>(null);
  const [generatingVisualId, setGeneratingVisualId] = useState<string | null>(null);
  const [generatingAllAudio, setGeneratingAllAudio] = useState(false);
  const [audioProgressText, setAudioProgressText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Persisted locally in IndexedDB (never bloats Firestore 1MB docs)
  const [sceneAudioMap, setSceneAudioMap] = useState<
    Record<string, { audioBase64: string; mimeType: string; durationSec?: number }>
  >({});
  const [sceneImagesMap, setSceneImagesMap] = useState<Record<string, string>>({});
  const [idbHydratedFor, setIdbHydratedFor] = useState<string>('');
  const [sceneImgTick, setSceneImgTick] = useState(0);

  // Live preview player refs
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const ambientPreviewCtxRef = useRef<AudioContext | null>(null);
  const ambientPreviewStopRef = useRef<(() => void) | null>(null);
  const logoImgRef = useRef<HTMLImageElement | null>(null);
  const sceneImgElementsRef = useRef<Record<string, HTMLImageElement | null>>({});

  const [activeSceneIdx, setActiveSceneIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [sceneProgress, setSceneProgress] = useState(0);
  const [copiedCaption, setCopiedCaption] = useState(false);

  // Video export state
  const [exportingVideo, setExportingVideo] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);

  const reel = existingReel;
  const exportFormatInfo = useMemo(() => getRecommendedExportFormatInfo(), []);
  const activeDims = useMemo(
    () => resolveReelCanvasDimensions(reel?.aspectRatio || aspectRatio, reel?.resolution || resolution),
    [reel?.aspectRatio, reel?.resolution, aspectRatio, resolution]
  );

  // Load school logo (if custom uploaded, preserve verbatim!) or fallback to official association logo
  useEffect(() => {
    let cancelled = false;
    const loadLogo = async () => {
      if (useCustomSchoolBranding && schoolLogoUrl) {
        const customImg = await loadImageFromUrl(schoolLogoUrl);
        if (!cancelled && customImg) {
          logoImgRef.current = customImg;
          setSceneImgTick((t) => t + 1);
          return;
        }
      }
      const officialImg = await loadOfficialLogoImage();
      if (!cancelled) {
        logoImgRef.current = officialImg;
        setSceneImgTick((t) => t + 1);
      }
    };
    void loadLogo();
    return () => {
      cancelled = true;
    };
  }, [schoolLogoUrl, useCustomSchoolBranding]);

  // Hydrate persisted scene audio + scene background images from IndexedDB on project switch
  useEffect(() => {
    let cancelled = false;
    if (existingReel) {
      setTone(existingReel.tone);
      setVisualTheme(existingReel.visualTheme);
      setLayoutTemplate(existingReel.layoutTemplate || 'editorial_classic');
      setVoiceName(existingReel.voiceName);
      setAspectRatio(existingReel.aspectRatio || '9:16');
      setResolution(existingReel.resolution || '1080p');
      setFps(existingReel.fps === 60 ? 60 : 30);
      setTransitionStyle(existingReel.transitionStyle || 'crossfade');
      setAmbientBed(existingReel.ambientBed || 'calm_pad');
      setKaraokeCaptions(existingReel.karaokeCaptions ?? true);
      setCustomSchoolName(existingReel.customSchoolName || schoolName || '');
      setCustomTeacherName(existingReel.customTeacherName || teacherName || '');
    }
    setActiveSceneIdx(0);
    setIsPlaying(false);
    setSceneProgress(0);

    Promise.all([
      loadReelAudioMapFromIdb(project.id),
      loadReelImagesMapFromIdb(project.id),
    ]).then(([savedAudio, savedImages]) => {
      if (cancelled) return;
      setSceneAudioMap(savedAudio);
      const unwrapped: Record<string, string> = {};
      Object.entries(savedImages).forEach(([k, entry]) => {
        if (entry?.dataUrl) unwrapped[k] = entry.dataUrl;
      });
      setSceneImagesMap(unwrapped);
      setIdbHydratedFor(project.id);
    });

    return () => {
      cancelled = true;
    };
  }, [project.id]);

  // Persist scene audio map to IndexedDB whenever updated
  useEffect(() => {
    if (idbHydratedFor !== project.id) return;
    void saveReelAudioMapToIdb(project.id, sceneAudioMap);
  }, [project.id, idbHydratedFor, sceneAudioMap]);

  // Persist scene background images to IndexedDB + preload HTMLImageElements verbatim
  useEffect(() => {
    if (idbHydratedFor === project.id) {
      const wrapped: Record<string, { dataUrl: string; source: 'uploaded' | 'ai'; savedAt: string }> = {};
      const nowIso = new Date().toISOString();
      Object.entries(sceneImagesMap).forEach(([k, dataUrl]) => {
        wrapped[k] = {
          dataUrl,
          source: dataUrl.startsWith('data:image/svg+xml') ? 'ai' : 'uploaded',
          savedAt: nowIso,
        };
      });
      void saveReelImagesMapToIdb(project.id, wrapped);
    }
    let cancelled = false;
    const entries = Object.entries(sceneImagesMap);
    if (entries.length === 0) {
      sceneImgElementsRef.current = {};
      setSceneImgTick((t) => t + 1);
      return;
    }
    Promise.all(
      entries.map(async ([sceneId, dataUrl]) => {
        const img = await loadImageFromUrl(dataUrl);
        return [sceneId, img] as const;
      })
    ).then((pairs) => {
      if (cancelled) return;
      const next: Record<string, HTMLImageElement | null> = {};
      pairs.forEach(([id, img]) => {
        next[id] = img;
      });
      sceneImgElementsRef.current = next;
      setSceneImgTick((t) => t + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [project.id, idbHydratedFor, sceneImagesMap]);

  const stopAmbientPreview = () => {
    if (ambientPreviewStopRef.current) {
      ambientPreviewStopRef.current();
      ambientPreviewStopRef.current = null;
    }
    if (ambientPreviewCtxRef.current) {
      void ambientPreviewCtxRef.current.close().catch(() => {});
      ambientPreviewCtxRef.current = null;
    }
  };

  // Stop any playing audio on unmount
  useEffect(() => {
    return () => {
      if (audioElRef.current) {
        audioElRef.current.pause();
        audioElRef.current = null;
      }
      stopAmbientPreview();
    };
  }, []);

  const totalEstimatedSeconds = useMemo(() => {
    if (!reel) return 0;
    return Math.round(
      reel.scenes.reduce((acc, sc) => {
        const audioDur = sceneAudioMap[sc.id]?.durationSec;
        return acc + (audioDur ? Math.max(sc.durationSeconds, audioDur + 0.5) : sc.durationSeconds);
      }, 0)
    );
  }, [reel, sceneAudioMap]);

  const generatedAudioCount = useMemo(() => {
    if (!reel) return 0;
    return reel.scenes.filter((sc) => Boolean(sceneAudioMap[sc.id]?.audioBase64)).length;
  }, [reel, sceneAudioMap]);

  const commitReelUpdate = (nextReel: EducationalReel) => {
    if (!onUpdateProject || readOnly) return;
    onUpdateProject({
      ...project,
      educationalReel: nextReel,
    });
  };

  // Render live preview frame whenever scene, progress, theme, aspect ratio, or images change
  useEffect(() => {
    if (!reel || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;

    const effectiveReel: EducationalReel = {
      ...reel,
      aspectRatio: reel.aspectRatio || aspectRatio,
      resolution: reel.resolution || resolution,
      fps: reel.fps || fps,
      transitionStyle: reel.transitionStyle || transitionStyle,
      ambientBed: reel.ambientBed || ambientBed,
      karaokeCaptions: reel.karaokeCaptions ?? karaokeCaptions,
      customSchoolName: useCustomSchoolBranding ? customSchoolName.trim() || undefined : undefined,
      customTeacherName: useCustomSchoolBranding ? customTeacherName.trim() || undefined : undefined,
    };

    let rafId = 0;
    if (!isPlaying) {
      stopAmbientPreview();
      const safeIdx = Math.min(activeSceneIdx, Math.max(0, effectiveReel.scenes.length - 1));
      const sc = effectiveReel.scenes[safeIdx];
      drawReelFrame({
        ctx,
        reel: effectiveReel,
        sceneIndex: safeIdx,
        sceneProgress: Math.max(0.28, sceneProgress),
        elapsedSeconds: safeIdx * 4 + 1.2,
        isRtl: project.language !== 'en',
        isSpeaking: false,
        logoImage: logoImgRef.current,
        sceneImage: sc ? sceneImgElementsRef.current[sc.id] || null : null,
        showSafeZones,
      });
      return;
    }

    const currentScene = effectiveReel.scenes[activeSceneIdx];
    if (!currentScene) {
      setIsPlaying(false);
      stopAmbientPreview();
      return;
    }

    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current = null;
    }

    const audioEntry = sceneAudioMap[currentScene.id];
    const sceneDurationSec = audioEntry?.durationSec
      ? Math.max(currentScene.durationSeconds, audioEntry.durationSec + 0.5)
      : currentScene.durationSeconds;

    if (audioEntry?.audioBase64 && !isMuted) {
      const audio = new Audio(`data:${audioEntry.mimeType || 'audio/wav'};base64,${audioEntry.audioBase64}`);
      audioElRef.current = audio;
      audio.play().catch(() => {});
    }

    // Start ambient bed preview with auto-ducking if enabled and unmuted
    stopAmbientPreview();
    if (!isMuted && (effectiveReel.ambientBed || 'none') !== 'none') {
      try {
        const AudioCtx =
          window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const aCtx = new AudioCtx();
        ambientPreviewCtxRef.current = aCtx;
        const handle = scheduleAmbientBedWithAutoDucking({
          audioCtx: aCtx,
          destination: aCtx.destination,
          preset: effectiveReel.ambientBed || 'none',
          startTimeSec: aCtx.currentTime + 0.04,
          totalDurationSec: sceneDurationSec,
          duckWindows: audioEntry?.audioBase64
            ? [{ startSec: 0.05, endSec: audioEntry.durationSec || sceneDurationSec }]
            : [],
        });
        ambientPreviewStopRef.current = handle.stop;
      } catch {
        // ignore audio autoplay restriction
      }
    }

    const prevIdx = activeSceneIdx > 0 ? activeSceneIdx - 1 : null;
    const prevScene = prevIdx !== null ? effectiveReel.scenes[prevIdx] : null;
    const startedAt = performance.now();

    const animate = () => {
      const elapsed = (performance.now() - startedAt) / 1000;
      const pct = Math.min(1, elapsed / Math.max(1, sceneDurationSec));
      setSceneProgress(pct);

      drawReelFrame({
        ctx,
        reel: effectiveReel,
        sceneIndex: activeSceneIdx,
        sceneProgress: pct,
        elapsedSeconds: activeSceneIdx * 6 + elapsed,
        isRtl: project.language !== 'en',
        isSpeaking: Boolean(audioEntry?.audioBase64 && !isMuted && elapsed < (audioEntry.durationSec || sceneDurationSec)),
        logoImage: logoImgRef.current,
        sceneImage: sceneImgElementsRef.current[currentScene.id] || null,
        prevSceneIndex: prevIdx,
        prevSceneImage: prevScene ? sceneImgElementsRef.current[prevScene.id] || null : null,
        showSafeZones,
      });

      if (pct >= 1) {
        if (activeSceneIdx + 1 < effectiveReel.scenes.length) {
          setActiveSceneIdx((prev) => prev + 1);
          setSceneProgress(0);
        } else {
          setIsPlaying(false);
          setSceneProgress(1);
          stopAmbientPreview();
        }
        return;
      }
      rafId = requestAnimationFrame(animate);
    };

    rafId = requestAnimationFrame(animate);
    return () => {
      cancelAnimationFrame(rafId);
      if (audioElRef.current) {
        audioElRef.current.pause();
        audioElRef.current = null;
      }
      stopAmbientPreview();
    };
  }, [
    reel,
    activeSceneIdx,
    isPlaying,
    isMuted,
    sceneAudioMap,
    project.language,
    aspectRatio,
    resolution,
    fps,
    transitionStyle,
    ambientBed,
    karaokeCaptions,
    showSafeZones,
    useCustomSchoolBranding,
    customSchoolName,
    customTeacherName,
    sceneImgTick,
  ]);

  const measureAudioDuration = (base64: string, mimeType: string): Promise<number> =>
    new Promise((resolve) => {
      const audio = new Audio(`data:${mimeType};base64,${base64}`);
      audio.onloadedmetadata = () => resolve(Number.isFinite(audio.duration) ? audio.duration : 6);
      audio.onerror = () => resolve(6);
    });

  // Upload user scene background image verbatim (NEVER alters or re-encodes the user's picture!)
  const handleUploadSceneImage = (sceneId: string, file: File | null) => {
    if (!file || readOnly) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg(isRtl ? 'يرجى اختيار ملف صورة صالح (PNG / JPG / WebP).' : 'Please choose a valid image file.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSceneImagesMap((prev) => ({ ...prev, [sceneId]: reader.result as string }));
        onNotify?.(isRtl ? 'تم تثبيت الصورة كما رُفعت تمامًا كخلفية متحركة للمشهد.' : 'Uploaded scene background image preserved verbatim.');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateSceneAiBackdrop = async (sc: EducationalReelScene) => {
    if (!reel || readOnly || isDemoMode || !isOnline) return;
    setErrorMsg('');
    setGeneratingVisualId(sc.id);
    try {
      const theme = REEL_THEMES[reel.visualTheme] || REEL_THEMES.royal_navy;
      const res = await apiGenerateSlideVisual({
        slide: {
          id: sc.id,
          slideNumber: 1,
          title: sc.headline,
          bullets: [sc.caption],
          layout: 'content_split',
          speakerNotes: sc.narration,
          visualSuggestion: sc.visualPrompt || sc.headline,
          origin: 'ai_suggestion',
        },
        subject: project.subject,
        language: project.language === 'en' ? 'en' : 'ar',
        primaryColor: theme.swatch,
        accentColor: theme.accent,
        includeChart: false,
        customImagePrompt: sc.visualPrompt || undefined,
      });
      if (res.illustrationSvg) {
        const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(res.illustrationSvg)}`;
        setSceneImagesMap((prev) => ({ ...prev, [sc.id]: svgDataUrl }));
        onNotify?.(isRtl ? `تم توليد خلفية بصرية للمشهد «${sc.badge}».` : `Generated visual backdrop for "${sc.badge}".`);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذر توليد الخلفية البصرية لهذا المشهد.'
          : 'Failed to generate visual backdrop.'
      );
    } finally {
      setGeneratingVisualId(null);
    }
  };

  const handleShuffleReelStyle = () => {
    const fresh = pickNextFreshReelStyle(layoutTemplate, visualTheme);
    setLayoutTemplate(fresh.layoutTemplate);
    setVisualTheme(fresh.visualTheme);
    if (reel) {
      commitReelUpdate({
        ...reel,
        layoutTemplate: fresh.layoutTemplate,
        visualTheme: fresh.visualTheme,
      });
    }
    const tplMeta = REEL_LAYOUT_TEMPLATES.find((t) => t.id === fresh.layoutTemplate);
    const themeMeta = REEL_THEMES[fresh.visualTheme];
    onNotify?.(
      isRtl
        ? `تم تطبيق نموذج ريلز مختلف: ${tplMeta?.labelAr || fresh.layoutTemplate} · ${themeMeta?.labelAr || fresh.visualTheme}`
        : `Switched Reel style to: ${tplMeta?.labelEn || fresh.layoutTemplate} · ${themeMeta?.labelEn || fresh.visualTheme}`
    );
  };

  const handleGenerateReel = async () => {
    setErrorMsg('');
    setGeneratingScript(true);
    setIsPlaying(false);

    try {
      let chosenLayout = layoutTemplate;
      let chosenTheme = visualTheme;
      if (autoVaryStyle) {
        const fresh = pickNextFreshReelStyle(layoutTemplate, visualTheme);
        chosenLayout = fresh.layoutTemplate;
        chosenTheme = fresh.visualTheme;
        setLayoutTemplate(chosenLayout);
        setVisualTheme(chosenTheme);
      }

      const objectives = (project.lessonPlan?.objectives || []).map((o) => o.text).filter(Boolean);
      const keyConcepts = (project.analysis?.concepts || []).map((c) => c.term).filter(Boolean);
      const lessonStages = (project.lessonPlan?.contentStages || []).map((s) => ({
        title: s.title,
        summary: s.summary || (s.keyPoints || []).join(' · '),
      }));
      const lessonSummary = [
        project.analysis?.summary || '',
        project.lessonPlan?.warmUp?.hook || '',
        ...(project.interactiveLesson?.stages || []).map((st) => `${st.title}: ${st.body}`),
      ]
        .filter(Boolean)
        .join('\n')
        .slice(0, 7500);

      let createdReel: EducationalReel;
      if (isDemoMode || !isOnline) {
        createdReel = buildLocalFallbackReel(project, tone, chosenTheme, voiceName, chosenLayout);
      } else {
        const res = await apiGenerateEducationalReel({
          title: project.title,
          subject: project.subject,
          stage: project.stage,
          grade: project.grade,
          language: project.language === 'en' ? 'en' : 'ar',
          tone,
          visualTheme: chosenTheme,
          voiceName,
          sceneCount: sceneFormat,
          lessonSummary,
          objectives,
          keyConcepts,
          lessonStages,
          customInstruction: customInstruction.trim() || undefined,
        });
        createdReel = {
          ...res.reel,
          visualTheme: chosenTheme,
          layoutTemplate: chosenLayout,
          aspectRatio,
          resolution,
          fps,
          transitionStyle,
          ambientBed,
          karaokeCaptions,
          customSchoolName: useCustomSchoolBranding ? customSchoolName.trim() || undefined : undefined,
          customTeacherName: useCustomSchoolBranding ? customTeacherName.trim() || undefined : undefined,
        };
      }

      commitReelUpdate({
        ...createdReel,
        aspectRatio,
        resolution,
        fps,
        transitionStyle,
        ambientBed,
        karaokeCaptions,
        customSchoolName: useCustomSchoolBranding ? customSchoolName.trim() || undefined : undefined,
        customTeacherName: useCustomSchoolBranding ? customTeacherName.trim() || undefined : undefined,
      });
      setSceneAudioMap({});
      setActiveSceneIdx(0);
      setSceneProgress(0.3);
      const tplLabel = REEL_LAYOUT_TEMPLATES.find((t) => t.id === chosenLayout);
      onNotify?.(
        isRtl
          ? `تم توليد الريلز التربوي بنموذج «${tplLabel?.labelAr || chosenLayout}» بنجاح!`
          : `Generated 60-second Reel using "${tplLabel?.labelEn || chosenLayout}" template!`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذر توليد فيديو الريلز التربوي. يرجى إعادة المحاولة.'
          : 'Failed to generate educational reel.'
      );
    } finally {
      setGeneratingScript(false);
    }
  };

  const handleGenerateSingleSceneAudio = async (scene: EducationalReelScene) => {
    if (!reel || isDemoMode || !isOnline) {
      setErrorMsg(
        isRtl
          ? 'توليد التعليق الصوتي بالذكاء الاصطناعي يتطلب الاتصال بالإنترنت وتسجيل الدخول بحساب معلّم.'
          : 'AI voiceover requires an online teacher account.'
      );
      return;
    }
    setErrorMsg('');
    setGeneratingAudioId(scene.id);
    try {
      const res = await apiGenerateReelSceneAudio({
        text: scene.narration,
        voiceName: reel.voiceName,
        tone: reel.tone,
        language: project.language === 'en' ? 'en' : 'ar',
      });
      const dur = await measureAudioDuration(res.audioBase64, res.mimeType);
      setSceneAudioMap((prev) => ({
        ...prev,
        [scene.id]: { ...res, durationSec: dur },
      }));
      onNotify?.(isRtl ? `تم توليد التعليق الصوتي لـ «${scene.badge}».` : `Voiceover ready for "${scene.badge}".`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذر توليد الصوت لهذا المشهد.'
          : 'Failed to generate audio for this scene.'
      );
    } finally {
      setGeneratingAudioId(null);
    }
  };

  const handleGenerateAllAudio = async () => {
    if (!reel) return;
    if (isDemoMode || !isOnline) {
      setErrorMsg(
        isRtl
          ? 'توليد التعليق الصوتي بالذكاء الاصطناعي متاح عند تسجيل الدخول بحساب معلّم مع اتصال بالإنترنت.'
          : 'AI voiceover requires signing in online as a teacher.'
      );
      return;
    }

    setErrorMsg('');
    setGeneratingAllAudio(true);
    setIsPlaying(false);

    try {
      setAudioProgressText(
        isRtl
          ? 'جارٍ توليد التعليق الصوتي المتكامل لجميع المشاهد في طلب واحد...'
          : 'Generating unified AI voiceover for all scenes in 1 request...'
      );

      const combinedScript = buildCombinedReelNarration(reel.scenes);
      const res = await apiGenerateReelSceneAudio({
        text: combinedScript,
        voiceName: reel.voiceName,
        tone: reel.tone,
        language: project.language === 'en' ? 'en' : 'ar',
      });

      setAudioProgressText(
        isRtl
          ? 'جارٍ مزامنة الصوت تلقائيًا مع المشاهد...'
          : 'Aligning audio cleanly across scenes...'
      );

      const alignedMap = await splitMasterVoiceoverAcrossScenes(res.audioBase64, reel.scenes);
      setSceneAudioMap(alignedMap);

      onNotify?.(
        isRtl
          ? 'تم توليد ومزامنة التعليق الصوتي العربي لجميع المشاهد بنجاح! يمكنك المعاينة أو تنزيل الفيديو الآن.'
          : 'Unified voiceover generated and synced across all scenes! Ready to preview or export.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذر توليد التعليق الصوتي حاليًا. يرجى الانتظار قليلًا ثم المحاولة مرة أخرى.'
          : 'Could not generate voiceover right now. Please wait a moment and retry.'
      );
    } finally {
      setGeneratingAllAudio(false);
      setAudioProgressText('');
    }
  };

  const handleExportVideo = async () => {
    if (!reel) return;
    setErrorMsg('');
    setIsPlaying(false);
    setExportingVideo(true);
    setExportProgress(2);

    try {
      const reelForExport: EducationalReel = {
        ...reel,
        aspectRatio: reel.aspectRatio || aspectRatio,
        resolution: reel.resolution || resolution,
        fps: reel.fps || fps,
        transitionStyle: reel.transitionStyle || transitionStyle,
        ambientBed: reel.ambientBed || ambientBed,
        karaokeCaptions: reel.karaokeCaptions ?? karaokeCaptions,
        customSchoolName: useCustomSchoolBranding ? customSchoolName.trim() || undefined : undefined,
        customTeacherName: useCustomSchoolBranding ? customTeacherName.trim() || undefined : undefined,
      };
      const { blob, extension } = await exportEducationalReelVideo({
        reel: reelForExport,
        sceneAudioMap,
        sceneImagesMap,
        customLogoUrl: useCustomSchoolBranding && schoolLogoUrl ? schoolLogoUrl : undefined,
        isRtl: project.language !== 'en',
        onProgress: (pct, sIdx) => {
          setExportProgress(pct);
          setActiveSceneIdx(sIdx);
        },
      });
      triggerReelVideoDownload(blob, extension, reel.title || project.title);
      onNotify?.(
        isRtl
          ? `تم تصدير وتنزيل فيديو الريلز (${resolution} · ${aspectRatio} · .${extension}) بنجاح!`
          : `Educational Reel (${resolution} · ${aspectRatio} · .${extension}) exported successfully!`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذر تصدير ملف الفيديو من المتصفح.'
          : 'Could not export Reel video.'
      );
    } finally {
      setExportingVideo(false);
      setExportProgress(0);
    }
  };

  const handleUpdateScene = (idx: number, patch: Partial<EducationalReelScene>) => {
    if (!reel || readOnly) return;
    const nextScenes = reel.scenes.map((sc, i) => (i === idx ? { ...sc, ...patch } : sc));
    commitReelUpdate({ ...reel, scenes: nextScenes });
  };

  const handleMoveScene = (idx: number, delta: -1 | 1) => {
    if (!reel || readOnly) return;
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= reel.scenes.length) return;
    const copy = [...reel.scenes];
    [copy[idx], copy[nextIdx]] = [copy[nextIdx], copy[idx]];
    commitReelUpdate({ ...reel, scenes: copy });
    setActiveSceneIdx(nextIdx);
  };

  const handleCopySocialCaption = async () => {
    if (!reel) return;
    const fullText = `${reel.socialCaption}\n\n${reel.hashtags.join(' ')}`.trim();
    try {
      await navigator.clipboard.writeText(fullText);
      setCopiedCaption(true);
      setTimeout(() => setCopiedCaption(false), 2200);
    } catch {
      // ignore clipboard denial
    }
  };

  return (
    <div className="space-y-6">
      {/* Studio Banner & Configuration */}
      {!readOnly && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5 transition-colors">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-[#A58032] dark:text-[#D8BA75]">
                <Film className="w-4 h-4 shrink-0" />
                <span>
                  {isRtl
                    ? 'استوديو الريلز التربوي (60 ثانية · 9:16)'
                    : '60-Second Educational Reel Studio (9:16 · Gemini Script & Motion Video)'}
                </span>
              </div>
              <h2 className="text-lg sm:text-xl font-extrabold text-[#0B1F3A] dark:text-white">
                {isRtl
                  ? 'تحليل مفاهيم الدرس وتوليد فيديو ريلز ملخّص (60 ثانية)'
                  : 'Analyze Core Concepts & Generate a 60-Second Summary Reel'}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 max-w-2xl leading-relaxed">
                {isRtl
                  ? 'يحلل Gemini المفاهيم الجوهرية للدرس ويكتب سيناريو متكاملًا لمدة 60 ثانية، ثم يُنتج فيديو عموديًا متحركًا (9:16) مع تعليق صوتي عربي جاهز للمعاينة والتنزيل والمشاركة.'
                  : 'Gemini analyzes your lesson’s core concepts into a 60-second summary script, then renders a vertical 9:16 animated summary video with synchronized captions and AI voiceover ready to download or share.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-950 p-1 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setSceneFormat(4)}
                  className={`px-2.5 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                    sceneFormat === 4
                      ? 'bg-[var(--brand-primary)] text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {isRtl ? '4 مشاهد × 15ث (60ث)' : '4 × 15s (60s)'}
                </button>
                <button
                  type="button"
                  onClick={() => setSceneFormat(6)}
                  className={`px-2.5 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                    sceneFormat === 6
                      ? 'bg-[var(--brand-primary)] text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {isRtl ? '6 مشاهد × 10ث (60ث)' : '6 × 10s (60s)'}
                </button>
              </div>

              <button
                type="button"
                onClick={handleShuffleReelStyle}
                className="inline-flex items-center gap-1.5 px-3.5 py-3 rounded-xl border border-[#C6A253]/70 bg-[#FFFDF8] dark:bg-amber-950/25 text-[#0B1F3A] dark:text-amber-200 text-xs font-extrabold hover:bg-[#F8F3E6] dark:hover:bg-amber-950/45 transition-colors whitespace-nowrap shrink-0"
              >
                <Shuffle className="w-4 h-4 text-[#A58032] dark:text-[#D8BA75]" />
                <span>{isRtl ? 'نموذج ريلز مختلف' : 'Shuffle Reel Model'}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleGenerateReel()}
                disabled={generatingScript}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[var(--brand-primary)] text-white text-xs font-extrabold hover:bg-[var(--brand-primary-hover)] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                {generatingScript ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--brand-accent)]" />
                ) : (
                  <Sparkles className="w-4 h-4 text-[var(--brand-accent)]" />
                )}
                <span>
                  {generatingScript
                    ? isRtl
                      ? 'جارٍ تحليل المفاهيم وكتابة السيناريو...'
                      : 'Analyzing Concepts & Writing Script...'
                    : reel
                    ? isRtl
                      ? 'إعادة تحليل وتوليد ريلز 60ث'
                      : 'Regenerate 60s Reel Script'
                    : isRtl
                    ? 'تحليل المفاهيم وتوليد ريلز 60ث'
                    : 'Analyze & Generate 60s Reel'}
                </span>
              </button>
            </div>
          </div>

          {/* 9 Distinct Reel Layout Templates Selector */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-200 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-[#A58032]" />
                <span>
                  {isRtl
                    ? 'قالب وتخطيط شاشة الريلز (9 نماذج إخراجية تربوية)'
                    : 'Reel Layout Template (9 Pedagogical Visual Models)'}
                </span>
              </label>

              <label className="inline-flex items-center gap-2 text-[11px] font-bold text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoVaryStyle}
                  onChange={(e) => setAutoVaryStyle(e.target.checked)}
                  className="w-3.5 h-3.5 rounded accent-[#0B1F3A]"
                />
                <span>
                  {isRtl
                    ? 'تغيير النموذج والألوان تلقائيًا في كل توليد جديد'
                    : 'Auto-rotate model & palette on each generation'}
                </span>
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              {REEL_LAYOUT_TEMPLATES.map((tpl) => {
                const active = layoutTemplate === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      setLayoutTemplate(tpl.id);
                      if (reel) commitReelUpdate({ ...reel, layoutTemplate: tpl.id });
                    }}
                    className={`p-2.5 rounded-xl border text-start transition-colors flex flex-col gap-1.5 ${
                      active
                        ? 'border-[#0B1F3A] dark:border-[#C6A253] bg-[#F8F3E6] dark:bg-amber-950/30 text-[#0B1F3A] dark:text-amber-100 ring-1 ring-[#C6A253]/50'
                        : 'border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:border-[#C6A253]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-extrabold leading-tight">
                        {isRtl ? tpl.labelAr : tpl.labelEn}
                      </span>
                      {active && <Check className="w-3.5 h-3.5 text-[#A58032] shrink-0" />}
                    </div>
                    <p className="text-[10px] opacity-80 leading-snug line-clamp-2">
                      {isRtl ? tpl.descAr : tpl.descEn}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Studio Pro Export & Cinema Settings Bar */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            {/* Aspect Ratio & Resolution */}
            <div className="p-3 rounded-xl bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
              <label className="block text-[11px] font-extrabold text-[#0B1F3A] dark:text-slate-200">
                {isRtl ? 'الأبعاد ودقة التصدير (Full HD)' : 'Aspect Ratio & Resolution'}
              </label>
              <div className="flex gap-1.5">
                {(['9:16', '1:1', '16:9'] as ReelAspectRatio[]).map((ar) => (
                  <button
                    key={ar}
                    type="button"
                    onClick={() => {
                      setAspectRatio(ar);
                      if (reel) commitReelUpdate({ ...reel, aspectRatio: ar });
                    }}
                    className={`flex-1 py-1.5 rounded-lg text-[11px] font-extrabold border transition-colors ${
                      aspectRatio === ar
                        ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {ar}
                  </button>
                ))}
              </div>
              <div className="flex gap-1.5">
                {(['1080p', '720p'] as ReelResolutionPreset[]).map((resPreset) => (
                  <button
                    key={resPreset}
                    type="button"
                    onClick={() => {
                      setResolution(resPreset);
                      if (reel) commitReelUpdate({ ...reel, resolution: resPreset });
                    }}
                    className={`flex-1 py-1 rounded-lg text-[10.5px] font-bold border ${
                      resolution === resPreset
                        ? 'border-[#C6A253] bg-[#F8F3E6] dark:bg-amber-950/30 text-[#0B1F3A] dark:text-amber-200'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500'
                    }`}
                  >
                    {resPreset === '1080p' ? '1080p HD' : '720p Fast'}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    const nextFps: 30 | 60 = fps === 30 ? 60 : 30;
                    setFps(nextFps);
                    if (reel) commitReelUpdate({ ...reel, fps: nextFps });
                  }}
                  className="px-2.5 py-1 rounded-lg text-[10.5px] font-mono-num font-bold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-slate-200"
                >
                  {fps}fps
                </button>
              </div>
            </div>

            {/* Scene Transition & Karaoke Captions */}
            <div className="p-3 rounded-xl bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
              <label className="block text-[11px] font-extrabold text-[#0B1F3A] dark:text-slate-200">
                {isRtl ? 'انتقال المشاهد والترجمة الحية' : 'Transitions & Live Captions'}
              </label>
              <select
                value={transitionStyle}
                onChange={(e) => {
                  const nextTr = e.target.value as ReelTransitionStyle;
                  setTransitionStyle(nextTr);
                  if (reel) commitReelUpdate({ ...reel, transitionStyle: nextTr });
                }}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold text-[#0B1F3A] dark:text-slate-100"
              >
                {REEL_TRANSITIONS.map((tr) => (
                  <option key={tr.id} value={tr.id}>
                    {isRtl ? tr.labelAr : tr.labelEn}
                  </option>
                ))}
              </select>
              <div className="flex flex-wrap items-center gap-3 pt-0.5">
                <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={karaokeCaptions}
                    onChange={(e) => {
                      setKaraokeCaptions(e.target.checked);
                      if (reel) commitReelUpdate({ ...reel, karaokeCaptions: e.target.checked });
                    }}
                    className="w-3.5 h-3.5 rounded accent-[#0B1F3A]"
                  />
                  <Subtitles className="w-3.5 h-3.5 text-[#A58032]" />
                  <span>{isRtl ? 'ترجمة كلمة بكلمة' : 'Karaoke'}</span>
                </label>

                <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showSafeZones}
                    onChange={(e) => setShowSafeZones(e.target.checked)}
                    className="w-3.5 h-3.5 rounded accent-rose-600"
                  />
                  <Eye className="w-3.5 h-3.5 text-rose-500" />
                  <span>{isRtl ? 'حدود Reels/TikTok' : 'Safe Zones'}</span>
                </label>
              </div>
            </div>

            {/* Ambient Background Music Bed + Auto-Ducking */}
            <div className="p-3 rounded-xl bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
              <label className="flex items-center gap-1.5 text-[11px] font-extrabold text-[#0B1F3A] dark:text-slate-200">
                <Music className="w-3.5 h-3.5 text-[#A58032]" />
                <span>{isRtl ? 'خلفية صوتية هادئة (Auto-Ducking)' : 'Ambient Audio Bed (Auto-Duck)'}</span>
              </label>
              <select
                value={ambientBed}
                onChange={(e) => {
                  const nextBed = e.target.value as ReelAmbientBedId;
                  setAmbientBed(nextBed);
                  if (reel) commitReelUpdate({ ...reel, ambientBed: nextBed });
                }}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold text-[#0B1F3A] dark:text-slate-100"
              >
                {REEL_AMBIENT_BEDS.map((bed) => (
                  <option key={bed.id} value={bed.id}>
                    {isRtl ? bed.labelAr : bed.labelEn}
                  </option>
                ))}
              </select>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                {isRtl
                  ? 'تنخفض الخلفية الصوتية تلقائيًا عند التحدث وتُدمج داخل الفيديو المصدّر.'
                  : 'Automatically ducks -12dB whenever voiceover plays and bakes into export.'}
              </p>
            </div>

            {/* School Logo & Teacher Identity */}
            <div className="p-3 rounded-xl bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <label className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-[#0B1F3A] dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useCustomSchoolBranding}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setUseCustomSchoolBranding(checked);
                    if (reel) {
                      commitReelUpdate({
                        ...reel,
                        customSchoolName: checked ? customSchoolName.trim() || undefined : undefined,
                        customTeacherName: checked ? customTeacherName.trim() || undefined : undefined,
                      });
                    }
                  }}
                  className="w-3.5 h-3.5 rounded accent-[#0B1F3A]"
                />
                <span>{isRtl ? 'هوية المدرسة والمعلم في الريلز' : 'School & Teacher Branding'}</span>
              </label>
              <input
                type="text"
                disabled={!useCustomSchoolBranding}
                value={customSchoolName}
                onChange={(e) => {
                  setCustomSchoolName(e.target.value);
                  if (reel && useCustomSchoolBranding) {
                    commitReelUpdate({ ...reel, customSchoolName: e.target.value.trim() || undefined });
                  }
                }}
                placeholder={isRtl ? 'اسم المدرسة / المؤسسة' : 'School name'}
                className="w-full px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] text-[#0B1F3A] dark:text-slate-100 disabled:opacity-50"
              />
              <input
                type="text"
                disabled={!useCustomSchoolBranding}
                value={customTeacherName}
                onChange={(e) => {
                  setCustomTeacherName(e.target.value);
                  if (reel && useCustomSchoolBranding) {
                    commitReelUpdate({ ...reel, customTeacherName: e.target.value.trim() || undefined });
                  }
                }}
                placeholder={isRtl ? 'اسم المعلم / المعدّ' : 'Teacher name'}
                className="w-full px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] text-[#0B1F3A] dark:text-slate-100 disabled:opacity-50"
              />
            </div>
          </div>

          {/* Tone, Visual Theme, Voice & Branding Settings */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
            {/* Educational Tone */}
            <div className="space-y-2">
              <label className="block text-xs font-extrabold text-[#0B1F3A] dark:text-slate-200">
                {isRtl ? 'الأسلوب التربوي للفيديو' : 'Pedagogical Tone'}
              </label>
              <div className="grid grid-cols-2 gap-2">
                {REEL_TONES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setTone(t.id);
                      if (reel) commitReelUpdate({ ...reel, tone: t.id });
                    }}
                    className={`p-2.5 rounded-xl border text-start transition-colors ${
                      tone === t.id
                        ? 'border-[#C6A253] bg-[#F8F3E6] dark:bg-amber-950/30 text-[#0B1F3A] dark:text-amber-200'
                        : 'border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                    }`}
                  >
                    <p className="text-xs font-extrabold">{isRtl ? t.labelAr : t.labelEn}</p>
                    <p className="text-[10px] opacity-80 mt-0.5 line-clamp-1">{t.descAr}</p>
                  </button>
                ))}
              </div>
            </div>

            {/* Visual Theme (6 Color Palettes) */}
            <div className="space-y-2">
              <label className="block text-xs font-extrabold text-[#0B1F3A] dark:text-slate-200">
                {isRtl ? 'هوية التصميم والألوان (6 لوحات)' : 'Visual Palette (6 Themes)'}
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(Object.values(REEL_THEMES) as typeof REEL_THEMES[ReelVisualTheme][]).map((th) => (
                  <button
                    key={th.id}
                    type="button"
                    onClick={() => {
                      setVisualTheme(th.id);
                      if (reel) commitReelUpdate({ ...reel, visualTheme: th.id });
                    }}
                    className={`flex items-center gap-2 p-2 rounded-xl border text-start transition-colors ${
                      visualTheme === th.id
                        ? 'border-[#C6A253] bg-[#F8F3E6] dark:bg-amber-950/30 text-[#0B1F3A] dark:text-amber-200'
                        : 'border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span
                      className="w-5 h-5 rounded-md border border-black/15 shrink-0"
                      style={{ backgroundColor: th.swatch }}
                    />
                    <span className="text-[10.5px] font-bold leading-tight truncate">{isRtl ? th.labelAr : th.labelEn}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* AI Voice & Official Branding */}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-extrabold text-[#0B1F3A] dark:text-slate-200 mb-1.5">
                  {isRtl ? 'نبرة التعليق الصوتي (AI)' : 'AI Voiceover Persona'}
                </label>
                <select
                  value={voiceName}
                  onChange={(e) => {
                    const nextV = e.target.value as ReelVoiceName;
                    setVoiceName(nextV);
                    if (reel) commitReelUpdate({ ...reel, voiceName: nextV });
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-950 text-xs font-bold text-[#0B1F3A] dark:text-slate-100"
                >
                  {REEL_VOICES.map((v) => (
                    <option key={v.id} value={v.id}>
                      {isRtl ? v.labelAr : v.labelEn}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center gap-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={reel ? reel.showOfficialBranding : true}
                  onChange={(e) => {
                    if (reel) commitReelUpdate({ ...reel, showOfficialBranding: e.target.checked });
                  }}
                  className="w-4 h-4 rounded accent-[#0B1F3A]"
                />
                <span>
                  {isRtl
                    ? 'إظهار شعار وترويسة جمعية التعليم الديني الإسلامي'
                    : 'Show Official Association Branding'}
                </span>
              </label>

              <input
                type="text"
                value={customInstruction}
                onChange={(e) => setCustomInstruction(e.target.value)}
                placeholder={
                  isRtl
                    ? 'توجيه اختياري (مثال: ركّز على القصة أو لخص للصف السادس)...'
                    : 'Optional focus note (e.g. emphasize key moral value)...'
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-[#0B1F3A] dark:text-slate-100"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-800 dark:text-red-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}
        </section>
      )}

      {/* Empty State before first generation */}
      {!reel ? (
        <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-12 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-rose-600/10 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
            <Film className="w-8 h-8" />
          </div>
          <div className="space-y-1.5 max-w-lg mx-auto">
            <h3 className="text-base font-extrabold text-[#0B1F3A] dark:text-white">
              {isRtl ? 'لم يتم إنشاء فيديو الريلز لهذا الدرس بعد' : 'No Educational Reel Created Yet'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {isRtl
                ? 'اضغط على «توليد فيديو ريلز تربوي الآن» ليقوم النظام بصياغة 6 مشاهد عمودية متسلسلة من قلب الدرس مع تعليق صوتي عربي واضح وإمكانية تنزيل الفيديو مباشرة.'
                : 'Click "Generate Educational Reel" to craft a 6-scene vertical 9:16 lesson overview with Arabic AI voiceover and direct video export.'}
            </p>
          </div>
          {!readOnly && (
            <button
              type="button"
              onClick={() => void handleGenerateReel()}
              disabled={generatingScript}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[var(--brand-primary)] text-white text-xs font-extrabold hover:bg-[var(--brand-primary-hover)] whitespace-nowrap"
            >
              {generatingScript ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4 text-[var(--brand-accent)]" />}
              <span>{isRtl ? 'توليد فيديو ريلز تربوي الآن' : 'Generate Educational Reel'}</span>
            </button>
          )}
        </div>
      ) : (
        /* Main Studio Split: Core Concepts + 9:16 Live Preview & Export + Scene Script Editor */
        <div className="space-y-5">
          {/* Gemini Core Concepts Summary Strip */}
          {reel.coreConcepts && reel.coreConcepts.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold text-[#0B1F3A] dark:text-white">
                  <Layers className="w-4 h-4 text-[#A58032] dark:text-[#D8BA75] shrink-0" />
                  <span>
                    {isRtl
                      ? 'المفاهيم الجوهرية المستخلصة من الدرس (Gemini Analysis)'
                      : 'Core Lesson Concepts Extracted by Gemini'}
                  </span>
                </div>
                <span className="text-[11px] font-mono-num font-bold text-slate-500 dark:text-slate-400">
                  {isRtl ? 'المدة المستهدفة: 60 ثانية' : 'Target Duration: 60s'} · {reel.coreConcepts.length}{' '}
                  {isRtl ? 'مفاهيم' : 'concepts'}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {reel.coreConcepts.map((concept, idx) => (
                  <div
                    key={`${concept}_${idx}`}
                    className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[#F7F9FC] dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800"
                  >
                    <span className="w-5 h-5 rounded-md bg-[var(--brand-primary)] text-[var(--brand-accent)] text-[11px] font-mono-num font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                      {idx + 1}
                    </span>
                    <span className="text-xs font-bold text-[#0B1F3A] dark:text-slate-200 leading-snug">
                      {concept}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Phone 9:16 Live Preview & Export Column */}
          <div className="lg:col-span-5 xl:col-span-4 space-y-4 lg:sticky lg:top-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-4">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-extrabold text-[#0B1F3A] dark:text-slate-100">
                  {isRtl
                    ? `معاينة حية (${activeDims.aspectRatio} · ${activeDims.resolution})`
                    : `Live Preview (${activeDims.aspectRatio} · ${activeDims.resolution})`}
                </span>
                <span className="font-mono-num text-slate-500 dark:text-slate-400 font-bold">
                  {reel.scenes.length} {isRtl ? 'مشاهد' : 'scenes'} · ~{totalEstimatedSeconds}s
                </span>
              </div>

              {/* Adaptive Multi-Aspect Canvas Screen (9:16, 1:1, or 16:9) */}
              <div
                className={`relative mx-auto w-full rounded-[22px] overflow-hidden border-4 border-slate-900 dark:border-slate-700 shadow-lg bg-slate-950 ${
                  activeDims.aspectRatio === '16:9'
                    ? 'max-w-[440px] aspect-video'
                    : activeDims.aspectRatio === '1:1'
                    ? 'max-w-[340px] aspect-square'
                    : 'max-w-[300px] aspect-[9/16]'
                }`}
              >
                <canvas
                  ref={canvasRef}
                  width={activeDims.width}
                  height={activeDims.height}
                  className="w-full h-full object-contain block"
                />

                {exportingVideo && (
                  <div className="absolute inset-0 bg-slate-950/75 flex flex-col items-center justify-center p-6 text-center text-white space-y-3">
                    <Loader2 className="w-8 h-8 animate-spin text-[#D8BA75]" />
                    <p className="text-xs font-extrabold">
                      {isRtl
                        ? `جارٍ تصدير فيديو ${activeDims.resolution}... ${exportProgress}%`
                        : `Exporting ${activeDims.resolution} video... ${exportProgress}%`}
                    </p>
                    <div className="w-full h-2 rounded-full bg-white/20 overflow-hidden">
                      <div
                        className="h-full bg-[#D8BA75] transition-all duration-200"
                        style={{ width: `${exportProgress}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Playback Controls */}
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (isPlaying) {
                      setIsPlaying(false);
                    } else {
                      if (activeSceneIdx >= reel.scenes.length - 1 && sceneProgress >= 0.99) {
                        setActiveSceneIdx(0);
                        setSceneProgress(0);
                      }
                      setIsPlaying(true);
                    }
                  }}
                  disabled={exportingVideo}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--brand-primary)] text-white text-xs font-bold hover:opacity-95 whitespace-nowrap"
                >
                  {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  <span>{isPlaying ? (isRtl ? 'إيقاف مؤقت' : 'Pause') : isRtl ? 'تشغيل الريلز' : 'Play Reel'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setActiveSceneIdx(0);
                    setSceneProgress(0);
                    setTimeout(() => setIsPlaying(true), 60);
                  }}
                  disabled={exportingVideo}
                  title={isRtl ? 'إعادة من البداية' : 'Restart'}
                  className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[#C6A253]"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setIsMuted((m) => !m)}
                  title={isMuted ? (isRtl ? 'تفعيل الصوت' : 'Unmute') : isRtl ? 'كتم الصوت' : 'Mute'}
                  className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[#C6A253]"
                >
                  {isMuted ? <VolumeX className="w-4 h-4 text-red-500" /> : <Volume2 className="w-4 h-4 text-emerald-600" />}
                </button>
              </div>

              {/* Audio Generation & Video Download CTAs */}
              <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => void handleGenerateAllAudio()}
                    disabled={generatingAllAudio || exportingVideo || isDemoMode || !isOnline}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#C6A253] bg-[#F8F3E6] dark:bg-amber-950/30 text-[#0B1F3A] dark:text-amber-200 text-xs font-extrabold hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
                  >
                    {generatingAllAudio ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Mic className="w-4 h-4 text-[#A58032] dark:text-[#D8BA75]" />
                    )}
                    <span>
                      {generatingAllAudio
                        ? audioProgressText || (isRtl ? 'جارٍ توليد الصوت...' : 'Generating Audio...')
                        : generatedAudioCount === reel.scenes.length
                        ? isRtl
                          ? `تحديث التعليق الصوتي العربي (${generatedAudioCount}/${reel.scenes.length} ✓)`
                          : `Regenerate AI Voiceover (${generatedAudioCount}/${reel.scenes.length} ✓)`
                        : isRtl
                        ? `توليد التعليق الصوتي العربي للمشاهد (${generatedAudioCount}/${reel.scenes.length})`
                        : `Generate AI Voiceover (${generatedAudioCount}/${reel.scenes.length})`}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void handleExportVideo()}
                  disabled={exportingVideo || generatingAllAudio}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  {exportingVideo ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>
                    {exportingVideo
                      ? isRtl
                        ? `جارٍ تسجيل الفيديو (${exportProgress}%)...`
                        : `Recording video (${exportProgress}%)...`
                      : generatedAudioCount > 0
                      ? isRtl
                        ? `تصدير فيديو بالصوت (${activeDims.resolution} · .${exportFormatInfo.ext})`
                        : `Export ${activeDims.resolution} Reel with Audio (.${exportFormatInfo.ext})`
                      : isRtl
                      ? `تصدير فيديو الريلز (${activeDims.aspectRatio} · ${activeDims.resolution})`
                      : `Export Reel Video (${activeDims.aspectRatio} · ${activeDims.resolution})`}
                  </span>
                </button>

                <div
                  className={`px-3 py-2 rounded-xl border text-[10.5px] font-bold flex items-center justify-between gap-2 ${
                    exportFormatInfo.isMp4
                      ? 'bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-300'
                      : 'bg-amber-50/70 dark:bg-amber-950/25 border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-300'
                  }`}
                >
                  <span>{isRtl ? exportFormatInfo.labelAr : exportFormatInfo.labelEn}</span>
                  <span className="font-mono-num uppercase shrink-0">.{exportFormatInfo.ext}</span>
                </div>

                {generatedAudioCount === 0 && !readOnly && (
                  <p className="text-[11px] text-center text-slate-500 dark:text-slate-400">
                    {isRtl
                      ? 'نصيحة: اضغط «توليد التعليق الصوتي العربي» أولاً ليُدمج الصوت والخلفية الموسيقية تلقائيًا — ويُحفظ محليًا في متصفحك.'
                      : 'Tip: Generate AI Voiceover first so narration & ambient bed bake into export (cached locally in IndexedDB).'}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Scene-by-Scene Script & Voiceover Editor Column */}
          <div className="lg:col-span-7 xl:col-span-8 space-y-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                    {isRtl ? 'مشاهد وسيناريو الريلز التربوي (مبني على الدرس)' : 'Lesson-Grounded Reel Scenes'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {isRtl
                      ? 'انقر على أي مشهد لمعاينته فورًا على شاشة الهاتف، ويمكنك تعديل العنوان والنص والتعليق الصوتي بحرية.'
                      : 'Click any scene to preview it live. You can edit headlines, on-screen captions, and spoken narration.'}
                  </p>
                </div>
              </div>

              <div className="space-y-3.5">
                {reel.scenes.map((sc, idx) => {
                  const isActive = idx === activeSceneIdx;
                  const hasAudio = Boolean(sceneAudioMap[sc.id]?.audioBase64);
                  const isBusyAudio = generatingAudioId === sc.id;

                  return (
                    <div
                      key={sc.id}
                      onClick={() => {
                        setIsPlaying(false);
                        setActiveSceneIdx(idx);
                        setSceneProgress(0.35);
                      }}
                      className={`p-4 rounded-xl border transition-colors cursor-pointer space-y-3 ${
                        isActive
                          ? 'border-[#C6A253] bg-[#FFFDF8] dark:bg-slate-800/80'
                          : 'border-slate-200 dark:border-slate-800 bg-[#F7F9FC] dark:bg-slate-950/60 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="w-6 h-6 rounded-lg bg-[#0B1F3A] dark:bg-[#C6A253] text-white dark:text-[#0B1F3A] text-xs font-mono-num font-extrabold flex items-center justify-center">
                            {idx + 1}
                          </span>
                          <span className="text-xs font-extrabold text-[#A58032] dark:text-[#D8BA75]">
                            {sc.badge}
                          </span>
                          <span className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                            · {Math.round(sceneAudioMap[sc.id]?.durationSec || sc.durationSeconds)}s
                          </span>
                          {hasAudio && (
                            <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                              · {isRtl ? 'صوت جاهز ✓' : 'Audio ✓'}
                            </span>
                          )}
                        </div>

                        {!readOnly && (
                          <div className="flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              disabled={isBusyAudio || generatingAllAudio || isDemoMode || !isOnline}
                              onClick={() => void handleGenerateSingleSceneAudio(sc)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200 hover:border-[#C6A253] disabled:opacity-40 whitespace-nowrap"
                            >
                              {isBusyAudio ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : hasAudio ? (
                                <RefreshCw className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <Mic className="w-3 h-3 text-[#A58032]" />
                              )}
                              <span>{hasAudio ? (isRtl ? 'تحديث الصوت' : 'Redo Voice') : isRtl ? 'توليد الصوت' : 'Voice'}</span>
                            </button>

                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMoveScene(idx, -1)}
                              aria-label={isRtl ? 'تحريك لأعلى' : 'Move up'}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 disabled:opacity-35"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === reel.scenes.length - 1}
                              onClick={() => handleMoveScene(idx, 1)}
                              aria-label={isRtl ? 'تحريك لأسفل' : 'Move down'}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 disabled:opacity-35"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>

                      {readOnly ? (
                        <div className="space-y-1.5">
                          <p className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">{sc.headline}</p>
                          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{sc.caption}</p>
                        </div>
                      ) : (
                        <div className="space-y-2.5" onClick={(e) => e.stopPropagation()}>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            <div className="sm:col-span-2">
                              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                                {isRtl ? 'العنوان الظاهر على الشاشة' : 'On-Screen Headline'}
                              </label>
                              <input
                                type="text"
                                value={sc.headline}
                                onChange={(e) => handleUpdateScene(idx, { headline: e.target.value })}
                                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                                {isRtl ? 'كلمة مفتاحية مميزة' : 'Highlight Keyword'}
                              </label>
                              <input
                                type="text"
                                value={sc.highlightKeyword || ''}
                                onChange={(e) => handleUpdateScene(idx, { highlightKeyword: e.target.value || undefined })}
                                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-[#0B1F3A] dark:text-slate-100"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                              {isRtl ? 'النص المختصر على الشاشة' : 'On-Screen Caption'}
                            </label>
                            <textarea
                              rows={2}
                              value={sc.caption}
                              onChange={(e) => handleUpdateScene(idx, { caption: e.target.value })}
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                              {isRtl ? 'نص التعليق الصوتي (يُقرأ صوتيًا في الفيديو)' : 'Voiceover Narration Script'}
                            </label>
                            <textarea
                              rows={2}
                              value={sc.narration}
                              onChange={(e) => handleUpdateScene(idx, { narration: e.target.value })}
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200"
                            />
                          </div>

                          {layoutTemplate === 'quiz_countdown_30s' && (
                            <div>
                              <label className="block text-[11px] font-bold text-emerald-700 dark:text-emerald-400 mb-1">
                                {isRtl ? 'الإجابة التي تُكشف بعد العدّاد (تحدّي 30 ثانية)' : 'Countdown Answer Reveal'}
                              </label>
                              <input
                                type="text"
                                value={sc.quizAnswerReveal || ''}
                                onChange={(e) =>
                                  handleUpdateScene(idx, { quizAnswerReveal: e.target.value || undefined })
                                }
                                placeholder={
                                  isRtl
                                    ? 'مثال: الإجابة الصحيحة هي الإخلاص والصدق في العمل'
                                    : 'e.g. The correct answer is...'
                                }
                                className="w-full px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 text-xs text-[#0B1F3A] dark:text-slate-100"
                              />
                            </div>
                          )}

                          {/* Per-Scene Background Image (Upload Verbatim OR Generate AI Backdrop) */}
                          <div className="pt-1 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 dark:border-slate-800">
                            <div className="flex items-center gap-2">
                              {sceneImagesMap[sc.id] ? (
                                <img
                                  src={sceneImagesMap[sc.id]}
                                  alt={sc.badge}
                                  className="w-10 h-10 rounded-lg object-contain bg-slate-900 border border-slate-200 dark:border-slate-700"
                                />
                              ) : (
                                <div className="w-10 h-10 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center text-slate-400">
                                  <ImagePlus className="w-4 h-4" />
                                </div>
                              )}
                              <div>
                                <p className="text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200">
                                  {isRtl ? 'خلفية المشهد البصرية (Ken Burns)' : 'Scene Visual Backdrop (Ken Burns)'}
                                </p>
                                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                                  {sceneImagesMap[sc.id]
                                    ? isRtl
                                      ? 'صورة مثبّتة كما هي مع حركة تكبير بطيئة'
                                      : 'Image preserved verbatim with slow Ken Burns motion'
                                    : isRtl
                                    ? 'ارفع صورتك كما هي أو ولّد خلفية تربوية'
                                    : 'Upload exact image or generate educational backdrop'}
                                </p>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <label className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200 hover:border-[#C6A253] cursor-pointer whitespace-nowrap">
                                <ImagePlus className="w-3.5 h-3.5 text-[#A58032]" />
                                <span>{isRtl ? 'رفع صورة' : 'Upload'}</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) => {
                                    const file = e.target.files?.[0] || null;
                                    handleUploadSceneImage(sc.id, file);
                                    e.target.value = '';
                                  }}
                                />
                              </label>

                              <button
                                type="button"
                                disabled={generatingVisualId === sc.id || isDemoMode || !isOnline}
                                onClick={() => void handleGenerateSceneAiBackdrop(sc)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-bold text-[#0B1F3A] dark:text-slate-200 hover:border-[#C6A253] disabled:opacity-40 whitespace-nowrap"
                              >
                                {generatingVisualId === sc.id ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Sparkles className="w-3 h-3 text-[#A58032]" />
                                )}
                                <span>{isRtl ? 'خلفية ذكية' : 'AI Backdrop'}</span>
                              </button>

                              {sceneImagesMap[sc.id] && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSceneImagesMap((prev) => {
                                      const copy = { ...prev };
                                      delete copy[sc.id];
                                      return copy;
                                    });
                                  }}
                                  title={isRtl ? 'إزالة الخلفية' : 'Remove image'}
                                  className="p-1.5 rounded-lg border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-1">
                              {isRtl
                                ? 'التوجيه البصري لتوليد الخلفية أو فيديو الذكاء الاصطناعي'
                                : 'AI Visual Direction Prompt'}
                            </label>
                            <input
                              type="text"
                              dir="ltr"
                              value={sc.visualPrompt || ''}
                              onChange={(e) => handleUpdateScene(idx, { visualPrompt: e.target.value })}
                              placeholder="Cinematic educational backdrop, warm lighting, no text..."
                              className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-mono text-slate-700 dark:text-slate-200"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Ready-to-Share Social Caption & Hashtags */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h4 className="text-xs font-extrabold text-[#0B1F3A] dark:text-white">
                  {isRtl ? 'وصف المشاركة والوسوم (جاهز لواتساب وإنستغرام وتلغرام)' : 'Ready-to-Share Caption & Hashtags'}
                </h4>
                <button
                  type="button"
                  onClick={() => void handleCopySocialCaption()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-bold text-[#0B1F3A] dark:text-slate-200 hover:border-[#C6A253] whitespace-nowrap"
                >
                  {copiedCaption ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedCaption ? (isRtl ? 'تم النسخ ✓' : 'Copied ✓') : isRtl ? 'نسخ الوصف' : 'Copy Caption'}</span>
                </button>
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                {reel.socialCaption}
              </p>
              {reel.hashtags.length > 0 && (
                <p className="text-xs font-bold text-[#A58032] dark:text-[#D8BA75] leading-relaxed">
                  {reel.hashtags.join('  ')}
                </p>
              )}
            </div>
          </div>
          </div>
        </div>
      )}
    </div>
  );
};
