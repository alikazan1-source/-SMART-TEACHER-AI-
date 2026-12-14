import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  BookOpen,
  Check,
  Copy,
  Download,
  ExternalLink,
  Film,
  Gamepad2,
  Globe,
  Layers,
  Link2,
  Loader2,
  Lock,
  Maximize2,
  MessageSquareShare,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  ShieldAlert,
  Smartphone,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import type { AppLanguage, LessonProject, SharedSubmission } from '../types/lesson';
import {
  fetchSharedActivityResults,
  toggleProjectShareLink,
} from '../services/projectService';
import { buildPublicShareUrl } from '../services/publicUrlService';
import type { WorkspaceTab } from './ProjectWorkspace';
import { BulkQrBadgesModal } from './BulkQrBadgesModal';

type QrTargetTab = 'interactive' | 'competition' | 'game' | 'reel' | 'plan';
type FilterMode = 'all' | 'shared' | 'competition' | 'game' | 'reel';
type QrStyleId = 'navy' | 'classic' | 'emerald' | 'plum';

const QR_STYLE_PRESETS: Array<{
  id: QrStyleId;
  labelAr: string;
  labelEn: string;
  dark: string;
  light: string;
  accent: string;
}> = [
  {
    id: 'navy',
    labelAr: 'كحلي أكاديمي',
    labelEn: 'Academic Navy',
    dark: '#0B1F3A',
    light: '#FFFFFF',
    accent: '#C6A253',
  },
  {
    id: 'classic',
    labelAr: 'أسود للطباعة',
    labelEn: 'Classic Print',
    dark: '#111827',
    light: '#FFFFFF',
    accent: '#334155',
  },
  {
    id: 'emerald',
    labelAr: 'أخضر زمردي',
    labelEn: 'Emerald',
    dark: '#065F46',
    light: '#FFFFFF',
    accent: '#10B981',
  },
  {
    id: 'plum',
    labelAr: 'بنفسجي تعليمي',
    labelEn: 'Royal Indigo',
    dark: '#312E81',
    light: '#FFFFFF',
    accent: '#6366F1',
  },
];

interface StudentToolsViewProps {
  projects: LessonProject[];
  lang: AppLanguage;
  teacherDisplayName: string;
  schoolName?: string;
  isDemoSession: boolean;
  allowPublicSharing: boolean;
  onProjectUpdated: (updated: LessonProject) => void;
  onOpenProject: (project: LessonProject, tab?: WorkspaceTab) => void;
  onGoSignIn: () => void;
}

function hasCompetition(proj: LessonProject): boolean {
  return Boolean(
    proj.electronicCompetition && (proj.electronicCompetition.questions?.length || 0) > 0
  );
}

function hasGame(proj: LessonProject): boolean {
  return Boolean(proj.educationalGame);
}

function hasReel(proj: LessonProject): boolean {
  return Boolean(proj.educationalReel && (proj.educationalReel.scenes?.length || 0) > 0);
}

function buildTargetUrl(shareToken: string, target: QrTargetTab): string {
  const base = buildPublicShareUrl(`/?share=${encodeURIComponent(shareToken)}`);
  return target === 'interactive' ? base : `${base}&tab=${encodeURIComponent(target)}`;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 3);
}

