import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Award,
  ChevronLeft,
  ChevronRight,
  Clock,
  Crosshair,
  Gamepad2,
  Maximize2,
  Minus,
  Pause,
  Play,
  Plus,
  QrCode,
  RotateCcw,
  Shuffle,
  Trash2,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { AppLanguage, LessonProject, SharedSubmission } from '../types/lesson';
import { buildPublicShareUrl } from '../services/publicUrlService';
import { stripAdaptedTitleSuffix } from '../utils/officialPrepHelper';
import type { WorkspaceTab } from './ProjectWorkspace';

interface ClassroomLiveModeModalProps {
  open: boolean;
  project: LessonProject;
  lang: AppLanguage;
  submissions?: SharedSubmission[];
  isDemoMode: boolean;
  onClose: () => void;
  onLaunchModule: (tab: WorkspaceTab) => void;
}

interface PresenterFrame {
  id: string;
  tag: string;
  title: string;
  subtitle?: string;
  bullets: string[];
  notes?: string;
}

const ROSTER_STORAGE_PREFIX = 'smart_teacher_classroom_roster_v1_';

function playSoftBellChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.6);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1400);
  } catch {
    // Ignore audio context blocks
  }
}

export const ClassroomLiveModeModal: React.FC<ClassroomLiveModeModalProps> = ({
  open,
  project,
  lang,
  submissions = [],
  isDemoMode,
  onClose,
  onLaunchModule,
}) => {
  const isRtl = lang === 'ar';
  const cleanTitle = stripAdaptedTitleSuffix(project.title) || project.title;

  // Build presentation frames from slides first, falling back to interactive lesson / plan phases
  const frames = useMemo<PresenterFrame[]>(() => {
    const slides = project.presentation?.slides || [];
    if (slides.length > 0) {
      return slides.map((s, idx) => ({
        id: s.id || `slide_${idx}`,
        tag: isRtl ? `شريحة ${idx + 1} من ${slides.length}` : `Slide ${idx + 1} of ${slides.length}`,
        title: s.title || cleanTitle,
        subtitle: s.subtitle || undefined,
        bullets: Array.isArray(s.bullets) ? s.bullets.filter(Boolean) : [],
        notes: s.speakerNotes || undefined,
      }));
    }
    const phases = project.lessonPlan?.timeline || [];
    if (phases.length > 0) {
      return phases.map((ph, idx) => ({
        id: ph.id || `phase_${idx}`,
        tag: `${ph.phase} · ${ph.minutes} ${isRtl ? 'د' : 'min'}`,
        title: ph.phase,
        bullets: [ph.teacherRole, ph.studentRole].filter(Boolean),
      }));
    }
    return [
      {
        id: 'intro_0',
        tag: isRtl ? 'افتتاح الحصة' : 'Lesson Start',
        title: cleanTitle,
        subtitle: [project.subject, project.grade].filter(Boolean).join(' · '),
        bullets: (project.lessonPlan?.objectives || []).map((o) => o.text).slice(0, 5),
      },
    ];
  }, [project, cleanTitle, isRtl]);

  const [frameIndex, setFrameIndex] = useState(0);
  const [showNotes, setShowNotes] = useState(false);

  // Classroom Focus Mode: Laser Pointer & Live Team Scoreboard
  const [laserEnabled, setLaserEnabled] = useState(false);
  const [laserPos, setLaserPos] = useState<{ x: number; y: number; visible: boolean }>({
    x: 0,
    y: 0,
    visible: false,
  });
  const [scoreboardOpen, setScoreboardOpen] = useState(false);
  const [teamScores, setTeamScores] = useState<Array<{ id: string; name: string; score: number }>>(() =>
    isRtl
      ? [
          { id: 't1', name: 'مجموعة النور', score: 0 },
          { id: 't2', name: 'مجموعة المعرفة', score: 0 },
          { id: 't3', name: 'مجموعة الريادة', score: 0 },
        ]
      : [
          { id: 't1', name: 'Team A', score: 0 },
          { id: 't2', name: 'Team B', score: 0 },
          { id: 't3', name: 'Team C', score: 0 },
        ]
  );

  // Class Countdown Timer
  const defaultSeconds = Math.max(5, Math.min(180, project.durationMinutes || 35)) * 60;
  const [remainingSec, setRemainingSec] = useState(defaultSeconds);
  const [timerRunning, setTimerRunning] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  // Student QR Panel
  const [qrPanelOpen, setQrPanelOpen] = useState(false);
  const [qrTarget, setQrTarget] = useState<'interactive' | 'competition' | 'game'>('interactive');
  const [qrDataUrl, setQrDataUrl] = useState('');

  // Random Student Picker
  const [pickerOpen, setPickerOpen] = useState(false);
  const rosterKey = `${ROSTER_STORAGE_PREFIX}${project.grade || project.subject || 'default'}`;
  const loadRosterForKey = (key: string): string[] => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((v) => String(v)).filter(Boolean);
        }
      }
    } catch {
      // Ignore storage error
    }
    const fromSubs = Array.from(
      new Set(submissions.map((s) => (s.studentName || '').trim()).filter(Boolean))
    );
    if (fromSubs.length > 0) return fromSubs;
    return isRtl
      ? ['أحمد', 'محمد', 'علي', 'فاطمة', 'زينب', 'مريم', 'يوسف', 'سارة']
      : ['Ali', 'Fatima', 'Yusuf', 'Sara', 'Hassan', 'Maryam', 'Zainab', 'Omar'];
  };
  const [rosterState, setRosterState] = useState<{ key: string; names: string[] }>(() => ({
    key: rosterKey,
    names: loadRosterForKey(rosterKey),
  }));
  const rosterNames = rosterState.key === rosterKey ? rosterState.names : loadRosterForKey(rosterKey);
  const setRosterNames = (updater: string[] | ((prev: string[]) => string[])) => {
    setRosterState((prev) => {
      const base = prev.key === rosterKey ? prev.names : loadRosterForKey(rosterKey);
      const nextNames = typeof updater === 'function' ? updater(base) : updater;
      return { key: rosterKey, names: nextNames };
    });
  };
  const spinTimerRef = useRef<number | null>(null);
  const [newStudentInput, setNewStudentInput] = useState('');
  const [pickedStudent, setPickedStudent] = useState<string | null>(null);
  const [usedStudents, setUsedStudents] = useState<string[]>([]);
  const [excludeUsed, setExcludeUsed] = useState(true);
  const [spinningPicker, setSpinningPicker] = useState(false);

  // Reload roster cleanly when switching to a different grade/subject
  useEffect(() => {
    if (rosterState.key !== rosterKey) {
      setRosterState({ key: rosterKey, names: loadRosterForKey(rosterKey) });
      setUsedStudents([]);
      setPickedStudent(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rosterKey]);

  // Sync roster to localStorage strictly under its own matching key
  useEffect(() => {
    try {
      localStorage.setItem(rosterState.key, JSON.stringify(rosterState.names));
    } catch {
      // Ignore storage error
    }
  }, [rosterState]);

  // Clear picker spin interval cleanly when closing or unmounting
  useEffect(() => {
    if (!open && spinTimerRef.current !== null) {
      window.clearInterval(spinTimerRef.current);
      spinTimerRef.current = null;
      setSpinningPicker(false);
    }
    return () => {
      if (spinTimerRef.current !== null) {
        window.clearInterval(spinTimerRef.current);
        spinTimerRef.current = null;
      }
    };
  }, [open]);

  // Reset frame index & timer when opening
  useEffect(() => {
    if (!open) return;
    setFrameIndex(0);
    setRemainingSec(defaultSeconds);
    setTimerRunning(false);
  }, [open, defaultSeconds]);

  // Countdown tick (pure state updater)
  useEffect(() => {
    if (!open || !timerRunning) return;
    const id = window.setInterval(() => {
      setRemainingSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [open, timerRunning]);

  // Trigger completion chime cleanly outside the state updater when timer hits 0
  useEffect(() => {
    if (open && timerRunning && remainingSec === 0) {
      setTimerRunning(false);
      if (soundEnabledRef.current) playSoftBellChime();
    }
  }, [open, timerRunning, remainingSec]);

  // Keyboard shortcuts (Escape, Left/Right slides, Space for timer when not typing)
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setFrameIndex((i) =>
          isRtl ? Math.max(0, i - 1) : Math.min(frames.length - 1, i + 1)
        );
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setFrameIndex((i) =>
          isRtl ? Math.min(frames.length - 1, i + 1) : Math.max(0, i - 1)
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, frames.length, isRtl, onClose]);

  const studentQrUrl = useMemo(() => {
    if (project.isShared && project.shareToken && !isDemoMode) {
      const base = buildPublicShareUrl(`/?share=${encodeURIComponent(project.shareToken)}`);
      return qrTarget === 'interactive' ? base : `${base}&tab=${qrTarget}`;
    }
    return buildPublicShareUrl(
      `/?demo_preview=${encodeURIComponent(project.id)}&tab=${qrTarget}`
    );
  }, [project.id, project.isShared, project.shareToken, isDemoMode, qrTarget]);

  useEffect(() => {
    if (!open || !qrPanelOpen) return;
    let active = true;
    QRCode.toDataURL(studentQrUrl, {
      width: 420,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0B1F3A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [open, qrPanelOpen, studentQrUrl]);

  if (!open) return null;

  const currentFrame = frames[frameIndex] || frames[0];
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  const formattedTime = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  const isLowTime = remainingSec > 0 && remainingSec <= 120;

  const handleDrawRandomStudent = () => {
    if (rosterNames.length === 0 || spinningPicker) return;
    let pool = excludeUsed
      ? rosterNames.filter((n) => !usedStudents.includes(n))
      : rosterNames;
    if (pool.length === 0) {
      setUsedStudents([]);
      pool = rosterNames;
    }
    setSpinningPicker(true);
    let ticks = 0;
    if (spinTimerRef.current !== null) {
      window.clearInterval(spinTimerRef.current);
    }
    spinTimerRef.current = window.setInterval(() => {
      const temp = pool[Math.floor(Math.random() * pool.length)];
      setPickedStudent(temp);
      ticks += 1;
      if (ticks >= 10) {
        if (spinTimerRef.current !== null) {
          window.clearInterval(spinTimerRef.current);
          spinTimerRef.current = null;
        }
        const winner = pool[Math.floor(Math.random() * pool.length)];
        setPickedStudent(winner);
        if (excludeUsed) {
          setUsedStudents((prev) => (prev.includes(winner) ? prev : [...prev, winner]));
        }
        if (soundEnabledRef.current) playSoftBellChime();
        setSpinningPicker(false);
      }
    }, 65);
  };

  const handleAddStudent = (e: React.FormEvent) => {
    e.preventDefault();
    const parts = newStudentInput
      .split(/[,،\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    setRosterNames((prev) => Array.from(new Set([...prev, ...parts])));
    setNewStudentInput('');
  };

  const hasCompetition = Boolean(
    project.electronicCompetition && (project.electronicCompetition.questions?.length || 0) > 0
  );
  const hasGame = Boolean(project.educationalGame);

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 bg-[#081529] text-white flex flex-col overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={isRtl ? 'وضع الحصة الصفية المباشرة' : 'Live Classroom Mode'}
    >
      {/* Top Classroom Control Bar */}
      <header className="px-4 sm:px-6 py-3 bg-[#0B1F3A] border-b border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-9 h-9 rounded-xl bg-[#C6A253]/20 border border-[#C6A253]/40 flex items-center justify-center shrink-0">
            <Maximize2 className="w-4 h-4 text-[#E5C87B]" />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-[#E5C87B] truncate">
              {isRtl ? 'وضع الحصة الصفية المباشرة' : 'Live Classroom Mode'} · {project.subject}
            </p>
            <h1 className="text-sm sm:text-base font-extrabold text-white truncate">
              {cleanTitle}
            </h1>
          </div>
        </div>

        {/* Live Countdown Timer */}
        <div className="flex items-center gap-1.5 bg-white/8 border border-white/15 rounded-xl px-2.5 py-1.5">
          <Clock
            className={`w-4 h-4 shrink-0 ${
              remainingSec === 0
                ? 'text-rose-400'
                : isLowTime
                ? 'text-amber-300'
                : 'text-[#E5C87B]'
            }`}
          />
          <span
            className={`font-mono-num tabular-nums text-base sm:text-lg font-extrabold min-w-[56px] text-center ${
              remainingSec === 0
                ? 'text-rose-400'
                : isLowTime
                ? 'text-amber-300'
                : 'text-white'
            }`}
          >
            {formattedTime}
          </span>
          <button
            type="button"
            onClick={() => setTimerRunning((v) => !v)}
            className="p-1.5 rounded-lg bg-[#C6A253] text-[#0B1F3A] hover:opacity-90 transition-opacity"
            title={timerRunning ? (isRtl ? 'إيقاف مؤقت' : 'Pause') : isRtl ? 'بدء المؤقت' : 'Start Timer'}
          >
            {timerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => {
              setTimerRunning(false);
              setRemainingSec(defaultSeconds);
            }}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 transition-colors"
            title={isRtl ? 'إعادة ضبط المؤقت' : 'Reset Timer'}
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <div className="hidden md:flex items-center gap-1 ps-1.5 border-s border-white/15">
            {[5, 10, 15, project.durationMinutes || 35].filter((v, i, a) => a.indexOf(v) === i).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setTimerRunning(false);
                  setRemainingSec(m * 60);
                }}
                className="px-2 py-1 rounded-md text-[11px] font-mono-num font-bold text-slate-300 hover:bg-white/15 hover:text-white transition-colors"
              >
                {m}{isRtl ? 'د' : 'm'}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setSoundEnabled((v) => !v)}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
            title={soundEnabled ? (isRtl ? 'كتم الجرس' : 'Mute Chime') : isRtl ? 'تفعيل الجرس' : 'Enable Chime'}
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* Classroom Quick Tools */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setQrPanelOpen((v) => !v);
              if (!qrPanelOpen) setPickerOpen(false);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
              qrPanelOpen
                ? 'bg-[#C6A253] text-[#0B1F3A]'
                : 'bg-white/10 hover:bg-white/20 text-white'
            }`}
          >
            <QrCode className="w-4 h-4" />
            <span className="hidden sm:inline">{isRtl ? 'رمز QR' : 'QR'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setPickerOpen((v) => !v);
              if (!pickerOpen) setQrPanelOpen(false);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
              pickerOpen
                ? 'bg-emerald-500 text-[#081529]'
                : 'bg-white/10 hover:bg-white/20 text-white'
            }`}
          >
            <Shuffle className="w-4 h-4" />
            <span className="hidden sm:inline">{isRtl ? 'اختيار طالب' : 'Pick Student'}</span>
          </button>

          <button
            type="button"
            onClick={() => setLaserEnabled((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
              laserEnabled
                ? 'bg-rose-600 text-white'
                : 'bg-white/10 hover:bg-white/20 text-white'
            }`}
            title={isRtl ? 'مؤشّر تركيز ليزري على الشريحة' : 'Laser Focus Pointer'}
          >
            <Crosshair className="w-4 h-4" />
            <span className="hidden md:inline">{isRtl ? 'مؤشّر ليزر' : 'Laser'}</span>
          </button>

          <button
            type="button"
            onClick={() => setScoreboardOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
              scoreboardOpen
                ? 'bg-[#C6A253] text-[#0B1F3A]'
                : 'bg-white/10 hover:bg-white/20 text-white'
            }`}
            title={isRtl ? 'لوحة نقاط الفرق الصفية' : 'Live Team Scoreboard'}
          >
            <Award className="w-4 h-4" />
            <span className="hidden md:inline">{isRtl ? 'نقاط الفرق' : 'Scores'}</span>
          </button>

          {hasCompetition && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onLaunchModule('competition');
              }}
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-bold transition-colors whitespace-nowrap"
            >
              <Trophy className="w-4 h-4" />
              <span>{isRtl ? 'إطلاق المسابقة' : 'Launch Quiz'}</span>
            </button>
          )}

          {hasGame && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onLaunchModule('game');
              }}
              className="hidden lg:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-violet-600/90 hover:bg-violet-500 text-white text-xs font-bold transition-colors whitespace-nowrap"
            >
              <Gamepad2 className="w-4 h-4" />
              <span>{isRtl ? 'اللعبة' : 'Game'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 text-rose-100 text-xs font-bold transition-colors whitespace-nowrap"
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">{isRtl ? 'إنهاء العرض' : 'Exit'}</span>
          </button>
        </div>
      </header>

      {/* Optional Interactive Live Team Scoreboard Strip */}
      {scoreboardOpen && (
        <div className="px-4 sm:px-6 py-2.5 bg-[#0B1F3A] border-b border-white/10 flex flex-wrap items-center justify-center gap-3">
          {teamScores.map((team) => (
            <div
              key={team.id}
              className="inline-flex items-center gap-2 rounded-xl bg-white/10 border border-white/15 px-3 py-1.5 text-white"
            >
              <span className="text-xs font-bold text-[#E5C87B]">{team.name}</span>
              <button
                type="button"
                onClick={() =>
                  setTeamScores((prev) =>
                    prev.map((t) =>
                      t.id === team.id ? { ...t, score: Math.max(0, t.score - 1) } : t
                    )
                  )
                }
                className="w-6 h-6 rounded-md bg-white/10 hover:bg-white/25 inline-flex items-center justify-center"
                aria-label="Decrease score"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="min-w-[28px] text-center text-sm font-black font-mono-num tabular-nums">
                {team.score}
              </span>
              <button
                type="button"
                onClick={() =>
                  setTeamScores((prev) =>
                    prev.map((t) => (t.id === team.id ? { ...t, score: t.score + 1 } : t))
                  )
                }
                className="w-6 h-6 rounded-md bg-[#C6A253] text-[#0B1F3A] hover:bg-[#E5C87B] inline-flex items-center justify-center"
                aria-label="Increase score"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() =>
              setTeamScores((prev) => prev.map((t) => ({ ...t, score: 0 })))
            }
            className="text-[11px] font-bold text-slate-300 hover:text-white px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/15"
          >
            {isRtl ? 'تصفير' : 'Reset'}
          </button>
        </div>
      )}

      {/* Main Stage + Optional Side Tool Drawer */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Slide / Content Canvas */}
        <main
          onMouseMove={(e) => {
            if (!laserEnabled) return;
            const rect = e.currentTarget.getBoundingClientRect();
            setLaserPos({
              x: e.clientX - rect.left,
              y: e.clientY - rect.top,
              visible: true,
            });
          }}
          onMouseLeave={() => {
            if (laserEnabled) setLaserPos((p) => ({ ...p, visible: false }));
          }}
          className={`relative flex-1 flex flex-col items-center justify-center p-4 sm:p-8 lg:p-10 overflow-y-auto ${
            laserEnabled ? 'cursor-none' : ''
          }`}
        >
          {laserEnabled && laserPos.visible && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute z-50 w-5 h-5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-rose-500 shadow-[0_0_18px_6px_rgba(244,63,94,0.85)] ring-2 ring-white/90"
              style={{ left: `${laserPos.x}px`, top: `${laserPos.y}px` }}
            />
          )}
          <div className="w-full max-w-4xl bg-white text-[#0B1F3A] rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col min-h-[420px] sm:min-h-[480px]">
            <div className="px-6 sm:px-10 py-5 bg-[#0B1F3A] text-white flex items-center justify-between gap-4 border-b-4 border-[#C6A253]">
              <span className="text-xs sm:text-sm font-bold text-[#E5C87B]">
                {currentFrame.tag}
              </span>
              <span className="text-xs text-slate-300 font-semibold truncate">
                {[project.subject, project.grade].filter(Boolean).join(' · ')}
              </span>
            </div>

            <div className="flex-1 p-6 sm:p-10 flex flex-col justify-center space-y-6">
              <div className="space-y-2">
                <h2 className="text-2xl sm:text-4xl font-extrabold text-[#0B1F3A] leading-snug text-balance">
                  {currentFrame.title}
                </h2>
                {currentFrame.subtitle && (
                  <p className="text-base sm:text-lg font-semibold text-slate-600">
                    {currentFrame.subtitle}
                  </p>
                )}
              </div>

              {currentFrame.bullets.length > 0 && (
                <ul className="space-y-3.5">
                  {currentFrame.bullets.map((bullet, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-3 text-base sm:text-xl font-semibold text-slate-800 leading-relaxed"
                    >
                      <span className="w-7 h-7 rounded-lg bg-[#0B1F3A] text-[#E5C87B] text-xs font-extrabold font-mono-num flex items-center justify-center shrink-0 mt-1">
                        {idx + 1}
                      </span>
                      <span className="flex-1">{bullet}</span>
                    </li>
                  ))}
                </ul>
              )}

              {currentFrame.notes && showNotes && (
                <div className="mt-4 p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-950 leading-relaxed">
                  <p className="text-xs font-extrabold text-amber-800 mb-1">
                    {isRtl ? 'ملاحظات المعلم للشريحة:' : 'Teacher Speaker Notes:'}
                  </p>
                  <p>{currentFrame.notes}</p>
                </div>
              )}
            </div>
          </div>
        </main>

        {/* Side Drawer: Instant Student QR */}
        {qrPanelOpen && (
          <aside className="w-full lg:w-[360px] shrink-0 bg-[#0B1F3A] border-t lg:border-t-0 lg:border-s border-white/10 p-5 flex flex-col items-center justify-center gap-4 overflow-y-auto">
            <div className="w-full flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                <QrCode className="w-4 h-4 text-[#E5C87B]" />
                <span>{isRtl ? 'رمز الدخول السريع للطلاب' : 'Instant Student QR'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setQrPanelOpen(false)}
                className="p-1 rounded-md text-slate-300 hover:text-white hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="w-full grid grid-cols-3 gap-1 p-1 rounded-xl bg-white/10 text-xs font-bold">
              {(
                [
                  { id: 'interactive' as const, ar: 'الدرس', en: 'Lesson', ok: true },
                  { id: 'competition' as const, ar: 'المسابقة', en: 'Quiz', ok: hasCompetition },
                  { id: 'game' as const, ar: 'اللعبة', en: 'Game', ok: hasGame },
                ]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  disabled={!item.ok}
                  onClick={() => setQrTarget(item.id)}
                  className={`py-1.5 rounded-lg transition-colors disabled:opacity-35 ${
                    qrTarget === item.id
                      ? 'bg-[#C6A253] text-[#0B1F3A]'
                      : 'text-slate-200 hover:bg-white/10'
                  }`}
                >
                  {isRtl ? item.ar : item.en}
                </button>
              ))}
            </div>

            <div className="bg-white rounded-2xl p-5 shadow-xl w-full max-w-[260px] flex flex-col items-center gap-3">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={isRtl ? 'رمز QR للطلاب' : 'Student QR Code'}
                  className="w-52 h-52 object-contain"
                />
              ) : (
                <div className="w-52 h-52 flex items-center justify-center text-slate-400">
                  <QrCode className="w-12 h-12" />
                </div>
              )}
              <p className="text-xs font-bold text-[#0B1F3A] text-center">
                {isRtl
                  ? 'امسح الرمز بكاميرا هاتفك للمشاركة فورًا'
                  : 'Scan with your phone camera to join'}
              </p>
            </div>

            {(!project.isShared || isDemoMode) && (
              <p className="text-[11px] text-amber-300 text-center leading-relaxed">
                {isRtl
                  ? 'ملاحظة: فعّل «رابط الطلاب» من أدوات QR ليتمكن طلابك من فتح الرابط على أجهزتهم.'
                  : 'Tip: Enable Student Share Link in QR tools so students can open live links on their devices.'}
              </p>
            )}
          </aside>
        )}

        {/* Side Drawer: Fair Random Student Picker */}
        {pickerOpen && (
          <aside className="w-full lg:w-[360px] shrink-0 bg-[#0B1F3A] border-t lg:border-t-0 lg:border-s border-white/10 p-5 flex flex-col gap-4 overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-emerald-400" />
                <span>{isRtl ? 'الاختيار العشوائي للمشاركة' : 'Random Student Picker'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="p-1 rounded-md text-slate-300 hover:text-white hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Winner Spotlight */}
            <div className="rounded-2xl bg-gradient-to-br from-emerald-500/20 to-[#C6A253]/20 border border-emerald-400/40 p-5 text-center space-y-3">
              <p className="text-[11px] font-bold text-emerald-300">
                {isRtl ? 'الطالب المختار للمشاركة' : 'Selected Student'}
              </p>
              <p className="text-2xl sm:text-3xl font-extrabold text-white min-h-[2.25rem]">
                {pickedStudent || (isRtl ? 'اضغط للاختيار' : 'Press Draw')}
              </p>
              <button
                type="button"
                disabled={rosterNames.length === 0 || spinningPicker}
                onClick={handleDrawRandomStudent}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#081529] font-extrabold text-sm transition-colors disabled:opacity-50"
              >
                <Shuffle className={`w-4 h-4 ${spinningPicker ? 'animate-spin' : ''}`} />
                <span>
                  {spinningPicker
                    ? isRtl
                      ? 'جارٍ الاختيار...'
                      : 'Picking...'
                    : isRtl
                    ? 'اختيار طالب عشوائيًا'
                    : 'Draw Random Student'}
                </span>
              </button>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-300">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={excludeUsed}
                  onChange={(e) => setExcludeUsed(e.target.checked)}
                  className="rounded accent-emerald-500"
                />
                <span>{isRtl ? 'عدم تكرار الطالب حتى ينتهي الدور' : 'Avoid repeats until full round'}</span>
              </label>
              {usedStudents.length > 0 && (
                <button
                  type="button"
                  onClick={() => setUsedStudents([])}
                  className="text-[11px] font-bold text-[#E5C87B] hover:underline"
                >
                  {isRtl ? 'تصفير الدور' : 'Reset'}
                </button>
              )}
            </div>

            {/* Add students */}
            <form onSubmit={handleAddStudent} className="flex items-center gap-1.5">
              <input
                type="text"
                value={newStudentInput}
                onChange={(e) => setNewStudentInput(e.target.value)}
                placeholder={isRtl ? 'أضف أسماء (مفصولة بفاصلة)...' : 'Add names (comma separated)...'}
                className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-white/10 border border-white/15 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[#E5C87B]"
              />
              <button
                type="submit"
                className="p-2 rounded-lg bg-[#C6A253] text-[#0B1F3A] hover:opacity-90 shrink-0"
                aria-label={isRtl ? 'إضافة طالب' : 'Add student'}
              >
                <Plus className="w-4 h-4" />
              </button>
            </form>

            {/* Student Roster List */}
            <div className="flex-1 min-h-0 overflow-y-auto space-y-1">
              {rosterNames.map((name) => {
                const used = usedStudents.includes(name);
                return (
                  <div
                    key={name}
                    className={`flex items-center justify-between px-3 py-1.5 rounded-lg text-xs ${
                      pickedStudent === name
                        ? 'bg-emerald-500/25 text-white font-bold'
                        : used
                        ? 'bg-white/5 text-slate-400 line-through'
                        : 'bg-white/8 text-slate-100'
                    }`}
                  >
                    <span className="truncate">{name}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setRosterNames((prev) => prev.filter((n) => n !== name))
                      }
                      className="p-1 text-slate-400 hover:text-rose-300"
                      aria-label={isRtl ? 'حذف الاسم' : 'Remove name'}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </aside>
        )}
      </div>

      {/* Bottom Slide Stepper Footer */}
      <footer className="px-4 sm:px-6 py-3 bg-[#0B1F3A] border-t border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={frameIndex <= 0}
            onClick={() => setFrameIndex((i) => Math.max(0, i - 1))}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold disabled:opacity-35 transition-colors"
          >
            {isRtl ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            <span>{isRtl ? 'الشريحة السابقة' : 'Previous'}</span>
          </button>

          <button
            type="button"
            disabled={frameIndex >= frames.length - 1}
            onClick={() => setFrameIndex((i) => Math.min(frames.length - 1, i + 1))}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#C6A253] hover:bg-[#d7b56a] text-[#0B1F3A] text-xs font-extrabold disabled:opacity-35 transition-colors"
          >
            <span>{isRtl ? 'الشريحة التالية' : 'Next'}</span>
            {isRtl ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
        </div>

        {/* Slide Progress Dots */}
        <div className="flex items-center gap-1.5 overflow-x-auto max-w-full py-1">
          {frames.map((f, idx) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFrameIndex(idx)}
              title={f.title}
              className={`h-2.5 rounded-full transition-all ${
                idx === frameIndex
                  ? 'w-7 bg-[#E5C87B]'
                  : 'w-2.5 bg-white/25 hover:bg-white/45'
              }`}
              aria-label={`${idx + 1}`}
            />
          ))}
        </div>

        <div className="flex items-center gap-2">
          {currentFrame.notes && (
            <button
              type="button"
              onClick={() => setShowNotes((v) => !v)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                showNotes
                  ? 'bg-amber-400 text-[#0B1F3A]'
                  : 'bg-white/10 hover:bg-white/20 text-slate-200'
              }`}
            >
              {isRtl ? 'ملاحظات المعلم' : 'Speaker Notes'}
            </button>
          )}
          <span className="text-xs font-mono-num tabular-nums text-slate-300 font-bold">
            {frameIndex + 1} / {frames.length}
          </span>
        </div>
      </footer>
    </div>
  );
};
