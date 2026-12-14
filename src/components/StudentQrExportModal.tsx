import React, { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  BookOpen,
  Check,
  Copy,
  Download,
  FileCode2,
  Film,
  Gamepad2,
  Globe,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  Lock,
  Maximize2,
  MessageSquareShare,
  Minimize2,
  Printer,
  QrCode,
  RotateCw,
  ShieldAlert,
  Trophy,
  X,
} from 'lucide-react';
import type { AppLanguage, LessonProject } from '../types/lesson';
import { toggleProjectShareLink } from '../services/projectService';
import { buildPublicShareUrl } from '../services/publicUrlService';

export type StudentQrTargetTab = 'interactive' | 'flashcards' | 'competition' | 'game' | 'reel' | 'plan';

interface StudentQrExportModalProps {
  open: boolean;
  project: LessonProject | null;
  lang: AppLanguage;
  teacherDisplayName: string;
  schoolName?: string;
  isDemoSession: boolean;
  allowPublicSharing?: boolean;
  initialTarget?: StudentQrTargetTab;
  onClose: () => void;
  onProjectUpdated: (updated: LessonProject) => void;
  onGoSignIn?: () => void;
}

interface QrColorPreset {
  id: string;
  hex: string;
  labelAr: string;
  labelEn: string;
}

const QR_COLOR_PRESETS: QrColorPreset[] = [
  { id: 'navy', hex: '#0B1F3A', labelAr: 'كحلي كلاسيكي', labelEn: 'Royal Navy' },
  { id: 'black', hex: '#000000', labelAr: 'أسود نقي', labelEn: 'Pure Black' },
  { id: 'emerald', hex: '#0F5132', labelAr: 'أخضر زمردي', labelEn: 'Deep Emerald' },
];

function sanitizeFilename(title: string): string {
  const cleaned = (title || 'lesson')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, '-')
    .slice(0, 48);
  return cleaned || 'lesson';
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) {
        break;
      }
    }
  }

  if (current) {
    if (lines.length >= maxLines) {
      const last = lines[maxLines - 1];
      lines[maxLines - 1] = last.length > 3 ? `${last.slice(0, -1)}…` : `${last}…`;
    } else {
      lines.push(current);
    }
  }

  return lines.slice(0, maxLines);
}

