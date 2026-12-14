import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  FileText,
  Headphones,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Sparkles,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import type { AppLanguage, LessonProject, ReelVoiceName } from '../types/lesson';
import { apiGenerateLessonAudio } from '../services/apiClient';
import {
  buildLessonAudioScript,
  estimateSpeechDurationSeconds,
  formatAudioDuration,
  type LessonAudioMode,
} from '../utils/lessonAudioScript';
import {
  hasArabicDeviceVoice,
  isSpeechSupported,
  pauseSpeech,
  resumeSpeech,
  speakText,
  stopSpeech,
  subscribeVoicesChanged,
} from '../services/speechService';

interface LessonAudioBriefingModalProps {
  project: LessonProject;
  lang: AppLanguage;
  initialMode?: LessonAudioMode;
  isDemoMode?: boolean;
  isOnline?: boolean;
  onClose: () => void;
  onNotify?: (message: string) => void;
}

interface CachedAudioClip {
  objectUrl: string;
  blob: Blob;
  chunkCount: number;
  createdAt: number;
}

// Session-level bounded audio cache (LRU, max 6 clips) so teachers re-opening the same lesson
// briefing don't spend extra TTS calls while preventing unbounded Blob/ObjectURL memory leaks.
const MAX_SESSION_AUDIO_CACHE = 6;
const SESSION_AUDIO_CACHE = new Map<string, CachedAudioClip>();

function cacheSessionAudioClip(key: string, clip: CachedAudioClip): void {
  const existing = SESSION_AUDIO_CACHE.get(key);
  if (existing && existing.objectUrl !== clip.objectUrl) {
    try {
      URL.revokeObjectURL(existing.objectUrl);
    } catch {
      // Ignore revoke errors
    }
    SESSION_AUDIO_CACHE.delete(key);
  }
  SESSION_AUDIO_CACHE.set(key, clip);
  while (SESSION_AUDIO_CACHE.size > MAX_SESSION_AUDIO_CACHE) {
    const oldestKey = SESSION_AUDIO_CACHE.keys().next().value;
    if (!oldestKey) break;
    const evicted = SESSION_AUDIO_CACHE.get(oldestKey);
    SESSION_AUDIO_CACHE.delete(oldestKey);
    if (evicted?.objectUrl) {
      try {
        URL.revokeObjectURL(evicted.objectUrl);
      } catch {
        // Ignore revoke errors
      }
    }
  }
}

// Tiny valid 1-sample silent WAV used to unlock HTMLAudioElement inside a user click gesture on iOS/Android
const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

const VOICE_OPTIONS: { id: ReelVoiceName; arName: string; enName: string; arDesc: string; enDesc: string }[] = [
  { id: 'Kore', arName: 'صوت «كوري» الواضح', enName: 'Kore (Clear)', arDesc: 'فصحى واضحة ومتّزنة', enDesc: 'Clear & articulate' },
  { id: 'Charon', arName: 'صوت «شارون» الرصين', enName: 'Charon (Deep)', arDesc: 'نبرة هادئة ومناسبة للسيارة', enDesc: 'Calm, deep educator' },
  { id: 'Zephyr', arName: 'صوت «زفير» الدافئ', enName: 'Zephyr (Warm)', arDesc: 'إيقاع سلس ومريح للأذن', enDesc: 'Warm & conversational' },
  { id: 'Puck', arName: 'صوت «باك» النشيط', enName: 'Puck (Lively)', arDesc: 'طاقة عالية ووضوح سريع', enDesc: 'Energetic & crisp' },
  { id: 'Fenrir', arName: 'صوت «فنرير» الإذاعي', enName: 'Fenrir (Broadcast)', arDesc: 'إلقاء إذاعي رسمي', enDesc: 'Formal broadcast tone' },
];

const PLAYBACK_RATES = [0.85, 1, 1.25, 1.5] as const;

function base64ToWavBlob(base64: string, mimeType = 'audio/wav'): Blob {
  const clean = base64.replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType || 'audio/wav' });
}

