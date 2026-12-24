import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Award,
  BookmarkCheck,
  CheckCircle2,
  Flame,
  Gauge,
  GraduationCap,
  Lightbulb,
  Loader2,
  MessageSquare,
  Play,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
  UserCheck,
  Users,
  Zap,
} from 'lucide-react';
import type { AppLanguage, LessonProject } from '../types/lesson';
import type { LessonModuleId } from '../services/moduleReadiness';
import {
  apiAnalyzeEngagement,
  apiClassroomRoleplayTurn,
  type EngagementBoostResult,
  type RoleplayDifficulty,
  type RoleplayPersonaId,
} from '../services/apiClient';
import { evaluateStudentEnthusiasm } from '../services/studentEngagementAnalyzer';
import { BidiChatText, resolveChatTextDir } from './BidiChatText';

interface ClassroomEngagementAndRoleplayStudioProps {
  project: LessonProject;
  lang: AppLanguage;
  isDemoMode?: boolean;
  isOnline?: boolean;
  onNavigateTab?: (tab: LessonModuleId) => void;
  onNotify?: (message: string) => void;
}

interface RoleplayTurnMessage {
  id: string;
  role: 'teacher' | 'student';
  speakerName: string;
  text: string;
  emotion?: string;
  cooperationScore?: number;
  coachFeedback?: string;
  tacticalTip?: string;
  suggestedAlternative?: string;
}

interface SavedRoleplaySession {
  id: string;
  savedAt: string;
  persona: RoleplayPersonaId;
  difficulty: RoleplayDifficulty;
  scenarioScript: string;
  finalScore: number;
  messages: RoleplayTurnMessage[];
}

const PERSONA_CARDS: {
  id: RoleplayPersonaId;
  arTitle: string;
  enTitle: string;
  arSub: string;
  enSub: string;
  accent: string;
}[] = [
  {
    id: 'disruptive',
    arTitle: 'الطالب المشاغب',
    enTitle: 'Disruptive Student',
    arSub: 'كثير المقاطعة والحديث الجانبي ويبحث عن لفت الانتباه',
    enSub: 'Interrupts, side-talks & tests classroom boundaries',
    accent: 'border-rose-300 bg-rose-50/70 dark:border-rose-800/70 dark:bg-rose-950/30',
  },
  {
    id: 'gifted',
    arTitle: 'الطالب المتميز',
    enTitle: 'Gifted / Fast Finisher',
    arSub: 'ينهي النشاط سريعًا ويشعر بالملل أو يستعجل الإجابات',
    enSub: 'Finishes early, gets bored & blurts out advanced answers',
    accent: 'border-amber-300 bg-amber-50/70 dark:border-amber-800/70 dark:bg-amber-950/30',
  },
  {
    id: 'shy',
    arTitle: 'الطالب الخجول',
    enTitle: 'Shy Student',
    arSub: 'يتردد في المشاركة ويخشى الخطأ أمام زملائه',
    enSub: 'Hesitant to speak up & fears making mistakes',
    accent: 'border-sky-300 bg-sky-50/70 dark:border-sky-800/70 dark:bg-sky-950/30',
  },
  {
    id: 'skeptical',
    arTitle: 'الطالب المجادل',
    enTitle: 'Skeptical Student',
    arSub: 'يعترض على أهمية الدرس ويسأل «ما الفائدة من هذا؟»',
    enSub: 'Challenges lesson relevance & questions activities',
    accent: 'border-violet-300 bg-violet-50/70 dark:border-violet-800/70 dark:bg-violet-950/30',
  },
  {
    id: 'mixed_class',
    arTitle: 'فصل حيّ (مشاغب + متميز)',
    enTitle: 'Mixed Class (Both)',
    arSub: 'تدريب متقدّم لإدارة التباين الصفي في وقت واحد',
    enSub: 'Manage a disruptive student & gifted peer simultaneously',
    accent: 'border-emerald-300 bg-emerald-50/70 dark:border-emerald-800/70 dark:bg-emerald-950/30',
  },
];

function getBoostCacheKey(projectId: string): string {
  return `smart_teacher_engagement_boost_v1_${projectId}`;
}

function getRoleplaySessionsKey(projectId: string): string {
  return `smart_teacher_roleplay_sessions_v1_${projectId}`;
}

function loadSavedBoost(projectId: string): EngagementBoostResult | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(getBoostCacheKey(projectId));
    return raw ? (JSON.parse(raw) as EngagementBoostResult) : null;
  } catch {
    return null;
  }
}

function loadSavedRoleplaySessions(projectId: string): SavedRoleplaySession[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(getRoleplaySessionsKey(projectId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedRoleplaySession[]) : [];
  } catch {
    return [];
  }
}

export const ClassroomEngagementAndRoleplayStudio: React.FC<
  ClassroomEngagementAndRoleplayStudioProps