export const StudentToolsView: React.FC<StudentToolsViewProps> = ({
  projects,
  lang,
  teacherDisplayName,
  schoolName,
  isDemoSession,
  allowPublicSharing,
  onProjectUpdated,
  onOpenProject,
  onGoSignIn,
}) => {
  const isRtl = lang === 'ar';
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [selectedProjectId, setSelectedProjectId] = useState<string>(projects[0]?.id || '');
  const [targetTab, setTargetTab] = useState<QrTargetTab>('interactive');
  const [qrStyleId, setQrStyleId] = useState<QrStyleId>('navy');
  const [customInstruction, setCustomInstruction] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [qrLoading, setQrLoading] = useState(false);
  const [toggleBusy, setToggleBusy] = useState(false);
  const [downloadingCard, setDownloadingCard] = useState(false);
  const [copiedKind, setCopiedKind] = useState<'url' | 'invite' | null>(null);
  const [projectionOpen, setProjectionOpen] = useState(false);
  const [bulkQrOpen, setBulkQrOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submissions, setSubmissions] = useState<SharedSubmission[]>([]);
  const [loadingSubmissions, setLoadingSubmissions] = useState(false);
  const [submissionsLoadedForToken, setSubmissionsLoadedForToken] = useState('');

  // Keep selected project valid as projects change
  useEffect(() => {
    if (projects.length === 0) {
      setSelectedProjectId('');
      return;
    }
    if (!projects.some((p) => p.id === selectedProjectId)) {
      setSelectedProjectId(projects[0].id);
    }
  }, [projects, selectedProjectId]);

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) || projects[0] || null,
    [projects, selectedProjectId]
  );

  // Ensure selected target tab is valid when switching lessons
  useEffect(() => {
    if (!selectedProject) return;
    if (targetTab === 'competition' && !hasCompetition(selectedProject)) {
      setTargetTab('interactive');
    } else if (targetTab === 'game' && !hasGame(selectedProject)) {
      setTargetTab('interactive');
    } else if (targetTab === 'reel' && !hasReel(selectedProject)) {
      setTargetTab('interactive');
    }
    setErrorMsg('');
    setCopiedKind(null);
  }, [selectedProject?.id, selectedProject, targetTab]);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projects.filter((p) => {
      if (filterMode === 'shared' && !(p.isShared && p.shareToken)) return false;
      if (filterMode === 'competition' && !hasCompetition(p)) return false;
      if (filterMode === 'game' && !hasGame(p)) return false;
      if (filterMode === 'reel' && !hasReel(p)) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.subject.toLowerCase().includes(q) ||
        (p.grade || '').toLowerCase().includes(q) ||
        (p.electronicCompetition?.title || '').toLowerCase().includes(q)
      );
    });
  }, [projects, searchQuery, filterMode]);

  const summaryStats = useMemo(() => {
    return {
      total: projects.length,
      shared: projects.filter((p) => p.isShared && p.shareToken).length,
      competitions: projects.filter(hasCompetition).length,
      games: projects.filter(hasGame).length,
    };
  }, [projects]);

  const activeStyle =
    QR_STYLE_PRESETS.find((s) => s.id === qrStyleId) || QR_STYLE_PRESETS[0];

  const isDemoLocked = Boolean(isDemoSession || selectedProject?.isDemoSample);
  const isShared = Boolean(selectedProject?.isShared && selectedProject?.shareToken);

  const activeUrl = useMemo(() => {
    if (!selectedProject) return '';
    if (isShared && selectedProject.shareToken) {
      return buildTargetUrl(selectedProject.shareToken, targetTab);
    }
    if (isDemoLocked) {
      return buildPublicShareUrl(`/?demo_preview=${encodeURIComponent(selectedProject.id)}&tab=${targetTab}`);
    }
    return '';
  }, [selectedProject, isShared, isDemoLocked, targetTab]);

  // Generate crisp QR data URL whenever URL or style changes
  useEffect(() => {
    if (!activeUrl) {
      setQrDataUrl('');
      return;
    }
    let active = true;
    setQrLoading(true);
    QRCode.toDataURL(activeUrl, {
      width: 560,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: activeStyle.dark,
        light: activeStyle.light,
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      })
      .finally(() => {
        if (active) setQrLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeUrl, activeStyle.dark, activeStyle.light]);

  // Close fullscreen projection with Escape key
  useEffect(() => {
    if (!projectionOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProjectionOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [projectionOpen]);

  const targetMeta = useMemo(() => {
    const map: Record<
      QrTargetTab,
      { labelAr: string; labelEn: string; descAr: string; descEn: string }
    > = {
      interactive: {
        labelAr: 'الدرس التفاعلي',
        labelEn: 'Interactive Lesson',
        descAr: 'يفتح الدرس التفاعلي الكامل مباشرة على جوال الطالب مع الأنشطة والتمارين.',
        descEn: 'Opens the full mobile-friendly interactive lesson and activities.',
      },
      competition: {
        labelAr: 'المسابقة الإلكترونية',
        labelEn: 'Electronic Competition',
        descAr: 'يأخذ الطالب مباشرة إلى شاشة المسابقة الإلكترونية للدرس للمشاركة وتسجيل نتيجته.',
        descEn: 'Takes students directly into the lesson competition to compete and submit scores.',
      },
      game: {
        labelAr: 'اللعبة التعليمية',
        labelEn: 'Educational Game',
        descAr: 'يفتح اللعبة التعليمية التفاعلية الخاصة بهذا الدرس مباشرة على الهاتف أو التابلت.',
        descEn: 'Launches the lesson interactive educational game directly on student devices.',
      },
      reel: {
        labelAr: 'ملخص الفيديو (ريلز)',
        labelEn: 'Summary Video (Reel)',
        descAr: 'يتيح للطلاب مشاهدة ملخص الدرس السريع (60 ثانية) على أجهزتهم.',
        descEn: 'Lets students watch the 60-second lesson summary reel on mobile.',
      },
      plan: {
        labelAr: 'خطة وملخص الدرس',
        labelEn: 'Lesson Outline',
        descAr: 'يعرض الأهداف والمفاهيم الرئيسة للدرس للقراءة والمراجعة المنزلية.',
        descEn: 'Displays lesson objectives and key concepts for student review.',
      },
    };
    return map[targetTab];
  }, [targetTab]);

  const effectiveInstruction =
    customInstruction.trim() ||
    (isRtl
      ? `امسح الرمز بكاميرا هاتفك للدخول مباشرة إلى ${targetMeta.labelAr}`
      : `Scan with your phone camera to open ${targetMeta.labelEn}`);

  const handleToggleShare = async (enable: boolean) => {
    if (!selectedProject || isDemoLocked || !allowPublicSharing) return;
    setToggleBusy(true);
    setErrorMsg('');
    try {
      const token = await toggleProjectShareLink(selectedProject, teacherDisplayName, enable);
      const updated: LessonProject = {
        ...selectedProject,
        isShared: enable,
        shareToken: token || selectedProject.shareToken,
      };
      onProjectUpdated(updated);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذّر تحديث رابط الطلاب. يرجى التحقق من اتصال الإنترنت والمحاولة مرة أخرى.'
          : 'Could not update student link. Please check your connection and try again.'
      );
    } finally {
      setToggleBusy(false);
    }
  };

  const handleCopy = async (text: string, kind: 'url' | 'invite') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKind(kind);
      window.setTimeout(() => setCopiedKind(null), 2200);
    } catch {
      setErrorMsg(
        isRtl
          ? 'تعذّر النسخ التلقائي — يمكنك تحديد الرابط ونسخه يدويًا.'
          : 'Clipboard copy failed — please copy the link manually.'
      );
    }
  };

  const handleDownloadQrCardPng = async () => {
    if (!selectedProject || !qrDataUrl) return;
    setDownloadingCard(true);
    try {
      const canvas = document.createElement('canvas');
      const W = 900;
      const H = 1160;
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Clean editorial card background
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, W, H);

      // Top header band
      ctx.fillStyle = activeStyle.dark;
      ctx.fillRect(0, 0, W, 220);

      // Thin accent strip
      ctx.fillStyle = activeStyle.accent;
      ctx.fillRect(0, 220, W, 8);

      // Header text
      ctx.direction = isRtl ? 'rtl' : 'ltr';
      ctx.textAlign = 'center';
      ctx.fillStyle = activeStyle.accent;
      ctx.font = 'bold 26px "IBM Plex Sans Arabic", "Tajawal", sans-serif';
      const kicker = isRtl
        ? `${targetMeta.labelAr} · بوابة وصول الطلاب`
        : `${targetMeta.labelEn} · Student Access`;
      ctx.fillText(kicker, W / 2, 74);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 38px "IBM Plex Sans Arabic", "Tajawal", sans-serif';
      const titleLines = wrapCanvasText(ctx, selectedProject.title, W - 120);
      titleLines.forEach((line, idx) => {
        ctx.fillText(line, W / 2, 134 + idx * 46);
      });

      // QR frame
      const qrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = qrDataUrl;
      });

      const qrSize = 520;
      const qrX = (W - qrSize) / 2;
      const qrY = 285;

      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 3;
      ctx.strokeRect(qrX - 24, qrY - 24, qrSize + 48, qrSize + 48);
      ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);

      // Instruction copy
      ctx.fillStyle = '#0B1F3A';
      ctx.font = 'bold 28px "IBM Plex Sans Arabic", "Tajawal", sans-serif';
      const instrLines = wrapCanvasText(ctx, effectiveInstruction, W - 140);
      instrLines.forEach((line, idx) => {
        ctx.fillText(line, W / 2, 886 + idx * 40);
      });

      // Subject / Grade / Teacher metadata
      ctx.fillStyle = '#64748B';
      ctx.font = '600 22px "IBM Plex Sans Arabic", "Tajawal", sans-serif';
      const metaParts = [
        selectedProject.subject,
        selectedProject.grade,
        schoolName || teacherDisplayName,
      ].filter(Boolean);
      ctx.fillText(metaParts.join('  ·  '), W / 2, 1020);

      // Footer rule + short link
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(80, 1068);
      ctx.lineTo(W - 80, 1068);
      ctx.stroke();

      ctx.direction = 'ltr';
      ctx.fillStyle = '#94A3B8';
      ctx.font = '500 18px monospace';
      const shortLink = activeUrl.length > 68 ? `${activeUrl.slice(0, 65)}...` : activeUrl;
      ctx.fillText(shortLink, W / 2, 1114);

      const pngUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      const safeTitle = selectedProject.title
        .replace(/[^a-zA-Z0-9\u0600-\u06FF_-]+/g, '_')
        .slice(0, 48);
      a.href = pngUrl;
      a.download = `QR_${safeTitle}_${targetTab}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } finally {
      setDownloadingCard(false);
    }
  };

  const handleLoadSubmissions = async () => {
    if (!selectedProject?.shareToken || isDemoLocked) return;
    setLoadingSubmissions(true);
    try {
      const list = await fetchSharedActivityResults(selectedProject.shareToken);
      setSubmissions(list);
      setSubmissionsLoadedForToken(selectedProject.shareToken);
    } finally {
      setLoadingSubmissions(false);
    }
  };

  const inviteMessage = selectedProject
    ? isRtl
      ? `مرحبًا طلابي الأعزاء،\nللدخول إلى ${targetMeta.labelAr} لدرس «${selectedProject.title}» (${selectedProject.subject}${
          selectedProject.grade ? ` - ${selectedProject.grade}` : ''
        }):\n${activeUrl}`
      : `Hello students,\nOpen ${targetMeta.labelEn} for “${selectedProject.title}” (${selectedProject.subject}${
          selectedProject.grade ? ` - ${selectedProject.grade}` : ''
        }):\n${activeUrl}`
    : '';

  return (
    <div className="space-y-6">
      {/* Page Header & Unboxed Summary Strip */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 transition-colors">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#0B1F3A] dark:text-white">
              {isRtl ? 'أدوات الطلاب ومولّد رموز QR' : 'Student Tools & QR Access Studio'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-2xl leading-relaxed">
              {isRtl
                ? 'ولّد رموز QR مخصصة لكل درس تفاعلي أو مسابقة إلكترونية أو لعبة تعليمية ليتمكن طلابك من مسحها بهواتفهم والدخول فورًا دون تسجيل حساب.'
                : 'Generate dedicated QR codes for every interactive lesson, competition, or game so students can scan on mobile and join instantly without signing in.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-5 sm:gap-6 text-start shrink-0">
            <div className="flex flex-wrap items-center gap-5 sm:gap-6">
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isRtl ? 'الدروس المتاحة' : 'Lessons'}
                </p>
                <p className="text-xl font-extrabold font-mono-num tabular-nums text-[#0B1F3A] dark:text-white">
                  {summaryStats.total}
                </p>
              </div>
              <div className="h-8 w-px bg-slate-200 dark:bg-slate-800" aria-hidden="true" />
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isRtl ? 'روابط مفعّلة' : 'Live QR Links'}
                </p>
                <p className="text-xl font-extrabold font-mono-num tabular-nums text-emerald-700 dark:text-emerald-400">
                  {summaryStats.shared}
                </p>
              </div>
              <div className="h-8 w-px bg-slate-200 dark:bg-slate-800" aria-hidden="true" />
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isRtl ? 'مسابقات جاهزة' : 'Competitions'}
                </p>
                <p className="text-xl font-extrabold font-mono-num tabular-nums text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]">
                  {summaryStats.competitions}
                </p>
              </div>
              <div className="h-8 w-px bg-slate-200 dark:bg-slate-800" aria-hidden="true" />
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isRtl ? 'ألعاب جاهزة' : 'Games'}
                </p>
                <p className="text-xl font-extrabold font-mono-num tabular-nums text-[#0B1F3A] dark:text-white">
                  {summaryStats.games}
                </p>
              </div>
            </div>

            <div className="hidden sm:block h-9 w-px bg-slate-200 dark:bg-slate-800" aria-hidden="true" />

            <button
              type="button"
              disabled={projects.length === 0 || (!allowPublicSharing && !isDemoSession)}
              onClick={() => setBulkQrOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--brand-primary)] text-white text-xs font-bold hover:bg-[var(--brand-primary-hover)] transition-all shadow-xs hover:shadow-md disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
              title={
                isRtl
                  ? 'توليد وطباعة ورقة بطاقات QR لجميع روابط الدروس المفعّلة دفعة واحدة'
                  : 'Generate printable QR badges sheet for all active lesson links'
              }
            >
              <Printer className="w-4 h-4 text-[var(--brand-accent)] shrink-0" />
              <span>{isRtl ? 'تصدير بطاقات QR جماعي' : 'Bulk Export QR Badges'}</span>
              <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-md bg-white/15 text-[11px] font-mono-num tabular-nums font-extrabold text-[#F3DFA2]">
                {isDemoSession ? summaryStats.total : summaryStats.shared}
              </span>
            </button>
          </div>
        </div>
      </section>

      {!allowPublicSharing && (
        <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 flex items-start gap-3 text-xs text-amber-900 dark:text-amber-200">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            {isRtl
              ? 'ميزة المشاركة العامة معطّلة حاليًا من إعدادات إدارة المنصة. تواصل مع المشرف لتفعيل روابط الطلاب.'
              : 'Public sharing is currently disabled in platform settings. Contact your administrator to enable student links.'}
          </p>
        </div>
      )}

      {projects.length === 0 ? (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center space-y-3">
          <QrCode className="w-10 h-10 text-slate-400 mx-auto" />
          <p className="text-sm font-bold text-[#0B1F3A] dark:text-white">
            {isRtl ? 'لا توجد دروس متاحة لتوليد رموز QR بعد' : 'No lessons available for QR generation yet'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isRtl
              ? 'أنشئ درسك الأول من لوحة التحكم وستظهر هنا جميع الدروس والمسابقات والألعاب لتوليد رموز QR للطلاب.'
              : 'Create your first lesson from the dashboard to generate scannable student QR codes.'}
          </p>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Column 1: Lessons & Competitions List */}
          <section className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={isRtl ? 'ابحث عن درس أو مسابقة...' : 'Search lesson or competition...'}
                  className="w-full ps-9 pe-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-950 text-xs text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[var(--brand-primary)]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-950">
                {(
                  [
                    { id: 'all', ar: 'الكل', en: 'All' },
                    { id: 'shared', ar: 'المفعّلة', en: 'Live' },
                    { id: 'competition', ar: 'مسابقات', en: 'Quizzes' },
                    { id: 'game', ar: 'ألعاب', en: 'Games' },
                    { id: 'reel', ar: 'ريلز', en: 'Reels' },
                  ] as Array<{ id: FilterMode; ar: string; en: string }>
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setFilterMode(item.id)}
                    className={`flex-1 px-2.5 py-1.5 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap ${
                      filterMode === item.id
                        ? 'bg-white dark:bg-slate-800 text-[#0B1F3A] dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-[#0B1F3A] dark:hover:text-white'
                    }`}
                  >
                    {isRtl ? item.ar : item.en}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[640px] overflow-y-auto">
              {filteredProjects.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  {isRtl ? 'لا توجد دروس مطابقة لهذا التصفية.' : 'No lessons match this filter.'}
                </div>
              ) : (
                filteredProjects.map((proj) => {
                  const selected = proj.id === selectedProject?.id;
                  const projShared = Boolean(proj.isShared && proj.shareToken);
                  const modules: string[] = [
                    isRtl ? 'درس تفاعلي' : 'Lesson',
                    ...(hasCompetition(proj) ? [isRtl ? 'مسابقة' : 'Quiz'] : []),
                    ...(hasGame(proj) ? [isRtl ? 'لعبة' : 'Game'] : []),
                    ...(hasReel(proj) ? [isRtl ? 'ريلز' : 'Reel'] : []),
                  ];
                  return (
                    <button
                      key={proj.id}
                      type="button"
                      onClick={() => setSelectedProjectId(proj.id)}
                      className={`w-full text-start px-5 py-4 transition-colors flex items-start justify-between gap-3 ${
                        selected
                          ? 'bg-[var(--brand-accent-soft)]/55 dark:bg-slate-800/80'
                          : 'hover:bg-[#F7F9FC] dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-sm font-bold text-[#0B1F3A] dark:text-slate-100 truncate">
                          {proj.title}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {proj.subject}
                          {proj.grade ? ` · ${proj.grade}` : ''}
                        </p>
                        <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">
                          {modules.join(' · ')}
                        </p>
                      </div>

                      <div className="shrink-0 flex flex-col items-end gap-1 pt-0.5">
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                            projShared
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          {projShared ? (
                            <Globe className="w-3.5 h-3.5" />
                          ) : (
                            <Lock className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {projShared
                              ? isRtl
                                ? 'مفعّل'
                                : 'Live'
                              : isRtl
                              ? 'خاص'
                              : 'Private'}
                          </span>
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </section>

          {/* Column 2: QR Studio & Classroom Delivery */}
          {selectedProject && (
            <section className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-6">
              {/* Selected Lesson Header & Share Toggle */}
              <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-[11px] font-bold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]">
                    {selectedProject.subject}
                    {selectedProject.grade ? ` · ${selectedProject.grade}` : ''}
                  </p>
                  <h2 className="text-lg font-extrabold text-[#0B1F3A] dark:text-white leading-snug">
                    {selectedProject.title}
                  </h2>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {isDemoLocked ? (
                    <button
                      type="button"
                      onClick={onGoSignIn}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--brand-primary)] text-white text-xs font-bold hover:bg-[var(--brand-primary-hover)] whitespace-nowrap"
                    >
                      <Link2 className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
                      <span>{isRtl ? 'سجّل الدخول للتفعيل السحابي' : 'Sign In for Live Links'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={toggleBusy || !allowPublicSharing}
                      onClick={() => void handleToggleShare(!isShared)}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap disabled:opacity-60 ${
                        isShared
                          ? 'border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100'
                          : 'bg-[var(--brand-primary)] text-white hover:bg-[var(--brand-primary-hover)]'
                      }`}
                    >
                      {toggleBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : isShared ? (
                        <Lock className="w-3.5 h-3.5" />
                      ) : (
                        <Globe className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
                      )}
                      <span>
                        {isShared
                          ? isRtl
                            ? 'إيقاف رابط الطلاب'
                            : 'Disable Student Link'
                          : isRtl
                          ? 'تفعيل الرابط وتوليد QR'
                          : 'Activate Link & QR'}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {/* Target Material Selector (Direct Mobile Deep-Link) */}
              <div className="space-y-2.5">
                <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100">
                  {isRtl
                    ? '1. اختر الوجهة المباشرة عند مسح الرمز بهاتف الطالب'
                    : '1. Choose Direct Mobile Destination'}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {(
                    [
                      {
                        id: 'interactive' as QrTargetTab,
                        label: isRtl ? 'الدرس التفاعلي' : 'Lesson',
                        icon: Layers,
                        available: true,
                        openTab: 'interactive' as WorkspaceTab,
                      },
                      {
                        id: 'competition' as QrTargetTab,
                        label: isRtl ? 'المسابقة' : 'Competition',
                        icon: Trophy,
                        available: hasCompetition(selectedProject),
                        openTab: 'competition' as WorkspaceTab,
                      },
                      {
                        id: 'game' as QrTargetTab,
                        label: isRtl ? 'اللعبة' : 'Game',
                        icon: Gamepad2,
                        available: hasGame(selectedProject),
                        openTab: 'game' as WorkspaceTab,
                      },
                      {
                        id: 'reel' as QrTargetTab,
                        label: isRtl ? 'فيديو ريلز' : 'Reel',
                        icon: Film,
                        available: hasReel(selectedProject),
                        openTab: 'reel' as WorkspaceTab,
                      },
                      {
                        id: 'plan' as QrTargetTab,
                        label: isRtl ? 'ملخص الخطة' : 'Outline',
                        icon: BookOpen,
                        available: true,
                        openTab: 'plan' as WorkspaceTab,
                      },
                    ]
                  ).map((item) => {
                    const Icon = item.icon;
                    const active = targetTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          if (item.available) {
                            setTargetTab(item.id);
                          } else {
                            onOpenProject(selectedProject, item.openTab);
                          }
                        }}
                        className={`flex flex-col items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border text-xs font-bold transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[var(--brand-primary)] border-[var(--brand-primary)] text-white'
                            : item.available
                            ? 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-[#0B1F3A] dark:text-slate-200 hover:border-[var(--brand-accent-strong)]'
                            : 'bg-slate-50 dark:bg-slate-950/50 border-dashed border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500 hover:text-[#0B1F3A] dark:hover:text-slate-200'
                        }`}
                        title={
                          item.available
                            ? item.label
                            : isRtl
                            ? `غير مُعدّ بعد — انقر لإنشائه داخل الدرس`
                            : `Not created yet — click to build inside lesson`
                        }
                      >
                        <Icon
                          className={`w-4 h-4 ${
                            active ? 'text-[var(--brand-accent)]' : ''
                          }`}
                        />
                        <span>{item.label}</span>
                        {!item.available && (
                          <span className="text-[10px] font-medium opacity-80">
                            {isRtl ? '+ إنشاء' : '+ Create'}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isRtl ? targetMeta.descAr : targetMeta.descEn}
                </p>
              </div>

              {/* QR Display & Customization Studio */}
              {!isShared && !isDemoLocked ? (
                <div className="p-8 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-950/50 text-center space-y-4">
                  <div className="w-14 h-14 rounded-2xl bg-[var(--brand-primary)] text-[var(--brand-accent)] flex items-center justify-center mx-auto">
                    <QrCode className="w-7 h-7" />
                  </div>
                  <div className="space-y-1 max-w-md mx-auto">
                    <p className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                      {isRtl
                        ? 'هذا الدرس خاص حاليًا — فعّل رابط الطلاب لتوليد رمز QR'
                        : 'This lesson is private — activate the student link to generate a QR code'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      {isRtl
                        ? 'عند التفعيل يتم إنشاء رابط قراءة فقط آمن مع رمز QR مخصص للدرس والمسابقة واللعبة، ويمكنك إيقافه في أي وقت بعد الحصة.'
                        : 'Activating generates a secure read-only link and scannable QR codes you can revoke any time after class.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={toggleBusy || !allowPublicSharing}
                    onClick={() => void handleToggleShare(true)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[var(--brand-primary)] text-white text-xs font-bold hover:bg-[var(--brand-primary-hover)] disabled:opacity-60 whitespace-nowrap"
                  >
                    {toggleBusy ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <QrCode className="w-4 h-4 text-[var(--brand-accent)]" />
                    )}
                    <span>
                      {isRtl ? 'تفعيل رابط الطلاب وتوليد رمز QR الآن' : 'Enable Student Link & Generate QR'}
                    </span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 items-start pt-2">
                  {/* Live QR Card Preview */}
                  <div className="sm:col-span-5 flex flex-col items-center gap-3">
                    <div className="w-full max-w-[240px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white p-4 text-center space-y-2.5">
                      <p
                        className="text-[11px] font-extrabold truncate"
                        style={{ color: activeStyle.dark }}
                      >
                        {isRtl ? targetMeta.labelAr : targetMeta.labelEn}
                      </p>
                      <div className="aspect-square w-full flex items-center justify-center rounded-xl bg-white">
                        {qrLoading ? (
                          <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
                        ) : qrDataUrl ? (
                          <img
                            src={qrDataUrl}
                            alt={isRtl ? 'رمز QR للطلاب' : 'Student QR Code'}
                            className="w-full h-full object-contain"
                          />
                        ) : (
                          <QrCode className="w-10 h-10 text-slate-300" />
                        )}
                      </div>
                      <p className="text-[10px] font-semibold text-slate-500 line-clamp-2 leading-relaxed">
                        {effectiveInstruction}
                      </p>
                    </div>

                    {isDemoLocked && (
                      <p className="text-[11px] text-amber-700 dark:text-amber-400 text-center leading-relaxed">
                        {isRtl
                          ? 'معاينة تجريبية — سجّل الدخول لتفعيل الرابط السحابي الحقيقي للطلاب.'
                          : 'Demo preview — sign in to publish live student cloud links.'}
                      </p>
                    )}
                  </div>

                  {/* Customization & Classroom Actions */}
                  <div className="sm:col-span-7 space-y-4">
                    {/* Color Style Selector */}
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        {isRtl ? 'لون رمز QR والبطاقة' : 'QR & Card Theme'}
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        {QR_STYLE_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => setQrStyleId(preset.id)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-[11px] font-bold transition-colors whitespace-nowrap ${
                              qrStyleId === preset.id
                                ? 'border-[var(--brand-primary)] bg-[var(--brand-accent-soft)]/50 text-[#0B1F3A] dark:text-white'
                                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300'
                            }`}
                          >
                            <span
                              className="w-3 h-3 rounded-sm shrink-0"
                              style={{ backgroundColor: preset.dark }}
                            />
                            <span>{isRtl ? preset.labelAr : preset.labelEn}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Custom Student Instruction */}
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        {isRtl ? 'رسالة إرشادية للطلاب على بطاقة QR (اختياري)' : 'Student Scan Prompt (Optional)'}
                      </label>
                      <input
                        type="text"
                        maxLength={120}
                        value={customInstruction}
                        onChange={(e) => setCustomInstruction(e.target.value)}
                        placeholder={
                          isRtl
                            ? `مثال: امسح الرمز بكاميرا هاتفك لبدء ${targetMeta.labelAr}`
                            : `e.g. Scan to launch ${targetMeta.labelEn}`
                        }
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-950 text-xs text-[#0B1F3A] dark:text-slate-100 focus:outline-none focus:border-[var(--brand-primary)]"
                      />
                    </div>

                    {/* Direct URL Copy Field */}
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        {isRtl ? 'الرابط المباشر للطلاب' : 'Direct Student Link'}
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          readOnly
                          dir="ltr"
                          value={activeUrl}
                          onFocus={(e) => e.currentTarget.select()}
                          className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F7F9FC] dark:bg-slate-950 text-[11px] font-mono-num text-[#0B1F3A] dark:text-slate-200"
                        />
                        <button
                          type="button"
                          onClick={() => void handleCopy(activeUrl, 'url')}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[var(--brand-accent-strong)] whitespace-nowrap shrink-0"
                        >
                          {copiedKind === 'url' ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 text-[var(--brand-accent-strong)]" />
                          )}
                          <span>
                            {copiedKind === 'url'
                              ? isRtl
                                ? 'نُسخ'
                                : 'Copied'
                              : isRtl
                              ? 'نسخ'
                              : 'Copy'}
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* Primary Classroom Delivery Actions */}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={!qrDataUrl}
                        onClick={() => setProjectionOpen(true)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--brand-primary)] text-white text-xs font-bold hover:bg-[var(--brand-primary-hover)] disabled:opacity-50 whitespace-nowrap"
                      >
                        <Maximize2 className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
                        <span>{isRtl ? 'عرض على السبورة' : 'Project on Board'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={!qrDataUrl || downloadingCard}
                        onClick={() => void handleDownloadQrCardPng()}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[var(--brand-accent-strong)] disabled:opacity-50 whitespace-nowrap"
                      >
                        {downloadingCard ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Download className="w-3.5 h-3.5 text-[var(--brand-accent-strong)]" />
                        )}
                        <span>{isRtl ? 'تحميل بطاقة QR (PNG)' : 'Download QR Card'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleCopy(inviteMessage, 'invite')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[var(--brand-accent-strong)] whitespace-nowrap"
                      >
                        {copiedKind === 'invite' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <MessageSquareShare className="w-3.5 h-3.5 text-slate-500" />
                        )}
                        <span>
                          {copiedKind === 'invite'
                            ? isRtl
                              ? 'نُسخت الدعوة'
                              : 'Invite Copied'
                            : isRtl
                            ? 'نسخ دعوة للطلاب'
                            : 'Copy Student Invite'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {errorMsg && (
                <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">{errorMsg}</p>
              )}

              {/* Footer: On-Demand Student Submissions & Quick Open Lesson */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <Smartphone className="w-4 h-4 text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)]" />
                    <span className="font-semibold">
                      {isRtl
                        ? 'نتائج مشاركات الطلاب عبر الرمز'
                        : 'Student Activity Submissions'}
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    {isShared && !isDemoLocked && (
                      <button
                        type="button"
                        disabled={loadingSubmissions}
                        onClick={() => void handleLoadSubmissions()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-bold text-[#0B1F3A] dark:text-slate-200 hover:border-[var(--brand-accent-strong)] whitespace-nowrap"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${loadingSubmissions ? 'animate-spin' : ''}`}
                        />
                        <span>
                          {submissionsLoadedForToken === selectedProject.shareToken
                            ? isRtl
                              ? 'تحديث النتائج'
                              : 'Refresh Results'
                            : isRtl
                            ? 'عرض نتائج الطلاب'
                            : 'Load Student Results'}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onOpenProject(selectedProject, 'hub')}
                      className="inline-flex items-center gap-1 text-xs font-bold text-[var(--brand-accent-strong)] dark:text-[var(--brand-accent)] hover:underline whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{isRtl ? 'فتح محتوى الدرس' : 'Open Lesson'}</span>
                    </button>
                  </div>
                </div>

                {submissionsLoadedForToken === selectedProject.shareToken && (
                  <div className="border-t border-slate-100 dark:border-slate-800 pt-3">
                    {submissions.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {isRtl
                          ? 'لم يُرسل أي طالب نتيجته بعد عبر هذا الرابط. اعرض رمز QR على السبورة لبدء استقبال المشاركات.'
                          : 'No student submissions recorded yet. Project the QR code to start collecting responses.'}
                      </p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs border-collapse">
                          <thead>
                            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                              <th className="py-2 pe-3 text-start font-bold">
                                <span className="inline-flex items-center gap-1">
                                  <Users className="w-3.5 h-3.5" />
                                  <span>{isRtl ? 'الطالب' : 'Student'}</span>
                                </span>
                              </th>
                              <th className="py-2 px-3 text-start font-bold">
                                {isRtl ? 'النشاط' : 'Activity'}
                              </th>
                              <th className="py-2 px-3 text-start font-bold">
                                {isRtl ? 'النقاط' : 'Score'}
                              </th>
                              <th className="py-2 ps-3 text-start font-bold">
                                {isRtl ? 'الدقة' : 'Accuracy'}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {submissions.slice(0, 12).map((sub) => (
                              <tr key={sub.id}>
                                <td className="py-2 pe-3 font-bold text-[#0B1F3A] dark:text-slate-100">
                                  {sub.studentName}
                                </td>
                                <td className="py-2 px-3 text-slate-600 dark:text-slate-300">
                                  {sub.activityTitle ||
                                    (sub.activityType === 'competition'
                                      ? isRtl
                                        ? 'مسابقة إلكترونية'
                                        : 'Competition'
                                      : isRtl
                                      ? 'لعبة تعليمية'
                                      : 'Game')}
                                </td>
                                <td className="py-2 px-3 font-mono-num tabular-nums font-bold text-[#0B1F3A] dark:text-slate-200">
                                  {sub.score}
                                </td>
                                <td className="py-2 ps-3 font-mono-num tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                                  {sub.accuracyPct}%
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Fullscreen Classroom Board Projection Overlay */}
      {projectionOpen && selectedProject && qrDataUrl && (
        <div
          className="fixed inset-0 z-50 bg-[#0B1F3A] text-white flex flex-col items-center justify-center p-6 sm:p-10"
          dir={isRtl ? 'rtl' : 'ltr'}
        >
          <button
            type="button"
            onClick={() => setProjectionOpen(false)}
            className="absolute top-5 end-5 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition-colors whitespace-nowrap"
          >
            <X className="w-4 h-4" />
            <span>{isRtl ? 'إغلاق العرض' : 'Close Projection'}</span>
          </button>

          <div className="max-w-2xl w-full flex flex-col items-center text-center space-y-6">
            <div className="space-y-2">
              <p className="text-sm font-bold text-[#D8BA75]">
                {isRtl ? targetMeta.labelAr : targetMeta.labelEn} · {selectedProject.subject}
                {selectedProject.grade ? ` · ${selectedProject.grade}` : ''}
              </p>
              <h2 className="text-2xl sm:text-4xl font-extrabold text-white leading-tight">
                {selectedProject.title}
              </h2>
            </div>

            <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-2xl">
              <img
                src={qrDataUrl}
                alt={isRtl ? 'رمز QR للعرض الصفي' : 'Classroom Projection QR'}
                className="w-64 h-64 sm:w-80 sm:h-80 object-contain"
              />
            </div>

            <p className="text-base sm:text-lg font-bold text-slate-100 max-w-xl leading-relaxed">
              {effectiveInstruction}
            </p>
          </div>
        </div>
      )}
      {/* Bulk Printable QR Badges Export Modal */}
      <BulkQrBadgesModal
        open={bulkQrOpen}
        projects={projects}
        lang={lang}
        teacherDisplayName={teacherDisplayName}
        schoolName={schoolName}
        isDemoSession={isDemoSession}
        allowPublicSharing={allowPublicSharing}
        initialStyleId={qrStyleId}
        onClose={() => setBulkQrOpen(false)}
        onProjectUpdated={onProjectUpdated}
        onGoSignIn={() => {
          setBulkQrOpen(false);
          onGoSignIn();
        }}
      />
    </div>
  );
};