function quickTextHash(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const LessonAudioBriefingModal: React.FC<LessonAudioBriefingModalProps> = ({
  project,
  lang,
  initialMode = 'prep_plan',
  isDemoMode = false,
  isOnline = true,
  onClose,
  onNotify,
}) => {
  const isRtl = lang === 'ar';
  const [mode, setMode] = useState<LessonAudioMode>(initialMode);
  const [voiceName, setVoiceName] = useState<ReelVoiceName>('Kore');
  const [scriptText, setScriptText] = useState<string>(() =>
    buildLessonAudioScript(project, initialMode, lang)
  );
  const [showScriptEditor, setShowScriptEditor] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [activeClip, setActiveClip] = useState<CachedAudioClip | null>(null);
  const [downloadedFlash, setDownloadedFlash] = useState(false);

  // Audio player state (always-mounted <audio> element for reliable mobile/desktop gesture unlock)
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const pendingAutoPlayRef = useRef(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<(typeof PLAYBACK_RATES)[number]>(1);

  // Browser direct device speech state
  const [deviceSpeaking, setDeviceSpeaking] = useState(false);
  const [devicePaused, setDevicePaused] = useState(false);
  const [deviceChunkProgress, setDeviceChunkProgress] = useState<{ current: number; total: number }>({
    current: 0,
    total: 0,
  });
  const browserSpeechReady = useMemo(() => isSpeechSupported(), []);
  const [arabicDeviceVoiceAvailable, setArabicDeviceVoiceAvailable] = useState<boolean>(() =>
    hasArabicDeviceVoice()
  );

  // Listen for asynchronous browser voice loading on Chrome / Android / Safari
  useEffect(() => {
    if (!browserSpeechReady) return;
    setArabicDeviceVoiceAvailable(hasArabicDeviceVoice());
    const unsub = subscribeVoicesChanged(() => {
      setArabicDeviceVoiceAvailable(hasArabicDeviceVoice());
    });
    const probeTimer = window.setTimeout(() => {
      setArabicDeviceVoiceAvailable(hasArabicDeviceVoice());
    }, 350);
    return () => {
      unsub();
      window.clearTimeout(probeTimer);
    };
  }, [browserSpeechReady]);

  // Rebuild default script when switching mode or project
  useEffect(() => {
    const built = buildLessonAudioScript(project, mode, lang);
    setScriptText(built);
    setErrorMsg('');
    setInfoMsg('');
    stopSpeech();
    setDeviceSpeaking(false);
    setDevicePaused(false);
    setDeviceChunkProgress({ current: 0, total: 0 });
  }, [project, mode, lang]);

  // Check session cache whenever mode / voice / script changes
  const cacheKey = useMemo(
    () => `${project.id}:${mode}:${voiceName}:${quickTextHash(scriptText)}`,
    [project.id, mode, voiceName, scriptText]
  );

  useEffect(() => {
    const cached = SESSION_AUDIO_CACHE.get(cacheKey) || null;
    setActiveClip(cached);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }, [cacheKey]);

  // Sync playback rate on audio element
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, activeClip]);

  // Prime/unlock audio playback synchronously inside a user click gesture (critical for iOS Safari & Android Chrome)
  const primeDeviceAudioElement = useCallback(() => {
    const el = audioRef.current;
    if (!el) return;
    try {
      if (!el.src || el.src === window.location.href) {
        el.src = SILENT_WAV_DATA_URI;
      }
      el.muted = true;
      const p = el.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          el.pause();
          el.muted = false;
        }).catch(() => {
          el.muted = false;
        });
      } else {
        el.pause();
        el.muted = false;
      }
    } catch {
      el.muted = false;
    }
  }, []);

  const playClipOnDevice = useCallback(
    async (clip: CachedAudioClip) => {
      const el = audioRef.current;
      if (!el) return false;
      try {
        stopSpeech();
        setDeviceSpeaking(false);
        setDevicePaused(false);
        el.muted = false;
        if (el.src !== clip.objectUrl) {
          el.src = clip.objectUrl;
          el.load();
        }
        el.playbackRate = playbackRate;
        await el.play();
        setIsPlaying(true);
        setErrorMsg('');
        return true;
      } catch {
        setIsPlaying(false);
        setInfoMsg(
          isRtl
            ? 'الملف الصوتي جاهز! اضغط على زر «تشغيل الآن» أدناه لبدء الاستماع من جهازك.'
            : 'Audio is ready! Tap "Play Now" below to start listening on your device.'
        );
        return false;
      }
    },
    [isRtl, playbackRate]
  );

  // Auto-play right after activeClip updates when triggered by user click
  useEffect(() => {
    if (activeClip && pendingAutoPlayRef.current) {
      pendingAutoPlayRef.current = false;
      void playClipOnDevice(activeClip);
    }
  }, [activeClip, playClipOnDevice]);

  // Register Media Session controls for lock screen / Bluetooth car audio while commuting
  useEffect(() => {
    if (!activeClip || typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      const ms = navigator.mediaSession;
      if (typeof MediaMetadata !== 'undefined') {
        ms.metadata = new MediaMetadata({
          title: project.title || (isRtl ? 'التحضير الصوتي للدرس' : 'Lesson Audio Briefing'),
          artist: project.subject || (isRtl ? 'المعلّم الذكي' : 'Smart Teacher AI'),
          album: mode === 'prep_plan' ? (isRtl ? 'خطة التحضير الكاملة' : 'Full Prep Plan') : isRtl ? 'ملخص الدرس' : 'Lesson Summary',
        });
      }
      ms.setActionHandler('play', () => {
        void audioRef.current?.play();
      });
      ms.setActionHandler('pause', () => {
        audioRef.current?.pause();
      });
      ms.setActionHandler('seekbackward', () => {
        if (audioRef.current) {
          audioRef.current.currentTime = Math.max(0, audioRef.current.currentTime - 15);
        }
      });
      ms.setActionHandler('seekforward', () => {
        if (audioRef.current) {
          audioRef.current.currentTime = Math.min(
            audioRef.current.duration || 0,
            audioRef.current.currentTime + 15
          );
        }
      });
    } catch {
      // Ignore Media Session errors on unsupported browsers
    }
  }, [activeClip, isRtl, mode, project.subject, project.title]);

  // Stop any audio/speech when closing modal
  useEffect(() => {
    return () => {
      stopSpeech();
      if (audioRef.current) {
        audioRef.current.pause();
      }
    };
  }, []);

  const estimatedSeconds = useMemo(
    () => estimateSpeechDurationSeconds(scriptText, project.language || lang),
    [scriptText, project.language, lang]
  );

  const handleGenerateAiAudio = useCallback(
    async (options?: { autoPlay?: boolean; fallbackNotice?: string }) => {
      const shouldAutoPlay = options?.autoPlay ?? true;
      const trimmed = scriptText.trim();
      if (trimmed.length < 10) {
        setErrorMsg(
          isRtl
            ? 'النص قصير جدًا. تأكد من وجود محتوى كافٍ للتحضير أو الملخص.'
            : 'Script is too short to synthesize.'
        );
        return;
      }

      // If cached already, play directly immediately!
      const cached = SESSION_AUDIO_CACHE.get(cacheKey);
      if (cached) {
        setActiveClip(cached);
        setErrorMsg('');
        setInfoMsg('');
        if (shouldAutoPlay) {
          void playClipOnDevice(cached);
        }
        return;
      }

      if (isDemoMode) {
        setErrorMsg(
          isRtl
            ? 'توليد الملف الصوتي (WAV) بالذكاء الاصطناعي يتطلب تسجيل الدخول بحساب المعلم. يمكنك استخدام خيار «الاستماع المباشر بصوت الجهاز» أدناه.'
            : 'AI WAV audio generation requires signing in as a teacher. You can use direct device speech below.'
        );
        return;
      }
      if (!isOnline) {
        setErrorMsg(
          isRtl
            ? 'أنت غير متصل بالإنترنت حاليًا. يمكنك استخدام «الاستماع المباشر بصوت الجهاز» بدون إنترنت.'
            : 'You are currently offline. Use direct device speech below.'
        );
        return;
      }

      if (shouldAutoPlay) {
        primeDeviceAudioElement();
      }

      stopSpeech();
      setDeviceSpeaking(false);
      setDevicePaused(false);
      setGenerating(true);
      setErrorMsg('');
      setInfoMsg(options?.fallbackNotice || '');

      try {
        const detectedLang = /[\u0600-\u06FF]{4,}/.test(trimmed) ? 'ar' : project.language || lang;
        const res = await apiGenerateLessonAudio({
          text: trimmed.slice(0, 6200),
          mode,
          voiceName,
          language: detectedLang,
        });

        const blob = base64ToWavBlob(res.audioBase64, res.mimeType || 'audio/wav');
        const objectUrl = URL.createObjectURL(blob);
        const clip: CachedAudioClip = {
          objectUrl,
          blob,
          chunkCount: res.chunkCount || 1,
          createdAt: Date.now(),
        };
        cacheSessionAudioClip(cacheKey, clip);
        pendingAutoPlayRef.current = shouldAutoPlay;
        setActiveClip(clip);
        setInfoMsg('');
        onNotify?.(
          isRtl
            ? 'تم تحويل التحضير إلى ملف صوتي (WAV) وبدأ التشغيل مباشرة على جهازك!'
            : 'Audio briefing (.wav) is ready and playing on your device!'
        );
      } catch (err) {
        setInfoMsg('');
        setErrorMsg(
          err instanceof Error
            ? err.message
            : isRtl
            ? 'تعذر توليد الملف الصوتي حاليًا. حاول مرة أخرى أو استخدم صوت الجهاز.'
            : 'Failed to generate audio file. Try again or use device speech.'
        );
      } finally {
        setGenerating(false);
      }
    },
    [
      cacheKey,
      isDemoMode,
      isOnline,
      isRtl,
      lang,
      mode,
      onNotify,
      playClipOnDevice,
      primeDeviceAudioElement,
      project.language,
      scriptText,
      voiceName,
    ]
  );

  const handleTogglePlay = async () => {
    const el = audioRef.current;
    if (!el || !activeClip) return;
    stopSpeech();
    setDeviceSpeaking(false);
    setDevicePaused(false);
    if (el.paused) {
      await playClipOnDevice(activeClip);
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const handleSkip = (deltaSeconds: number) => {
    const el = audioRef.current;
    if (!el || !activeClip) return;
    const next = Math.min(Math.max(0, el.currentTime + deltaSeconds), el.duration || 0);
    el.currentTime = next;
    setCurrentTime(next);
  };

  const handleDownloadWav = () => {
    if (!activeClip) return;
    const safeTitle = (project.title || 'lesson')
      .replace(/[\\/:*?"<>|]/g, '')
      .replace(/\s+/g, '_')
      .slice(0, 50);
    const suffix = mode === 'prep_plan' ? (isRtl ? 'خطة_التحضير' : 'prep_plan') : isRtl ? 'ملخص_الدرس' : 'summary';
    const fileName = `${safeTitle}_${suffix}.wav`;

    const a = document.createElement('a');
    a.href = activeClip.objectUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    setDownloadedFlash(true);
    window.setTimeout(() => setDownloadedFlash(false), 2200);
    onNotify?.(
      isRtl
        ? `تم تنزيل الملف الصوتي (${fileName}) للاستماع إليه أثناء التنقل.`
        : `Downloaded audio file (${fileName}).`
    );
  };

  const handleToggleDeviceSpeech = () => {
    if (deviceSpeaking) {
      stopSpeech();
      setDeviceSpeaking(false);
      setDevicePaused(false);
      setDeviceChunkProgress({ current: 0, total: 0 });
      return;
    }

    // If a high-quality AI clip is already generated for this script, play it directly!
    if (activeClip) {
      void handleTogglePlay();
      return;
    }

    const detectedLang = /[\u0600-\u06FF]{4,}/.test(scriptText) ? 'ar' : project.language || lang;
    const hasNativeArabic = hasArabicDeviceVoice();
    setArabicDeviceVoiceAvailable(hasNativeArabic);

    // If the device has no native Arabic voice (common on desktop browsers / Android without Arabic TTS pack)
    // seamlessly run AI Arabic TTS and auto-play directly on the device!
    if (!browserSpeechReady || (detectedLang === 'ar' && !hasNativeArabic)) {
      if (!isDemoMode && isOnline) {
        void handleGenerateAiAudio({
          autoPlay: true,
          fallbackNotice: isRtl
            ? 'لا يتوفر صوت عربي مثبت في متصفح هذا الجهاز؛ جارٍ تشغيل النطق العربي الفصيح مباشرة عبر الخدمة الصوتية...'
            : 'No Arabic system voice found on this device; starting high-quality Arabic audio playback directly...',
        });
        return;
      }
      setErrorMsg(
        isRtl
          ? 'لا يتوفر صوت عربي مثبت على متصفح هذا الجهاز حاليًا. سجّل الدخول واتصل بالإنترنت لتشغيل النطق العربي الفصيح وتنزيله.'
          : 'No Arabic voice is installed on this browser. Sign in while online to play and download clear Arabic narration.'
      );
      return;
    }

    if (audioRef.current) {
      audioRef.current.pause();
      setIsPlaying(false);
    }

    setErrorMsg('');
    setInfoMsg('');
    setDeviceSpeaking(true);
    setDevicePaused(false);

    const started = speakText(scriptText.slice(0, 4800), detectedLang, {
      rate: playbackRate,
      onStart: () => {
        setDeviceSpeaking(true);
        setDevicePaused(false);
      },
      onProgress: (current, total) => {
        setDeviceChunkProgress({ current, total });
      },
      onEnd: () => {
        setDeviceSpeaking(false);
        setDevicePaused(false);
        setDeviceChunkProgress({ current: 0, total: 0 });
      },
      onStalled: () => {
        setDeviceSpeaking(false);
        setDevicePaused(false);
        if (!isDemoMode && isOnline) {
          void handleGenerateAiAudio({
            autoPlay: true,
            fallbackNotice: isRtl
              ? 'متصفح هذا الجهاز لم يبدأ النطق المدمج مباشرة؛ تم التحويل تلقائيًا إلى النطق العربي الفصيح لتشغيله على جهازك...'
              : 'Device speech engine did not start; switching automatically to high-quality AI audio...',
          });
        } else {
          setErrorMsg(
            isRtl
              ? 'متصفح هذا الجهاز يمنع النطق المدمج حاليًا. استخدم زر «تشغيل وتنزيل الصوت الفصيح (WAV)» للاستماع مباشرة.'
              : 'This browser blocked built-in speech. Use "Generate & Play Audio (.wav)" to listen directly.'
          );
        }
      },
      onError: () => {
        setDeviceSpeaking(false);
        setDevicePaused(false);
        if (!isDemoMode && isOnline) {
          void handleGenerateAiAudio({
            autoPlay: true,
            fallbackNotice: isRtl
              ? 'تعذر تشغيل صوت الجهاز المدمج؛ جارٍ تشغيل الصوت العربي الفصيح مباشرة على جهازك...'
              : 'Device speech failed; starting high-quality AI audio directly on your device...',
          });
        } else {
          setErrorMsg(
            isRtl
              ? 'تعذر تشغيل صوت الجهاز المدمج في هذا المتصفح.'
              : 'Unable to start built-in device speech in this browser.'
          );
        }
      },
    });

    if (!started) {
      setDeviceSpeaking(false);
      if (!isDemoMode && isOnline) {
        void handleGenerateAiAudio({ autoPlay: true });
      }
    }
  };

  const handleToggleDevicePause = () => {
    if (!deviceSpeaking) return;
    if (devicePaused) {
      resumeSpeech();
      setDevicePaused(false);
    } else {
      pauseSpeech();
      setDevicePaused(true);
    }
  };

  const deviceProgressPct =
    deviceChunkProgress.total > 0
      ? Math.min(100, Math.round((deviceChunkProgress.current / deviceChunkProgress.total) * 100))
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={isRtl ? 'استوديو التحضير الصوتي للمعلم' : 'Teacher Audio Briefing Studio'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden my-auto"
      >
        {/* Always-mounted audio element so click gestures can unlock direct device playback on iOS/Android */}
        <audio
          ref={audioRef}
          src={activeClip?.objectUrl}
          playsInline
          preload="auto"
          onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime || 0)}
          onEnded={() => setIsPlaying(false)}
          onPause={() => setIsPlaying(false)}
          onPlay={() => setIsPlaying(true)}
          onError={() => {
            if (activeClip) {
              setIsPlaying(false);
              setErrorMsg(
                isRtl
                  ? 'تعذر فك تشفير الصوت في هذا المتصفح. جرّب إعادة التوليد أو تنزيل ملف WAV مباشرة.'
                  : 'Browser failed to decode audio. Try regenerating or downloading the WAV file.'
              );
            }
          }}
          className="sr-only"
        />

        {/* Header */}
        <div className="px-6 py-4 bg-[#0B1F3A] text-white flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
              <Headphones className="w-5 h-5 text-[#E5C87B]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold truncate">
                {isRtl ? 'الاستماع الصوتي للتحضير أثناء التنقل (TTS)' : 'Audio Prep Briefing (TTS)'}
              </h2>
              <p className="text-xs text-slate-300 truncate mt-0.5">
                {project.title}
                {project.grade ? ` · ${project.grade}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isRtl ? 'إغلاق' : 'Close'}
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {/* 1. Source Content Selector: Official Prep Plan vs Lesson Summary */}
          <div className="space-y-2">
            <label className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-200 block">
              {isRtl ? '1. اختر المحتوى المراد تحويله إلى صوت' : '1. Choose Content to Convert'}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setMode('prep_plan')}
                className={`text-start p-3.5 rounded-xl border transition-all flex items-start gap-3 ${
                  mode === 'prep_plan'
                    ? 'border-[#0B1F3A] dark:border-[#C6A253] bg-[#F7F9FC] dark:bg-slate-800 ring-2 ring-[#C6A253]/25'
                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                    mode === 'prep_plan'
                      ? 'bg-[#0B1F3A] text-[#E5C87B]'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                  }`}
                >
                  <BookOpen className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-white">
                    {isRtl ? 'خطة التحضير الكاملة' : 'Full Prep Plan'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    {isRtl
                      ? 'الأهداف، التمهيد، خطوات الشرح، الشواهد، التوقيت والتقويم.'
                      : 'Objectives, warm-up, stages, citations, timing & assessment.'}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setMode('lesson_summary')}
                className={`text-start p-3.5 rounded-xl border transition-all flex items-start gap-3 ${
                  mode === 'lesson_summary'
                    ? 'border-[#0B1F3A] dark:border-[#C6A253] bg-[#F7F9FC] dark:bg-slate-800 ring-2 ring-[#C6A253]/25'
                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                    mode === 'lesson_summary'
                      ? 'bg-[#0B1F3A] text-[#E5C87B]'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                  }`}
                >
                  <FileText className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-white">
                    {isRtl ? 'ملخص الدرس السريع' : 'Quick Lesson Summary'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    {isRtl
                      ? 'إحاطة مركّزة بالأفكار الرئيسة والمفاهيم والشواهد خلال دقيقتين.'
                      : 'Crisp 1–2 min briefing of main ideas, concepts & key quotes.'}
                  </p>
                </div>
              </button>
            </div>
          </div>

          {/* 2. Voice Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-200">
                {isRtl ? '2. اختيار نبرة الصوت الفصيح' : '2. Choose Voice Tone'}
              </label>
              <span className="text-[11px] font-mono-num tabular-nums text-slate-500 dark:text-slate-400">
                {isRtl
                  ? `المدة التقديرية: ~${formatAudioDuration(estimatedSeconds, lang)}`
                  : `Est. ~${formatAudioDuration(estimatedSeconds, lang)}`}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {VOICE_OPTIONS.map((v) => {
                const selected = voiceName === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    disabled={generating}
                    onClick={() => setVoiceName(v.id)}
                    className={`p-2.5 rounded-xl border text-center transition-all ${
                      selected
                        ? 'border-[#0B1F3A] dark:border-[#C6A253] bg-[#0B1F3A] text-white'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 text-slate-700 dark:text-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <p className="text-[11px] font-extrabold leading-tight">
                      {isRtl ? v.arName.replace('صوت ', '') : v.enName}
                    </p>
                    <p
                      className={`text-[10px] mt-0.5 leading-tight ${
                        selected ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {isRtl ? v.arDesc : v.enDesc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Collapsible Script Preview & Editor */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#FAFBFD] dark:bg-slate-950/60 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowScriptEditor((prev) => !prev)}
              className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-bold text-[#0B1F3A] dark:text-slate-200 hover:bg-slate-100/70 dark:hover:bg-slate-800/60 transition-colors"
            >
              <span>
                {isRtl
                  ? `معاينة وتعديل النص الصوتي (${scriptText.length.toLocaleString('en-US')} حرف)`
                  : `Preview & edit narration script (${scriptText.length} chars)`}
              </span>
              {showScriptEditor ? (
                <ChevronUp className="w-4 h-4 text-slate-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400" />
              )}
            </button>
            {showScriptEditor && (
              <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <textarea
                  value={scriptText}
                  onChange={(e) => setScriptText(e.target.value.slice(0, 6200))}
                  rows={6}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 text-xs leading-relaxed text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#0B1F3A]"
                />
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>
                    {isRtl
                      ? 'يمكنك تعديل أو اختصار النص قبل الاستماع أو التنزيل.'
                      : 'Edit or shorten the text before playing or downloading.'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setScriptText(buildLessonAudioScript(project, mode, lang))}
                    className="font-bold text-[#0B1F3A] dark:text-[#E5C87B] hover:underline"
                  >
                    {isRtl ? 'استعادة النص التلقائي' : 'Reset default script'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Info / Automatic Fallback Status Banner */}
          {infoMsg && (
            <div className="rounded-xl border border-sky-200 dark:border-sky-800/70 bg-sky-50 dark:bg-sky-950/30 px-4 py-3 flex items-start gap-2.5 text-xs text-sky-900 dark:text-sky-200">
              <Volume2 className="w-4 h-4 shrink-0 mt-0.5 text-sky-600 dark:text-sky-400" />
              <p className="leading-relaxed">{infoMsg}</p>
            </div>
          )}

          {/* Error Banner */}
          {errorMsg && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <p className="leading-relaxed">{errorMsg}</p>
            </div>
          )}

          {/* Active Direct Device Speech Player Bar */}
          {deviceSpeaking && (
            <div className="rounded-2xl border border-teal-200 dark:border-teal-800/70 bg-[#0B1F3A] text-white p-4 space-y-3 shadow-md">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Volume2 className="w-4 h-4 text-[#E5C87B]" />
                  <p className="text-xs font-extrabold">
                    {devicePaused
                      ? isRtl
                        ? 'القراءة بصوت الجهاز متوقفة مؤقتًا'
                        : 'Device Voice Paused'
                      : isRtl
                      ? 'جارٍ القراءة مباشرة من صوت الجهاز...'
                      : 'Reading directly with device voice...'}
                  </p>
                </div>
                {deviceChunkProgress.total > 0 && (
                  <span className="text-[11px] font-mono-num tabular-nums text-slate-300">
                    {deviceChunkProgress.current} / {deviceChunkProgress.total}
                  </span>
                )}
              </div>

              <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full bg-[#E5C87B] transition-all duration-300"
                  style={{ width: `${Math.max(8, deviceProgressPct)}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleToggleDevicePause}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#C6A253] hover:bg-[#d5b365] text-[#0B1F3A] text-xs font-extrabold transition-colors"
                  >
                    {devicePaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                    <span>
                      {devicePaused
                        ? isRtl
                          ? 'استئناف'
                          : 'Resume'
                        : isRtl
                        ? 'إيقاف مؤقت'
                        : 'Pause'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleDeviceSpeech}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-rose-200 text-xs font-bold transition-colors"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>{isRtl ? 'إيقاف' : 'Stop'}</span>
                  </button>
                </div>
                <span className="text-[11px] text-slate-300 font-mono-num tabular-nums">
                  {playbackRate}x
                </span>
              </div>
            </div>
          )}

          {/* 4. Generated WAV Commute Audio Player */}
          {activeClip && (
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800/70 bg-gradient-to-br from-[#0B1F3A] to-[#132C4E] text-white p-5 space-y-4 shadow-md">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                  <p className="text-xs font-extrabold text-white">
                    {mode === 'prep_plan'
                      ? isRtl
                        ? 'ملف خطة التحضير الصوتي جاهز للتشغيل والتنزيل'
                        : 'Prep Plan Audio Ready'
                      : isRtl
                      ? 'ملف ملخص الدرس الصوتي جاهز للتشغيل والتنزيل'
                      : 'Lesson Summary Audio Ready'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  {PLAYBACK_RATES.map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => setPlaybackRate(rate)}
                      className={`px-2 py-1 rounded-md text-[11px] font-mono-num tabular-nums font-bold transition-colors ${
                        playbackRate === rate
                          ? 'bg-[#C6A253] text-[#0B1F3A]'
                          : 'bg-white/10 text-slate-200 hover:bg-white/20'
                      }`}
                    >
                      {rate}x
                    </button>
                  ))}
                </div>
              </div>

              {/* Progress scrubber */}
              <div className="space-y-1.5">
                <input
                  type="range"
                  min={0}
                  max={duration || 1}
                  step={0.1}
                  value={Math.min(currentTime, duration || 1)}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    if (audioRef.current) {
                      audioRef.current.currentTime = next;
                    }
                    setCurrentTime(next);
                  }}
                  aria-label={isRtl ? 'شريط التقدم الصوتي' : 'Audio seek bar'}
                  className="w-full accent-[#E5C87B] cursor-pointer"
                />
                <div className="flex items-center justify-between text-[11px] font-mono-num tabular-nums text-slate-300">
                  <span>{formatClock(currentTime)}</span>
                  <span>{formatClock(duration)}</span>
                </div>
              </div>

              {/* Transport Controls & Download */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSkip(-15)}
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold transition-colors"
                    title={isRtl ? 'الرجوع 15 ثانية' : 'Back 15s'}
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span className="font-mono-num tabular-nums">15</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleTogglePlay()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#C6A253] hover:bg-[#d5b365] text-[#0B1F3A] text-xs font-extrabold transition-colors shadow-sm"
                  >
                    {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    <span>{isPlaying ? (isRtl ? 'إيقاف مؤقت' : 'Pause') : isRtl ? 'تشغيل الآن' : 'Play Now'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSkip(15)}
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold transition-colors"
                    title={isRtl ? 'تقديم 15 ثانية' : 'Forward 15s'}
                  >
                    <span className="font-mono-num tabular-nums">15</span>
                    <RotateCw className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleDownloadWav}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold transition-colors"
                >
                  {downloadedFlash ? <Check className="w-4 h-4" /> : <Download className="w-4 h-4" />}
                  <span>
                    {downloadedFlash
                      ? isRtl
                        ? 'تم التنزيل!'
                        : 'Downloaded!'
                      : isRtl
                      ? 'تنزيل ملف صوتي (WAV)'
                      : 'Download Audio (.wav)'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* 5. Action Buttons: Direct AI Play + Direct Device Speech */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              disabled={generating}
              onClick={() => void handleGenerateAiAudio({ autoPlay: true })}
              className="flex-1 min-w-[220px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white text-xs font-extrabold transition-colors disabled:opacity-60"
            >
              {generating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--brand-accent)]" />
                  <span>
                    {isRtl
                      ? 'جارٍ تجهيز وتشغيل الصوت العربي الفصيح...'
                      : 'Synthesizing & starting audio playback...'}
                  </span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 text-[var(--brand-accent)]" />
                  <span>
                    {activeClip
                      ? isRtl
                        ? 'تشغيل / إعادة توليد الصوت الفصيح (WAV)'
                        : 'Play / Regenerate Audio (.wav)'
                      : isRtl
                      ? 'تشغيل وتنزيل الصوت الفصيح مباشرة (WAV)'
                      : 'Generate & Play Directly (.wav)'}
                  </span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={generating}
              onClick={handleToggleDeviceSpeech}
              className={`inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl border text-xs font-bold transition-colors whitespace-nowrap ${
                deviceSpeaking
                  ? 'border-rose-300 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
            >
              {deviceSpeaking ? (
                <Square className="w-3.5 h-3.5" />
              ) : (
                <Volume2 className="w-4 h-4 text-[var(--brand-accent-strong)]" />
              )}
              <span>
                {deviceSpeaking
                  ? isRtl
                    ? 'إيقاف القراءة'
                    : 'Stop Reading'
                  : arabicDeviceVoiceAvailable
                  ? isRtl
                    ? 'استماع فوري بصوت الجهاز'
                    : 'Instant Device Voice'
                  : isRtl
                  ? 'استماع مباشر من الجهاز'
                  : 'Play Directly on Device'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