export const StudentQrExportModal: React.FC<StudentQrExportModalProps> = ({
  open,
  project,
  lang,
  teacherDisplayName,
  schoolName = '',
  isDemoSession,
  allowPublicSharing = true,
  initialTarget = 'interactive',
  onClose,
  onProjectUpdated,
  onGoSignIn,
}) => {
  const isRtl = lang === 'ar';
  const [targetTab, setTargetTab] = useState<StudentQrTargetTab>(initialTarget);
  const [qrColorHex, setQrColorHex] = useState<string>(QR_COLOR_PRESETS[0].hex);
  const [qrPreviewUrl, setQrPreviewUrl] = useState<string>('');
  const [qrSvgMarkup, setQrSvgMarkup] = useState<string>('');
  const [activating, setActivating] = useState<boolean>(false);
  const [exportingPoster, setExportingPoster] = useState<boolean>(false);
  const [projectorFullscreen, setProjectorFullscreen] = useState<boolean>(false);
  const [copiedUrl, setCopiedUrl] = useState<boolean>(false);
  const [copiedMessage, setCopiedMessage] = useState<boolean>(false);
  const [statusNotice, setStatusNotice] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');

  const availableTargets = useMemo(() => {
    if (!project) return [];
    const hasCompetition = Boolean(
      project.electronicCompetition && (project.electronicCompetition.questions?.length || 0) > 0
    );
    const hasGame = Boolean(project.educationalGame);
    const hasReel = Boolean(project.educationalReel && (project.educationalReel.scenes?.length || 0) > 0);

    return [
      {
        id: 'interactive' as StudentQrTargetTab,
        labelAr: 'الدرس التفاعلي',
        labelEn: 'Interactive Lesson',
        available: true,
        icon: Layers,
      },
      {
        id: 'flashcards' as StudentQrTargetTab,
        labelAr: 'بطاقات المراجعة قبل الاختبار',
        labelEn: 'Pre-Quiz Flashcards',
        available: true,
        icon: RotateCw,
      },
      {
        id: 'competition' as StudentQrTargetTab,
        labelAr: 'المسابقة الإلكترونية',
        labelEn: 'Live Competition',
        available: hasCompetition,
        icon: Trophy,
      },
      {
        id: 'game' as StudentQrTargetTab,
        labelAr: 'اللعبة التعليمية',
        labelEn: 'Educational Game',
        available: hasGame,
        icon: Gamepad2,
      },
      {
        id: 'reel' as StudentQrTargetTab,
        labelAr: 'الريل التعليمي',
        labelEn: 'Educational Reel',
        available: hasReel,
        icon: Film,
      },
      {
        id: 'plan' as StudentQrTargetTab,
        labelAr: 'ملخص وخطة الدرس',
        labelEn: 'Lesson Summary',
        available: true,
        icon: BookOpen,
      },
    ];
  }, [project]);

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    setStatusNotice('');
    setProjectorFullscreen(false);
    setCopiedUrl(false);
    setCopiedMessage(false);
    const preferred = availableTargets.find((t) => t.id === initialTarget && t.available);
    setTargetTab(preferred ? preferred.id : 'interactive');
  }, [open, project?.id, initialTarget, availableTargets]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (projectorFullscreen) {
          setProjectorFullscreen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, projectorFullscreen, onClose]);

  const isShared = Boolean(project?.isShared && project?.shareToken);
  const isDemoLocked = Boolean(isDemoSession || project?.isDemoSample);

  const studentUrl = useMemo(() => {
    if (!isShared || !project?.shareToken) return '';
    const tabParam = targetTab === 'interactive' ? '' : `&tab=${encodeURIComponent(targetTab)}`;
    return buildPublicShareUrl(`/?share=${encodeURIComponent(project.shareToken)}${tabParam}`);
  }, [isShared, project?.shareToken, targetTab]);

  const activeTargetMeta = useMemo(
    () => availableTargets.find((t) => t.id === targetTab) || availableTargets[0],
    [availableTargets, targetTab]
  );

  useEffect(() => {
    if (!open || !studentUrl) {
      setQrPreviewUrl('');
      setQrSvgMarkup('');
      return;
    }

    let cancelled = false;
    Promise.all([
      QRCode.toDataURL(studentUrl, {
        width: 640,
        margin: 2,
        errorCorrectionLevel: 'H',
        color: { dark: qrColorHex, light: '#FFFFFF' },
      }),
      QRCode.toString(studentUrl, {
        type: 'svg',
        margin: 2,
        errorCorrectionLevel: 'H',
        color: { dark: qrColorHex, light: '#FFFFFF' },
      }),
    ])
      .then(([dataUrl, svg]) => {
        if (!cancelled) {
          setQrPreviewUrl(dataUrl);
          setQrSvgMarkup(svg);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setQrPreviewUrl('');
          setQrSvgMarkup('');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, studentUrl, qrColorHex]);

  const flashNotice = useCallback((msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => setStatusNotice(''), 2600);
  }, []);

  const handleToggleShare = async (enable: boolean) => {
    if (!project || isDemoLocked || !allowPublicSharing) return;
    setActivating(true);
    setErrorMsg('');
    try {
      const token = await toggleProjectShareLink(project, teacherDisplayName, enable);
      const updated: LessonProject = {
        ...project,
        isShared: enable,
        shareToken: token || project.shareToken,
      };
      onProjectUpdated(updated);
      flashNotice(
        enable
          ? isRtl
            ? 'تم تفعيل رابط الطلاب وتوليد رمز QR بنجاح.'
            : 'Student link enabled and QR code ready.'
          : isRtl
          ? 'تم إيقاف رابط المشاركة العام.'
          : 'Public student link disabled.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isRtl
          ? 'تعذّر تفعيل رابط الطلاب. تحقق من اتصالك بالإنترنت وحاول مجدداً.'
          : 'Could not enable student link. Check your connection and retry.'
      );
    } finally {
      setActivating(false);
    }
  };

  const handleCopy = async (text: string, kind: 'url' | 'message') => {
    try {
      await navigator.clipboard.writeText(text);
      if (kind === 'url') {
        setCopiedUrl(true);
        window.setTimeout(() => setCopiedUrl(false), 2200);
      } else {
        setCopiedMessage(true);
        window.setTimeout(() => setCopiedMessage(false), 2200);
      }
    } catch {
      setErrorMsg(
        isRtl
          ? 'تعذّر النسخ التلقائي — يمكنك تحديد الرابط ونسخه يدوياً.'
          : 'Automatic copy failed — please select and copy the link manually.'
      );
    }
  };

  const handleDownloadRawPng = async () => {
    if (!project || !studentUrl) return;
    try {
      const hiResDataUrl = await QRCode.toDataURL(studentUrl, {
        width: 1024,
        margin: 2,
        errorCorrectionLevel: 'H',
        color: { dark: qrColorHex, light: '#FFFFFF' },
      });
      const res = await fetch(hiResDataUrl);
      const blob = await res.blob();
      triggerBlobDownload(blob, `qr-${sanitizeFilename(project.title)}-${targetTab}.png`);
      flashNotice(isRtl ? 'تم تنزيل صورة QR عالية الدقة (PNG).' : 'Downloaded high-res QR PNG.');
    } catch {
      setErrorMsg(isRtl ? 'تعذّر تنزيل صورة QR.' : 'Failed to download QR PNG.');
    }
  };

  const handleDownloadSvg = () => {
    if (!project || !qrSvgMarkup) return;
    const blob = new Blob([qrSvgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    triggerBlobDownload(blob, `qr-${sanitizeFilename(project.title)}-${targetTab}.svg`);
    flashNotice(isRtl ? 'تم تنزيل ملف المتجهات (SVG) للطباعة.' : 'Downloaded scalable SVG vector.');
  };

  const handleDownloadClassroomPosterPng = async () => {
    if (!project || !studentUrl) return;
    setExportingPoster(true);
    setErrorMsg('');
    try {
      const qrCanvasDataUrl = await QRCode.toDataURL(studentUrl, {
        width: 680,
        margin: 2,
        errorCorrectionLevel: 'H',
        color: { dark: qrColorHex, light: '#FFFFFF' },
      });

      const qrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('QR image load failed'));
        img.src = qrCanvasDataUrl;
      });

      const width = 1080;
      const height = 1360;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');

      // Base clean background
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(0, 0, width, height);

      // Outer printable frame
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(44, 44, width - 88, height - 88, 28);
      ctx.fill();
      ctx.stroke();

      // Top navy header band
      ctx.fillStyle = '#0B1F3A';
      ctx.beginPath();
      ctx.roundRect(44, 44, width - 88, 250, [28, 28, 0, 0]);
      ctx.fill();

      // Subtle gold divider rule
      ctx.fillStyle = '#A58032';
      ctx.fillRect(44, 290, width - 88, 6);

      // Header text
      ctx.textAlign = 'center';
      ctx.direction = isRtl ? 'rtl' : 'ltr';

      const targetLabel = activeTargetMeta
        ? isRtl
          ? activeTargetMeta.labelAr
          : activeTargetMeta.labelEn
        : isRtl
        ? 'الدرس التفاعلي'
        : 'Interactive Lesson';

      ctx.fillStyle = '#E5C675';
      ctx.font = '700 26px "Cairo", "Tajawal", "Segoe UI", sans-serif';
      ctx.fillText(
        isRtl ? `بوابة الطلاب · ${targetLabel}` : `Student Access · ${targetLabel}`,
        width / 2,
        112
      );

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 44px "Cairo", "Tajawal", "Segoe UI", sans-serif';
      const titleLines = wrapCanvasText(ctx, project.title, width - 190, 2);
      titleLines.forEach((line, idx) => {
        ctx.fillText(line, width / 2, 178 + idx * 54);
      });

      // Quiet metadata line below header
      const metaParts = [project.subject, project.grade, project.stage].filter(Boolean);
      ctx.fillStyle = '#475569';
      ctx.font = '600 26px "Cairo", "Tajawal", "Segoe UI", sans-serif';
      ctx.fillText(metaParts.join(' · '), width / 2, 360);

      // QR quiet-zone card
      const qrBoxSize = 680;
      const qrBoxX = (width - qrBoxSize) / 2;
      const qrBoxY = 408;

      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(qrBoxX - 24, qrBoxY - 24, qrBoxSize + 48, qrBoxSize + 48, 24);
      ctx.fill();
      ctx.stroke();

      ctx.drawImage(qrImg, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize);

      // Scan instructions
      ctx.fillStyle = '#0B1F3A';
      ctx.font = '800 34px "Cairo", "Tajawal", "Segoe UI", sans-serif';
      ctx.fillText(
        isRtl ? 'امسح الرمز بكاميرا الهاتف لفتح الدرس فوراً' : 'Scan with your phone camera to open instantly',
        width / 2,
        1175
      );

      // Footer attribution
      const footerLine = [teacherDisplayName, schoolName].filter(Boolean).join(' · ');
      if (footerLine) {
        ctx.fillStyle = '#64748B';
        ctx.font = '600 24px "Cairo", "Tajawal", "Segoe UI", sans-serif';
        ctx.fillText(footerLine, width / 2, 1230);
      }

      // Short URL reference
      ctx.direction = 'ltr';
      ctx.fillStyle = '#94A3B8';
      ctx.font = '500 18px monospace';
      const compactUrl = studentUrl.length > 74 ? `${studentUrl.slice(0, 71)}...` : studentUrl;
      ctx.fillText(compactUrl, width / 2, 1278);

      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('Poster generation failed');
      triggerBlobDownload(blob, `poster-qr-${sanitizeFilename(project.title)}-${targetTab}.png`);
      flashNotice(
        isRtl ? 'تم تنزيل بطاقة QR الصفية الجاهزة للطباعة والعرض.' : 'Classroom QR poster PNG downloaded.'
      );
    } catch {
      setErrorMsg(
        isRtl
          ? 'تعذّر إنشاء بطاقة QR الصفية. يمكنك تنزيل صورة QR المباشرة.'
          : 'Could not generate classroom poster. Try downloading raw QR PNG.'
      );
    } finally {
      setExportingPoster(false);
    }
  };

  const handlePrintCard = () => {
    if (!project || !qrPreviewUrl) return;
    const targetLabel = activeTargetMeta
      ? isRtl
        ? activeTargetMeta.labelAr
        : activeTargetMeta.labelEn
      : isRtl
      ? 'الدرس التفاعلي'
      : 'Interactive Lesson';
    const metaLine = [project.subject, project.grade, teacherDisplayName, schoolName]
      .filter(Boolean)
      .join(' · ');

    const html = `<!doctype html>
<html lang="${isRtl ? 'ar' : 'en'}" dir="${isRtl ? 'rtl' : 'ltr'}">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(project.title)} — QR</title>
  <style>
    @page { size: A4 portrait; margin: 16mm; }
    body {
      margin: 0;
      font-family: "Cairo", "Tajawal", system-ui, -apple-system, sans-serif;
      color: #0B1F3A;
      background: #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 92vh;
    }
    .sheet {
      width: 100%;
      max-width: 560px;
      border: 2px solid #cbd5e1;
      border-radius: 18px;
      overflow: hidden;
      text-align: center;
    }
    .hdr {
      background: #0B1F3A;
      color: #ffffff;
      padding: 24px 28px;
      border-bottom: 4px solid #A58032;
    }
    .kicker {
      font-size: 13px;
      font-weight: 700;
      color: #E5C675;
      margin-bottom: 6px;
    }
    .title {
      font-size: 24px;
      font-weight: 800;
      margin: 0;
      line-height: 1.35;
    }
    .body {
      padding: 28px;
    }
    .meta {
      font-size: 13px;
      color: #475569;
      margin: 0 0 22px;
    }
    .qr {
      width: 320px;
      height: 320px;
      border: 1px solid #e2e8f0;
      border-radius: 14px;
      padding: 12px;
      background: #fff;
      display: block;
      margin: 0 auto 20px;
    }
    .scan {
      font-size: 17px;
      font-weight: 800;
      margin: 0 0 8px;
    }
    .url {
      direction: ltr;
      font-family: monospace;
      font-size: 11px;
      color: #64748b;
      word-break: break-all;
      margin: 0;
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="hdr">
      <div class="kicker">${escapeHtml(isRtl ? `بوابة الطلاب · ${targetLabel}` : `Student Access · ${targetLabel}`)}</div>
      <h1 class="title">${escapeHtml(project.title)}</h1>
    </div>
    <div class="body">
      <p class="meta">${escapeHtml(metaLine)}</p>
      <img class="qr" src="${qrPreviewUrl}" alt="QR" />
      <p class="scan">${escapeHtml(isRtl ? 'امسح الرمز بكاميرا الهاتف لفتح الدرس فوراً' : 'Scan with your phone camera to open the lesson')}</p>
      <p class="url">${escapeHtml(studentUrl)}</p>
    </div>
  </div>
</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.style.visibility = 'hidden';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(html);
      doc.close();
      window.setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        window.setTimeout(() => iframe.remove(), 2000);
      }, 250);
    } else {
      iframe.remove();
    }
  };

  if (!open || !project) return null;

  const studentInviteMessage = isRtl
    ? `درس: «${project.title}» (${activeTargetMeta?.labelAr || 'الدرس التفاعلي'})\n${[project.subject, project.grade].filter(Boolean).join(' · ')}\nافتح الدرس مباشرة من الرابط:\n${studentUrl}`
    : `Lesson: "${project.title}" (${activeTargetMeta?.labelEn || 'Interactive Lesson'})\n${[project.subject, project.grade].filter(Boolean).join(' · ')}\nOpen directly via:\n${studentUrl}`;

  // Fullscreen Classroom Projector Mode
  if (projectorFullscreen && qrPreviewUrl) {
    return (
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        className="fixed inset-0 z-[70] bg-white dark:bg-slate-950 flex flex-col items-center justify-center p-6 sm:p-10"
      >
        <button
          type="button"
          onClick={() => setProjectorFullscreen(false)}
          className="fixed top-5 end-5 inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
        >
          <Minimize2 className="w-4 h-4" />
          <span>{isRtl ? 'إنهاء عرض السبورة' : 'Exit Projector Mode'}</span>
        </button>

        <div className="max-w-2xl w-full text-center space-y-5">
          <div className="space-y-1.5">
            <p className="text-sm font-bold text-[#A58032]">
              {isRtl
                ? `بوابة الطلاب · ${activeTargetMeta?.labelAr || 'الدرس التفاعلي'}`
                : `Student Access · ${activeTargetMeta?.labelEn || 'Interactive Lesson'}`}
            </p>
            <h2 className="text-2xl sm:text-4xl font-extrabold text-[#0B1F3A] dark:text-white text-balance">
              {project.title}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {[project.subject, project.grade, teacherDisplayName].filter(Boolean).join(' · ')}
            </p>
          </div>

          <div className="inline-flex p-5 rounded-2xl bg-white border-2 border-slate-200 dark:border-slate-700 shadow-sm">
            <img
              src={qrPreviewUrl}
              alt={isRtl ? 'رمز QR للطلاب' : 'Student Lesson QR Code'}
              className="w-[min(62vh,380px)] h-[min(62vh,380px)] object-contain"
            />
          </div>

          <p className="text-base sm:text-lg font-bold text-[#0B1F3A] dark:text-slate-100">
            {isRtl
              ? 'وجّه كاميرا الهاتف نحو الرمز للدخول المباشر إلى الدرس'
              : 'Point your phone camera at the code to open the lesson instantly'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="student-qr-export-title"
    >
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[92vh] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xl"
      >
        {/* Header */}
        <div className="px-6 py-4 bg-[#F7F9FC] dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#0B1F3A] text-[#E5C675] flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="student-qr-export-title"
                className="text-base font-extrabold text-[#0B1F3A] dark:text-white truncate"
              >
                {isRtl ? 'تصدير رمز QR السريع للطلاب' : 'Quick Student QR Code Export'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {[project.title, project.subject, project.grade].filter(Boolean).join(' · ')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
            aria-label={isRtl ? 'إغلاق' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1">
          {!allowPublicSharing ? (
            <div className="p-5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 flex items-start gap-3 text-sm text-amber-900 dark:text-amber-200">
              <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                {isRtl
                  ? 'المشاركة العامة للطلاب معطّلة حالياً من قِبل إدارة المنصة.'
                  : 'Public student sharing is currently disabled by the platform administrator.'}
              </p>
            </div>
          ) : isDemoLocked ? (
            <div className="p-6 rounded-xl bg-[#F7F9FC] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-4">
              <div className="space-y-1.5">
                <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                  {isRtl ? 'يلزم تسجيل الدخول لتوليد رابط سحابي للطلاب' : 'Sign in required for live student QR links'}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {isRtl
                    ? 'سجّل الدخول بحساب المعلم لتفعيل رابط الدرس وتنزيل بطاقة QR للطلاب قابلة للمسح من أي هاتف.'
                    : 'Sign in with your teacher account to activate a live link and export scannable student QR posters.'}
                </p>
              </div>
              {onGoSignIn && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onGoSignIn();
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132F54] transition-colors whitespace-nowrap"
                >
                  <span>{isRtl ? 'تسجيل الدخول الآن' : 'Sign In Now'}</span>
                </button>
              )}
            </div>
          ) : !isShared ? (
            <div className="p-6 rounded-xl bg-[#F8FAFC] dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-5">
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-300 flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5" />
                </div>
                <div className="space-y-1 min-w-0">
                  <h3 className="text-sm font-extrabold text-[#0B1F3A] dark:text-white">
                    {isRtl ? 'الدرس خاص حالياً — فعّل رابط الطلاب بضغطة واحدة' : 'Lesson is private — activate student link in one click'}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {isRtl
                      ? 'عند التفعيل سيفتح الطلاب الدرس التفاعلي والمسابقة واللعبة بوضع القراءة فقط دون القدرة على تعديل محتواك، ويمكنك إيقاف الرابط في أي وقت.'
                      : 'Students get instant read-only access to the interactive lesson, quiz, and game without modifying your draft. You can disable it anytime.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={activating}
                onClick={() => void handleToggleShare(true)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132F54] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                {activating ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Link2 className="w-4 h-4 text-[#E5C675]" />
                )}
                <span>
                  {activating
                    ? isRtl
                      ? 'جارٍ التفعيل...'
                      : 'Activating...'
                    : isRtl
                    ? 'تفعيل رابط الطلاب وتوليد QR'
                    : 'Activate Link & Generate QR'}
                </span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
              {/* Left / Start Column: Live QR Preview Stage */}
              <div className="md:col-span-5 flex flex-col items-center gap-4 p-5 rounded-xl bg-[#F8FAFC] dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                <div className="w-full text-center space-y-0.5">
                  <p className="text-xs font-bold text-[#A58032]">
                    {isRtl
                      ? activeTargetMeta?.labelAr || 'الدرس التفاعلي'
                      : activeTargetMeta?.labelEn || 'Interactive Lesson'}
                  </p>
                  <p className="text-xs font-bold text-[#0B1F3A] dark:text-slate-100 truncate">
                    {project.title}
                  </p>
                </div>

                <div className="w-56 h-56 rounded-xl bg-white border border-slate-200 dark:border-slate-700 p-3 flex items-center justify-center shadow-xs">
                  {qrPreviewUrl ? (
                    <img
                      src={qrPreviewUrl}
                      alt={isRtl ? 'رمز QR للطلاب' : 'Student Lesson QR Code'}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
                  )}
                </div>

                {/* High-contrast QR ink color picker */}
                <div className="flex items-center justify-center gap-2">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {isRtl ? 'لون الرمز:' : 'QR Ink:'}
                  </span>
                  {QR_COLOR_PRESETS.map((preset) => {
                    const active = qrColorHex === preset.hex;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setQrColorHex(preset.hex)}
                        title={isRtl ? preset.labelAr : preset.labelEn}
                        aria-label={isRtl ? preset.labelAr : preset.labelEn}
                        className={`w-6 h-6 rounded-full border-2 transition-transform ${
                          active
                            ? 'border-[#A58032] scale-110 ring-2 ring-[#A58032]/30'
                            : 'border-slate-300 dark:border-slate-600 hover:scale-105'
                        }`}
                        style={{ backgroundColor: preset.hex }}
                      />
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setProjectorFullscreen(true)}
                  disabled={!qrPreviewUrl}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[#A58032] transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  <Maximize2 className="w-3.5 h-3.5 text-[#A58032]" />
                  <span>{isRtl ? 'تكبير للعرض على السبورة' : 'Fullscreen Classroom View'}</span>
                </button>
              </div>

              {/* Right / End Column: Destination Selector, URL & Export Actions */}
              <div className="md:col-span-7 space-y-5">
                {/* Student Destination Selector */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
                      {isRtl ? 'وجهة الطالب عند مسح الرمز' : 'Student Destination on Scan'}
                    </label>
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                      <Globe className="w-3.5 h-3.5" />
                      <span>{isRtl ? 'الرابط نشط' : 'Link Active'}</span>
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5 p-1.5 rounded-xl bg-slate-100 dark:bg-slate-800/80">
                    {availableTargets.map((item) => {
                      const Icon = item.icon;
                      const isSelected = targetTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          disabled={!item.available}
                          onClick={() => setTargetTab(item.id)}
                          title={
                            !item.available
                              ? isRtl
                                ? 'لم يتم توليد هذا القسم بعد في الدرس'
                                : 'Generate this module first to link directly'
                              : undefined
                          }
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                            isSelected
                              ? 'bg-white dark:bg-slate-900 text-[#0B1F3A] dark:text-white shadow-xs'
                              : item.available
                              ? 'text-slate-600 dark:text-slate-300 hover:text-[#0B1F3A] dark:hover:text-white'
                              : 'text-slate-400 dark:text-slate-500 opacity-50 cursor-not-allowed'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5 shrink-0" />
                          <span>{isRtl ? item.labelAr : item.labelEn}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Direct Student URL Copy Row */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                    {isRtl ? 'رابط الطالب المباشر' : 'Direct Student Link'}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      dir="ltr"
                      value={studentUrl}
                      onFocus={(e) => e.currentTarget.select()}
                      className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-950 text-xs font-mono text-[#0B1F3A] dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCopy(studentUrl, 'url')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[#A58032] transition-colors whitespace-nowrap shrink-0"
                    >
                      {copiedUrl ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-[#A58032]" />
                      )}
                      <span>{copiedUrl ? (isRtl ? 'نُسخ' : 'Copied') : isRtl ? 'نسخ' : 'Copy'}</span>
                    </button>
                  </div>
                </div>

                {/* Instant Export Actions */}
                <div className="space-y-2.5 pt-1">
                  <p className="text-xs font-extrabold text-[#0B1F3A] dark:text-slate-100">
                    {isRtl ? 'تصدير فوري للطلاب' : 'Instant Export Formats'}
                  </p>

                  {/* Primary CTA: Branded Classroom Poster PNG */}
                  <button
                    type="button"
                    disabled={exportingPoster || !qrPreviewUrl}
                    onClick={() => void handleDownloadClassroomPosterPng()}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0B1F3A] text-white text-xs font-bold hover:bg-[#132F54] transition-colors whitespace-nowrap disabled:opacity-60"
                  >
                    {exportingPoster ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Download className="w-4 h-4 text-[#E5C675]" />
                    )}
                    <span>
                      {isRtl
                        ? 'تنزيل بطاقة QR صفية جاهزة للطباعة (PNG)'
                        : 'Download Classroom QR Poster (PNG)'}
                    </span>
                  </button>

                  {/* Secondary Export Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      disabled={!qrPreviewUrl}
                      onClick={() => void handleDownloadRawPng()}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[#A58032] transition-colors whitespace-nowrap disabled:opacity-50"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-[#A58032]" />
                      <span>{isRtl ? 'صورة QR (PNG)' : 'Raw QR (PNG)'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={!qrSvgMarkup}
                      onClick={handleDownloadSvg}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[#A58032] transition-colors whitespace-nowrap disabled:opacity-50"
                    >
                      <FileCode2 className="w-3.5 h-3.5 text-[#A58032]" />
                      <span>{isRtl ? 'متجهات (SVG)' : 'Vector (SVG)'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={!qrPreviewUrl}
                      onClick={handlePrintCard}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-[#0B1F3A] dark:text-slate-100 hover:border-[#A58032] transition-colors whitespace-nowrap disabled:opacity-50"
                    >
                      <Printer className="w-3.5 h-3.5 text-[#A58032]" />
                      <span>{isRtl ? 'طباعة البطاقة' : 'Print Sheet'}</span>
                    </button>
                  </div>

                  {/* Copy Classroom Invite Message */}
                  <button
                    type="button"
                    onClick={() => void handleCopy(studentInviteMessage, 'message')}
                    className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-950 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[#A58032] transition-colors whitespace-nowrap"
                  >
                    {copiedMessage ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <MessageSquareShare className="w-3.5 h-3.5 text-[#A58032]" />
                    )}
                    <span>
                      {copiedMessage
                        ? isRtl
                          ? 'تم نسخ رسالة الطلاب الجاهزة'
                          : 'Student Message Copied'
                        : isRtl
                        ? 'نسخ رسالة جاهزة لإرسالها في مجموعة الطلاب'
                        : 'Copy Ready-to-Send Student Message'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {statusNotice && (
            <p className="mt-4 text-xs font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
              <Check className="w-4 h-4 shrink-0" />
              <span>{statusNotice}</span>
            </p>
          )}

          {errorMsg && (
            <p className="mt-4 text-xs font-semibold text-rose-600 dark:text-rose-400">{errorMsg}</p>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-[#FAFBFD] dark:bg-slate-950/60 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          {isShared && !isDemoLocked && allowPublicSharing ? (
            <button
              type="button"
              disabled={activating}
              onClick={() => void handleToggleShare(false)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-600 dark:text-rose-400 hover:underline whitespace-nowrap disabled:opacity-50"
            >
              {activating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Lock className="w-3.5 h-3.5" />}
              <span>{isRtl ? 'إيقاف الرابط العام' : 'Disable Public Link'}</span>
            </button>
          ) : (
            <span className="text-[11px] text-slate-400 dark:text-slate-500">
              {isRtl ? 'رموز QR عالية التصحيح للمسح السريع داخل الصف' : 'High-contrast QR for instant classroom scanning'}
            </span>
          )}

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            {isRtl ? 'إغلاق' : 'Done'}
          </button>
        </div>
      </div>
    </div>
  );
};