> = ({
  project,
  lang,
  isDemoMode = false,
  isOnline = true,
  onNavigateTab,
  onNotify,
}) => {
  const isRtl = lang === 'ar';
  const [subMode, setSubMode] = useState<'engagement' | 'roleplay'>('engagement');

  // --- MODE 1: Student Enthusiasm Estimator ---
  const report = useMemo(() => evaluateStudentEnthusiasm(project, lang), [project, lang]);
  const [aiBoost, setAiBoost] = useState<EngagementBoostResult | null>(() =>
    loadSavedBoost(project.id)
  );
  const [boostLoading, setBoostLoading] = useState(false);
  const [boostError, setBoostError] = useState('');

  useEffect(() => {
    setAiBoost(loadSavedBoost(project.id));
    setBoostError('');
  }, [project.id]);

  const handleGenerateAiBoost = async () => {
    if (isDemoMode) {
      setBoostError(
        isRtl
          ? 'توليد توصيات الحماس المخصّصة بالذكاء الاصطناعي يتطلب تسجيل الدخول بحساب المعلم. لا يزال بإمكانك الاستفادة من التحليل الفوري والنصائح الجاهزة أعلاه.'
          : 'AI engagement coaching requires signing in as a teacher. Instant analysis & tips above are ready.'
      );
      return;
    }
    if (!isOnline) {
      setBoostError(
        isRtl ? 'أنت غير متصل بالإنترنت حاليًا.' : 'You are currently offline.'
      );
      return;
    }
    setBoostLoading(true);
    setBoostError('');
    try {
      const res = await apiAnalyzeEngagement({
        title: project.title,
        subject: project.subject,
        grade: project.grade || undefined,
        durationMinutes: project.durationMinutes || 40,
        language: project.language || lang,
        currentScore: report.overallScore,
        summary: project.analysis?.summary || undefined,
        activitiesSummary: report.activitiesSummary,
        weakDimensions: report.weakDimensions,
      });
      setAiBoost(res);
      try {
        window.localStorage.setItem(getBoostCacheKey(project.id), JSON.stringify(res));
      } catch {
        // ignore storage quota errors
      }
      onNotify?.(
        isRtl
          ? 'تم توليد خطة تنشيط حماسية مخصّصة لهذا الدرس بنجاح!'
          : 'Generated tailored enthusiasm boosters for this lesson!'
      );
    } catch (err) {
      setBoostError(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذر توليد توصيات الحماس بالذكاء الاصطناعي.'
          : 'Failed to generate AI enthusiasm tips.'
      );
    } finally {
      setBoostLoading(false);
    }
  };

  // --- MODE 2: Classroom Scenario & Roleplay Simulator ---
  const mainIdeaHint =
    project.analysis?.mainIdeas?.[0]?.title ||
    project.lessonPlan?.objectives?.[0]?.text ||
    project.title;

  const scenarioPresets = useMemo(
    () =>
      isRtl
        ? [
            {
              label: 'مقاطعة أثناء شرح الفكرة الرئيسة',
              persona: 'disruptive' as RoleplayPersonaId,
              text: `أثناء شرحي لمحور «${mainIdeaHint}» في درس «${project.title}»، بدأ طالب في الصف الخلفي يتحدث بصوت مسموع مع زميله ويطلق تعليقات ساخرة لتشتيت الانتباه. أريد احتواء الموقف بهدوء وإعادته للمشاركة دون إحراج أو صراخ.`,
            },
            {
              label: 'طالب متميز أنهى النشاط مبكرًا',
              persona: 'gifted' as RoleplayPersonaId,
              text: `بعد توزيع نشاط درس «${project.title}» بدقيقتين فقط، رفع طالب متميز يده قائلًا إنه أنهى الحل بالكامل ويريد كشف الإجابة بصوت عالٍ قبل أن يفكر بقية زملائه. أريد تحفيزه بمهمة إثرائية والحفاظ على حماس باقي الصف.`,
            },
            {
              label: 'اعتراض «ما فائدة هذا الدرس؟»',
              persona: 'skeptical' as RoleplayPersonaId,
              text: `في بداية التمهيد لدرس «${project.title}»، اعترض أحد الطلاب أمام الصف قائلًا إن الدرس نظري وممل ولا فائدة منه في حياتنا اليومية. أريد إقناعه بأسلوب حواري ذكي وتحويل اعتراضه إلى نقاش ثري.`,
            },
            {
              label: 'صف حيّ: مشاغب ومتميز في آن واحد',
              persona: 'mixed_class' as RoleplayPersonaId,
              text: `أثناء تطبيق النشاط التفاعلي لدرس «${project.title}»، يحاول طالب مشاغب تشتيت مجموعته بينما يستعجل طالب متميز إنهاء العمل وحده دون إشراك زملائه. أريد إدارة التباين الصفي بمرونة وعدالة.`,
            },
          ]
        : [
            {
              label: 'Interruption during key explanation',
              persona: 'disruptive' as RoleplayPersonaId,
              text: `While explaining "${mainIdeaHint}" in "${project.title}", a student at the back keeps side-talking and cracking jokes to distract classmates. I want to redirect them calmly without yelling.`,
            },
            {
              label: 'Gifted student finishes early',
              persona: 'gifted' as RoleplayPersonaId,
              text: `Two minutes into the "${project.title}" activity, a gifted student announces they are done and tries to blurt out the answers before peers finish. I want to channel their energy productively.`,
            },
            {
              label: 'Student questions lesson relevance',
              persona: 'skeptical' as RoleplayPersonaId,
              text: `During the warm-up of "${project.title}", a student asks aloud why they even need to learn this. I want to validate their curiosity and connect the lesson to real life.`,
            },
            {
              label: 'Mixed class: disruptive + gifted',
              persona: 'mixed_class' as RoleplayPersonaId,
              text: `During group work on "${project.title}", one student distracts the table while a fast finisher tries to take over the whole task alone. I want to balance both smoothly.`,
            },
          ],
    [isRtl, mainIdeaHint, project.title]
  );

  const [persona, setPersona] = useState<RoleplayPersonaId>('disruptive');
  const [difficulty, setDifficulty] = useState<RoleplayDifficulty>('realistic');
  const [scenarioScript, setScenarioScript] = useState<string>(scenarioPresets[0].text);
  const [messages, setMessages] = useState<RoleplayTurnMessage[]>([]);
  const [teacherInput, setTeacherInput] = useState('');
  const [cooperationScore, setCooperationScore] = useState<number>(45);
  const [roleplayBusy, setRoleplayBusy] = useState(false);
  const [roleplayError, setRoleplayError] = useState('');
  const [savedSessions, setSavedSessions] = useState<SavedRoleplaySession[]>(() =>
    loadSavedRoleplaySessions(project.id)
  );
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setSavedSessions(loadSavedRoleplaySessions(project.id));
    setMessages([]);
    setRoleplayError('');
    setScenarioScript(scenarioPresets[0].text);
  }, [project.id, scenarioPresets]);

  useEffect(() => {
    if (messages.length > 0) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [messages.length]);

  const latestStudentCoach = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'student' && messages[i].coachFeedback) {
        return messages[i];
      }
    }
    return null;
  }, [messages]);

  const handleStartRoleplay = async () => {
    const cleanScript = scenarioScript.trim();
    if (cleanScript.length < 8) {
      setRoleplayError(
        isRtl
          ? 'يرجى كتابة وصف مختصر لسيناريو الحصة قبل بدء المحاكاة.'
          : 'Please enter a brief lesson scenario before starting.'
      );
      return;
    }
    if (isDemoMode) {
      setRoleplayError(
        isRtl
          ? 'تشغيل المحاكاة التفاعلية بالذكاء الاصطناعي يتطلب تسجيل الدخول بحساب المعلم. يمكنك كتابة السيناريو وحفظه محليًا الآن.'
          : 'Interactive AI roleplay requires signing in as a teacher.'
      );
      return;
    }
    if (!isOnline) {
      setRoleplayError(
        isRtl ? 'الاتصال بالإنترنت مطلوب لتشغيل المحاكاة الحية.' : 'Internet connection is required for live roleplay.'
      );
      return;
    }

    setRoleplayBusy(true);
    setRoleplayError('');
    setMessages([]);
    try {
      const res = await apiClassroomRoleplayTurn({
        lessonTitle: project.title,
        subject: project.subject,
        grade: project.grade || undefined,
        lessonSummary: project.analysis?.summary || undefined,
        scenarioScript: cleanScript,
        persona,
        difficulty,
        language: project.language || lang,
        history: [],
        isOpening: true,
      });

      const openingMsg: RoleplayTurnMessage = {
        id: `rp_${Date.now()}`,
        role: 'student',
        speakerName: res.studentName,
        text: res.studentReply,
        emotion: res.studentEmotion,
        cooperationScore: res.cooperationScore,
        coachFeedback: res.coachFeedback,
        tacticalTip: res.tacticalTip,
        suggestedAlternative: res.suggestedAlternative,
      };
      setMessages([openingMsg]);
      setCooperationScore(res.cooperationScore);
    } catch (err) {
      setRoleplayError(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذر بدء المحاكاة الصفية حاليًا.'
          : 'Failed to start classroom simulation.'
      );
    } finally {
      setRoleplayBusy(false);
    }
  };

  const handleSendTeacherReply = async (overrideText?: string) => {
    const cleanReply = (overrideText ?? teacherInput).trim();
    if (!cleanReply || roleplayBusy) return;
    if (isDemoMode || !isOnline) {
      setRoleplayError(
        isRtl
          ? 'يرجى التأكد من الاتصال بالإنترنت وتسجيل الدخول لإكمال المحاكاة.'
          : 'Please sign in and ensure internet connectivity to continue.'
      );
      return;
    }

    const teacherMsg: RoleplayTurnMessage = {
      id: `rp_t_${Date.now()}`,
      role: 'teacher',
      speakerName: isRtl ? 'المعلم (أنت)' : 'Teacher (You)',
      text: cleanReply,
    };

    const nextHistory = [...messages, teacherMsg];
    setMessages(nextHistory);
    setTeacherInput('');
    setRoleplayBusy(true);
    setRoleplayError('');

    try {
      const res = await apiClassroomRoleplayTurn({
        lessonTitle: project.title,
        subject: project.subject,
        grade: project.grade || undefined,
        lessonSummary: project.analysis?.summary || undefined,
        scenarioScript: scenarioScript.trim(),
        persona,
        difficulty,
        language: project.language || lang,
        history: nextHistory.map((m) => ({ role: m.role, text: m.text })),
        teacherMessage: cleanReply,
        isOpening: false,
      });

      const studentMsg: RoleplayTurnMessage = {
        id: `rp_s_${Date.now()}`,
        role: 'student',
        speakerName: res.studentName,
        text: res.studentReply,
        emotion: res.studentEmotion,
        cooperationScore: res.cooperationScore,
        coachFeedback: res.coachFeedback,
        tacticalTip: res.tacticalTip,
        suggestedAlternative: res.suggestedAlternative,
      };
      setMessages((prev) => [...prev, studentMsg]);
      setCooperationScore(res.cooperationScore);
    } catch (err) {
      setRoleplayError(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذر استلام رد الطالب. يمكنك إعادة الإرسال.'
          : 'Failed to receive student response.'
      );
    } finally {
      setRoleplayBusy(false);
    }
  };

  const handleSaveRoleplaySession = () => {
    if (!scenarioScript.trim()) return;
    const entry: SavedRoleplaySession = {
      id: `sess_${Date.now()}`,
      savedAt: new Date().toISOString(),
      persona,
      difficulty,
      scenarioScript: scenarioScript.trim(),
      finalScore: cooperationScore,
      messages,
    };
    const next = [entry, ...savedSessions].slice(0, 12);
    setSavedSessions(next);
    try {
      window.localStorage.setItem(getRoleplaySessionsKey(project.id), JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
    onNotify?.(
      isRtl
        ? 'تم حفظ سيناريو الحصة وجلسة التدريب في أرشيف هذا الدرس.'
        : 'Saved scenario & roleplay transcript for this lesson.'
    );
  };

  const handleDeleteSavedSession = (id: string) => {
    const next = savedSessions.filter((s) => s.id !== id);
    setSavedSessions(next);
    try {
      window.localStorage.setItem(getRoleplaySessionsKey(project.id), JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  // --- SVG Geometry for Circular Enthusiasm Gauge & Energy Timeline ---
  const gaugeRadius = 56;
  const gaugeCircumference = 2 * Math.PI * gaugeRadius;
  const gaugeDashOffset = gaugeCircumference * (1 - report.overallScore / 100);
  const gaugeStrokeColor =
    report.tier === 'high' ? '#10B981' : report.tier === 'moderate' ? '#F59E0B' : '#EF4444';

  const curveWidth = 640;
  const curveHeight = 170;
  const curvePadX = 36;
  const curvePadY = 24;
  const maxMin = Math.max(
    project.durationMinutes || 40,
    report.energyCurve[report.energyCurve.length - 1]?.minute || 40
  );

  const curvePoints = report.energyCurve.map((pt, idx) => {
    const xRatio = maxMin > 0 ? pt.minute / maxMin : idx / Math.max(1, report.energyCurve.length - 1);
    const x = curvePadX + xRatio * (curveWidth - curvePadX * 2);
    const y = curveHeight - curvePadY - (pt.energy / 100) * (curveHeight - curvePadY * 2);
    return { ...pt, x, y };
  });

  const curveLinePath = curvePoints
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const curveAreaPath =
    curvePoints.length > 1
      ? `${curveLinePath} L ${curvePoints[curvePoints.length - 1].x.toFixed(1)} ${curveHeight - curvePadY} L ${curvePoints[0].x.toFixed(1)} ${curveHeight - curvePadY} Z`
      : '';

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="space-y-6">
      {/* Studio Top Banner & Mode Switcher */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-orange-500 to-rose-600 text-white flex items-center justify-center shadow-sm shrink-0">
            {subMode === 'engagement' ? (
              <Flame className="w-6 h-6" />
            ) : (
              <GraduationCap className="w-6 h-6" />
            )}
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold text-[#0B1F3A] dark:text-white leading-snug">
              {isRtl
                ? 'مقياس حماس الطلاب ومحاكاة إدارة الفصل'
                : 'Student Enthusiasm Estimator & Classroom Roleplay'}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              {isRtl
                ? 'قدّر تفاعل طلابك بناءً على تنوع أنشطة الدرس، وتدرّب عمليًا على إدارة المواقف الصفية قبل دخول الصف.'
                : 'Estimate student engagement from your lesson activities and rehearse classroom management scenarios.'}
            </p>
          </div>
        </div>

        <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
          <button
            type="button"
            onClick={() => setSubMode('engagement')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-extrabold transition-colors ${
              subMode === 'engagement'
                ? 'bg-[#0B1F3A] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
            }`}
          >
            <Gauge className="w-4 h-4 text-[#E5C87B]" />
            <span>{isRtl ? 'حماس الطلاب' : 'Enthusiasm Meter'}</span>
            <span className="font-mono-num text-[11px] opacity-90">({report.overallScore}%)</span>
          </button>
          <button
            type="button"
            onClick={() => setSubMode('roleplay')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-extrabold transition-colors ${
              subMode === 'roleplay'
                ? 'bg-[#0B1F3A] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
            }`}
          >
            <Users className="w-4 h-4 text-[#E5C87B]" />
            <span>{isRtl ? 'سيناريو ومحاكاة الفصل' : 'Classroom Roleplay'}</span>
          </button>
        </div>
      </div>

      {/* ================= SUB-MODE 1: STUDENT ENTHUSIASM ESTIMATOR ================= */}
      {subMode === 'engagement' && (
        <div className="space-y-6">
          {/* Score Gauge + 5-Axis Dimensional Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Circular Gauge Summary Card */}
            <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col items-center justify-between text-center space-y-4">
              <div className="space-y-1">
                <p className="text-[11px] font-extrabold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]">
                  {isRtl ? 'التقدير التفاعلي الفوري للدرس' : 'Live Pedagogical Estimate'}
                </p>
                <h3 className="text-base font-extrabold text-[#0B1F3A] dark:text-white">
                  {isRtl ? 'مؤشر حماس وتفاعل الطلاب' : 'Student Enthusiasm Score'}
                </h3>
              </div>

              <div className="relative w-36 h-36 flex items-center justify-center">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 132 132">
                  <circle
                    cx="66"
                    cy="66"
                    r={gaugeRadius}
                    fill="none"
                    stroke="currentColor"
                    className="text-slate-100 dark:text-slate-800"
                    strokeWidth="12"
                  />
                  <circle
                    cx="66"
                    cy="66"
                    r={gaugeRadius}
                    fill="none"
                    stroke={gaugeStrokeColor}
                    strokeWidth="12"
                    strokeLinecap="round"
                    strokeDasharray={gaugeCircumference}
                    strokeDashoffset={gaugeDashOffset}
                    className="transition-all duration-500"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-3xl font-extrabold font-mono-num text-[#0B1F3A] dark:text-white">
                    {report.overallScore}%
                  </span>
                  <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                    {isRtl ? 'من 100' : 'out of 100'}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <p
                  className={`text-sm font-extrabold ${
                    report.tier === 'high'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : report.tier === 'moderate'
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {report.tierLabel}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {report.summaryText}
                </p>
              </div>

              <div className="w-full pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl bg-[#F7F9FC] dark:bg-slate-800/70 p-2.5">
                  <p className="font-mono-num text-base font-extrabold text-[#0B1F3A] dark:text-white">
                    {report.detectedActivitiesCount}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isRtl ? 'أنشطة وتفاعلات' : 'Activities'}
                  </p>
                </div>
                <div className="rounded-xl bg-[#F7F9FC] dark:bg-slate-800/70 p-2.5">
                  <p className="font-mono-num text-base font-extrabold text-[#0B1F3A] dark:text-white">
                    {report.detectedMethodsCount}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isRtl ? 'استراتيجيات متنوعة' : 'Methods'}
                  </p>
                </div>
              </div>
            </div>

            {/* 5-Axis Dimensional Breakdown */}
            <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col justify-between space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-extrabold text-[#0B1F3A] dark:text-white">
                    {isRtl ? 'تحليل محاور التفاعل الخمسة' : '5-Axis Engagement Breakdown'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {isRtl
                      ? 'يُحتسب التقدير تلقائيًا من خطة التحضير، الألعاب، المسابقات، الشرائح، وتصنيف بلوم.'
                      : 'Calculated live from your prep plan, games, quizzes, slides, and Bloom diversity.'}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={boostLoading}
                  onClick={() => void handleGenerateAiBoost()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white text-xs font-extrabold transition-colors disabled:opacity-60 whitespace-nowrap"
                >
                  {boostLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[var(--brand-accent)]" />
                  ) : (
                    <Sparkles className="w-4 h-4 text-[var(--brand-accent)]" />
                  )}
                  <span>
                    {boostLoading
                      ? isRtl
                        ? 'جارٍ تحليل الدرس...'
                        : 'Analyzing...'
                      : aiBoost
                      ? isRtl
                        ? 'تحديث نصائح الذكاء الاصطناعي'
                        : 'Refresh AI Boosters'
                      : isRtl
                      ? 'توليد أفكار حماسية مخصّصة (AI)'
                      : 'Generate Custom AI Boosters'}
                  </span>
                </button>
              </div>

              <div className="space-y-3.5">
                {report.dimensions.map((dim) => {
                  const barColor =
                    dim.score >= 76
                      ? 'bg-emerald-500'
                      : dim.score >= 55
                      ? 'bg-amber-500'
                      : 'bg-rose-500';
                  return (
                    <div key={dim.id} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-[#0B1F3A] dark:text-slate-100">
                          {dim.label}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:inline">
                            {dim.detail}
                          </span>
                          <span className="font-mono-num font-extrabold text-[#0B1F3A] dark:text-white w-10 text-end">
                            {dim.score}%
                          </span>
                        </div>
                      </div>
                      <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${barColor} transition-all duration-500`}
                          style={{ width: `${Math.max(4, dim.score)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Classroom Energy Timeline SVG */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-orange-500" />
                    <h4 className="text-xs font-extrabold text-[#0B1F3A] dark:text-white">
                      {isRtl
                        ? 'منحنى الانتباه والحماس المتوقّع خلال زمن الحصة'
                        : 'Projected Classroom Energy Curve'}
                    </h4>
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                    0 — {maxMin} {isRtl ? 'دقيقة' : 'min'}
                  </span>
                </div>
                <div className="rounded-xl bg-[#FAFBFD] dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 p-3 overflow-x-auto">
                  <svg
                    viewBox={`0 0 ${curveWidth} ${curveHeight}`}
                    className="w-full min-w-[460px] h-36"
                    aria-label={isRtl ? 'منحنى حماس الطلاب' : 'Student energy curve'}
                  >
                    <defs>
                      <linearGradient id="energyFillGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#F97316" stopOpacity="0.28" />
                        <stop offset="100%" stopColor="#F97316" stopOpacity="0.02" />
                      </linearGradient>
                    </defs>
                    {/* Reference guide lines at 50% & 80% */}
                    {[50, 80].map((lvl) => {
                      const y = curveHeight - curvePadY - (lvl / 100) * (curveHeight - curvePadY * 2);
                      return (
                        <g key={lvl}>
                          <line
                            x1={curvePadX}
                            y1={y}
                            x2={curveWidth - curvePadX}
                            y2={y}
                            stroke="#CBD5E1"
                            strokeDasharray="4 4"
                            strokeWidth="1"
                          />
                          <text x={8} y={y + 3} fontSize="10" fill="#94A3B8" fontFamily="monospace">
                            {lvl}%
                          </text>
                        </g>
                      );
                    })}
                    {curveAreaPath && <path d={curveAreaPath} fill="url(#energyFillGrad)" />}
                    {curveLinePath && (
                      <path
                        d={curveLinePath}
                        fill="none"
                        stroke="#EA580C"
                        strokeWidth="2.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    )}
                    {curvePoints.map((pt, i) => (
                      <g key={i}>
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={pt.isDip ? 5.5 : 4.5}
                          fill={pt.isDip ? '#EF4444' : '#0B1F3A'}
                          stroke="#FFFFFF"
                          strokeWidth="2"
                        />
                        <text
                          x={pt.x}
                          y={curveHeight - 6}
                          textAnchor="middle"
                          fontSize="10"
                          fill="#64748B"
                          fontFamily="monospace"
                        >
                          {pt.minute}m
                        </text>
                      </g>
                    ))}
                  </svg>
                </div>
              </div>
            </div>
          </div>

          {/* Error banner for AI boost if any */}
          {boostError && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <p>{boostError}</p>
            </div>
          )}

          {/* AI Custom Enthusiasm Boosters Panel */}
          {aiBoost && (
            <div className="bg-white dark:bg-slate-900 border border-orange-200 dark:border-orange-900/60 rounded-2xl p-6 space-y-5 shadow-xs">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-orange-700 dark:text-orange-400">
                    <Sparkles className="w-4 h-4" />
                    <span>
                      {isRtl
                        ? 'خطة رفع حماس الطلاب المخصّصة لهذا الدرس (AI)'
                        : 'AI-Tailored Enthusiasm Plan'}
                    </span>
                  </div>
                  {aiBoost.verdict && (
                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed max-w-3xl">
                      {aiBoost.verdict}
                    </p>
                  )}
                </div>
              </div>

              {/* Opening Hook & Closing Challenge */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {aiBoost.attentionHookIdea && (
                  <div className="rounded-xl border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/50 dark:bg-amber-950/20 p-4 space-y-1.5">
                    <p className="text-xs font-extrabold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                      <Zap className="w-4 h-4" />
                      <span>{isRtl ? 'شرارة جذب الانتباه (أول دقيقتين)' : 'Opening Attention Hook (2 min)'}</span>
                    </p>
                    <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                      {aiBoost.attentionHookIdea}
                    </p>
                  </div>
                )}
                {aiBoost.closingChallengeIdea && (
                  <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-4 space-y-1.5">
                    <p className="text-xs font-extrabold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                      <Award className="w-4 h-4" />
                      <span>{isRtl ? 'التحدي الختامي الحماسي (آخر 3 دقائق)' : 'High-Energy Exit Challenge (3 min)'}</span>
                    </p>
                    <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                      {aiBoost.closingChallengeIdea}
                    </p>
                  </div>
                )}
              </div>

              {/* 4 Concrete Energizers */}
              {aiBoost.energyBoosters.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {aiBoost.energyBoosters.map((b, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#FAFBFD] dark:bg-slate-950/60 p-4 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                          {idx + 1}. {b.title}
                        </h4>
                        <span className="font-mono-num text-[11px] font-bold text-orange-700 dark:text-orange-400 whitespace-nowrap shrink-0">
                          {b.durationMinutes} {isRtl ? 'دقائق' : 'min'}
                        </span>
                      </div>
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        {isRtl ? 'التوقيت المقترح: ' : 'When: '}
                        {b.whenToUse}
                      </p>
                      <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                        {b.howToRun}
                      </p>
                      <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                        {isRtl ? 'الأثر المتوقّع: ' : 'Impact: '}
                        {b.expectedImpact}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Instant Actionable Recommendations with Direct Jump Buttons */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Lightbulb className="w-5 h-5 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
              <h3 className="text-base font-extrabold text-[#0B1F3A] dark:text-white">
                {isRtl ? 'نصائح فورية لرفع حماس الطلاب في هذا الدرس' : 'Instant Actionable Tips to Boost Enthusiasm'}
              </h3>
            </div>

            {report.recommendations.length === 0 ? (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30 p-4 flex items-center gap-3 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <span>
                  {isRtl
                    ? 'عمل رائع! درسك يغطي جميع عناصر التفاعل والحماس الصفي الأساسية. جرّب «محاكاة إدارة الفصل» للتدرّب على التقديم.'
                    : 'Great job! Your lesson covers all key engagement pillars. Try Classroom Roleplay to rehearse delivery.'}
                </span>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {report.recommendations.map((rec) => (
                  <div
                    key={rec.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between gap-3 bg-[#FAFBFD] dark:bg-slate-950/50"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="text-xs font-extrabold text-[#0B1F3A] dark:text-white leading-snug">
                          {rec.title}
                        </h4>
                        <span className="font-mono-num text-[11px] font-extrabold text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
                          +{rec.impactPoints}%
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {rec.description}
                      </p>
                    </div>
                    {rec.targetTab && rec.actionLabel && onNavigateTab && (
                      <button
                        type="button"
                        onClick={() => onNavigateTab(rec.targetTab!)}
                        className="self-start inline-flex items-center gap-1.5 text-xs font-extrabold text-[#0B1F3A] dark:text-[var(--brand-accent)] hover:underline"
                      >
                        <span>{rec.actionLabel}</span>
                        {isRtl ? (
                          <ArrowLeft className="w-3.5 h-3.5" />
                        ) : (
                          <ArrowRight className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= SUB-MODE 2: CLASSROOM SCENARIO & ROLEPLAY TRAINER ================= */}
      {subMode === 'roleplay' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left / Setup Column: Scenario Script + Student Persona + Difficulty */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="space-y-1">
                <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                  {isRtl ? '1. اختر شخصية الطالب للتدريب' : '1. Choose AI Student Persona'}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isRtl
                    ? 'سيمثّل المعلم الذكي دور الطالب بواقعية ويتفاعل مع كل كلمة تقولها.'
                    : 'AI will roleplay realistically as the chosen student reacting to your exact words.'}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
                {PERSONA_CARDS.map((p) => {
                  const active = persona === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={roleplayBusy}
                      onClick={() => setPersona(p.id)}
                      className={`text-start p-3 rounded-xl border transition-all ${
                        active
                          ? `${p.accent} ring-2 ring-[#0B1F3A]/20 dark:ring-[#C6A253]/30`
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-[#0B1F3A] dark:text-white">
                          {isRtl ? p.arTitle : p.enTitle}
                        </span>
                        {active && (
                          <UserCheck className="w-4 h-4 text-[#0B1F3A] dark:text-[#E5C87B] shrink-0" />
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 leading-snug">
                        {isRtl ? p.arSub : p.enSub}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Difficulty Selector */}
              <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <label className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-200 block">
                  {isRtl ? '2. مستوى تحدي الموقف الصفي' : '2. Challenge Level'}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'gentle', ar: 'هادئ', en: 'Gentle' },
                      { id: 'realistic', ar: 'واقعي', en: 'Realistic' },
                      { id: 'challenging', ar: 'تحدٍ عالٍ', en: 'Challenging' },
                    ] as { id: RoleplayDifficulty; ar: string; en: string }[]
                  ).map((lvl) => (
                    <button
                      key={lvl.id}
                      type="button"
                      disabled={roleplayBusy}
                      onClick={() => setDifficulty(lvl.id)}
                      className={`py-2 px-2.5 rounded-lg border text-xs font-bold transition-colors ${
                        difficulty === lvl.id
                          ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {isRtl ? lvl.ar : lvl.en}
                    </button>
                  ))}
                </div>
              </div>

              {/* Lesson Scenario Script Editor */}
              <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-200">
                    {isRtl ? '3. اكتب سيناريو الحصة والموقف الصفي' : '3. Write Lesson Scenario Script'}
                  </label>
                </div>

                {/* Quick presets */}
                <div className="flex flex-wrap gap-1.5">
                  {scenarioPresets.map((preset, idx) => (
                    <button
                      key={idx}
                      type="button"
                      disabled={roleplayBusy}
                      onClick={() => {
                        setScenarioScript(preset.text);
                        setPersona(preset.persona);
                      }}
                      className="text-[11px] font-semibold px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-[#0B1F3A] dark:hover:border-[#C6A253] transition-colors"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <textarea
                  dir={resolveChatTextDir(scenarioScript, isRtl)}
                  value={scenarioScript}
                  onChange={(e) => setScenarioScript(e.target.value.slice(0, 1800))}
                  rows={4}
                  placeholder={
                    isRtl
                      ? 'اكتب الموقف الصفي الذي تريد التدرّب عليه أثناء هذا الدرس...'
                      : 'Describe the classroom situation you want to rehearse...'
                  }
                  className={`w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 text-xs leading-relaxed text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#0B1F3A] ${
                    resolveChatTextDir(scenarioScript, isRtl) === 'rtl'
                      ? 'text-right chat-arabic-rtl'
                      : 'text-left'
                  }`}
                />

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={roleplayBusy}
                    onClick={() => void handleStartRoleplay()}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white text-xs font-extrabold transition-colors disabled:opacity-60"
                  >
                    {roleplayBusy && messages.length === 0 ? (
                      <Loader2 className="w-4 h-4 animate-spin text-[var(--brand-accent)]" />
                    ) : messages.length > 0 ? (
                      <RotateCcw className="w-4 h-4 text-[var(--brand-accent)]" />
                    ) : (
                      <Play className="w-4 h-4 text-[var(--brand-accent)]" />
                    )}
                    <span>
                      {messages.length > 0
                        ? isRtl
                          ? 'إعادة بدء المشهد الصفي'
                          : 'Restart Scene'
                        : isRtl
                        ? 'بدء محاكاة إدارة الفصل'
                        : 'Start Classroom Roleplay'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleSaveRoleplaySession}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[var(--brand-accent-strong)] transition-colors"
                    title={isRtl ? 'حفظ السيناريو وجلسة التدريب' : 'Save scenario & session'}
                  >
                    <Save className="w-3.5 h-3.5 text-[var(--brand-accent-strong)]" />
                    <span>{isRtl ? 'حفظ' : 'Save'}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Saved Rehearsals Archive */}
            {savedSessions.length > 0 && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-extrabold text-[#0B1F3A] dark:text-white">
                  <BookmarkCheck className="w-4 h-4 text-emerald-600" />
                  <span>
                    {isRtl
                      ? `سيناريوهات التدريب المحفوظة (${savedSessions.length})`
                      : `Saved Rehearsals (${savedSessions.length})`}
                  </span>
                </div>
                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {savedSessions.map((sess) => {
                    const pMeta = PERSONA_CARDS.find((p) => p.id === sess.persona);
                    return (
                      <div
                        key={sess.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-start justify-between gap-2 bg-[#FAFBFD] dark:bg-slate-950/60"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setPersona(sess.persona);
                            setDifficulty(sess.difficulty);
                            setScenarioScript(sess.scenarioScript);
                            setMessages(sess.messages);
                            setCooperationScore(sess.finalScore);
                          }}
                          className="text-start min-w-0 flex-1 space-y-0.5"
                        >
                          <p className="text-xs font-bold text-[#0B1F3A] dark:text-white truncate">
                            {isRtl ? pMeta?.arTitle : pMeta?.enTitle} ·{' '}
                            <span className="font-mono-num text-emerald-700 dark:text-emerald-400">
                              {sess.finalScore}%
                            </span>
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                            {sess.scenarioScript}
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSavedSession(sess.id)}
                          aria-label={isRtl ? 'حذف الجلسة' : 'Delete session'}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Right / Live Roleplay Arena + Coach Feedback */}
          <div className="lg:col-span-7 space-y-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col">
              {/* Arena Top Bar with Live Student Cooperation Meter */}
              <div className="px-5 py-4 bg-[#0B1F3A] text-white flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <MessageSquare className="w-4 h-4 text-[#E5C87B]" />
                  <span className="text-xs font-extrabold">
                    {isRtl ? 'ساحة التدريب الصفي الحيّ' : 'Live Classroom Rehearsal Arena'}
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <span className="text-[11px] text-slate-300">
                    {isRtl ? 'مستوى تعاون وانضباط الطالب:' : 'Student Cooperation:'}
                  </span>
                  <div className="w-24 h-2 rounded-full bg-white/15 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-500 ${
                        cooperationScore >= 75
                          ? 'bg-emerald-400'
                          : cooperationScore >= 45
                          ? 'bg-amber-400'
                          : 'bg-rose-400'
                      }`}
                      style={{ width: `${Math.max(5, cooperationScore)}%` }}
                    />
                  </div>
                  <span className="font-mono-num text-xs font-extrabold text-[#E5C87B]">
                    {cooperationScore}%
                  </span>
                </div>
              </div>

              {/* Error banner */}
              {roleplayError && (
                <div className="m-4 mb-0 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <p>{roleplayError}</p>
                </div>
              )}

              {/* Chat Messages Area */}
              <div className="p-5 min-h-[300px] max-h-[420px] overflow-y-auto space-y-4 bg-[#FAFBFD] dark:bg-slate-950/50">
                {messages.length === 0 ? (
                  <div className="h-full min-h-[250px] flex flex-col items-center justify-center text-center space-y-3 px-4">
                    <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-[#0B1F3A] dark:text-[#E5C87B] flex items-center justify-center">
                      <GraduationCap className="w-6 h-6" />
                    </div>
                    <div className="space-y-1 max-w-md">
                      <p className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                        {isRtl
                          ? 'جاهز للتدرّب على إدارة الصف في هذا الدرس؟'
                          : 'Ready to rehearse classroom management?'}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        {isRtl
                          ? 'اختر شخصية الطالب (المشاغب أو المتميز أو غيره) واكتب سيناريو الحصة ثم اضغط «بدء محاكاة إدارة الفصل».'
                          : 'Select a student persona, customize your scenario script, and click Start Classroom Roleplay.'}
                      </p>
                    </div>
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isTeacher = msg.role === 'teacher';
                    const msgDir = resolveChatTextDir(msg.text, isRtl);
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isTeacher ? 'items-end' : 'items-start'}`}
                      >
                        <div className="flex items-center gap-2 mb-1 px-1">
                          <span className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300">
                            {msg.speakerName}
                          </span>
                          {!isTeacher && msg.emotion && (
                            <span className="text-[10px] font-bold text-amber-700 dark:text-amber-400">
                              ({msg.emotion})
                            </span>
                          )}
                        </div>
                        <div
                          dir={msgDir}
                          className={`max-w-[88%] rounded-2xl px-4 py-3 text-xs shadow-xs ${
                            msgDir === 'rtl' ? 'text-right' : 'text-left'
                          } ${
                            isTeacher
                              ? 'bg-[#0B1F3A] text-white rounded-te-sm'
                              : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[#0B1F3A] dark:text-slate-100 rounded-ts-sm'
                          }`}
                        >
                          <BidiChatText text={msg.text} defaultRtl={isRtl} />
                        </div>
                      </div>
                    );
                  })
                )}

                {roleplayBusy && messages.length > 0 && (
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C6A253]" />
                    <span>
                      {isRtl ? 'الطالب يتفاعل مع أسلوبك الآن...' : 'Student is reacting to your response...'}
                    </span>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Teacher Response Composer */}
              <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
                {messages.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {(isRtl
                      ? [
                          'أقدّر حماسك، هل يمكنك مساعدتي بكتابة الفكرة على السبورة؟',
                          'سؤال ممتاز! لنسمع رأي زميلين أولًا ثم نربطه بحياتنا اليومية.',
                          'أحتاج تركيزك دقيقتين فقط، وبعدها ستقود فريقك في التحدي.',
                        ]
                      : [
                          'I appreciate your energy—can you help write the key point on the board?',
                          'Great question! Let us hear two classmates first and connect it to real life.',
                          'Give me 2 focused minutes, then you will lead your team in the challenge.',
                        ]
                    ).map((starter, idx) => (
                      <button
                        key={idx}
                        type="button"
                        disabled={roleplayBusy}
                        onClick={() => setTeacherInput(starter)}
                        className="text-[11px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-[#0B1F3A] dark:hover:border-[#C6A253] transition-colors text-start"
                      >
                        {starter}
                      </button>
                    ))}
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSendTeacherReply();
                  }}
                  className="flex items-end gap-2"
                >
                  <textarea
                    dir={resolveChatTextDir(teacherInput, isRtl)}
                    value={teacherInput}
                    onChange={(e) => setTeacherInput(e.target.value.slice(0, 1000))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleSendTeacherReply();
                      }
                    }}
                    disabled={messages.length === 0 || roleplayBusy}
                    rows={2}
                    placeholder={
                      messages.length === 0
                        ? isRtl
                          ? 'اضغط «بدء محاكاة إدارة الفصل» أولًا لبدء المشهد...'
                          : 'Click Start Classroom Roleplay first...'
                        : isRtl
                        ? 'اكتب ردّك كمعلم أمام الصف... (Enter للإرسال)'
                        : 'Type your classroom response as the teacher... (Enter to send)'
                    }
                    className={`flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#FAFBFD] dark:bg-slate-950 px-3.5 py-2.5 text-xs leading-relaxed text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[#0B1F3A] disabled:opacity-60 resize-none ${
                      resolveChatTextDir(teacherInput, isRtl) === 'rtl'
                        ? 'text-right chat-arabic-rtl'
                        : 'text-left'
                    }`}
                  />
                  <button
                    type="submit"
                    disabled={messages.length === 0 || roleplayBusy || !teacherInput.trim()}
                    className="inline-flex items-center gap-1.5 px-4 py-3 rounded-xl bg-[var(--brand-primary)] hover:bg-[var(--brand-primary-hover)] text-white text-xs font-extrabold transition-colors disabled:opacity-50 shrink-0"
                  >
                    <Send className={`w-4 h-4 text-[var(--brand-accent)] ${isRtl ? '-scale-x-100' : ''}`} />
                    <span>{isRtl ? 'إرسال' : 'Send'}</span>
                  </button>
                </form>
              </div>
            </div>

            {/* Discreet Pedagogical Coach Feedback Card */}
            {latestStudentCoach && (
              <div className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900/60 rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-800 dark:text-emerald-400">
                    <ShieldCheck className="w-4 h-4" />
                    <span>{isRtl ? 'توجيه المرشد التربوي الفوري' : 'Instant Pedagogical Coach Feedback'}</span>
                  </div>
                  <span className="text-[11px] font-mono-num font-bold text-slate-500">
                    {isRtl ? `تعاون الطالب: ${cooperationScore}%` : `Cooperation: ${cooperationScore}%`}
                  </span>
                </div>

                {latestStudentCoach.coachFeedback && (
                  <BidiChatText
                    text={latestStudentCoach.coachFeedback}
                    defaultRtl={isRtl}
                    className="text-xs text-slate-700 dark:text-slate-200"
                  />
                )}

                {latestStudentCoach.tacticalTip && (
                  <div
                    dir={resolveChatTextDir(latestStudentCoach.tacticalTip, isRtl)}
                    className={`rounded-xl bg-[#F7F9FC] dark:bg-slate-800/70 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-200 leading-relaxed ${
                      resolveChatTextDir(latestStudentCoach.tacticalTip, isRtl) === 'rtl'
                        ? 'text-right chat-arabic-rtl'
                        : 'text-left'
                    }`}
                  >
                    <span className="font-extrabold text-[#0B1F3A] dark:text-[#E5C87B]">
                      {isRtl ? 'تكتيك الخطوة التالية: ' : 'Next-Step Tactic: '}
                    </span>
                    {latestStudentCoach.tacticalTip}
                  </div>
                )}

                {latestStudentCoach.suggestedAlternative && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <p
                      dir={resolveChatTextDir(latestStudentCoach.suggestedAlternative, isRtl)}
                      className={`text-[11px] text-slate-600 dark:text-slate-300 flex-1 min-w-[200px] leading-relaxed ${
                        resolveChatTextDir(latestStudentCoach.suggestedAlternative, isRtl) === 'rtl'
                          ? 'text-right chat-arabic-rtl'
                          : 'text-left'
                      }`}
                    >
                      <span className="font-bold text-[#0B1F3A] dark:text-white">
                        {isRtl ? 'صياغة مقترحة: ' : 'Try saying: '}
                      </span>
                      «{latestStudentCoach.suggestedAlternative}»
                    </p>
                    <button
                      type="button"
                      disabled={roleplayBusy}
                      onClick={() => setTeacherInput(latestStudentCoach.suggestedAlternative || '')}
                      className="text-[11px] font-extrabold text-[#0B1F3A] dark:text-[#E5C87B] hover:underline whitespace-nowrap"
                    >
                      {isRtl ? 'استخدام هذه الصياغة' : 'Use phrasing'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
